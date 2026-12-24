import { styleJessica } from './classic'
import * as T from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { VRMLoaderPlugin, VRMUtils, type VRM } from '@pixiv/three-vrm'

export type Motion = 'idle' | 'wave' | 'think' | 'talk' | 'nod'
export type Mood = 'neutral' | 'happy' | 'sad' | 'angry' | 'surprised'
export const initial = {
  motion: 'idle' as Motion,
  mood: 'neutral' as Mood,
  tracking: true,
  breathing: false,
  playback: null as AnalyserNode | null,
}

export function mount(
  el: HTMLDivElement,
  state: typeof initial,
  onLoad: (msg: string) => void,
) {
  const renderer = new T.WebGLRenderer({ antialias: true, alpha: true })
  el.appendChild(renderer.domElement)
  const scene = new T.Scene(),
    cam = new T.PerspectiveCamera(28, 1, 0.01, 100)
  const controls = new OrbitControls(cam, renderer.domElement)
  controls.enablePan = false
  controls.enableDamping = true
  controls.minPolarAngle = 1.1
  controls.maxPolarAngle = 1.88
  const sun = new T.DirectionalLight(0xfff4fa, 1.95)
  sun.position.set(2, 4, 5)
  scene.add(new T.HemisphereLight(0xfffaff, 0xd8ceff, 1.62), sun)
  let v: VRM | undefined,
    h = 1.6,
    view = 1,
    disposed = false,
    token = 0
  const frame = (i: number) => {
    view = i
    const span =
      h * Math.max([1.35, 0.53, 0.3][i], [0.53, 0.4, 0.25][i] / cam.aspect)
    controls.target.set(0, h * [0.41, 0.789, 0.897][i], 0)
    cam.position.set(
      0,
      controls.target.y,
      span / 2 / Math.tan((14 * Math.PI) / 180) + 0.06,
    )
    controls.minDistance = h * 0.24
    controls.maxDistance = h * 4
    controls.update()
  }
  const resize = new ResizeObserver(() => {
    const w = el.clientWidth,
      ht = el.clientHeight
    if (!ht || !w) return
    renderer.setPixelRatio(Math.min(devicePixelRatio, 1.75))
    renderer.setSize(w, ht)
    cam.aspect = w / ht
    cam.updateProjectionMatrix()
    frame(view)
  })
  resize.observe(el)
  function remove() {
    const old = v
    if (old) {
      scene.remove(old.scene)
      VRMUtils.deepDispose(old.scene)
    }
    v = undefined
  }
  async function load(file?: File) {
    const request = ++token
    onLoad('Đang tải nhân vật…')
    try {
      if (file && (!/\.vrm$/i.test(file.name) || file.size > 100 * 1024 * 1024))
        throw Error()
      const data = file
        ? await file.arrayBuffer()
        : await (await fetch('/jessica.vrm')).arrayBuffer()
      const manager = new T.LoadingManager()
      manager.setURLModifier((url) => {
        if (!/^(blob:|data:)/.test(url)) throw Error()
        return url
      })
      const gltf = await new GLTFLoader(manager)
        .register((p) => new VRMLoaderPlugin(p))
        .parseAsync(data, '')
      const next: VRM = gltf.userData.vrm
      if (disposed || request !== token || !next) {
        VRMUtils.deepDispose(gltf.scene)
        if (!next) throw Error()
        return
      }
      VRMUtils.rotateVRM0(next)
      if (!file) styleJessica(next)
      remove()
      v = next
      scene.add(v.scene)
      v.scene.traverse((c) => (c.frustumCulled = false))
      h =
        v.humanoid
          .getNormalizedBoneNode('head')!
          .getWorldPosition(new T.Vector3()).y * 1.12
      frame(view)
      onLoad('')
    } catch (e) {
      console.error(e)
      if (!disposed && request === token)
        onLoad('Không thể mở model. Hãy chọn tệp VRM hợp lệ dưới 100 MB.')
    }
  }
  let x = 0,
    y = 0,
    t = 0,
    last = performance.now(),
    prev = '',
    start = 0
  function move(e: PointerEvent) {
    if (e.pointerType === 'touch') return
    const r = el.getBoundingClientRect()
    x = T.MathUtils.clamp((2 * (e.clientX - r.left)) / r.width - 1, -1, 1)
    y = T.MathUtils.clamp((2 * (e.clientY - r.top)) / r.height - 1, -1, 1)
  }
  window.addEventListener('pointermove', move)
  const q = new T.Quaternion(),
    euler = new T.Euler()
  const samples = new Float32Array(1024)
  renderer.setAnimationLoop((now) => {
    const dt = Math.min(0.08, (now - last) / 1000)
    last = now
    t += dt
    if (!v) return
    const { motion, mood, tracking, playback } = state
    if (prev !== motion) {
      prev = motion
      start = t
    }
    const u = t - start,
      think = motion === 'think',
      talk = motion === 'talk',
      wave = motion === 'wave'
    const b = state.breathing ? Math.sin(t * 2.25) : 0
    const bone = v.humanoid.getNormalizedBoneNode.bind(v.humanoid)
    function pose(
      name: Parameters<typeof bone>[0],
      a: number,
      b: number,
      c: number,
    ) {
      bone(name)?.quaternion.slerp(
        q.setFromEuler(euler.set(a, b, c, 'ZXY')),
        1 - Math.exp(-dt * 10),
      )
    }
    pose('spine', b * 0.012, 0.045 + 0.015 * b, 0.012 * b)
    pose('chest', -0.018 * b, 0, 0)
    pose(
      'head',
      think
        ? -0.16
        : motion === 'nod'
          ? 0.19 * Math.sin(u * 7)
          : tracking
            ? 0.14 * y
            : 0,
      think ? 0.28 : tracking ? x * 0.32 - 0.04 : -0.04,
      think ? 0.17 : wave ? -0.12 : 0.035 + 0.02 * b,
    )
    for (const s of [-1, 1]) {
      const side = s === 1 ? 'left' : 'right'
      const waving = wave && s === -1
      pose(
        `${side}UpperArm`,
        0,
        -s * 0.09,
        waving ? 0.19 : -s * (1.29 + b * 0.015),
      )
      pose(
        `${side}LowerArm`,
        0,
        -s * (waving ? 0.22 : talk ? 0.56 + 0.15 * Math.sin(4 * t + s) : 0.12),
        waving ? -1.91 : 0,
      )
      pose(
        `${side}Hand`,
        waving ? -1.36 : 0,
        waving ? 0.04 : 0,
        waving ? 0.34 * Math.sin(8 * u) : 0,
      )
    }
    const exp = v.expressionManager
    function set(key: string, val: number, speed = 14) {
      exp?.setValue(
        key,
        T.MathUtils.lerp(exp.getValue(key) ?? 0, val, 1 - Math.exp(-dt * speed)),
      )
    }
    for (const expression of ['happy', 'sad', 'surprised', 'angry'])
      set(expression, expression === mood ? (playback ? 0.3 : 0.85) : 0)
    if (playback) {
      // Follow the outgoing voice, including pauses. Brighter sounds widen the lips.
      playback.getFloatTimeDomainData(samples)
      let power = 0, change = 0
      for (let i = 1; i < samples.length; i++) {
        power += samples[i] ** 2
        change += (samples[i] - samples[i - 1]) ** 2
      }
      const rms = Math.sqrt(power / samples.length)
      const open = T.MathUtils.clamp((rms - 0.006) * 7, 0, 0.94)
      const brightness = T.MathUtils.clamp(Math.sqrt(change / (power + 1e-8)) * 4, 0, 1)
      set('aa', open * (0.55 + brightness * 0.1), 36)
      set('oh', open * (1 - brightness) * 0.45, 36)
      set('ee', open * brightness * 0.35, 36)
    } else {
      set('aa', talk ? 0.15 + 0.48 * Math.abs(Math.sin(10 * t)) : 0, talk ? 14 : 40)
      set('oh', talk ? 0.22 * (1 + Math.sin(13 * t)) : 0, talk ? 14 : 40)
      set('ee', 0, 40)
    }
    v.update(dt)
    controls.update()
    renderer.render(scene, cam)
  })
  load()
  return {
    frame,
    load,
    dispose() {
      disposed = true
      resize.disconnect()
      controls.dispose()
      window.removeEventListener('pointermove', move)
      renderer.setAnimationLoop(null)
      remove()
      renderer.dispose()
      renderer.domElement.remove()
    },
  }
}
