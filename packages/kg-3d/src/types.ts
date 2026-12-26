import type { Camera, Object3D, Scene, WebGLRenderer } from 'three';

export interface Node<M = Record<string, unknown>> {
  id: string;
  type: string;
  label: string;
  meta: M;
}

export interface Edge<M = Record<string, unknown>> {
  id: string;
  source: string;
  target: string;
  type: string;
  meta: M;
}

export interface GraphData<NodeMeta = Record<string, unknown>, EdgeMeta = Record<string, unknown>> {
  nodes: Node<NodeMeta>[];
  edges: Edge<EdgeMeta>[];
}

export interface NodeTypeDef {
  label: string;
  color: string;
  size: number;
  shape?: 'sphere' | 'sprite';
  sprite?: string;
  [key: string]: unknown;
}

export interface EdgeTypeDef {
  label: string;
  color: string;
  width?: number;
  [key: string]: unknown;
}

export interface LevelsAutoOptions {
  /** Extra clearance around each node disc. Default 1.5. */
  padding?: number;
  /** Sphere surface fill ratio η. Default 0.5. */
  fill?: number;
  /** Multiplier on the analytic radius. Default 1.2. */
  headroom?: number;
  /** Per-iteration radius growth when nodes overlap. Default 1.15. */
  growFactor?: number;
  /** Max layout+grow passes. Default 5. */
  maxIterations?: number;
  /** Floor for estimated rCenter (except single centre node). Default 4. */
  minRadius?: number;
}

export interface LevelsOptions {
  enabled: boolean;
  /** Centre radius of each level band (index = level). Manual override skips auto sizing. */
  radii?: number[];
  /** Band thickness. 0 pins nodes to the sphere surface. */
  thickness?: number;
  /** Gap between adjacent bands. */
  gap?: number;
  showShells?: boolean;
  shellOpacity?: number;
  /**
   * Fade shells out while the camera moves. Default true.
   * Set false to keep shells visible during orbit / pan / zoom.
   */
  fadeShellsOnMove?: boolean;
  /** Per-level colour (index = level). Overrides node type colour for default visuals. */
  colors?: string[];
  /** Per-level shell labels (index = level). Empty / omitted entries are skipped. */
  labels?: string[];
  /** Analytic + grow loop settings when `radii` is omitted. */
  auto?: LevelsAutoOptions;
}

export type EdgeMarkerShape = 'circle' | 'square' | 'triangle' | 'diamond';

export interface LevelStat {
  level: number;
  count: number;
  maxSize: number;
}

export interface CameraState {
  position: { x: number; y: number; z: number };
  target: { x: number; y: number; z: number };
}

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export type NodeObjectFn<NodeMeta = Record<string, unknown>> = (
  node: Node<NodeMeta>,
) => Object3D;

export type EdgeObjectFn<EdgeMeta = Record<string, unknown>> = (
  edge: Edge<EdgeMeta>,
) => Object3D;

export type LevelObjectFn = (level: number) => Object3D;

export interface KnowledgeGraphOptions<
  NodeMeta = Record<string, unknown>,
  EdgeMeta = Record<string, unknown>,
> {
  nodeTypes?: Record<string, NodeTypeDef>;
  edgeTypes?: Record<string, EdgeTypeDef>;
  levels?: LevelsOptions;
  /** Force-simulation tick count. Default 300. */
  ticks?: number;
  /** Seeded PRNG seed. Same data + seed ⇒ same layout. */
  seed?: number;
  pixelRatio?: number;
  antialias?: boolean;
  sphereSegments?: number;
  background?: string | number | null;
  fog?: { color: string | number; near: number; far: number } | null;
  highlightColor?: string | number;
  dimOpacity?: number;
  labelColor?: string | number;
  labelSize?: number;
  showLabels?: boolean;
  nodeObject?: NodeObjectFn<NodeMeta>;
  edgeObject?: EdgeObjectFn<EdgeMeta>;
  /**
   * Optional clickable shape at the edge midpoint.
   * Return null / undefined to leave the edge as a plain line.
   */
  getEdgeMarker?: (edge: Edge<EdgeMeta>) => EdgeMarkerShape | null | undefined;
  levelObject?: LevelObjectFn;
  onBeforeRender?: (renderer: WebGLRenderer, scene: Scene, camera: Camera) => void;
}

export type GraphEventMap<
  NodeMeta = Record<string, unknown>,
  EdgeMeta = Record<string, unknown>,
> = {
  nodeClick: { node: Node<NodeMeta>; event: PointerEvent };
  nodeHover: { node: Node<NodeMeta> | null; event: PointerEvent };
  edgeClick: { edge: Edge<EdgeMeta>; event: PointerEvent };
  backgroundClick: { event: PointerEvent };
  cameraChange: { state: CameraState };
};

export type GraphEventName = keyof GraphEventMap;

export type GraphEventHandler<
  E extends GraphEventName,
  NodeMeta = Record<string, unknown>,
  EdgeMeta = Record<string, unknown>,
> = (payload: GraphEventMap<NodeMeta, EdgeMeta>[E]) => void;

export interface LayoutNode {
  id: string;
  x: number;
  y: number;
  z: number;
  vx?: number;
  vy?: number;
  vz?: number;
  fx?: number | null;
  fy?: number | null;
  fz?: number | null;
  level?: number;
}

export interface LayoutLink {
  source: string | LayoutNode;
  target: string | LayoutNode;
}

export interface LevelBand {
  level: number;
  rIn: number;
  rOut: number;
  rCenter: number;
}
