# GREEN PULSE — Architecture (v2.0 green-world remake)

Vertical slice integrating the studio toolchain. React + TypeScript + Vite,
React Three Fiber scene, Rapier physics stepped in `useFrame`, Zustand as the
single source of truth for game state, Dexie (IndexedDB) for the save slot,
Ink (compiled with inklecate, played via inkjs) for the branching obelisk
dialogue.

## State diagram (Mermaid)

```mermaid
stateDiagram-v2
  [*] --> Intro
  Intro --> Explore: start
  Explore --> BeaconLit: near beacon + E (x3)
  BeaconLit --> Explore
  Explore --> ObeliskChoice1: 3 beacons + E at obelisk
  ObeliskChoice1 --> SunGate: بوابة الشمس — الحقيقة كلها مرة واحدة
  ObeliskChoice1 --> MoonWell: بئر القمر — الحقيقة على مهل في الأحلام
  SunGate --> ObeliskChoice2: النبض بتاع مين؟
  MoonWell --> ObeliskChoice2
  ObeliskChoice2 --> EndingRelease: حرّره للكل
  ObeliskChoice2 --> EndingGuard: احرسه بنفسك
  ObeliskChoice2 --> EndingErase: ادفنه من جديد
  EndingRelease --> Explore: reset save
  EndingGuard --> Explore: reset save
  EndingErase --> Explore: reset save
```

## Toolchain integration

| Tool | Where |
|---|---|
| Ink + inkjs | `src/story/obelisk.ink` compiled by `~/workspace/tools/studio2/ink/inklecate` to `obelisk.json`; beacon memories, 2 questions, 3 endings (release/guard/erase). Fully offline — see `docs/STORY.md` |
| i18next | `src/i18n/` ar (default, RTL) + en locales bundled offline; HUD, beacon memories, companion «طنين» lines; language toggle mirrors `dir` |
| Zustand | `src/game/store.ts` — beacons, dialogue, ending, mute, toast |
| Dexie | `src/game/db.ts` — save slot persists beacons/choices/ending |
| R3F + Drei | Canvas, Sky, Stars, Float, ContactShadows, useGLTF |
| Postprocessing | Bloom + Vignette (`@react-three/postprocessing`) |
| FastNoiseLite | dune terrain heightfield + scatter placement |
| three-bvh-csg | ruin arch: box − tunnel cylinder − window sphere |
| InstancedMesh2 | 260 rocks + 260 cacti scattered outside the arena |
| Rapier | player ball body, arena walls, pillars, pushable crates, jump |
| three-mesh-bvh | accelerated raycast; click ground → ping marker |
| Recast & Detour | navmesh baked at init; companion drone patrols computed path between beacons (HUD chip shows point count; straight-line fallback if WASM fails) |
| Culori OKLCH + Radix Colors | `src/game/palette.ts` green-valley palette + grass/green scales |
| Tone.js + jsfxr | procedural chimes + coin SFX, no audio files |
| glTF-Transform / Draco / KTX2 | `public/ruin-prop-optimized.glb` is the wave4 glTF-Transform-optimized asset (150,428 → 27,496 B; Draco variant 23,736 B documented in wave4 README); `public/test-texture.ktx2` is the KTX2/Basis sample. KTX2 texture is shipped but not bound to a material in this slice (needs KTX2Loader transcoder setup) |
| Playwright | `tests/smoke.mjs` — preview server, desktop+mobile screenshots, HUD asserts, key simulation, console-error gate |
| Mermaid | state diagram above |

## Mocked / skipped (honest)

- KTX2 texture not rendered (asset pipeline proven in wave4; loader wiring skipped to avoid transcoder CDN).
- Recast navmesh is a flat arena plane (no obstacle carving); path is real Detour output.
- No character animation/rig; stylized primitive cowboy with bob + facing.
- Bundle is large (~7 MB dist) because Rapier/Recast WASM-compat + Drei are inlined; code-splitting is a follow-up.

## v2.0 green world
Lush valley replacing the desert: canvas-generated textures (grass, asphalt with
lane markings, sidewalks, brick/plaster walls, roof tiles, wood, stone), paved
road network (main avenue, village street, lake/forest/farm roads) with curbs,
crosswalks and street lamps, detailed houses + shop + town-hall clock tower,
animated-shader lake with sandy shore, wooden dock and sailboat, east pond,
waterfall cliff, instanced broadleaf/pine forest, bushes, flowers, grass tufts,
reeds and farm crops, blue sky with drifting clouds and green mountain ring.
Beacons are now signal towers: lake lighthouse, stone forest tower, wooden
watchtower. QA camera presets: `?shot=village|lake|forest|plaza|farm`.
