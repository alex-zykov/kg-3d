declare module 'troika-three-text' {
  import type { Color, Object3D } from 'three';

  export class Text extends Object3D {
    text: string;
    fontSize: number;
    color: number | string | Color;
    anchorX: string | number;
    anchorY: string | number;
    fillOpacity: number;
    sync(callback?: () => void): void;
    dispose(): void;
  }
}
