import {
  Box3,
  CircleGeometry,
  CylinderGeometry,
  DataTexture,
  DirectionalLight,
  Group,
  HemisphereLight,
  InstancedMesh,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  OrthographicCamera,
  RGBAFormat,
  Scene,
  WebGLRenderer,
} from 'three';
import { buildMannequin, type MannequinOptions } from './mannequinMesh';
import { loadMannequinAsset } from './mannequinAsset';

function disposeGroup(group: Group) {
  const materials = new Set<Mesh['material']>();
  group.traverse((object) => {
    if (!(object instanceof Mesh)) return;
    if (object instanceof InstancedMesh) object.dispose();
    object.geometry.dispose();
    materials.add(object.material);
  });
  for (const material of materials)
    for (const item of Array.isArray(material) ? material : [material]) item.dispose();
}

function contactShadow() {
  const size = 64;
  const pixels = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const radius = Math.hypot(((x + 0.5) / size) * 2 - 1, ((y + 0.5) / size) * 2 - 1);
      pixels[(y * size + x) * 4 + 3] = Math.round(77 * Math.max(0, 1 - radius) ** 1.35);
    }
  }
  const texture = new DataTexture(pixels, size, size, RGBAFormat);
  texture.needsUpdate = true;
  const mesh = new Mesh(
    new CircleGeometry(1, 64),
    new MeshBasicMaterial({
      color: '#6a4531',
      map: texture,
      transparent: true,
      depthWrite: false,
    }),
  );
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.y = 0.06;
  return { mesh, texture };
}

export async function createMannequinViewer(
  canvas: HTMLCanvasElement,
  onContext: (ready: boolean) => void,
  signal: AbortSignal,
) {
  const asset = await loadMannequinAsset();
  if (signal.aborted) return;
  const context = canvas.getContext('webgl2', { alpha: true, antialias: true });
  if (!context) return;
  const renderer = new WebGLRenderer({ canvas, context, alpha: true, antialias: true });
  renderer.setClearColor(0x000000, 0);
  renderer.setPixelRatio(Math.min(2.5, Math.max(1.5, window.devicePixelRatio)));
  const scene = new Scene();
  const camera = new OrthographicCamera(-1, 1, 1, -1, 1, 850);
  scene.add(new HemisphereLight('#fff1df', '#8e6c61', 1.82));
  const key = new DirectionalLight('#fff1dd', 2.7);
  key.position.set(-106, 190, 122);
  const rim = new DirectionalLight('#ffdbb3', 1.75);
  rim.position.set(76, 135, -96);
  const fill = new DirectionalLight('#fff7f2', 0.72);
  fill.position.set(78, 110, 86);
  scene.add(key, rim, fill);

  const stand = new Group();
  const base = new Mesh(new CylinderGeometry(1, 1.02, 1, 96), [
    new MeshStandardMaterial({ color: '#ad8c72', roughness: 0.62 }),
    new MeshStandardMaterial({ color: '#d3baa1', roughness: 0.82 }),
    new MeshStandardMaterial({ color: '#ad8c72', roughness: 0.7 }),
  ]);
  base.position.y = -1.1;
  const shadow = contactShadow();
  stand.add(base, shadow.mesh);
  scene.add(stand);

  let model: Group | undefined;
  let nextOptions: MannequinOptions | undefined;
  let frame = 0;
  let yaw = 0;
  let height = 170;
  let spanX = 80;
  let width = 0;
  let viewportHeight = 0;
  let lost = false;
  const bounds = new Box3();

  function draw() {
    frame = 0;
    if (lost) return;
    if (nextOptions) {
      if (model) {
        scene.remove(model);
        disposeGroup(model);
      }
      model = buildMannequin(asset, nextOptions);
      nextOptions = undefined;
      scene.add(model);
      bounds.setFromObject(model);
      height = bounds.max.y;
      const radiusX = Math.max(Math.abs(bounds.min.x), bounds.max.x);
      const radiusZ = Math.max(Math.abs(bounds.min.z), bounds.max.z);
      spanX = Math.max(75, Math.hypot(radiusX, radiusZ) * 2.25);
      base.scale.set(Math.max(31, radiusX * 0.89), 2.2, Math.max(25, radiusZ * 0.81));
      shadow.mesh.scale.set(base.scale.x * 0.91, base.scale.z * 0.79, 1);
    }
    const { clientWidth, clientHeight } = canvas;
    if (!clientWidth || !clientHeight) return;
    if (clientWidth !== width || clientHeight !== viewportHeight) {
      width = clientWidth;
      viewportHeight = clientHeight;
      renderer.setSize(width, viewportHeight, false);
    }
    const aspect = clientWidth / clientHeight;
    const spanY = Math.max(192, (height + 3) * 1.115, spanX / aspect);
    camera.left = (-spanY * aspect) / 2;
    camera.right = -camera.left;
    camera.top = spanY / 2;
    camera.bottom = -camera.top;
    camera.updateProjectionMatrix();
    const center = height / 2;
    camera.position.set(330 * Math.sin(yaw), center + 24, 330 * Math.cos(yaw));
    camera.lookAt(0, center, 0);
    renderer.render(scene, camera);
  }
  function schedule() {
    if (!frame) frame = requestAnimationFrame(draw);
  }
  function contextLost(event: Event) {
    event.preventDefault();
    lost = true;
    onContext(false);
  }
  function contextRestored() {
    lost = false;
    onContext(true);
    schedule();
  }
  canvas.addEventListener('webglcontextlost', contextLost);
  canvas.addEventListener('webglcontextrestored', contextRestored);
  const observer = new ResizeObserver(schedule);
  observer.observe(canvas);
  return {
    update(options: MannequinOptions) {
      nextOptions = options;
      schedule();
    },
    rotate(angle: number) {
      yaw = angle % (2 * Math.PI);
      schedule();
    },
    dispose() {
      cancelAnimationFrame(frame);
      observer.disconnect();
      canvas.removeEventListener('webglcontextlost', contextLost);
      canvas.removeEventListener('webglcontextrestored', contextRestored);
      if (model) disposeGroup(model);
      disposeGroup(stand);
      shadow.texture.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
    },
  };
}
