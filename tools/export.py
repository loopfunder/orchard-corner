"""Run in Blender with the starter file open. Batch by material for the browser."""
import bpy
from pathlib import Path
root=Path(__file__).resolve().parents[1]
bpy.ops.object.select_all(action='DESELECT')
for obj in list(bpy.context.scene.objects):
    if obj.type in ('FONT','MESH'):
        obj.select_set(True)
        bpy.context.view_layer.objects.active=obj
bpy.ops.object.convert(target='MESH')
bpy.ops.object.join()
bpy.context.object.name='103 Orchard Street'
bpy.ops.export_scene.gltf(filepath=str(root/'assets/corner.glb'),export_format='GLB',use_selection=True,export_cameras=False,export_lights=False,export_texcoords=False,export_yup=True)
