import * as T from 'three'
import type { VRM, MToonMaterial } from '@pixiv/three-vrm'
export function styleJessica(v: VRM) {
  const canvas = document.createElement('canvas')
  canvas.width = 1024
  canvas.height = 2048
  const ctx = canvas.getContext('2d')!
  ctx.fillStyle = '#26223d'
  ctx.fillRect(0, 0, 1024, 2048)
  ctx.translate(512, 462)
  const grad = ctx.createLinearGradient(-70, -60, 60, 60)
  grad.addColorStop(0, '#e1cbff')
  grad.addColorStop(0.5, '#ac86ff')
  grad.addColorStop(1, '#6d58ee')
  ctx.strokeStyle = grad
  ctx.lineWidth = 3
  ctx.beginPath()
  ctx.ellipse(0, 0, 96, 33, -0.45, 0, Math.PI * 2)
  ctx.stroke()
  ctx.lineCap = 'round'
  ctx.lineWidth = 11
  for (const [i, r] of [10, 26, 45, 19, 31, 9].entries()) {
    const x = (i - 2.5) * 17
    ctx.beginPath()
    ctx.moveTo(x, -r)
    ctx.lineTo(x, r)
    ctx.stroke()
  }
  for (const [x, y, r] of [
    [58, -61, 13],
    [-62, -24, 8],
    [36, 52, 9],
    [-42, 62, 5],
    [87, -53, 4],
  ]) {
    ctx.fillStyle = '#dfd1ff'
    ctx.beginPath()
    ctx.moveTo(x, y - r)
    ctx.quadraticCurveTo(x, y, x + r, y)
    ctx.quadraticCurveTo(x, y, x, y + r)
    ctx.quadraticCurveTo(x, y, x - r, y)
    ctx.quadraticCurveTo(x, y, x, y - r)
    ctx.fill()
  }
  const top = new T.CanvasTexture(canvas)
  top.flipY = false
  top.colorSpace = T.SRGBColorSpace
  for (const mat of v.materials as MToonMaterial[]) {
    if (!mat.isMToonMaterial) continue
    if (mat.name.includes('EyeIris')) {
      mat.color.setRGB(0.64, 1.15, 6)
      mat.shadeColorFactor.setRGB(0.6, 0.8, 4)
      mat.emissive.setRGB(0, 0, 0)
    }
    if (mat.name.includes('Hair')) {
      mat.color.setRGB(1.12, 1.68, 6.8)
      mat.shadeColorFactor.setRGB(0.56, 0.55, 1.9)
      mat.emissive.setRGB(0.29, 0.18, 0.68)
      mat.outlineColorFactor.set('#251939')
      mat.parametricRimColorFactor.set('#9984ff')
      mat.rimLightingMixFactor = 0
    }
    if (mat.name.includes('Tops')) {
      mat.map = mat.shadeMultiplyTexture = top
      mat.shadeColorFactor.set('#aba3d8')
      mat.outlineColorFactor.set('#100c19')
      mat.parametricRimColorFactor.set('#6a4fbd')
      mat.rimLightingMixFactor = 0
    }
  }
  const head = v.humanoid.getNormalizedBoneNode('head')!
  const dark = new T.MeshStandardMaterial({
    color: 0x292439,
    metalness: 0.35,
    roughness: 0.4,
  })
  const light = new T.MeshBasicMaterial({ color: 0xc7acff })
  const purple = new T.MeshStandardMaterial({ color: 0x8361ec })
  const band = new T.Mesh(
    new T.TorusGeometry(0.121, 0.009, 12, 80, Math.PI),
    dark,
  )
  band.position.set(0, 0.055, -0.008)
  head.add(band)
  for (const s of [-1, 1]) {
    const ear = new T.Group()
    ear.position.set(s * 0.114, 0.042, 0)
    ear.rotation.y = s * 1.25
    head.add(ear)
    for (const [r, z, d, m] of [
      [0.055, 0, 0.033, dark],
      [0.05, 0.019, 0.007, purple],
      [0.046, 0.024, 0.009, dark],
    ] as const) {
      const disc = new T.Mesh(new T.CylinderGeometry(r, r, d, 48), m)
      disc.rotation.x = Math.PI / 2
      disc.position.z = z
      ear.add(disc)
    }
    const ring = new T.Mesh(new T.TorusGeometry(0.038, 0.0025, 8, 64), light)
    ring.position.z = 0.029
    ear.add(ring)
    for (let i = -2; i <= 2; i++) {
      const bar = new T.Mesh(
        new T.BoxGeometry(0.004, 0.035 - Math.abs(i) * 0.011, 0.002),
        light,
      )
      bar.position.set(i * 0.008, 0, 0.03)
      ear.add(bar)
    }
  }
}
