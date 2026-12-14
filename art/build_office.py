from math import cos, pi, sin
from pathlib import Path

import bpy
from mathutils import Vector


ROOT = Path(__file__).resolve().parents[1]
ASSETS = ROOT / "panel" / "assets"
ASSETS.mkdir(exist_ok=True)
bpy.ops.wm.read_factory_settings(use_empty=True)


def material(name, rgb, emission=0):
    mat = bpy.data.materials.new(name)
    mat.diffuse_color = (*rgb, 1)
    mat.use_nodes = True
    shader = mat.node_tree.nodes.get("Principled BSDF")
    shader.inputs["Base Color"].default_value = mat.diffuse_color
    shader.inputs["Roughness"].default_value = 0.47
    shader.inputs["Emission Color"].default_value = mat.diffuse_color
    shader.inputs["Emission Strength"].default_value = emission
    return mat


ink = material("Midnight steel", (0.021, 0.044, 0.086))
rim = material("Petrol blue", (0.036, 0.15, 0.22))
floor = material("Blue slate", (0.082, 0.15, 0.19))
wall = material("Deep teal", (0.037, 0.10, 0.15))
edge = material("Wall details", (0.071, 0.23, 0.29))
screen = material("Screen glass", (0.013, 0.038, 0.063))
wood = material("Warm oak", (0.48, 0.26, 0.13))
paper = material("Ivory", (0.84, 0.89, 0.85))
leaf = material("Rubber plant", (0.075, 0.37, 0.21))
leaf_light = material("Young leaves", (0.14, 0.50, 0.25))
clay = material("Terracotta", (0.60, 0.21, 0.13))
cyan = material("Tidal light", (0.12, 0.84, 0.75), 0.45)
amber = material("Warm light", (1.0, 0.47, 0.13), 0.35)
coral = material("Coral", (0.91, 0.29, 0.17))
lavender = material("Lavender", (0.46, 0.34, 0.92))


def finish(name, mat, parent=None):
    obj = bpy.context.object
    obj.name = name
    obj.data.materials.append(mat)
    if parent:
        obj.parent = parent
    return obj


def box(name, xyz, size, mat, bevel=0.045, parent=None):
    bpy.ops.mesh.primitive_cube_add(size=1, location=xyz)
    obj = finish(name, mat, parent)
    obj.scale = size
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    if bevel:
        mod = obj.modifiers.new("Rounded edges", "BEVEL")
        mod.width = bevel
        mod.segments = 3
        mod = obj.modifiers.new("Normals", "WEIGHTED_NORMAL")
        mod.keep_sharp = True
    return obj


def ellipsoid(name, xyz, size, mat, parent=None):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=20, ring_count=12, location=xyz)
    obj = finish(name, mat, parent)
    obj.scale = size
    for face in obj.data.polygons:
        face.use_smooth = True
    return obj


def cylinder(name, xyz, radius, depth, mat, parent=None):
    bpy.ops.mesh.primitive_cylinder_add(vertices=20, radius=radius, depth=depth, location=xyz)
    return finish(name, mat, parent)


def plant(x, y, z, scale=1):
    cylinder("Ceramic pot", (x, y, z + 0.18 * scale), 0.25 * scale, 0.36 * scale, clay)
    cylinder("Soil", (x, y, z + 0.37 * scale), 0.21 * scale, 0.03 * scale, ink)
    for i in range(7):
        angle = i * 2.4
        spread = (0.13 + 0.035 * i) * scale
        obj = ellipsoid("Leaf", (x + cos(angle) * spread, y + sin(angle) * spread, z + (0.54 + 0.051 * i) * scale),
                        (0.10 * scale, 0.088 * scale, 0.28 * scale), leaf if i % 2 else leaf_light)
        obj.rotation_euler = (-sin(angle) * 0.65, cos(angle) * 0.65, angle)


box("Floating foundation", (0, 0, -0.45), (11.3, 8.45, 0.7), ink, 0.25)
box("Foundation stripe", (0, 0, -0.15), (11.14, 8.25, 0.18), rim, 0.09)
box("Floor", (0, 0, -0.015), (10.95, 8.08, 0.17), floor, 0.08)
for i in range(-5, 6):
    box("Floor seam", (i, 0, 0.074), (0.012, 7.84, 0.005), wall, 0)
for i in range(-3, 4):
    box("Floor seam", (0, i, 0.074), (10.73, 0.012, 0.005), wall, 0)
box("Front light", (0, -4.23, -0.27), (8.8, 0.03, 0.042), cyan, 0.01)
box("Side light", (5.65, 0.15, -0.27), (0.03, 6.9, 0.042), cyan, 0.01)

box("Rear wall", (0, 3.86, 1.64), (10.93, 0.29, 3.25), wall, 0.1)
box("Side wall", (-5.31, 0.21, 1.64), (0.29, 7.11, 3.25), wall, 0.1)
box("Rear wall trim", (0, 3.83, 3.3), (10.9, 0.35, 0.13), rim)
box("Side wall trim", (-5.31, 0.2, 3.3), (0.35, 7.16, 0.13), rim)
box("Rear wall light", (0, 3.68, 2.97), (10.34, 0.03, 0.05), cyan)
box("Side wall light", (-5.12, 0.23, 2.97), (0.036, 6.5, 0.05), cyan)

for x in (-3.78, -2.44, -1.1):
    box("Window frame", (x, 3.65, 2.00), (1.19, 0.11, 1.26), edge)
    box("Window pane", (x, 3.58, 2.00), (1.05, 0.025, 1.13), screen)
    for i in range(4):
        box("Distant towers", (x - 0.33 + i * 0.22, 3.56, 1.64 + 0.058 * i),
            (0.09, 0.02, 0.2 + 0.10 * i), edge if i % 2 else rim, 0.009)
box("Worktree board", (2.47, 3.64, 2.12), (4.05, 0.13, 1.24), ink)
for i, color in enumerate((cyan, amber, lavender)):
    x = 1.35 + i * 1.12
    box("Board column", (x, 3.554, 2.1), (0.9, 0.04, 0.91), rim)
    box("Board heading", (x, 3.529, 2.427), (0.63, 0.025, 0.055), color)
    for j in range(2 + (i == 0)):
        box("Board note", (x, 3.52, 2.24 - 0.21 * j), (0.64, 0.035, 0.125), edge)
        box("Note tab", (x - 0.235, 3.497, 2.24 - 0.21 * j), (0.04, 0.018, 0.048), color)

for z in (1.12, 1.99):
    box("Display shelf", (-4.8, 0.4, z), (0.66, 2.75, 0.13), wood)
for i in range(6):
    box("Manual", (-4.76, -0.53 + 0.18 * i, 1.36), (0.28, 0.135, 0.36 + 0.045 * (i % 3)),
        (coral, cyan, lavender, paper, amber, rim)[i])
plant(-4.76, 1.27, 2.06, 0.52)
ellipsoid("Orca mascot body", (-4.72, 0.02, 2.31), (0.245, 0.43, 0.20), ink)
ellipsoid("Orca belly", (-4.64, -0.03, 2.23), (0.19, 0.34, 0.13), paper)
ellipsoid("Orca eye patch", (-4.49, -0.16, 2.35), (0.018, 0.09, 0.054), paper)
fin = ellipsoid("Orca dorsal fin", (-4.72, 0.12, 2.49), (0.064, 0.12, 0.18), ink)
fin.rotation_euler.x = -0.41
ellipsoid("Orca tail", (-4.73, 0.52, 2.38), (0.23, 0.13, 0.045), ink)

box("Rug", (0.54, -0.13, 0.092), (8.8, 4.95, 0.035), rim, 0.08)
for y in (-2.51, 2.25):
    box("Rug stitching", (0.54, y, 0.113), (8.47, 0.03, 0.008), edge, 0.002)


def station(key, x, y, suit, signal):
    box("Desk top", (x, y, 0.93), (2.68, 1.22, 0.16), wood, 0.08)
    for dx in (-1.10, 1.10):
        for dy in (-0.44, 0.44):
            box("Desk leg", (x + dx, y + dy, 0.51), (0.13, 0.14, 0.83), ink)
    box("Under-desk cable tray", (x, y + 0.43, 0.74), (2.24, 0.13, 0.25), rim)
    box("Monitor foot", (x, y + 0.20, 1.055), (0.65, 0.27, 0.07), ink)
    box("Monitor riser", (x, y + 0.27, 1.26), (0.12, 0.12, 0.4), ink)
    box("Monitor", (x, y + 0.24, 1.63), (1.24, 0.13, 0.71), ink, 0.08)
    box("Pixels", (x, y + 0.157, 1.63), (1.10, 0.035, 0.56), screen)
    for i in range(4):
        length = (0.69, 0.42, 0.61, 0.31)[i]
        box("Code line", (x - 0.41 + length / 2, y + 0.135, 1.78 - i * 0.09),
            (length, 0.008, 0.025), signal if i % 2 == 0 else edge, 0.005)
    box("Keyboard", (x - 0.06, y - 0.27, 1.035), (0.75, 0.28, 0.049), ink)
    for row in range(3):
        for col in range(8):
            box("Key", (x - 0.362 + col * 0.085, y - 0.35 + row * 0.08, 1.064),
                (0.056, 0.055, 0.013), rim, 0.008)
    cylinder("Mug", (x - 0.97, y - 0.16, 1.14), 0.123, 0.24, signal)
    cylinder("Coffee", (x - 0.97, y - 0.16, 1.262), 0.092, 0.008, ink)
    box("Notebook", (x + 0.98, y + 0.03, 1.044), (0.35, 0.44, 0.062), paper)
    cylinder("Robot stool", (x + 0.53, y - 1.13, 0.33), 0.39, 0.37, ink)
    box("Stool pad", (x + 0.53, y - 1.13, 0.56), (0.76, 0.74, 0.16), rim, 0.08)

    robot = bpy.data.objects.new("staff_" + key, None)
    bpy.context.collection.objects.link(robot)
    robot.location = (x + 0.54, y - 1.13, 0.66)
    robot.rotation_euler.z = 0.20
    box("Toy chassis", (0, 0, 0.38), (0.65, 0.5, 0.57), suit, 0.13, robot)
    box("Toy helmet", (0, 0, 0.89), (0.89, 0.65, 0.59), suit, 0.17, robot)
    box("Faceplate", (0, -0.309, 0.90), (0.70, 0.10, 0.40), screen, 0.09, robot)
    for dx in (-0.155, 0.155):
        box("Pixel eye", (dx, -0.365, 0.94), (0.085, 0.022, 0.111), signal, 0.027, robot)
    box("Pixel smile", (0, -0.368, 0.82), (0.12, 0.018, 0.024), signal, 0.01, robot)
    for sign in (-1, 1):
        ellipsoid("Robot arm", (sign * 0.38, -0.055, 0.43), (0.113, 0.15, 0.235), suit, robot)
        box("Robot boot", (sign * 0.17, -0.105, 0.11), (0.24, 0.36, 0.16), ink, 0.065, robot)
    cylinder("Antenna", (0.18, 0.08, 1.24), 0.032, 0.19, ink, robot)
    ellipsoid("Status light", (0.18, 0.08, 1.38), (0.075, 0.075, 0.075), signal, robot)


station("codex", -2.45, -0.92, cyan, cyan)
station("claude", 1.23, -1.28, coral, amber)
station("hermes", -2.35, 1.53, lavender, lavender)
station("antigravity", 1.17, 1.31, paper, cyan)
plant(4.62, 2.9, 0.08, 1.2)
plant(-4.55, -2.8, 0.08, 0.95)
plant(4.92, -3.6, 0.08, 0.64)
box("Coffee cabinet", (4.5, 0.78, 0.52), (0.98, 1.58, 0.88), wood, 0.1)
box("Espresso machine", (4.54, 0.78, 1.22), (0.64, 0.75, 0.53), ink, 0.10)
box("Espresso display", (4.54, 0.389, 1.35), (0.37, 0.025, 0.09), cyan)

box("Meeting room foundation", (7.01, -0.77, -0.45), (3.72, 5.98, 0.7), ink, 0.22)
box("Meeting room stripe", (7.01, -0.77, -0.15), (3.66, 5.82, 0.18), rim, 0.09)
box("Meeting room floor", (7.01, -0.77, -0.015), (3.62, 5.73, 0.17), floor, 0.08)
box("Meeting entrance threshold", (5.43, -1.39, 0.084), (0.56, 4.22, 0.025), rim, 0.02)
box("Meeting deck light", (7.11, -3.77, -0.27), (3.13, 0.03, 0.04), lavender, 0.01)
box("Acoustic wall", (7.16, 1.98, 1.11), (3.38, 0.25, 2.18), wall, 0.08)
box("Acoustic wall trim", (7.16, 1.96, 2.2), (3.47, 0.32, 0.12), edge)
box("Meeting room side partition", (8.68, -0.64, 0.57), (0.23, 5.43, 1.04), wall)
box("Partition rail", (8.68, -0.64, 1.11), (0.30, 5.42, 0.1), rim)
box("Meeting room accent", (8.68, -0.64, 1.17), (0.065, 5.14, 0.025), lavender)
box("Meeting display frame", (7.16, 1.80, 1.46), (2.20, 0.08, 0.88), ink, 0.07)
box("Meeting display", (7.16, 1.745, 1.46), (2.01, 0.036, 0.69), screen)
for i, color in enumerate((cyan, amber, lavender)):
    x = 6.56 + i * 0.6
    box("Meeting agenda column", (x, 1.722, 1.43), (0.45, 0.021, 0.44), edge)
    box("Meeting agenda heading", (x, 1.705, 1.62), (0.31, 0.015, 0.035), color)

meeting_x, meeting_y = 7.17, -1.07
cylinder("Meeting room rug", (meeting_x, meeting_y, 0.085), 1.56, 0.021, rim)
cylinder("Meeting table foot", (meeting_x, meeting_y, 0.16), 0.40, 0.15, ink)
cylinder("Meeting table pedestal", (meeting_x, meeting_y, 0.45), 0.19, 0.54, edge)
cylinder("Meeting table top", (meeting_x, meeting_y, 0.76), 0.74, 0.15, wood)
box("Meeting notepad", (7.16, -1.22, 0.85), (0.32, 0.22, 0.033), paper, 0.02)
box("Meeting tablet", (7.43, -0.84, 0.85), (0.30, 0.22, 0.027), ink, 0.02)
box("Tablet status", (7.43, -0.84, 0.869), (0.25, 0.15, 0.009), cyan, 0.007)
for i, (x, y) in enumerate(((6.05, -1.14), (7.27, -2.24), (7.28, 0.13)), 1):
    cylinder("Meeting stool leg", (x, y, 0.23), 0.24, 0.28, ink)
    cylinder("Meeting stool cushion", (x, y, 0.4), 0.30, 0.13, edge)
    marker = bpy.data.objects.new(f"meeting_seat_{i}", None)
    bpy.context.collection.objects.link(marker)
    marker.location = (x, y, 0.46)
plant(8.33, 1.48, 0.08, 0.73)

bpy.ops.export_scene.gltf(filepath=str(ASSETS / "office.glb"), export_format="GLB")


def point_at(obj, target):
    obj.rotation_euler = (Vector(target) - obj.location).to_track_quat("-Z", "Y").to_euler()


bpy.ops.object.camera_add(location=(12.5, -15, 12))
camera = bpy.context.object
point_at(camera, (1.55, 0, 0.9))
camera.data.type = "ORTHO"
camera.data.ortho_scale = 17.5
scene = bpy.context.scene
scene.camera = camera
world = bpy.data.worlds.new("Midnight studio")
world.use_nodes = True
world.node_tree.nodes.get("Background").inputs[0].default_value = (0.06, 0.12, 0.20, 1)
scene.world = world

for xyz, color, power, size in (
    ((1, -5, 10), (0.73, 0.86, 1), 1600, 8),
    ((-4, 0, 7), (0.36, 0.82, 1), 1180, 7),
    ((5, 4, 7), (1, 0.60, 0.37), 1280, 5),
):
    bpy.ops.object.light_add(type="AREA", location=xyz)
    lamp = bpy.context.object
    lamp.data.color, lamp.data.energy, lamp.data.size = color, power, size
    point_at(lamp, (0, 0, 0))

scene.render.engine = "CYCLES"
scene.cycles.samples = 16
scene.cycles.use_denoising = True
scene.render.resolution_x = 1050
scene.render.resolution_y = 790
scene.render.resolution_percentage = 100
scene.render.film_transparent = True
scene.render.filepath = str(ASSETS / "office.png")
bpy.context.preferences.filepaths.save_version = 0
bpy.ops.wm.save_as_mainfile(filepath=str(ROOT / "art" / "project-office.blend"), compress=True)
bpy.ops.render.render(write_still=True)
