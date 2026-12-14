import {
  ACESFilmicToneMapping, DirectionalLight, HemisphereLight, OrthographicCamera, PCFShadowMap,
  Raycaster, Scene, Vector2, Vector3, WebGLRenderer
} from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { officeMotion } from './office-motion.mjs'

export async function mountScene(canvas, selectSeat, presentMeeting, hoverSeat) {
  const scene = new Scene()
  const camera = new OrthographicCamera(-8, 8, 8, -8, 0.1, 80)
  const home = new Vector3(12.5, 11, 15)
  const target = new Vector3(1.55, 0.95, 0)
  camera.position.copy(home)
  const renderer = new WebGLRenderer({ canvas, antialias: true, alpha: true })
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.75))
  renderer.toneMapping = ACESFilmicToneMapping
  renderer.toneMappingExposure = 1.11
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = PCFShadowMap
  renderer.shadowMap.autoUpdate = false
  const controls = new OrbitControls(camera, canvas)
  controls.target.copy(target)
  controls.cursorStyle = 'grab'
  controls.enablePan = false
  controls.enableZoom = false
  controls.minPolarAngle = 0.33
  controls.maxPolarAngle = 1.28
  controls.rotateSpeed = 0.7
  controls.update()
  let motion
  const label = new Vector3()
  const raycaster = new Raycaster()
  const cursor = new Vector2()
  const staffObjects = []
  let pointer
  let pointerStart
  let lastHoverCheck = -Infinity

  function pickSeat(point) {
    const bounds = canvas.getBoundingClientRect()
    const x = point.x - bounds.left
    const y = point.y - bounds.top
    if (x < 0 || y < 0 || x >= bounds.width || y >= bounds.height) return
    cursor.set(x / bounds.width * 2 - 1, 1 - y / bounds.height * 2)
    raycaster.setFromCamera(cursor, camera)
    if (!raycaster.intersectObjects(staffObjects).length) return
    let hit = raycaster.intersectObjects(scene.children)[0]?.object
    while (hit && !hit.name.startsWith('staff_')) hit = hit.parent
    if (hit) return { key: hit.name.slice(6), x, y, width: bounds.width, height: bounds.height }
  }

  function checkHover() {
    const time = performance.now()
    if (!pointer || pointerStart || time - lastHoverCheck < 45) return
    lastHoverCheck = time
    const match = pickSeat(pointer)
    canvas.classList.toggle('hovering-seat', Boolean(match))
    hoverSeat(match)
  }

  function clearHover() {
    pointer = undefined
    canvas.classList.remove('hovering-seat')
    hoverSeat()
  }

  function render() {
    renderer.render(scene, camera)
    checkHover()
    if (!motion) return
    const { phase, speech } = motion.presentation()
    if (!speech) {
      presentMeeting(phase)
      return
    }
    label.copy(speech.position)
    label.y += 1.56
    label.project(camera)
    presentMeeting(phase, {
      text: speech.text,
      left: (label.x * 0.5 + 0.5) * 100,
      top: (0.5 - label.y * 0.5) * 100
    })
  }
  controls.addEventListener('change', render)

  scene.add(new HemisphereLight(0xc9edff, 0x836161, 2.15))
  function lamp(color, intensity, x, y, z, castsShadow = false) {
    const light = new DirectionalLight(color, intensity)
    light.position.set(x, y, z)
    if (castsShadow) {
      light.castShadow = true
      light.shadow.mapSize.set(1024, 1024)
      Object.assign(light.shadow.camera, { left: -10, right: 10, top: 9, bottom: -9, near: 1, far: 26 })
      light.shadow.camera.updateProjectionMatrix()
      light.shadow.normalBias = 0.028
      light.shadow.intensity = 0.55
    }
    scene.add(light)
  }
  lamp(0xe0f5ff, 2.25, 4, 9, 7, true)
  lamp(0xffbd91, 1.35, 6, 4, -5)
  lamp(0x77e4ff, 1.1, -6, 4, 0)

  try {
    const { scene: model } = await new GLTFLoader().loadAsync(new URL('./assets/office.glb', import.meta.url).href)
    model.traverse((node) => {
      if (node.isMesh) node.castShadow = node.receiveShadow = true
      if (node.name.startsWith('staff_')) staffObjects.push(node)
    })
    scene.add(model)
    motion = officeMotion(model, scene)
    renderer.shadowMap.needsUpdate = true
  } catch (error) {
    controls.dispose()
    renderer.dispose()
    throw error
  }

  let hasSize = false
  let intersecting = false
  let previousFrame = 0
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)')
  let animating = !reducedMotion.matches
  function animate(time) {
    if (!previousFrame) previousFrame = time - 34
    const ms = time - previousFrame
    if (ms < 32) return
    previousFrame = time
    motion.tick(Math.min(ms, 90) / 1000)
    render()
  }
  function syncLoop() {
    previousFrame = 0
    renderer.setAnimationLoop(animating && hasSize && intersecting && !document.hidden ? animate : null)
  }

  function resize() {
    const { width, height } = canvas.getBoundingClientRect()
    hasSize = width > 0 && height > 0
    syncLoop()
    if (!hasSize) return
    const aspect = width / height
    const halfHeight = Math.max(5.85, 8.65 / aspect)
    camera.left = -halfHeight * aspect
    camera.right = halfHeight * aspect
    camera.top = halfHeight
    camera.bottom = -halfHeight
    camera.updateProjectionMatrix()
    renderer.setSize(width, height, false)
    render()
  }
  new ResizeObserver(resize).observe(canvas)
  new IntersectionObserver(([entry]) => {
    intersecting = entry.isIntersecting
    syncLoop()
  }).observe(canvas)
  document.addEventListener('visibilitychange', syncLoop)
  resize()

  canvas.addEventListener('pointermove', (event) => {
    if (event.pointerType === 'touch' || event.buttons || pointerStart) return
    pointer = { x: event.clientX, y: event.clientY }
    lastHoverCheck = -Infinity
    checkHover()
  })
  canvas.addEventListener('pointerleave', clearHover)
  canvas.addEventListener('pointercancel', () => {
    pointerStart = undefined
    clearHover()
  })
  canvas.addEventListener('pointerdown', (event) => {
    pointerStart = { x: event.clientX, y: event.clientY }
    clearHover()
  })
  canvas.addEventListener('pointerup', (event) => {
    const start = pointerStart
    pointerStart = undefined
    if (!start || event.button || Math.hypot(event.clientX - start.x, event.clientY - start.y) > 5) return
    const match = pickSeat({ x: event.clientX, y: event.clientY })
    if (match) selectSeat(match.key)
  })

  return {
    turn(direction) {
      const angle = direction * Math.PI / 8
      const offset = camera.position.clone().sub(target)
      offset.applyAxisAngle(camera.up, angle)
      camera.position.copy(target).add(offset)
      controls.update()
      render()
    },
    reset() {
      camera.position.copy(home)
      controls.update()
      render()
    },
    isAnimating: () => animating,
    requestMeeting: () => motion.requestMeeting(),
    setAnimating(value) {
      animating = value
      syncLoop()
    },
    update(states) {
      motion.update(states)
      render()
    }
  }
}
