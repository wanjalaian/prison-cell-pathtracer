import * as THREE from 'three';
import { FogVolumeMaterial } from 'three-gpu-pathtracer';
import {
  createTarnishedMirrorTextures,
  createDirtyPorcelainTextures,
  createMattressTextures,
  createBrushedSteelTextures,
} from './textures.js';

export const CELL = {
  W: 2.66, // X: -1.33 to +1.33
  H: 2.85, // Y: 0.00 to 2.85
  D: 3.9,  // Z: -1.95 (back) to +1.95 (front bars)
};

function makeBox(w, h, d, material, pos = [0, 0, 0], rot = [0, 0, 0]) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
  mesh.position.set(pos[0], pos[1], pos[2]);
  mesh.rotation.set(rot[0], rot[1], rot[2]);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

function makeCyl(rTop, rBot, h, segs, material, pos = [0, 0, 0], rot = [0, 0, 0]) {
  const mesh = new THREE.Mesh(new THREE.CylinderGeometry(rTop, rBot, h, segs), material);
  mesh.position.set(pos[0], pos[1], pos[2]);
  mesh.rotation.set(rot[0], rot[1], rot[2]);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

/**
 * Wall plane with sub-rectangle UVs [u0..u1, v0..v1] so dado line & cinderblock courses align across window cutouts.
 */
function makeWallPanel(w, h, u0, u1, v0, v1, material) {
  const geo = new THREE.PlaneGeometry(w, h);
  const uv = geo.attributes.uv;
  uv.setXY(0, u0, v1);
  uv.setXY(1, u1, v1);
  uv.setXY(2, u0, v0);
  uv.setXY(3, u1, v0);
  uv.needsUpdate = true;
  const mesh = new THREE.Mesh(geo, material);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

/**
 * Normalizes a loaded GLTF model so its max dimension equals `targetSize` meters,
 * and shifts its pivot so its bottom (or top when anchorTop=true) sits at y = 0.
 */
function fitModelToSize(model, targetSize, { anchorTop = false } = {}) {
  const wrapper = new THREE.Group();
  const clone = model.clone(true);
  clone.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(clone);
  const size = new THREE.Vector3();
  const center = new THREE.Vector3();
  box.getSize(size);
  box.getCenter(center);
  const maxDim = Math.max(size.x, size.y, size.z) || 1;
  const scale = targetSize / maxDim;
  clone.scale.setScalar(scale);
  clone.position.set(
    -center.x * scale,
    anchorTop ? -box.max.y * scale : -box.min.y * scale,
    -center.z * scale
  );
  wrapper.add(clone);
  return { wrapper, scaledSize: size.multiplyScalar(scale) };
}

/**
 * Builds the complete run-down prison cell Three.js scene combining our procedural
 * architectural modeling + specialized textures with CC0 Poly Haven HDRI, scanned PBR maps, and 3D props.
 */
export function buildPrisonCellScene(polyhaven) {
  const scene = new THREE.Scene();

  // CC0 Poly Haven HDRI Sky Environment (rotated so warm afternoon sun shines diagonally through back window)
  scene.environment = polyhaven.envMap;
  scene.background = polyhaven.envMap;
  scene.environmentIntensity = 1.15;
  scene.backgroundIntensity = 1.35;
  scene.environmentRotation.set(0, THREE.MathUtils.degToRad(58), 0);
  scene.backgroundRotation.set(0, THREE.MathUtils.degToRad(58), 0);

  // Specialized procedural PBR textures for mirror, dirty porcelain, brushed stainless steel, and striped mattress
  const mirrorTex = createTarnishedMirrorTextures(555);
  const porcelainTex = createDirtyPorcelainTextures(606);
  const mattressTex = createMattressTextures(707);
  const brushedSteelTex = createBrushedSteelTextures(505);

  // --- Hybrid CC0 Poly Haven + Procedural PBR Materials ---
  const mats = {
    leftWall: new THREE.MeshStandardMaterial({
      map: polyhaven.walls.leftMap,
      roughnessMap: polyhaven.walls.roughnessMap,
      normalMap: polyhaven.walls.normalMap,
      normalScale: new THREE.Vector2(1.05, 1.05),
      roughness: 0.96,
      metalness: 0.02,
    }),
    rightWall: new THREE.MeshStandardMaterial({
      map: polyhaven.walls.rightMap,
      roughnessMap: polyhaven.walls.roughnessMap,
      normalMap: polyhaven.walls.normalMap,
      normalScale: new THREE.Vector2(1.05, 1.05),
      roughness: 0.96,
      metalness: 0.02,
    }),
    backWall: new THREE.MeshStandardMaterial({
      map: polyhaven.walls.backMap,
      roughnessMap: polyhaven.walls.roughnessMap,
      normalMap: polyhaven.walls.normalMap,
      normalScale: new THREE.Vector2(1.05, 1.05),
      roughness: 0.96,
      metalness: 0.02,
    }),
    floor: new THREE.MeshStandardMaterial({
      map: polyhaven.floor.map,
      roughnessMap: polyhaven.floor.roughnessMap,
      normalMap: polyhaven.floor.normalMap,
      normalScale: new THREE.Vector2(1.15, 1.15),
      color: 0x8e887e, // Aged concrete grime tint
      roughness: 0.92,
      metalness: 0.04,
    }),
    ceiling: new THREE.MeshStandardMaterial({
      map: polyhaven.ceiling.map,
      roughnessMap: polyhaven.ceiling.roughnessMap,
      normalMap: polyhaven.ceiling.normalMap,
      normalScale: new THREE.Vector2(0.95, 0.95),
      color: 0x858077,
      roughness: 0.95,
      metalness: 0.02,
    }),
    concreteTrim: new THREE.MeshStandardMaterial({
      map: polyhaven.ceiling.map,
      normalMap: polyhaven.ceiling.normalMap,
      color: 0x767269,
      roughness: 0.92,
      metalness: 0.02,
    }),
    corridorDark: new THREE.MeshStandardMaterial({
      color: 0x242420,
      roughness: 0.94,
      metalness: 0.02,
    }),
    rustIron: new THREE.MeshStandardMaterial({
      map: polyhaven.rust.map,
      roughnessMap: polyhaven.rust.roughnessMap,
      normalMap: polyhaven.rust.normalMap,
      normalScale: new THREE.Vector2(1.1, 1.1),
      color: 0x9b897d,
      roughness: 0.88,
      metalness: 0.65,
    }),
    brushedSteel: new THREE.MeshStandardMaterial({
      map: brushedSteelTex.map,
      roughnessMap: brushedSteelTex.roughnessMap,
      normalMap: brushedSteelTex.normalMap,
      normalScale: new THREE.Vector2(0.45, 0.45),
      color: 0xdce0e2,
      roughness: 0.42,
      metalness: 0.68,
    }),
    corrodedBrass: new THREE.MeshStandardMaterial({
      color: 0x9c8256,
      roughness: 0.42,
      metalness: 0.72,
    }),
    galvanizedPipe: new THREE.MeshStandardMaterial({
      map: brushedSteelTex.map,
      roughnessMap: brushedSteelTex.roughnessMap,
      color: 0xb6b2aa,
      roughness: 0.56,
      metalness: 0.62,
    }),
    mirror: new THREE.MeshStandardMaterial({
      map: mirrorTex.map,
      roughnessMap: mirrorTex.roughnessMap,
      roughness: 1.0,
      metalness: 0.96,
    }),
    porcelain: new THREE.MeshStandardMaterial({
      map: porcelainTex.map,
      roughnessMap: porcelainTex.roughnessMap,
      color: 0xeae5da,
      roughness: 0.36,
      metalness: 0.02,
    }),
    toiletSeat: new THREE.MeshStandardMaterial({
      color: 0x7a756c,
      roughness: 0.42,
      metalness: 0.04,
    }),
    toiletWater: new THREE.MeshStandardMaterial({
      color: 0x3b4036,
      roughness: 0.08,
      metalness: 0.12,
    }),
    mattress: new THREE.MeshStandardMaterial({
      map: mattressTex.map,
      normalMap: mattressTex.normalMap,
      normalScale: new THREE.Vector2(0.75, 0.75),
      roughness: 0.93,
      metalness: 0.0,
    }),
    blanket: new THREE.MeshStandardMaterial({
      map: polyhaven.linen.map,
      roughnessMap: polyhaven.linen.roughnessMap,
      normalMap: polyhaven.linen.normalMap,
      normalScale: new THREE.Vector2(1.2, 1.2),
      color: 0x4c4a43, // Coarse dark institutional wool
      roughness: 0.98,
      metalness: 0.0,
      side: THREE.DoubleSide,
    }),
    linen: new THREE.MeshStandardMaterial({
      map: polyhaven.linen.map,
      roughnessMap: polyhaven.linen.roughnessMap,
      normalMap: polyhaven.linen.normalMap,
      normalScale: new THREE.Vector2(0.95, 0.95),
      color: 0xb9ae96, // Aged stained cotton linen
      roughness: 0.94,
      metalness: 0.0,
      side: THREE.DoubleSide,
    }),
    soap: new THREE.MeshStandardMaterial({
      color: 0xdccbb0,
      roughness: 0.5,
      metalness: 0.0,
    }),
    bookCoverA: new THREE.MeshStandardMaterial({
      color: 0x5c3728,
      roughness: 0.86,
      metalness: 0.0,
    }),
    bookCoverB: new THREE.MeshStandardMaterial({
      color: 0x314348,
      roughness: 0.86,
      metalness: 0.0,
    }),
    bookPages: new THREE.MeshStandardMaterial({
      color: 0xcabca0,
      roughness: 0.92,
      metalness: 0.0,
    }),
    bulbEmissive: new THREE.MeshStandardMaterial({
      color: 0xfff5db,
      emissive: new THREE.Color(0xffbe68),
      emissiveIntensity: 32,
      roughness: 0.25,
      metalness: 0.0,
    }),
  };

  buildArchitecture(scene, mats);
  buildFrontCellBars(scene, mats);
  buildBunkAndShelf(scene, mats, polyhaven.models);
  buildToiletAndSink(scene, mats);
  buildDeskAndStool(scene, mats, polyhaven.models);
  const { bulbLight, bulbMesh } = buildOverheadFixture(scene, mats, polyhaven.models);
  buildFloorDebris(scene, mats);

  // --- Physically-Based Volumetric Dust Shafts (God Rays through Window Bars) ---
  const fogMat = new FogVolumeMaterial({
    color: new THREE.Color(0xeae2d2),
    density: 0.018,
  });
  const fogBox = new THREE.Mesh(
    new THREE.BoxGeometry(CELL.W - 0.06, CELL.H - 0.06, CELL.D - 0.06),
    fogMat
  );
  fogBox.position.set(0, CELL.H / 2, 0);
  fogBox.visible = false; // Toggleable in HUD (off by default for faster convergence)
  scene.add(fogBox);

  // --- Warm Afternoon Sunlight Streaming Diagonally Through High Barred Window ---
  const sunLight = new THREE.DirectionalLight(0xfff0cf, 14.0);
  sunLight.position.set(-3.5, 4.5, -7.2);
  sunLight.target.position.set(0.55, 0.65, 0.15);
  sunLight.castShadow = true;
  sunLight.shadow.mapSize.set(2048, 2048);
  sunLight.shadow.camera.near = 1;
  sunLight.shadow.camera.far = 18;
  sunLight.shadow.camera.left = -3.2;
  sunLight.shadow.camera.right = 3.2;
  sunLight.shadow.camera.top = 3.2;
  sunLight.shadow.camera.bottom = -3.2;
  sunLight.shadow.bias = -0.0004;
  scene.add(sunLight);
  scene.add(sunLight.target);

  // --- Window Sky Portal Light (MIS-sampled soft daylight streaming through high window!) ---
  const windowPortal = new THREE.RectAreaLight(0xdce8f4, 15.0, 1.24, 0.54);
  windowPortal.position.set(0, 2.11, -CELL.D / 2 + 0.05);
  windowPortal.rotation.y = Math.PI; // Shine +Z into the cell
  windowPortal.visibleToCameraRays = false;
  scene.add(windowPortal);

  // --- Subtle Dim Cellblock Corridor Spill Light Behind Front Iron Bars ---
  const corridorFill = new THREE.RectAreaLight(0xcfd4d8, 2.6, 1.45, 2.2);
  corridorFill.position.set(0, 1.45, CELL.D / 2 + 0.55);
  corridorFill.visibleToCameraRays = false;
  scene.add(corridorFill);

  // Subtle fill light for raster preview fallback only
  const hemiLight = new THREE.HemisphereLight(0xb8c2c8, 0x3b352c, 0.55);
  scene.add(hemiLight);

  return {
    scene,
    mats,
    fogBox,
    fogMat,
    lights: {
      sunLight,
      windowPortal,
      corridorFill,
      bulbLight,
      bulbMesh,
      hemiLight,
    },
  };
}

function buildArchitecture(scene, mats) {
  const { W, H, D } = CELL;
  const halfW = W / 2;
  const halfD = D / 2;

  // Floor
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(W + 0.04, D + 0.04), mats.floor);
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  scene.add(floor);

  // Ceiling
  const ceiling = new THREE.Mesh(new THREE.PlaneGeometry(W + 0.04, D + 0.04), mats.ceiling);
  ceiling.rotation.x = Math.PI / 2;
  ceiling.position.y = H;
  ceiling.receiveShadow = true;
  scene.add(ceiling);

  // Left Wall (x = -halfW, facing +X)
  const leftWall = new THREE.Mesh(new THREE.PlaneGeometry(D, H), mats.leftWall);
  leftWall.position.set(-halfW, H / 2, 0);
  leftWall.rotation.y = Math.PI / 2;
  leftWall.receiveShadow = true;
  scene.add(leftWall);

  // Right Wall (x = +halfW, facing -X)
  const rightWall = new THREE.Mesh(new THREE.PlaneGeometry(D, H), mats.rightWall);
  rightWall.position.set(halfW, H / 2, 0);
  rightWall.rotation.y = -Math.PI / 2;
  rightWall.receiveShadow = true;
  scene.add(rightWall);

  // Back Wall (z = -halfD) with real recessed high barred window
  const winW = 1.28;
  const winY0 = 1.82;
  const winY1 = 2.40;
  const winX0 = -winW / 2;
  const winX1 = winW / 2;

  const uLeft = (winX0 + halfW) / W;
  const uRight = (winX1 + halfW) / W;
  const vBot = winY0 / H;
  const vTop = winY1 / H;

  const bwBot = makeWallPanel(W, winY0, 0, 1, 0, vBot, mats.backWall);
  bwBot.position.set(0, winY0 / 2, -halfD);
  scene.add(bwBot);

  const topH = H - winY1;
  const bwTop = makeWallPanel(W, topH, 0, 1, vTop, 1, mats.backWall);
  bwTop.position.set(0, winY1 + topH / 2, -halfD);
  scene.add(bwTop);

  const sideW = halfW - winW / 2;
  const winH = winY1 - winY0;
  const bwLeft = makeWallPanel(sideW, winH, 0, uLeft, vBot, vTop, mats.backWall);
  bwLeft.position.set(-halfW + sideW / 2, winY0 + winH / 2, -halfD);
  scene.add(bwLeft);

  const bwRight = makeWallPanel(sideW, winH, uRight, 1, vBot, vTop, mats.backWall);
  bwRight.position.set(halfW - sideW / 2, winY0 + winH / 2, -halfD);
  scene.add(bwRight);

  // Thick exterior concrete block masonry surrounding window reveal (eliminates any ray leaks)
  const extDepth = 0.34;
  scene.add(makeBox(W + 0.5, winY0 + 0.12, extDepth, mats.concreteTrim, [0, winY0 / 2 - 0.06, -halfD - extDepth / 2 - 0.002]));
  scene.add(makeBox(W + 0.5, topH + 0.24, extDepth, mats.concreteTrim, [0, winY1 + topH / 2 + 0.12, -halfD - extDepth / 2 - 0.002]));
  scene.add(makeBox(sideW + 0.25, winH, extDepth, mats.concreteTrim, [-halfW + sideW / 2 - 0.125, winY0 + winH / 2, -halfD - extDepth / 2 - 0.002]));
  scene.add(makeBox(sideW + 0.25, winH, extDepth, mats.concreteTrim, [halfW - sideW / 2 + 0.125, winY0 + winH / 2, -halfD - extDepth / 2 - 0.002]));

  // Recessed Window Reveal (sill, lintel, jambs)
  scene.add(makeBox(winW + 0.04, 0.03, extDepth + 0.03, mats.concreteTrim, [0, winY0 + 0.008, -halfD - extDepth / 2 + 0.01]));
  scene.add(makeBox(winW + 0.04, 0.03, extDepth, mats.concreteTrim, [0, winY1 - 0.005, -halfD - extDepth / 2]));
  scene.add(makeBox(0.03, winH, extDepth, mats.concreteTrim, [winX0 + 0.005, winY0 + winH / 2, -halfD - extDepth / 2]));
  scene.add(makeBox(0.03, winH, extDepth, mats.concreteTrim, [winX1 - 0.005, winY0 + winH / 2, -halfD - extDepth / 2]));

  // Rusted Iron Window Frame & Bars
  const barZ = -halfD - 0.14;
  const frameT = 0.026;
  scene.add(makeBox(winW, frameT, 0.04, mats.rustIron, [0, winY0 + 0.028, barZ]));
  scene.add(makeBox(winW, frameT, 0.04, mats.rustIron, [0, winY1 - 0.022, barZ]));
  scene.add(makeBox(frameT, winH, 0.04, mats.rustIron, [winX0 + 0.022, winY0 + winH / 2, barZ]));
  scene.add(makeBox(frameT, winH, 0.04, mats.rustIron, [winX1 - 0.022, winY0 + winH / 2, barZ]));
  scene.add(makeBox(winW - 0.03, 0.022, 0.016, mats.rustIron, [0, winY0 + winH * 0.5, barZ]));

  const numBars = 9;
  for (let i = 1; i <= numBars; i++) {
    const bx = winX0 + (winW * i) / (numBars + 1);
    scene.add(makeCyl(0.011, 0.011, winH - 0.03, 10, mats.rustIron, [bx, winY0 + winH / 2, barZ]));
  }

  // Secondary weathered inner window muntin frame behind bars
  const muntinZ = -halfD - 0.24;
  scene.add(makeBox(winW - 0.02, 0.014, 0.018, mats.rustIron, [0, winY0 + winH * 0.5, muntinZ]));
  for (let i = 1; i <= 3; i++) {
    const mx = winX0 + (winW * i) / 4;
    scene.add(makeBox(0.014, winH - 0.02, 0.018, mats.rustIron, [mx, winY0 + winH / 2, muntinZ]));
  }

  // Exterior Concrete Enclosure behind camera (ensures authentic dim corridor reflections in mirror & sink!)
  const corrDepth = 2.0;
  const corrZ = halfD + corrDepth / 2;
  const corrFloor = new THREE.Mesh(new THREE.PlaneGeometry(W + 1.2, corrDepth), mats.corridorDark);
  corrFloor.rotation.x = -Math.PI / 2;
  corrFloor.position.set(0, -0.002, corrZ);
  scene.add(corrFloor);

  const corrCeil = new THREE.Mesh(new THREE.PlaneGeometry(W + 1.2, corrDepth), mats.corridorDark);
  corrCeil.rotation.x = Math.PI / 2;
  corrCeil.position.set(0, H + 0.002, corrZ);
  scene.add(corrCeil);

  const corrBack = new THREE.Mesh(new THREE.PlaneGeometry(W + 1.2, H + 0.1), mats.corridorDark);
  corrBack.rotation.y = Math.PI;
  corrBack.position.set(0, H / 2, halfD + corrDepth);
  scene.add(corrBack);

  const corrL = new THREE.Mesh(new THREE.PlaneGeometry(corrDepth, H + 0.1), mats.corridorDark);
  corrL.rotation.y = Math.PI / 2;
  corrL.position.set(-halfW - 0.55, H / 2, corrZ);
  scene.add(corrL);

  const corrR = new THREE.Mesh(new THREE.PlaneGeometry(corrDepth, H + 0.1), mats.corridorDark);
  corrR.rotation.y = -Math.PI / 2;
  corrR.position.set(halfW + 0.55, H / 2, corrZ);
  scene.add(corrR);

  scene.add(makeBox(0.6, H, 0.08, mats.corridorDark, [-halfW - 0.28, H / 2, halfD + 0.04]));
  scene.add(makeBox(0.6, H, 0.08, mats.corridorDark, [halfW + 0.28, H / 2, halfD + 0.04]));

  // Solid light-tight exterior side/floor/ceiling backing boxes so zero HDRI rays sneak through seams
  scene.add(makeBox(0.08, H + 0.2, D + 0.2, mats.corridorDark, [-halfW - 0.045, H / 2, 0]));
  scene.add(makeBox(0.08, H + 0.2, D + 0.2, mats.corridorDark, [halfW + 0.045, H / 2, 0]));
  scene.add(makeBox(W + 0.3, 0.08, D + 0.3, mats.corridorDark, [0, H + 0.045, 0]));
  scene.add(makeBox(W + 0.3, 0.08, D + 0.3, mats.corridorDark, [0, -0.045, 0]));
}

function buildFrontCellBars(scene, mats) {
  const { W, H, D } = CELL;
  const halfW = W / 2;
  const zBar = D / 2 - 0.08;
  const group = new THREE.Group();

  const wings = [
    { xStart: -halfW, xEnd: -0.78 },
    { xStart: 0.78, xEnd: halfW },
  ];

  for (const wing of wings) {
    const span = wing.xEnd - wing.xStart;
    const midX = (wing.xStart + wing.xEnd) / 2;

    group.add(makeBox(0.055, H, 0.065, mats.rustIron, [wing.xStart + 0.025, H / 2, zBar]));
    group.add(makeBox(0.055, H, 0.065, mats.rustIron, [wing.xEnd - 0.025, H / 2, zBar]));

    for (let i = 1; i <= 3; i++) {
      const bx = wing.xStart + (span * i) / 4;
      group.add(makeCyl(0.015, 0.015, H, 12, mats.rustIron, [bx, H / 2, zBar]));
    }

    for (const hy of [0.35, 1.05, 1.78, 2.48]) {
      group.add(makeBox(span, 0.048, 0.022, mats.rustIron, [midX, hy, zBar]));
    }
  }

  group.add(makeBox(W, 0.07, 0.075, mats.rustIron, [0, H - 0.035, zBar]));
  scene.add(group);
}

function buildBunkAndShelf(scene, mats, models) {
  const bunkGroup = new THREE.Group();

  const xMin = -1.28;
  const xMax = -0.44;
  const zMin = -1.86;
  const zMax = 0.14;
  const bw = xMax - xMin;
  const bl = zMax - zMin;
  const cx = (xMin + xMax) / 2;
  const cz = (zMin + zMax) / 2;
  const postH = 1.84;
  const postT = 0.042;

  for (const [px, pz] of [
    [xMin, zMin],
    [xMax, zMin],
    [xMin, zMax],
    [xMax, zMax],
  ]) {
    bunkGroup.add(makeBox(postT, postH, postT, mats.rustIron, [px, postH / 2, pz]));
    bunkGroup.add(makeBox(0.075, 0.012, 0.075, mats.rustIron, [px, 0.006, pz]));
  }

  for (const fy of [0.42, 1.48]) {
    bunkGroup.add(makeBox(0.032, 0.055, bl, mats.rustIron, [xMin, fy, cz]));
    bunkGroup.add(makeBox(0.032, 0.055, bl, mats.rustIron, [xMax, fy, cz]));
    bunkGroup.add(makeBox(bw, 0.055, 0.032, mats.rustIron, [cx, fy, zMin]));
    bunkGroup.add(makeBox(bw, 0.055, 0.032, mats.rustIron, [cx, fy, zMax]));

    const slats = fy > 1.0 ? 13 : 9;
    for (let i = 1; i < slats; i++) {
      const sz = zMin + (bl * i) / slats;
      bunkGroup.add(makeBox(bw - 0.04, 0.01, 0.022, mats.rustIron, [cx, fy - 0.015, sz]));
    }
    if (fy > 1.0) {
      for (let i = 1; i <= 6; i++) {
        const sx = xMin + (bw * i) / 7;
        bunkGroup.add(makeBox(0.008, 0.008, bl - 0.04, mats.rustIron, [sx, fy - 0.012, cz]));
      }
    }
  }

  bunkGroup.add(makeBox(bw, 0.032, 0.032, mats.rustIron, [cx, postH - 0.02, zMax]));
  bunkGroup.add(makeBox(bw, 0.032, 0.032, mats.rustIron, [cx, postH - 0.02, zMin]));
  bunkGroup.add(makeBox(bw, 0.024, 0.024, mats.rustIron, [cx, 0.86, zMax]));
  for (const ry of [0.76, 1.08, 1.38]) {
    bunkGroup.add(makeBox(bw, 0.022, 0.022, mats.rustIron, [cx, ry, zMin]));
  }

  // Lumpy Worn Institutional Mattress
  const matGeo = new THREE.BoxGeometry(bw - 0.06, 0.165, bl - 0.06, 14, 5, 28);
  const pos = matGeo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i);
    let y = pos.getY(i);
    let z = pos.getZ(i);
    const nx = x / ((bw - 0.06) / 2);
    const nz = z / ((bl - 0.06) / 2);
    const edgeRound = Math.pow(Math.max(Math.abs(nx), Math.abs(nz)), 5);
    y *= 1 - edgeRound * 0.28;
    const sag = Math.exp(-(nx * nx * 1.6 + nz * nz * 1.4)) * -0.022;
    const lump = Math.sin(x * 11 + z * 5) * Math.cos(z * 7.5) * 0.008;
    if (y > 0) y += sag + lump;
    pos.setXYZ(i, x, y, z);
  }
  matGeo.computeVertexNormals();
  const mattress = new THREE.Mesh(matGeo, mats.mattress);
  mattress.position.set(cx, 0.515, cz);
  mattress.castShadow = true;
  mattress.receiveShadow = true;
  bunkGroup.add(mattress);

  // Stained Pillow (Poly Haven rough_linen PBR)
  const pilGeo = new THREE.SphereGeometry(0.26, 24, 16);
  const pPos = pilGeo.attributes.position;
  for (let i = 0; i < pPos.count; i++) {
    let x = pPos.getX(i) * 1.28;
    let y = pPos.getY(i) * 0.34;
    let z = pPos.getZ(i) * 0.85;
    const crease = Math.exp(-(x * x * 14 + z * z * 18)) * -0.022;
    const ripple = Math.sin(x * 16 + z * 12) * 0.006;
    if (y > 0) y += crease + ripple;
    pPos.setXYZ(i, x, y, z);
  }
  pilGeo.computeVertexNormals();
  const pillow = new THREE.Mesh(pilGeo, mats.linen);
  pillow.position.set(cx + 0.02, 0.635, zMin + 0.34);
  pillow.rotation.y = 0.08;
  pillow.castShadow = true;
  pillow.receiveShadow = true;
  bunkGroup.add(pillow);

  // Crumpled Coarse Wool Blanket Draped Across Mattress
  const blkGeo = new THREE.PlaneGeometry(0.86, 0.92, 26, 26);
  blkGeo.rotateX(-Math.PI / 2);
  const bPos = blkGeo.attributes.position;
  for (let i = 0; i < bPos.count; i++) {
    let x = bPos.getX(i);
    let z = bPos.getZ(i);
    let y = 0.032;
    if (x > 0.25) {
      const over = x - 0.25;
      y -= Math.pow(over / 0.18, 1.5) * 0.22;
      x = 0.25 + over * 0.68;
    }
    const fold1 = Math.sin(z * 14 + x * 6) * 0.024;
    const fold2 = Math.cos(x * 18 - z * 9) * 0.015;
    const bunch = Math.exp(-((x + 0.08) ** 2 * 6 + (z - 0.05) ** 2 * 5)) * 0.055;
    y += fold1 + fold2 + bunch;
    bPos.setXYZ(i, x, y, z);
  }
  blkGeo.computeVertexNormals();
  const blanket = new THREE.Mesh(blkGeo, mats.blanket);
  blanket.position.set(cx + 0.08, 0.605, cz + 0.42);
  blanket.castShadow = true;
  blanket.receiveShadow = true;
  bunkGroup.add(blanket);

  scene.add(bunkGroup);

  // --- Wall-Mounted Rusted Steel Shelf (Left Wall Foreground) ---
  const shelfGroup = new THREE.Group();
  const shelfX = -CELL.W / 2;
  const shelfY = 1.18;
  const shelfZ = 0.84;
  const shelfD = 0.26;
  const shelfL = 0.64;

  shelfGroup.add(makeBox(shelfD, 0.022, shelfL, mats.rustIron, [shelfX + shelfD / 2, shelfY, shelfZ]));
  shelfGroup.add(makeBox(0.014, 0.055, shelfL, mats.rustIron, [shelfX + 0.008, shelfY + 0.018, shelfZ]));

  const bracketShape = new THREE.Shape();
  bracketShape.moveTo(0, 0);
  bracketShape.lineTo(0.22, 0);
  bracketShape.lineTo(0, -0.22);
  bracketShape.closePath();
  const bracketGeo = new THREE.ExtrudeGeometry(bracketShape, { depth: 0.014, bevelEnabled: false });
  for (const bz of [shelfZ - 0.23, shelfZ + 0.22]) {
    const br = new THREE.Mesh(bracketGeo, mats.rustIron);
    br.position.set(shelfX + 0.004, shelfY - 0.01, bz);
    br.castShadow = true;
    br.receiveShadow = true;
    shelfGroup.add(br);
  }

  // Battered Tin Mug
  const mugPts = [
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(0.044, 0.0),
    new THREE.Vector2(0.047, 0.105),
    new THREE.Vector2(0.043, 0.108),
    new THREE.Vector2(0.04, 0.008),
    new THREE.Vector2(0.0, 0.008),
  ];
  const mug = new THREE.Mesh(new THREE.LatheGeometry(mugPts, 20), mats.brushedSteel);
  mug.position.set(shelfX + 0.14, shelfY + 0.011, shelfZ + 0.12);
  mug.castShadow = true;
  shelfGroup.add(mug);

  const handleCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0.088, 0.044),
    new THREE.Vector3(0, 0.084, 0.076),
    new THREE.Vector3(0, 0.032, 0.076),
    new THREE.Vector3(0, 0.026, 0.044),
  ]);
  const handle = new THREE.Mesh(new THREE.TubeGeometry(handleCurve, 14, 0.0055, 8, false), mats.brushedSteel);
  handle.position.copy(mug.position);
  handle.rotation.y = 0.65;
  shelfGroup.add(handle);

  // Poly Haven CC0 Rusted Can on the Shelf + another near the bunk foot
  if (models?.rustedCan) {
    const { wrapper: canOnShelf } = fitModelToSize(models.rustedCan, 0.115);
    canOnShelf.position.set(shelfX + 0.13, shelfY + 0.011, shelfZ + 0.25);
    canOnShelf.rotation.y = 1.1;
    shelfGroup.add(canOnShelf);

    const { wrapper: canOnFloor } = fitModelToSize(models.rustedCan, 0.115);
    canOnFloor.position.set(-0.56, 0.042, 0.28);
    canOnFloor.rotation.set(Math.PI / 2, 0.4, 0.9);
    scene.add(canOnFloor);
  }

  // Stacked Worn Paperback Books
  shelfGroup.add(
    makeBox(0.145, 0.032, 0.21, mats.bookCoverA, [shelfX + 0.135, shelfY + 0.027, shelfZ - 0.14], [0, 0.12, 0]),
    makeBox(0.138, 0.026, 0.204, mats.bookPages, [shelfX + 0.137, shelfY + 0.027, shelfZ - 0.14], [0, 0.12, 0]),
    makeBox(0.135, 0.026, 0.195, mats.bookCoverB, [shelfX + 0.13, shelfY + 0.056, shelfZ - 0.12], [0, -0.18, 0]),
    makeBox(0.128, 0.02, 0.189, mats.bookPages, [shelfX + 0.132, shelfY + 0.056, shelfZ - 0.12], [0, -0.18, 0])
  );

  scene.add(shelfGroup);
}

function buildToiletAndSink(scene, mats) {
  const rightX = CELL.W / 2;

  // =========================================================================
  // 1. WEATHED PORCELAIN PRISON TOILET (Back-Right Corner, facing -X)
  // =========================================================================
  const toiletGroup = new THREE.Group();
  const tz = -1.36;
  const bowlX = rightX - 0.42;

  const bowlProfile = [
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(0.145, 0.0),
    new THREE.Vector2(0.15, 0.03),
    new THREE.Vector2(0.115, 0.075),
    new THREE.Vector2(0.105, 0.17),
    new THREE.Vector2(0.148, 0.24),
    new THREE.Vector2(0.188, 0.34),
    new THREE.Vector2(0.198, 0.395),
    new THREE.Vector2(0.188, 0.412),
    new THREE.Vector2(0.158, 0.412),
    new THREE.Vector2(0.146, 0.365),
    new THREE.Vector2(0.11, 0.25),
    new THREE.Vector2(0.068, 0.17),
    new THREE.Vector2(0.0, 0.17),
  ];
  const bowlGeo = new THREE.LatheGeometry(bowlProfile, 30);
  bowlGeo.scale(1.18, 1.0, 0.94);
  const bowlMesh = new THREE.Mesh(bowlGeo, mats.porcelain);
  bowlMesh.position.set(bowlX, 0.0, tz);
  bowlMesh.castShadow = true;
  bowlMesh.receiveShadow = true;
  toiletGroup.add(bowlMesh);

  toiletGroup.add(makeBox(0.24, 0.39, 0.23, mats.porcelain, [bowlX + 0.19, 0.195, tz]));

  // Exposed curved porcelain S-trap horn along the visible side
  const sTrapCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(bowlX - 0.04, 0.22, tz + 0.11),
    new THREE.Vector3(bowlX + 0.05, 0.16, tz + 0.135),
    new THREE.Vector3(bowlX + 0.11, 0.23, tz + 0.135),
    new THREE.Vector3(bowlX + 0.16, 0.15, tz + 0.115),
    new THREE.Vector3(bowlX + 0.15, 0.04, tz + 0.08),
  ]);
  const sTrapMesh = new THREE.Mesh(new THREE.TubeGeometry(sTrapCurve, 22, 0.046, 14, false), mats.porcelain);
  sTrapMesh.castShadow = true;
  sTrapMesh.receiveShadow = true;
  toiletGroup.add(sTrapMesh);

  const waterDisk = new THREE.Mesh(new THREE.CircleGeometry(0.115, 22), mats.toiletWater);
  waterDisk.rotation.x = -Math.PI / 2;
  waterDisk.scale.set(1.15, 0.92, 1);
  waterDisk.position.set(bowlX, 0.22, tz);
  toiletGroup.add(waterDisk);

  const seatGeo = new THREE.TorusGeometry(0.172, 0.024, 14, 30);
  seatGeo.rotateX(Math.PI / 2);
  seatGeo.scale(1.16, 0.55, 0.94);
  const seatMesh = new THREE.Mesh(seatGeo, mats.toiletSeat);
  seatMesh.position.set(bowlX - 0.01, 0.422, tz);
  seatMesh.castShadow = true;
  toiletGroup.add(seatMesh);

  const tankX = rightX - 0.14;
  toiletGroup.add(makeBox(0.21, 0.42, 0.43, mats.porcelain, [tankX, 0.62, tz]));
  toiletGroup.add(makeBox(0.235, 0.036, 0.46, mats.porcelain, [tankX, 0.84, tz]));
  toiletGroup.add(makeCyl(0.016, 0.016, 0.022, 12, mats.brushedSteel, [tankX - 0.02, 0.76, tz + 0.22], [Math.PI / 2, 0, 0]));
  toiletGroup.add(makeBox(0.075, 0.014, 0.012, mats.brushedSteel, [tankX - 0.05, 0.76, tz + 0.235], [0, 0, 0.15]));
  toiletGroup.add(makeCyl(0.01, 0.01, 0.24, 10, mats.galvanizedPipe, [tankX + 0.02, 0.30, tz + 0.16]));
  toiletGroup.add(makeCyl(0.01, 0.01, 0.12, 10, mats.galvanizedPipe, [tankX + 0.08, 0.19, tz + 0.16], [0, 0, Math.PI / 2]));
  toiletGroup.add(makeCyl(0.026, 0.026, 0.01, 12, mats.corrodedBrass, [tankX + 0.02, 0.19, tz + 0.19], [Math.PI / 2, 0, 0]));

  scene.add(toiletGroup);

  // =========================================================================
  // 2. INDUSTRIAL WALL-MOUNTED STAINLESS STEEL SINK + EXPOSED P-TRAP PLUMBING
  // =========================================================================
  const sinkGroup = new THREE.Group();
  const sz = -0.60;
  const sinkY = 0.88;
  const sinkOut = 0.43;
  const sinkW = 0.50;

  sinkGroup.add(makeBox(0.024, 0.18, sinkW, mats.brushedSteel, [rightX - 0.014, sinkY + 0.085, sz]));

  const rimH = 0.032;
  const deckT = 0.06;
  sinkGroup.add(makeBox(0.08, rimH, sinkW, mats.brushedSteel, [rightX - 0.05, sinkY, sz]));
  sinkGroup.add(makeBox(0.055, rimH, sinkW, mats.brushedSteel, [rightX - sinkOut + 0.027, sinkY, sz]));
  sinkGroup.add(makeBox(sinkOut, rimH, deckT, mats.brushedSteel, [rightX - sinkOut / 2, sinkY, sz - sinkW / 2 + deckT / 2]));
  sinkGroup.add(makeBox(sinkOut, rimH, deckT, mats.brushedSteel, [rightX - sinkOut / 2, sinkY, sz + sinkW / 2 - deckT / 2]));

  const basinCX = rightX - sinkOut / 2 - 0.012;
  const basinDepth = 0.15;
  const basinInnerX = sinkOut - 0.135;
  const basinInnerZ = sinkW - deckT * 2;
  sinkGroup.add(makeBox(0.016, basinDepth, basinInnerZ + 0.04, mats.brushedSteel, [rightX - sinkOut + 0.035, sinkY - basinDepth / 2, sz]));
  sinkGroup.add(makeBox(0.016, basinDepth, basinInnerZ + 0.04, mats.brushedSteel, [rightX - 0.082, sinkY - basinDepth / 2, sz]));
  sinkGroup.add(makeBox(basinInnerX + 0.04, basinDepth, 0.016, mats.brushedSteel, [basinCX, sinkY - basinDepth / 2, sz - basinInnerZ / 2 - 0.008]));
  sinkGroup.add(makeBox(basinInnerX + 0.04, basinDepth, 0.016, mats.brushedSteel, [basinCX, sinkY - basinDepth / 2, sz + basinInnerZ / 2 + 0.008]));
  sinkGroup.add(makeBox(basinInnerX + 0.04, 0.018, basinInnerZ + 0.04, mats.brushedSteel, [basinCX, sinkY - basinDepth, sz]));

  const apron = makeCyl(0.14, 0.06, 0.065, 20, mats.brushedSteel, [basinCX, sinkY - basinDepth - 0.035, sz]);
  apron.scale.set(1.1, 1.0, 1.25);
  sinkGroup.add(apron);

  const drain = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.028, 0.006, 16), mats.rustIron);
  drain.position.set(basinCX, sinkY - basinDepth + 0.011, sz);
  sinkGroup.add(drain);

  const faucetX = rightX - 0.055;
  sinkGroup.add(makeBox(0.042, 0.042, 0.21, mats.brushedSteel, [faucetX, sinkY + 0.072, sz]));
  const spoutCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(faucetX - 0.015, sinkY + 0.078, sz),
    new THREE.Vector3(faucetX - 0.09, sinkY + 0.115, sz),
    new THREE.Vector3(faucetX - 0.155, sinkY + 0.095, sz),
    new THREE.Vector3(faucetX - 0.168, sinkY + 0.055, sz),
  ]);
  sinkGroup.add(new THREE.Mesh(new THREE.TubeGeometry(spoutCurve, 16, 0.012, 10, false), mats.brushedSteel));

  for (const hz of [sz - 0.085, sz + 0.085]) {
    sinkGroup.add(makeCyl(0.014, 0.016, 0.04, 10, mats.corrodedBrass, [faucetX - 0.025, sinkY + 0.078, hz], [0, 0, Math.PI / 2]));
    sinkGroup.add(makeBox(0.012, 0.062, 0.012, mats.brushedSteel, [faucetX - 0.048, sinkY + 0.078, hz]));
    sinkGroup.add(makeBox(0.012, 0.012, 0.062, mats.brushedSteel, [faucetX - 0.048, sinkY + 0.078, hz]));
  }

  // Exposed Corroded Galvanized P-Trap Drain Pipe
  const pTrapCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(basinCX, sinkY - basinDepth - 0.055, sz),
    new THREE.Vector3(basinCX, sinkY - 0.34, sz),
    new THREE.Vector3(basinCX + 0.045, sinkY - 0.39, sz),
    new THREE.Vector3(basinCX + 0.10, sinkY - 0.34, sz),
    new THREE.Vector3(basinCX + 0.12, sinkY - 0.26, sz),
    new THREE.Vector3(rightX - 0.01, sinkY - 0.25, sz),
  ]);
  const pTrap = new THREE.Mesh(new THREE.TubeGeometry(pTrapCurve, 28, 0.022, 12, false), mats.galvanizedPipe);
  pTrap.castShadow = true;
  sinkGroup.add(pTrap);

  sinkGroup.add(makeCyl(0.029, 0.029, 0.022, 6, mats.corrodedBrass, [basinCX, sinkY - 0.25, sz]));
  sinkGroup.add(makeCyl(0.042, 0.042, 0.016, 16, mats.rustIron, [rightX - 0.008, sinkY - 0.25, sz], [0, 0, Math.PI / 2]));

  for (const vz of [sz - 0.09, sz + 0.09]) {
    sinkGroup.add(makeCyl(0.009, 0.009, 0.34, 8, mats.galvanizedPipe, [rightX - 0.08, sinkY - 0.17, vz]));
    sinkGroup.add(makeCyl(0.009, 0.009, 0.085, 8, mats.galvanizedPipe, [rightX - 0.04, sinkY - 0.33, vz], [0, 0, Math.PI / 2]));
    sinkGroup.add(makeCyl(0.024, 0.024, 0.008, 12, mats.rustIron, [rightX - 0.095, sinkY - 0.33, vz], [0, 0, Math.PI / 2]));
  }

  // Bar of soap
  const soap = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.02, 0.082), mats.soap);
  soap.position.set(rightX - 0.14, sinkY + 0.025, sz + 0.205);
  soap.rotation.y = 0.22;
  soap.castShadow = true;
  sinkGroup.add(soap);

  scene.add(sinkGroup);

  // =========================================================================
  // 3. TARNISHED REFLECTIVE METAL MIRROR ABOVE SINK
  // =========================================================================
  const mirrorGroup = new THREE.Group();
  const mw = 0.40;
  const mh = 0.56;
  const my = 1.66;
  mirrorGroup.add(makeBox(0.016, mh + 0.024, mw + 0.024, mats.rustIron, [rightX - 0.008, my, sz]));
  const mirrorPlane = new THREE.Mesh(new THREE.PlaneGeometry(mw, mh), mats.mirror);
  mirrorPlane.rotation.y = -Math.PI / 2;
  mirrorPlane.position.set(rightX - 0.017, my, sz);
  mirrorGroup.add(mirrorPlane);
  scene.add(mirrorGroup);

  // =========================================================================
  // 4. HANGING STAINED CLOTH TOWEL ON WALL HOOK
  // =========================================================================
  const towelZ = -0.06;
  const hookY = 1.35;
  scene.add(makeBox(0.012, 0.06, 0.032, mats.rustIron, [rightX - 0.006, hookY, towelZ]));
  scene.add(makeCyl(0.006, 0.006, 0.055, 8, mats.rustIron, [rightX - 0.032, hookY - 0.004, towelZ], [0, 0, Math.PI / 2]));

  const towelGeo = new THREE.PlaneGeometry(0.24, 0.50, 14, 20);
  const tPos = towelGeo.attributes.position;
  for (let i = 0; i < tPos.count; i++) {
    const lx = tPos.getX(i);
    const ly = tPos.getY(i);
    const t = (0.25 - ly) / 0.5;
    const widthScale = 0.16 + Math.pow(t, 0.65) * 0.88;
    const zLocal = lx * widthScale;
    const pleat = Math.sin(lx * 38) * 0.026 * Math.pow(t, 0.7) + Math.cos(lx * 20 + t * 5) * 0.014 * t;
    const bulgeOut = 0.032 + Math.sin(t * Math.PI) * 0.022 + pleat;
    tPos.setXYZ(i, -bulgeOut, ly - 0.24, zLocal);
  }
  towelGeo.computeVertexNormals();
  const towel = new THREE.Mesh(towelGeo, mats.linen);
  towel.position.set(rightX - 0.005, hookY, towelZ);
  towel.castShadow = true;
  towel.receiveShadow = true;
  scene.add(towel);
}

function buildDeskAndStool(scene, mats, models) {
  const rightX = CELL.W / 2;

  const deskGroup = new THREE.Group();
  const deskY = 0.74;
  const deskZ = 0.66;
  const deskD = 0.48;
  const deskL = 0.78;

  deskGroup.add(makeBox(deskD, 0.028, deskL, mats.rustIron, [rightX - deskD / 2, deskY, deskZ]));
  deskGroup.add(makeBox(0.016, 0.068, deskL, mats.rustIron, [rightX - 0.009, deskY + 0.022, deskZ]));

  for (const bz of [deskZ - 0.30, deskZ + 0.30]) {
    deskGroup.add(makeBox(0.022, 0.36, 0.042, mats.rustIron, [rightX - 0.014, deskY - 0.18, bz]));
    deskGroup.add(makeBox(0.46, 0.034, 0.032, mats.rustIron, [rightX - 0.20, deskY - 0.17, bz], [0, 0, -0.76]));
  }

  // Poly Haven CC0 Binder Notebook resting on the bolted steel desk
  if (models?.notebook) {
    const { wrapper: notebook } = fitModelToSize(models.notebook, 0.28);
    notebook.position.set(rightX - 0.24, deskY + 0.015, deskZ - 0.08);
    notebook.rotation.y = -0.35;
    deskGroup.add(notebook);
  }

  scene.add(deskGroup);

  // Bolted Circular Steel Stool
  const stoolGroup = new THREE.Group();
  const sx = rightX - 0.68;
  const sz = 0.66;

  stoolGroup.add(makeBox(0.21, 0.014, 0.21, mats.rustIron, [sx, 0.007, sz]));
  for (const [bx, bz] of [
    [-0.075, -0.075],
    [0.075, -0.075],
    [-0.075, 0.075],
    [0.075, 0.075],
  ]) {
    stoolGroup.add(makeCyl(0.01, 0.01, 0.016, 6, mats.rustIron, [sx + bx, 0.018, sz + bz]));
  }
  stoolGroup.add(makeCyl(0.052, 0.062, 0.035, 16, mats.rustIron, [sx, 0.028, sz]));
  stoolGroup.add(makeCyl(0.034, 0.036, 0.42, 18, mats.rustIron, [sx, 0.23, sz]));
  stoolGroup.add(makeCyl(0.165, 0.16, 0.028, 28, mats.brushedSteel, [sx, 0.452, sz]));
  stoolGroup.add(makeCyl(0.145, 0.145, 0.014, 24, mats.rustIron, [sx, 0.432, sz]));

  scene.add(stoolGroup);
}

function buildOverheadFixture(scene, mats, models) {
  const { W, H } = CELL;
  const fx = 0.0;
  const fz = -0.62;

  // Galvanized Electrical Conduit along Left Wall & Across Ceiling
  const conduitCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-W / 2 + 0.025, H - 0.18, 1.85),
    new THREE.Vector3(-W / 2 + 0.025, H - 0.18, fz),
    new THREE.Vector3(-W / 2 + 0.04, H - 0.05, fz),
    new THREE.Vector3(-W / 2 + 0.18, H - 0.028, fz),
    new THREE.Vector3(fx, H - 0.028, fz),
  ]);
  const conduit = new THREE.Mesh(new THREE.TubeGeometry(conduitCurve, 36, 0.013, 10, false), mats.galvanizedPipe);
  conduit.castShadow = true;
  scene.add(conduit);

  scene.add(makeCyl(0.038, 0.038, 0.035, 14, mats.rustIron, [-W / 2 + 0.02, H - 0.18, fz], [0, 0, Math.PI / 2]));
  scene.add(makeCyl(0.012, 0.012, 0.65, 8, mats.galvanizedPipe, [fx, H - 0.025, fz + 0.34], [Math.PI / 2, 0, 0]));

  // Industrial Caged Pendant Light mounted to ceiling conduit + Poly Haven canopy
  const fixGroup = new THREE.Group();
  fixGroup.position.set(fx, H, fz);
  fixGroup.add(makeCyl(0.072, 0.058, 0.045, 18, mats.rustIron, [0, -0.022, 0]));
  fixGroup.add(makeCyl(0.044, 0.048, 0.07, 16, mats.rustIron, [0, -0.078, 0]));

  // Glowing tungsten bulb
  const bulbMesh = new THREE.Mesh(new THREE.SphereGeometry(0.036, 16, 12), mats.bulbEmissive);
  bulbMesh.scale.set(0.88, 1.32, 0.88);
  bulbMesh.position.set(0, -0.165, 0);
  fixGroup.add(bulbMesh);

  // Protective rusted wire guard cage around bulb
  for (const ry of [-0.125, -0.205]) {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.056, 0.0036, 6, 20), mats.rustIron);
    ring.rotation.x = Math.PI / 2;
    ring.position.set(0, ry, 0);
    fixGroup.add(ring);
  }
  for (let i = 0; i < 6; i++) {
    const ang = (i / 6) * Math.PI * 2;
    const ribCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(Math.cos(ang) * 0.052, -0.10, Math.sin(ang) * 0.052),
      new THREE.Vector3(Math.cos(ang) * 0.058, -0.185, Math.sin(ang) * 0.058),
      new THREE.Vector3(Math.cos(ang) * 0.038, -0.245, Math.sin(ang) * 0.038),
      new THREE.Vector3(0, -0.262, 0),
    ]);
    fixGroup.add(new THREE.Mesh(new THREE.TubeGeometry(ribCurve, 10, 0.0032, 6, false), mats.rustIron));
  }
  scene.add(fixGroup);

  // Unoccluded warm tungsten point light just below wire cage (MIS-sampled cleanly!)
  const bulbLight = new THREE.PointLight(0xffbc70, 9.5, 0, 2.0);
  bulbLight.position.set(fx, H - 0.30, fz);
  scene.add(bulbLight);

  return { bulbLight, bulbMesh };
}

function buildFloorDebris(scene, mats) {
  const debrisSpecs = [
    [-1.22, -1.78, 0.045, 0.014, 0.038, 0.4],
    [-1.16, -1.82, 0.028, 0.011, 0.032, 1.1],
    [-1.24, 0.58, 0.036, 0.012, 0.025, 0.8],
    [-1.19, 1.24, 0.05, 0.015, 0.032, 2.1],
    [-0.52, 0.18, 0.032, 0.01, 0.028, 0.3],
    [1.18, -1.76, 0.04, 0.012, 0.035, 1.6],
    [1.21, 0.15, 0.034, 0.011, 0.026, 0.9],
    [1.14, 1.32, 0.042, 0.014, 0.03, 2.5],
  ];
  for (const [x, z, w, h, d, ry] of debrisSpecs) {
    const chunk = new THREE.Mesh(new THREE.DodecahedronGeometry(w * 0.55, 0), mats.concreteTrim);
    chunk.scale.set(1.2, h / (w * 0.55), d / w);
    chunk.position.set(x, h * 0.45, z);
    chunk.rotation.set(0.2, ry, 0.15);
    chunk.castShadow = true;
    chunk.receiveShadow = true;
    scene.add(chunk);
  }
}
