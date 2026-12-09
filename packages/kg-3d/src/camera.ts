import {
  PerspectiveCamera,
  TOUCH,
  Vector3,
  type Object3D,
} from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import type { CameraState, Vec3 } from './types';

export interface FocusAnimation {
  active: boolean;
  startPos: Vector3;
  endPos: Vector3;
  startTarget: Vector3;
  endTarget: Vector3;
  t: number;
  duration: number;
}

export class CameraController {
  readonly camera: PerspectiveCamera;
  readonly controls: OrbitControls;
  private focusAnim: FocusAnimation | null = null;
  private onChange: () => void;
  private moving = false;
  private moveTimeout: ReturnType<typeof setTimeout> | null = null;

  constructor(
    canvas: HTMLCanvasElement,
    onChange: () => void,
    private onMotionChange?: (moving: boolean) => void,
  ) {
    this.onChange = onChange;
    this.camera = new PerspectiveCamera(50, 1, 0.1, 2000);
    this.camera.position.set(0, 40, 80);

    this.controls = new OrbitControls(this.camera, canvas);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.08;
    this.controls.screenSpacePanning = true;
    this.controls.minDistance = 5;
    this.controls.maxDistance = 400;
    // One finger rotates; pinch zooms + two-finger pan
    this.controls.touches.ONE = TOUCH.ROTATE;
    this.controls.touches.TWO = TOUCH.DOLLY_PAN;

    this.controls.addEventListener('change', () => {
      this.markMoving();
      this.onChange();
    });
    this.controls.addEventListener('start', () => this.markMoving());
    this.controls.addEventListener('end', () => this.scheduleIdle());
  }

  private markMoving(): void {
    if (!this.moving) {
      this.moving = true;
      this.onMotionChange?.(true);
    }
    if (this.moveTimeout) clearTimeout(this.moveTimeout);
    this.moveTimeout = setTimeout(() => this.scheduleIdle(), 120);
  }

  private scheduleIdle(): void {
    if (this.moveTimeout) clearTimeout(this.moveTimeout);
    // Damping frames call markMoving() from update(), which resets this timer,
    // so idle fires only once the camera has really stopped.
    this.moveTimeout = setTimeout(() => {
      if (this.focusAnim?.active) return;
      this.moving = false;
      this.onMotionChange?.(false);
    }, 180);
  }

  isAnimating(): boolean {
    return this.focusAnim?.active === true || this.moving;
  }

  getState(): CameraState {
    return {
      position: {
        x: this.camera.position.x,
        y: this.camera.position.y,
        z: this.camera.position.z,
      },
      target: {
        x: this.controls.target.x,
        y: this.controls.target.y,
        z: this.controls.target.z,
      },
    };
  }

  setState(state: CameraState): void {
    this.camera.position.set(state.position.x, state.position.y, state.position.z);
    this.controls.target.set(state.target.x, state.target.y, state.target.z);
    this.controls.update();
    this.onChange();
  }

  focus(target: Vec3, duration = 700): void {
    const endTarget = new Vector3(target.x, target.y, target.z);
    const offset = this.camera.position.clone().sub(this.controls.target);
    const dist = Math.max(offset.length(), 12);
    const dir = offset.lengthSq() > 1e-6 ? offset.normalize() : new Vector3(0, 0.3, 1).normalize();
    const endPos = endTarget.clone().add(dir.multiplyScalar(dist * 0.65));

    this.focusAnim = {
      active: true,
      startPos: this.camera.position.clone(),
      endPos,
      startTarget: this.controls.target.clone(),
      endTarget,
      t: 0,
      duration,
    };
    this.moving = true;
    this.onMotionChange?.(true);
  }

  /** Returns true if still animating / damping needs another frame. */
  update(dtMs: number): boolean {
    let needsFrame = false;

    if (this.focusAnim?.active) {
      const anim = this.focusAnim;
      anim.t = Math.min(1, anim.t + dtMs / anim.duration);
      const e = easeInOutCubic(anim.t);
      this.camera.position.lerpVectors(anim.startPos, anim.endPos, e);
      this.controls.target.lerpVectors(anim.startTarget, anim.endTarget, e);
      this.controls.update();
      this.onChange();
      if (anim.t >= 1) {
        anim.active = false;
        this.scheduleIdle();
      }
      needsFrame = true;
    } else if (this.controls.enableDamping) {
      const before = this.camera.position.clone();
      const targetBefore = this.controls.target.clone();
      this.controls.update();
      if (
        // Damping decays asymptotically; treat sub-millimetre drift as stopped.
        before.distanceToSquared(this.camera.position) > 1e-6 ||
        targetBefore.distanceToSquared(this.controls.target) > 1e-6
      ) {
        needsFrame = true;
        this.markMoving();
        this.onChange();
      }
    }

    return needsFrame || this.focusAnim?.active === true;
  }

  resize(width: number, height: number): void {
    this.camera.aspect = width / Math.max(height, 1);
    this.camera.updateProjectionMatrix();
  }

  fitToObjects(_objects: Object3D[]): void {
    // optional helper — left minimal for v1
  }

  destroy(): void {
    if (this.moveTimeout) clearTimeout(this.moveTimeout);
    this.controls.dispose();
  }
}

function easeInOutCubic(t: number): number {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}
