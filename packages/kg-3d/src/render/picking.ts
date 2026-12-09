import {
  Raycaster,
  Vector2,
  type Camera,
  type Object3D,
} from 'three';

const raycaster = new Raycaster();
const pointer = new Vector2();

export interface PickResult {
  nodeId?: string;
  edgeId?: string;
  object: Object3D;
}

function findNodeId(obj: Object3D): string | undefined {
  let current: Object3D | null = obj;
  while (current) {
    const id = current.userData.nodeId as string | undefined;
    if (id) return id;
    current = current.parent;
  }
  return undefined;
}

function findEdgeId(obj: Object3D): string | undefined {
  let current: Object3D | null = obj;
  while (current) {
    const id = current.userData.edgeId as string | undefined;
    if (id) return id;
    current = current.parent;
  }
  return undefined;
}

export function pick(
  clientX: number,
  clientY: number,
  rect: DOMRect,
  camera: Camera,
  targets: Object3D[],
): PickResult | null {
  pointer.x = ((clientX - rect.left) / rect.width) * 2 - 1;
  pointer.y = -((clientY - rect.top) / rect.height) * 2 + 1;
  raycaster.setFromCamera(pointer, camera);
  // Lines need a threshold for easier picking
  raycaster.params.Line = { threshold: 0.5 };
  const hits = raycaster.intersectObjects(targets, true);
  for (const hit of hits) {
    if (hit.object.userData.isShell || hit.object.userData.isLabel) continue;
    const nodeId = findNodeId(hit.object);
    if (nodeId) return { nodeId, object: hit.object };
    const edgeId = findEdgeId(hit.object);
    if (edgeId) return { edgeId, object: hit.object };
  }
  return null;
}
