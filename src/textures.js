import * as THREE from 'three';

// Deterministic Mulberry32 PRNG
function createRng(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Fast 2D value noise with smoothstep interpolation
function createNoise2D(seed, gridSize = 64) {
  const rng = createRng(seed);
  const grid = new Float32Array(gridSize * gridSize);
  for (let i = 0; i < grid.length; i++) grid[i] = rng();

  function sample(x, y) {
    const gx = ((x % gridSize) + gridSize) % gridSize;
    const gy = ((y % gridSize) + gridSize) % gridSize;
    const x0 = Math.floor(gx);
    const y0 = Math.floor(gy);
    const x1 = (x0 + 1) % gridSize;
    const y1 = (y0 + 1) % gridSize;
    const sx = gx - x0;
    const sy = gy - y0;
    const ux = sx * sx * (3 - 2 * sx);
    const uy = sy * sy * (3 - 2 * sy);

    const n00 = grid[y0 * gridSize + x0];
    const n10 = grid[y0 * gridSize + x1];
    const n01 = grid[y1 * gridSize + x0];
    const n11 = grid[y1 * gridSize + x1];

    const nx0 = n00 + (n10 - n00) * ux;
    const nx1 = n01 + (n11 - n01) * ux;
    return nx0 + (nx1 - nx0) * uy;
  }

  function fbm(x, y, octaves = 4) {
    let val = 0;
    let amp = 0.5;
    let freq = 1;
    let norm = 0;
    for (let o = 0; o < octaves; o++) {
      val += sample(x * freq, y * freq) * amp;
      norm += amp;
      amp *= 0.5;
      freq *= 2.02;
    }
    return val / norm;
  }

  return { sample, fbm };
}

function clamp(v, lo = 0, hi = 1) {
  return v < lo ? lo : v > hi ? hi : v;
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function smoothstep(e0, e1, x) {
  const t = clamp((x - e0) / (e1 - e0));
  return t * t * (3 - 2 * t);
}

// Convert a float heightmap [0..1] into a tangent-space RGB normal map canvas
function heightToNormalCanvas(height, w, h, strength = 2.5) {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  const img = ctx.createImageData(w, h);
  const d = img.data;

  for (let y = 0; y < h; y++) {
    const ym = (y - 1 + h) % h;
    const yp = (y + 1) % h;
    for (let x = 0; x < w; x++) {
      const xm = (x - 1 + w) % w;
      const xp = (x + 1) % w;

      const tl = height[ym * w + xm];
      const t = height[ym * w + x];
      const tr = height[ym * w + xp];
      const l = height[y * w + xm];
      const r = height[y * w + xp];
      const bl = height[yp * w + xm];
      const b = height[yp * w + x];
      const br = height[yp * w + xp];

      const dx = (tr + 2 * r + br - (tl + 2 * l + bl)) * strength;
      const dy = (bl + 2 * b + br - (tl + 2 * t + tr)) * strength;
      const dz = 1.0;
      const invLen = 1 / Math.sqrt(dx * dx + dy * dy + dz * dz);

      const idx = (y * w + x) * 4;
      d[idx] = Math.round((-dx * invLen * 0.5 + 0.5) * 255);
      d[idx + 1] = Math.round((dy * invLen * 0.5 + 0.5) * 255);
      d[idx + 2] = Math.round((dz * invLen * 0.5 + 0.5) * 255);
      d[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return canvas;
}

function makeTexture(canvas, { srgb = false, repeatX = 1, repeatY = 1 } = {}) {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Weathered two-tone painted cinderblock/plaster cell wall.
 * Lower dado: faded institutional mint-sage green (#6b8272).
 * Upper wall: peeling dirty cream-gray plaster over concrete block.
 */
export function createWallTextures({ seed = 101, addTallyMarks = false, blocksX = 8, blocksY = 12 } = {}) {
  const size = 512;
  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = size;
  colorCanvas.height = size;
  const cCtx = colorCanvas.getContext('2d');
  const cImg = cCtx.createImageData(size, size);

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = size;
  roughCanvas.height = size;
  const rCtx = roughCanvas.getContext('2d');
  const rImg = rCtx.createImageData(size, size);

  const height = new Float32Array(size * size);
  const n1 = createNoise2D(seed, 64);
  const n2 = createNoise2D(seed + 17, 64);
  const n3 = createNoise2D(seed + 43, 64);

  for (let y = 0; y < size; y++) {
    const v = y / size; // 0 = ceiling top, 1 = floor bottom
    const dadoLine = 0.54 + (n2.fbm(0, v * 3, 2) - 0.5) * 0.004;

    for (let x = 0; x < size; x++) {
      const u = x / size;

      // Cinderblock running-bond mortar lines
      const by = v * blocksY;
      const row = Math.floor(by);
      const fy = by - row;
      const bx = u * blocksX + (row % 2 === 0 ? 0 : 0.5);
      const fx = bx - Math.floor(bx);

      const mortarY = Math.min(fy, 1 - fy);
      const mortarX = Math.min(fx, 1 - fx);
      const mortarMask =
        1 -
        smoothstep(0.025, 0.065, mortarY) * smoothstep(0.018, 0.045, mortarX);

      // Multi-scale concrete roughness & weathering
      const coarse = n1.fbm(u * 6.5, v * 6.5, 4);
      const mid = n2.fbm(u * 18, v * 18, 3);
      const fine = n3.sample(u * 60, v * 60);

      // Peeling paint mask: exposed raw concrete patches
      const peelNoise = n1.fbm(u * 5.2 + 3.1, v * 5.2 + 1.7, 5);
      const peelBias = v > 0.72 ? 0.09 : v < 0.16 ? 0.07 : 0.0;
      const peelVal = peelNoise + (mid - 0.5) * 0.22 + peelBias;
      const isPeeled = smoothstep(0.56, 0.61, peelVal);
      const peelEdge = smoothstep(0.53, 0.565, peelVal) * (1 - smoothstep(0.59, 0.63, peelVal));

      // Vertical water-drip streaks from ceiling & damp baseboard grime
      const streakWave = n2.fbm(u * 26, v * 2.2, 3);
      const topDrip = Math.pow(clamp(1 - v / (0.28 + streakWave * 0.28)), 1.8) * (0.45 + 0.55 * streakWave);
      const cornerEdge = Math.pow(Math.abs(u - 0.5) * 2, 3.0) * 0.35;
      const bottomGrime = Math.pow(smoothstep(0.84, 1.0, v), 1.4) * (0.65 + 0.35 * coarse);
      const baseboardDark = smoothstep(0.955, 0.975, v) * 0.55;

      // Paint base color (upper dirty off-white vs lower institutional mint-sage)
      const inDado = smoothstep(dadoLine - 0.004, dadoLine + 0.004, v);
      let r = lerp(186, 108, inDado);
      let g = lerp(182, 130, inDado);
      let b = lerp(169, 114, inDado);

      // Subtle mottled age variation in paint
      const paintAge = (coarse - 0.5) * 28 + (mid - 0.5) * 14;
      r += paintAge;
      g += paintAge * 0.95;
      b += paintAge * 0.85;

      // Exposed concrete underneath peeled paint
      const concBase = 114 + (coarse - 0.5) * 34 + (fine - 0.5) * 18;
      const concR = concBase * 1.02;
      const concG = concBase * 0.99;
      const concB = concBase * 0.92;

      r = lerp(r, concR, isPeeled);
      g = lerp(g, concG, isPeeled);
      b = lerp(b, concB, isPeeled);

      // Bright dusty lip on curling paint edge
      r += peelEdge * 18;
      g += peelEdge * 17;
      b += peelEdge * 14;

      // Darken mortar joints slightly
      const mortarDark = 1 - mortarMask * 0.28;
      r *= mortarDark;
      g *= mortarDark;
      b *= mortarDark;

      // Water stains, ceiling seepage, corner mildew, baseboard grime
      const stain = clamp(topDrip * 0.65 + cornerEdge * 0.45 + bottomGrime * 0.6 + baseboardDark);
      r = lerp(r, 46, stain * 0.72);
      g = lerp(g, 43, stain * 0.74);
      b = lerp(b, 36, stain * 0.76);

      // Fine grit
      const grain = (fine - 0.5) * 10;
      const idx = (y * size + x) * 4;
      cImg.data[idx] = clamp(Math.round(r + grain), 0, 255);
      cImg.data[idx + 1] = clamp(Math.round(g + grain), 0, 255);
      cImg.data[idx + 2] = clamp(Math.round(b + grain), 0, 255);
      cImg.data[idx + 3] = 255;

      // Roughness: paint ~0.78, peeled concrete ~0.94, damp streaks slightly smoother (~0.56)
      let rough = lerp(0.78, 0.94, isPeeled);
      rough = lerp(rough, 0.56, topDrip * 0.55);
      rough = clamp(rough + (mid - 0.5) * 0.14 + mortarMask * 0.08, 0.35, 0.98);
      const rVal = Math.round(rough * 255);
      rImg.data[idx] = rVal;
      rImg.data[idx + 1] = rVal;
      rImg.data[idx + 2] = rVal;
      rImg.data[idx + 3] = 255;

      // Heightmap: cinderblock relief + paint layer thickness + fine pitting
      let h = 0.62 - mortarMask * 0.28;
      h -= isPeeled * 0.16;
      h += peelEdge * 0.09;
      h += (mid - 0.5) * 0.1 + (fine - 0.5) * 0.05;
      height[y * size + x] = clamp(h);
    }
  }

  cCtx.putImageData(cImg, 0, 0);
  rCtx.putImageData(rImg, 0, 0);

  // Optional scratched white prison tally marks near the bunk
  if (addTallyMarks) {
    cCtx.save();
    cCtx.strokeStyle = 'rgba(225, 222, 210, 0.52)';
    cCtx.lineWidth = 1.4;
    cCtx.lineCap = 'round';
    const rng = createRng(seed + 999);
    const groups = [
      { x: 255, y: 315 },
      { x: 292, y: 318 },
      { x: 328, y: 313 },
      { x: 262, y: 344 },
      { x: 298, y: 346 },
    ];
    for (const g of groups) {
      for (let i = 0; i < 4; i++) {
        cCtx.beginPath();
        const x0 = g.x + i * 5.2 + (rng() - 0.5) * 1.4;
        cCtx.moveTo(x0, g.y + (rng() - 0.5) * 2);
        cCtx.lineTo(x0 + (rng() - 0.5) * 1.8, g.y + 18 + (rng() - 0.5) * 2.5);
        cCtx.stroke();
      }
      cCtx.beginPath();
      cCtx.moveTo(g.x - 3, g.y + 16);
      cCtx.lineTo(g.x + 21, g.y + 2);
      cCtx.stroke();
    }
    cCtx.restore();
  }

  const normalCanvas = heightToNormalCanvas(height, size, size, 3.0);

  return {
    map: makeTexture(colorCanvas, { srgb: true }),
    roughnessMap: makeTexture(roughCanvas),
    normalMap: makeTexture(normalCanvas),
  };
}

/**
 * Stained, cracked poured concrete floor with edge dust and damp patches.
 */
export function createFloorTextures(seed = 202) {
  const size = 512;
  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = size;
  colorCanvas.height = size;
  const cCtx = colorCanvas.getContext('2d');
  const cImg = cCtx.createImageData(size, size);

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = size;
  roughCanvas.height = size;
  const rCtx = roughCanvas.getContext('2d');
  const rImg = rCtx.createImageData(size, size);

  const height = new Float32Array(size * size);
  const n1 = createNoise2D(seed, 64);
  const n2 = createNoise2D(seed + 29, 64);
  const n3 = createNoise2D(seed + 61, 64);

  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;

      const coarse = n1.fbm(u * 5.5, v * 5.5, 4);
      const mid = n2.fbm(u * 16, v * 16, 4);
      const fine = n3.sample(u * 64, v * 64);

      // Edge dirt & corner grime around cell perimeter
      const edgeX = Math.pow(Math.abs(u - 0.5) * 2, 2.8);
      const edgeY = Math.pow(Math.abs(v - 0.5) * 2, 2.8);
      const edgeDirt = clamp(Math.max(edgeX, edgeY) * (0.65 + 0.35 * coarse));

      // Damp dark puddles near toilet/back-right & under bunk
      const dampNoise = smoothstep(0.62, 0.78, n2.fbm(u * 4 + 1.2, v * 4 + 2.4, 3));

      // Concrete slab seam lines
      const seamX = Math.abs(u - 0.5) < 0.004 ? 1 : 0;
      const seamY = Math.abs(v - 0.52) < 0.004 ? 1 : 0;
      const seam = Math.max(seamX, seamY);

      // Crack ridge using abs(noise - 0.5)
      const crackField = Math.abs(n1.fbm(u * 7.5 + 4, v * 7.5 + 2, 4) - 0.5);
      const crack = 1 - smoothstep(0.004, 0.016, crackField);

      let base = 118 + (coarse - 0.5) * 44 + (mid - 0.5) * 22 + (fine - 0.5) * 14;
      let r = base * 1.03;
      let g = base * 0.99;
      let b = base * 0.91;

      // Brownish dust/rust along edges
      r = lerp(r, 64, edgeDirt * 0.72);
      g = lerp(g, 54, edgeDirt * 0.76);
      b = lerp(b, 42, edgeDirt * 0.8);

      // Damp stain darkening
      r *= 1 - dampNoise * 0.32;
      g *= 1 - dampNoise * 0.34;
      b *= 1 - dampNoise * 0.32;

      // Cracks & seams
      const darkLine = clamp(crack * 0.55 + seam * 0.45);
      r *= 1 - darkLine;
      g *= 1 - darkLine;
      b *= 1 - darkLine;

      const idx = (y * size + x) * 4;
      cImg.data[idx] = clamp(Math.round(r), 0, 255);
      cImg.data[idx + 1] = clamp(Math.round(g), 0, 255);
      cImg.data[idx + 2] = clamp(Math.round(b), 0, 255);
      cImg.data[idx + 3] = 255;

      // Worn glossy concrete traffic path in middle, rough dust at edges, slicker on damp stains
      let rough = 0.76 + (mid - 0.5) * 0.24 + edgeDirt * 0.18 - dampNoise * 0.32;
      rough = clamp(rough, 0.34, 0.96);
      const rVal = Math.round(rough * 255);
      rImg.data[idx] = rVal;
      rImg.data[idx + 1] = rVal;
      rImg.data[idx + 2] = rVal;
      rImg.data[idx + 3] = 255;

      height[y * size + x] = clamp(
        0.55 + (mid - 0.5) * 0.16 + (fine - 0.5) * 0.08 - crack * 0.32 - seam * 0.25
      );
    }
  }

  cCtx.putImageData(cImg, 0, 0);
  rCtx.putImageData(rImg, 0, 0);
  const normalCanvas = heightToNormalCanvas(height, size, size, 2.8);

  return {
    map: makeTexture(colorCanvas, { srgb: true }),
    roughnessMap: makeTexture(roughCanvas),
    normalMap: makeTexture(normalCanvas),
  };
}

/**
 * Raw poured concrete ceiling with formwork joints and damp edge stains.
 */
export function createCeilingTextures(seed = 303) {
  const size = 512;
  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = size;
  colorCanvas.height = size;
  const cCtx = colorCanvas.getContext('2d');
  const cImg = cCtx.createImageData(size, size);

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = size;
  roughCanvas.height = size;
  const rCtx = roughCanvas.getContext('2d');
  const rImg = rCtx.createImageData(size, size);

  const height = new Float32Array(size * size);
  const n1 = createNoise2D(seed, 64);
  const n2 = createNoise2D(seed + 19, 64);

  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const coarse = n1.fbm(u * 6, v * 6, 4);
      const fine = n2.fbm(u * 26, v * 26, 3);
      const boardSeam = (v * 8) % 1 < 0.025 ? 1 : 0;
      const edge = Math.pow(Math.max(Math.abs(u - 0.5), Math.abs(v - 0.5)) * 2, 2.6);

      let base = 132 + (coarse - 0.5) * 44 + (fine - 0.5) * 20;
      let r = base * 1.0;
      let g = base * 0.98;
      let b = base * 0.92;

      r = lerp(r, 54, edge * 0.65);
      g = lerp(g, 50, edge * 0.67);
      b = lerp(b, 44, edge * 0.68);
      r *= 1 - boardSeam * 0.25;
      g *= 1 - boardSeam * 0.25;
      b *= 1 - boardSeam * 0.25;

      const idx = (y * size + x) * 4;
      cImg.data[idx] = clamp(Math.round(r), 0, 255);
      cImg.data[idx + 1] = clamp(Math.round(g), 0, 255);
      cImg.data[idx + 2] = clamp(Math.round(b), 0, 255);
      cImg.data[idx + 3] = 255;

      const rv = Math.round(clamp(0.84 + (fine - 0.5) * 0.16, 0.6, 0.98) * 255);
      rImg.data[idx] = rv;
      rImg.data[idx + 1] = rv;
      rImg.data[idx + 2] = rv;
      rImg.data[idx + 3] = 255;

      height[y * size + x] = clamp(0.5 + (fine - 0.5) * 0.18 - boardSeam * 0.2);
    }
  }
  cCtx.putImageData(cImg, 0, 0);
  rCtx.putImageData(rImg, 0, 0);
  return {
    map: makeTexture(colorCanvas, { srgb: true }),
    roughnessMap: makeTexture(roughCanvas),
    normalMap: makeTexture(heightToNormalCanvas(height, size, size, 2.2)),
  };
}

/**
 * Heavily rusted dark iron / corroded steel for bunk bed, cell bars, desk, shelf brackets.
 */
export function createRustIronTextures(seed = 404) {
  const size = 512;
  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = size;
  colorCanvas.height = size;
  const cCtx = colorCanvas.getContext('2d');
  const cImg = cCtx.createImageData(size, size);

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = size;
  roughCanvas.height = size;
  const rCtx = roughCanvas.getContext('2d');
  const rImg = rCtx.createImageData(size, size);

  const metalCanvas = document.createElement('canvas');
  metalCanvas.width = size;
  metalCanvas.height = size;
  const mCtx = metalCanvas.getContext('2d');
  const mImg = mCtx.createImageData(size, size);

  const height = new Float32Array(size * size);
  const n1 = createNoise2D(seed, 64);
  const n2 = createNoise2D(seed + 37, 64);

  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const rustField = n1.fbm(u * 8, v * 8, 5);
      const pit = n2.fbm(u * 28, v * 28, 3);
      const rust = smoothstep(0.42, 0.64, rustField + (pit - 0.5) * 0.18);
      const brightRust = smoothstep(0.64, 0.82, rustField + (pit - 0.5) * 0.2);

      // Base dark oxidized iron
      let r = 50 + (pit - 0.5) * 18;
      let g = 46 + (pit - 0.5) * 16;
      let b = 44 + (pit - 0.5) * 16;

      // Deep brown rust
      r = lerp(r, 98, rust);
      g = lerp(g, 46, rust);
      b = lerp(b, 26, rust);

      // Orange-ochre active rust crusts
      r = lerp(r, 146, brightRust);
      g = lerp(g, 68, brightRust);
      b = lerp(b, 30, brightRust);

      const idx = (y * size + x) * 4;
      cImg.data[idx] = clamp(Math.round(r), 0, 255);
      cImg.data[idx + 1] = clamp(Math.round(g), 0, 255);
      cImg.data[idx + 2] = clamp(Math.round(b), 0, 255);
      cImg.data[idx + 3] = 255;

      const rough = clamp(lerp(0.44, 0.92, rust) + (pit - 0.5) * 0.14, 0.28, 0.98);
      const rv = Math.round(rough * 255);
      rImg.data[idx] = rv;
      rImg.data[idx + 1] = rv;
      rImg.data[idx + 2] = rv;
      rImg.data[idx + 3] = 255;

      const metal = clamp(lerp(0.86, 0.12, rust), 0.05, 0.95);
      const mv = Math.round(metal * 255);
      mImg.data[idx] = mv;
      mImg.data[idx + 1] = mv;
      mImg.data[idx + 2] = mv;
      mImg.data[idx + 3] = 255;

      height[y * size + x] = clamp(0.5 + rust * 0.2 + (pit - 0.5) * 0.22);
    }
  }

  cCtx.putImageData(cImg, 0, 0);
  rCtx.putImageData(rImg, 0, 0);
  mCtx.putImageData(mImg, 0, 0);

  return {
    map: makeTexture(colorCanvas, { srgb: true }),
    roughnessMap: makeTexture(roughCanvas),
    metalnessMap: makeTexture(metalCanvas),
    normalMap: makeTexture(heightToNormalCanvas(height, size, size, 2.6)),
  };
}

/**
 * Weathered brushed stainless steel for the prison sink, pipes, stool seat, and mug.
 */
export function createBrushedSteelTextures(seed = 505) {
  const size = 512;
  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = size;
  colorCanvas.height = size;
  const cCtx = colorCanvas.getContext('2d');
  const cImg = cCtx.createImageData(size, size);

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = size;
  roughCanvas.height = size;
  const rCtx = roughCanvas.getContext('2d');
  const rImg = rCtx.createImageData(size, size);

  const height = new Float32Array(size * size);
  const n1 = createNoise2D(seed, 64);
  const n2 = createNoise2D(seed + 13, 64);

  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const brush = n1.fbm(u * 4, v * 48, 3);
      const smudge = n2.fbm(u * 9, v * 9, 4);
      const waterSpot = smoothstep(0.66, 0.8, smudge);

      let base = 178 + (brush - 0.5) * 26 - waterSpot * 38;
      let r = base * 1.0;
      let g = base * 0.99;
      let b = base * 0.96;

      // Subtle mineral rust speck
      const rustSpeck = smoothstep(0.76, 0.86, n2.fbm(u * 14 + 2, v * 14 + 5, 3));
      r = lerp(r, 118, rustSpeck * 0.65);
      g = lerp(g, 84, rustSpeck * 0.65);
      b = lerp(b, 58, rustSpeck * 0.65);

      const idx = (y * size + x) * 4;
      cImg.data[idx] = clamp(Math.round(r), 0, 255);
      cImg.data[idx + 1] = clamp(Math.round(g), 0, 255);
      cImg.data[idx + 2] = clamp(Math.round(b), 0, 255);
      cImg.data[idx + 3] = 255;

      const rough = clamp(0.28 + (brush - 0.5) * 0.14 + waterSpot * 0.34 + rustSpeck * 0.35, 0.16, 0.85);
      const rv = Math.round(rough * 255);
      rImg.data[idx] = rv;
      rImg.data[idx + 1] = rv;
      rImg.data[idx + 2] = rv;
      rImg.data[idx + 3] = 255;

      height[y * size + x] = clamp(0.5 + (brush - 0.5) * 0.16);
    }
  }
  cCtx.putImageData(cImg, 0, 0);
  rCtx.putImageData(rImg, 0, 0);
  return {
    map: makeTexture(colorCanvas, { srgb: true }),
    roughnessMap: makeTexture(roughCanvas),
    normalMap: makeTexture(heightToNormalCanvas(height, size, size, 1.2)),
  };
}

/**
 * Tarnished metal prison mirror (shiny reflective center, oxidized cloudy borders).
 */
export function createTarnishedMirrorTextures(seed = 555) {
  const size = 256;
  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = size;
  colorCanvas.height = size;
  const cCtx = colorCanvas.getContext('2d');
  const cImg = cCtx.createImageData(size, size);

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = size;
  roughCanvas.height = size;
  const rCtx = roughCanvas.getContext('2d');
  const rImg = rCtx.createImageData(size, size);

  const n1 = createNoise2D(seed, 32);

  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const edge = Math.max(Math.abs(u - 0.5), Math.abs(v - 0.5)) * 2;
      const noise = n1.fbm(u * 8, v * 8, 4);
      const tarnish = smoothstep(0.65, 1.0, edge + (noise - 0.5) * 0.38);
      const smudge = smoothstep(0.58, 0.82, n1.fbm(u * 5 + 3, v * 5 + 1, 3)) * 0.3;

      const idx = (y * size + x) * 4;
      const c = lerp(218, 92, tarnish);
      cImg.data[idx] = Math.round(c);
      cImg.data[idx + 1] = Math.round(c * 0.99);
      cImg.data[idx + 2] = Math.round(c * 0.94);
      cImg.data[idx + 3] = 255;

      const rough = clamp(0.04 + smudge * 0.28 + tarnish * 0.62, 0.03, 0.82);
      const rv = Math.round(rough * 255);
      rImg.data[idx] = rv;
      rImg.data[idx + 1] = rv;
      rImg.data[idx + 2] = rv;
      rImg.data[idx + 3] = 255;
    }
  }
  cCtx.putImageData(cImg, 0, 0);
  rCtx.putImageData(rImg, 0, 0);
  return {
    map: makeTexture(colorCanvas, { srgb: true }),
    roughnessMap: makeTexture(roughCanvas),
  };
}

/**
 * Grimy aged porcelain for the prison toilet.
 */
export function createDirtyPorcelainTextures(seed = 606) {
  const size = 512;
  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = size;
  colorCanvas.height = size;
  const cCtx = colorCanvas.getContext('2d');
  const cImg = cCtx.createImageData(size, size);

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = size;
  roughCanvas.height = size;
  const rCtx = roughCanvas.getContext('2d');
  const rImg = rCtx.createImageData(size, size);

  const n1 = createNoise2D(seed, 64);
  const n2 = createNoise2D(seed + 23, 64);

  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const drip = n1.fbm(u * 14, v * 3.5, 4);
      const blotch = n2.fbm(u * 9, v * 9, 4);
      const baseGrime = smoothstep(0.68, 1.0, v) * (0.55 + 0.45 * blotch);
      const rustStreak = smoothstep(0.62, 0.8, drip) * smoothstep(0.15, 0.75, v) * 0.55;
      const grime = clamp(baseGrime + rustStreak);

      let r = lerp(212, 92, grime);
      let g = lerp(208, 76, grime);
      let b = lerp(196, 56, grime);

      const idx = (y * size + x) * 4;
      cImg.data[idx] = clamp(Math.round(r), 0, 255);
      cImg.data[idx + 1] = clamp(Math.round(g), 0, 255);
      cImg.data[idx + 2] = clamp(Math.round(b), 0, 255);
      cImg.data[idx + 3] = 255;

      const rough = clamp(0.14 + grime * 0.56 + (blotch - 0.5) * 0.08, 0.1, 0.82);
      const rv = Math.round(rough * 255);
      rImg.data[idx] = rv;
      rImg.data[idx + 1] = rv;
      rImg.data[idx + 2] = rv;
      rImg.data[idx + 3] = 255;
    }
  }
  cCtx.putImageData(cImg, 0, 0);
  rCtx.putImageData(rImg, 0, 0);
  return {
    map: makeTexture(colorCanvas, { srgb: true }),
    roughnessMap: makeTexture(roughCanvas),
  };
}

/**
 * Worn striped institutional mattress ticking.
 */
export function createMattressTextures(seed = 707) {
  const size = 512;
  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = size;
  colorCanvas.height = size;
  const cCtx = colorCanvas.getContext('2d');
  const cImg = cCtx.createImageData(size, size);

  const height = new Float32Array(size * size);
  const n1 = createNoise2D(seed, 64);
  const n2 = createNoise2D(seed + 11, 64);

  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const stripePos = (u * 26) % 1;
      const isStripe = stripePos < 0.22 || (stripePos > 0.3 && stripePos < 0.42) ? 1 : 0;
      const stain = smoothstep(0.52, 0.78, n1.fbm(u * 4.5, v * 4.5, 4));
      const weave = ((x % 3 === 0 ? 1 : 0) + (y % 3 === 0 ? 1 : 0)) * 0.04;
      const wrinkle = n2.fbm(u * 12, v * 12, 3);

      let r = lerp(158, 92, isStripe);
      let g = lerp(157, 102, isStripe);
      let b = lerp(148, 112, isStripe);

      // Aged brownish/grayed staining
      r = lerp(r, 98, stain * 0.55);
      g = lerp(g, 92, stain * 0.58);
      b = lerp(b, 80, stain * 0.62);

      const idx = (y * size + x) * 4;
      cImg.data[idx] = clamp(Math.round(r + (wrinkle - 0.5) * 14), 0, 255);
      cImg.data[idx + 1] = clamp(Math.round(g + (wrinkle - 0.5) * 14), 0, 255);
      cImg.data[idx + 2] = clamp(Math.round(b + (wrinkle - 0.5) * 14), 0, 255);
      cImg.data[idx + 3] = 255;

      height[y * size + x] = clamp(0.5 + weave + (wrinkle - 0.5) * 0.22);
    }
  }
  cCtx.putImageData(cImg, 0, 0);
  return {
    map: makeTexture(colorCanvas, { srgb: true, repeatX: 1, repeatY: 2 }),
    normalMap: makeTexture(heightToNormalCanvas(height, size, size, 1.8), { repeatX: 1, repeatY: 2 }),
  };
}

/**
 * Coarse dark grey/olive wool prison blanket texture.
 */
export function createWoolBlanketTextures(seed = 808) {
  const size = 256;
  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = size;
  colorCanvas.height = size;
  const cCtx = colorCanvas.getContext('2d');
  const cImg = cCtx.createImageData(size, size);

  const height = new Float32Array(size * size);
  const n1 = createNoise2D(seed, 32);

  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const fiber = n1.fbm(u * 28, v * 28, 3);
      const cross = ((x + y) % 4 === 0 ? 0.08 : 0) + ((x - y + size) % 4 === 0 ? 0.05 : 0);
      const mottling = n1.fbm(u * 6, v * 6, 3);

      const base = 76 + (mottling - 0.5) * 24 + (fiber - 0.5) * 16;
      const idx = (y * size + x) * 4;
      cImg.data[idx] = clamp(Math.round(base * 1.02), 0, 255);
      cImg.data[idx + 1] = clamp(Math.round(base * 1.0), 0, 255);
      cImg.data[idx + 2] = clamp(Math.round(base * 0.94), 0, 255);
      cImg.data[idx + 3] = 255;

      height[y * size + x] = clamp(0.45 + cross + (fiber - 0.5) * 0.25);
    }
  }
  cCtx.putImageData(cImg, 0, 0);
  return {
    map: makeTexture(colorCanvas, { srgb: true, repeatX: 3, repeatY: 3 }),
    normalMap: makeTexture(heightToNormalCanvas(height, size, size, 2.0), { repeatX: 3, repeatY: 3 }),
  };
}

/**
 * Stained faded cotton linen for the pillow and hanging towel.
 */
export function createLinenTextures(seed = 909) {
  const size = 256;
  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = size;
  colorCanvas.height = size;
  const cCtx = colorCanvas.getContext('2d');
  const cImg = cCtx.createImageData(size, size);

  const height = new Float32Array(size * size);
  const n1 = createNoise2D(seed, 32);

  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const stain = n1.fbm(u * 5, v * 5, 4);
      const weave = (x % 2 === 0 ? 0.04 : 0) + (y % 2 === 0 ? 0.04 : 0);
      const r = lerp(178, 128, smoothstep(0.45, 0.78, stain));
      const g = lerp(169, 118, smoothstep(0.45, 0.78, stain));
      const b = lerp(148, 98, smoothstep(0.45, 0.78, stain));

      const idx = (y * size + x) * 4;
      cImg.data[idx] = clamp(Math.round(r), 0, 255);
      cImg.data[idx + 1] = clamp(Math.round(g), 0, 255);
      cImg.data[idx + 2] = clamp(Math.round(b), 0, 255);
      cImg.data[idx + 3] = 255;

      height[y * size + x] = clamp(0.5 + weave + (stain - 0.5) * 0.12);
    }
  }
  cCtx.putImageData(cImg, 0, 0);
  return {
    map: makeTexture(colorCanvas, { srgb: true, repeatX: 2, repeatY: 2 }),
    normalMap: makeTexture(heightToNormalCanvas(height, size, size, 1.4), { repeatX: 2, repeatY: 2 }),
  };
}
