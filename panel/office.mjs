const byId = (id) => document.getElementById(id)
const host = globalThis.orca
const request = (name, input) => host.plugin.request(name, input)
const project = byId('project')
const workspace = byId('workspace')
const compose = byId('compose')
const provider = byId('agent')
const form = byId('task-form')
const seats = ['codex', 'claude', 'hermes', 'antigravity']
const names = { codex: 'Codex', claude: 'Claude', hermes: 'Hermes', antigravity: 'Antigravity', gemini: 'Gemini', grok: 'Grok' }
const statusText = { working: '작업 중', waiting: '확인 필요', done: '최근 작업 종료' }
const statusPriority = ['waiting', 'working', 'done']
const columns = { queued: '할 일', sent: '진행 중', done: '완료' }
let workspaces = []
let agents = []
let rosterUnavailable = false
let statesByAgent = Object.create(null)
let workByAgent = Object.create(null)
let tasks = []
let drawing
let directoryVersion = 0
let roomVersion = 0
let focusedId
let currentDraft
let pending = false
let refreshTimer
const openCards = new Set()

function element(tag, text, className) {
  const item = document.createElement(tag)
  if (text != null) item.textContent = text
  if (className) item.className = className
  return item
}

function button(text, click) {
  const item = element('button', text, 'quiet')
  item.type = 'button'
  item.addEventListener('click', click)
  return item
}

function notice(message, id = 'notice') {
  const box = byId(id)
  box.textContent = message
  box.hidden = !message
}

function options(select, rows, selected, empty) {
  select.replaceChildren(...rows.map(({ id, name }) => new Option(name, id)))
  select.disabled = !rows.length
  if (!rows.length) select.add(new Option(empty, ''))
  if (rows.some((row) => row.id === selected)) select.value = selected
}

function setWorkspaces(selected) {
  const rows = workspaces.filter((row) => row.projectId === project.value)
  options(workspace, rows.map((row) => ({
    id: row.id, name: row.branch && row.branch !== row.name ? row.name + ' / ' + row.branch.replace(/^refs\/heads\//, '') : row.name
  })), selected, '워크스페이스 없음')
  byId('new-task').disabled = !workspace.value
  byId('room-name').textContent = project.selectedOptions[0]?.text || 'PROJECT OFFICE'
}

function showBoard(show) {
  byId('office').hidden = show
  byId('board').hidden = !show
  byId('show-office').setAttribute('aria-pressed', String(!show))
  byId('show-board').setAttribute('aria-pressed', String(show))
}

function openForm(agent) {
  if (!workspace.value || pending || compose.open) return
  form.reset()
  notice('', 'compose-error')
  currentDraft = { workspaceId: workspace.value, id: crypto.randomUUID() }
  byId('compose-workspace').textContent = project.selectedOptions[0].text + ' / ' + workspace.selectedOptions[0].text
  provider.value = Object.hasOwn(names, agent) ? agent : 'codex'
  compose.showModal()
  byId('title').focus()
}

// Board card title wins; otherwise Orca's own task title or the terminal title.
function currentWork(rows, state, name) {
  const row = rows.find((item) => (item.state === 'blocked' ? 'waiting' : item.state) === state)
  if (!row) return ''
  const card = tasks.find((task) => row.terminalId && task.terminalId === row.terminalId)
  const text = (card?.title || row.task?.title || row.title || '').trim()
  return text === name ? '' : text
}

function seatStatus(state) {
  return rosterUnavailable ? '상태 확인 불가' : statusText[state] ?? '업무 대기'
}

function renderSeats() {
  const groups = new Map()
  for (const agent of agents) {
    const key = agent.agent || 'unknown'
    if (!groups.has(key)) groups.set(key, [])
    groups.get(key).push(agent)
  }
  const states = Object.create(null)
  const work = Object.create(null)
  function seat(key) {
    const rows = groups.get(key) ?? []
    const count = rows.length
    const state = statusPriority.find((status) =>
      rows.some((row) => (row.state === 'blocked' ? 'waiting' : row.state) === status)
    )
    states[key] = state
    const trigger = button('', () => openForm(key))
    trigger.className = 'seat'
    trigger.dataset.agent = key
    trigger.dataset.state = state ?? 'idle'
    trigger.disabled = !workspace.value || !Object.hasOwn(names, key)
    const name = names[key] ?? rows[0]?.title ?? '에이전트'
    const icon = element('span', name.slice(0, 1).toUpperCase(), 'seat-icon')
    icon.setAttribute('aria-hidden', 'true')
    const caption = element('span')
    const label = seatStatus(state)
    work[key] = currentWork(rows, state, name)
    caption.append(element('strong', name), element('small', label + (count > 1 ? ' · ' + count + '개' : '')))
    if (work[key]) {
      caption.append(element('em', work[key]))
      trigger.title = name + ' · ' + work[key]
    }
    trigger.append(icon, caption)
    return trigger
  }
  byId('seats').replaceChildren(...seats.map(seat))
  byId('other-agents').replaceChildren(...[...groups.keys()].filter((key) => !seats.includes(key)).map(seat))
  byId('online').textContent = rosterUnavailable ? '연결 확인 필요' : '세션 ' + agents.length + '개'
  statesByAgent = states
  workByAgent = work
  drawing?.update(states)
}

function taskCard(task) {
  const card = element('details', null, 'task')
  card.open = openCards.has(task.id)
  card.addEventListener('toggle', () => {
    if (card.open) openCards.add(task.id)
    else openCards.delete(task.id)
  })
  const agent = agents.find((row) => task.terminalId && row.terminalId === task.terminalId)
  const label = task.state === 'starting' ? '실행 결과 확인 필요'
    : task.state === 'sent' ? (statusText[agent?.state === 'blocked' ? 'waiting' : agent?.state] ?? '에이전트 실행 요청됨')
    : columns[task.state]
  card.append(element('summary', task.title), element('small', (names[task.agent] ?? task.agent) + ' · ' + label),
    element('p', task.prompt, 'hint'))
  function action(name, text) {
    const trigger = button(text, async () => {
      trigger.disabled = true
      notice('')
      try {
        await request(name, { id: task.id, workspaceId: task.workspaceId })
      } catch (error) {
        notice(error.message ?? '요청을 처리할 수 없습니다.')
      } finally {
        await loadRoom()
      }
    })
    card.append(trigger)
  }
  if (task.state === 'queued') action('dispatch', '에이전트 실행')
  if (task.state === 'starting') {
    card.append(element('p', 'Orca 터미널에서 실행 여부를 확인한 뒤 실행되지 않았을 때만 되돌리세요.', 'hint'))
    action('reset', '할 일로 되돌리기')
  }
  if (task.state === 'sent' || task.state === 'starting') action('complete', '완료 표시')
  return card
}

function renderBoard() {
  const lanes = Object.entries(columns).map(([state, title]) => {
    const lane = element('section', null, 'lane')
    lane.dataset.lane = state
    const cards = tasks.filter((task) => task.state === state || (state === 'sent' && task.state === 'starting'))
    const heading = element('h3', null, 'lane-title')
    heading.append(element('i'), document.createTextNode(title), element('span', String(cards.length)))
    lane.append(heading)
    if (cards.length) lane.append(...cards.map(taskCard))
    else lane.append(element('p', '업무 없음', 'hint'))
    return lane
  })
  byId('lanes').replaceChildren(...lanes)
  byId('task-count').textContent = tasks.length ? String(tasks.length) : ''
}

async function loadRoom(clear = false) {
  const version = ++roomVersion
  const workspaceId = workspace.value
  if (clear || !workspaceId) {
    agents = []
    tasks = []
    rosterUnavailable = false
    renderSeats()
    renderBoard()
  }
  if (!workspaceId) return
  try {
    const room = await request('room', { workspaceId })
    if (version !== roomVersion) return
    agents = room.agents
    tasks = room.tasks
    rosterUnavailable = room.rosterUnavailable
    renderSeats()
    renderBoard()
  } catch (error) {
    if (version === roomVersion) notice(error.message ?? '사무실을 읽을 수 없습니다.')
  }
}

async function loadDirectory() {
  const version = ++directoryVersion
  try {
    const directory = await request('directory')
    if (version !== directoryVersion) return
    const focusChanged = directory.focused !== focusedId
    focusedId = directory.focused
    const previousProject = project.value
    const previousWorkspace = workspace.value
    workspaces = directory.workspaces
    const projects = directory.projects.filter((row) => workspaces.some((space) => space.projectId === row.id))
    const visibleIds = new Set(projects.map((row) => row.id))
    const focus = workspaces.find((row) => row.id === focusedId && visibleIds.has(row.projectId))
    options(project, projects, (focusChanged && focus?.projectId) || previousProject || focus?.projectId, '프로젝트 없음')
    setWorkspaces((focusChanged && focus?.id) || previousWorkspace || focus?.id)
    notice(directory.truncated ? 'Orca 목록 한도에 도달해 일부 워크스페이스만 표시됩니다.' : '')
    await loadRoom(previousWorkspace !== workspace.value)
  } catch (error) {
    if (version === directoryVersion) notice(error.message ?? 'Orca 프로젝트를 불러오지 못했습니다.')
  }
}

for (const [id, name] of Object.entries(names)) provider.add(new Option(name, id))
project.addEventListener('change', () => { setWorkspaces(); void loadRoom(true) })
workspace.addEventListener('change', () => void loadRoom(true))
byId('show-office').addEventListener('click', () => showBoard(false))
byId('show-board').addEventListener('click', () => showBoard(true))
byId('new-task').addEventListener('click', () => openForm())
byId('refresh').addEventListener('click', () => void loadDirectory())
byId('cancel-compose').addEventListener('click', () => compose.close())

form.addEventListener('submit', async (event) => {
  event.preventDefault()
  if (!currentDraft || pending) return
  pending = true
  byId('save-task').disabled = true
  notice('', 'compose-error')
  try {
    const task = await request('create', {
      ...currentDraft, agent: provider.value, title: byId('title').value, prompt: byId('prompt').value
    })
    openCards.add(task.id)
    compose.close()
    showBoard(true)
    await loadRoom()
  } catch (error) {
    notice(error.message ?? '업무를 저장할 수 없습니다.', 'compose-error')
  } finally {
    pending = false
    byId('save-task').disabled = false
  }
})

if (host) {
  for (const event of ['workspace.changed', 'workspace.created', 'workspace.removed']) {
    host.on(event, () => void loadDirectory())
  }
  host.on('agent.status.changed', () => {
    clearTimeout(refreshTimer)
    refreshTimer = setTimeout(() => void loadRoom(), 180)
  })
  host.plugin.on('board.changed', ({ workspaceId }) => {
    if (workspaceId === workspace.value) void loadRoom()
  })
  void loadDirectory()
} else {
  rosterUnavailable = true
  renderSeats()
  renderBoard()
  notice('Orca의 프로젝트 사무실 패널에서 연결할 수 있습니다.')
}

const meetingButton = byId('scene-meeting')
const speechBubble = byId('scene-speech')
const meetingLabels = { queued: '회의 준비 중', gathering: '회의실로 이동 중', talking: '회의 중', returning: '자리로 복귀 중' }
const hoverLabel = byId('agent-hover')
const hoverName = hoverLabel.querySelector('strong')
const hoverStatus = hoverLabel.querySelector('small')
const hoverWork = hoverLabel.querySelector('em')

function presentHover(match) {
  hoverLabel.hidden = !match
  if (!match) return
  const { key, x, y, width, height } = match
  const name = names[key] ?? key
  const state = statesByAgent[key]
  const status = seatStatus(state)
  if (hoverName.textContent !== name) hoverName.textContent = name
  if (hoverStatus.textContent !== status) hoverStatus.textContent = status
  const work = workByAgent[key] ?? ''
  if (hoverWork.textContent !== work) hoverWork.textContent = work
  hoverWork.hidden = !work
  hoverLabel.dataset.state = state ?? 'idle'
  hoverLabel.dataset.side = x > width / 2 ? 'left' : 'right'
  hoverLabel.style.left = x + 'px'
  hoverLabel.style.top = Math.max(8, Math.min(height - hoverLabel.offsetHeight - 8, y - 10)) + 'px'
}

function presentMeeting(phase, speech) {
  if (meetingButton.dataset.phase !== phase) {
    meetingButton.dataset.phase = phase
    meetingButton.textContent = meetingLabels[phase] ?? '회의 보기'
  }
  speechBubble.hidden = !speech
  if (!speech) return
  if (speechBubble.textContent !== speech.text) speechBubble.textContent = speech.text
  speechBubble.style.left = Math.max(18, Math.min(82, speech.left)) + '%'
  speechBubble.style.top = Math.max(19, speech.top) + '%'
}

import('./scene.mjs').then(({ mountScene }) =>
  mountScene(byId('room-canvas'), openForm, presentMeeting, presentHover)
).then((scene) => {
  drawing = scene
  byId('poster').hidden = true
  const motion = byId('motion-toggle')
  function paintMotionButton() {
    const running = scene.isAnimating()
    motion.setAttribute('aria-pressed', String(running))
    motion.title = running ? '움직임 일시 정지' : '움직임 재생'
    motion.textContent = running ? 'Ⅱ' : '▶'
  }
  motion.disabled = false
  paintMotionButton()
  motion.addEventListener('click', () => {
    scene.setAnimating(!scene.isAnimating())
    paintMotionButton()
  })
  meetingButton.hidden = false
  meetingButton.addEventListener('click', () => {
    if (!scene.requestMeeting()) {
      notice('대기 중인 로봇이 두 대 이상이면 회의를 볼 수 있어요.')
      return
    }
    notice('')
    scene.setAnimating(true)
    paintMotionButton()
  })
  for (const [id, turn] of [['orbit-left', -1], ['orbit-home', 0], ['orbit-right', 1]]) {
    const trigger = byId(id)
    trigger.disabled = false
    trigger.addEventListener('click', () => turn ? scene.turn(turn) : scene.reset())
  }
  renderSeats()
}).catch(() => {
  byId('room-canvas').hidden = true
  byId('scene-hint').textContent = '정적 사무실 미리보기입니다. 아래 좌석을 눌러 업무를 등록할 수 있습니다.'
})
