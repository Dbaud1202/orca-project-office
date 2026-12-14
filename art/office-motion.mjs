import { Group, Mesh, MeshBasicMaterial, SphereGeometry } from 'three'

const routes = {
  codex: [[-1.45, 3.10], [3.65, 3.10], [3.65, -0.66]],
  claude: [[2.48, 3.05], [3.65, 2.68], [3.65, -0.66]],
  hermes: [[-0.58, -0.40], [-0.58, 3.10], [3.65, 3.10], [3.65, -0.66]],
  antigravity: [[2.90, -0.18], [3.65, 0.46], [3.65, -0.66]]
}
const meetingApproaches = [
  [[4.24, 2.46], [5.64, 1.66]],
  [[4.42, 2.97], [6.60, 2.87]],
  [[3.65, 0.46], [5.72, 0.46], [6.10, -0.18]]
]
const meetingCenter = { x: 7.17, z: 1.07 }
const lines = [
  '오늘 할 일부터 볼까요?',
  '좋아요. 막힌 부분도 같이 봐요.',
  '그럼 다음 순서를 정리할게요.'
]
const headParts = /^(Toy_helmet|Faceplate|Pixel_eye|Pixel_smile|Antenna|Status_light)/
const colors = { working: 0x48f1ca, waiting: 0xffad55, done: 0xbfb0ff }
const mix = (from, to, progress) => from + (to - from) * progress
const ease = (progress) => {
  const t = Math.max(0, Math.min(1, progress))
  return t * t * (3 - 2 * t)
}

function makeRoute(home, points) {
  let length = 0
  const nodes = [[home.x, home.z], ...points]
  const segments = nodes.slice(1).map(([x, z], i) => {
    const [fromX, fromZ] = nodes[i]
    const span = Math.hypot(x - fromX, z - fromZ)
    const segment = { fromX, fromZ, x, z, span, start: length, end: length + span }
    length += span
    return segment
  }).filter(({ span }) => span > 0.001)
  return { segments, length }
}

function sampleRoute(route, distance) {
  const segment = route.segments.find(({ end }) => distance <= end) ?? route.segments.at(-1)
  const progress = (distance - segment.start) / segment.span
  return {
    x: mix(segment.fromX, segment.x, progress),
    z: mix(segment.fromZ, segment.z, progress),
    heading: Math.atan2(segment.x - segment.fromX, segment.z - segment.fromZ)
  }
}

function rig(object, key, index) {
  const head = new Group()
  head.position.y = 0.89
  object.add(head)
  const arms = []
  const boots = []
  const eyes = []
  let indicator
  for (const part of [...object.children]) {
    if (!part.isMesh) continue
    part.castShadow = false
    if (headParts.test(part.name)) {
      part.position.y -= head.position.y
      head.add(part)
    }
    if (part.name.startsWith('Robot_arm')) arms.push({ part, position: part.position.clone() })
    if (part.name.startsWith('Robot_boot')) boots.push({ part, position: part.position.clone() })
    if (part.name.startsWith('Pixel_eye')) eyes.push({ part, height: part.scale.y })
    if (part.name.startsWith('Status_light')) {
      part.material = part.material.clone()
      indicator = part.material
    }
  }
  const home = object.position.clone()
  return {
    object, head, arms, boots, eyes, indicator, home,
    phase: index * 1.73, heading: object.rotation.y, facing: object.rotation.y,
    route: makeRoute(home, routes[key]), state: undefined
  }
}

function itinerary(route, start, speed, target) {
  return {
    route, start, speed, target, arrive: start + route.length / speed,
    returnDistance: route.length, leave: Infinity, end: Infinity
  }
}

function turnBack(plan, time) {
  if (time >= plan.leave) return
  plan.returnDistance = Math.min(plan.route.length, Math.max(0, (time - plan.start) * plan.speed))
  plan.leave = time
  plan.end = time + plan.returnDistance / plan.speed
}

function pose(actor, plan, speaker, time, delta) {
  const { object, head, eyes, arms, boots, indicator, home, heading, phase, state } = actor
  const working = state === 'working'
  const waiting = state === 'waiting'
  const stroll = plan && time >= plan.start && time < plan.end
  const returning = stroll && time >= plan.leave
  const walking = stroll && (time < plan.arrive || returning)
  const stopped = stroll && !walking
  const meeting = stopped && plan.target.kind === 'meeting'
  const talking = meeting && speaker === actor
  const drinking = stopped && !meeting
  const stride = Math.sin(time * 11 + phase)
  const pace = time * 2.3 + phase
  let facing = heading + (working ? 2.1 : waiting ? 0.45 : Math.sin(pace * 0.34) * 0.29)
  object.position.copy(home)
  object.position.y += Math.sin(pace) * 0.022
  if (stroll) {
    const distance = returning ? Math.max(0, plan.returnDistance - (time - plan.leave) * plan.speed)
      : Math.min(plan.route.length, (time - plan.start) * plan.speed)
    const point = sampleRoute(plan.route, distance)
    const floor = 0.115 + (walking ? Math.abs(stride) * 0.105 : 0.018)
    const approach = ease((distance - plan.route.length + 0.45) / 0.45)
    const height = plan.target.kind === 'meeting' ? mix(floor, plan.target.height, approach) : floor
    object.position.set(point.x, mix(home.y, height, ease(distance / 0.72)), point.z)
    facing = meeting ? Math.atan2(meetingCenter.x - point.x, meetingCenter.z - point.z)
      : drinking ? Math.PI / 2 : point.heading + (returning ? Math.PI : 0)
  }
  const turn = Math.atan2(Math.sin(facing - actor.facing), Math.cos(facing - actor.facing))
  actor.facing += turn * (1 - Math.exp(-delta * 9))
  object.rotation.set(walking ? 0.07 : 0, actor.facing, walking ? stride * 0.075 : 0)
  head.rotation.set(
    meeting ? (talking ? 0.09 : 0.19) * Math.sin(pace * (talking ? 1.3 : 1.85))
      : working ? 0.15 + 0.11 * Math.sin(pace * 1.35) : 0.09 * Math.sin(pace),
    meeting && speaker && !talking ? Math.sign(speaker.object.position.x - object.position.x) * 0.24
      : drinking ? -0.3 : Math.sin(pace * 0.49) * (walking ? 0.055 : 0.23),
    waiting ? 0.16 * Math.sin(pace * 1.25) : Math.sin(pace * 0.44) * 0.06
  )
  const blink = (time + phase) % 4.25
  for (const { part, height } of eyes) {
    part.scale.y = height * (blink < 0.15 ? Math.max(0.14, Math.abs(blink - 0.075) / 0.075) : 1)
  }
  for (const [i, { part, position }] of arms.entries()) {
    const side = i === 0 ? -1 : 1
    const tapping = Math.sin(time * 17 + phase + i * 2.35)
    const raised = (waiting || talking) && i === 1
    part.position.copy(position)
    part.position.y += walking ? 0 : drinking || raised ? 0.29 : working ? 0.085 + tapping * 0.062 : 0
    part.position.z += working ? 0.13 + tapping * 0.05 : drinking || talking ? 0.15 : 0
    part.rotation.set(walking ? side * stride * 0.69 : working ? -0.92 + tapping * 0.32 : drinking || raised ? -0.95 : 0, 0,
      raised ? -0.76 - 0.25 * Math.sin(pace) : side * Math.sin(pace * 0.61) * 0.1)
  }
  for (const [i, { part, position }] of boots.entries()) {
    const swing = walking ? (i === 0 ? stride : -stride) : 0
    part.position.copy(position)
    part.position.z += swing * 0.145
    part.position.y += Math.max(0, swing) * 0.065
    part.rotation.x = -swing * 0.34
  }
  if (indicator) indicator.emissiveIntensity = waiting ? 0.76 + 0.52 * Math.sin(time * 7)
    : working ? 0.63 + 0.23 * Math.sin(pace) : state ? 0.55 : 0.22
}

export function officeMotion(model, scene) {
  const actors = new Map()
  const seats = []
  model.traverse((node) => {
    if (node.name.startsWith('meeting_seat_')) seats.push(node)
    if (!node.name.startsWith('staff_')) return
    const key = node.name.slice(6)
    if (Object.hasOwn(routes, key)) actors.set(key, node)
  })
  seats.sort((a, b) => a.name.localeCompare(b.name))
  for (const [index, [key, node]] of [...actors].entries()) actors.set(key, rig(node, key, index))
  const puffGeometry = new SphereGeometry(1, 8, 6)
  const steam = Array.from({ length: 4 }, () => {
    const cloud = new Mesh(puffGeometry, new MeshBasicMaterial({
      color: 0xc6f1ff, transparent: true, depthWrite: false, opacity: 0
    }))
    cloud.raycast = () => {}
    scene.add(cloud)
    return cloud
  })

  let activity
  let nextActivity = 2
  let nextCoffee = 0
  let meetingNext = true
  let meetingRequested = false
  let elapsed = 0
  const eligible = (actor) => actor && actor.state !== 'working' && actor.state !== 'waiting'
  const available = () => ['antigravity', 'claude', 'hermes', 'codex']
    .filter((key) => eligible(actors.get(key)))

  function scheduleMeeting(people) {
    const plans = new Map()
    for (const [index, key] of people.slice(0, seats.length).entries()) {
      const actor = actors.get(key)
      const seat = seats[index].position
      const points = [...routes[key].slice(0, -1), ...meetingApproaches[index], [seat.x, seat.z]]
      const route = makeRoute(actor.home, points)
      plans.set(actor, itinerary(route, elapsed + index * 0.44, 2.5, { kind: 'meeting', height: seat.y }))
    }
    const ready = Math.max(...[...plans.values()].map((plan) => plan.arrive))
    const finish = ready + 8.7
    for (const [index, plan] of [...plans.values()].entries()) {
      plan.leave = finish + index * 0.48
      plan.end = plan.leave + plan.route.length / plan.speed
    }
    activity = { kind: 'meeting', plans, ready, finish }
  }

  function scheduleCoffee(key) {
    const actor = actors.get(key)
    const plan = itinerary(actor.route, elapsed, 1.65, { kind: 'coffee' })
    plan.leave = plan.arrive + 2.6
    plan.end = plan.leave + plan.route.length / plan.speed
    activity = { kind: 'coffee', plans: new Map([[actor, plan]]) }
  }

  function conversation() {
    if (activity?.kind !== 'meeting' || elapsed < activity.ready || elapsed >= activity.finish) return null
    const attending = [...activity.plans].filter(([actor, plan]) => eligible(actor) && elapsed < plan.leave)
    if (attending.length < 2) return null
    const turn = Math.floor((elapsed - activity.ready) / 2.9)
    return { speaker: attending[turn % attending.length][0], text: lines[turn % lines.length] }
  }

  function startNext() {
    if (activity || (!meetingRequested && elapsed < nextActivity)) return
    const people = available()
    if ((meetingRequested || meetingNext) && people.length >= 2 && seats.length >= 2) {
      scheduleMeeting(people)
      meetingNext = false
    } else if (people.length) {
      scheduleCoffee(people[nextCoffee++ % people.length])
      meetingNext = true
    } else nextActivity = elapsed + 2
    meetingRequested = false
  }

  return {
    requestMeeting() {
      if (activity?.kind === 'meeting' && elapsed < activity.finish) return true
      if (available().length < 2 || seats.length < 2) return false
      meetingRequested = true
      if (activity?.kind === 'coffee') {
        for (const plan of activity.plans.values()) turnBack(plan, elapsed)
      }
      return true
    },
    presentation() {
      const speech = conversation()
      let phase = ''
      if (meetingRequested) phase = 'queued'
      else if (activity?.kind === 'meeting') {
        phase = elapsed < activity.ready ? 'gathering' : speech ? 'talking' : 'returning'
      }
      return {
        phase,
        speech: speech ? { position: speech.speaker.object.position, text: speech.text } : null
      }
    },
    update(states) {
      for (const [key, actor] of actors) {
        actor.state = states[key]
        if (!actor.indicator) continue
        const color = colors[actor.state] ?? 0x718396
        actor.indicator.color.setHex(color)
        actor.indicator.emissive.setHex(color)
        actor.indicator.emissiveIntensity = actor.state ? 0.82 : 0.17
      }
    },
    tick(delta) {
      elapsed += delta
      if (activity) {
        const plans = [...activity.plans]
        for (const [actor, plan] of plans) {
          if (!eligible(actor)) turnBack(plan, elapsed)
        }
        if (activity.kind === 'meeting' && elapsed < activity.finish &&
            plans.filter(([actor, plan]) => eligible(actor) && plan.leave >= activity.finish).length < 2) {
          activity.finish = elapsed
          activity.ready = elapsed
          for (const [, plan] of plans) turnBack(plan, elapsed)
        }
        if (plans.every(([, plan]) => elapsed >= plan.end)) {
          activity = null
          nextActivity = elapsed + 4.8
        }
      }
      startNext()
      const speaker = conversation()?.speaker
      for (const actor of actors.values()) pose(actor, activity?.plans.get(actor), speaker, elapsed, delta)
      for (const [i, cloud] of steam.entries()) {
        const height = (elapsed * 0.9 + i * 0.25) % 1
        const scale = 0.035 + height * 0.105
        cloud.position.set(4.53 + Math.sin(elapsed * 3 + i) * height * 0.14, 1.51 + height * 0.71, -0.72 + i * 0.035)
        cloud.scale.set(scale, scale * 1.48, scale)
        cloud.material.opacity = Math.sin(height * Math.PI) * 0.27
      }
    }
  }
}
