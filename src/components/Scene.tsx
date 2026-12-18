import { Suspense, useEffect, useLayoutEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'
import { useFrame, useThree, type ThreeEvent } from '@react-three/fiber'
import { Float, Sky, useGLTF } from '@react-three/drei'
import { EffectComposer, Bloom, Vignette } from '@react-three/postprocessing'
import RAPIER from '@dimforge/rapier3d-compat'
import FastNoiseLite from 'fastnoise-lite'
import { computeBoundsTree, acceleratedRaycast } from 'three-mesh-bvh'
import { BEACON_POS, useGame } from '../game/store'
import { CHEST_POS, NPCS, OUTFITS, SHOP_POS, WEAPONS, ZONES } from '../game/data'
import { palette } from '../game/palette'
import { toneChime } from '../game/audio'

;(THREE.BufferGeometry.prototype as any).computeBoundsTree = computeBoundsTree
;(THREE.Mesh.prototype as any).raycast = acceleratedRaycast
export const input = { x: 0, z: 0, jump: false, interact: false, attack: false, sprint: false }
const BASE = import.meta.env.BASE_URL || './'
const WORLD_R = 58
const SHOT = typeof location !== 'undefined' ? new URLSearchParams(location.search).get('shot') : null
const SHOT_POS: Record<string, [number, number]> = { village: [0, 34], lake: [-20, 2], forest: [24, -8], plaza: [0, 13], farm: [12, 38] }
export const LAKE = { x: -38, z: 10, rx: 15, rz: 10.5 }

/* ---------------- deterministic rng + layout helpers ---------------- */
function mulberry(seed: number) {
  let a = seed >>> 0
  return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296 }
}
export const ROADS: [number, number, number, number, number][] = [
  [0, 44, 0, -40, 6],          // main north–south avenue
  [-22, 24, 22, 24, 5.6],      // village street
  [0, -2, -33, -2, 5],         // lake road
  [0, -14, 35, -14, 5],        // forest road
  [0, 36, 26, 36, 4.6],        // farm road
  [-22, 24, -30, 8, 4.4],      // shore lane
  [22, 24, 30, 6, 4.4],        // east lane to pond/forest
]
function distSeg(px: number, pz: number, [x1, z1, x2, z2]: number[]) {
  const dx = x2 - x1, dz = z2 - z1, l2 = dx * dx + dz * dz || 1
  const t = Math.max(0, Math.min(1, ((px - x1) * dx + (pz - z1) * dz) / l2))
  return Math.hypot(px - (x1 + t * dx), pz - (z1 + t * dz))
}
const inLake = (x: number, z: number, pad = 0) => ((x - LAKE.x) / (LAKE.rx + pad)) ** 2 + ((z - LAKE.z) / (LAKE.rz + pad)) ** 2 < 1
function clearOfWorld(x: number, z: number, pad = 1.2) {
  if (Math.hypot(x, z) > 54 || inLake(x, z, 1.5)) return false
  if (Math.hypot(x, z) < 8.5) return false                       // obelisk plaza
  if (Math.hypot(x, z - 34) < 4) return false                    // spawn
  for (const r of ROADS) if (distSeg(x, z, r) < r[4] / 2 + pad) return false
  for (const h of HOUSES) if (Math.hypot(x - h.pos[0], z - h.pos[1]) < 5.2) return false
  for (const [bx, , bz] of BEACON_POS) if (Math.hypot(x - bx, z - bz) < 4.5) return false
  if (x > 15 && x < 36 && z > 27 && z < 42) return false         // east farm
  if (x > -33 && x < -14 && z > 27 && z < 41) return false       // west farm
  return true
}

/* ---------------- procedural canvas textures (offline, no downloads) ---------------- */
function canvasTex(size: number, paint: (g: CanvasRenderingContext2D, s: number) => void, rx = 1, ry = 1) {
  const c = document.createElement('canvas'); c.width = c.height = size
  paint(c.getContext('2d')!, size)
  const t = new THREE.CanvasTexture(c)
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rx, ry)
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4
  return t
}
function speckle(g: CanvasRenderingContext2D, s: number, n: number, colors: string[], rMin: number, rMax: number, seed = 7) {
  const rnd = mulberry(seed)
  for (let i = 0; i < n; i++) { g.fillStyle = colors[(rnd() * colors.length) | 0]; const r = rMin + rnd() * (rMax - rMin); g.beginPath(); g.arc(rnd() * s, rnd() * s, r, 0, 7); g.fill() }
}
const TEX = () => ({
  grass: canvasTex(256, (g, s) => { g.fillStyle = '#4d8f3a'; g.fillRect(0, 0, s, s); speckle(g, s, 2600, ['#5da244', '#3f7d31', '#6db354', '#478a38', '#79bd5e'], 1, 3.4, 11)
    const rnd = mulberry(3); g.strokeStyle = '#67ad4c'; for (let i = 0; i < 900; i++) { const x = rnd() * s, y = rnd() * s; g.beginPath(); g.moveTo(x, y); g.lineTo(x + rnd() * 3 - 1.5, y - 3 - rnd() * 4); g.stroke() } }, 52, 52),
  asphalt: canvasTex(256, (g, s) => { g.fillStyle = '#33373d'; g.fillRect(0, 0, s, s); speckle(g, s, 3200, ['#3d4249', '#2b2f35', '#484e57', '#23262b'], 0.6, 2.2, 21)
    g.fillStyle = 'rgba(255,255,255,.75)'; g.fillRect(4, 0, 5, s); g.fillRect(s - 9, 0, 5, s) }),
  sidewalk: canvasTex(256, (g, s) => { g.fillStyle = '#b9b3a6'; g.fillRect(0, 0, s, s); speckle(g, s, 1400, ['#c6c0b2', '#aaa294', '#d2ccbe'], 0.6, 2, 31)
    g.strokeStyle = '#8f887a'; g.lineWidth = 4; for (let i = 0; i <= 4; i++) { g.beginPath(); g.moveTo(i * 64, 0); g.lineTo(i * 64, s); g.stroke(); g.beginPath(); g.moveTo(0, i * 64); g.lineTo(s, i * 64); g.stroke() } }),
  plaster: canvasTex(256, (g, s) => { g.fillStyle = '#f2e7d3'; g.fillRect(0, 0, s, s); speckle(g, s, 900, ['#e9dcc2', '#f8f0de', '#e2d2b2'], 1, 4, 41) }, 2, 1),
  brick: canvasTex(256, (g, s) => { g.fillStyle = '#cbb9a0'; g.fillRect(0, 0, s, s); const rnd = mulberry(5)
    for (let row = 0; row < 8; row++) for (let col = -1; col < 4; col++) { g.fillStyle = ['#a85f45', '#b96c4e', '#9c553d', '#c07856'][(rnd() * 4) | 0]
      g.fillRect(col * 64 + (row % 2) * 32 + 3, row * 32 + 3, 58, 26) } }, 2, 1),
  roof: canvasTex(256, (g, s) => { g.fillStyle = '#8a4632'; g.fillRect(0, 0, s, s); const rnd = mulberry(9)
    for (let row = 0; row < 8; row++) for (let col = 0; col < 8; col++) { g.fillStyle = ['#9c5138', '#7e3f2c', '#aa5a3e', '#93492f'][(rnd() * 4) | 0]
      g.beginPath(); g.arc(col * 32 + 16, row * 32 + 30, 17, Math.PI, 0); g.fill() } }, 3, 2),
  wood: canvasTex(256, (g, s) => { g.fillStyle = '#8a6238'; g.fillRect(0, 0, s, s); const rnd = mulberry(13)
    for (let i = 0; i < 6; i++) { g.fillStyle = ['#966c3e', '#7d5830', '#a17445'][i % 3]; g.fillRect(0, i * 43, s, 40)
      g.strokeStyle = 'rgba(60,38,18,.55)'; for (let j = 0; j < 7; j++) { g.beginPath(); const y = i * 43 + rnd() * 40; g.moveTo(0, y); g.bezierCurveTo(s * .3, y + 3, s * .7, y - 3, s, y); g.stroke() } } }),
  stone: canvasTex(256, (g, s) => { g.fillStyle = '#9a958a'; g.fillRect(0, 0, s, s); speckle(g, s, 1600, ['#aaa499', '#8a857a', '#b8b2a4', '#7d786d'], 1, 5, 51)
    g.strokeStyle = '#6f6a5f'; g.lineWidth = 5; for (let i = 0; i <= 2; i++) { g.beginPath(); g.moveTo(i * 128, 0); g.lineTo(i * 128, s); g.stroke(); g.beginPath(); g.moveTo(0, i * 128); g.lineTo(s, i * 128); g.stroke() } }, 2, 2),
  dirt: canvasTex(256, (g, s) => { g.fillStyle = '#7a5a38'; g.fillRect(0, 0, s, s); speckle(g, s, 2200, ['#8a683f', '#6b4e2f', '#97744a'], 1, 4, 61)
    g.fillStyle = 'rgba(50,34,18,.8)'; for (let i = 0; i < 6; i++) g.fillRect(0, i * 43 + 18, s, 7) }, 4, 4),
})
function signTex(text: string, bg = '#2e5d3a') {
  const c = document.createElement('canvas'); c.width = 512; c.height = 128
  const g = c.getContext('2d')!; g.fillStyle = bg; g.fillRect(0, 0, 512, 128)
  g.strokeStyle = '#f5e9c9'; g.lineWidth = 8; g.strokeRect(10, 10, 492, 108)
  g.fillStyle = '#fff7e0'; g.font = 'bold 54px system-ui, Tahoma, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'
  g.fillText(text, 256, 68)
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t
}

/* ---------------- terrain: lush green hills, lake basin, farm soil ---------------- */
function terrainGeometry() {
  const noise = new FastNoiseLite(1337)
  noise.SetNoiseType(FastNoiseLite.NoiseType.OpenSimplex2); noise.SetFrequency(0.03)
  const geo = new THREE.PlaneGeometry(230, 230, 110, 110); geo.rotateX(-Math.PI / 2)
  const pos = geo.attributes.position; const colors = new Float32Array(pos.count * 3)
  const grass = new THREE.Color('#ffffff'), meadow = new THREE.Color('#cfe8a8'), deep = new THREE.Color('#7fb069')
  const forest = new THREE.Color('#4e7d46'), rock = new THREE.Color('#8d8d84'), sand = new THREE.Color('#e8d9a8'), soil = new THREE.Color('#a87f52')
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), z = pos.getZ(i), r = Math.hypot(x, z)
    const edge = Math.max(0, (r - 56) / 38)
    let h = noise.GetNoise(x, z) * 13 * edge * edge + noise.GetNoise(x * 2.2, z * 2.2) * 0.07
    const lakeD = ((x - LAKE.x) / LAKE.rx) ** 2 + ((z - LAKE.z) / LAKE.rz) ** 2
    if (lakeD < 1.6) h -= (1.6 - lakeD) * 0.55
    pos.setY(i, h - 0.04)
    const n = Math.abs(noise.GetNoise(x * 0.55, z * 0.55))
    const c = grass.clone().lerp(meadow, n * 0.55).lerp(deep, Math.abs(noise.GetNoise(x * 0.16, z * 0.16)) * 0.5)
    if (r > 58) c.lerp(forest, Math.min(0.85, (r - 58) / 30))
    if (h > 6.5) c.lerp(rock, Math.min(0.8, (h - 6.5) / 6))
    if (lakeD > 0.92 && lakeD < 1.45) c.lerp(sand, 0.85)
    if ((x > 15 && x < 36 && z > 27 && z < 42) || (x > -33 && x < -14 && z > 27 && z < 41)) c.lerp(soil, 0.55)
    colors.set([c.r, c.g, c.b], i * 3)
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3))
  const uv = geo.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i), uv.getY(i))
  geo.computeVertexNormals(); (geo as any).computeBoundsTree(); return geo
}

/* ---------------- instancing helper ---------------- */
interface Inst { p: [number, number, number]; s?: [number, number, number]; ry?: number; c?: string }
function Instanced({ geometry, material, items, shadow = true }: { geometry: THREE.BufferGeometry; material: THREE.Material; items: Inst[]; shadow?: boolean }) {
  const ref = useRef<THREE.InstancedMesh>(null)
  useLayoutEffect(() => {
    const m = ref.current; if (!m) return
    const d = new THREE.Object3D(); const col = new THREE.Color()
    items.forEach((it, i) => {
      d.position.set(...it.p); d.rotation.set(0, it.ry ?? 0, 0); d.scale.set(...(it.s ?? [1, 1, 1])); d.updateMatrix()
      m.setMatrixAt(i, d.matrix); if (it.c) m.setColorAt(i, col.set(it.c))
    })
    m.count = items.length; m.instanceMatrix.needsUpdate = true
    if (m.instanceColor) m.instanceColor.needsUpdate = true
  }, [items])
  return <instancedMesh ref={ref} args={[geometry, material, items.length] as any} castShadow={shadow} receiveShadow />
}

function Model({ url, position, scale = 1, rotation = 0 }: any) {
  const { scene } = useGLTF(BASE + url, BASE + 'draco/')
  const clone = useMemo(() => { const c = scene.clone(true); c.traverse((o: any) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true } }); return c }, [scene])
  return <primitive object={clone} position={position} scale={scale} rotation={[0, rotation, 0]} />
}
function Person({ color, hat = '#3f6d4e', scarf = '#e8b64c' }: any) {
  return <group>
    <mesh position={[0, 0.78, 0]} castShadow><capsuleGeometry args={[0.34, 0.66, 6, 14]} /><meshStandardMaterial color={color} roughness={0.75} /></mesh>
    <mesh position={[0, 1.5, 0]} castShadow><sphereGeometry args={[0.27, 20, 16]} /><meshStandardMaterial color="#d9a066" roughness={0.6} /></mesh>
    <mesh position={[0, 1.68, 0]} castShadow><cylinderGeometry args={[0.47, 0.51, 0.07, 20]} /><meshStandardMaterial color={hat} roughness={0.9} /></mesh>
    <mesh position={[0, 1.82, 0]} castShadow><cylinderGeometry args={[0.27, 0.3, 0.24, 20]} /><meshStandardMaterial color={hat} roughness={0.9} /></mesh>
    <mesh position={[0, 1.28, 0.18]} rotation={[0.5, 0, 0]}><torusGeometry args={[0.24, 0.09, 8, 18]} /><meshStandardMaterial color={scarf} roughness={0.85} /></mesh>
    <mesh position={[-0.16, 0.22, 0]}><capsuleGeometry args={[0.13, 0.34, 4, 8]} /><meshStandardMaterial color="#3d4a3a" /></mesh>
    <mesh position={[0.16, 0.22, 0]}><capsuleGeometry args={[0.13, 0.34, 4, 8]} /><meshStandardMaterial color="#3d4a3a" /></mesh>
  </group>
}

/* ---------------- buildings ---------------- */
interface HouseDef { pos: [number, number]; ry: number; w: number; d: number; h: number; wall: string; roof: string; brick?: boolean }
const HOUSES: HouseDef[] = [
  { pos: [-9, 31], ry: Math.PI / 2, w: 6, d: 5, h: 3.4, wall: '#f6e8c8', roof: '#a8502f' },
  { pos: [10, 31], ry: -Math.PI / 2, w: 6.4, d: 5.2, h: 3.6, wall: '#f3d9b8', roof: '#7a4a2b', brick: true },
  { pos: [-14, 19], ry: 0, w: 5.6, d: 4.8, h: 3.2, wall: '#e8f0d8', roof: '#4e7d46' },
  { pos: [15, 18.5], ry: Math.PI, w: 6, d: 5, h: 3.5, wall: '#fbe3c2', roof: '#93502e' },
  { pos: [-9, 13], ry: Math.PI / 2, w: 5.4, d: 4.6, h: 3.1, wall: '#f6e8c8', roof: '#6d4c41', brick: true },
  { pos: [11, 9], ry: -Math.PI / 2, w: 5.8, d: 4.8, h: 3.3, wall: '#e3ecd9', roof: '#546e4a' },
  { pos: [-13, -8], ry: Math.PI / 2, w: 5.2, d: 4.4, h: 3, wall: '#f3d9b8', roof: '#a8502f' },
  { pos: [14, -8], ry: -Math.PI / 2, w: 5.6, d: 4.8, h: 3.4, wall: '#f6e8c8', roof: '#7a4a2b', brick: true },
  { pos: [-16, 34], ry: Math.PI / 2, w: 5, d: 4.4, h: 3, wall: '#e8f0d8', roof: '#93502e' },
  { pos: [18, -20], ry: -Math.PI / 2, w: 5.4, d: 4.6, h: 3.2, wall: '#fbe3c2', roof: '#4e7d46' },
]
function WindowUnit({ position, ry = 0 }: { position: [number, number, number]; ry?: number }) {
  return <group position={position} rotation={[0, ry, 0]}>
    <mesh><boxGeometry args={[0.86, 1.06, 0.09]} /><meshStandardMaterial color="#f7f3e8" roughness={0.6} /></mesh>
    <mesh position={[0, 0, 0.055]}><planeGeometry args={[0.68, 0.88]} />
      <meshStandardMaterial color="#a8d4e6" emissive="#ffd98a" emissiveIntensity={0.55} roughness={0.12} metalness={0.35} /></mesh>
    <mesh position={[0, 0, 0.07]}><boxGeometry args={[0.06, 0.88, 0.03]} /><meshStandardMaterial color="#f7f3e8" /></mesh>
    <mesh position={[0, 0, 0.07]}><boxGeometry args={[0.68, 0.06, 0.03]} /><meshStandardMaterial color="#f7f3e8" /></mesh>
    <mesh position={[0, -0.62, 0.14]}><boxGeometry args={[1, 0.14, 0.3]} /><meshStandardMaterial color="#7a4a2b" roughness={0.9} /></mesh>
    {[-0.3, 0, 0.3].map((x, i) => <mesh key={i} position={[x, -0.48, 0.16]}><sphereGeometry args={[0.11, 8, 8]} />
      <meshStandardMaterial color={['#e85d75', '#f2c14e', '#ff8fab'][i]} roughness={0.8} /></mesh>)}
  </group>
}
function House({ def, tex }: { def: HouseDef; tex: ReturnType<typeof TEX> }) {
  const { w, d, h } = def
  return <group position={[def.pos[0], 0, def.pos[1]]} rotation={[0, def.ry, 0]}>
    <mesh position={[0, 0.28, 0]} receiveShadow><boxGeometry args={[w + 0.5, 0.56, d + 0.5]} />
      <meshStandardMaterial map={tex.stone} roughness={1} /></mesh>
    <mesh position={[0, h / 2 + 0.45, 0]} castShadow receiveShadow><boxGeometry args={[w, h, d]} />
      <meshStandardMaterial map={def.brick ? tex.brick : tex.plaster} color={def.wall} roughness={0.92} /></mesh>
    <mesh position={[0, h + 1.55, 0]} rotation={[0, Math.PI / 4, 0]} scale={[w * 0.78, 2.2, d * 0.78]} castShadow>
      <coneGeometry args={[1, 1, 4]} /><meshStandardMaterial map={tex.roof} color={def.roof} roughness={0.95} flatShading /></mesh>
    <mesh position={[w * 0.28, h + 1.7, -d * 0.18]} castShadow><boxGeometry args={[0.55, 1.5, 0.55]} />
      <meshStandardMaterial map={tex.brick} roughness={1} /></mesh>
    <mesh position={[0, 1.32, d / 2 + 0.06]} castShadow><boxGeometry args={[1.05, 2.15, 0.12]} />
      <meshStandardMaterial map={tex.wood} color="#6d4525" roughness={0.85} /></mesh>
    <mesh position={[0.36, 1.3, d / 2 + 0.15]}><sphereGeometry args={[0.07, 10, 8]} /><meshStandardMaterial color="#f2c14e" metalness={0.85} roughness={0.25} /></mesh>
    <mesh position={[0, 0.14, d / 2 + 0.55]} receiveShadow><boxGeometry args={[1.7, 0.28, 1]} /><meshStandardMaterial map={tex.stone} roughness={1} /></mesh>
    <mesh position={[0, 2.72, d / 2 + 0.55]} rotation={[0.32, 0, 0]} castShadow><boxGeometry args={[2.3, 0.1, 1.25]} />
      <meshStandardMaterial map={tex.roof} color={def.roof} roughness={0.95} /></mesh>
    <WindowUnit position={[-w * 0.3, 1.95, d / 2 + 0.04]} />
    <WindowUnit position={[w * 0.3, 1.95, d / 2 + 0.04]} />
    <WindowUnit position={[w / 2 + 0.04, 1.95, 0]} ry={Math.PI / 2} />
    <WindowUnit position={[-w / 2 - 0.04, 1.95, 0]} ry={-Math.PI / 2} />
    {[-1, 1].map((s) => <mesh key={s} position={[s * (w / 2 + 0.7), 0.5, d / 2 + 1.1]} castShadow>
      <sphereGeometry args={[0.62, 12, 10]} /><meshStandardMaterial color="#3e7d3a" roughness={1} flatShading /></mesh>)}
  </group>
}
function TownHall({ tex }: { tex: ReturnType<typeof TEX> }) {
  return <group position={[-13, 0, 4]} rotation={[0, Math.PI / 2, 0]}>
    <mesh position={[0, 2.4, 0]} castShadow receiveShadow><boxGeometry args={[9, 4.8, 6]} />
      <meshStandardMaterial map={tex.plaster} color="#f3e2c0" roughness={0.9} /></mesh>
    <mesh position={[0, 5.9, 0]} rotation={[0, Math.PI / 4, 0]} scale={[7, 2.4, 4.9]} castShadow>
      <coneGeometry args={[1, 1, 4]} /><meshStandardMaterial map={tex.roof} color="#5d7a52" roughness={0.95} flatShading /></mesh>
    <mesh position={[0, 6.4, 0]} castShadow><boxGeometry args={[2.4, 6.4, 2.4]} />
      <meshStandardMaterial map={tex.brick} roughness={0.95} /></mesh>
    <mesh position={[0, 10.6, 0]} rotation={[0, Math.PI / 4, 0]} castShadow><coneGeometry args={[2.1, 2.6, 4]} />
      <meshStandardMaterial color="#3e6d5a" roughness={0.8} flatShading /></mesh>
    <mesh position={[0, 12.3, 0]}><sphereGeometry args={[0.3, 12, 10]} /><meshStandardMaterial color="#f2c14e" metalness={0.85} roughness={0.25} emissive="#aa7700" emissiveIntensity={0.4} /></mesh>
    <mesh position={[0, 8.3, 1.24]}><circleGeometry args={[0.85, 28]} /><meshStandardMaterial color="#fdf6e0" roughness={0.4} /></mesh>
    <mesh position={[0, 8.55, 1.3]} rotation={[0, 0, -0.7]}><boxGeometry args={[0.09, 0.62, 0.04]} /><meshStandardMaterial color="#2b2b33" /></mesh>
    <mesh position={[0.18, 8.3, 1.3]} rotation={[0, 0, Math.PI / 2.4]}><boxGeometry args={[0.09, 0.48, 0.04]} /><meshStandardMaterial color="#2b2b33" /></mesh>
    {[-3, 0, 3].map((x) => <group key={x}>
      <mesh position={[x, 1.7, 3.06]} castShadow><boxGeometry args={[1.3, 2.9, 0.14]} /><meshStandardMaterial map={tex.wood} color="#5d3d22" roughness={0.85} /></mesh>
      <mesh position={[x, 3.35, 3.06]}><circleGeometry args={[0.62, 20, 0, Math.PI]} /><meshStandardMaterial color="#bfe0ea" emissive="#ffd98a" emissiveIntensity={0.5} roughness={0.15} /></mesh>
    </group>)}
    {[-2.2, 2.2].map((x) => <mesh key={x} position={[x, 2.2, 3.45]} castShadow><cylinderGeometry args={[0.26, 0.3, 4.4, 12]} />
      <meshStandardMaterial map={tex.stone} roughness={0.9} /></mesh>)}
  </group>
}
function ShopBuilding({ tex }: { tex: ReturnType<typeof TEX> }) {
  const sign = useMemo(() => signTex('متجر ليلى 🛒', '#7a3b4f'), [])
  return <group position={[10.5, 0, 20]} rotation={[0, -Math.PI / 2, 0]}>
    <mesh position={[0, 2, 0]} castShadow receiveShadow><boxGeometry args={[7.6, 4, 5.6]} />
      <meshStandardMaterial map={tex.brick} color="#f0d7ba" roughness={0.92} /></mesh>
    <mesh position={[0, 5.1, 0]} rotation={[0, Math.PI / 4, 0]} scale={[5.9, 2.3, 4.5]} castShadow>
      <coneGeometry args={[1, 1, 4]} /><meshStandardMaterial map={tex.roof} color="#8e4a3a" roughness={0.95} flatShading /></mesh>
    <mesh position={[0, 3.65, 2.86]}><planeGeometry args={[4.6, 1.15]} /><meshStandardMaterial map={sign} roughness={0.7} /></mesh>
    <mesh position={[0, 2.75, 3.5]} rotation={[0.42, 0, 0]} castShadow><boxGeometry args={[6.4, 0.12, 1.9]} />
      <meshStandardMaterial color="#c94f6d" roughness={0.85} /></mesh>
    {[-2.6, 2.6].map((x) => <mesh key={x} position={[x, 1.35, 4.15]}><cylinderGeometry args={[0.08, 0.08, 2.7, 8]} /><meshStandardMaterial map={tex.wood} /></mesh>)}
    <mesh position={[-1.9, 1.45, 2.86]}><planeGeometry args={[2.2, 1.9]} />
      <meshStandardMaterial color="#bfe0ea" emissive="#ffd98a" emissiveIntensity={0.65} roughness={0.12} metalness={0.3} /></mesh>
    <mesh position={[1.7, 1.35, 2.86]} castShadow><boxGeometry args={[1.15, 2.5, 0.14]} /><meshStandardMaterial map={tex.wood} color="#4e7d5a" roughness={0.85} /></mesh>
    {[-2.9, -1.9, -0.9].map((x, i) => <mesh key={x} position={[x, 0.95, 3.3]}><sphereGeometry args={[0.3, 12, 10]} />
      <meshStandardMaterial color={['#f2c14e', '#2ec4b6', '#ff5d8f'][i]} emissive={['#f2c14e', '#2ec4b6', '#ff5d8f'][i]} emissiveIntensity={0.55} /></mesh>)}
    <mesh position={[0, 0.55, 3.35]} castShadow><boxGeometry args={[4.6, 1.1, 1]} /><meshStandardMaterial map={tex.wood} roughness={0.9} /></mesh>
  </group>
}

/* ---------------- roads, lamps, street furniture ---------------- */
function Roads({ tex }: { tex: ReturnType<typeof TEX> }) {
  const dashes = useMemo<Inst[]>(() => {
    const out: Inst[] = []
    for (const [x1, z1, x2, z2] of ROADS) {
      const len = Math.hypot(x2 - x1, z2 - z1), ang = Math.atan2(x2 - x1, z2 - z1)
      for (let d = 2.2; d < len - 1; d += 3.4) out.push({ p: [x1 + (x2 - x1) * d / len, 0.055, z1 + (z2 - z1) * d / len], s: [0.22, 1, 1.7], ry: ang })
    }
    return out
  }, [])
  const dashGeo = useMemo(() => new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), [])
  const dashMat = useMemo(() => new THREE.MeshBasicMaterial({ color: '#f7e9a0' }), [])
  return <group>
    {ROADS.map(([x1, z1, x2, z2, w], i) => {
      const len = Math.hypot(x2 - x1, z2 - z1), ang = Math.atan2(x2 - x1, z2 - z1)
      const walk = tex.sidewalk.clone(); walk.repeat.set(w / 2.2, len / 2.2); walk.needsUpdate = true
      const asph = tex.asphalt.clone(); asph.repeat.set(1, len / 7); asph.needsUpdate = true
      return <group key={i} position={[(x1 + x2) / 2, 0, (z1 + z2) / 2]} rotation={[0, ang, 0]}>
        <mesh position={[0, 0.025, 0]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
          <planeGeometry args={[w + 2.6, len]} /><meshStandardMaterial map={walk} roughness={1} /></mesh>
        <mesh position={[0, 0.045, 0]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
          <planeGeometry args={[w, len]} /><meshStandardMaterial map={asph} roughness={0.94} /></mesh>
        {[-1, 1].map((s) => <mesh key={s} position={[s * (w / 2 + 0.18), 0.09, 0]} receiveShadow>
          <boxGeometry args={[0.36, 0.18, len]} /><meshStandardMaterial color="#cfc9ba" roughness={1} /></mesh>)}
      </group>
    })}
    <Instanced geometry={dashGeo} material={dashMat} items={dashes} shadow={false} />
    {/* crosswalks */}
    {[[0, 24], [0, -2], [0, -14]].map(([x, z], i) => <group key={i} position={[x, 0.06, z]}>
      {[-2.2, -1.1, 0, 1.1, 2.2].map((o) => <mesh key={o} position={[o, 0, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[0.62, 3.4]} /><meshBasicMaterial color="#f4f1e6" transparent opacity={0.88} /></mesh>)}
    </group>)}
  </group>
}
const LAMP_POS: [number, number][] = [[-4.2, 38], [4.2, 30], [-4.2, 18], [4.2, 10], [-4.2, 2], [4.2, -8], [-4.2, -20], [4.2, -30],
  [-16, 20.4], [16, 27.6], [-16, 27.6], [-14, -5.6], [-24, 1.6], [14, -17.6], [26, -10.4]]
function Lamps() {
  return <group>{LAMP_POS.map(([x, z], i) => <group key={i} position={[x, 0, z]} rotation={[0, x < 0 ? Math.PI / 2 : -Math.PI / 2, 0]}>
    <mesh position={[0, 0.25, 0]}><cylinderGeometry args={[0.22, 0.3, 0.5, 10]} /><meshStandardMaterial color="#2f3a36" metalness={0.6} roughness={0.45} /></mesh>
    <mesh position={[0, 2.3, 0]} castShadow><cylinderGeometry args={[0.07, 0.1, 4.2, 8]} /><meshStandardMaterial color="#2f3a36" metalness={0.65} roughness={0.4} /></mesh>
    <mesh position={[0, 4.42, 0.55]} rotation={[Math.PI / 2.6, 0, 0]}><cylinderGeometry args={[0.05, 0.05, 1.25, 8]} /><meshStandardMaterial color="#2f3a36" metalness={0.65} roughness={0.4} /></mesh>
    <mesh position={[0, 4.28, 1.12]}><sphereGeometry args={[0.21, 14, 12]} />
      <meshStandardMaterial color="#fff2c4" emissive="#ffca6a" emissiveIntensity={1.5} roughness={0.3} /></mesh>
  </group>)}
    <pointLight position={[4.2, 4.2, 24]} intensity={10} color="#ffd98a" distance={15} />
    <pointLight position={[-4.2, 4.2, 2]} intensity={8} color="#ffd98a" distance={14} />
  </group>
}
function Fence({ from, to }: { from: [number, number]; to: [number, number] }) {
  const len = Math.hypot(to[0] - from[0], to[1] - from[1]), ang = Math.atan2(to[0] - from[0], to[1] - from[1])
  const posts = Math.max(2, Math.round(len / 1.6))
  return <group position={[(from[0] + to[0]) / 2, 0, (from[1] + to[1]) / 2]} rotation={[0, ang, 0]}>
    {[0.45, 0.85].map((y) => <mesh key={y} position={[0, y, 0]} castShadow><boxGeometry args={[0.09, 0.13, len]} />
      <meshStandardMaterial color="#f3ead6" roughness={0.85} /></mesh>)}
    {Array.from({ length: posts + 1 }).map((_, i) => <mesh key={i} position={[0, 0.55, -len / 2 + (i / posts) * len]} castShadow>
      <boxGeometry args={[0.14, 1.1, 0.14]} /><meshStandardMaterial color="#f7f0dd" roughness={0.85} /></mesh>)}
  </group>
}

/* ---------------- vegetation: forest, meadows, farms, flowers ---------------- */
function scatterPoints(n: number, seed: number, accept: (x: number, z: number) => boolean, rMax = 54) {
  const rnd = mulberry(seed); const out: [number, number][] = []
  for (let i = 0; i < n * 30 && out.length < n; i++) {
    const a = rnd() * Math.PI * 2, r = Math.sqrt(rnd()) * rMax
    const x = Math.cos(a) * r, z = Math.sin(a) * r
    if (accept(x, z)) out.push([x, z])
  }
  return out
}
function Vegetation() {
  const parts = useMemo(() => {
    const rnd = mulberry(2026)
    // broadleaf trees: forest clusters east/north + scattered meadow trees
    const treePts = scatterPoints(230, 101, (x, z) => clearOfWorld(x, z, 1.6) &&
      (x > 16 || z < -16 || rnd() > 0.55))
    const pinePts = scatterPoints(130, 202, (x, z) => clearOfWorld(x, z, 1.4) && (z < -18 || x > 30) && Math.hypot(x, z) > 20)
    const bushPts = scatterPoints(300, 303, (x, z) => clearOfWorld(x, z, 0.4))
    const flowerPts = scatterPoints(650, 404, (x, z) => clearOfWorld(x, z, -0.6) && Math.hypot(x, z) < 50)
    const tuftPts = scatterPoints(950, 505, (x, z) => clearOfWorld(x, z, -0.8))
    const rockPts = scatterPoints(110, 606, (x, z) => clearOfWorld(x, z, 0.2))
    const greens = ['#2f7d32', '#388e3c', '#43a047', '#2e6b34', '#558b2f', '#66a852']
    const trunks: Inst[] = [], canopies: Inst[] = [], pines: Inst[] = [], pineTrunks: Inst[] = []
    for (const [x, z] of treePts) {
      const s = 0.85 + rnd() * 0.9, th = 2.2 * s
      trunks.push({ p: [x, th / 2, z], s: [s, s, s], ry: rnd() * 6.3 })
      const c = greens[(rnd() * greens.length) | 0]
      canopies.push({ p: [x, th + 1.25 * s, z], s: [1.55 * s, 1.35 * s, 1.55 * s], ry: rnd() * 6.3, c })
      canopies.push({ p: [x + (rnd() - .5) * 1.7 * s, th + 0.75 * s, z + (rnd() - .5) * 1.7 * s], s: [1.05 * s, 0.9 * s, 1.05 * s], ry: rnd() * 6.3, c: greens[(rnd() * greens.length) | 0] })
      canopies.push({ p: [x + (rnd() - .5) * 1.4 * s, th + 1.9 * s, z + (rnd() - .5) * 1.4 * s], s: [0.95 * s, 0.85 * s, 0.95 * s], ry: rnd() * 6.3, c })
    }
    for (const [x, z] of pinePts) {
      const s = 0.9 + rnd() * 1.1
      pineTrunks.push({ p: [x, 0.9 * s, z], s: [s, s, s] })
      pines.push({ p: [x, 2.6 * s, z], s: [1.35 * s, 3.4 * s, 1.35 * s], ry: rnd() * 6.3, c: ['#1e5c3a', '#276b45', '#1b4d33'][(rnd() * 3) | 0] })
      pines.push({ p: [x, 4.1 * s, z], s: [0.9 * s, 2.4 * s, 0.9 * s], ry: rnd() * 6.3, c: '#2a7a4b' })
    }
    const bushes: Inst[] = bushPts.map(([x, z]) => { const s = 0.5 + rnd() * 0.85; return { p: [x, 0.34 * s, z], s: [s, s * 0.72, s], ry: rnd() * 6.3, c: greens[(rnd() * greens.length) | 0] } })
    const flowers: Inst[] = flowerPts.map(([x, z]) => ({ p: [x, 0.22, z], s: [1, 1, 1], c: ['#ff5d8f', '#ffd166', '#ffffff', '#c77dff', '#ff8c42'][(rnd() * 5) | 0] }))
    const tufts: Inst[] = tuftPts.map(([x, z]) => { const s = 0.7 + rnd() * 0.9; return { p: [x, 0.26 * s, z], s: [s, s, s], ry: rnd() * 6.3, c: greens[(rnd() * greens.length) | 0] } })
    const rocks: Inst[] = rockPts.map(([x, z]) => { const s = 0.35 + rnd() * 1.1; return { p: [x, 0.18 * s, z], s: [s, s * 0.7, s], ry: rnd() * 6.3, c: ['#8d8d84', '#7a7a72', '#9a9a90'][(rnd() * 3) | 0] } })
    // reeds around the lake shore
    const reeds: Inst[] = []
    for (let i = 0; i < 170; i++) { const a = rnd() * Math.PI * 2, rr = 0.97 + rnd() * 0.1
      reeds.push({ p: [LAKE.x + Math.cos(a) * LAKE.rx * rr, 0.55, LAKE.z + Math.sin(a) * LAKE.rz * rr], s: [1, 0.8 + rnd() * 0.9, 1], ry: rnd() * 6.3, c: ['#4e8d4a', '#67a852', '#8a9a4a'][(rnd() * 3) | 0] }) }
    // farm crops in rows
    const crops: Inst[] = []
    for (let fx = 17; fx < 35; fx += 1.35) for (let fz = 29; fz < 41; fz += 1.15)
      crops.push({ p: [fx + (rnd() - .5) * .4, 0.42, fz + (rnd() - .5) * .4], s: [1, 0.85 + rnd() * 0.5, 1], c: ['#d9b84a', '#c9a83a', '#e8cc6a'][(rnd() * 3) | 0] })
    for (let fx = -31; fx < -15; fx += 1.35) for (let fz = 29; fz < 40; fz += 1.15)
      crops.push({ p: [fx + (rnd() - .5) * .4, 0.4, fz + (rnd() - .5) * .4], s: [1, 0.8 + rnd() * 0.5, 1], c: ['#5da244', '#6db354', '#4d8f3a'][(rnd() * 3) | 0] })
    return { trunks, canopies, pines, pineTrunks, bushes, flowers, tufts, rocks, reeds, crops }
  }, [])
  const geo = useMemo(() => ({
    trunk: new THREE.CylinderGeometry(0.16, 0.3, 2.2, 7),
    canopy: new THREE.IcosahedronGeometry(1, 1),
    pine: new THREE.ConeGeometry(1, 1, 9),
    bush: new THREE.IcosahedronGeometry(0.85, 1),
    flower: new THREE.SphereGeometry(0.13, 8, 7),
    tuft: new THREE.ConeGeometry(0.3, 0.62, 6),
    rock: new THREE.DodecahedronGeometry(0.62, 0),
    reed: new THREE.CylinderGeometry(0.025, 0.05, 1.25, 5),
    crop: new THREE.ConeGeometry(0.3, 0.9, 6),
  }), [])
  const mat = useMemo(() => ({
    trunk: new THREE.MeshStandardMaterial({ color: '#6d4c33', roughness: 1, flatShading: true }),
    leaf: new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.95, flatShading: true }),
    flower: new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.7, emissive: '#442200', emissiveIntensity: 0.25 }),
    rock: new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 1, flatShading: true }),
  }), [])
  return <group>
    <Instanced geometry={geo.trunk} material={mat.trunk} items={parts.trunks} />
    <Instanced geometry={geo.trunk} material={mat.trunk} items={parts.pineTrunks} />
    <Instanced geometry={geo.canopy} material={mat.leaf} items={parts.canopies} />
    <Instanced geometry={geo.pine} material={mat.leaf} items={parts.pines} />
    <Instanced geometry={geo.bush} material={mat.leaf} items={parts.bushes} shadow={false} />
    <Instanced geometry={geo.flower} material={mat.flower} items={parts.flowers} shadow={false} />
    <Instanced geometry={geo.tuft} material={mat.leaf} items={parts.tufts} shadow={false} />
    <Instanced geometry={geo.rock} material={mat.rock} items={parts.rocks} />
    <Instanced geometry={geo.reed} material={mat.leaf} items={parts.reeds} shadow={false} />
    <Instanced geometry={geo.crop} material={mat.leaf} items={parts.crops} shadow={false} />
  </group>
}

/* ---------------- water: animated lake, dock, boat, waterfall ---------------- */
const waterVert = `varying vec2 vUv; varying vec3 vPos;
  void main(){ vUv=uv; vec4 wp=modelMatrix*vec4(position,1.0); vPos=wp.xyz;
  gl_Position=projectionMatrix*viewMatrix*wp; }`
const waterFrag = `uniform float uTime; varying vec2 vUv; varying vec3 vPos;
  void main(){
    float w1=sin(vPos.x*1.4+uTime*1.6)*sin(vPos.z*1.7-uTime*1.25);
    float w2=sin((vPos.x+vPos.z)*3.1-uTime*2.2);
    float sparkle=smoothstep(0.86,1.0,w1*w2);
    vec3 deep=vec3(0.05,0.32,0.48); vec3 shallow=vec3(0.16,0.62,0.72);
    float edge=smoothstep(0.5,0.18,length(vUv-0.5));
    vec3 col=mix(shallow,deep,edge)+sparkle*vec3(0.55,0.62,0.6)+w1*0.035;
    gl_FragColor=vec4(col,0.88);
  }`
function Water() {
  const matRef = useRef<THREE.ShaderMaterial>(null)
  const fallsRef = useRef<THREE.MeshStandardMaterial>(null)
  const fallsTex = useMemo(() => canvasTex(128, (g, s) => {
    g.fillStyle = 'rgba(170,220,240,0.85)'; g.fillRect(0, 0, s, s)
    const rnd = mulberry(77); g.strokeStyle = 'rgba(255,255,255,0.9)'; g.lineWidth = 3
    for (let i = 0; i < 26; i++) { const x = rnd() * s; g.beginPath(); g.moveTo(x, 0); g.lineTo(x + rnd() * 8 - 4, s); g.stroke() }
  }, 1, 2), [])
  useFrame((state) => {
    if (matRef.current) matRef.current.uniforms.uTime.value = state.clock.elapsedTime
    fallsTex.offset.y = -(state.clock.elapsedTime * 0.55 % 1)
  })
  return <group>
    {/* sandy shore + lake */}
    <mesh position={[LAKE.x, 0.02, LAKE.z]} rotation={[-Math.PI / 2, 0, 0]} scale={[LAKE.rx + 2.2, LAKE.rz + 2.2, 1]} receiveShadow>
      <circleGeometry args={[1, 48]} /><meshStandardMaterial color="#e8d9a8" roughness={1} /></mesh>
    <mesh position={[LAKE.x, 0.09, LAKE.z]} rotation={[-Math.PI / 2, 0, 0]} scale={[LAKE.rx, LAKE.rz, 1]}>
      <circleGeometry args={[1, 56]} />
      <shaderMaterial ref={matRef} vertexShader={waterVert} fragmentShader={waterFrag}
        uniforms={{ uTime: { value: 0 } }} transparent depthWrite={false} />
    </mesh>
    {/* east pond */}
    <mesh position={[31, 0.07, 4]} rotation={[-Math.PI / 2, 0, 0]} scale={[6.5, 4.6, 1]}>
      <circleGeometry args={[1, 40]} />
      <meshStandardMaterial color="#2a9db8" roughness={0.12} metalness={0.25} transparent opacity={0.9} /></mesh>
    <mesh position={[31, 0.03, 4]} rotation={[-Math.PI / 2, 0, 0]} scale={[7.6, 5.6, 1]} receiveShadow>
      <circleGeometry args={[1, 40]} /><meshStandardMaterial color="#e8d9a8" roughness={1} /></mesh>
    {/* wooden dock + boat on the lake's east shore */}
    <group position={[-24.5, 0, 10]} rotation={[0, Math.PI / 2, 0]}>
      {Array.from({ length: 9 }).map((_, i) => <mesh key={i} position={[0, 0.42, -i * 0.85]} castShadow receiveShadow>
        <boxGeometry args={[2.2, 0.14, 0.78]} /><meshStandardMaterial color={i % 2 ? '#8a6238' : '#966c3e'} roughness={0.95} /></mesh>)}
      {[-0.95, 0.95].map((x) => [0, -3.4, -6.8].map((z) => <mesh key={x + '' + z} position={[x, 0.1, z]}>
        <cylinderGeometry args={[0.11, 0.11, 1.1, 8]} /><meshStandardMaterial color="#5d3d22" roughness={1} /></mesh>))}
      <group position={[2.1, 0.18, -5.4]} rotation={[0, 0.35, 0]}>
        <mesh castShadow scale={[1, 0.55, 2.1]}><cylinderGeometry args={[0.85, 0.45, 1.1, 10]} />
          <meshStandardMaterial color="#7a4a2b" roughness={0.85} flatShading /></mesh>
        <mesh position={[0, 0.42, 0]} scale={[0.82, 0.3, 1.85]}><cylinderGeometry args={[0.8, 0.8, 0.5, 10]} />
          <meshStandardMaterial color="#a9743f" roughness={0.9} flatShading /></mesh>
        <mesh position={[0, 1.7, 0]}><cylinderGeometry args={[0.05, 0.06, 2.6, 8]} /><meshStandardMaterial color="#5d3d22" /></mesh>
        <mesh position={[0.02, 1.75, 0.55]} rotation={[0, Math.PI / 2, 0]}>
          <bufferGeometry>
            <bufferAttribute attach="attributes-position" args={[new Float32Array([0, 1.1, 0, 0, -1, 0, 1.35, -1, 0]), 3]} />
            <bufferAttribute attach="attributes-normal" args={[new Float32Array([1, 0, 0, 1, 0, 0, 1, 0, 0]), 3]} />
          </bufferGeometry>
          <meshStandardMaterial color="#fdf6e0" side={THREE.DoubleSide} roughness={0.8} /></mesh>
      </group>
    </group>
    {/* waterfall cliff in the north-east forest */}
    <group position={[43, 0, -31]}>
      <mesh position={[0, 3.4, -2.4]} castShadow receiveShadow><dodecahedronGeometry args={[5.4, 0]} />
        <meshStandardMaterial color="#7d8474" roughness={1} flatShading /></mesh>
      <mesh position={[-2.6, 2.2, -1.2]} castShadow><dodecahedronGeometry args={[3.4, 0]} />
        <meshStandardMaterial color="#6d7a66" roughness={1} flatShading /></mesh>
      <mesh position={[0.4, 3.1, 0.6]} rotation={[0.14, 0, 0]}>
        <planeGeometry args={[2.1, 6.4]} />
        <meshStandardMaterial ref={fallsRef} map={fallsTex} transparent opacity={0.82} roughness={0.15} side={THREE.DoubleSide} depthWrite={false} /></mesh>
      <mesh position={[0.4, 0.1, 2.6]} rotation={[-Math.PI / 2, 0, 0]} scale={[3.6, 2.6, 1]}>
        <circleGeometry args={[1, 32]} /><meshStandardMaterial color="#3fb6c9" roughness={0.12} transparent opacity={0.92} /></mesh>
      {[-1, 0, 1].map((i) => <mesh key={i} position={[0.4 + i * 0.8, 0.32, 1.5]} scale={[1, 0.55, 1]}>
        <sphereGeometry args={[0.55, 12, 10]} /><meshStandardMaterial color="#ffffff" transparent opacity={0.75} roughness={0.4} /></mesh>)}
    </group>
  </group>
}

/* ---------------- signal towers (beacons) ---------------- */
function SignalTower({ index, lit, tex }: { index: number; lit: boolean; tex: ReturnType<typeof TEX> }) {
  const lamp = lit ? '#51d88a' : '#8a9a8d'
  if (index === 0) return <group> {/* lighthouse by the lake */}
    {[0, 1, 2, 3].map((i) => <mesh key={i} position={[0, 1 + i * 1.9, 0]} castShadow>
      <cylinderGeometry args={[1.55 - i * 0.16, 1.72 - i * 0.16, 1.92, 18]} />
      <meshStandardMaterial color={i % 2 ? '#f4f1e6' : '#c94f4f'} roughness={0.8} /></mesh>)}
    <mesh position={[0, 8.85, 0]} castShadow><cylinderGeometry args={[1.35, 1.35, 0.28, 18]} /><meshStandardMaterial color="#2f3a36" metalness={0.5} roughness={0.5} /></mesh>
    <mesh position={[0, 9.75, 0]}><cylinderGeometry args={[0.82, 0.82, 1.5, 12]} />
      <meshStandardMaterial color={lamp} emissive={lamp} emissiveIntensity={lit ? 2.6 : 0.25} roughness={0.2} transparent opacity={0.94} /></mesh>
    <mesh position={[0, 11, 0]} castShadow><coneGeometry args={[1.25, 1.3, 14]} /><meshStandardMaterial color="#2f3a36" roughness={0.7} flatShading /></mesh>
    <mesh position={[0, 1.15, 1.62]}><boxGeometry args={[0.85, 1.9, 0.14]} /><meshStandardMaterial map={tex.wood} color="#4a3220" /></mesh>
  </group>
  if (index === 1) return <group> {/* stone tower in the forest */}
    <mesh position={[0, 3.6, 0]} castShadow receiveShadow><cylinderGeometry args={[1.5, 1.95, 7.2, 14]} />
      <meshStandardMaterial map={tex.stone} roughness={1} /></mesh>
    <mesh position={[0, 7.45, 0]} castShadow><cylinderGeometry args={[1.95, 1.95, 0.5, 14]} /><meshStandardMaterial map={tex.stone} roughness={1} /></mesh>
    {Array.from({ length: 8 }).map((_, i) => { const a = i / 8 * Math.PI * 2
      return <mesh key={i} position={[Math.cos(a) * 1.75, 8.05, Math.sin(a) * 1.75]} castShadow>
        <boxGeometry args={[0.55, 0.75, 0.4]} /><meshStandardMaterial map={tex.stone} roughness={1} /></mesh> })}
    <mesh position={[0, 8.9, 0]} castShadow><coneGeometry args={[1.7, 1.9, 12]} /><meshStandardMaterial map={tex.roof} color="#5d7a52" roughness={0.95} flatShading /></mesh>
    <mesh position={[0, 4.6, 1.72]}><planeGeometry args={[0.62, 0.95]} /><meshStandardMaterial color="#ffe9a8" emissive="#ffca6a" emissiveIntensity={lit ? 1.8 : 0.4} /></mesh>
    <mesh position={[0, 1.2, 1.86]}><boxGeometry args={[0.95, 2.1, 0.14]} /><meshStandardMaterial map={tex.wood} color="#4a3220" /></mesh>
    {[-1.4, 1.3].map((x, i) => <mesh key={i} position={[x, 1.1 + i * 1.6, 1.35]}><sphereGeometry args={[0.75, 10, 8]} />
      <meshStandardMaterial color="#3e7d3a" roughness={1} flatShading /></mesh>)}
  </group>
  return <group> {/* wooden watchtower in the north forest */}
    {[-1, 1].map((sx) => [-1, 1].map((sz) => <mesh key={sx + '' + sz} position={[sx * 1.15, 2.9, sz * 1.15]} rotation={[sz * 0.1, 0, -sx * 0.1]} castShadow>
      <cylinderGeometry args={[0.14, 0.18, 5.9, 8]} /><meshStandardMaterial map={tex.wood} roughness={1} /></mesh>))}
    <mesh position={[0, 5.95, 0]} castShadow receiveShadow><boxGeometry args={[3.6, 0.3, 3.6]} /><meshStandardMaterial map={tex.wood} roughness={0.95} /></mesh>
    {[-1.65, 1.65].map((x) => <mesh key={x} position={[x, 6.65, 0]}><boxGeometry args={[0.1, 1.1, 3.5]} /><meshStandardMaterial map={tex.wood} /></mesh>)}
    {[-1.65, 1.65].map((z) => <mesh key={z} position={[0, 6.65, z]}><boxGeometry args={[3.5, 1.1, 0.1]} /><meshStandardMaterial map={tex.wood} /></mesh>)}
    <mesh position={[0, 8.6, 0]} rotation={[0, Math.PI / 4, 0]} scale={[3.1, 1.7, 3.1]} castShadow>
      <coneGeometry args={[1, 1, 4]} /><meshStandardMaterial map={tex.roof} color="#7a5a34" roughness={1} flatShading /></mesh>
    {[-1.45, 1.45].map((x) => [-1.45, 1.45].map((z) => <mesh key={x + '' + z} position={[x, 7.35, z]}>
      <cylinderGeometry args={[0.09, 0.09, 2.5, 8]} /><meshStandardMaterial map={tex.wood} /></mesh>))}
    <mesh position={[0, 3.1, 1.32]} rotation={[0.42, 0, 0]} castShadow><boxGeometry args={[1.1, 6.2, 0.14]} />
      <meshStandardMaterial map={tex.wood} roughness={1} /></mesh>
  </group>
}

/* ---------------- enemies (green-world adapted) ---------------- */
type EnemyKind = 'scorpion' | 'wolf' | 'husk' | 'bandit'
interface Enemy { id: number; kind: EnemyKind; pos: THREE.Vector3; home: THREE.Vector3; hp: number; max: number; speed: number; dmg: number; atkCd: number; dead: number; flash: number }
const ENEMY_DEFS: { kind: EnemyKind; pos: [number, number]; hp: number; speed: number; dmg: number }[] = [
  ...([[-26, 2], [-44, -10], [20, 2], [30, -26], [-14, -20]] as [number, number][]).map((pos) => ({ kind: 'scorpion' as const, pos, hp: 70, speed: 2.6, dmg: 8 })),
  ...([[16, -18], [-24, -26], [38, 12], [-16, 40]] as [number, number][]).map((pos) => ({ kind: 'wolf' as const, pos, hp: 100, speed: 3.6, dmg: 12 })),
  ...([[8, -38], [-8, -40], [34, -34]] as [number, number][]).map((pos) => ({ kind: 'husk' as const, pos, hp: 150, speed: 2.2, dmg: 18 })),
  ...([[26, -4], [30, 20], [-30, 18]] as [number, number][]).map((pos) => ({ kind: 'bandit' as const, pos, hp: 130, speed: 3.1, dmg: 15 })),
]
function EnemyMesh({ kind }: { kind: EnemyKind }) {
  if (kind === 'bandit') return <><Person color="#3a3a42" hat="#1c1c22" scarf="#8e2434" />
    <mesh position={[0.42, 1.05, 0.25]} rotation={[Math.PI / 2.3, 0, 0]}><cylinderGeometry args={[0.045, 0.045, 0.62, 8]} /><meshStandardMaterial color="#222" metalness={0.7} roughness={0.35} /></mesh></>
  if (kind === 'husk') return <mesh position={[0, 0.9, 0]}><capsuleGeometry args={[0.36, 0.8, 6, 12]} /><meshStandardMaterial color="#4a5d43" roughness={1} /></mesh>
  if (kind === 'wolf') return <group>
    <mesh position={[0, 0.62, 0]} rotation={[Math.PI / 2, 0, 0]} castShadow><capsuleGeometry args={[0.34, 0.85, 6, 12]} /><meshStandardMaterial color="#6b6259" roughness={1} flatShading /></mesh>
    <mesh position={[0, 0.85, 0.78]}><coneGeometry args={[0.3, 0.62, 8]} /><meshStandardMaterial color="#7d7469" flatShading /></mesh>
    <mesh position={[-0.16, 1.12, 0.62]}><coneGeometry args={[0.1, 0.28, 6]} /><meshStandardMaterial color="#554d44" /></mesh>
    <mesh position={[0.16, 1.12, 0.62]}><coneGeometry args={[0.1, 0.28, 6]} /><meshStandardMaterial color="#554d44" /></mesh>
    {[-0.22, 0.22].map((x) => [-0.4, 0.42].map((z) => <mesh key={x + '' + z} position={[x, 0.26, z]}><capsuleGeometry args={[0.09, 0.34, 4, 8]} /><meshStandardMaterial color="#554d44" /></mesh>))}
    <mesh position={[0, 0.78, -0.78]} rotation={[-0.8, 0, 0]}><capsuleGeometry args={[0.09, 0.5, 4, 8]} /><meshStandardMaterial color="#554d44" /></mesh></group>
  // forest spider (keeps 'scorpion' loot id)
  return <group>
    <mesh position={[0, 0.55, -0.25]} scale={[1, 0.8, 1.3]} castShadow><sphereGeometry args={[0.55, 16, 12]} /><meshStandardMaterial color="#2e2438" roughness={0.6} flatShading /></mesh>
    <mesh position={[0, 0.5, 0.55]} castShadow><sphereGeometry args={[0.36, 14, 12]} /><meshStandardMaterial color="#3d2f4d" roughness={0.6} flatShading /></mesh>
    {[-0.14, 0.14].map((x) => <mesh key={x} position={[x, 0.62, 0.88]}><sphereGeometry args={[0.07, 8, 8]} />
      <meshStandardMaterial color="#ff5147" emissive="#ff2a1e" emissiveIntensity={2.2} /></mesh>)}
    {[-1, 1].map((s) => [-0.55, -0.18, 0.2, 0.58].map((z, i) => <mesh key={s + '' + i} position={[s * 0.85, 0.42, z]} rotation={[0, s * (0.5 - i * 0.32), s * 1.05]}>
      <capsuleGeometry args={[0.05, 0.95, 4, 6]} /><meshStandardMaterial color="#241b30" roughness={0.8} /></mesh>))}
  </group>
}
function Clouds() {
  const ref = useRef<THREE.Group>(null)
  const puffs = useMemo(() => { const rnd = mulberry(88); return Array.from({ length: 14 }).map(() => ({
    p: [(rnd() - .5) * 190, 30 + rnd() * 14, (rnd() - .5) * 190] as [number, number, number], s: 4 + rnd() * 6 })) }, [])
  useFrame((state) => { if (ref.current) ref.current.position.x = (state.clock.elapsedTime * 0.55) % 40 })
  return <group ref={ref}>{puffs.map((c, i) => <group key={i} position={c.p}>
    {[0, 1, 2].map((j) => <mesh key={j} position={[(j - 1) * c.s * 0.62, j === 1 ? c.s * 0.16 : 0, 0]} scale={[1.5, 0.52, 1]}>
      <sphereGeometry args={[c.s * (j === 1 ? 0.62 : 0.46), 14, 10]} />
      <meshStandardMaterial color="#ffffff" transparent opacity={0.88} roughness={1} flatShading /></mesh>)}
  </group>)}</group>
}

export default function Scene() {
  const tex = useMemo(TEX, [])
  const terrain = useMemo(terrainGeometry, [])
  const playerRef = useRef<THREE.Group>(null); const companionRef = useRef<THREE.Group>(null)
  const enemyRefs = useRef<(THREE.Group | null)[]>([]); const barRefs = useRef<(THREE.Mesh | null)[]>([])
  const crateRefs = useRef<(THREE.Mesh | null)[]>([]); const pingRef = useRef<THREE.Mesh>(null)
  const tracerRef = useRef<THREE.Mesh>(null); const muzzleRef = useRef<THREE.PointLight>(null)
  const phys = useRef<{ world: RAPIER.World; player: RAPIER.RigidBody; crates: RAPIER.RigidBody[] } | null>(null)
  const enemies = useRef<Enemy[]>(ENEMY_DEFS.map((d, i) => ({ id: i, kind: d.kind, pos: new THREE.Vector3(d.pos[0], 0, d.pos[1]), home: new THREE.Vector3(d.pos[0], 0, d.pos[1]), hp: d.hp, max: d.hp, speed: d.speed, dmg: d.dmg, atkCd: 0, dead: 0, flash: 0 })))
  const keys = useRef<Record<string, boolean>>({}); const shootCd = useRef(0); const posTick = useRef(0)
  const { camera } = useThree()
  const beacons = useGame((s) => s.beacons); const ending = useGame((s) => s.ending); const choice1 = useGame((s) => s.choice1)
  const outfit = OUTFITS.find((o) => o.id === useGame((s) => s.outfit)) ?? OUTFITS[0]
  const weapon = WEAPONS.find((w) => w.id === useGame((s) => s.weapon)) ?? WEAPONS[0]
  const chestsOpened = useGame((s) => s.chestsOpened)
  const townSign = useMemo(() => signTex('🌳 نبضة خضراء', '#2e5d3a'), [])

  useEffect(() => {
    let cancelled = false
    ;(async () => {
      await RAPIER.init(); if (cancelled) return
      const world = new RAPIER.World({ x: 0, y: -18, z: 0 })
      const ground = world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(0, -0.5, 0))
      world.createCollider(RAPIER.ColliderDesc.cuboid(95, 0.5, 95), ground)
      for (let i = 0; i < 40; i++) { const a = (i / 40) * Math.PI * 2
        const wall = world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(Math.cos(a) * WORLD_R, 2, Math.sin(a) * WORLD_R).setRotation({ x: 0, y: Math.sin(-a / 2), z: 0, w: Math.cos(-a / 2) }))
        world.createCollider(RAPIER.ColliderDesc.cuboid(5, 3, 0.5), wall) }
      const solids: [number, number, number, number][] = [
        [0, 0, 1.1, 1.1],
        ...BEACON_POS.map(([x, , z]) => [x, z, 1.7, 1.7] as [number, number, number, number]),
        ...HOUSES.map((h) => [h.pos[0], h.pos[1], h.w / 2 + 0.3, h.d / 2 + 0.3] as [number, number, number, number]),
        [10.5, 20, 3.1, 4.1], [-13, 4, 3.4, 4.8], [SHOP_POS[0], SHOP_POS[1] + 1.6, 2.4, 0.8],
      ]
      for (const [x, z, hx, hz] of solids) { const b = world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(x, 1.8, z)); world.createCollider(RAPIER.ColliderDesc.cuboid(hx, 1.8, hz), b) }
      const player = world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(...((SHOT && SHOT_POS[SHOT]) ? [SHOT_POS[SHOT][0], 1.2, SHOT_POS[SHOT][1]] as [number,number,number] : [0, 1.2, 34] as [number,number,number])).lockRotations().setLinearDamping(0.4))
      world.createCollider(RAPIER.ColliderDesc.ball(0.42).setFriction(0.9), player)
      const crates: RAPIER.RigidBody[] = []
      ;[[-3, 20], [7, 16], [-14, -16]].forEach(([x, z]) => { const c = world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(x, 0.6, z)); world.createCollider(RAPIER.ColliderDesc.cuboid(0.45, 0.45, 0.45).setDensity(0.6), c); crates.push(c) })
      phys.current = { world, player, crates }; useGame.getState().setReady(true)
      try {
        const { init, NavMeshQuery } = await import('recast-navigation'); const { generateSoloNavMesh } = await import('recast-navigation/generators'); await init()
        const { success, navMesh } = generateSoloNavMesh(new Float32Array([-54, 0, -54, 54, 0, -54, 54, 0, 54, -54, 0, 54]), new Uint32Array([0, 2, 1, 0, 3, 2]))
        if (!success) throw new Error('nav')
        const q = new NavMeshQuery(navMesh); const res: any = q.computePath({ x: 0, y: 0, z: 30 }, { x: -30, y: 0, z: -2 })
        useGame.getState().setRecast(`Recast: ${res.success ? res.path.length : 0} pts`)
      } catch { useGame.getState().setRecast('Recast fallback') }
    })()
    const down = (e: KeyboardEvent) => { keys.current[e.code] = true; if (e.code === 'KeyF') input.attack = true; if (e.code === 'KeyQ') useGame.getState().usePotion() }
    const up = (e: KeyboardEvent) => { keys.current[e.code] = false }
    window.addEventListener('keydown', down); window.addEventListener('keyup', up)
    return () => { cancelled = true; window.removeEventListener('keydown', down); window.removeEventListener('keyup', up) }
  }, [])

  useFrame((state, delta) => {
    const p = phys.current; const dt = Math.min(delta, 0.033); if (!p) return
    const g = useGame.getState(); const k = keys.current
    if (g.dead) { p.player.setTranslation({ x: 0, y: 1.2, z: 34 }, true); g.respawn() }
    const frozen = !!(g.dialogue || g.memory || g.shopOpen || g.npcTalk || g.ending)
    const mx = frozen ? 0 : ((k.KeyD || k.ArrowRight) ? 1 : 0) - ((k.KeyA || k.ArrowLeft) ? 1 : 0) + input.x
    const mz = frozen ? 0 : ((k.KeyS || k.ArrowDown) ? 1 : 0) - ((k.KeyW || k.ArrowUp) ? 1 : 0) + input.z
    const mag = Math.min(1, Math.hypot(mx, mz)); const len = Math.hypot(mx, mz) || 1
    const speed = (k.ShiftLeft || input.sprint) ? 9.6 : 6.6
    const vel = p.player.linvel(); const pos = p.player.translation()
    const grounded = pos.y < 0.68 && Math.abs(vel.y) < 1.4
    p.player.setLinvel({ x: (mx / len) * speed * mag, y: vel.y, z: (mz / len) * speed * mag }, true)
    if (!frozen && (k.Space || input.jump) && grounded) { p.player.setLinvel({ x: vel.x, y: 7.6, z: vel.z }, true); input.jump = false; void toneChime(['C5']) }
    p.world.timestep = dt; p.world.step()
    const pp = p.player.translation(); const ppos = new THREE.Vector3(pp.x, 0, pp.z)
    if (playerRef.current) { playerRef.current.position.set(pp.x, pp.y - 0.42 + (mag > 0.1 && grounded ? Math.abs(Math.sin(state.clock.elapsedTime * 10)) * 0.08 : 0), pp.z)
      if (mag > 0.1) playerRef.current.rotation.y = Math.atan2(mx, mz) }
    p.crates.forEach((c, i) => { const m = crateRefs.current[i]; if (!m) return; const t = c.translation(), r = c.rotation(); m.position.set(t.x, t.y, t.z); m.quaternion.set(r.x, r.y, r.z, r.w) })
    if (companionRef.current) { const target = ppos.clone().add(new THREE.Vector3(Math.sin(state.clock.elapsedTime * 0.7) * 2.2, 0, Math.cos(state.clock.elapsedTime * 0.7) * 2.2))
      companionRef.current.position.lerp(new THREE.Vector3(target.x, 2.1 + Math.sin(state.clock.elapsedTime * 3.2) * 0.18, target.z), 1 - Math.pow(0.02, dt)) }

    shootCd.current -= dt
    if (!frozen && input.attack && shootCd.current <= 0) {
      input.attack = false; shootCd.current = weapon.cooldown
      if (g.spendAmmo()) {
        void toneChime(['A2', 'E3'])
        let best: Enemy | null = null; let bd = weapon.range
        for (const e of enemies.current) { if (e.dead > 0) continue; const d = e.pos.distanceTo(ppos); if (d < bd) { bd = d; best = e } }
        const from = new THREE.Vector3(pp.x, pp.y + 0.75, pp.z)
        const to = best ? best.pos.clone().setY(1) : from.clone().add(new THREE.Vector3(Math.sin(playerRef.current?.rotation.y ?? 0), 0, Math.cos(playerRef.current?.rotation.y ?? 0)).multiplyScalar(weapon.range))
        if (tracerRef.current) { const mid = from.clone().add(to).multiplyScalar(0.5); tracerRef.current.position.copy(mid)
          tracerRef.current.scale.set(1, from.distanceTo(to), 1); tracerRef.current.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), to.clone().sub(from).normalize()); tracerRef.current.visible = true
          setTimeout(() => { if (tracerRef.current) tracerRef.current.visible = false }, 90) }
        if (muzzleRef.current) { muzzleRef.current.position.copy(from); muzzleRef.current.intensity = 30; setTimeout(() => { if (muzzleRef.current) muzzleRef.current.intensity = 0 }, 70) }
        if (playerRef.current && best) playerRef.current.rotation.y = Math.atan2(best.pos.x - pp.x, best.pos.z - pp.z)
        if (best) { best.hp -= weapon.damage; best.flash = 0.15
          best.pos.add(best.pos.clone().sub(ppos).setY(0).normalize().multiplyScalar(0.7))
          if (best.hp <= 0) { best.dead = 18; g.killEnemy(best.kind) } }
      }
    }
    for (const e of enemies.current) {
      const grp = enemyRefs.current[e.id]; const bar = barRefs.current[e.id]
      if (e.dead > 0) { e.dead -= dt; if (grp) { grp.visible = e.dead > 17.4; grp.rotation.x = Math.min(Math.PI / 2, grp.rotation.x + dt * 6) }
        if (e.dead <= 0) { e.hp = e.max; e.pos.copy(e.home); if (grp) { grp.visible = true; grp.rotation.x = 0 } } continue }
      const d = e.pos.distanceTo(ppos); e.atkCd -= dt; e.flash = Math.max(0, e.flash - dt)
      if (!frozen && d < 17 && d > 1.55) { const dir = ppos.clone().sub(e.pos).setY(0).normalize(); e.pos.add(dir.multiplyScalar(e.speed * dt)) }
      else if (d >= 17) { const dir = e.home.clone().sub(e.pos).setY(0); if (dir.length() > 1) e.pos.add(dir.normalize().multiplyScalar(e.speed * 0.4 * dt)) }
      if (!frozen && d <= 1.8 && e.atkCd <= 0) { e.atkCd = 1.15; g.hurt(e.dmg); void toneChime(['C3']) }
      if (grp) { grp.position.set(e.pos.x, Math.abs(Math.sin(state.clock.elapsedTime * 7 + e.id)) * (d < 17 ? 0.09 : 0.02), e.pos.z)
        grp.rotation.y = Math.atan2(ppos.x - e.pos.x, ppos.z - e.pos.z); grp.scale.setScalar(e.flash > 0 ? 1.13 : 1) }
      if (bar) { const f = Math.max(0, e.hp / e.max); bar.scale.x = f; bar.position.x = -(1 - f) * 0.55; (bar.material as THREE.MeshBasicMaterial).color.set(f > 0.45 ? '#51d88a' : f > 0.2 ? '#f2c14e' : '#ff5147') }
    }
    let near = -1; BEACON_POS.forEach(([x, , z], i) => { if (Math.hypot(pp.x - x, pp.z - z) < 4) near = i })
    const nearObelisk = Math.hypot(pp.x, pp.z) < 3.6
    let nearChest = -1; CHEST_POS.forEach(([x, z], i) => { if (Math.hypot(pp.x - x, pp.z - z) < 2.6) nearChest = i })
    const nearNpc = NPCS.find((n) => Math.hypot(pp.x - n.pos[0], pp.z - n.pos[1]) < 3.2)?.id ?? ''
    g.setNear(near, nearObelisk); g.setNear2(Math.hypot(pp.x - SHOP_POS[0], pp.z - SHOP_POS[1]) < 4.5, nearNpc, nearChest)
    if (!frozen && (k.KeyE || input.interact)) { input.interact = false; k.KeyE = false
      if (near >= 0 && !g.beacons[near]) g.activateBeacon(near)
      else if (nearChest >= 0 && !g.chestsOpened.includes(nearChest)) g.openChest(nearChest)
      else if (nearNpc === 'layla' || Math.hypot(pp.x - SHOP_POS[0], pp.z - SHOP_POS[1]) < 4.5) g.toggleShop(true)
      else if (nearNpc) g.talkNpc(nearNpc)
      else if (nearObelisk) g.openObelisk() }
    posTick.current += dt
    if (posTick.current > 0.25) { posTick.current = 0
      const zone = [...ZONES].sort((a, b) => Math.hypot(pp.x - a.pos[0], pp.z - a.pos[1]) - Math.hypot(pp.x - b.pos[0], pp.z - b.pos[1]))[0]
      g.setPlayerPos(pp.x, pp.z, zone.name) }
    camera.position.lerp(new THREE.Vector3(pp.x, pp.y + 9.2, pp.z + 12.2), 1 - Math.pow(0.0015, dt))
    camera.lookAt(pp.x, pp.y + 1.3, pp.z - 1.5)
  })

  const onGroundClick = (e: ThreeEvent<MouseEvent>) => { if (pingRef.current) { pingRef.current.position.set(e.point.x, e.point.y + 0.08, e.point.z); pingRef.current.visible = true } }
  const orbColor = ending ? (choice1 === 'moon' ? palette.moon : palette.pulse) : palette.ember

  return <>
    <color attach="background" args={['#9fd3ee']} />
    <Sky sunPosition={[60, 34, 24]} turbidity={3.2} rayleigh={1.35} />
    <Clouds />
    <fog attach="fog" args={['#cfe6f2', 58, 175]} />
    <ambientLight intensity={0.42} />
    <directionalLight position={[34, 42, 20]} intensity={2.5} color="#fff3d8" castShadow shadow-mapSize={[1024, 1024]}
      shadow-camera-left={-36} shadow-camera-right={36} shadow-camera-top={36} shadow-camera-bottom={-36} shadow-bias={-0.0004} />
    <hemisphereLight args={['#bfe3ff', '#4d7d43', 0.75]} />
    <mesh geometry={terrain} receiveShadow onClick={onGroundClick}>
      <meshStandardMaterial map={tex.grass} vertexColors roughness={1} /></mesh>
    <Roads tex={tex} />
    <Lamps />
    <mesh ref={pingRef} visible={false} rotation={[-Math.PI / 2, 0, 0]}><ringGeometry args={[0.32, 0.45, 32]} /><meshBasicMaterial color={palette.pulse} transparent opacity={0.9} /></mesh>
    <mesh ref={tracerRef} visible={false}><cylinderGeometry args={[0.022, 0.022, 1, 6]} /><meshBasicMaterial color="#ffd76a" /></mesh>
    <pointLight ref={muzzleRef} intensity={0} color="#ffb347" distance={9} />
    <Vegetation />
    <Water />
    {/* farm fields */}
    <mesh position={[25.5, 0.035, 34.5]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
      <planeGeometry args={[20, 13.5]} /><meshStandardMaterial map={tex.dirt} roughness={1} /></mesh>
    <mesh position={[-23.5, 0.035, 34]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
      <planeGeometry args={[18, 12.5]} /><meshStandardMaterial map={tex.dirt} roughness={1} /></mesh>
    <Fence from={[15.5, 27.8]} to={[35.5, 27.8]} /><Fence from={[15.5, 41.2]} to={[35.5, 41.2]} />
    <Fence from={[-32.5, 27.8]} to={[-14.5, 27.8]} /><Fence from={[-32.5, 40.2]} to={[-14.5, 40.2]} />
    <Fence from={[-6.5, 27.6]} to={[-6.5, 35]} /><Fence from={[6.5, 27.6]} to={[6.5, 35]} />
    {/* village */}
    {HOUSES.map((h, i) => <House key={i} def={h} tex={tex} />)}
    <TownHall tex={tex} />
    <ShopBuilding tex={tex} />
    {/* town welcome sign */}
    <group position={[4.6, 0, 39]}>
      {[-1.7, 1.7].map((x) => <mesh key={x} position={[x, 1.5, 0]} castShadow><cylinderGeometry args={[0.11, 0.13, 3, 8]} /><meshStandardMaterial map={tex.wood} /></mesh>)}
      <mesh position={[0, 3.1, 0]} castShadow><boxGeometry args={[4.6, 1.15, 0.16]} /><meshStandardMaterial map={tex.wood} /></mesh>
      <mesh position={[0, 3.1, 0.1]}><planeGeometry args={[4.4, 1.05]} /><meshStandardMaterial map={townSign} roughness={0.7} /></mesh>
    </group>
    {/* benches, barrels, market crates */}
    {[[3.8, 14], [-3.8, 6], [3.8, -18], [-8, 21]].map(([x, z], i) => <group key={i} position={[x, 0, z]} rotation={[0, x < 0 ? Math.PI / 2 : -Math.PI / 2, 0]}>
      <mesh position={[0, 0.48, 0]} castShadow><boxGeometry args={[1.9, 0.12, 0.55]} /><meshStandardMaterial map={tex.wood} roughness={0.95} /></mesh>
      <mesh position={[0, 0.95, -0.28]} rotation={[-0.18, 0, 0]}><boxGeometry args={[1.9, 0.5, 0.1]} /><meshStandardMaterial map={tex.wood} roughness={0.95} /></mesh>
      {[-0.8, 0.8].map((lx) => <mesh key={lx} position={[lx, 0.24, 0]}><boxGeometry args={[0.12, 0.48, 0.5]} /><meshStandardMaterial color="#2f3a36" metalness={0.5} roughness={0.5} /></mesh>)}
    </group>)}
    {[[7.5, 22.5], [8.3, 22.5], [-6, 21.5], [13, 14.5], [-11, 10]].map(([x, z], i) => <group key={i} position={[x, 0, z]}>
      <mesh position={[0, 0.5, 0]} castShadow><cylinderGeometry args={[0.42, 0.38, 1, 12]} /><meshStandardMaterial map={tex.wood} roughness={0.95} /></mesh>
      {[0.18, 0.82].map((y) => <mesh key={y} position={[0, y, 0]} rotation={[Math.PI / 2, 0, 0]}><torusGeometry args={[0.42, 0.035, 6, 18]} /><meshStandardMaterial color="#3a3a42" metalness={0.6} roughness={0.45} /></mesh>)}
    </group>)}
    {/* obelisk plaza garden */}
    <mesh position={[0, 0.04, 0]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
      <circleGeometry args={[7.6, 44]} /><meshStandardMaterial map={tex.stone} roughness={1} /></mesh>
    <mesh position={[0, 0.055, 0]} rotation={[-Math.PI / 2, 0, 0]}>
      <ringGeometry args={[5.6, 6.4, 44]} /><meshStandardMaterial color="#3e7d3a" roughness={1} /></mesh>
    <Suspense fallback={null}>
      <Model url="models/obelisk.glb" position={[0, 0, 0]} scale={1.25} />
      <Model url="models/ruin-arch.glb" position={[9, 0, -30]} scale={1.5} rotation={-0.5} />
      <Model url="models/rock.glb" position={[24, 0, 6]} scale={2} />
    </Suspense>
    {/* north ruins: broken columns + ivy */}
    {[[-7, -27], [-4.5, -31], [5, -33], [12, -27]].map(([x, z], i) => <group key={i} position={[x, 0, z]}>
      <mesh position={[0, 1.4 + i * 0.35, 0]} castShadow><cylinderGeometry args={[0.55, 0.65, 2.8 + i * 0.7, 12]} />
        <meshStandardMaterial map={tex.stone} roughness={1} /></mesh>
      <mesh position={[0.4, 2.4 + i * 0.3, 0.3]}><sphereGeometry args={[0.7, 10, 8]} /><meshStandardMaterial color="#3e7d3a" roughness={1} flatShading /></mesh>
    </group>)}
    <group position={[0, 0, 0]}>
      <Float speed={2.2} floatIntensity={0.55}><mesh position={[0, 6.4, 0]}><octahedronGeometry args={[0.5]} />
        <meshStandardMaterial color={orbColor} emissive={orbColor} emissiveIntensity={beacons.every(Boolean) ? 2.8 : 1} /></mesh></Float>
      <pointLight position={[0, 6, 0]} intensity={beacons.every(Boolean) ? 34 : 9} color={orbColor} distance={22} />
    </group>
    {BEACON_POS.map(([x, , z], i) => <group key={i} position={[x, 0, z]}>
      <SignalTower index={i} lit={beacons[i]} tex={tex} />
      <Float speed={2.6} floatIntensity={0.4}><mesh position={[0, i === 0 ? 12.6 : 10.6, 0]}><icosahedronGeometry args={[0.42, 0]} />
        <meshStandardMaterial color={beacons[i] ? '#51d88a' : '#5c6b5c'} emissive={beacons[i] ? '#51d88a' : '#000'} emissiveIntensity={beacons[i] ? 3.2 : 0} flatShading /></mesh></Float>
      {beacons[i] && <><pointLight position={[0, 9, 0]} intensity={26} color="#51d88a" distance={19} />
        <mesh position={[0, 13, 0]}><cylinderGeometry args={[0.18, 0.6, 9, 12, 1, true]} /><meshBasicMaterial color="#51d88a" transparent opacity={0.24} side={THREE.DoubleSide} /></mesh></>}
      <mesh position={[0, 0.09, 0]} rotation={[-Math.PI / 2, 0, 0]}><ringGeometry args={[2.2, 2.45, 40]} />
        <meshBasicMaterial color={beacons[i] ? '#51d88a' : '#ffffff'} transparent opacity={beacons[i] ? 0.95 : 0.4} /></mesh>
    </group>)}
    {NPCS.map((n) => <group key={n.id} position={[n.pos[0], 0, n.pos[1]]} rotation={[0, n.id === 'layla' ? Math.PI : 0.6, 0]}>
      <Suspense fallback={<Person color={n.color} />}><Model url="models/villager.glb" position={[0, 0, 0]} scale={0.95} /></Suspense>
      <mesh position={[0, 2.35, 0]}><octahedronGeometry args={[0.14]} /><meshStandardMaterial color="#ffd76a" emissive="#ffaa33" emissiveIntensity={2} /></mesh>
    </group>)}
    {CHEST_POS.map(([x, z], i) => <group key={i} position={[x, 0, z]} rotation={[0, i * 0.9, 0]}>
      <Suspense fallback={<mesh position={[0, 0.38, 0]} castShadow><boxGeometry args={[1.15, 0.72, 0.8]} /><meshStandardMaterial color="#6e4a26" roughness={0.85} /></mesh>}>
        <Model url="models/treasure-chest.glb" position={[0, 0, 0]} scale={1.15} /></Suspense>
      {!chestsOpened.includes(i) && <><pointLight position={[0, 1.2, 0]} intensity={4} color="#ffd76a" distance={5} />
        <Suspense fallback={null}><Float speed={2.6} floatIntensity={0.6}><Model url="models/gold-coin.glb" position={[0, 1.65, 0]} scale={0.8} /></Float></Suspense></>}
    </group>)}
    {[0, 1, 2].map((i) => <mesh key={i} ref={(m) => { crateRefs.current[i] = m }} castShadow><boxGeometry args={[0.9, 0.9, 0.9]} />
      <meshStandardMaterial map={tex.wood} roughness={0.9} /></mesh>)}
    {/* player */}
    <group ref={playerRef} position={[0, 0.8, 34]} rotation={[0, Math.PI, 0]}>
      <Suspense fallback={<Person color={outfit.coat} hat={outfit.hat} scarf={outfit.scarf} />}>
        <Model url="models/explorer.glb" position={[0, 0, 0]} scale={1} />
      </Suspense>
      <mesh position={[0, 1.02, 0]} castShadow><capsuleGeometry args={[0.37, 0.5, 6, 14]} /><meshStandardMaterial color={outfit.coat} roughness={0.72} transparent opacity={0.88} /></mesh>
      <mesh position={[0, 1.86, 0]} castShadow><cylinderGeometry args={[0.48, 0.52, 0.07, 20]} /><meshStandardMaterial color={outfit.hat} roughness={0.9} /></mesh>
      <mesh position={[0, 2, 0]} castShadow><cylinderGeometry args={[0.27, 0.3, 0.24, 20]} /><meshStandardMaterial color={outfit.hat} roughness={0.9} /></mesh>
      <mesh position={[0, 1.58, 0.2]} rotation={[0.5, 0, 0]}><torusGeometry args={[0.25, 0.1, 8, 18]} /><meshStandardMaterial color={outfit.scarf} roughness={0.85} /></mesh>
      <group position={[0.52, 1.12, 0.3]} rotation={[Math.PI / 2.2, 0, 0]}>
        <mesh><cylinderGeometry args={[0.045, 0.045, weapon.id === 'rifle' ? 1.05 : 0.58, 10]} /><meshStandardMaterial color={weapon.color} metalness={0.75} roughness={0.3} /></mesh>
        <mesh position={[0, -0.34, 0]} rotation={[0.5, 0, 0]}><boxGeometry args={[0.09, 0.3, 0.12]} /><meshStandardMaterial color="#4a3220" /></mesh>
      </group>
    </group>
    <group ref={companionRef} position={[3, 2.1, 31]}>
      <Suspense fallback={<mesh><sphereGeometry args={[0.26, 18, 14]} /><meshStandardMaterial color={palette.moon} emissive={palette.moon} emissiveIntensity={1.5} /></mesh>}>
        <Model url="models/taneen.glb" position={[0, 0, 0]} scale={1.2} />
      </Suspense>
      <pointLight intensity={6} color={palette.moon} distance={7} />
    </group>
    {enemies.current.map((e) => <group key={e.id} ref={(m) => { enemyRefs.current[e.id] = m }} position={[e.pos.x, 0, e.pos.z]}>
      {e.kind === 'husk'
        ? <Suspense fallback={<EnemyMesh kind={e.kind} />}><Model url="models/sand-wraith.glb" position={[0, 0.95, 0]} scale={0.85} /></Suspense>
        : e.kind === 'bandit'
          ? <Suspense fallback={<EnemyMesh kind={e.kind} />}><Model url="models/villager.glb" position={[0, 1.05, 0]} scale={0.95} /></Suspense>
          : <EnemyMesh kind={e.kind} />}
      <group position={[0, e.kind === 'scorpion' ? 1.65 : 2.35, 0]}>
        <mesh><planeGeometry args={[1.14, 0.15]} /><meshBasicMaterial color="#10240f" transparent opacity={0.75} side={THREE.DoubleSide} /></mesh>
        <mesh ref={(m) => { barRefs.current[e.id] = m }} position={[0, 0, 0.01]}><planeGeometry args={[1.1, 0.11]} /><meshBasicMaterial color="#51d88a" side={THREE.DoubleSide} /></mesh>
      </group>
    </group>)}
    {/* green mountain ring */}
    {[[-86, -48, 24], [80, -66, 28], [-72, 62, 20], [88, 42, 22], [0, -98, 30], [-98, 4, 24], [98, -8, 25]].map(([x, z, r], i) =>
      <mesh key={i} position={[x, r * 0.3, z]} castShadow><coneGeometry args={[r, r * 0.62, 9]} />
        <meshStandardMaterial color={i % 2 ? '#4e7d52' : '#5d8a5a'} roughness={1} flatShading /></mesh>)}
    <EffectComposer><Bloom intensity={0.45} luminanceThreshold={0.72} luminanceSmoothing={0.24} mipmapBlur /><Vignette darkness={0.28} offset={0.26} /></EffectComposer>
  </>
}
