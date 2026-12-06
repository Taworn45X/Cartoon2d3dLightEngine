# Optional GLB Prop Assets (`assets/glb/props/`)

Drop low-poly `.glb` models here to automatically upgrade `2din3dland` props, vehicles, trees, and buildings from procedural meshes while preserving auto-scale height normalization, shadows, wheel spin, and toon ink outlines.

## Auto-Mapped Filenames
- Vehicles: `civic_car.glb`, `dek_waen_moto.glb`, `racing_pickup.glb`, `car.glb`
- Foliage: `tree.glb`
- Architecture: `house.glb`, `shopfront.glb`, `building.glb`, `apartment.glb`

## Per-Prop Override in Storyboard
You can also specify a custom path/URL on any prop in `storyboard.json`:
```json
{ "id": "car1", "type": "civic_car", "glb": "assets/glb/props/civic_car.glb" }
```
If a `.glb` file is missing or fails to load, `2din3dland` automatically falls back to `buildPresetProp`.
