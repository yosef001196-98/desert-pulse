import { Suspense, useEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'
import { useFrame, useThree, type ThreeEvent } from '@react-three/fiber'
import { ContactShadows, Float, Sky, Stars, useGLTF } from '@react-three/drei'
import { EffectComposer, Bloom, Vignette } from '@react-three/postprocessing'
import RAPIER from '@dimforge/rapier3d-compat'
import FastNoiseLite from 'fastnoise-lite'
import { Brush, Evaluator, SUBTRACTION } from 'three-bvh-csg'
import { computeBoundsTree, acceleratedRaycast } from 'three-mesh-bvh'
import { InstancedMesh2 } from '@three.ez/instanced-mesh'
import { BEACON_POS, useGame } from '../game/store'
import { CHEST_POS, NPCS, OUTFITS, SHOP_POS, WEAPONS, ZONES } from '../game/data'
import { palette } from '../game/palette'
import { toneChime } from '../game/audio'

;(THREE.BufferGeometry.prototype as any).computeBoundsTree = computeBoundsTree
;(THREE.Mesh.prototype as any).raycast = acceleratedRaycast
export const input = { x: 0, z: 0, jump: false, interact: false, attack: false, sprint: false }
const BASE = import.meta.env.BASE_URL || './'
const WORLD_R = 56

function terrainGeometry() {
  const noise = new FastNoiseLite(1337)
  noise.SetNoiseType(FastNoiseLite.NoiseType.OpenSimplex2); noise.SetFrequency(0.035)
  const geo = new THREE.PlaneGeometry(190, 190, 130, 130); geo.rotateX(-Math.PI / 2)
  const pos = geo.attributes.position; const colors = new Float32Array(pos.count * 3)
  const sand = new THREE.Color('#e0aa6e'), dark = new THREE.Color('#b97f4a'), rock = new THREE.Color('#8a6a52'), green = new THREE.Color('#7d9b57')
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), z = pos.getZ(i), r = Math.hypot(x, z)
    const edge = Math.max(0, (r - 52) / 34)
    const canyon = Math.max(0, 1 - Math.abs(x - 42) / 12) * Math.max(0, 1 - Math.abs(z + 6) / 30)
    let h = noise.GetNoise(x, z) * 5.5 * edge * edge + noise.GetNoise(x * 2.4, z * 2.4) * 0.16
    h += canyon * canyon * 3.2
    const oasis = Math.hypot(x + 36, z - 6); if (oasis < 11) h -= (11 - oasis) * 0.09
    pos.setY(i, h - 0.03)
    const c = sand.clone().lerp(dark, Math.abs(noise.GetNoise(x * 0.7, z * 0.7)) * 0.55)
    if (canyon > 0.45) c.lerp(rock, 0.6); if (oasis < 12) c.lerp(green, Math.max(0, 1 - oasis / 12) * 0.75)
    colors.set([c.r, c.g, c.b], i * 3)
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3))
  geo.computeVertexNormals(); (geo as any).computeBoundsTree(); return geo
}
function archGeometry() {
  const block = new Brush(new THREE.BoxGeometry(5.2, 6, 1.5)); block.position.y = 3; block.updateMatrixWorld()
  const tunnel = new Brush(new THREE.CylinderGeometry(1.4, 1.4, 2.6, 28)); tunnel.rotation.x = Math.PI / 2; tunnel.position.y = 1.4; tunnel.updateMatrixWorld()
  const hole = new Brush(new THREE.SphereGeometry(0.8, 24, 18)); hole.position.y = 4.6; hole.updateMatrixWorld()
  const ev = new Evaluator(); const geo = ev.evaluate(ev.evaluate(block, tunnel, SUBTRACTION), hole, SUBTRACTION).geometry as THREE.BufferGeometry
  ;(geo as any).computeBoundsTree?.(); return geo
}
function scatter(kind: 'rock' | 'cactus' | 'palm') {
  const geo = kind === 'rock' ? new THREE.DodecahedronGeometry(0.6, 0) : kind === 'cactus' ? new THREE.CapsuleGeometry(0.24, 1.3, 4, 8) : new THREE.CylinderGeometry(0.14, 0.24, 3.4, 7)
  const mat = new THREE.MeshStandardMaterial({ color: kind === 'rock' ? '#9a7b5f' : kind === 'cactus' ? '#3f7a4e' : '#7a5a38', roughness: 0.95, flatShading: true })
  const n = kind === 'palm' ? 46 : 340
  const mesh = new InstancedMesh2(geo, mat, { capacity: n, createEntities: true })
  const noise = new FastNoiseLite(kind === 'rock' ? 42 : kind === 'cactus' ? 99 : 7); noise.SetFrequency(0.08)
  mesh.addInstances(n, (obj: any, i: number) => {
    if (kind === 'palm') { const a = (i / n) * Math.PI * 2 + noise.GetNoise(i, 1); const r = 7 + Math.abs(noise.GetNoise(i, 2)) * 6
      obj.position.set(-36 + Math.cos(a) * r, 1.6, 6 + Math.sin(a) * r) }
    else { let a = (i / n) * Math.PI * 2 + noise.GetNoise(i, 3) * 0.9; let r = 13 + Math.abs(noise.GetNoise(i, 7)) * 46
      let x = Math.cos(a) * r, z = Math.sin(a) * r
      for (let t = 0; t < 8 && (Math.hypot(x, z - 26) < 15 || Math.hypot(x, z) < 9 || Math.hypot(x + 36, z - 6) < 8); t++) { a += 0.7; r += 4; x = Math.cos(a) * r; z = Math.sin(a) * r }
      obj.position.set(x, kind === 'cactus' ? 0.8 : 0.2, z) }
    obj.quaternion.setFromAxisAngle(new THREE.Vector3(0, 1, 0), noise.GetNoise(i, 11) * Math.PI)
    const s = 0.55 + Math.abs(noise.GetNoise(i, 13)) * 1.7; obj.scale.set(s, s * (kind === 'rock' ? 0.8 : 1.25), s)
  }); return mesh
}
function Model({ url, position, scale = 1, rotation = 0 }: any) {
  const { scene } = useGLTF(BASE + url, BASE + 'draco/') // local Draco decoder: fully offline
  const clone = useMemo(() => { const c = scene.clone(true); c.traverse((o: any) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true } }); return c }, [scene])
  return <primitive object={clone} position={position} scale={scale} rotation={[0, rotation, 0]} />
}
function Person({ color, hat = '#6e4a26', scarf = '#c94f38', scale = 1 }: any) {
  return <group scale={scale}>
    <mesh position={[0, 0.78, 0]} castShadow><capsuleGeometry args={[0.34, 0.66, 6, 14]} /><meshStandardMaterial color={color} roughness={0.75} /></mesh>
    <mesh position={[0, 1.5, 0]} castShadow><sphereGeometry args={[0.27, 20, 16]} /><meshStandardMaterial color="#d9a066" roughness={0.6} /></mesh>
    <mesh position={[0, 1.68, 0]} castShadow><cylinderGeometry args={[0.47, 0.51, 0.07, 20]} /><meshStandardMaterial color={hat} roughness={0.9} /></mesh>
    <mesh position={[0, 1.82, 0]} castShadow><cylinderGeometry args={[0.27, 0.3, 0.24, 20]} /><meshStandardMaterial color={hat} roughness={0.9} /></mesh>
    <mesh position={[0, 1.28, 0.18]} rotation={[0.5, 0, 0]}><torusGeometry args={[0.24, 0.09, 8, 18]} /><meshStandardMaterial color={scarf} roughness={0.85} /></mesh>
    <mesh position={[-0.16, 0.22, 0]}><capsuleGeometry args={[0.13, 0.34, 4, 8]} /><meshStandardMaterial color="#4a3826" /></mesh>
    <mesh position={[0.16, 0.22, 0]}><capsuleGeometry args={[0.13, 0.34, 4, 8]} /><meshStandardMaterial color="#4a3826" /></mesh>
  </group>
}
type EnemyKind = 'scorpion' | 'wolf' | 'husk' | 'bandit'
interface Enemy { id: number; kind: EnemyKind; pos: THREE.Vector3; home: THREE.Vector3; hp: number; max: number; speed: number; dmg: number; atkCd: number; dead: number; flash: number }
const ENEMY_DEFS: { kind: EnemyKind; pos: [number, number]; hp: number; speed: number; dmg: number }[] = [
  ...([[-24, 16], [-42, -8], [18, 8], [28, -28], [-12, -22]] as [number, number][]).map((pos) => ({ kind: 'scorpion' as const, pos, hp: 70, speed: 2.6, dmg: 8 })),
  ...([[14, -16], [-28, -28], [40, 18], [-18, 34]] as [number, number][]).map((pos) => ({ kind: 'wolf' as const, pos, hp: 100, speed: 3.6, dmg: 12 })),
  ...([[8, -38], [-8, -40], [34, -34]] as [number, number][]).map((pos) => ({ kind: 'husk' as const, pos, hp: 150, speed: 2.2, dmg: 18 })),
  ...([[44, 2], [30, 24], [-46, 20]] as [number, number][]).map((pos) => ({ kind: 'bandit' as const, pos, hp: 130, speed: 3.1, dmg: 15 })),
]
function EnemyMesh({ kind }: { kind: EnemyKind }) {
  if (kind === 'bandit') return <><Person color="#3a3a42" hat="#1c1c22" scarf="#8e2434" />
    <mesh position={[0.42, 1.05, 0.25]} rotation={[Math.PI / 2.3, 0, 0]}><cylinderGeometry args={[0.045, 0.045, 0.62, 8]} /><meshStandardMaterial color="#222" metalness={0.7} roughness={0.35} /></mesh></>
  if (kind === 'husk') return <Suspense fallback={<mesh position={[0, 0.9, 0]}><capsuleGeometry args={[0.36, 0.8, 6, 12]} /><meshStandardMaterial color="#5d6b4f" roughness={1} /></mesh>}>
    <Model url="models/sand-wraith.glb" position={[0, 0, 0]} scale={1.05} /></Suspense>
  if (kind === 'wolf') return <group>
    <mesh position={[0, 0.62, 0]} rotation={[Math.PI / 2, 0, 0]} castShadow><capsuleGeometry args={[0.34, 0.85, 6, 12]} /><meshStandardMaterial color="#6b6259" roughness={1} flatShading /></mesh>
    <mesh position={[0, 0.85, 0.78]}><coneGeometry args={[0.3, 0.62, 8]} /><meshStandardMaterial color="#7d7469" flatShading /></mesh>
    <mesh position={[-0.16, 1.12, 0.62]}><coneGeometry args={[0.1, 0.28, 6]} /><meshStandardMaterial color="#554d44" /></mesh>
    <mesh position={[0.16, 1.12, 0.62]}><coneGeometry args={[0.1, 0.28, 6]} /><meshStandardMaterial color="#554d44" /></mesh>
    {[-0.22, 0.22].map((x) => [-0.4, 0.42].map((z) => <mesh key={x + '' + z} position={[x, 0.26, z]}><capsuleGeometry args={[0.09, 0.34, 4, 8]} /><meshStandardMaterial color="#554d44" /></mesh>))}
    <mesh position={[0, 0.78, -0.78]} rotation={[-0.8, 0, 0]}><capsuleGeometry args={[0.09, 0.5, 4, 8]} /><meshStandardMaterial color="#554d44" /></mesh></group>
  return <group>
    <mesh position={[0, 0.42, 0]} scale={[1, 0.55, 1.45]} castShadow><sphereGeometry args={[0.52, 16, 12]} /><meshStandardMaterial color="#7a3b1e" roughness={0.65} flatShading /></mesh>
    <mesh position={[0, 0.72, -0.78]} rotation={[-0.9, 0, 0]}><capsuleGeometry args={[0.1, 0.7, 5, 8]} /><meshStandardMaterial color="#8e4a24" /></mesh>
    <mesh position={[0, 1.28, -1.05]}><coneGeometry args={[0.13, 0.42, 8]} /><meshStandardMaterial color="#2b1a10" /></mesh>
    {[-1, 1].map((s) => <group key={s}><mesh position={[s * 0.62, 0.45, 0.62]}><sphereGeometry args={[0.3, 12, 10]} /><meshStandardMaterial color="#8e4a24" flatShading /></mesh>
      {[-0.35, 0, 0.35].map((z) => <mesh key={z} position={[s * 0.72, 0.22, z]} rotation={[0, 0, s * 0.9]}><capsuleGeometry args={[0.05, 0.5, 4, 6]} /><meshStandardMaterial color="#5d2d16" /></mesh>)}</group>)}
  </group>
}

export default function Scene() {
  const terrain = useMemo(terrainGeometry, []); const arch = useMemo(archGeometry, [])
  const rocks = useMemo(() => scatter('rock'), []); const cacti = useMemo(() => scatter('cactus'), []); const palms = useMemo(() => scatter('palm'), [])
  const playerRef = useRef<THREE.Group>(null); const companionRef = useRef<THREE.Group>(null)
  const enemyRefs = useRef<(THREE.Group | null)[]>([]); const barRefs = useRef<(THREE.Mesh | null)[]>([])
  const crateRefs = useRef<(THREE.Mesh | null)[]>([]); const pingRef = useRef<THREE.Mesh>(null)
  const tracerRef = useRef<THREE.Mesh>(null); const muzzleRef = useRef<THREE.PointLight>(null)
  const phys = useRef<{ world: RAPIER.World; player: RAPIER.RigidBody; crates: RAPIER.RigidBody[] } | null>(null)
  const enemies = useRef<Enemy[]>(ENEMY_DEFS.map((d, i) => ({ id: i, kind: d.kind, pos: new THREE.Vector3(d.pos[0], 0, d.pos[1]), home: new THREE.Vector3(d.pos[0], 0, d.pos[1]), hp: d.hp, max: d.hp, speed: d.speed, dmg: d.dmg, atkCd: 0, dead: 0, flash: 0 })))
  const keys = useRef<Record<string, boolean>>({}); const shootCd = useRef(0); const posTick = useRef(0); const dayT = useRef(0.32)
  const { camera } = useThree()
  const beacons = useGame((s) => s.beacons); const ending = useGame((s) => s.ending); const choice1 = useGame((s) => s.choice1)
  const outfit = OUTFITS.find((o) => o.id === useGame((s) => s.outfit)) ?? OUTFITS[0]
  const weapon = WEAPONS.find((w) => w.id === useGame((s) => s.weapon)) ?? WEAPONS[0]
  const chestsOpened = useGame((s) => s.chestsOpened)

  useEffect(() => {
    let cancelled = false
    ;(async () => {
      await RAPIER.init(); if (cancelled) return
      const world = new RAPIER.World({ x: 0, y: -18, z: 0 })
      const ground = world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(0, -0.5, 0))
      world.createCollider(RAPIER.ColliderDesc.cuboid(90, 0.5, 90), ground)
      for (let i = 0; i < 36; i++) { const a = (i / 36) * Math.PI * 2
        const wall = world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(Math.cos(a) * WORLD_R, 2, Math.sin(a) * WORLD_R).setRotation({ x: 0, y: Math.sin(-a / 2), z: 0, w: Math.cos(-a / 2) }))
        world.createCollider(RAPIER.ColliderDesc.cuboid(5, 3, 0.5), wall) }
      const solids: [number, number, number][] = [[0, 0, 1], ...BEACON_POS.map(([x, , z]) => [x, z, 0.8] as [number, number, number]),
        [-6, -26, 2.4], [SHOP_POS[0], SHOP_POS[1] - 1.5, 1.6], [-4, 29, 2], [4, 30, 2], [-10, 24, 1.8], [10, 28, 1.8]]
      for (const [x, z, h] of solids) { const b = world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(x, 1.5, z)); world.createCollider(RAPIER.ColliderDesc.cuboid(h, 1.5, h), b) }
      const player = world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(0, 1.2, 31).lockRotations().setLinearDamping(0.4))
      world.createCollider(RAPIER.ColliderDesc.ball(0.42).setFriction(0.9), player)
      const crates: RAPIER.RigidBody[] = []
      ;[[-3, 20], [7, 18], [-14, -18]].forEach(([x, z]) => { const c = world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(x, 0.6, z)); world.createCollider(RAPIER.ColliderDesc.cuboid(0.45, 0.45, 0.45).setDensity(0.6), c); crates.push(c) })
      phys.current = { world, player, crates }; useGame.getState().setReady(true)
      try {
        const { init, NavMeshQuery } = await import('recast-navigation'); const { generateSoloNavMesh } = await import('recast-navigation/generators'); await init()
        const { success, navMesh } = generateSoloNavMesh(new Float32Array([-54, 0, -54, 54, 0, -54, 54, 0, 54, -54, 0, 54]), new Uint32Array([0, 2, 1, 0, 3, 2]))
        if (!success) throw new Error('nav')
        const q = new NavMeshQuery(navMesh); const res: any = q.computePath({ x: 0, y: 0, z: 26 }, { x: 0, y: 0, z: -30 })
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
    dayT.current = (dayT.current + dt / 240) % 1
    if (g.dead) { p.player.setTranslation({ x: 0, y: 1.2, z: 31 }, true); g.respawn() }
    const frozen = !!(g.dialogue || g.memory || g.shopOpen || g.npcTalk || g.ending)
    const mx = frozen ? 0 : ((k.KeyD || k.ArrowRight) ? 1 : 0) - ((k.KeyA || k.ArrowLeft) ? 1 : 0) + input.x
    const mz = frozen ? 0 : ((k.KeyS || k.ArrowDown) ? 1 : 0) - ((k.KeyW || k.ArrowUp) ? 1 : 0) + input.z
    const mag = Math.min(1, Math.hypot(mx, mz)); const len = Math.hypot(mx, mz) || 1
    const speed = (k.ShiftLeft || input.sprint) ? 9.4 : 6.4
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
      companionRef.current.position.lerp(new THREE.Vector3(target.x, 2 + Math.sin(state.clock.elapsedTime * 3.2) * 0.18, target.z), 1 - Math.pow(0.02, dt)) }

    // combat: shoot nearest enemy in weapon range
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
    // enemies AI
    for (const e of enemies.current) {
      const grp = enemyRefs.current[e.id]; const bar = barRefs.current[e.id]
      if (e.dead > 0) { e.dead -= dt; if (grp) { grp.visible = e.dead > 17.4; grp.rotation.x = Math.min(Math.PI / 2, grp.rotation.x + dt * 6) }
        if (e.dead <= 0) { e.hp = e.max; e.pos.copy(e.home); if (grp) { grp.visible = true; grp.rotation.x = 0 } } continue }
      const d = e.pos.distanceTo(ppos); e.atkCd -= dt; e.flash = Math.max(0, e.flash - dt)
      if (!frozen && d < 17 && d > 1.55) { const dir = ppos.clone().sub(e.pos).setY(0).normalize(); e.pos.add(dir.multiplyScalar(e.speed * dt)) }
      else if (d >= 17) { const dir = e.home.clone().sub(e.pos).setY(0); if (dir.length() > 1) e.pos.add(dir.normalize().multiplyScalar(e.speed * 0.4 * dt)) }
      if (!frozen && d <= 1.8 && e.atkCd <= 0) { e.atkCd = 1.15; g.hurt(e.dmg); void toneChime(['C3']) }
      if (grp) { grp.position.set(e.pos.x, e.kind === 'scorpion' ? 0 : Math.abs(Math.sin(state.clock.elapsedTime * 7 + e.id)) * (d < 17 ? 0.09 : 0.02), e.pos.z)
        grp.rotation.y = Math.atan2(ppos.x - e.pos.x, ppos.z - e.pos.z); grp.scale.setScalar(e.flash > 0 ? 1.13 : 1) }
      if (bar) { const f = Math.max(0, e.hp / e.max); bar.scale.x = f; bar.position.x = -(1 - f) * 0.55; (bar.material as THREE.MeshBasicMaterial).color.set(f > 0.45 ? '#51d88a' : f > 0.2 ? '#f2c14e' : '#ff5147') }
    }
    // proximity
    let near = -1; BEACON_POS.forEach(([x, , z], i) => { if (Math.hypot(pp.x - x, pp.z - z) < 3) near = i })
    const nearObelisk = Math.hypot(pp.x, pp.z) < 3.4
    let nearChest = -1; CHEST_POS.forEach(([x, z], i) => { if (Math.hypot(pp.x - x, pp.z - z) < 2.6) nearChest = i })
    const nearNpc = NPCS.find((n) => Math.hypot(pp.x - n.pos[0], pp.z - n.pos[1]) < 3)?.id ?? ''
    g.setNear(near, nearObelisk); g.setNear2(Math.hypot(pp.x - SHOP_POS[0], pp.z - SHOP_POS[1]) < 4, nearNpc, nearChest)
    if (!frozen && (k.KeyE || input.interact)) { input.interact = false; k.KeyE = false
      if (near >= 0 && !g.beacons[near]) g.activateBeacon(near)
      else if (nearChest >= 0 && !g.chestsOpened.includes(nearChest)) g.openChest(nearChest)
      else if (nearNpc === 'layla' || Math.hypot(pp.x - SHOP_POS[0], pp.z - SHOP_POS[1]) < 4) g.toggleShop(true)
      else if (nearNpc) g.talkNpc(nearNpc)
      else if (nearObelisk) g.openObelisk() }
    posTick.current += dt
    if (posTick.current > 0.25) { posTick.current = 0
      const zone = [...ZONES].sort((a, b) => Math.hypot(pp.x - a.pos[0], pp.z - a.pos[1]) - Math.hypot(pp.x - b.pos[0], pp.z - b.pos[1]))[0]
      g.setPlayerPos(pp.x, pp.z, zone.name) }
    camera.position.lerp(new THREE.Vector3(pp.x, pp.y + 10.5, pp.z + 13.5), 1 - Math.pow(0.0015, dt))
    camera.lookAt(pp.x, pp.y + 1.1, pp.z)
  })

  const onGroundClick = (e: ThreeEvent<MouseEvent>) => { if (pingRef.current) { pingRef.current.position.set(e.point.x, e.point.y + 0.06, e.point.z); pingRef.current.visible = true } }
  const orbColor = ending ? (choice1 === 'moon' ? palette.moon : palette.pulse) : palette.ember
  const beaconModels = ['models/beacon-call.glb', 'models/beacon-thirst.glb', 'models/beacon-names.glb']

  return <>
    <color attach="background" args={['#f0b978']} />
    <Sky sunPosition={[55, 20, -38]} turbidity={5} rayleigh={1.1} />
    <Stars radius={130} depth={40} count={1600} factor={3} fade speed={0.5} />
    <fog attach="fog" args={['#e8bd8d', 46, 145]} />
    <ambientLight intensity={0.5} />
    <directionalLight position={[30, 36, 14]} intensity={2.3} color="#ffe0ae" castShadow shadow-mapSize={[2048, 2048]}
      shadow-camera-left={-34} shadow-camera-right={34} shadow-camera-top={34} shadow-camera-bottom={-34} />
    <hemisphereLight args={['#ffe8c8', '#8a6a4a', 0.55]} />
    <mesh geometry={terrain} receiveShadow onClick={onGroundClick}><meshStandardMaterial vertexColors roughness={1} /></mesh>
    <mesh ref={pingRef} visible={false} rotation={[-Math.PI / 2, 0, 0]}><ringGeometry args={[0.32, 0.45, 32]} /><meshBasicMaterial color={palette.pulse} transparent opacity={0.9} /></mesh>
    <mesh ref={tracerRef} visible={false}><cylinderGeometry args={[0.022, 0.022, 1, 6]} /><meshBasicMaterial color="#ffd76a" /></mesh>
    <pointLight ref={muzzleRef} intensity={0} color="#ffb347" distance={9} />
    <primitive object={rocks} /><primitive object={cacti} /><primitive object={palms} />
    {/* oasis pond + palm crowns */}
    <mesh position={[-36, 0.04, 6]} rotation={[-Math.PI / 2, 0, 0]}><circleGeometry args={[6.4, 36]} /><meshStandardMaterial color="#1f8fa8" roughness={0.15} metalness={0.35} transparent opacity={0.92} /></mesh>
    {/* canyon walls */}
    {[30, 52].map((x) => [-26, -6, 14].map((z) => <mesh key={x + '' + z} position={[x, 3.4, z]} rotation={[0, x * z * 0.01, 0.06]} castShadow receiveShadow>
      <dodecahedronGeometry args={[6.5, 0]} /><meshStandardMaterial color="#9c6a44" roughness={1} flatShading /></mesh>))}
    {/* ruins */}
    <mesh geometry={arch} position={[-6, 0, -26]} rotation={[0, 0.15, 0]} castShadow receiveShadow><meshStandardMaterial color="#b08a63" roughness={0.95} flatShading /></mesh>
    <Suspense fallback={null}>
      <Model url="models/ruin-arch.glb" position={[9, 0, -28]} scale={1.5} rotation={-0.5} />
      <Model url="models/obelisk.glb" position={[0, 0, 0]} scale={1.25} />
      {BEACON_POS.map(([x, , z], i) => <Model key={i} url={beaconModels[i]} position={[x, 0, z]} scale={1.35} rotation={Math.atan2(-x, -z)} />)}
      <Model url="models/cactus.glb" position={[-30, 0, 14]} scale={1.6} />
      <Model url="models/rock.glb" position={[24, 0, 6]} scale={2.2} />
    </Suspense>
    <group position={[0, 0, 0]}>
      <Float speed={2.2} floatIntensity={0.55}><mesh position={[0, 6.4, 0]}><octahedronGeometry args={[0.5]} />
        <meshStandardMaterial color={orbColor} emissive={orbColor} emissiveIntensity={beacons.every(Boolean) ? 2.8 : 1} /></mesh></Float>
      <pointLight position={[0, 6, 0]} intensity={beacons.every(Boolean) ? 34 : 9} color={orbColor} distance={22} />
    </group>
    {BEACON_POS.map(([x, , z], i) => <group key={i} position={[x, 0, z]}>
      <Float speed={2.6} floatIntensity={0.4}><mesh position={[0, 4.1, 0]}><icosahedronGeometry args={[0.42, 0]} />
        <meshStandardMaterial color={beacons[i] ? palette.pulse : '#5c4a38'} emissive={beacons[i] ? palette.pulse : '#000'} emissiveIntensity={beacons[i] ? 3.2 : 0} flatShading /></mesh></Float>
      {beacons[i] && <><pointLight position={[0, 4, 0]} intensity={22} color={palette.pulse} distance={16} />
        <mesh position={[0, 7, 0]}><cylinderGeometry args={[0.16, 0.5, 7, 12, 1, true]} /><meshBasicMaterial color={palette.pulse} transparent opacity={0.28} side={THREE.DoubleSide} /></mesh></>}
      <mesh position={[0, 0.09, 0]} rotation={[-Math.PI / 2, 0, 0]}><ringGeometry args={[1.5, 1.72, 40]} />
        <meshBasicMaterial color={beacons[i] ? palette.pulse : '#fff'} transparent opacity={beacons[i] ? 0.95 : 0.35} /></mesh>
    </group>)}
    {/* village camp: tents, houses, shop stall, campfire */}
    {[[-6, 31], [7, 32], [-12, 26], [12, 24]].map(([x, z], i) => <group key={i} position={[x, 0, z]} rotation={[0, i * 0.8, 0]}>
      <mesh position={[0, 1.1, 0]} castShadow receiveShadow><boxGeometry args={[3.6, 2.2, 3.2]} /><meshStandardMaterial color={i % 2 ? '#c9a06c' : '#b98a5a'} roughness={0.95} /></mesh>
      <mesh position={[0, 2.75, 0]} rotation={[0, Math.PI / 4, 0]} castShadow><coneGeometry args={[3, 1.5, 4]} /><meshStandardMaterial color="#7a4a2b" roughness={1} flatShading /></mesh>
      <mesh position={[0, 0.85, 1.63]}><planeGeometry args={[0.9, 1.7]} /><meshStandardMaterial color="#3a2818" /></mesh>
      <mesh position={[1.05, 1.35, 1.63]}><planeGeometry args={[0.62, 0.62]} /><meshStandardMaterial color="#ffd76a" emissive="#ffaa33" emissiveIntensity={1.6} /></mesh></group>)}
    <group position={[SHOP_POS[0], 0, SHOP_POS[1] - 1.5]}>
      <mesh position={[0, 0.7, 0]} castShadow><boxGeometry args={[3.4, 1.4, 1.4]} /><meshStandardMaterial color="#8a5a34" roughness={0.9} /></mesh>
      <mesh position={[0, 2.6, 0]} rotation={[0.18, 0, 0]} castShadow><boxGeometry args={[4, 0.14, 2.6]} /><meshStandardMaterial color="#8e2434" roughness={0.85} /></mesh>
      {[-1.7, 1.7].map((x) => <mesh key={x} position={[x, 1.3, 0.9]}><cylinderGeometry args={[0.07, 0.07, 2.6, 8]} /><meshStandardMaterial color="#5d3d22" /></mesh>)}
      {[-1.1, -0.35, 0.4, 1.15].map((x, i) => <mesh key={x} position={[x, 1.62, 0.35]}><sphereGeometry args={[0.24, 12, 10]} />
        <meshStandardMaterial color={['#f2c14e', '#2ec4b6', '#ff5d8f', '#b388ff'][i]} emissive={['#f2c14e', '#2ec4b6', '#ff5d8f', '#b388ff'][i]} emissiveIntensity={0.7} /></mesh>)}
    </group>
    <group position={[0, 0, 21]}>
      {Array.from({ length: 8 }).map((_, i) => { const a = i / 8 * Math.PI * 2; return <mesh key={i} position={[Math.cos(a) * 0.75, 0.16, Math.sin(a) * 0.75]}><dodecahedronGeometry args={[0.24, 0]} /><meshStandardMaterial color="#7d6a58" flatShading /></mesh> })}
      <mesh position={[0, 0.45, 0]}><coneGeometry args={[0.42, 1, 10]} /><meshStandardMaterial color="#ff8c42" emissive="#ff6a00" emissiveIntensity={2.6} transparent opacity={0.9} /></mesh>
      <pointLight position={[0, 1, 0]} intensity={16} color="#ff9a3d" distance={12} />
    </group>
    {NPCS.map((n) => <group key={n.id} position={[n.pos[0], 0, n.pos[1]]} rotation={[0, n.id === 'layla' ? Math.PI : 0.6, 0]}>
      <Suspense fallback={<Person color={n.color} />}><Model url="models/villager.glb" position={[0, 0, 0]} scale={0.95} /></Suspense>
      <mesh position={[0, 2.35, 0]}><octahedronGeometry args={[0.14]} /><meshStandardMaterial color="#ffd76a" emissive="#ffaa33" emissiveIntensity={2} /></mesh>
    </group>)}
    {/* treasure chests */}
    {CHEST_POS.map(([x, z], i) => <group key={i} position={[x, 0, z]} rotation={[0, i * 0.9, 0]}>
      <mesh position={[0, 0.38, 0]} castShadow><boxGeometry args={[1.15, 0.72, 0.8]} /><meshStandardMaterial color="#6e4a26" roughness={0.85} /></mesh>
      <mesh position={[0, 0.82, 0]} rotation={[chestsOpened.includes(i) ? -1.9 : 0, 0, 0]} castShadow><boxGeometry args={[1.2, 0.34, 0.84]} /><meshStandardMaterial color="#8a5a34" roughness={0.8} /></mesh>
      <mesh position={[0, 0.72, 0.43]}><boxGeometry args={[0.24, 0.3, 0.08]} /><meshStandardMaterial color="#f2c14e" metalness={0.8} roughness={0.3} emissive="#aa7700" emissiveIntensity={chestsOpened.includes(i) ? 0 : 0.8} /></mesh>
      {!chestsOpened.includes(i) && <><pointLight position={[0, 1.2, 0]} intensity={4} color="#ffd76a" distance={5} />
        <Suspense fallback={null}><Float speed={2.6} floatIntensity={0.6}><Model url="models/gold-coin.glb" position={[0, 1.65, 0]} scale={0.8} /></Float></Suspense></>}
    </group>)}
    {[0, 1, 2].map((i) => <mesh key={i} ref={(m) => { crateRefs.current[i] = m }} castShadow><boxGeometry args={[0.9, 0.9, 0.9]} /><meshStandardMaterial color="#a9743f" roughness={0.9} /></mesh>)}
    {/* player: Blender explorer + outfit overlay + weapon */}
    <group ref={playerRef} position={[0, 0.8, 31]}>
      <Suspense fallback={<Person color={outfit.coat} hat={outfit.hat} scarf={outfit.scarf} />}>
        <Model url="models/explorer.glb" position={[0, 0, 0]} scale={1} />
      </Suspense>
      <mesh position={[0, 1.02, 0]} castShadow><capsuleGeometry args={[0.37, 0.5, 6, 14]} /><meshStandardMaterial color={outfit.coat} roughness={0.72} transparent opacity={0.88} /></mesh>
      <mesh position={[0, 1.86, 0]} castShadow><cylinderGeometry args={[0.48, 0.52, 0.07, 20]} /><meshStandardMaterial color={outfit.hat} roughness={0.9} /></mesh>
      <mesh position={[0, 2, 0]} castShadow><cylinderGeometry args={[0.27, 0.3, 0.24, 20]} /><meshStandardMaterial color={outfit.hat} roughness={0.9} /></mesh>
      <mesh position={[0, 1.58, 0.2]} rotation={[0.5, 0, 0]}><torusGeometry args={[0.25, 0.1, 8, 18]} /><meshStandardMaterial color={outfit.scarf} roughness={0.85} /></mesh>
      <Suspense fallback={null}><Model url="models/revolver.glb" position={[0.52, 1.12, 0.42]} scale={1.5} rotation={0} /></Suspense>
      <group position={[0.52, 1.12, 0.3]} rotation={[Math.PI / 2.2, 0, 0]}>
        <mesh><cylinderGeometry args={[0.045, 0.045, weapon.id === 'rifle' ? 1.05 : 0.58, 10]} /><meshStandardMaterial color={weapon.color} metalness={0.75} roughness={0.3} /></mesh>
        <mesh position={[0, -0.34, 0]} rotation={[0.5, 0, 0]}><boxGeometry args={[0.09, 0.3, 0.12]} /><meshStandardMaterial color="#4a3220" /></mesh>
      </group>
    </group>
    {/* Taneen companion (Blender model) */}
    <group ref={companionRef} position={[3, 2, 28]}>
      <Suspense fallback={<mesh><sphereGeometry args={[0.26, 18, 14]} /><meshStandardMaterial color={palette.moon} emissive={palette.moon} emissiveIntensity={1.5} /></mesh>}>
        <Model url="models/taneen.glb" position={[0, 0, 0]} scale={1.2} />
      </Suspense>
      <pointLight intensity={6} color={palette.moon} distance={7} />
    </group>
    {/* enemies + HP bars */}
    {enemies.current.map((e) => <group key={e.id} ref={(m) => { enemyRefs.current[e.id] = m }} position={[e.pos.x, 0, e.pos.z]}>
      {e.kind === 'husk'
        ? <Suspense fallback={<EnemyMesh kind={e.kind} />}><Model url="models/sand-wraith.glb" position={[0, 0.95, 0]} scale={0.85} /></Suspense>
        : e.kind === 'bandit'
          ? <Suspense fallback={<EnemyMesh kind={e.kind} />}><Model url="models/villager.glb" position={[0, 1.05, 0]} scale={0.95} /></Suspense>
          : <EnemyMesh kind={e.kind} />}
      <group position={[0, e.kind === 'scorpion' ? 1.65 : 2.35, 0]}>
        <mesh><planeGeometry args={[1.14, 0.15]} /><meshBasicMaterial color="#1a120b" transparent opacity={0.75} side={THREE.DoubleSide} /></mesh>
        <mesh ref={(m) => { barRefs.current[e.id] = m }} position={[0, 0, 0.01]}><planeGeometry args={[1.1, 0.11]} /><meshBasicMaterial color="#51d88a" side={THREE.DoubleSide} /></mesh>
      </group>
    </group>)}
    {/* distant mesas */}
    {[[-72, -40, 18], [66, -58, 22], [-58, 52, 15], [74, 34, 17], [0, -82, 24]].map(([x, z, r], i) =>
      <mesh key={i} position={[x, r * 0.32, z]} castShadow><cylinderGeometry args={[r * 0.62, r, r * 0.64, 9]} /><meshStandardMaterial color="#a9744f" roughness={1} flatShading /></mesh>)}
    <ContactShadows position={[0, 0.03, 0]} opacity={0.35} scale={70} blur={2.6} far={10} />
    <EffectComposer><Bloom intensity={0.65} luminanceThreshold={0.62} luminanceSmoothing={0.24} mipmapBlur /><Vignette darkness={0.4} offset={0.24} /></EffectComposer>
  </>
}
