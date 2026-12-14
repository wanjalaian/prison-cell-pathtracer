import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { WebGLPathTracer } from 'three-gpu-pathtracer';
import { loadPolyHavenAssets } from './polyhaven.js';
import { buildPrisonCellScene } from './prisonScene.js';

const CAMERA_PRESETS = {
  doorway: {
    pos: [0.0, 1.32, 2.52],
    target: [0.0, 1.24, -0.55],
    fov: 58,
  },
  plumbing: {
    pos: [-0.36, 1.18, 0.45],
    target: [1.05, 0.85, -0.92],
    fov: 52,
  },
  bunk: {
    pos: [0.76, 1.18, 0.85],
    target: [-0.82, 0.88, -0.92],
    fov: 52,
  },
  desk: {
    pos: [-0.58, 1.12, 1.62],
    target: [0.85, 0.68, 0.35],
    fov: 52,
  },
};

const els = {
  viewport: document.getElementById('viewport'),
  loadingOverlay: document.getElementById('loading-overlay'),
  loadingText: document.getElementById('loading-text'),
  engineBadge: document.getElementById('engine-badge'),
  sampleStat: document.getElementById('sample-stat'),
  spsStat: document.getElementById('sps-stat'),
  btnReference: document.getElementById('btn-reference'),
  btnPause: document.getElementById('btn-pause'),
  btnSnapshot: document.getElementById('btn-snapshot'),
  refDialog: document.getElementById('reference-dialog'),
  togglePathtracer: document.getElementById('toggle-pathtracer'),
  toggleFog: document.getElementById('toggle-fog'),
  sliderBounces: document.getElementById('slider-bounces'),
  sliderScale: document.getElementById('slider-scale'),
  sliderSunAngle: document.getElementById('slider-sun-angle'),
  sliderSunPower: document.getElementById('slider-sun-power'),
  sliderBulb: document.getElementById('slider-bulb'),
  sliderExposure: document.getElementById('slider-exposure'),
  valBounces: document.getElementById('val-bounces'),
  valScale: document.getElementById('val-scale'),
  valSunAngle: document.getElementById('val-sun-angle'),
  valSunPower: document.getElementById('val-sun-power'),
  valBulb: document.getElementById('val-bulb'),
  valExposure: document.getElementById('val-exposure'),
  presetBtns: Array.from(document.querySelectorAll('.preset-btn')),
};

function setStatus(msg) {
  els.loadingText.textContent = msg;
}

async function init() {
  try {
    setStatus('Initializing Three.js WebGL2 Path Tracer…');

    const renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: true,
    });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    renderer.setSize(window.innerWidth, window.innerHeight);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    els.viewport.appendChild(renderer.domElement);

    // Load CC0 Poly Haven HDRI, scanned PBR textures, and GLTF props
    const polyhaven = await loadPolyHavenAssets(setStatus);

    setStatus('Building weathered concrete prison cell geometry…');
    const { scene, mats, fogBox, lights } = buildPrisonCellScene(polyhaven);

    // Camera & OrbitControls
    const camera = new THREE.PerspectiveCamera(
      CAMERA_PRESETS.doorway.fov,
      window.innerWidth / window.innerHeight,
      0.05,
      40
    );
    camera.position.set(...CAMERA_PRESETS.doorway.pos);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.set(...CAMERA_PRESETS.doorway.target);
    controls.enableDamping = false;
    controls.maxDistance = 4.2;
    controls.minDistance = 0.45;
    controls.update();

    setStatus('Building BVH acceleration structure & compiling GPU path tracer…');

    // Give the browser a frame to paint the status text before synchronous BVH build
    await new Promise((r) => requestAnimationFrame(r));

    const pathTracer = new WebGLPathTracer(renderer);
    pathTracer.textureSize.set(512, 512);
    pathTracer.bounces = 4;
    pathTracer.renderScale = 0.75;
    pathTracer.tiles.set(2, 2);
    pathTracer.dynamicLowRes = true;
    pathTracer.lowResScale = 0.3;
    pathTracer.minSamples = 1;
    pathTracer.renderDelay = 40;
    pathTracer.fadeDuration = 160;
    pathTracer.multipleImportanceSampling = true;
    pathTracer.filterGlossyFactor = 0.5;
    pathTracer.setScene(scene, camera);

    els.engineBadge.textContent = 'WebGL2 GPU Path Tracer';
    els.loadingOverlay.classList.add('is-hidden');

    let isPaused = false;
    let lastStatTime = performance.now();
    let lastSamples = 0;

    // Sync camera moves immediately to path tracer
    controls.addEventListener('change', () => {
      pathTracer.updateCamera();
      lastSamples = 0;
      lastStatTime = performance.now();
    });

    function updateSunDirection(azimuthDeg) {
      const az = THREE.MathUtils.degToRad(azimuthDeg);
      const el = THREE.MathUtils.degToRad(33);
      const dist = 9.2;
      lights.sunLight.position.set(
        Math.sin(az) * Math.cos(el) * dist,
        1.8 + Math.sin(el) * dist,
        -Math.cos(az) * Math.cos(el) * dist
      );
      lights.sunLight.updateMatrixWorld();

      const envRotY = THREE.MathUtils.degToRad(92 + azimuthDeg);
      scene.environmentRotation.set(0, envRotY, 0);
      scene.backgroundRotation.set(0, envRotY, 0);

      pathTracer.updateLights();
      pathTracer.updateEnvironment();
    }

    // --- UI Event Listeners ---
    for (const btn of els.presetBtns) {
      btn.addEventListener('click', () => {
        const key = btn.dataset.preset;
        const p = CAMERA_PRESETS[key];
        if (!p) return;
        for (const b of els.presetBtns) b.classList.toggle('is-active', b === btn);
        camera.fov = p.fov;
        camera.position.set(...p.pos);
        camera.updateProjectionMatrix();
        controls.target.set(...p.target);
        controls.update();
        pathTracer.updateCamera();
      });
    }

    els.btnReference.addEventListener('click', () => {
      els.refDialog.showModal();
    });

    els.btnPause.addEventListener('click', () => {
      isPaused = !isPaused;
      pathTracer.pausePathTracing = isPaused;
      els.btnPause.textContent = isPaused ? 'Resume' : 'Pause';
    });

    els.btnSnapshot.addEventListener('click', () => {
      const url = renderer.domElement.toDataURL('image/png');
      const a = document.createElement('a');
      a.href = url;
      a.download = `prison-cell-pathtraced-${Math.floor(pathTracer.samples)}spp.png`;
      a.click();
    });

    els.togglePathtracer.addEventListener('change', () => {
      const enabled = els.togglePathtracer.checked;
      pathTracer.enablePathTracing = enabled;
      els.engineBadge.textContent = enabled ? 'WebGL2 GPU Path Tracer' : 'Fast Raster Preview';
      els.engineBadge.classList.toggle('is-fallback', !enabled);
      if (enabled) pathTracer.reset();
    });

    els.toggleFog.addEventListener('change', () => {
      fogBox.visible = els.toggleFog.checked;
      pathTracer.setScene(scene, camera);
    });

    els.sliderBounces.addEventListener('input', () => {
      const val = Number(els.sliderBounces.value);
      els.valBounces.textContent = String(val);
      pathTracer.bounces = val;
      pathTracer.reset();
    });

    els.sliderScale.addEventListener('input', () => {
      const val = Number(els.sliderScale.value);
      els.valScale.textContent = val.toFixed(2);
      pathTracer.renderScale = val;
      pathTracer.reset();
    });

    els.sliderSunAngle.addEventListener('input', () => {
      const val = Number(els.sliderSunAngle.value);
      els.valSunAngle.textContent = `${val}°`;
      updateSunDirection(val);
    });

    els.sliderSunPower.addEventListener('input', () => {
      const val = Number(els.sliderSunPower.value);
      els.valSunPower.textContent = val.toFixed(1);
      lights.sunLight.intensity = val;
      lights.windowPortal.intensity = Math.max(4, val * 1.1);
      pathTracer.updateLights();
    });

    els.sliderBulb.addEventListener('input', () => {
      const val = Number(els.sliderBulb.value);
      els.valBulb.textContent = val.toFixed(1);
      lights.bulbLight.intensity = val;
      mats.bulbEmissive.emissiveIntensity = val * 2.2;
      pathTracer.updateLights();
      pathTracer.updateMaterials();
    });

    els.sliderExposure.addEventListener('input', () => {
      const val = Number(els.sliderExposure.value);
      els.valExposure.textContent = val.toFixed(2);
      renderer.toneMappingExposure = val;
    });

    window.addEventListener('resize', () => {
      camera.aspect = window.innerWidth / window.innerHeight;
      camera.updateProjectionMatrix();
      renderer.setSize(window.innerWidth, window.innerHeight);
      pathTracer.updateCamera();
    });

    function animate() {
      requestAnimationFrame(animate);
      pathTracer.renderSample();

      const now = performance.now();
      if (now - lastStatTime >= 350) {
        const dt = (now - lastStatTime) / 1000;
        const cur = pathTracer.samples;
        const sps = Math.max(0, (cur - lastSamples) / dt);
        els.sampleStat.textContent = pathTracer.enablePathTracing
          ? `Samples: ${Math.floor(cur)}`
          : 'Raster preview';
        els.spsStat.textContent = pathTracer.enablePathTracing
          ? `${sps.toFixed(1)} sps`
          : '';
        lastSamples = cur;
        lastStatTime = now;
      }
    }

    animate();
  } catch (err) {
    console.error('Initialization failed:', err);
    setStatus(`Error: ${err?.message || String(err)}`);
  }
}

init();
