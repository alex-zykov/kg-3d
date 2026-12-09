declare module 'd3-force-3d' {
  export interface SimulationNodeDatum {
    x?: number;
    y?: number;
    z?: number;
    vx?: number;
    vy?: number;
    vz?: number;
    fx?: number | null;
    fy?: number | null;
    fz?: number | null;
    index?: number;
  }

  export interface SimulationLinkDatum<NodeDatum extends SimulationNodeDatum = SimulationNodeDatum> {
    source: NodeDatum | string | number;
    target: NodeDatum | string | number;
    index?: number;
  }

  export interface ForceLink<
    NodeDatum extends SimulationNodeDatum,
    LinkDatum extends SimulationLinkDatum<NodeDatum>,
  > {
    links(): LinkDatum[];
    links(links: LinkDatum[]): this;
    id(fn: (d: NodeDatum, i: number, nodesData: NodeDatum[]) => string | number): this;
    distance(d: number | ((d: LinkDatum, i: number, links: LinkDatum[]) => number)): this;
    strength(s: number | ((d: LinkDatum, i: number, links: LinkDatum[]) => number)): this;
  }

  export interface ForceManyBody<NodeDatum extends SimulationNodeDatum> {
    strength(s: number | ((d: NodeDatum, i: number, data: NodeDatum[]) => number)): this;
    distanceMin(d: number): this;
    distanceMax(d: number): this;
  }

  export interface ForceCenter {
    x(v: number): this;
    y(v: number): this;
    z(v: number): this;
    strength(s: number): this;
  }

  export interface Simulation<
    NodeDatum extends SimulationNodeDatum,
    LinkDatum extends SimulationLinkDatum<NodeDatum>,
  > {
    tick(iterations?: number): this;
    stop(): this;
    numDimensions(n: number): this;
    force(name: string, force: unknown): this;
    nodes(): NodeDatum[];
    nodes(nodes: NodeDatum[]): this;
    alpha(a: number): this;
    alphaTarget(a: number): this;
    restart(): this;
  }

  export function forceSimulation<
    NodeDatum extends SimulationNodeDatum,
    LinkDatum extends SimulationLinkDatum<NodeDatum> = SimulationLinkDatum<NodeDatum>,
  >(nodes?: NodeDatum[], numDimensions?: number): Simulation<NodeDatum, LinkDatum>;

  export function forceLink<
    NodeDatum extends SimulationNodeDatum,
    LinkDatum extends SimulationLinkDatum<NodeDatum>,
  >(links?: LinkDatum[]): ForceLink<NodeDatum, LinkDatum>;

  export function forceManyBody<
    NodeDatum extends SimulationNodeDatum,
  >(): ForceManyBody<NodeDatum>;

  export function forceCenter(x?: number, y?: number, z?: number): ForceCenter;

  export function forceRadial(
    radius: number | ((d: SimulationNodeDatum) => number),
    x?: number,
    y?: number,
    z?: number,
  ): {
    radius(r: number | ((d: SimulationNodeDatum) => number)): unknown;
    strength(s: number | ((d: SimulationNodeDatum) => number)): unknown;
  };

  export function forceCollide(radius?: number): {
    radius(r: number | ((d: SimulationNodeDatum) => number)): unknown;
    strength(s: number): unknown;
  };
}
