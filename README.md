# 3D STL Preview (Svelte + gcode-preview)

This Svelte single-page app lets you inspect `.stl` models directly in the browser while reusing the camera controls, renderer, and scene management that ship with the [`gcode-preview`](https://www.npmjs.com/package/gcode-preview) package.

## Getting started

```bash
npm install
npm run dev
```

Open the printed URL in your browser. Use the sidebar button or drag a `.stl` file onto the viewer to display it. The sidebar shows basic geometry stats (vertex/face counts and bounding-box dimensions).

### Production build

```bash
npm run build
npm run preview
```

## Implementation notes

- The viewer boots `gcode-preview` with extrusion rendering disabled and adds STL meshes to its Three.js scene graph.
- STL files are parsed with `three/examples/jsm/loaders/STLLoader`, centered, and framed automatically by updating the shared camera/controls from `gcode-preview`.
- Additional ambient and directional lights are injected to keep STL meshes visible even without G-code extrusion geometry.
