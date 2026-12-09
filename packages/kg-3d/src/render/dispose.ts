import type { Material, Object3D, Texture } from 'three';
import { Mesh, Line, LineSegments, Points, Sprite } from 'three';

type DisposableText = Object3D & { dispose?: () => void };

function disposeMaterial(material: Material | Material[]): void {
  const mats = Array.isArray(material) ? material : [material];
  for (const mat of mats) {
    const record = mat as Material & Record<string, unknown>;
    for (const key of Object.keys(record)) {
      const value = record[key];
      if (value && typeof value === 'object' && 'dispose' in (value as object)) {
        const tex = value as Texture;
        if (typeof tex.dispose === 'function' && 'isTexture' in tex) {
          tex.dispose();
        }
      }
    }
    mat.dispose();
  }
}

/** Recursively dispose geometries, materials, textures and troika texts. */
export function disposeObject3D(object: Object3D): void {
  object.traverse((child) => {
    const text = child as DisposableText;
    if (typeof text.dispose === 'function' && !(child instanceof Mesh) && !(child instanceof Line)) {
      // troika Text has its own dispose
      try {
        text.dispose();
      } catch {
        // ignore
      }
    }

    if (child instanceof Mesh || child instanceof Line || child instanceof LineSegments || child instanceof Points) {
      child.geometry?.dispose();
      if (child.material) disposeMaterial(child.material);
    }
    if (child instanceof Sprite) {
      if (child.material) disposeMaterial(child.material);
    }
  });

  if (object.parent) {
    object.parent.remove(object);
  }
}
