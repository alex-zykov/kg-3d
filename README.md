# kg-3d

Framework-free 3D knowledge graph on [Three.js](https://threejs.org). Renders a **frozen** force layout, with an optional **levels** mode that nests nodes on spherical shells. The library has no theme and no UI: it emits raw events and exposes view methods, and the app decides what to dim, highlight or show.

- `packages/kg-3d`: the library (plain Three.js + TypeScript, `three` is a peer dependency)
- `apps/sample`: Vite + React demo (level filter, search, focus and highlight, sidebar, orientation gizmo)

## Quick start

```sh
pnpm install
pnpm test     # Vitest: store, layout, levels, determinism, pinning
pnpm build    # library (ESM + CJS + .d.ts) and sample app
pnpm dev      # sample app on http://localhost:5173
```

Build output lands in `packages/kg-3d/dist`: `index.js` (ESM), `index.cjs` (CJS), `index.d.ts`.

## Usage

```ts
import { KnowledgeGraph } from 'kg-3d';

type NodeMeta = { level: number };
type EdgeMeta = { weight?: number };

const graph = new KnowledgeGraph<NodeMeta, EdgeMeta>(container, {
  seed: 1,
  ticks: 300,
  nodeTypes: {
    person: { label: 'Person', color: '#cccccc', size: 1.2 },
  },
  edgeTypes: {
    knows: { label: 'Knows', color: '#666666' },
  },
  levels: {
    enabled: true,
    thickness: 2,
    gap: 4,
    showShells: true,
    auto: { padding: 1.5, fill: 0.5, headroom: 1.2, growFactor: 1.15, maxIterations: 5, minRadius: 4 },
  },
  highlightColor: 0xffffff,
});

graph.setData({
  nodes: [
    { id: 'a', type: 'person', label: 'Ada', meta: { level: 1 } },
    { id: 'b', type: 'person', label: 'Alan', meta: { level: 1 } },
  ],
  edges: [{ id: 'e1', source: 'a', target: 'b', type: 'knows', meta: {} }],
});

graph.on('nodeClick', ({ node }) => {
  graph.highlight([node.id, ...graph.getNeighbours(node.id)]);
  graph.focus(node.id);
});

graph.on('backgroundClick', () => graph.clearHighlight());

// Hide nodes (and their edges) in place, without re-layout.
// Shells of levels with no visible node are hidden too.
graph.setVisible((n) => n.meta.level !== 3);

// Clean up geometries, materials, textures, labels and listeners.
graph.destroy();
```

## Data model

```ts
interface Node<M> { id: string; type: string; label: string; meta: M }
interface Edge<M> { id: string; source: string; target: string; type: string; meta: M }
```

- `type` is a key of `nodeTypes` / `edgeTypes`. Node types define `size` and `color`, and can carry any extra fields.
- `meta` is free-form, typed through the generics `KnowledgeGraph<NodeMeta, EdgeMeta>`.
- Data is plain objects; there are no adapters.

## Options

| Option | Default | Meaning |
|--------|---------|---------|
| `nodeTypes` | none | `{ [type]: { label, color, size, shape?, sprite? } }` |
| `edgeTypes` | none | `{ [type]: { label, color, width? } }` |
| `levels` | disabled | Shell layout, see below |
| `ticks` | `300` | Fixed number of force-simulation ticks, then the layout freezes |
| `seed` | `1` | PRNG seed. Same data and seed give identical positions and bands |
| `pixelRatio` | `devicePixelRatio`, capped at 2 | Render resolution |
| `antialias` | `true` | WebGL antialiasing |
| `sphereSegments` | `16` | Default node sphere segments |
| `background` | `#0a0a0a` | Scene background, or `null` for transparent |
| `fog` | `null` | `{ color, near, far }` |
| `highlightColor` | `#ffffff` | Colour of highlighted nodes and edges |
| `dimOpacity` | `0.15` | Opacity of dimmed nodes and edges |
| `labelColor`, `labelSize`, `showLabels` | grey, `0.9`, `true` | Default troika labels |
| `nodeObject(node)` | none | Replace the default node object |
| `edgeObject(edge)` | none | Replace the default edge line |
| `getEdgeMarker(edge)` | none | Clickable shape at the edge midpoint: `circle`, `square`, `triangle` or `diamond` |
| `levelObject(level)` | none | Replace the default shell mesh |
| `onBeforeRender(renderer, scene, camera)` | none | Hook before each frame (e.g. post-processing from the app) |

### `levels`

| Option | Meaning |
|--------|---------|
| `enabled` | Nest nodes by `meta.level` (integer 0..3) on spherical shells. When off, a plain force layout is used and `meta.level` is ignored |
| `radii` | Manual centre radius per level. Skips auto sizing |
| `thickness` | Band thickness. `0` puts nodes on the sphere surface |
| `gap` | Minimum gap between adjacent bands |
| `colors` | Optional per-level tint for default node objects. Overrides the `nodeTypes` colour. The library ships no palette |
| `showShells` / `shellOpacity` | Translucent shell spheres. By default they fade out while the camera moves and fade back in at rest |
| `fadeShellsOnMove` | Set `false` to keep shells visible while the camera moves. Default `true` |
| `labels` | Optional per-level shell captions (index = level) |
| `auto` | Sizing of shells when `radii` is omitted (see below) |

#### Automatic shell radii

Shell radii are computed from the data:

1. **Analytic estimate.** Each node needs a disc of radius `s = maxNodeSize(level) + padding` on its shell. With `n` nodes and sphere fill ratio `η`, the radius is `r = s · √(n / (4η)) · headroom`, floored at `minRadius`. Level 0 with a single node sits at the origin.
2. **Nesting.** Each band starts at least `gap` beyond the previous one. The estimate is a minimum; nesting can only push a level outward.
3. **Overlap check.** After layout, for each level the minimum pairwise distance is compared with `2 · s`. Crowded levels grow by `growFactor` and the layout runs again, at most `maxIterations` times. If a level is still crowded, the last result is kept and a `console.warn` is emitted once.

`auto` options:

| Option | Default | Meaning |
|--------|---------|---------|
| `padding` | `1.5` | Clearance added to each node disc |
| `fill` (η) | `0.5` | Sphere surface fill ratio |
| `headroom` | `1.2` | Multiplier on the analytic radius |
| `growFactor` | `1.15` | Per-iteration growth of a crowded level |
| `maxIterations` | `5` | Maximum layout passes |
| `minRadius` | `4` | Floor for the estimated radius |

`addNodes` keeps the existing shell radii. The graph does not grow or re-layout; existing nodes do not move.

## API

| Area | Methods |
|------|---------|
| Data | `setData(data)`, `addNodes(nodes)`, `removeNodes(ids)`, `addEdges(edges)`, `removeEdges(ids)`, `updateNode(id, patch)` |
| Query | `getNode(id)`, `getNeighbours(id)`, `getEdgesForNode(id)` |
| View | `focus(id)` (animated camera fly), `highlight(ids)`, `dim(ids)`, `clearHighlight()`, `setVisible(predicate \| null)` |
| Camera | `getCameraState()`, `setCameraState(state)`. The library does not persist state |
| Events | `on` / `off` for `nodeClick`, `nodeHover`, `edgeClick`, `backgroundClick`, `cameraChange` |
| Access | `renderer`, `scene`, `camera` (for app-level extensions) |
| Lifecycle | `destroy()`: disposes all geometries, materials, textures, troika texts, controls and listeners |

Events are raw: `nodeClick` gives `{ node, event }`, `backgroundClick` gives `{ event }`, and `cameraChange` gives `{ state }`.

### Input

- Desktop: left-drag orbits, wheel zooms, right-drag pans.
- Touch: one finger rotates, pinch zooms, two fingers pan. A tap counts as a click; movement beyond a small threshold does not.

### Rendering

Rendering is on demand. A frame is drawn only when the camera, data or highlight state changes, or during a focus fly or a shell fade. With the camera idle the render loop stops.

## Sample app (`apps/sample`)

The sample is a React app. It is the only place with React, colours for a palette, and copy. It imports the library from source via a Vite alias, so `pnpm dev` picks up library changes without a build.

- **Dataset:** about 100 nodes in 4 levels: `0` Core / org, `1` People, `2` Projects, `3` Skills, with cross-level edges.
- **Top bar:** a level segmented control (multi-select, the last active level cannot be turned off). A search icon expands into a search field: case-insensitive match on label and type, up to 8 results, arrow keys, Enter, Escape. Selecting a result works like clicking the node and enables its level if it is hidden.
- **Node click:** flies the camera to the node, highlights it and its neighbours and the edges between them in the accent colour, dims the rest, and opens the sidebar with label, type, meta and a clickable list of linked nodes. Background click resets it.
- **Colours:** each level has its own colour (`LEVEL_COLORS`). Node colours follow the level via `nodeTypes`. Shells are neutral white.
- **Gizmo (bottom left):** an XYZ orientation indicator that follows the camera. Clicking an axis (or its negative end) flies the camera along it.
- **Camera:** saved to `localStorage` under `kg-3d-sample-camera` (debounced on `cameraChange`) and restored on load.
- **Theme:** dark, near-black and white grayscale, with a single crimson accent `#C8102E` reserved for selection.
- **Layout:** responsive. On narrow screens the sidebar becomes a bottom sheet and the top bar shrinks to a search button and a full-width segmented control.

## Known limitations (v1)

Out of scope for v1, and tracked for later:

- Node dragging and a live simulation (layout is frozen after `ticks`)
- Relayout on `addNodes`, or a public `relayout()` method
- InstancedMesh, Web Worker layout, label level-of-detail, 10k+ nodes
- Label-aware spacing (labels are billboarded and may overlap a little)
- Neighbour-to-neighbour edge highlight, shell fade on start, shared texture cache
- WebGPU, SSR, postprocessing inside the library
- React wrapper package (the React code stays in the sample)

The package is not published (`private: true`).

## License

MIT
