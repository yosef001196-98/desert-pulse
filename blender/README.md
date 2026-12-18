# Desert Pulse — Blender assets

Procedural low-poly game assets built headless with Blender 5.3.1 (bpy),
Principled materials, flat shading, clean origins (feet/base for standing
props, center for drone/coin/revolver grip). Characters face -Y in Blender
= +Z in glTF/three.js. Separate named parts (rig-ready proportions).

## Rebuild

```bash
~/workspace/tools/bin/blender -b --factory-startup -noaudio --python blender/build_assets.py
# then optimize each GLB (Draco, ~-89%):
for f in public/models/*.glb; do
  ~/workspace/tools/wave4/node/node_modules/.bin/gltf-transform optimize "$f" "/tmp/o.glb" --compress draco && mv /tmp/o.glb "$f"
done
```

Draco decoder is served locally from `public/draco/` (wired in
`src/components/Scene.tsx` Model component) — fully offline, no CDN.

## Assets (public/models/, Draco-optimized)

| File | What | Tris | Size |
|---|---|---|---|
| explorer.glb | Cowboy explorer: hat, scarf, vest, backpack, bedroll, canteen, beard | 1684 | 9.5 KB |
| villager.glb | NPC: robe, turban+gem, sash, staff with crystal | 1784 | 10.2 KB |
| sand-wraith.glb | Monster: horns, fangs, claw arms, back spikes, tail, glowing eyes | 1436 | 13.1 KB |
| taneen.glb | Companion drone: brass orb, eye lens, antenna, wings/rotors | 1736 | 13.0 KB |
| obelisk.glb | Stepped base, glyph bands with glowing studs, socket prongs, PulseOrb | 400 | 8.1 KB |
| beacon-call.glb | Beacon of the Call: brass horn + sound-wave rings, amber | 968 | 8.0 KB |
| beacon-thirst.glb | Beacon of Thirst: well ring, glowing water, roof, bucket, teal | 636 | 7.1 KB |
| beacon-names.glb | Beacon of Names: glyph tablet, scrolls, violet | 640 | 7.6 KB |
| ruin-arch.glb | Pillars, lintel, glyph band, fallen stone | 188 | 6.1 KB |
| treasure-chest.glb | Ajar lid, coin pile, gem, brass bands/lock | 1008 | 8.7 KB |
| revolver.glb | Barrel, 6-chamber cylinder, hammer, trigger, wood grip | 612 | 7.4 KB |
| gold-coin.glb | Coin pickup with rim + glowing star | 592 | 5.3 KB |
| cactus.glb | Saguaro with arms + flower | 568 | 5.8 KB |
| rock.glb | Rock cluster | 60 | 3.6 KB |

Total: ~136 KB for all 14 models. Preview lineup render (Cycles CPU):
`tests/shots/blender-lineup.png`.

## In-game integration

Explorer (player), Taneen (companion), obelisk, 3 beacons, ruin arch,
cactus, rock, villager (NPCs), sand-wraith (husk enemies), gold coin
(above unopened chests) are loaded in `src/components/Scene.tsx`.
Revolver + treasure-chest models are exported and ready; the scene still
uses its primitive weapon/chest meshes (outfit/weapon/open-state logic).
