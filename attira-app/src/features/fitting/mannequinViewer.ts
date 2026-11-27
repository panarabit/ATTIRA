import {
  ACESFilmicToneMapping,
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
import { buildMannequin, countGroupTriangles, type MannequinOptions } from './mannequinMesh';
import { loadMannequinAsset, type DetailLevel } from './mannequinAsset';

function disposeGroup(group: Group) {
  const materials = new Set<Mesh['material']>();
  const geometries = new Set<Mesh['geometry']>();
  group.traverse((object) => {
    if (!(object instanceof Mesh)) return;
    if (object instanceof InstancedMesh) object.dispose();
    geometries.add(object.geometry);
    materials.add(object.material);
  });
  for (const geometry of geometries) geometry.dispose();
  for (const material of materials)
    for (const item of Array.isArray(material) ? material : [material]) item.dispose();
}

function contactShadow() {
  const size = 64;
  const pixels = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const radius = Math.hypot(((x + 0.5) / size) * 2 - 1, ((y + 0.5) / size) * 2 - 1);
      pixels[(y * size + x) * 4 + 3] = Math.round(79 * Math.max(0, 1 - radius) ** 1.38);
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
  const context = canvas.getContext('webgl2', {
    alpha: true,
    antialias: true,
    powerPreference: 'high-performance',
  });
  if (!context) return;
  const renderer = new WebGLRenderer({
    canvas,
    context,
    alpha: true,
    antialias: true,
    powerPreference: 'high-performance',
  });
  renderer.setClearColor(0x000000, 0);
  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  const isCompactScreen = () => window.innerWidth <= 700 || canvas.clientWidth <= 360;
  const lowPowerDevice = (navigator.hardwareConcurrency ?? 8) <= 2;
  renderer.setPixelRatio(
    Math.min(isCompactScreen() ? 1.75 : 2, Math.max(1.25, window.devicePixelRatio || 1)),
  );

  const scene = new Scene();
  const camera = new OrthographicCamera(-1, 1, 1, -1, 1, 850);
  scene.add(new HemisphereLight('#fff3e4', '#8b6a5f', 1.85));
  const key = new DirectionalLight('#fff2df', 2.65);
  key.position.set(-108, 192, 128);
  const rim = new DirectionalLight('#ffdfba', 1.65);
  rim.position.set(82, 140, -100);
  const fill = new DirectionalLight('#fff8f3', 0.85);
  fill.position.set(86, 114, 94);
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
  let lastOptions: MannequinOptions | undefined;
  let nextOptions: MannequinOptions | undefined;
  let nextDetail: DetailLevel = 'high';
  let frame = 0;
  let upgradeTimer = 0;
  let lastUpdateAt = 0;
  let yaw = 0;
  let zoom = 1;
  let panOffsetY = 0;
  let minY = -2;
  let height = 170;
  let spanX = 80;
  let width = 0;
  let viewportHeight = 0;
  let lost = false;
  const bounds = new Box3();

  const clampVal = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

  function computeFraming(aspect: number) {
    const fullHeight = Math.max(155, height - minY);
    const baseSpanY = Math.max(206, (fullHeight + 26) * 1.13, spanX / Math.max(0.35, aspect));
    const zoomedSpanY = baseSpanY / zoom;
    const baseCenterY = (minY + height) * 0.5 + 5.5;
    const maxPan = Math.max(0, (baseSpanY - zoomedSpanY) * 0.52);
    panOffsetY = clampVal(panOffsetY, -maxPan, maxPan);
    return { baseSpanY, zoomedSpanY, centerY: baseCenterY + panOffsetY, maxPan, baseCenterY };
  }

  function draw() {
    frame = 0;
    if (lost) return;
    if (nextOptions) {
      const targetOptions = nextOptions;
      const detail = nextDetail;
      nextOptions = undefined;
      const t0 = performance.now();
      const built = buildMannequin(asset, targetOptions, detail);
      const buildMs = performance.now() - t0;

      if (model) {
        scene.remove(model);
        disposeGroup(model);
      }
      model = built;
      scene.add(model);
      bounds.setFromObject(model);
      minY = Math.min(-2.2, bounds.min.y);
      height = bounds.max.y;
      const radiusX = Math.max(Math.abs(bounds.min.x), bounds.max.x);
      const radiusZ = Math.max(Math.abs(bounds.min.z), bounds.max.z);
      spanX = Math.max(72, Math.hypot(radiusX, radiusZ) * 2.12);
      base.scale.set(Math.max(31, radiusX * 0.89), 2.2, Math.max(25, radiusZ * 0.81));
      shadow.mesh.scale.set(base.scale.x * 0.91, base.scale.z * 0.79, 1);

      canvas.dataset.lod = detail;
      canvas.dataset.triangles = String(countGroupTriangles(model));
      canvas.dataset.buildMs = buildMs.toFixed(1);
    }
    const { clientWidth, clientHeight } = canvas;
    if (!clientWidth || !clientHeight) return;
    if (clientWidth !== width || clientHeight !== viewportHeight) {
      width = clientWidth;
      viewportHeight = clientHeight;
      renderer.setPixelRatio(
        Math.min(isCompactScreen() ? 1.75 : 2, Math.max(1.25, window.devicePixelRatio || 1)),
      );
      renderer.setSize(width, viewportHeight, false);
    }
    const aspect = clientWidth / clientHeight;
    const { zoomedSpanY, centerY } = computeFraming(aspect);
    canvas.dataset.zoom = zoom.toFixed(2);
    camera.left = (-zoomedSpanY * aspect) / 2;
    camera.right = -camera.left;
    camera.top = zoomedSpanY / 2;
    camera.bottom = -camera.top;
    camera.updateProjectionMatrix();
    const eyeLift = 16 / Math.sqrt(zoom);
    camera.position.set(330 * Math.sin(yaw), centerY + eyeLift, 330 * Math.cos(yaw));
    camera.lookAt(0, centerY, 0);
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
      const now = performance.now();
      const isInteractiveChange = lastUpdateAt > 0 && now - lastUpdateAt < 180;
      lastUpdateAt = now;
      lastOptions = options;
      window.clearTimeout(upgradeTimer);

      // Instant zero-lag response during interactive changes via medium LOD, then crisp high LOD on settle!
      const useInteractiveLod = lowPowerDevice || isInteractiveChange || isCompactScreen();
      nextDetail = useInteractiveLod ? 'medium' : 'high';
      nextOptions = options;
      schedule();

      if (useInteractiveLod && !lowPowerDevice) {
        upgradeTimer = window.setTimeout(() => {
          if (lastOptions === options && !lost) {
            nextDetail = 'high';
            nextOptions = options;
            schedule();
          }
        }, 120);
      }
    },
    rotate(angle: number) {
      yaw = angle % (2 * Math.PI);
      schedule();
    },
    setZoom(targetZoom: number, anchorRatioY = 0.5) {
      const aspect = (canvas.clientWidth || 1) / Math.max(1, canvas.clientHeight || 1);
      const before = computeFraming(aspect);
      const worldAnchorY = before.centerY + (0.5 - clampVal(anchorRatioY, 0, 1)) * before.zoomedSpanY;
      zoom = clampVal(targetZoom, 0.55, 3.2);
      if (zoom <= 1.01) {
        panOffsetY = 0;
      } else {
        const nextSpanY = before.baseSpanY / zoom;
        const desiredCenterY = worldAnchorY - (0.5 - clampVal(anchorRatioY, 0, 1)) * nextSpanY;
        panOffsetY = desiredCenterY - before.baseCenterY;
        computeFraming(aspect);
      }
      schedule();
      return zoom;
    },
    panVertical(deltaPixelsY: number) {
      if (zoom <= 1.01 || !canvas.clientHeight) return;
      const aspect = (canvas.clientWidth || 1) / canvas.clientHeight;
      const current = computeFraming(aspect);
      panOffsetY += (deltaPixelsY / canvas.clientHeight) * current.zoomedSpanY;
      computeFraming(aspect);
      schedule();
    },
    focusZone(zone: 'full' | 'head' | 'torso' | 'lower') {
      const aspect = (canvas.clientWidth || 1) / Math.max(1, canvas.clientHeight || 1);
      const baseInfo = computeFraming(aspect);
      if (zone === 'full') {
        zoom = 1;
        panOffsetY = 0;
      } else if (zone === 'head') {
        zoom = 2.35;
        panOffsetY = height * 0.865 - baseInfo.baseCenterY;
      } else if (zone === 'torso') {
        zoom = 1.85;
        panOffsetY = height * 0.69 - baseInfo.baseCenterY;
      } else {
        zoom = 1.75;
        panOffsetY = height * 0.28 - baseInfo.baseCenterY;
      }
      computeFraming(aspect);
      schedule();
      return zoom;
    },
    dispose() {
      cancelAnimationFrame(frame);
      window.clearTimeout(upgradeTimer);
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
