import { useEffect, useRef } from 'react';
import {
  CanvasTexture,
  Color,
  CylinderGeometry,
  Mesh,
  MeshBasicMaterial,
  Object3D,
  OrthographicCamera,
  Raycaster,
  Scene,
  Sprite,
  SpriteMaterial,
  SRGBColorSpace,
  Vector2,
  Vector3,
  WebGLRenderer,
} from 'three';
import type { CameraState, KnowledgeGraph } from 'kg-3d';
import type { EdgeMeta, NodeMeta } from './data';

const SIZE = 112;

type AxisId = 'posX' | 'posY' | 'posZ' | 'negX' | 'negY' | 'negZ';

interface Props {
  graph: KnowledgeGraph<NodeMeta, EdgeMeta> | null;
}

export function NavigationGizmo({ graph }: Props) {
  const hostRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const host = hostRef.current;
    if (!host || !graph) return;

    const renderer = new WebGLRenderer({ antialias: true, alpha: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setSize(SIZE, SIZE);
    renderer.setClearColor(0x000000, 0);
    host.appendChild(renderer.domElement);
    renderer.domElement.className = 'gizmo-canvas';
    renderer.domElement.setAttribute('aria-label', 'Camera orientation gizmo');

    const scene = new Scene();
    const ortho = new OrthographicCamera(-2, 2, 2, -2, 0, 4);
    ortho.position.set(0, 0, 2);

    const root = new Object3D();
    scene.add(root);

    const xColor = new Color('#e07070');
    const yColor = new Color('#7ec27a');
    const zColor = new Color('#6a9fdb');
    const negColor = new Color('#888888');

    const shaftGeo = new CylinderGeometry(0.045, 0.045, 0.85, 8)
      .rotateZ(-Math.PI / 2)
      .translate(0.42, 0, 0);

    const xAxis = new Mesh(shaftGeo, new MeshBasicMaterial({ color: xColor, toneMapped: false }));
    const yAxis = new Mesh(shaftGeo, new MeshBasicMaterial({ color: yColor, toneMapped: false }));
    const zAxis = new Mesh(shaftGeo, new MeshBasicMaterial({ color: zColor, toneMapped: false }));
    yAxis.rotation.z = Math.PI / 2;
    zAxis.rotation.y = -Math.PI / 2;
    root.add(xAxis, yAxis, zAxis);

    const interactive: Sprite[] = [];
    const addHandle = (
      id: AxisId,
      color: Color,
      pos: [number, number, number],
      label: string,
      opacity = 1,
    ) => {
      const sprite = new Sprite(
        new SpriteMaterial({
          map: makeLabelTexture(label, color),
          toneMapped: false,
          transparent: true,
          opacity,
          depthTest: false,
        }),
      );
      sprite.position.set(...pos);
      sprite.scale.setScalar(0.55);
      sprite.userData.axisId = id;
      root.add(sprite);
      interactive.push(sprite);
    };

    addHandle('posX', xColor, [1, 0, 0], 'X');
    addHandle('posY', yColor, [0, 1, 0], 'Y');
    addHandle('posZ', zColor, [0, 0, 1], 'Z');
    addHandle('negX', negColor, [-1, 0, 0], '', 0.35);
    addHandle('negY', negColor, [0, -1, 0], '', 0.35);
    addHandle('negZ', negColor, [0, 0, -1], '', 0.35);

    const raycaster = new Raycaster();
    const pointer = new Vector2();
    let animating = false;
    let raf = 0;
    let pointerDown: { x: number; y: number } | null = null;

    const paint = () => {
      root.quaternion.copy(graph.camera.quaternion).invert();
      root.updateMatrixWorld(true);
      renderer.render(scene, ortho);
    };

    const onCamera = () => {
      paint();
    };
    graph.on('cameraChange', onCamera);
    paint();

    const axisDir = (id: AxisId): Vector3 => {
      switch (id) {
        case 'posX':
          return new Vector3(1, 0, 0);
        case 'posY':
          return new Vector3(0, 1, 0);
        case 'posZ':
          return new Vector3(0, 0, 1);
        case 'negX':
          return new Vector3(-1, 0, 0);
        case 'negY':
          return new Vector3(0, -1, 0);
        case 'negZ':
          return new Vector3(0, 0, -1);
      }
    };

    const flyTo = (id: AxisId) => {
      if (animating) return;
      const state = graph.getCameraState();
      const target = new Vector3(state.target.x, state.target.y, state.target.z);
      const start = new Vector3(state.position.x, state.position.y, state.position.z);
      const dist = Math.max(start.distanceTo(target), 12);
      const end = target.clone().add(axisDir(id).multiplyScalar(dist));

      animating = true;
      const duration = 450;
      const t0 = performance.now();

      const step = (now: number) => {
        const t = Math.min(1, (now - t0) / duration);
        const e = t * t * (3 - 2 * t);
        const pos = start.clone().lerp(end, e);
        const next: CameraState = {
          position: { x: pos.x, y: pos.y, z: pos.z },
          target: { x: target.x, y: target.y, z: target.z },
        };
        graph.setCameraState(next);
        paint();
        if (t < 1) {
          raf = requestAnimationFrame(step);
        } else {
          animating = false;
        }
      };
      raf = requestAnimationFrame(step);
    };

    const onPointerDown = (event: PointerEvent) => {
      pointerDown = { x: event.clientX, y: event.clientY };
    };

    const onPointerUp = (event: PointerEvent) => {
      if (!pointerDown) return;
      const dx = event.clientX - pointerDown.x;
      const dy = event.clientY - pointerDown.y;
      pointerDown = null;
      if (Math.hypot(dx, dy) > 6) return;

      const rect = renderer.domElement.getBoundingClientRect();
      pointer.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointer, ortho);
      const hits = raycaster.intersectObjects(interactive, false);
      if (hits.length === 0) return;
      const id = hits[0]!.object.userData.axisId as AxisId | undefined;
      if (id) flyTo(id);
    };

    const el = renderer.domElement;
    el.addEventListener('pointerdown', onPointerDown);
    el.addEventListener('pointerup', onPointerUp);

    return () => {
      cancelAnimationFrame(raf);
      graph.off('cameraChange', onCamera);
      el.removeEventListener('pointerdown', onPointerDown);
      el.removeEventListener('pointerup', onPointerUp);
      for (const obj of interactive) {
        obj.material.map?.dispose();
        obj.material.dispose();
      }
      shaftGeo.dispose();
      (xAxis.material as MeshBasicMaterial).dispose();
      (yAxis.material as MeshBasicMaterial).dispose();
      (zAxis.material as MeshBasicMaterial).dispose();
      renderer.dispose();
      if (el.parentElement === host) host.removeChild(el);
    };
  }, [graph]);

  return <div className="nav-gizmo" ref={hostRef} />;
}

function makeLabelTexture(label: string, color: Color): CanvasTexture {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.beginPath();
  ctx.arc(size / 2, size / 2, size / 2 - 2, 0, Math.PI * 2);
  ctx.fillStyle = `#${color.getHexString()}`;
  ctx.fill();
  if (label) {
    ctx.fillStyle = '#0c0c0c';
    ctx.font = '600 28px "IBM Plex Sans", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, size / 2, size / 2 + 1);
  }
  const tex = new CanvasTexture(canvas);
  tex.colorSpace = SRGBColorSpace;
  return tex;
}
