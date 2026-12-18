"""Desert Pulse — procedural low-poly assets, Blender headless (bpy).

Run: ~/workspace/tools/bin/blender -b --factory-startup -noaudio \
       --python blender/build_assets.py
Exports one .glb per asset to ../public/models/ and renders a lineup PNG
to ../tests/shots/blender-lineup.png. Characters face -Y in Blender so
they face +Z in glTF/three.js. Origins: feet/base for standing props,
center for the drone.
"""
import bpy
import math
import os
from mathutils import Vector

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "public", "models")
SHOTS = os.path.join(ROOT, "tests", "shots")
os.makedirs(OUT, exist_ok=True)
os.makedirs(SHOTS, exist_ok=True)

# ---------------------------------------------------------------- materials
_mats = {}

def mat(name, color, rough=0.85, metal=0.0, emission=None, e_strength=0.0):
    if name in _mats:
        return _mats[name]
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    bsdf = m.node_tree.nodes["Principled BSDF"]
    lin = tuple(c ** 2.2 for c in color)  # author in sRGB, store linear
    bsdf.inputs["Base Color"].default_value = (*lin, 1.0)
    bsdf.inputs["Roughness"].default_value = rough
    bsdf.inputs["Metallic"].default_value = metal
    if emission:
        bsdf.inputs["Emission Color"].default_value = (*(c ** 2.2 for c in emission), 1.0)
        bsdf.inputs["Emission Strength"].default_value = e_strength
    _mats[name] = m
    return m

SANDSTONE = lambda: mat("Sandstone", (0.62, 0.47, 0.32), 0.95)
SAND_DARK = lambda: mat("SandstoneDark", (0.45, 0.34, 0.23), 0.95)
BRASS = lambda: mat("Brass", (0.72, 0.55, 0.28), 0.35, 0.8)
GLOW_AMBER = lambda: mat("GlowAmber", (1.0, 0.62, 0.18), 0.4, 0.0, (1.0, 0.55, 0.12), 2.4)
GLOW_TEAL = lambda: mat("GlowTeal", (0.15, 0.85, 0.8), 0.4, 0.0, (0.1, 0.8, 0.75), 2.4)
GLOW_VIOLET = lambda: mat("GlowViolet", (0.62, 0.4, 1.0), 0.4, 0.0, (0.55, 0.35, 1.0), 2.4)
GLOW_MOON = lambda: mat("GlowMoon", (0.65, 0.85, 1.0), 0.35, 0.0, (0.55, 0.8, 1.0), 2.8)

# ---------------------------------------------------------------- primitives
def _finish(obj, name, material, parent):
    obj.name = name
    if material:
        obj.data.materials.append(material)
    for p in obj.data.polygons:
        p.use_smooth = False
    if parent:
        obj.parent = parent
    return obj

def box(name, loc, size, material, parent, rot=(0, 0, 0)):
    bpy.ops.mesh.primitive_cube_add(location=loc, rotation=rot)
    o = bpy.context.active_object
    o.dimensions = size
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    return _finish(o, name, material, parent)

def cyl(name, loc, r1, r2, depth, material, parent, verts=10, rot=(0, 0, 0)):
    bpy.ops.mesh.primitive_cone_add(vertices=verts, radius1=r1, radius2=r2,
                                    depth=depth, location=loc, rotation=rot)
    return _finish(bpy.context.active_object, name, material, parent)

def sphere(name, loc, radius, material, parent, scale=(1, 1, 1), seg=14):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=seg, ring_count=max(6, seg // 2),
                                         radius=radius, location=loc)
    o = bpy.context.active_object
    o.scale = scale
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    return _finish(o, name, material, parent)

def ico(name, loc, radius, material, parent, scale=(1, 1, 1)):
    bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=1, radius=radius, location=loc)
    o = bpy.context.active_object
    o.scale = scale
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    return _finish(o, name, material, parent)

def torus(name, loc, major, minor, material, parent, rot=(0, 0, 0)):
    bpy.ops.mesh.primitive_torus_add(major_segments=20, minor_segments=6,
                                     major_radius=major, minor_radius=minor,
                                     location=loc, rotation=rot)
    return _finish(bpy.context.active_object, name, material, parent)

def root(name, loc=(0, 0, 0)):
    e = bpy.data.objects.new(name, None)
    e.empty_display_type = 'PLAIN_AXES'
    e.location = loc
    bpy.context.collection.objects.link(e)
    return e

def reset_scene():
    bpy.ops.object.select_all(action='SELECT')
    bpy.ops.object.delete()
    for block in (bpy.data.meshes, bpy.data.cameras, bpy.data.lights):
        for item in list(block):
            if item.users == 0:
                block.remove(item)

# ---------------------------------------------------------------- explorer
def build_explorer():
    """Cowboy-ish explorer, ~1.78m, origin at feet, faces -Y. T-pose-ish arms
    slightly lowered; separate named parts = rig-ready."""
    r = root("Explorer")
    skin = mat("Skin", (0.85, 0.6, 0.4), 0.65)
    shirt = mat("ShirtTeal", (0.13, 0.32, 0.42), 0.8)
    vest = mat("VestLeather", (0.42, 0.27, 0.15), 0.85)
    pants = mat("Pants", (0.3, 0.24, 0.18), 0.9)
    boot = mat("Boots", (0.25, 0.15, 0.08), 0.8)
    hat_m = mat("Hat", (0.48, 0.33, 0.16), 0.9)
    scarf = mat("ScarfRed", (0.72, 0.2, 0.16), 0.85)
    pack = mat("Backpack", (0.45, 0.38, 0.2), 0.9)
    dark = mat("Dark", (0.08, 0.06, 0.05), 0.6)

    for side, sx in (("L", -1), ("R", 1)):
        # leg + boot (toe toward -Y)
        cyl(f"Leg_{side}", (0.13 * sx, 0, 0.48), 0.085, 0.105, 0.72, pants, r, verts=8)
        box(f"Boot_{side}", (0.13 * sx, -0.06, 0.07), (0.15, 0.34, 0.14), boot, r)
        cyl(f"BootCuff_{side}", (0.13 * sx, 0, 0.2), 0.115, 0.1, 0.14, vest, r, verts=8)
        # arm angled down-out, hand
        ang = math.radians(38) * sx
        cyl(f"Arm_{side}", (0.38 * sx, 0, 1.18), 0.065, 0.08, 0.58, shirt, r,
            verts=8, rot=(0, ang, 0))
        sphere(f"Hand_{side}", (0.56 * sx, 0, 0.96), 0.075, skin, r, seg=10)
        cyl(f"Cuff_{side}", (0.51 * sx, 0, 1.03), 0.085, 0.075, 0.1, vest, r,
            verts=8, rot=(0, ang, 0))

    box("Hips", (0, 0, 0.88), (0.4, 0.26, 0.2), pants, r)
    box("Belt", (0, 0, 0.99), (0.43, 0.29, 0.09), boot, r)
    box("BeltBuckle", (0, -0.16, 0.99), (0.13, 0.03, 0.08), BRASS(), r)
    # torso: tapered shirt + open vest panels
    cyl("Torso", (0, 0, 1.24), 0.24, 0.2, 0.52, shirt, r, verts=10)
    bpy.context.active_object.scale = (1.15, 0.78, 1)
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    for side, sx in (("L", -1), ("R", 1)):
        box(f"VestPanel_{side}", (0.17 * sx, -0.13, 1.26), (0.17, 0.06, 0.46), vest, r,
            rot=(0, 0, math.radians(6) * sx))
    box("VestBack", (0, 0.16, 1.26), (0.44, 0.06, 0.46), vest, r)
    # scarf ring + tail
    torus("Scarf", (0, 0, 1.5), 0.16, 0.055, scarf, r)
    box("ScarfTail", (0.1, -0.17, 1.34), (0.13, 0.04, 0.3), scarf, r,
        rot=(math.radians(8), 0, math.radians(-10)))
    # head, nose, eyes
    sphere("Head", (0, 0, 1.68), 0.21, skin, r, scale=(0.92, 0.95, 1.05), seg=16)
    sphere("Nose", (0, -0.2, 1.66), 0.045, skin, r, seg=8)
    for side, sx in (("L", -1), ("R", 1)):
        sphere(f"Eye_{side}", (0.075 * sx, -0.185, 1.72), 0.028, dark, r, seg=8)
        box(f"Brow_{side}", (0.075 * sx, -0.19, 1.78), (0.09, 0.02, 0.025), dark, r)
    sphere("Beard", (0, -0.1, 1.56), 0.16, mat("HairBrown", (0.25, 0.15, 0.08), 0.9), r,
           scale=(0.95, 0.8, 0.9), seg=12)
    # cowboy hat: wide brim + crown + band
    cyl("HatBrim", (0, 0, 1.84), 0.42, 0.42, 0.035, hat_m, r, verts=18)
    cyl("HatCrown", (0, 0, 1.96), 0.21, 0.24, 0.22, hat_m, r, verts=14)
    cyl("HatBand", (0, 0, 1.88), 0.245, 0.25, 0.07, scarf, r, verts=14)
    # backpack + bedroll + canteen
    box("Backpack", (0, 0.27, 1.22), (0.4, 0.2, 0.52), pack, r)
    box("BackpackFlap", (0, 0.3, 1.44), (0.42, 0.22, 0.1), vest, r)
    cyl("Bedroll", (0, 0.27, 1.56), 0.1, 0.1, 0.44, scarf, r, verts=10,
        rot=(0, math.radians(90), 0))
    cyl("Canteen", (0.27, 0.1, 0.92), 0.07, 0.07, 0.18, BRASS(), r, verts=10)
    return r

# ---------------------------------------------------------------- Taneen
def build_taneen():
    """Companion drone: brass orb, glowing eye lens, antenna, side wings."""
    r = root("Taneen")
    shell = mat("DroneShell", (0.78, 0.62, 0.34), 0.35, 0.75)
    dark_metal = mat("DroneDark", (0.16, 0.15, 0.17), 0.4, 0.7)
    sphere("Body", (0, 0, 0), 0.26, shell, r, scale=(1, 0.92, 0.95), seg=18)
    # face plate + eye (faces -Y)
    sphere("FacePlate", (0, -0.17, 0.02), 0.19, dark_metal, r, scale=(1, 0.55, 0.9), seg=14)
    sphere("EyeLens", (0, -0.26, 0.04), 0.1, GLOW_MOON(), r, scale=(1, 0.5, 1), seg=14)
    sphere("EyePupil", (0, -0.3, 0.04), 0.045, mat("Pupil", (0.02, 0.03, 0.06), 0.3), r,
           scale=(1, 0.5, 1), seg=10)
    torus("EyeRing", (0, -0.25, 0.04), 0.13, 0.025, BRASS(), r, rot=(math.radians(90), 0, 0))
    # equator ring + belly light
    torus("EquatorRing", (0, 0, -0.05), 0.3, 0.035, BRASS(), r, rot=(math.radians(78), 0, math.radians(12)))
    sphere("BellyLight", (0, 0, -0.24), 0.07, GLOW_AMBER(), r, scale=(1, 1, 0.6), seg=10)
    # antenna + tip
    cyl("Antenna", (0.1, 0.05, 0.36), 0.016, 0.016, 0.3, dark_metal, r, verts=6,
        rot=(math.radians(-14), math.radians(-10), 0))
    sphere("AntennaTip", (0.15, 0.12, 0.52), 0.045, GLOW_AMBER(), r, seg=10)
    # little wings with rotor discs
    for side, sx in (("L", -1), ("R", 1)):
        box(f"Wing_{side}", (0.36 * sx, 0.03, 0.1), (0.3, 0.16, 0.03), shell, r,
            rot=(0, math.radians(14) * sx, math.radians(-8) * sx))
        cyl(f"Rotor_{side}", (0.5 * sx, 0.03, 0.17), 0.13, 0.13, 0.015, dark_metal, r, verts=14)
        sphere(f"WingLight_{side}", (0.5 * sx, -0.06, 0.08), 0.035, GLOW_TEAL(), r, seg=8)
    # cheek vents
    for side, sx in (("L", -1), ("R", 1)):
        box(f"Vent_{side}", (0.24 * sx, -0.1, -0.08), (0.04, 0.1, 0.12), dark_metal, r)
    return r

# ---------------------------------------------------------------- obelisk
def build_obelisk():
    """Central obelisk ~4.5m, stepped base, glyph bands, orb socket on top."""
    r = root("Obelisk")
    box("BaseStep1", (0, 0, 0.14), (1.9, 1.9, 0.28), SAND_DARK(), r)
    box("BaseStep2", (0, 0, 0.42), (1.45, 1.45, 0.3), SANDSTONE(), r)
    box("Plinth", (0, 0, 0.72), (1.05, 1.05, 0.32), SAND_DARK(), r)
    # tapered 4-sided shaft
    cyl("Shaft", (0, 0, 2.55), 0.62, 0.34, 3.4, SANDSTONE(), r, verts=4,
        rot=(0, 0, math.radians(45)))
    # glyph bands: brass rings + glowing glyph studs on 4 faces
    for i, z in enumerate((1.35, 2.15, 2.95, 3.7)):
        w = 0.86 - i * 0.1
        box(f"GlyphBand_{i}", (0, 0, z), (w, w, 0.12), BRASS(), r)
        for f in range(4):
            a = math.radians(90 * f)
            gx, gy = math.sin(a) * (w / 2 + 0.02), -math.cos(a) * (w / 2 + 0.02)
            box(f"Glyph_{i}_{f}", (gx, gy, z), (0.14, 0.05, 0.2),
                GLOW_AMBER() if i % 2 == 0 else GLOW_TEAL(), r, rot=(0, 0, -a))
    # capital + socket prongs + resting orb
    cyl("Capital", (0, 0, 4.32), 0.3, 0.48, 0.26, SAND_DARK(), r, verts=4,
        rot=(0, 0, math.radians(45)))
    for f in range(4):
        a = math.radians(90 * f + 45)
        cyl(f"SocketProng_{f}", (math.sin(a) * 0.3, math.cos(a) * 0.3, 4.62),
            0.035, 0.06, 0.42, BRASS(), r, verts=6,
            rot=(math.radians(18) * math.cos(a), math.radians(-18) * math.sin(a), 0))
    ico("PulseOrb", (0, 0, 4.78), 0.34, GLOW_AMBER(), r, scale=(1, 1, 1.25))
    return r

# ---------------------------------------------------------------- beacons
def _beacon_base(r, accent):
    cyl("Base", (0, 0, 0.16), 0.72, 0.58, 0.32, SAND_DARK(), r, verts=8)
    cyl("Pillar", (0, 0, 1.15), 0.46, 0.34, 1.7, SANDSTONE(), r, verts=6)
    torus("Collar", (0, 0, 1.92), 0.4, 0.06, BRASS(), r)
    box("AccentBand", (0, 0, 0.62), (0.8, 0.8, 0.14), accent, r)
    for f in range(4):  # feet stones
        a = math.radians(90 * f + 45)
        ico(f"FootStone_{f}", (math.sin(a) * 0.62, math.cos(a) * 0.62, 0.12),
            0.17, SAND_DARK(), r, scale=(1, 1, 0.7))

def build_beacon_call():
    """Beacon of the Call — warm amber horn / voice motif."""
    r = root("BeaconCall")
    _beacon_base(r, GLOW_AMBER())
    # flared horn pointing up-out, like a call across the desert
    cyl("HornStem", (0, 0, 2.15), 0.13, 0.17, 0.4, BRASS(), r, verts=10)
    cyl("HornBell", (0, -0.14, 2.52), 0.14, 0.42, 0.55, BRASS(), r, verts=14,
        rot=(math.radians(38), 0, 0))
    ico("CallOrb", (0, 0, 2.28), 0.2, GLOW_AMBER(), r)
    for i, rad in enumerate((0.34, 0.5)):  # sound-wave rings
        torus(f"WaveRing_{i}", (0, -0.3 - i * 0.16, 2.66 + i * 0.1), rad, 0.03,
              GLOW_AMBER(), r, rot=(math.radians(52), 0, 0))
    return r

def build_beacon_thirst():
    """Beacon of Thirst — well / water motif, teal glow."""
    r = root("BeaconThirst")
    _beacon_base(r, GLOW_TEAL())
    # well ring + posts + little roof + bucket
    cyl("WellRing", (0, 0, 2.12), 0.46, 0.4, 0.3, SAND_DARK(), r, verts=10)
    cyl("WaterDisc", (0, 0, 2.24), 0.38, 0.38, 0.05,
        mat("WaterGlow", (0.1, 0.55, 0.7), 0.15, 0.0, (0.05, 0.5, 0.65), 1.6), r, verts=14)
    for side, sx in (("L", -1), ("R", 1)):
        cyl(f"WellPost_{side}", (0.44 * sx, 0, 2.55), 0.05, 0.06, 0.85, SAND_DARK(), r, verts=6)
    cyl("WellRoof", (0, 0, 3.08), 0.62, 0.02, 0.34, mat("RoofCloth", (0.6, 0.3, 0.18), 0.9), r, verts=4,
        rot=(0, 0, math.radians(45)))
    cyl("Bucket", (0, 0, 2.62), 0.11, 0.14, 0.2, BRASS(), r, verts=10)
    ico("ThirstOrb", (0, 0, 2.62), 0.09, GLOW_TEAL(), r, scale=(1, 1, 1.3))
    for i in range(3):  # droplet studs
        a = math.radians(120 * i)
        ico(f"Droplet_{i}", (math.sin(a) * 0.52, math.cos(a) * 0.52, 1.55),
            0.08, GLOW_TEAL(), r, scale=(1, 1, 1.5))
    return r

def build_beacon_names():
    """Beacon of Names — tablet / glyph motif, violet glow."""
    r = root("BeaconNames")
    _beacon_base(r, GLOW_VIOLET())
    # standing tablet with glowing glyph rows
    box("Tablet", (0, 0, 2.55), (0.78, 0.16, 1.15), SAND_DARK(), r,
        rot=(math.radians(-6), 0, 0))
    box("TabletFrame", (0, -0.06, 2.55), (0.86, 0.08, 1.23), BRASS(), r,
        rot=(math.radians(-6), 0, 0))
    for row in range(4):
        for col in range(3):
            w = 0.1 + ((row * 3 + col) % 3) * 0.045
            box(f"NameGlyph_{row}_{col}",
                (-0.22 + col * 0.22, -0.13 - row * 0.012, 2.92 - row * 0.25),
                (w, 0.04, 0.09), GLOW_VIOLET(), r, rot=(math.radians(-6), 0, 0))
    ico("NamesOrb", (0, 0, 3.32), 0.16, GLOW_VIOLET(), r, scale=(1, 1, 1.3))
    for side, sx in (("L", -1), ("R", 1)):  # side scrolls
        cyl(f"Scroll_{side}", (0.52 * sx, 0, 2.2), 0.09, 0.09, 0.7,
            mat("Parchment", (0.85, 0.76, 0.55), 0.9), r, verts=10)
    return r

# ---------------------------------------------------------------- props
def build_arch():
    r = root("RuinArch")
    for side, sx in (("L", -1), ("R", 1)):
        box(f"Pillar_{side}", (1.7 * sx, 0, 1.5), (0.85, 1.0, 3.0), SANDSTONE(), r)
        box(f"PillarCap_{side}", (1.7 * sx, 0, 3.12), (1.05, 1.15, 0.28), SAND_DARK(), r)
        box(f"PillarBase_{side}", (1.7 * sx, 0, 0.18), (1.1, 1.2, 0.36), SAND_DARK(), r)
    box("Lintel", (0, 0, 3.55), (4.5, 1.05, 0.6), SANDSTONE(), r)
    box("LintelBand", (0, 0, 3.28), (4.55, 1.1, 0.14), BRASS(), r)
    box("BrokenChunk", (1.55, 0, 4.05), (1.3, 0.9, 0.45), SAND_DARK(), r,
        rot=(0, 0, math.radians(4)))
    for i in range(5):
        box(f"ArchGlyph_{i}", (-1.6 + i * 0.8, -0.56, 3.55), (0.3, 0.05, 0.3),
            GLOW_AMBER() if i % 2 else GLOW_TEAL(), r)
    ico("FallenStone", (-2.6, 0.4, 0.35), 0.55, SAND_DARK(), r, scale=(1.2, 1, 0.65))
    return r

def build_cactus():
    r = root("Cactus")
    green = mat("CactusGreen", (0.2, 0.45, 0.26), 0.85)
    green_d = mat("CactusDark", (0.15, 0.36, 0.2), 0.85)
    cyl("Trunk", (0, 0, 0.85), 0.24, 0.3, 1.7, green, r, verts=10)
    sphere("TrunkTop", (0, 0, 1.72), 0.24, green, r, seg=12)
    for side, sx, h in (("L", -1, 1.15), ("R", 1, 0.9)):
        cyl(f"ArmElbow_{side}", (0.38 * sx, 0, h - 0.18), 0.13, 0.13, 0.5, green_d, r,
            verts=8, rot=(0, math.radians(90), 0))
        cyl(f"ArmUp_{side}", (0.58 * sx, 0, h + 0.12), 0.12, 0.14, 0.62, green, r, verts=8)
        sphere(f"ArmTop_{side}", (0.58 * sx, 0, h + 0.44), 0.12, green, r, seg=10)
    sphere("Flower", (0, 0, 1.98), 0.09, mat("FlowerPink", (0.9, 0.4, 0.55), 0.7), r,
           scale=(1, 1, 0.7), seg=10)
    return r

def build_rock():
    r = root("Rock")
    ico("RockMain", (0, 0, 0.38), 0.62, mat("RockMat", (0.55, 0.44, 0.35), 0.98), r,
        scale=(1.25, 1.0, 0.72))
    ico("RockSmall", (0.62, 0.25, 0.2), 0.34, SAND_DARK(), r, scale=(1, 1, 0.7))
    ico("RockChip", (-0.58, -0.3, 0.14), 0.24, SANDSTONE(), r, scale=(1.1, 0.9, 0.6))
    return r

# ---------------------------------------------------------------- expansion
def build_npc():
    """Villager NPC: robe, turban, sash, staff. Origin at feet, faces -Y."""
    r = root("Villager")
    skin = mat("SkinWarm", (0.72, 0.48, 0.32), 0.65)
    robe = mat("RobeSand", (0.82, 0.7, 0.5), 0.95)
    robe_d = mat("RobeTrim", (0.55, 0.3, 0.18), 0.9)
    sash = mat("SashTeal", (0.1, 0.45, 0.48), 0.85)
    cyl("Robe", (0, 0, 0.62), 0.42, 0.24, 1.24, robe, r, verts=12)
    torus("RobeHem", (0, 0, 0.06), 0.4, 0.035, robe_d, r)
    cyl("Torso", (0, 0, 1.32), 0.25, 0.21, 0.42, robe, r, verts=10)
    box("Sash", (0, -0.16, 1.34), (0.14, 0.05, 0.52), sash, r, rot=(0, 0, math.radians(38)))
    torus("WaistCord", (0, 0, 1.14), 0.26, 0.03, robe_d, r)
    for side, sx in (("L", -1), ("R", 1)):
        cyl(f"Sleeve_{side}", (0.34 * sx, 0, 1.22), 0.09, 0.12, 0.52, robe, r, verts=8,
            rot=(0, math.radians(30) * sx, 0))
        sphere(f"Hand_{side}", (0.47 * sx, -0.02, 1.0), 0.07, skin, r, seg=10)
        box(f"Sandal_{side}", (0.14 * sx, -0.1, 0.035), (0.13, 0.3, 0.07), robe_d, r)
    sphere("Head", (0, 0, 1.72), 0.2, skin, r, scale=(0.92, 0.95, 1.05), seg=16)
    sphere("Beard", (0, -0.09, 1.6), 0.15, mat("BeardGrey", (0.75, 0.73, 0.7), 0.95), r,
           scale=(0.95, 0.8, 0.95), seg=12)
    for side, sx in (("L", -1), ("R", 1)):
        sphere(f"Eye_{side}", (0.07 * sx, -0.18, 1.76), 0.026, mat("Dark", (0.08, 0.06, 0.05), 0.6), r, seg=8)
    torus("TurbanWrap", (0, 0, 1.9), 0.19, 0.085, mat("TurbanCloth", (0.92, 0.88, 0.78), 0.95), r)
    sphere("TurbanTop", (0, 0, 1.97), 0.17, mat("TurbanCloth", (0.92, 0.88, 0.78), 0.95), r,
           scale=(1, 1, 0.75), seg=12)
    ico("TurbanGem", (0, -0.24, 1.9), 0.05, GLOW_TEAL(), r)
    cyl("Staff", (0.52, -0.05, 0.95), 0.028, 0.035, 1.9, mat("StaffWood", (0.4, 0.26, 0.14), 0.9), r, verts=8)
    ico("StaffCrystal", (0.52, -0.05, 1.98), 0.09, GLOW_TEAL(), r, scale=(1, 1, 1.5))
    return r

def build_monster():
    """Sand wraith enemy: hunched, long claw arms, horns, glowing eyes."""
    r = root("SandWraith")
    hide = mat("WraithHide", (0.32, 0.26, 0.3), 0.95)
    hide_d = mat("WraithDark", (0.2, 0.16, 0.2), 0.95)
    bone = mat("Bone", (0.85, 0.8, 0.68), 0.8)
    sphere("Body", (0, 0.05, 0.95), 0.52, hide, r, scale=(1.0, 0.95, 1.15), seg=14)
    sphere("Belly", (0, -0.28, 0.82), 0.38, hide_d, r, scale=(0.9, 0.7, 1.0), seg=12)
    for i in range(4):  # back spikes
        cyl(f"Spike_{i}", (0, 0.42 - i * 0.05, 1.5 - i * 0.3), 0.02, 0.09, 0.42, bone, r,
            verts=6, rot=(math.radians(38), 0, 0))
    sphere("Head", (0, -0.32, 1.62), 0.34, hide, r, scale=(0.95, 1.05, 0.9), seg=14)
    box("Jaw", (0, -0.55, 1.42), (0.42, 0.34, 0.16), hide_d, r, rot=(math.radians(10), 0, 0))
    for i in range(5):  # teeth
        cyl(f"Tooth_{i}", (-0.16 + i * 0.08, -0.66, 1.5), 0.005, 0.028, 0.14, bone, r, verts=5)
        cyl(f"Fang_{i}", (-0.16 + i * 0.08, -0.64, 1.36), 0.028, 0.005, 0.12, bone, r, verts=5)
    for side, sx in (("L", -1), ("R", 1)):
        sphere(f"Eye_{side}", (0.14 * sx, -0.6, 1.72), 0.055,
               mat("GlowRed", (1.0, 0.2, 0.1), 0.4, 0.0, (1.0, 0.15, 0.05), 3.0), r, seg=10)
        cyl(f"Horn_{side}", (0.3 * sx, -0.18, 1.95), 0.02, 0.09, 0.55, bone, r, verts=7,
            rot=(math.radians(-24), math.radians(-32) * sx, 0))
        # long arm reaching down-forward + claws
        cyl(f"Arm_{side}", (0.62 * sx, -0.18, 0.95), 0.09, 0.14, 1.05, hide, r, verts=8,
            rot=(math.radians(16), math.radians(20) * sx, 0))
        sphere(f"ClawHand_{side}", (0.78 * sx, -0.34, 0.42), 0.14, hide_d, r, seg=10)
        for c in range(3):
            cyl(f"Claw_{side}_{c}", (0.78 * sx + (c - 1) * 0.09, -0.48, 0.3),
                0.005, 0.03, 0.3, bone, r, verts=5, rot=(math.radians(52), 0, 0))
        cyl(f"Leg_{side}", (0.26 * sx, 0.05, 0.32), 0.1, 0.16, 0.62, hide_d, r, verts=8)
        box(f"Foot_{side}", (0.26 * sx, -0.14, 0.06), (0.2, 0.42, 0.12), hide_d, r)
    cyl("Tail", (0, 0.62, 0.55), 0.02, 0.11, 0.95, hide, r, verts=8,
        rot=(math.radians(62), 0, 0))
    cyl("TailSpike", (0, 1.05, 0.28), 0.005, 0.06, 0.3, bone, r, verts=6,
        rot=(math.radians(80), 0, 0))
    return r

def build_revolver():
    """Revolver, origin at grip center, barrel toward -Y, ~0.34m long."""
    r = root("Revolver")
    steel = mat("GunSteel", (0.35, 0.37, 0.42), 0.3, 0.9)
    steel_d = mat("GunDark", (0.16, 0.17, 0.2), 0.35, 0.85)
    grip_m = mat("GripWood", (0.45, 0.27, 0.14), 0.8)
    cyl("Barrel", (0, -0.17, 0.1), 0.032, 0.036, 0.26, steel, r, verts=12,
        rot=(math.radians(90), 0, 0))
    cyl("Muzzle", (0, -0.31, 0.1), 0.042, 0.042, 0.035, steel_d, r, verts=12,
        rot=(math.radians(90), 0, 0))
    box("TopRib", (0, -0.17, 0.145), (0.025, 0.26, 0.02), steel_d, r)
    box("FrontSight", (0, -0.29, 0.17), (0.015, 0.03, 0.04), BRASS(), r)
    cyl("Chamber", (0, -0.015, 0.1), 0.055, 0.055, 0.07, steel, r, verts=12,
        rot=(math.radians(90), 0, 0))
    for i in range(6):
        a = math.radians(60 * i)
        cyl(f"ChamberHole_{i}", (math.cos(a) * 0.034, -0.052, 0.1 + math.sin(a) * 0.034),
            0.011, 0.011, 0.012, steel_d, r, verts=8, rot=(math.radians(90), 0, 0))
    box("Frame", (0, 0.045, 0.085), (0.045, 0.09, 0.1), steel, r)
    box("Hammer", (0, 0.1, 0.15), (0.03, 0.05, 0.06), steel_d, r, rot=(math.radians(-28), 0, 0))
    box("Grip", (0, 0.075, -0.045), (0.05, 0.075, 0.19), grip_m, r, rot=(math.radians(18), 0, 0))
    torus("TriggerGuard", (0, 0.0, -0.005), 0.045, 0.01, steel_d, r, rot=(0, math.radians(90), 0))
    box("Trigger", (0, 0.015, 0.0), (0.015, 0.02, 0.055), steel_d, r, rot=(math.radians(14), 0, 0))
    return r

def build_chest():
    """Treasure chest, lid ajar with glowing coins. Origin at base center."""
    r = root("TreasureChest")
    wood = mat("ChestWood", (0.42, 0.26, 0.13), 0.85)
    wood_d = mat("ChestWoodDark", (0.3, 0.18, 0.09), 0.9)
    gold = mat("Gold", (0.95, 0.72, 0.22), 0.25, 0.9)
    box("ChestBase", (0, 0, 0.26), (0.95, 0.62, 0.52), wood, r)
    for i, x in enumerate((-0.34, 0.0, 0.34)):
        box(f"BaseBand_{i}", (x, 0, 0.26), (0.09, 0.66, 0.56), BRASS(), r)
    box("CoinPile", (0, 0, 0.54), (0.8, 0.48, 0.1), gold, r)
    for i in range(7):
        cyl(f"Coin_{i}", (-0.3 + (i % 4) * 0.19, -0.14 + (i // 4) * 0.26, 0.61),
            0.07, 0.07, 0.018, gold, r, verts=14, rot=(math.radians(8 * (i % 3)), 0, 0))
    ico("Gem", (0.12, 0.05, 0.66), 0.07, GLOW_TEAL(), r, scale=(1, 1, 1.4))
    # curved lid, hinged open at back
    lid = cyl("Lid", (0, 0.34, 0.78), 0.33, 0.33, 0.95, wood_d, r, verts=14,
              rot=(0, math.radians(90), 0))
    lid.scale = (1, 1, 0.62)
    bpy.context.view_layer.objects.active = lid
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    for i, x in enumerate((-0.34, 0.34)):
        torus(f"LidBand_{i}", (x, 0.34, 0.78), 0.34, 0.03, BRASS(), r,
              rot=(0, math.radians(90), 0))
    box("LockPlate", (0, -0.33, 0.42), (0.18, 0.04, 0.24), BRASS(), r)
    ico("LockGem", (0, -0.36, 0.42), 0.055, GLOW_AMBER(), r)
    return r

def build_coin():
    """Gold coin pickup, origin center, face toward -Y."""
    r = root("GoldCoin")
    gold = mat("Gold", (0.95, 0.72, 0.22), 0.25, 0.9)
    cyl("CoinBody", (0, 0, 0), 0.3, 0.3, 0.07, gold, r, verts=24, rot=(math.radians(90), 0, 0))
    torus("CoinRim", (0, -0.04, 0), 0.24, 0.028, BRASS(), r, rot=(math.radians(90), 0, 0))
    ico("CoinStar", (0, -0.05, 0), 0.13, GLOW_AMBER(), r, scale=(1, 0.4, 1.25))
    torus("CoinRimBack", (0, 0.04, 0), 0.24, 0.028, BRASS(), r, rot=(math.radians(90), 0, 0))
    return r


BUILDERS = [
    ("explorer", build_explorer),
    ("taneen", build_taneen),
    ("obelisk", build_obelisk),
    ("beacon-call", build_beacon_call),
    ("beacon-thirst", build_beacon_thirst),
    ("beacon-names", build_beacon_names),
    ("ruin-arch", build_arch),
    ("cactus", build_cactus),
    ("rock", build_rock),
    ("villager", build_npc),
    ("sand-wraith", build_monster),
    ("revolver", build_revolver),
    ("treasure-chest", build_chest),
    ("gold-coin", build_coin),
]

def export_glb(root_obj, path):
    bpy.ops.object.select_all(action='DESELECT')
    for o in [root_obj] + list(root_obj.children_recursive):
        o.select_set(True)
    bpy.context.view_layer.objects.active = root_obj
    bpy.ops.export_scene.gltf(filepath=path, export_format='GLB',
                              use_selection=True, export_apply=True,
                              export_yup=True)

def tri_count(root_obj):
    tris = 0
    for o in root_obj.children_recursive:
        if o.type == 'MESH':
            tris += sum(len(p.vertices) - 2 for p in o.data.polygons)
    return tris

# ---------------------------------------------------------------- main
reset_scene()
built = {}
for fname, fn in BUILDERS:
    r = fn()
    built[fname] = r
    path = os.path.join(OUT, fname + ".glb")
    export_glb(r, path)
    print(f"EXPORTED {fname}.glb tris={tri_count(r)} parts={len(r.children_recursive)} "
          f"bytes={os.path.getsize(path)}")

# ---- lineup render: spread assets along X on a sand plane, sunset light
layout = [("explorer", -8.6, 0), ("villager", -7.3, 0), ("sand-wraith", -5.7, 0),
          ("taneen", -4.2, 1.05), ("beacon-call", -2.9, 0), ("beacon-thirst", -1.2, 0),
          ("obelisk", 0.9, 0), ("beacon-names", 3.0, 0), ("ruin-arch", 5.7, 0),
          ("cactus", 8.2, 0), ("rock", 9.1, 0), ("treasure-chest", -6.5, 0),
          ("gold-coin", 4.3, 1.1), ("revolver", -4.2, 0.45)]
for fname, x, z in layout:
    built[fname].location = (x, 0, z)
    if fname == "ruin-arch":
        built[fname].scale = (0.72, 0.72, 0.72)
    if fname == "obelisk":
        built[fname].scale = (0.8, 0.8, 0.8)
    if fname == "treasure-chest":
        built[fname].location = (-6.5, -2.2, 0)
    if fname == "revolver":
        built[fname].scale = (2.6, 2.6, 2.6)
        built[fname].location = (-4.2, -2.0, 0.45)
    if fname == "gold-coin":
        built[fname].location = (4.3, -1.6, 1.1)

bpy.ops.mesh.primitive_plane_add(size=60, location=(1, 6, 0))
ground = bpy.context.active_object
ground.name = "Ground"
ground.data.materials.append(mat("GroundSand", (0.83, 0.63, 0.42), 1.0))

sun_data = bpy.data.lights.new("Sun", 'SUN')
sun_data.energy = 4.5
sun_data.color = (1.0, 0.82, 0.6)
sun = bpy.data.objects.new("Sun", sun_data)
sun.rotation_euler = (math.radians(52), math.radians(8), math.radians(-38))
bpy.context.collection.objects.link(sun)

world = bpy.data.worlds.new("World")
world.use_nodes = True
world.node_tree.nodes["Background"].inputs[0].default_value = (0.98, 0.76, 0.55, 1)
world.node_tree.nodes["Background"].inputs[1].default_value = 0.55
bpy.context.scene.world = world

cam_data = bpy.data.cameras.new("Cam")
cam_data.lens = 36
cam = bpy.data.objects.new("Cam", cam_data)
cam.location = (0.4, -21.5, 5.2)
target = Vector((0.4, 0, 1.4))
cam.rotation_euler = (target - cam.location).to_track_quat('-Z', 'Y').to_euler()
bpy.context.collection.objects.link(cam)
bpy.context.scene.camera = cam

scene = bpy.context.scene
# EEVEE needs EGL/GPU (absent on this VM) -> Cycles CPU, low samples.
scene.render.engine = 'CYCLES'
scene.cycles.samples = 24
scene.cycles.device = 'CPU'
scene.cycles.use_denoising = True
scene.render.resolution_x = 1600
scene.render.resolution_y = 800
scene.render.filepath = os.path.join(SHOTS, "blender-lineup.png")
bpy.ops.render.render(write_still=True)
print("RENDERED", scene.render.filepath, "engine", scene.render.engine)
