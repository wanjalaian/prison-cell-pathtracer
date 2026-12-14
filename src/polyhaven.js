import * as THREE from 'three';
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

function loadImage(url) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = (err) => reject(new Error(`Failed to load image: ${url}`, { cause: err }));
    img.src = url;
  });
}

function loadTexture(loader, url, { srgb = false, repeatX = 1, repeatY = 1 } = {}) {
  return new Promise((resolve, reject) => {
    loader.load(
      url,
      (tex) => {
        tex.wrapS = THREE.RepeatWrapping;
        tex.wrapT = THREE.RepeatWrapping;
        tex.repeat.set(repeatX, repeatY);
        tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
        tex.anisotropy = 4;
        tex.needsUpdate = true;
        resolve(tex);
      },
      undefined,
      (err) => reject(new Error(`Failed to load texture: ${url}`, { cause: err }))
    );
  });
}

async function loadPBRSet(texLoader, id, opts = {}) {
  const base = `/assets/polyhaven/textures/${id}`;
  const [map, normalMap, roughnessMap] = await Promise.all([
    loadTexture(texLoader, `${base}/diffuse.jpg`, { ...opts, srgb: true }),
    loadTexture(texLoader, `${base}/nor_gl.jpg`, { ...opts, srgb: false }),
    loadTexture(texLoader, `${base}/rough.jpg`, { ...opts, srgb: false }),
  ]);
  return { map, normalMap, roughnessMap };
}

/**
 * Composites institutional two-tone peeling mint-green/off-white cell paint,
 * ceiling water seepage, baseboard grime, and optional tally scratches directly
 * onto Poly Haven's real photogrammetry `concrete_wall_003` diffuse scan.
 */
function buildHybridPrisonWallMap(baseConcreteImg, { seed = 101, addTallyMarks = false, tileX = 2, tileY = 2 } = {}) {
  const size = 1024;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');

  // 1. Tile real Poly Haven scanned concrete_wall_003 as the exposed raw concrete under-layer
  const tw = size / tileX;
  const th = size / tileY;
  for (let ty = 0; ty < tileY; ty++) {
    for (let tx = 0; tx < tileX; tx++) {
      ctx.drawImage(baseConcreteImg, tx * tw, ty * th, tw, th);
    }
  }
  const baseData = ctx.getImageData(0, 0, size, size);
  const d = baseData.data;

  // Seeded value noise for organic peeling paint islands & water drips
  let a = seed >>> 0;
  const rng = () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const G = 64;
  const grid = new Float32Array(G * G);
  for (let i = 0; i < grid.length; i++) grid[i] = rng();
  const sampleN = (x, y) => {
    const gx = ((x % G) + G) % G;
    const gy = ((y % G) + G) % G;
    const x0 = Math.floor(gx);
    const y0 = Math.floor(gy);
    const x1 = (x0 + 1) % G;
    const y1 = (y0 + 1) % G;
    const sx = gx - x0;
    const sy = gy - y0;
    const ux = sx * sx * (3 - 2 * sx);
    const uy = sy * sy * (3 - 2 * sy);
    const n00 = grid[y0 * G + x0];
    const n10 = grid[y0 * G + x1];
    const n01 = grid[y1 * G + x0];
    const n11 = grid[y1 * G + x1];
    return n00 + (n10 - n00) * ux + ((n01 + (n11 - n01) * ux) - (n00 + (n10 - n00) * ux)) * uy;
  };
  const fbm = (x, y, oct = 4) => {
    let v = 0, amp = 0.5, f = 1, norm = 0;
    for (let o = 0; o < oct; o++) {
      v += sampleN(x * f, y * f) * amp;
      norm += amp;
      amp *= 0.5;
      f *= 2.03;
    }
    return v / norm;
  };
  const clamp = (v, lo = 0, hi = 1) => (v < lo ? lo : v > hi ? hi : v);
  const ss = (e0, e1, x) => {
    const t = clamp((x - e0) / (e1 - e0));
    return t * t * (3 - 2 * t);
  };
  const lerp = (x0, x1, t) => x0 + (x1 - x0) * t;

  for (let y = 0; y < size; y++) {
    const v = y / size; // 0 = ceiling, 1 = floor
    const inDado = ss(0.542, 0.548, v);

    for (let x = 0; x < size; x++) {
      const u = x / size;
      const idx = (y * size + x) * 4;

      // Underlying real Poly Haven concrete luminance for realistic bump/stain transfer
      const baseR = d[idx];
      const baseG = d[idx + 1];
      const baseB = d[idx + 2];
      const lum = (baseR * 0.299 + baseG * 0.587 + baseB * 0.114) / 255;

      // Cinderblock subtle horizontal/vertical mortar bands overlaid cleanly
      const by = v * 12;
      const row = Math.floor(by);
      const fy = by - row;
      const bx = u * 8 + (row % 2 === 0 ? 0 : 0.5);
      const fx = bx - Math.floor(bx);
      const mortar = 1 - ss(0.02, 0.055, Math.min(fy, 1 - fy)) * ss(0.015, 0.04, Math.min(fx, 1 - fx));

      // Peeling paint mask: lets raw Poly Haven scanned concrete show through!
      const pNoise = fbm(u * 5.2 + 2.1, v * 5.2 + 1.3, 4);
      const pDetail = fbm(u * 19, v * 19, 3);
      const peelVal = pNoise + (pDetail - 0.5) * 0.25 + (v > 0.74 ? 0.08 : v < 0.15 ? 0.06 : 0);
      const isPeeled = ss(0.555, 0.595, peelVal);
      const flakeLip = ss(0.525, 0.56, peelVal) * (1 - ss(0.585, 0.625, peelVal));

      // Painted plaster color tinted by underlying real concrete scan luminance
      const texMod = 0.62 + lum * 0.58;
      let pr = lerp(194, 108, inDado) * texMod;
      let pg = lerp(189, 134, inDado) * texMod;
      let pb = lerp(175, 117, inDado) * texMod;

      // Blend painted surface with raw Poly Haven concrete photo where peeled
      let r = lerp(pr, baseR * 0.88, isPeeled);
      let g = lerp(pg, baseG * 0.87, isPeeled);
      let b = lerp(pb, baseB * 0.84, isPeeled);

      // Subtle bright dusty lip along peeling paint edges
      r += flakeLip * 22;
      g += flakeLip * 20;
      b += flakeLip * 17;

      // Subtle cinderblock mortar darkening
      const mDark = 1 - mortar * 0.22;
      r *= mDark;
      g *= mDark;
      b *= mDark;

      // Water drips from ceiling, corner dampness, & dark floor baseboard grime
      const dripWave = fbm(u * 24, v * 2.4, 3);
      const topDrip = Math.pow(clamp(1 - v / (0.24 + dripWave * 0.28)), 1.9) * (0.45 + 0.55 * dripWave);
      const cornerAO = Math.pow(Math.abs(u - 0.5) * 2, 3.2) * 0.36;
      const botGrime = Math.pow(ss(0.84, 1.0, v), 1.4) * 0.55 + ss(0.955, 0.975, v) * 0.48;
      const stain = clamp(topDrip * 0.62 + cornerAO * 0.42 + botGrime * 0.65);

      r = lerp(r, 42, stain * 0.72);
      g = lerp(g, 39, stain * 0.74);
      b = lerp(b, 33, stain * 0.76);

      d[idx] = clamp(Math.round(r), 0, 255);
      d[idx + 1] = clamp(Math.round(g), 0, 255);
      d[idx + 2] = clamp(Math.round(b), 0, 255);
    }
  }

  ctx.putImageData(baseData, 0, 0);

  if (addTallyMarks) {
    ctx.save();
    ctx.strokeStyle = 'rgba(228, 224, 212, 0.54)';
    ctx.lineWidth = 2.4;
    ctx.lineCap = 'round';
    const groups = [
      { x: 505, y: 635 },
      { x: 575, y: 640 },
      { x: 645, y: 632 },
      { x: 520, y: 695 },
      { x: 590, y: 698 },
    ];
    for (const g of groups) {
      for (let i = 0; i < 4; i++) {
        ctx.beginPath();
        const x0 = g.x + i * 10 + (rng() - 0.5) * 3;
        ctx.moveTo(x0, g.y + (rng() - 0.5) * 4);
        ctx.lineTo(x0 + (rng() - 0.5) * 3, g.y + 36 + (rng() - 0.5) * 5);
        ctx.stroke();
      }
      ctx.beginPath();
      ctx.moveTo(g.x - 5, g.y + 32);
      ctx.lineTo(g.x + 42, g.y + 4);
      ctx.stroke();
    }
    ctx.restore();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Loads all local CC0 Poly Haven 1K textures, HDRI sky, and GLTF prop models.
 */
export async function loadPolyHavenAssets(onStatus) {
  const texLoader = new THREE.TextureLoader();
  const hdrLoader = new HDRLoader();
  const gltfLoader = new GLTFLoader();

  onStatus?.('Loading CC0 Poly Haven HDRI & PBR scans...');

  const [
    envMap,
    wallBaseImg,
    wallNormal,
    wallRough,
    floorPBR,
    rustPBR,
    metalPlatePBR,
    linenPBR,
    cagedLightGltf,
    rustedCanGltf,
    notebookGltf,
  ] = await Promise.all([
    hdrLoader.loadAsync('/assets/polyhaven/hdri/autumn_field_puresky_1k.hdr'),
    loadImage('/assets/polyhaven/textures/concrete_wall_003/diffuse.jpg'),
    loadTexture(texLoader, '/assets/polyhaven/textures/concrete_wall_003/nor_gl.jpg', { repeatX: 2, repeatY: 2 }),
    loadTexture(texLoader, '/assets/polyhaven/textures/concrete_wall_003/rough.jpg', { repeatX: 2, repeatY: 2 }),
    loadPBRSet(texLoader, 'concrete_floor_damaged_01', { repeatX: 2, repeatY: 2.8 }),
    loadPBRSet(texLoader, 'rusty_metal_02', { repeatX: 2, repeatY: 2 }),
    loadPBRSet(texLoader, 'metal_plate', { repeatX: 1.5, repeatY: 1.5 }),
    loadPBRSet(texLoader, 'rough_linen', { repeatX: 3, repeatY: 3 }),
    gltfLoader.loadAsync('/assets/polyhaven/models/caged_hanging_light/caged_hanging_light_1k.gltf'),
    gltfLoader.loadAsync('/assets/polyhaven/models/can_rusted/can_rusted_1k.gltf'),
    gltfLoader.loadAsync('/assets/polyhaven/models/binder_notebook/binder_notebook_1k.gltf'),
  ]);

  envMap.mapping = THREE.EquirectangularReflectionMapping;

  onStatus?.('Compositing peeling institutional prison paint onto scanned concrete...');

  // Create 3 unique wall diffuse maps composited over Poly Haven's real concrete_wall_003 scan
  const leftWallMap = buildHybridPrisonWallMap(wallBaseImg, { seed: 101, addTallyMarks: true, tileX: 2, tileY: 2 });
  const rightWallMap = buildHybridPrisonWallMap(wallBaseImg, { seed: 137, addTallyMarks: false, tileX: 2, tileY: 2 });
  const backWallMap = buildHybridPrisonWallMap(wallBaseImg, { seed: 173, addTallyMarks: false, tileX: 2, tileY: 2 });

  // Ceiling uses raw scanned concrete_wall_003 directly
  const ceilingDiff = await loadTexture(texLoader, '/assets/polyhaven/textures/concrete_wall_003/diffuse.jpg', {
    srgb: true,
    repeatX: 2,
    repeatY: 3,
  });

  // Ensure loaded GLTF meshes cast/receive shadows and have clean PBR material flags
  for (const gltf of [cagedLightGltf, rustedCanGltf, notebookGltf]) {
    gltf.scene.traverse((obj) => {
      if (obj.isMesh) {
        obj.castShadow = true;
        obj.receiveShadow = true;
      }
    });
  }

  return {
    envMap,
    walls: {
      leftMap: leftWallMap,
      rightMap: rightWallMap,
      backMap: backWallMap,
      normalMap: wallNormal,
      roughnessMap: wallRough,
    },
    ceiling: {
      map: ceilingDiff,
      normalMap: wallNormal,
      roughnessMap: wallRough,
    },
    floor: floorPBR,
    rust: rustPBR,
    metalPlate: metalPlatePBR,
    linen: linenPBR,
    models: {
      cagedLight: cagedLightGltf.scene,
      rustedCan: rustedCanGltf.scene,
      notebook: notebookGltf.scene,
    },
  };
}
