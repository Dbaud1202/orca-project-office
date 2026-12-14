import { createHash } from 'node:crypto'

const providers = ['codex', 'claude', 'gemini', 'antigravity', 'hermes', 'grok']
const roomPrefix = (workspaceId) => 'task/' + createHash('sha256').update(workspaceId).digest('hex') + '/'
const taskKey = (workspaceId, id) => roomPrefix(workspaceId) + id
const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i

function field(value, limit, label) {
  if (typeof value !== 'string' || !value.trim() || value.length > limit || value.includes('\0')) {
    throw new Error(label)
  }
  return value.trim()
}

export default function activate(orca) {
  const call = (method, params = {}) => orca.host.call(method, params)
  const list = () => call('workspace.list', { includeStatus: true })
  const get = async (workspaceId, id) => (await call('storage.get', { key: taskKey(workspaceId, id) })).value
  const save = async (task) => {
    await call('storage.set', { key: taskKey(task.workspaceId, task.id), value: task })
    orca.panels.post('board.changed', { workspaceId: task.workspaceId })
    return task
  }
  const loadWorkspace = async (workspaceId) => {
    const { workspaces } = await list()
    const workspace = workspaces.find((row) => row.id === workspaceId)
    if (!workspace) throw new Error('워크스페이스를 찾을 수 없습니다.')
    return workspace
  }

  // A second panel must not dispatch the same card while a launch is in flight.
  let writes = Promise.resolve()
  function mutation(name, handler) {
    orca.panels.handle(name, (input) => {
      const next = writes.then(() => handler(input ?? {}))
      writes = next.catch(() => {})
      return next
    })
  }

  orca.panels.handle('directory', async () => {
    const [directory, projects, context] = await Promise.all([
      list(), call('project.list'), call('workspace.readContext')
    ])
    return {
      focused: context?.workspaceId ?? null,
      projects: projects.projects.filter((project) => !project.hidden).map(({ id, name }) => ({ id, name })),
      workspaces: directory.workspaces.map(({ id, projectId, name, branch, kind }) => ({
        id, projectId: projectId ?? id, name, branch, kind
      })),
      truncated: directory.truncated || projects.truncated
    }
  })

  orca.panels.handle('room', async ({ workspaceId }) => {
    await loadWorkspace(workspaceId)
    const [roster, storage] = await Promise.allSettled([
      call('agents.list', { workspaceId }),
      call('storage.keys').then(async ({ keys }) => {
        const prefix = roomPrefix(workspaceId)
        const rows = await Promise.all(keys.filter((key) => key.startsWith(prefix))
          .map((key) => call('storage.get', { key })))
        return rows.map(({ value }) => value).filter((task) => task?.workspaceId === workspaceId)
          .sort((a, b) => b.created - a.created)
      })
    ])
    if (storage.status === 'rejected') throw storage.reason
    return {
      agents: roster.status === 'fulfilled' ? roster.value.agents : [],
      rosterUnavailable: roster.status === 'rejected',
      tasks: storage.value
    }
  })

  mutation('create', async ({ id, workspaceId, title, prompt, agent }) => {
    if (typeof id !== 'string' || !uuid.test(id) || !providers.includes(agent)) {
      throw new Error('업무 정보나 에이전트를 확인해 주세요.')
    }
    const workspace = await loadWorkspace(workspaceId)
    const existing = await get(workspace.id, id)
    if (existing) return existing
    return save({
      id, workspaceId: workspace.id, agent,
      title: field(title, 100, '제목을 1~100자로 입력해 주세요.'),
      prompt: field(prompt, 4000, '작업 지시를 1~4,000자로 입력해 주세요.'),
      created: Date.now(), state: 'queued'
    })
  })

  async function checkedTask(id, workspaceId) {
    const task = typeof workspaceId === 'string' && typeof id === 'string' && uuid.test(id)
      ? await get(workspaceId, id) : null
    if (!task || task.workspaceId !== workspaceId) throw new Error('이 워크스페이스의 업무를 찾을 수 없습니다.')
    return task
  }

  mutation('dispatch', async ({ id, workspaceId }) => {
    const task = await checkedTask(id, workspaceId)
    if (task.state !== 'queued') return task
    await loadWorkspace(workspaceId)
    await save({ ...task, state: 'starting' })
    const launch = await call('agent.launch', {
      workspaceId, agent: task.agent, prompt: task.prompt
    })
    return save({ ...task, state: 'sent', terminalId: launch.terminalId })
  })

  mutation('complete', async ({ id, workspaceId }) => {
    return save({ ...await checkedTask(id, workspaceId), state: 'done' })
  })

  mutation('reset', async ({ id, workspaceId }) => {
    const task = await checkedTask(id, workspaceId)
    if (task.state !== 'starting') return task
    return save({ ...task, state: 'queued' })
  })
}
