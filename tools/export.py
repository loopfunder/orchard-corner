"""Headless: blender -b assets/starter.blend --python-exit-code 1 -P tools/export.py.

The original editable starter is also supported. Carve out the new desk slots
once, save the editable scene, and derive the public mesh and fit obstacles
from the same objects. Units below are metres in browser world coordinates.
"""
import json
from pathlib import Path

import bmesh
import bpy

ROOT = Path(__file__).resolve().parents[1]
scene = bpy.context.scene
masses = []


def solid(name, lo, hi):
    masses.append(dict(name=name, min=[round(n, 5) for n in lo],
                       max=[round(n, 5) for n in hi]))


def components(mesh):
    """The source is made from disconnected boxes, rods and arch stones."""
    remaining = set(mesh.verts)
    while remaining:
        group = [remaining.pop()]
        for vertex in group:
            for edge in vertex.link_edges:
                other = edge.other_vert(vertex)
                if other in remaining:
                    remaining.remove(other)
                    group.append(other)
        yield group


def world_bounds(group, obj):
    points = [obj.matrix_world @ vertex.co for vertex in group]
    world = [(p.x, p.z, -p.y) for p in points]
    return tuple(min(axis) for axis in zip(*world)), tuple(max(axis) for axis in zip(*world))


def clear_component(name, material, lo, hi):
    x, y, z = [(a+b)/2 for a, b in zip(lo, hi)]
    width, height, depth = [b-a for a, b in zip(lo, hi)]
    if name == 'Site':
        return ((material == 'Granite curb' and 0 < x < 20.34 and z > 3) or
                (material == 'Road marking' and z > 3.7))
    if name.startswith('Orchard | window '):
        return ((name.endswith('-06') and 1.33 < width < 1.38 and .10 < height < .15) or
                (name.endswith('01-02') and material in ('Sunlit buff stone', 'Carved brownstone')
                 and abs(depth-.09) < .001))
    if name == 'Orchard | cornice and bands':
        return material == 'Weathered zinc trim' and abs(width-.16) < .001
    if name.startswith('Museum shop'):
        return z > -.1 and (abs(width-.069) < .001 or abs(height-.053) < .001)
    if name.startswith('Context | schematic'):
        return y < 3.5 and lo[2] > -.5
    return False


def collect_surface(name, material, lo, hi):
    # Masses include the occupied interior. Delancey has no slots mounted
    # on it, so one conservative facade box covers its projecting detail.
    if name.startswith('Orchard |') and name != 'Orchard | masonry':
        solid(name, lo, hi)
    elif name.startswith(('Context | schematic', 'Museum shop')) and hi[2] > .001:
        solid(name, lo, hi)
    elif name == 'Site' and material in ('Granite curb', 'Road marking'):
        solid(material, lo, hi)
    elif name.startswith('Street |'):
        solid(name, lo, hi)


def block(name, centre, size, material):
    x, y, z = centre
    bpy.ops.mesh.primitive_cube_add(size=1, location=(x, -z, y))
    obj = bpy.context.object
    obj.name = name
    obj.dimensions = (size[0], size[2], size[1])
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    obj.data.materials.append(bpy.data.materials[material])


prepared = bool(scene.get('orchard_batch_slots'))
if not prepared:
    for obj in list(scene.objects):
        if obj.type == 'FONT' or obj.name.startswith(('Fire escape ', 'DESK |', 'Street |')):
            bpy.data.objects.remove(obj, do_unlink=True)
    for x, width, height in [(-10.3, 6.8, 13.6), (-17.1, 6.8, 11.82)]:
        block('Context | southern shell', (x, height/2, -5), (width, height, 10), 'Warm recessed mortar')
        block('Context | southern shell coping', (x, height+.055, -5),
              (width+.04, .11, 10.15), 'Cornice graphite')
    for i in range(-13, -9):
        for j in range(2):
            block('South sidewalk', ((i+.5)*1.7, -.035, (j+.5)*1.7),
                  (1.69, .21, 1.69), 'Cut sidewalk')

bpy.context.view_layer.update()
solid('103 Orchard footprint', [0, .07, -14.75], [20.34, 16.78, 0])
solid('South neighbour shell', [-6.775, 0, -10], [-.025, 14.50, 0])
solid('Orchard brick relief', [0, 3.59, 0], [20.34, 16.78, .0225])
solid('Delancey facade and cornice', [20.34, .07, -14.76], [20.84, 16.85, 0])
solid('Cut sidewalk, Orchard', [-22.10, -.14, 0], [23.74, .07, 3.40])
solid('Cut sidewalk, Delancey', [20.34, -.14, -30.60], [23.74, .07, 0])
solid('Road surface', [-79.83, -.50, -85], [100.17, -.08, 75])
for obj in list(scene.objects):
    if obj.type != 'MESH' or obj.name.startswith(('Delancey |', '103 Orchard |', 'South sidewalk')):
        continue
    if obj.name == 'Orchard | masonry':
        # The source stores two full-width stone stringcourses with its brickwork.
        # Individual bricks are already covered by the relief mass.
        for z in (5.12-.99, 5.12+1.04):
            d, h, dep = (.11, .14, .057) if z < 5 else (.12, .13, .052)
            solid('Stone stringcourse', [0, z-h/2, dep-d/2], [20.34, z+h/2, dep+d/2])
        continue
    mesh = bmesh.new()
    mesh.from_mesh(obj.data)
    remove = []
    for group in components(mesh):
        lo, hi = world_bounds(group, obj)
        material = obj.data.materials[group[0].link_faces[0].material_index].name
        if not prepared and clear_component(obj.name, material, lo, hi):
            remove.extend(group)
        elif obj.name.startswith('Context | southern shell'):
            solid(obj.name, lo, hi)
        else:
            collect_surface(obj.name, material, lo, hi)
    if remove:
        bmesh.ops.delete(mesh, geom=remove, context='VERTS')
        mesh.to_mesh(obj.data)
        obj.data.update()
    mesh.free()

# Keep semantic meshes, materials and cameras in the editable download.
if not prepared:
    scene['orchard_batch_slots'] = 1
    bpy.context.preferences.filepaths.save_version = 0
    bpy.ops.wm.save_as_mainfile(filepath=str(ROOT/'assets/starter.blend'), compress=True)

masses.sort(key=lambda m: (m['name'], m['min'], m['max']))
(ROOT/'desk/solids.json').write_text(json.dumps(masses, separators=(',', ':'))+'\n')
bpy.ops.object.select_all(action='DESELECT')
for obj in scene.objects:
    if obj.type == 'MESH':
        obj.select_set(True)
        bpy.context.view_layer.objects.active = obj
bpy.ops.object.join()
bpy.context.object.name = 'Orchard block'
bpy.ops.export_scene.gltf(filepath=str(ROOT/'assets/corner.glb'), export_format='GLB',
                          use_selection=True, export_cameras=False, export_lights=False,
                          export_texcoords=False, export_yup=True)
