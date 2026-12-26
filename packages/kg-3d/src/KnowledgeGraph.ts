import {
  Color,
  Fog,
  Group,
  Material,
  Mesh,
  MeshBasicMaterial,
  Quaternion,
  Vector3,
  Line,
  LineBasicMaterial,
  Scene,
  Sprite,
  SpriteMaterial,
  WebGLRenderer,
  type Object3D,
} from 'three';
import { CameraController } from './camera';
import { EventBus } from './events';
import { readLevel, runLayout } from './layout/force';
import { GraphStore } from './store';
import {
  clearTextureCache,
  createDefaultEdgeObject,
  createDefaultNodeObject,
  createDefaultShell,
  findEdgeMarker,
  updateEdgeEndpoints,
} from './render/defaults';
import { disposeObject3D } from './render/dispose';
import { pick } from './render/picking';
import type {
  CameraState,
  Edge,
  GraphData,
  GraphEventHandler,
  GraphEventName,
  KnowledgeGraphOptions,
  LevelBand,
  Node,
  Vec3,
} from './types';

const DEFAULT_NODE_TYPE = { label: 'Node', color: '#aaaaaa', size: 1.2 };
const DEFAULT_EDGE_TYPE = { label: 'Edge', color: '#666666', width: 1 };

interface NodeEntry<NodeMeta = Record<string, unknown>> {
  node: Node<NodeMeta>;
  object: Object3D;
  position: Vec3;
  visible: boolean;
  highlighted: boolean;
  dimmed: boolean;
  custom: boolean;
}

interface EdgeEntry<EdgeMeta = Record<string, unknown>> {
  edge: Edge<EdgeMeta>;
  object: Object3D;
  visible: boolean;
  highlighted: boolean;
  dimmed: boolean;
  custom: boolean;
}

export class KnowledgeGraph<
  NodeMeta = Record<string, unknown>,
  EdgeMeta = Record<string, unknown>,
> {
  readonly renderer: WebGLRenderer;
  readonly scene: Scene;
  readonly camera;

  private container: HTMLElement;
  private options: KnowledgeGraphOptions<NodeMeta, EdgeMeta>;
  private store = new GraphStore<NodeMeta, EdgeMeta>();
  private events = new EventBus<NodeMeta, EdgeMeta>();
  private cameraCtrl: CameraController;
  private root = new Group();
  private nodesGroup = new Group();
  private edgesGroup = new Group();
  private shellsGroup = new Group();

  private nodeEntries = new Map<string, NodeEntry<NodeMeta>>();
  private edgeEntries = new Map<string, EdgeEntry<EdgeMeta>>();
  private bands: LevelBand[] = [];
  private shellObjects = new Map<number, Object3D>();
  private shellBaseOpacity = 0.06;
  private shellOpacity = 0.06;
  private shellFade = 1; // 1 = fully visible, 0 = hidden
  private shellFadeTarget = 1;
  private visibilityPredicate: ((node: Node<NodeMeta>) => boolean) | null = null;

  private raf = 0;
  private needsRender = false;
  private animating = false;
  private lastTime = 0;
  private destroyed = false;
  private resizeObserver: ResizeObserver;
  private hoverNodeId: string | null = null;

  private pointerDown: { x: number; y: number; id: number } | null = null;
  private readonly dragThreshold = 6;

  private boundPointerDown: (e: PointerEvent) => void;
  private boundPointerMove: (e: PointerEvent) => void;
  private boundPointerUp: (e: PointerEvent) => void;
  private boundPointerLeave: (e: PointerEvent) => void;

  constructor(container: HTMLElement, options: KnowledgeGraphOptions<NodeMeta, EdgeMeta> = {}) {
    this.container = container;
    this.options = options;
    this.shellBaseOpacity = options.levels?.shellOpacity ?? 0.06;
    this.shellOpacity = this.shellBaseOpacity;

    this.scene = new Scene();
    if (options.background !== null && options.background !== undefined) {
      this.scene.background = new Color(options.background);
    } else if (options.background === null) {
      this.scene.background = null;
    } else {
      this.scene.background = new Color(0x0a0a0a);
    }
    if (options.fog) {
      this.scene.fog = new Fog(options.fog.color, options.fog.near, options.fog.far);
    }

    this.renderer = new WebGLRenderer({
      antialias: options.antialias ?? true,
      alpha: true,
      powerPreference: 'high-performance',
    });
    const pr = Math.min(options.pixelRatio ?? window.devicePixelRatio, 2);
    this.renderer.setPixelRatio(pr);
    this.renderer.setSize(container.clientWidth || 1, container.clientHeight || 1);
    container.appendChild(this.renderer.domElement);
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    this.renderer.domElement.style.touchAction = 'none';

    this.cameraCtrl = new CameraController(
      this.renderer.domElement,
      () => {
        this.events.emit('cameraChange', { state: this.cameraCtrl.getState() });
        this.requestRender();
      },
      (moving) => this.onCameraMotion(moving),
    );
    this.camera = this.cameraCtrl.camera;

    this.root.add(this.edgesGroup);
    this.root.add(this.nodesGroup);
    this.root.add(this.shellsGroup);
    this.scene.add(this.root);

    this.boundPointerDown = (e) => this.onPointerDown(e);
    this.boundPointerMove = (e) => this.onPointerMove(e);
    this.boundPointerUp = (e) => this.onPointerUp(e);
    this.boundPointerLeave = (e) => this.onPointerLeave(e);

    const el = this.renderer.domElement;
    el.addEventListener('pointerdown', this.boundPointerDown);
    el.addEventListener('pointermove', this.boundPointerMove);
    el.addEventListener('pointerup', this.boundPointerUp);
    el.addEventListener('pointerleave', this.boundPointerLeave);
    el.addEventListener('pointercancel', this.boundPointerLeave);

    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    this.resizeObserver.observe(container);
    this.handleResize();
    this.requestRender();
  }

  // ── Data API ──────────────────────────────────────────────

  setData(data: GraphData<NodeMeta, EdgeMeta>): void {
    this.clearVisuals();
    this.store.setData(data);
    this.layoutAll();
    this.rebuildVisuals();
    this.requestRender();
  }

  addNodes(nodes: Node<NodeMeta>[]): void {
    const added = this.store.addNodes(nodes);
    if (added.length === 0) return;
    this.layoutIncremental(added.map((n) => n.id));
    for (const node of added) {
      this.createNodeVisual(node);
    }
    this.syncEdgeEndpoints();
    this.applyVisibility();
    this.requestRender();
  }

  removeNodes(ids: string[]): void {
    const removed = this.store.removeNodes(ids);
    for (const id of removed) {
      this.disposeNodeEntry(id);
    }
    // edges already removed from store; clean visuals
    for (const [edgeId, entry] of [...this.edgeEntries]) {
      if (!this.store.hasEdge(edgeId)) this.disposeEdgeEntry(edgeId);
      void entry;
    }
    this.requestRender();
  }

  addEdges(edges: Edge<EdgeMeta>[]): void {
    const added = this.store.addEdges(edges);
    for (const edge of added) {
      this.createEdgeVisual(edge);
    }
    this.syncEdgeEndpoints();
    this.applyVisibility();
    this.requestRender();
  }

  removeEdges(ids: string[]): void {
    this.store.removeEdges(ids);
    for (const id of ids) this.disposeEdgeEntry(id);
    this.requestRender();
  }

  updateNode(id: string, patch: Partial<Omit<Node<NodeMeta>, 'id'>>): void {
    const node = this.store.updateNode(id, patch);
    if (!node) return;
    const entry = this.nodeEntries.get(id);
    if (!entry) return;
    const prev = {
      position: { ...entry.position },
      highlighted: entry.highlighted,
      dimmed: entry.dimmed,
      visible: entry.visible,
      custom: entry.custom,
    };
    if (!prev.custom) {
      this.disposeNodeEntry(id);
      this.createNodeVisual(node, prev.position);
      const fresh = this.nodeEntries.get(id);
      if (fresh) {
        fresh.highlighted = prev.highlighted;
        fresh.dimmed = prev.dimmed;
        fresh.visible = prev.visible;
      }
    } else {
      entry.node = node;
    }
    this.applyNodeStyle(id);
    this.applyVisibility();
    this.requestRender();
  }

  // ── View API ──────────────────────────────────────────────

  focus(id: string): void {
    const entry = this.nodeEntries.get(id);
    if (!entry) return;
    this.cameraCtrl.focus(entry.position);
    this.startAnimationLoop();
    this.requestRender();
  }

  highlight(ids: string[]): void {
    const set = new Set(ids);
    for (const [id, entry] of this.nodeEntries) {
      entry.highlighted = set.has(id);
      this.applyNodeStyle(id);
    }
    for (const [id, entry] of this.edgeEntries) {
      const { source, target } = entry.edge;
      entry.highlighted = set.has(source) && set.has(target);
      this.applyEdgeStyle(id);
    }
    this.requestRender();
  }

  dim(ids: string[]): void {
    const set = new Set(ids);
    for (const [id, entry] of this.nodeEntries) {
      entry.dimmed = set.has(id);
      this.applyNodeStyle(id);
    }
    for (const [id, entry] of this.edgeEntries) {
      const { source, target } = entry.edge;
      entry.dimmed = set.has(source) || set.has(target);
      this.applyEdgeStyle(id);
    }
    this.requestRender();
  }

  clearHighlight(): void {
    for (const [id, entry] of this.nodeEntries) {
      entry.highlighted = false;
      entry.dimmed = false;
      this.applyNodeStyle(id);
    }
    for (const [id, entry] of this.edgeEntries) {
      entry.highlighted = false;
      entry.dimmed = false;
      this.applyEdgeStyle(id);
    }
    this.requestRender();
  }

  setVisible(predicate: ((node: Node<NodeMeta>) => boolean) | null): void {
    this.visibilityPredicate = predicate;
    this.applyVisibility();
    this.requestRender();
  }

  getCameraState(): CameraState {
    return this.cameraCtrl.getState();
  }

  setCameraState(state: CameraState): void {
    this.cameraCtrl.setState(state);
    this.requestRender();
  }

  getNode(id: string): Node<NodeMeta> | undefined {
    return this.store.getNode(id);
  }

  getNeighbours(id: string): string[] {
    return this.store.getNeighbours(id);
  }

  getEdgesForNode(id: string): Edge<EdgeMeta>[] {
    return this.store
      .getNodeEdgeIds(id)
      .map((eid) => this.store.getEdge(eid))
      .filter((e): e is Edge<EdgeMeta> => e !== undefined);
  }

  // ── Events ────────────────────────────────────────────────

  on<E extends GraphEventName>(
    event: E,
    handler: GraphEventHandler<E, NodeMeta, EdgeMeta>,
  ): void {
    this.events.on(event, handler);
  }

  off<E extends GraphEventName>(
    event: E,
    handler: GraphEventHandler<E, NodeMeta, EdgeMeta>,
  ): void {
    this.events.off(event, handler);
  }

  // ── Lifecycle ─────────────────────────────────────────────

  destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    cancelAnimationFrame(this.raf);
    this.resizeObserver.disconnect();

    const el = this.renderer.domElement;
    el.removeEventListener('pointerdown', this.boundPointerDown);
    el.removeEventListener('pointermove', this.boundPointerMove);
    el.removeEventListener('pointerup', this.boundPointerUp);
    el.removeEventListener('pointerleave', this.boundPointerLeave);
    el.removeEventListener('pointercancel', this.boundPointerLeave);

    this.clearVisuals();
    clearTextureCache();
    this.events.clear();
    this.cameraCtrl.destroy();
    this.renderer.dispose();
    if (el.parentElement === this.container) {
      this.container.removeChild(el);
    }
  }

  /** Expose for acceptance / debugging. */
  getRendererInfo(): { geometries: number; textures: number } {
    return {
      geometries: this.renderer.info.memory.geometries,
      textures: this.renderer.info.memory.textures,
    };
  }

  // ── Layout ────────────────────────────────────────────────

  private layoutAll(): void {
    const nodes = this.store.getNodes();
    const edges = this.store.getEdges();
    const result = runLayout({
      nodes: nodes.map((n) => this.toLayoutNode(n)),
      links: edges.map((e) => ({ source: e.source, target: e.target })),
      ticks: this.options.ticks,
      seed: this.options.seed,
      levels: this.options.levels,
    });
    this.bands = result.bands;
    this._pendingPositions = result.positions;
  }

  private _pendingPositions = new Map<string, Vec3>();

  private layoutIncremental(newIds: string[]): void {
    const nodes = this.store.getNodes();
    const edges = this.store.getEdges();
    const positions = new Map<string, Vec3>();
    for (const [id, entry] of this.nodeEntries) {
      positions.set(id, { ...entry.position });
    }
    const pinned = new Set(
      [...positions.keys()].filter((id) => !newIds.includes(id)),
    );
    // Keep existing shell radii fixed — no growth / re-estimate on addNodes
    const result = runLayout({
      nodes: nodes.map((n) => this.toLayoutNode(n)),
      links: edges.map((e) => ({ source: e.source, target: e.target })),
      positions,
      pinnedIds: pinned,
      ticks: this.options.ticks,
      seed: this.options.seed,
      levels: this.options.levels,
      fixedBands: this.bands,
    });
    // Bands intentionally unchanged
    for (const [id, pos] of result.positions) {
      const entry = this.nodeEntries.get(id);
      if (entry) {
        if (!pinned.has(id)) {
          entry.position = pos;
          entry.object.position.set(pos.x, pos.y, pos.z);
        }
      } else {
        this._pendingPositions.set(id, pos);
      }
    }
    this.rebuildShells();
    this.applyVisibility();
  }

  private toLayoutNode(node: Node<NodeMeta>): {
    id: string;
    level?: number;
    size: number;
  } {
    const typeDef = this.options.nodeTypes?.[node.type] ?? DEFAULT_NODE_TYPE;
    return {
      id: node.id,
      level: this.readNodeLevel(node),
      size: typeDef.size,
    };
  }

  private readNodeLevel(node: Node<NodeMeta>): number | undefined {
    if (!this.options.levels?.enabled) return undefined;
    const meta = node.meta as Record<string, unknown>;
    const level = meta.level;
    return typeof level === 'number' ? readLevel(level) : 0;
  }

  /** Level colour overrides type colour when levels are enabled. */
  private resolveNodeColor(node: Node<NodeMeta>): string {
    const typeDef = this.options.nodeTypes?.[node.type] ?? DEFAULT_NODE_TYPE;
    const colors = this.options.levels?.colors;
    if (this.options.levels?.enabled && colors && colors.length > 0) {
      const level = this.readNodeLevel(node) ?? 0;
      const c = colors[level];
      if (c) return c;
    }
    return typeDef.color;
  }

  // ── Visuals ───────────────────────────────────────────────

  private rebuildVisuals(): void {
    for (const node of this.store.getNodes()) {
      const pos = this._pendingPositions.get(node.id) ?? { x: 0, y: 0, z: 0 };
      this.createNodeVisual(node, pos);
    }
    for (const edge of this.store.getEdges()) {
      this.createEdgeVisual(edge);
    }
    this.syncEdgeEndpoints();
    this.rebuildShells();
    this.applyVisibility();
    this.frameCamera();
  }

  /** Place the camera so the whole graph fits comfortably. */
  private frameCamera(): void {
    let maxR = 20;
    for (const [, entry] of this.nodeEntries) {
      const r = Math.hypot(entry.position.x, entry.position.y, entry.position.z);
      if (r > maxR) maxR = r;
    }
    for (const band of this.bands) {
      if (band.rOut > maxR) maxR = band.rOut;
    }
    const dist = maxR * 2.6 + 20;
    this.camera.position.set(dist * 0.35, dist * 0.45, dist);
    this.cameraCtrl.controls.target.set(0, 0, 0);
    this.cameraCtrl.controls.update();
  }

  private createNodeVisual(node: Node<NodeMeta>, pos?: Vec3): void {
    const position =
      pos ??
      this._pendingPositions.get(node.id) ??
      this.nodeEntries.get(node.id)?.position ??
      { x: 0, y: 0, z: 0 };

    let object: Object3D;
    let custom = false;
    if (this.options.nodeObject) {
      object = this.options.nodeObject(node);
      custom = true;
    } else {
      const typeDef =
        this.options.nodeTypes?.[node.type] ?? DEFAULT_NODE_TYPE;
      object = createDefaultNodeObject(node, {
        typeDef,
        color: this.resolveNodeColor(node),
        sphereSegments: this.options.sphereSegments ?? 16,
        labelColor: this.options.labelColor ?? 0xcccccc,
        labelSize: this.options.labelSize ?? 0.9,
        showLabel: this.options.showLabels !== false,
      });
    }
    object.position.set(position.x, position.y, position.z);
    this.nodesGroup.add(object);
    this.nodeEntries.set(node.id, {
      node,
      object,
      position: { ...position },
      visible: true,
      highlighted: false,
      dimmed: false,
      custom,
    });
  }

  private createEdgeVisual(edge: Edge<EdgeMeta>): void {
    let object: Object3D;
    let custom = false;
    if (this.options.edgeObject) {
      object = this.options.edgeObject(edge);
      custom = true;
    } else {
      const typeDef =
        this.options.edgeTypes?.[edge.type] ?? DEFAULT_EDGE_TYPE;
      object = createDefaultEdgeObject(edge, {
        typeDef,
        marker: this.options.getEdgeMarker?.(edge) ?? null,
      });
    }
    this.edgesGroup.add(object);
    this.edgeEntries.set(edge.id, {
      edge,
      object,
      visible: true,
      highlighted: false,
      dimmed: false,
      custom,
    });
  }

  private syncEdgeEndpoints(): void {
    for (const [, entry] of this.edgeEntries) {
      if (entry.custom) continue;
      const a = this.nodeEntries.get(entry.edge.source);
      const b = this.nodeEntries.get(entry.edge.target);
      if (!a || !b) continue;
      updateEdgeEndpoints(
        entry.object,
        a.position.x,
        a.position.y,
        a.position.z,
        b.position.x,
        b.position.y,
        b.position.z,
      );
    }
  }

  private rebuildShells(): void {
    for (const [, obj] of this.shellObjects) {
      this.shellsGroup.remove(obj);
      disposeObject3D(obj);
    }
    this.shellObjects.clear();

    const levels = this.options.levels;
    if (!levels?.enabled || levels.showShells === false) return;

    for (const band of this.bands) {
      let obj: Object3D;
      if (this.options.levelObject) {
        obj = this.options.levelObject(band.level);
      } else {
        obj = createDefaultShell(
          band,
          this.shellOpacity * this.shellFade,
          48,
          levels.labels?.[band.level],
          this.options.labelColor ?? 0xb0b0b0,
          Math.max((this.options.labelSize ?? 0.9) * 1.25, 1.05),
        );
      }
      this.shellsGroup.add(obj);
      this.shellObjects.set(band.level, obj);
    }
  }

  private applyVisibility(): void {
    const pred = this.visibilityPredicate;
    const visibleLevels = new Set<number>();
    for (const [id, entry] of this.nodeEntries) {
      const visible = pred ? pred(entry.node as Node<NodeMeta>) : true;
      entry.visible = visible;
      entry.object.visible = visible;
      if (visible) {
        const level = this.readNodeLevel(entry.node as Node<NodeMeta>);
        if (level !== undefined) visibleLevels.add(level);
      }
      void id;
    }
    for (const [, entry] of this.edgeEntries) {
      const a = this.nodeEntries.get(entry.edge.source);
      const b = this.nodeEntries.get(entry.edge.target);
      const visible = !!(a?.visible && b?.visible);
      entry.visible = visible;
      entry.object.visible = visible;
    }
    // Hide shells for levels with no visible nodes (e.g. sample level filter)
    for (const [level, obj] of this.shellObjects) {
      obj.visible = visibleLevels.has(level);
    }
  }

  private applyNodeStyle(id: string): void {
    const entry = this.nodeEntries.get(id);
    if (!entry || entry.custom) return;
    const highlightColor = new Color(this.options.highlightColor ?? 0xffffff);
    const dimOpacity = this.options.dimOpacity ?? 0.15;
    entry.object.traverse((child) => {
      if (child.userData.isLabel) {
        const label = child as Object3D & { fillOpacity?: number; color?: number; sync?: () => void };
        if (entry.dimmed) {
          label.fillOpacity = dimOpacity;
        } else {
          label.fillOpacity = 1;
        }
        if (entry.highlighted) {
          label.color = highlightColor.getHex();
        } else {
          label.color = new Color(this.options.labelColor ?? 0xcccccc).getHex();
        }
        label.sync?.();
        return;
      }
      const baseColor = this.resolveNodeColor(entry.node as Node<NodeMeta>);
      if (child instanceof Mesh && child.material instanceof MeshBasicMaterial) {
        if (entry.highlighted) {
          child.material.color.copy(highlightColor);
          child.material.opacity = 1;
          child.material.transparent = false;
        } else if (entry.dimmed) {
          child.material.color.set(baseColor);
          child.material.opacity = dimOpacity;
          child.material.transparent = true;
        } else {
          child.material.color.set(baseColor);
          child.material.opacity = 1;
          child.material.transparent = false;
        }
      }
      if (child instanceof Sprite && child.material instanceof SpriteMaterial) {
        if (entry.highlighted) {
          child.material.color.copy(highlightColor);
          child.material.opacity = 1;
        } else if (entry.dimmed) {
          child.material.color.set(baseColor);
          child.material.opacity = dimOpacity;
        } else {
          child.material.color.set(baseColor);
          child.material.opacity = 1;
        }
      }
    });
  }

  private applyEdgeStyle(id: string): void {
    const entry = this.edgeEntries.get(id);
    if (!entry || entry.custom) return;
    const highlightColor = new Color(this.options.highlightColor ?? 0xffffff);
    const dimOpacity = this.options.dimOpacity ?? 0.1;
    const typeDef =
      this.options.edgeTypes?.[entry.edge.type] ?? DEFAULT_EDGE_TYPE;
    const line =
      entry.object instanceof Line
        ? entry.object
        : (entry.object.children.find((child) => child instanceof Line) as
            | Line
            | undefined);
    if (line) {
      const mat = line.material as LineBasicMaterial;
      if (entry.highlighted) {
        mat.color.copy(highlightColor);
        mat.opacity = 1;
        mat.transparent = true;
      } else if (entry.dimmed) {
        mat.color.set(typeDef.color);
        mat.opacity = dimOpacity;
        mat.transparent = true;
      } else {
        mat.color.set(typeDef.color);
        mat.opacity = 0.85;
        mat.transparent = true;
      }
    }
    const marker = findEdgeMarker(entry.object);
    if (marker && marker.material instanceof MeshBasicMaterial) {
      if (entry.highlighted) {
        marker.material.color.copy(highlightColor);
        marker.material.opacity = 1;
      } else if (entry.dimmed) {
        marker.material.color.set(typeDef.color);
        marker.material.opacity = dimOpacity;
      } else {
        marker.material.color.set(typeDef.color);
        marker.material.opacity = 0.95;
      }
    }
  }

  private disposeNodeEntry(id: string): void {
    const entry = this.nodeEntries.get(id);
    if (!entry) return;
    this.nodesGroup.remove(entry.object);
    disposeObject3D(entry.object);
    this.nodeEntries.delete(id);
  }

  private disposeEdgeEntry(id: string): void {
    const entry = this.edgeEntries.get(id);
    if (!entry) return;
    this.edgesGroup.remove(entry.object);
    disposeObject3D(entry.object);
    this.edgeEntries.delete(id);
  }

  private clearVisuals(): void {
    for (const id of [...this.nodeEntries.keys()]) this.disposeNodeEntry(id);
    for (const id of [...this.edgeEntries.keys()]) this.disposeEdgeEntry(id);
    for (const [, obj] of this.shellObjects) {
      this.shellsGroup.remove(obj);
      disposeObject3D(obj);
    }
    this.shellObjects.clear();
    this._pendingPositions.clear();
  }

  // ── Shell fade ────────────────────────────────────────────

  private onCameraMotion(moving: boolean): void {
    if (this.options.levels?.fadeShellsOnMove === false) {
      this.shellFade = 1;
      this.shellFadeTarget = 1;
      return;
    }
    this.shellFadeTarget = moving ? 0 : 1;
    this.startAnimationLoop();
  }

  private updateShellFade(dtMs: number): boolean {
    const speed = 0.006; // per ms
    const diff = this.shellFadeTarget - this.shellFade;
    if (Math.abs(diff) < 0.001) {
      if (this.shellFade !== this.shellFadeTarget) {
        this.shellFade = this.shellFadeTarget;
        this.applyShellOpacity();
      }
      return false;
    }
    this.shellFade += Math.sign(diff) * Math.min(Math.abs(diff), speed * dtMs);
    this.applyShellOpacity();
    return true;
  }

  private applyShellOpacity(): void {
    const opacity = this.shellOpacity * this.shellFade;
    for (const [, obj] of this.shellObjects) {
      obj.traverse((child) => {
        if (child instanceof Mesh) {
          const mat = child.material as Material & { opacity?: number; transparent?: boolean };
          if ('opacity' in mat) {
            mat.transparent = true;
            mat.opacity = opacity;
          }
        }
        if (child.userData.isShellLabel) {
          const label = child as Object3D & { fillOpacity?: number; sync?: () => void };
          label.fillOpacity = this.shellFade;
          label.sync?.();
        }
      });
    }
  }

  // ── Input ─────────────────────────────────────────────────

  private onPointerDown(e: PointerEvent): void {
    this.pointerDown = { x: e.clientX, y: e.clientY, id: e.pointerId };
  }

  private onPointerMove(e: PointerEvent): void {
    if (this.destroyed) return;
    const rect = this.renderer.domElement.getBoundingClientRect();
    const targets = [...this.nodesGroup.children, ...this.edgesGroup.children];
    const result = pick(e.clientX, e.clientY, rect, this.camera, targets);
    const nodeId = result?.nodeId ?? null;
    const markerHit = !!result?.object.userData.isEdgeMarker;
    if (nodeId !== this.hoverNodeId) {
      this.hoverNodeId = nodeId;
      const node = nodeId ? this.store.getNode(nodeId) ?? null : null;
      this.events.emit('nodeHover', { node, event: e });
    }
    this.renderer.domElement.style.cursor =
      nodeId || markerHit ? 'pointer' : 'default';
  }

  private onPointerUp(e: PointerEvent): void {
    if (!this.pointerDown || this.pointerDown.id !== e.pointerId) return;
    const dx = e.clientX - this.pointerDown.x;
    const dy = e.clientY - this.pointerDown.y;
    this.pointerDown = null;
    if (Math.hypot(dx, dy) > this.dragThreshold) return;

    const rect = this.renderer.domElement.getBoundingClientRect();
    const targets = [...this.nodesGroup.children, ...this.edgesGroup.children];
    const result = pick(e.clientX, e.clientY, rect, this.camera, targets);
    if (result?.nodeId) {
      const node = this.store.getNode(result.nodeId);
      if (node) this.events.emit('nodeClick', { node, event: e });
      return;
    }
    if (result?.edgeId) {
      const edge = this.store.getEdge(result.edgeId);
      if (edge) this.events.emit('edgeClick', { edge, event: e });
      return;
    }
    this.events.emit('backgroundClick', { event: e });
  }

  private onPointerLeave(e: PointerEvent): void {
    this.pointerDown = null;
    if (this.hoverNodeId) {
      this.hoverNodeId = null;
      this.events.emit('nodeHover', { node: null, event: e });
      this.renderer.domElement.style.cursor = 'default';
    }
  }

  // ── Labels ────────────────────────────────────────────────

  private readonly tmpQuat = new Quaternion();
  private readonly tmpUp = new Vector3();

  /** Turn every label to face the camera and keep it under its node in screen space. */
  private billboardLabels(): void {
    const camQuat = this.camera.quaternion;
    this.nodesGroup.traverse((child) => {
      if (!child.userData.isLabel || !child.parent) return;
      // Label rotation in parent space = inverse(parent world rotation) * camera rotation.
      child.parent.getWorldQuaternion(this.tmpQuat).invert().multiply(camQuat);
      child.quaternion.copy(this.tmpQuat);
      const offset = child.userData.labelOffset;
      if (typeof offset === 'number') {
        this.tmpUp.set(0, -offset, 0).applyQuaternion(this.tmpQuat);
        child.position.copy(this.tmpUp);
      }
    });

    const camPos = this.camera.position;
    this.shellsGroup.traverse((child) => {
      if (!child.userData.isShellLabel || !child.parent) return;
      child.parent.getWorldQuaternion(this.tmpQuat).invert().multiply(camQuat);
      child.quaternion.copy(this.tmpQuat);
      const radius = child.parent.userData.shellRadius;
      if (typeof radius === 'number') {
        this.tmpUp.copy(camPos).normalize().multiplyScalar(radius * 1.02);
        child.position.copy(this.tmpUp);
      }
    });

    this.edgesGroup.traverse((child) => {
      if (!child.userData.isEdgeMarker || !child.parent) return;
      child.parent.getWorldQuaternion(this.tmpQuat).invert().multiply(camQuat);
      child.quaternion.copy(this.tmpQuat);
    });
  }

  // ── Render loop (on demand) ───────────────────────────────

  private requestRender(): void {
    this.needsRender = true;
    this.startAnimationLoop();
  }

  private startAnimationLoop(): void {
    if (this.animating || this.destroyed) return;
    this.animating = true;
    this.lastTime = performance.now();
    const loop = (now: number) => {
      if (this.destroyed) {
        this.animating = false;
        return;
      }
      const dt = now - this.lastTime;
      this.lastTime = now;

      const camNeeds = this.cameraCtrl.update(dt);
      const shellNeeds = this.updateShellFade(dt);
      const shouldDraw = this.needsRender || camNeeds || shellNeeds;

      if (shouldDraw) {
        this.needsRender = false;
        this.billboardLabels();
        this.options.onBeforeRender?.(this.renderer, this.scene, this.camera);
        this.renderer.render(this.scene, this.camera);
      }

      if (camNeeds || shellNeeds || this.needsRender || this.cameraCtrl.isAnimating()) {
        this.raf = requestAnimationFrame(loop);
      } else {
        this.animating = false;
        this.raf = 0;
      }
    };
    this.raf = requestAnimationFrame(loop);
  }

  private handleResize(): void {
    const w = this.container.clientWidth || 1;
    const h = this.container.clientHeight || 1;
    this.renderer.setSize(w, h, false);
    this.cameraCtrl.resize(w, h);
    this.requestRender();
  }
}
