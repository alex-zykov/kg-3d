import type { Edge, GraphData, Node } from './types';

export class GraphStore<NodeMeta = Record<string, unknown>, EdgeMeta = Record<string, unknown>> {
  private nodes = new Map<string, Node<NodeMeta>>();
  private edges = new Map<string, Edge<EdgeMeta>>();
  /** nodeId → set of neighbour node ids */
  private adjacency = new Map<string, Set<string>>();
  /** nodeId → set of edge ids */
  private nodeEdges = new Map<string, Set<string>>();

  setData(data: GraphData<NodeMeta, EdgeMeta>): void {
    this.nodes.clear();
    this.edges.clear();
    this.adjacency.clear();
    this.nodeEdges.clear();
    for (const node of data.nodes) {
      this.nodes.set(node.id, { ...node, meta: { ...node.meta } });
      this.adjacency.set(node.id, new Set());
      this.nodeEdges.set(node.id, new Set());
    }
    for (const edge of data.edges) {
      this.addEdgeInternal(edge);
    }
  }

  addNodes(nodes: Node<NodeMeta>[]): Node<NodeMeta>[] {
    const added: Node<NodeMeta>[] = [];
    for (const node of nodes) {
      if (this.nodes.has(node.id)) continue;
      const copy = { ...node, meta: { ...node.meta } };
      this.nodes.set(copy.id, copy);
      this.adjacency.set(copy.id, new Set());
      this.nodeEdges.set(copy.id, new Set());
      added.push(copy);
    }
    return added;
  }

  removeNodes(ids: string[]): string[] {
    const removed: string[] = [];
    for (const id of ids) {
      if (!this.nodes.has(id)) continue;
      const edgeIds = [...(this.nodeEdges.get(id) ?? [])];
      this.removeEdges(edgeIds);
      this.nodes.delete(id);
      this.adjacency.delete(id);
      this.nodeEdges.delete(id);
      for (const neighbours of this.adjacency.values()) {
        neighbours.delete(id);
      }
      removed.push(id);
    }
    return removed;
  }

  addEdges(edges: Edge<EdgeMeta>[]): Edge<EdgeMeta>[] {
    const added: Edge<EdgeMeta>[] = [];
    for (const edge of edges) {
      if (this.edges.has(edge.id)) continue;
      if (!this.nodes.has(edge.source) || !this.nodes.has(edge.target)) continue;
      const copy = this.addEdgeInternal(edge);
      added.push(copy);
    }
    return added;
  }

  removeEdges(ids: string[]): string[] {
    const removed: string[] = [];
    for (const id of ids) {
      const edge = this.edges.get(id);
      if (!edge) continue;
      this.edges.delete(id);
      this.nodeEdges.get(edge.source)?.delete(id);
      this.nodeEdges.get(edge.target)?.delete(id);
      this.adjacency.get(edge.source)?.delete(edge.target);
      this.adjacency.get(edge.target)?.delete(edge.source);
      removed.push(id);
    }
    return removed;
  }

  updateNode(id: string, patch: Partial<Omit<Node<NodeMeta>, 'id'>>): Node<NodeMeta> | null {
    const node = this.nodes.get(id);
    if (!node) return null;
    if (patch.type !== undefined) node.type = patch.type;
    if (patch.label !== undefined) node.label = patch.label;
    if (patch.meta !== undefined) node.meta = { ...node.meta, ...patch.meta };
    return node;
  }

  getNode(id: string): Node<NodeMeta> | undefined {
    return this.nodes.get(id);
  }

  getEdge(id: string): Edge<EdgeMeta> | undefined {
    return this.edges.get(id);
  }

  getNodes(): Node<NodeMeta>[] {
    return [...this.nodes.values()];
  }

  getEdges(): Edge<EdgeMeta>[] {
    return [...this.edges.values()];
  }

  getNeighbours(id: string): string[] {
    return [...(this.adjacency.get(id) ?? [])];
  }

  getNodeEdgeIds(id: string): string[] {
    return [...(this.nodeEdges.get(id) ?? [])];
  }

  hasNode(id: string): boolean {
    return this.nodes.has(id);
  }

  hasEdge(id: string): boolean {
    return this.edges.has(id);
  }

  private addEdgeInternal(edge: Edge<EdgeMeta>): Edge<EdgeMeta> {
    const copy = { ...edge, meta: { ...edge.meta } };
    this.edges.set(copy.id, copy);
    if (!this.nodeEdges.has(copy.source)) this.nodeEdges.set(copy.source, new Set());
    if (!this.nodeEdges.has(copy.target)) this.nodeEdges.set(copy.target, new Set());
    this.nodeEdges.get(copy.source)!.add(copy.id);
    this.nodeEdges.get(copy.target)!.add(copy.id);
    if (!this.adjacency.has(copy.source)) this.adjacency.set(copy.source, new Set());
    if (!this.adjacency.has(copy.target)) this.adjacency.set(copy.target, new Set());
    this.adjacency.get(copy.source)!.add(copy.target);
    this.adjacency.get(copy.target)!.add(copy.source);
    return copy;
  }
}
