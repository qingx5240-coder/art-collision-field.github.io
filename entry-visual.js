import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

const stage = document.querySelector('#stage');
const cover = document.querySelector('#entry-cover');
const canvas = document.querySelector('#entry-visual');
const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

const renderer = new THREE.WebGLRenderer({
  canvas,
  alpha: true,
  antialias: true,
  powerPreference: 'high-performance'
});
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.NoToneMapping;
renderer.setClearColor(0x000000, 0);

const scene = new THREE.Scene();
scene.background = null;
scene.add(new THREE.HemisphereLight(0xffffff, 0xe6e1e4, 1.25));

const keyLight = new THREE.DirectionalLight(0xffffff, 1.7);
keyLight.position.set(-3, 7, 4);
scene.add(keyLight);

const fillLight = new THREE.DirectionalLight(0xe7efff, 0.5);
fillLight.position.set(5, 4, -4);
scene.add(fillLight);

const coverClock = new THREE.Clock();

const camera = new THREE.OrthographicCamera(-2, 2, 1, -1, 0.01, 100);
camera.up.set(0, 0, -1);

let modelRoot = null;
const coverParts = [];
let hoveredCoverPart = null;
const coverHoverScale = 1.18;

function coverPointer(event) {
  const bounds = canvas.getBoundingClientRect();
  return new THREE.Vector2(
    ((event.clientX - bounds.left) / bounds.width) * 2 - 1,
    1 - ((event.clientY - bounds.top) / bounds.height) * 2
  );
}

function pickCoverPart(point) {
  let picked = null;
  let nearest = Infinity;
  for (const part of coverParts) {
    const x = point.x - part.screenCenter.x;
    const y = point.y - part.screenCenter.y;
    const radiusX = part.screenHalfSize.x * part.hoverScale + 8 / canvas.clientWidth;
    const radiusY = part.screenHalfSize.y * part.hoverScale + 8 / canvas.clientHeight;
    if (Math.abs(x) > radiusX || Math.abs(y) > radiusY) continue;
    const distance = (x / radiusX) ** 2 + (y / radiusY) ** 2;
    if (distance < nearest) {
      picked = part;
      nearest = distance;
    }
  }
  return picked;
}

cover.addEventListener('pointermove', (event) => {
  if (event.pointerType !== 'mouse' || cover.dataset.step !== 'start') return;
  hoveredCoverPart = event.target.closest('button') ? null : pickCoverPart(coverPointer(event));
});

cover.addEventListener('pointerleave', () => {
  hoveredCoverPart = null;
});

function updateCoverPartHover(delta) {
  for (const part of coverParts) {
    const target = part === hoveredCoverPart ? coverHoverScale : 1;
    if (part.hoverScale === target) continue;
    const next = THREE.MathUtils.damp(part.hoverScale, target, 16, delta);
    part.hoverScale = reducedMotion.matches || Math.abs(next - target) < 0.001 ? target : next;
    part.object.scale.copy(part.scale).multiplyScalar(part.hoverScale);
    part.object.position.copy(part.layoutPosition).addScaledVector(part.pivotOffset, 1 - part.hoverScale);
    part.object.renderOrder = part.hoverScale > 1 ? 1 : 0;
  }
}

function resize() {
  hoveredCoverPart = null;
  const width = Math.max(1, canvas.clientWidth);
  const height = Math.max(1, canvas.clientHeight);
  const aspect = width / height;
  renderer.setSize(width, height, false);

  if (modelRoot) {
    for (const part of coverParts) {
      part.object.position.copy(part.position);
      part.object.scale.copy(part.scale);
      part.object.renderOrder = 0;
      part.hoverScale = 1;
    }
    modelRoot.updateMatrixWorld(true);
    const bounds = new THREE.Box3().setFromObject(modelRoot);
    const size = bounds.getSize(new THREE.Vector3());
    const center = bounds.getCenter(new THREE.Vector3());
    const elevation = Math.max(size.y * 5.2, 2.2);
    const forward = Math.max(size.z * 1.12, 0.42);
    camera.position.set(center.x, center.y + elevation, center.z + forward);
    camera.lookAt(center);
    camera.updateMatrixWorld(true);

    if (!coverParts.length) {
      modelRoot.traverse((object) => {
        if (!object.isMesh) return;
        const partBounds = new THREE.Box3().setFromObject(object);
        const pivotOffset = object.geometry.boundingBox.getCenter(new THREE.Vector3())
          .multiply(object.scale).applyQuaternion(object.quaternion);
        coverParts.push({
          object,
          position: object.position.clone(),
          scale: object.scale.clone(),
          center: partBounds.getCenter(new THREE.Vector3()),
          layoutPosition: new THREE.Vector3(),
          pivotOffset,
          screenCenter: new THREE.Vector2(),
          screenHalfSize: new THREE.Vector2(),
          hoverScale: 1
        });
      });
    }

    // Spread the existing pieces farther apart along the cover plane while
    // keeping their individual geometry and proportions intact. Portrait
    // screens gain row spacing; wide screens gain column spacing.
    const right = new THREE.Vector3(1, 0, 0).applyQuaternion(camera.quaternion).normalize();
    const up = new THREE.Vector3(0, 1, 0).applyQuaternion(camera.quaternion).normalize();
    const spreadX = THREE.MathUtils.clamp(aspect / 1.2, 1, 1.65);
    const spreadY = THREE.MathUtils.clamp(1.75 / aspect, 1, 4.2);
    for (const part of coverParts) {
      part.object.position.copy(part.position);
      const relative = part.center.clone().sub(center);
      const offset = right.clone().multiplyScalar(relative.dot(right) * (spreadX - 1))
        .add(up.clone().multiplyScalar(relative.dot(up) * (spreadY - 1)));
      if (part.object.parent) {
        part.object.parent.updateWorldMatrix(true, false);
        const parentInverse = new THREE.Matrix3().setFromMatrix4(part.object.parent.matrixWorld).invert();
        offset.applyMatrix3(parentInverse);
      }
      part.object.position.add(offset);
    }

    modelRoot.updateMatrixWorld(true);
    const spreadBounds = new THREE.Box3().setFromObject(modelRoot);
    const spreadCenter = spreadBounds.getCenter(new THREE.Vector3());
    camera.position.add(spreadCenter.sub(center));
    camera.lookAt(spreadBounds.getCenter(new THREE.Vector3()));
    camera.updateMatrixWorld(true);
    const projected = spreadBounds.clone().applyMatrix4(camera.matrixWorldInverse);
    const projectedSize = projected.getSize(new THREE.Vector3());
    const halfHeight = Math.max(projectedSize.y, projectedSize.x / aspect) * 0.56;
    camera.left = -halfHeight * aspect;
    camera.right = halfHeight * aspect;
    camera.top = halfHeight;
    camera.bottom = -halfHeight;
    camera.updateProjectionMatrix();

    const screenProjection = new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    for (const part of coverParts) {
      const screenBounds = new THREE.Box3().setFromObject(part.object).applyMatrix4(screenProjection);
      const center = screenBounds.getCenter(new THREE.Vector3());
      const size = screenBounds.getSize(new THREE.Vector3());
      part.screenCenter.set(center.x, center.y);
      part.screenHalfSize.set(size.x / 2, size.y / 2);
      part.layoutPosition.copy(part.object.position);
    }
  }
  renderer.render(scene, camera);
}

const loader = new GLTFLoader();
loader.load(
  './assets/models/modular-playground/modular-playground.glb',
  (gltf) => {
    modelRoot = gltf.scene;
    modelRoot.traverse((object) => {
      if (!object.isMesh) return;
      object.frustumCulled = false;
      object.castShadow = false;
      object.receiveShadow = false;
      const materials = Array.isArray(object.material) ? object.material : [object.material];
      for (const material of materials) {
        if (!material) continue;
        material.transparent = true;
        material.opacity = 0.82;
        material.depthWrite = false;
        material.toneMapped = false;
        material.needsUpdate = true;
      }
    });
    scene.add(modelRoot);
    resize();
  },
  undefined,
  (error) => console.error('Could not load the modular playground cover model.', error)
);

window.addEventListener('resize', resize, { passive: true });
document.addEventListener('visibilitychange', () => coverClock.getDelta());

function draw() {
  if (stage.dataset.entry === 'closed') {
    window.removeEventListener('resize', resize);
    renderer.dispose();
    return;
  }
  requestAnimationFrame(draw);
  const delta = Math.min(coverClock.getDelta(), 0.05);
  if (cover.dataset.step !== 'start') return;

  updateCoverPartHover(delta);
  renderer.setRenderTarget(null);
  renderer.render(scene, camera);
}

resize();
requestAnimationFrame(draw);
