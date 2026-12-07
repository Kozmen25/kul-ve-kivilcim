# Renders three diorama backdrops for "Kül ve Kıvılcım" with Blender (bpy, Cycles CPU).
# Usage: python3 -I render_scenes.py <outdir>
import bpy, math, random, sys, os

OUT = sys.argv[sys.argv.index("--") + 1] if "--" in sys.argv else (sys.argv[-1] if len(sys.argv) > 1 else "/tmp")
os.makedirs(OUT, exist_ok=True)
random.seed(7)

def clear():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = bpy.context.scene
    sc.render.engine = 'CYCLES'
    sc.cycles.device = 'CPU'
    sc.cycles.samples = 48
    sc.cycles.use_denoising = True
    sc.render.resolution_x = 1920
    sc.render.resolution_y = 640
    sc.render.resolution_percentage = 100
    sc.render.image_settings.file_format = 'PNG'
    return sc

def mat(name, color, rough=0.9, emit=None, strength=0.0):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    bsdf = m.node_tree.nodes["Principled BSDF"]
    bsdf.inputs["Base Color"].default_value = (*color, 1)
    bsdf.inputs["Roughness"].default_value = rough
    if emit:
        bsdf.inputs["Emission Color"].default_value = (*emit, 1)
        bsdf.inputs["Emission Strength"].default_value = strength
    return m

def add(obj_type, loc, scale=(1,1,1), rot=(0,0,0), material=None, **kw):
    if obj_type == 'cube': bpy.ops.mesh.primitive_cube_add(location=loc, rotation=rot, **kw)
    elif obj_type == 'plane': bpy.ops.mesh.primitive_plane_add(location=loc, rotation=rot, **kw)
    elif obj_type == 'cone': bpy.ops.mesh.primitive_cone_add(location=loc, rotation=rot, **kw)
    elif obj_type == 'sphere': bpy.ops.mesh.primitive_uv_sphere_add(location=loc, rotation=rot, **kw)
    elif obj_type == 'cylinder': bpy.ops.mesh.primitive_cylinder_add(location=loc, rotation=rot, **kw)
    o = bpy.context.active_object
    o.scale = scale
    if material: o.data.materials.append(material)
    return o

def camera(sc, loc, target, lens=35):
    cam_data = bpy.data.cameras.new("Cam")
    cam_data.lens = lens
    cam = bpy.data.objects.new("Cam", cam_data)
    sc.collection.objects.link(cam)
    cam.location = loc
    d = (target[0]-loc[0], target[1]-loc[1], target[2]-loc[2])
    # point camera at target
    import mathutils
    rot_quat = mathutils.Vector(d).to_track_quat('-Z', 'Y')
    cam.rotation_euler = rot_quat.to_euler()
    sc.camera = cam

def light_point(loc, energy, color):
    ld = bpy.data.lights.new("P", type='POINT')
    ld.energy = energy
    ld.color = color
    lo = bpy.data.objects.new("P", ld)
    bpy.context.scene.collection.objects.link(lo)
    lo.location = loc
    return lo

def sun(energy, color, rot):
    ld = bpy.data.lights.new("Sun", type='SUN')
    ld.energy = energy
    ld.color = color
    lo = bpy.data.objects.new("Sun", ld)
    bpy.context.scene.collection.objects.link(lo)
    lo.rotation_euler = rot

def world(color, strength):
    w = bpy.data.worlds.new("W")
    bpy.context.scene.world = w
    w.use_nodes = True
    bg = w.node_tree.nodes["Background"]
    bg.inputs["Color"].default_value = (*color, 1)
    bg.inputs["Strength"].default_value = strength

def render(name):
    p = os.path.join(OUT, name)
    bpy.context.scene.render.filepath = p
    bpy.ops.render.render(write_still=True)
    print("rendered", p)

# ---------- 1. Karanlık Oda: stone hearth with fire ----------
sc = clear()
world((0.01, 0.012, 0.02), 0.2)
floor = add('plane', (0,0,0), scale=(8,4,1), material=mat("stone", (0.12,0.11,0.1), 0.95))
wall = add('plane', (0,3,2), rot=(math.radians(90),0,0), scale=(8,4,1), material=mat("wall", (0.08,0.07,0.07), 1.0))
for i in range(9):
    x = -3.6 + i*0.9
    add('cube', (x, 2.99, 0.5 + (i%2)*0.12), scale=(0.45,0.08,0.5), material=mat(f"brick{i}", (0.16,0.14,0.13), 0.9))
logs = []
for i,(x,rot) in enumerate([(-0.25, 0.5),(0.25,-0.5),(0,0)]):
    logs.append(add('cylinder', (x, 0.3, 0.1), rot=(0, math.radians(90), rot), scale=(0.07,0.07,0.55), material=mat(f"log{i}", (0.25,0.13,0.05), 0.8)))
fire_mat = mat("fire", (1.0,0.45,0.1), 0.3, emit=(1.0,0.5,0.1), strength=6)
add('sphere', (0,0.35,0.55), scale=(0.12,0.08,0.22), material=fire_mat)
light_point((0,0.6,0.9), 900, (1.0,0.55,0.25))
light_point((-3,1.5,1.5), 60, (0.3,0.35,0.6))
camera(sc, (0, -7.0, 2.2), (0, 0.4, 0.4), lens=35)
render("scene_room.png")

# ---------- 2. Sessiz Orman: pine forest village at dusk ----------
sc = clear()
world((0.03,0.05,0.09), 0.35)
add('plane', (0,0,0), scale=(20,20,1), material=mat("ground", (0.06,0.11,0.07), 1.0))
random.seed(3)
for i in range(26):
    x = random.uniform(-9,9); y = random.uniform(2,12)
    h = random.uniform(2.2,4.2)
    add('cone', (x, y, h/2), scale=(0.7,0.7,h/2), material=mat(f"pine{i}", (0.03,0.12,0.06), 0.95))
# village huts with warm windows
for i,(x,y) in enumerate([(-1.6,4.2),(0.2,3.6),(1.9,4.4)]):
    add('cube', (x,y,0.6), scale=(0.7,0.6,0.6), material=mat(f"hut{i}", (0.22,0.15,0.1), 0.9))
    add('cone', (x,y,1.5), scale=(0.9,0.9,0.5), material=mat(f"roof{i}", (0.15,0.07,0.04), 0.9))
    light_point((x,y-0.7,0.7), 25, (1.0,0.65,0.3))
sun(0.6, (0.6,0.7,1.0), (math.radians(60), 0, math.radians(30)))
light_point((0,1,6), 200, (0.5,0.6,0.9))
camera(sc, (0,-4.5,1.8), (0,4,1.2), lens=35)
render("scene_outside.png")

# ---------- 3. Yıldız Gemisi: crashed ship under a planet ----------
sc = clear()
world((0.005,0.006,0.015), 0.2)
random.seed(11)
for i in range(160):
    x = random.uniform(-12,12); z = random.uniform(-2,9); y = random.uniform(10,16)
    add('sphere', (x,y,z), scale=(0.03,0.03,0.03), material=mat(f"star{i}", (1,1,1), 0.5, emit=(1,1,1), strength=12))
planet = add('sphere', (5.0, 9, 4.5), scale=(2.4,2.4,2.4), material=mat("planet", (0.35,0.22,0.16), 0.8))
add('sphere', (5.0, 9, 4.5), scale=(2.6,2.6,2.6), material=mat("atmo", (0.6,0.35,0.2), 0.2, emit=(0.8,0.4,0.2), strength=0.6))
hull = add('cube', (-1.2,0,0.6), rot=(math.radians(8),math.radians(-14),math.radians(-18)), scale=(0.9,0.28,0.14), material=mat("hull", (0.42,0.44,0.48), 0.45))
add('cylinder', (0.1,0.1,0.3), rot=(0,math.radians(90),0.3), scale=(0.1,0.1,0.36), material=mat("engine", (0.25,0.27,0.3), 0.4))
add('cube', (-2.4,-0.4,0.2), rot=(0,0,0.5), scale=(0.35,0.04,0.35), material=mat("panel", (0.2,0.22,0.25), 0.5))
for i in range(4):
    add('sphere', (random.uniform(-3,2), random.uniform(-1,1), random.uniform(0,0.3)), scale=(0.12,0.12,0.12), material=mat(f"rock{i}", (0.2,0.18,0.16), 0.9))
light_point((5.0, 4, 8), 2200, (1.0,0.7,0.5))
light_point((-2,-3,2), 90, (0.4,0.6,1.0))
camera(sc, (0,-9,2.6), (0,0,1.0), lens=35)
render("scene_space.png")
print("ALL DONE")
