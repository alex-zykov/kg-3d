import {
  Color,
  CircleGeometry,
  DoubleSide,
  Group,
  Mesh,
  MeshBasicMaterial,
  PlaneGeometry,
  Shape,
  ShapeGeometry,
  SphereGeometry,
  Sprite,
  SpriteMaterial,
  TextureLoader,
  BufferGeometry,
  Float32BufferAttribute,
  LineBasicMaterial,
  Line,
  type Object3D,
} from 'three';
import { Text } from 'troika-three-text';
import type {
  Edge,
  EdgeMarkerShape,
  EdgeTypeDef,
  LevelBand,
  Node,
  NodeTypeDef,
} from '../types';

const textureLoader = new TextureLoader();
const textureCache = new Map<string, ReturnType<TextureLoader['load']>>();

function getTexture(url: string) {
  let tex = textureCache.get(url);
  if (!tex) {
    tex = textureLoader.load(url);
    textureCache.set(url, tex);
  }
  return tex;
}

export function clearTextureCache(): void {
  for (const tex of textureCache.values()) {
    tex.dispose();
  }
  textureCache.clear();
}

export interface DefaultNodeOptions {
  typeDef: NodeTypeDef;
  /** Resolved base colour (level colour or type colour). */
  color: string;
  sphereSegments: number;
  labelColor: string | number;
  labelSize: number;
  showLabel: boolean;
}

export function createDefaultNodeObject<M>(
  node: Node<M>,
  options: DefaultNodeOptions,
): Object3D {
  const group = new Group();
  group.name = `node:${node.id}`;
  (group.userData as { nodeId: string }).nodeId = node.id;

  const size = options.typeDef.size;
  const color = new Color(options.color);
  const shape = options.typeDef.shape ?? 'sphere';

  if (shape === 'sprite' && options.typeDef.sprite) {
    const mat = new SpriteMaterial({
      map: getTexture(options.typeDef.sprite),
      color,
      transparent: true,
      depthWrite: false,
    });
    const sprite = new Sprite(mat);
    sprite.scale.set(size * 2, size * 2, 1);
    sprite.userData.nodeId = node.id;
    group.add(sprite);
  } else {
    const geo = new SphereGeometry(size, options.sphereSegments, options.sphereSegments);
    const mat = new MeshBasicMaterial({ color });
    const mesh = new Mesh(geo, mat);
    mesh.userData.nodeId = node.id;
    group.add(mesh);
  }

  if (options.showLabel && node.label) {
    const label = new Text();
    label.text = node.label;
    label.fontSize = options.labelSize;
    label.color = new Color(options.labelColor).getHex();
    label.anchorX = 'center';
    label.anchorY = 'top';
    label.position.set(0, -size - options.labelSize * 0.4, 0);
    label.sync();
    label.userData.isLabel = true;
    // Distance below the node along camera-up; KnowledgeGraph billboards the label each frame.
    label.userData.labelOffset = size + options.labelSize * 0.4;
    group.add(label as unknown as Object3D);
  }

  return group;
}

export interface DefaultEdgeOptions {
  typeDef: EdgeTypeDef;
  marker?: EdgeMarkerShape | null;
  markerSize?: number;
}

const MARKER_SIZE = 1.35;

function createMarkerGeometry(shape: EdgeMarkerShape, size: number) {
  if (shape === 'circle') {
    return new CircleGeometry(size * 0.55, 24);
  }
  if (shape === 'square') {
    return new PlaneGeometry(size, size);
  }
  if (shape === 'diamond') {
    const geo = new PlaneGeometry(size, size);
    geo.rotateZ(Math.PI / 4);
    return geo;
  }
  const triangle = new Shape();
  const h = size * 0.62;
  triangle.moveTo(0, h);
  triangle.lineTo(-size * 0.58, -h * 0.7);
  triangle.lineTo(size * 0.58, -h * 0.7);
  triangle.closePath();
  return new ShapeGeometry(triangle);
}

export function createDefaultEdgeObject<M>(
  edge: Edge<M>,
  options: DefaultEdgeOptions,
): Object3D {
  const group = new Group();
  group.name = `edge:${edge.id}`;
  group.userData.edgeId = edge.id;

  const positions = new Float32Array(6);
  const geo = new BufferGeometry();
  geo.setAttribute('position', new Float32BufferAttribute(positions, 3));
  const mat = new LineBasicMaterial({
    color: new Color(options.typeDef.color),
    transparent: true,
    opacity: 0.85,
  });
  const line = new Line(geo, mat);
  line.name = `edge-line:${edge.id}`;
  line.userData.edgeId = edge.id;
  line.frustumCulled = false;
  group.add(line);

  if (options.marker) {
    const size = options.markerSize ?? MARKER_SIZE;
    const markerMat = new MeshBasicMaterial({
      color: new Color(options.typeDef.color),
      side: DoubleSide,
      transparent: true,
      opacity: 0.95,
      depthWrite: false,
    });
    const marker = new Mesh(createMarkerGeometry(options.marker, size), markerMat);
    marker.name = `edge-marker:${edge.id}`;
    marker.userData.edgeId = edge.id;
    marker.userData.isEdgeMarker = true;
    marker.renderOrder = 1;
    group.add(marker);
  }

  return group;
}

function findEdgeLine(object: Object3D): Line | null {
  if (object instanceof Line) return object;
  let found: Line | null = null;
  object.traverse((child) => {
    if (!found && child instanceof Line) found = child;
  });
  return found;
}

export function findEdgeMarker(object: Object3D): Mesh | null {
  let found: Mesh | null = null;
  object.traverse((child) => {
    if (!found && child.userData.isEdgeMarker && child instanceof Mesh) {
      found = child;
    }
  });
  return found;
}

export function updateEdgeEndpoints(
  object: Object3D,
  ax: number,
  ay: number,
  az: number,
  bx: number,
  by: number,
  bz: number,
): void {
  const line = findEdgeLine(object);
  if (!line) return;
  const attr = line.geometry.getAttribute('position');
  attr.setXYZ(0, ax, ay, az);
  attr.setXYZ(1, bx, by, bz);
  attr.needsUpdate = true;
  line.geometry.computeBoundingSphere();

  const marker = findEdgeMarker(object);
  if (marker) {
    marker.position.set((ax + bx) / 2, (ay + by) / 2, (az + bz) / 2);
  }
}

export function createDefaultShell(
  band: LevelBand,
  opacity: number,
  segments = 48,
  labelText?: string,
  labelColor: string | number = 0xb0b0b0,
  labelSize = 1.15,
): Object3D {
  const radius = Math.max(band.rCenter, band.rOut, 0.01);
  const group = new Group();
  group.name = `shell:${band.level}`;
  group.userData.level = band.level;
  group.userData.shellRadius = radius;

  const geo = new SphereGeometry(radius, segments, segments);
  const mat = new MeshBasicMaterial({
    color: 0xffffff,
    transparent: true,
    opacity,
    side: DoubleSide,
    depthWrite: false,
    wireframe: false,
  });
  // Subtle wireframe-ish look via low opacity sphere
  const mesh = new Mesh(geo, mat);
  mesh.name = `shell-mesh:${band.level}`;
  mesh.userData.level = band.level;
  mesh.userData.isShell = true;
  mesh.renderOrder = -1;
  group.add(mesh);

  const text = labelText?.trim();
  if (text) {
    const label = new Text();
    label.text = text;
    label.fontSize = labelSize;
    label.color = new Color(labelColor).getHex();
    label.anchorX = 'center';
    label.anchorY = 'middle';
    label.sync();
    label.userData.isLabel = true;
    label.userData.isShellLabel = true;
    group.add(label as unknown as Object3D);
  }

  return group;
}
