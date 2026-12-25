// 花園主題的模型：草皮、樹籬、石板、石頭、蘋果、樹、花、蝴蝶
// 全部用程式產生，不需要下載模型或圖片。每種東西先合併成一個形狀，再用 InstancedMesh 一次畫很多個
import * as THREE from 'three';
import { mulberry32 } from '../random.js';

const COLOR = new THREE.Color();
const at = (x = 0, y = 0, z = 0, { r = [0, 0, 0], s = 1 } = {}) => {
  const scale = Array.isArray(s) ? s : [s, s, s];
  return new THREE.Matrix4().compose(
    new THREE.Vector3(x, y, z),
    new THREE.Quaternion().setFromEuler(new THREE.Euler(...r)),
    new THREE.Vector3(...scale),
  );
};

// 把好幾個形狀合併成一個，每個形狀各有顏色。parts：[形狀, 顏色, 位置]
export function merge(parts) {
  const list = parts.map(([geometry, color, matrix]) => {
    const g = geometry.index ? geometry.toNonIndexed() : geometry.clone();
    if (matrix) g.applyMatrix4(matrix);
    return [g, COLOR.set(color).toArray()];
  });
  const total = list.reduce((n, [g]) => n + g.attributes.position.count, 0);
  const position = new Float32Array(total * 3);
  const normal = new Float32Array(total * 3);
  const color = new Float32Array(total * 3);
  let offset = 0;
  for (const [g, rgb] of list) {
    position.set(g.attributes.position.array, offset * 3);
    normal.set(g.attributes.normal.array, offset * 3);
    for (let i = 0; i < g.attributes.position.count; i++) color.set(rgb, (offset + i) * 3);
    offset += g.attributes.position.count;
    g.dispose();
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(position, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(normal, 3));
  out.setAttribute('color', new THREE.BufferAttribute(color, 3));
  return out;
}

// 不規則的圓球：樹葉、樹籬、石頭都用它
function lump(radius, detail, rough, seed) {
  const g = new THREE.IcosahedronGeometry(radius, detail);
  const p = g.attributes.position;
  const v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    // 用位置算起伏，同一個頂點在每個三角形裡都得到一樣的值，表面才不會裂開
    const k = 1 + rough * Math.sin(v.x * 7.3 / radius + seed) * Math.cos(v.y * 5.9 / radius + seed * 2) * Math.sin(v.z * 6.7 / radius - seed);
    p.setXYZ(i, v.x * k, v.y * k, v.z * k);
  }
  g.computeVertexNormals();
  return g;
}

const ball = (r, w = 12, h = 9) => new THREE.SphereGeometry(r, w, h);
const rod = (a, b, h, n = 7) => new THREE.CylinderGeometry(a, b, h, n);

// 蘋果：食物
export function appleGeometry() {
  const fruit = new THREE.SphereGeometry(0.36, 24, 18);
  const p = fruit.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const r = Math.hypot(x, z) / 0.36;
    // 上下往內凹，肩膀比底部寬
    p.setXYZ(i, x * (1.05 + y * 0.35), y * 0.95 - Math.sign(y) * 0.13 * Math.exp(-r * r * 14), z * (1.05 + y * 0.35));
  }
  fruit.computeVertexNormals();
  const leaf = ball(0.13, 10, 6);
  return merge([
    [fruit, '#e0282e'],
    [rod(0.022, 0.03, 0.2, 6), '#6b4423', at(0.01, 0.34, 0, { r: [0, 0, -0.2] })],
    [leaf, '#57b04a', at(0.13, 0.39, 0, { r: [0.2, 0.4, 0.45], s: [1, 0.25, 0.55] })],
  ]);
}

// 障礙物三種：長青苔的石頭、樹樁、開花的小樹叢。底部在 y = 0，大小約一格
export function obstacleGeometries() {
  const mushroom = (x, z, s) => [
    [rod(0.05, 0.07, 0.2, 7), '#fff4df', at(x, 0.1 * s, z, { s })],
    [new THREE.SphereGeometry(0.15, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2), '#e2483d', at(x, 0.17 * s, z, { s })],
    [ball(0.03, 6, 5), '#fff8ea', at(x + 0.06 * s, 0.29 * s, z + 0.05 * s, { s })],
    [ball(0.026, 6, 5), '#fff8ea', at(x - 0.07 * s, 0.27 * s, z + 0.02 * s, { s })],
  ];
  const rock = merge([
    [lump(0.42, 2, 0.16, 1.3), '#9aa3a6', at(-0.02, 0.27, -0.03, { s: [1.02, 0.86, 0.98] })],
    [lump(0.24, 2, 0.16, 4.1), '#b4bbbb', at(0.26, 0.14, 0.24)],
    [lump(0.26, 1, 0.1, 2.2), '#6fa84f', at(-0.08, 0.52, -0.05, { s: [1.05, 0.42, 1] })],
    ...mushroom(-0.27, 0.32, 0.95),
  ]);
  const stump = merge([
    [rod(0.33, 0.42, 0.5, 14), '#8a5a35', at(0, 0.25, 0)],
    [rod(0.3, 0.3, 0.02, 14), '#e6c08a', at(0, 0.51, 0)],
    [rod(0.19, 0.19, 0.02, 14), '#cf9f66', at(0, 0.52, 0)],
    [rod(0.08, 0.08, 0.02, 10), '#e6c08a', at(0, 0.53, 0)],
    [rod(0.07, 0.12, 0.4, 7), '#7b4e2d', at(0.34, 0.1, 0.2, { r: [0.9, 0, -1.0] })],
    [ball(0.13, 8, 6), '#6fa84f', at(-0.3, 0.12, 0.26, { s: [1, 0.7, 1] })],
    ...mushroom(0.3, -0.28, 0.8),
  ]);
  const petals = (x, y, z, c) => [
    [ball(0.075, 7, 5), c, at(x, y, z)],
    [ball(0.035, 6, 4), '#ffe27a', at(x * 1.12, y + 0.05, z * 1.12)],
  ];
  const bush = merge([
    [lump(0.36, 2, 0.13, 0.7), '#3f8a3b', at(-0.1, 0.3, -0.06)],
    [lump(0.28, 2, 0.13, 2.9), '#58a548', at(0.2, 0.24, 0.12)],
    [lump(0.24, 2, 0.13, 5.2), '#4b9a43', at(-0.16, 0.2, 0.24)],
    ...petals(0.02, 0.64, 0.02, '#ff8fb3'), ...petals(0.32, 0.46, 0.12, '#ffd0dd'), ...petals(-0.32, 0.46, 0.08, '#ff8fb3'),
    ...petals(0.12, 0.4, 0.34, '#ff8fb3'), ...petals(-0.12, 0.46, -0.32, '#ffd0dd'), ...petals(-0.2, 0.36, 0.42, '#ffd0dd'),
  ]);
  return [rock, stump, bush];
}

// 外圍的樹籬，一格一段，頂上有的開小花
export function hedgeGeometry() {
  return merge([
    [new THREE.BoxGeometry(1.0, 0.62, 0.82), '#2f7a33', at(0, 0.31, 0)],
    [lump(0.4, 2, 0.12, 0.4), '#3b8c3c', at(-0.24, 0.52, 0.03, { s: [1, 0.86, 1.08] })],
    [lump(0.42, 2, 0.12, 3.6), '#47994a', at(0.24, 0.54, -0.03, { s: [1, 0.86, 1.05] })],
  ]);
}

// 可以穿越的邊界：米白色石板，兩側留縫
export function slabGeometry() {
  return merge([
    [rod(0.4, 0.44, 0.1, 9), '#f6e7c4', at(0, 0.04, 0, { s: [1.08, 1, 0.92] })],
    [rod(0.13, 0.15, 0.08, 7), '#e4cf9f', at(0.42, 0.03, 0.36)],
  ]);
}

function treeGeometries() {
  const round = merge([
    [rod(0.16, 0.26, 1.7, 8), '#855936', at(0, 0.85, 0)],
    [lump(1.05, 2, 0.12, 1.1), '#4a9c45', at(0, 2.35, 0)],
    [lump(0.8, 2, 0.12, 2.3), '#5fb052', at(0.6, 2.75, 0.3)],
    [lump(0.72, 2, 0.12, 4.7), '#3d8a3e', at(-0.65, 2.2, 0.25)],
    [lump(0.6, 2, 0.12, 6.1), '#72bf5e', at(-0.1, 3.15, 0.15)],
  ]);
  const blossom = merge([
    [rod(0.14, 0.24, 1.5, 8), '#6d4a38', at(0, 0.75, 0)],
    [rod(0.07, 0.11, 1.0, 6), '#6d4a38', at(0.35, 1.6, 0, { r: [0, 0, -0.7] })],
    [lump(0.95, 2, 0.13, 0.9), '#f7a8c0', at(0, 2.2, 0)],
    [lump(0.75, 2, 0.13, 3.1), '#fbc6d5', at(0.72, 2.35, 0.2)],
    [lump(0.7, 2, 0.13, 5.3), '#f08fae', at(-0.68, 2.05, 0.1)],
    [lump(0.55, 2, 0.13, 7.7), '#fddde6', at(0.05, 2.9, 0.1)],
  ]);
  const pine = merge([
    [rod(0.14, 0.2, 0.8, 7), '#7a5233', at(0, 0.4, 0)],
    [new THREE.ConeGeometry(1.0, 1.4, 11), '#2f7650', at(0, 1.3, 0)],
    [new THREE.ConeGeometry(0.8, 1.2, 11), '#3a875c', at(0, 2.05, 0)],
    [new THREE.ConeGeometry(0.55, 1.0, 11), '#479869', at(0, 2.75, 0)],
  ]);
  return [round, blossom, pine];
}

const flowerGeometry = (petal, heart = '#ffd34d') => merge([
  [rod(0.02, 0.025, 0.34, 5), '#4f9a46', at(0, 0.17, 0)],
  [ball(0.09, 6, 4), '#5cab4f', at(0.08, 0.1, 0, { r: [0, 0, 0.5], s: [1, 0.25, 0.5] })],
  ...Array.from({ length: 5 }, (_, i) => {
    const a = (i / 5) * Math.PI * 2;
    return [ball(0.085, 7, 5), petal, at(Math.cos(a) * 0.1, 0.36, Math.sin(a) * 0.1, { s: [1, 0.45, 1] })];
  }),
  [ball(0.06, 7, 5), heart, at(0, 0.38, 0, { s: [1, 0.7, 1] })],
]);

const fenceGeometry = () => merge([
  [new THREE.BoxGeometry(0.16, 0.95, 0.07), '#fffaf0', at(-0.3, 0.47, 0)],
  [new THREE.BoxGeometry(0.16, 0.95, 0.07), '#fffaf0', at(0.3, 0.47, 0)],
  [new THREE.ConeGeometry(0.113, 0.14, 4), '#fffaf0', at(-0.3, 1.01, 0, { r: [0, Math.PI / 4, 0], s: [1, 1, 0.45] })],
  [new THREE.ConeGeometry(0.113, 0.14, 4), '#fffaf0', at(0.3, 1.01, 0, { r: [0, Math.PI / 4, 0], s: [1, 1, 0.45] })],
  [new THREE.BoxGeometry(1.2, 0.1, 0.05), '#f3ead8', at(0, 0.3, -0.05)],
  [new THREE.BoxGeometry(1.2, 0.1, 0.05), '#f3ead8', at(0, 0.7, -0.05)],
]);

// 草皮貼圖：2×2 格深淺相間，上面畫短短的草。只用明暗，顏色由材質決定，立方體每一面才能有自己的顏色
export function lawnTexture() {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d');
  const rnd = mulberry32(7);
  const half = size / 2;
  for (const [i, j] of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
    const light = (i + j) % 2 ? 246 : 216;
    ctx.fillStyle = `rgb(${light},${light},${light})`;
    ctx.fillRect(i * half, j * half, half, half);
    ctx.save();
    ctx.beginPath();
    ctx.rect(i * half, j * half, half, half);
    ctx.clip();
    for (let n = 0; n < 1100; n++) {
      const x = i * half + rnd() * half;
      const y = j * half + rnd() * half;
      const v = Math.round(light + (rnd() - 0.55) * 46);
      ctx.strokeStyle = `rgba(${v},${v},${v},.75)`;
      ctx.lineWidth = 1.4 + rnd() * 1.6;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + (rnd() - 0.5) * 9, y - 6 - rnd() * 12);
      ctx.stroke();
    }
    ctx.restore();
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.anisotropy = 8;
  return texture;
}

// 天空：上藍下暖的漸層
export function skyTexture(top, bottom) {
  const canvas = document.createElement('canvas');
  canvas.width = 4;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  const g = ctx.createLinearGradient(0, 0, 0, 256);
  g.addColorStop(0, top);
  g.addColorStop(1, bottom);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 4, 256);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

// 地圖外面的花園。hole：中間留空的寬與長（坑洞要露出來），level：地面高度
// 每次都用同一個種子，所以樹和花的位置固定，換關卡時不會跳來跳去
export function createSurroundings(material) {
  const group = new THREE.Group();
  const trees = treeGeometries();
  const flowers = ['#ff7fa6', '#ffffff', '#ffb03a', '#a98bff'].map((c) => flowerGeometry(c, c === '#ffb03a' ? '#8a4b1c' : '#ffd34d'));
  const [rock, , bush] = obstacleGeometries();
  const fence = fenceGeometry();
  const groundMaterial = new THREE.MeshStandardMaterial({ roughness: 1 });
  const cloudMaterial = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, fog: false, emissive: '#ffffff', emissiveIntensity: 0.28 });
  let flutter = [];

  function scatter(geometry, spots, shadow) {
    const mesh = new THREE.InstancedMesh(geometry, material, Math.max(spots.length, 1));
    mesh.count = spots.length;
    spots.forEach((s, i) => mesh.setMatrixAt(i, at(s.x, s.y ?? 0, s.z, { r: [0, s.turn ?? 0, 0], s: s.size ?? 1 })));
    mesh.castShadow = shadow;
    mesh.receiveShadow = true;
    group.add(mesh);
  }

  function clear() {
    for (const child of [...group.children]) {
      group.remove(child);
      if (child.isInstancedMesh) child.dispose();
      else if (child.isMesh) child.geometry.dispose();
    }
    flutter = [];
  }

  function build({ width, depth, level = 0, texture, color, plenty }) {
    clear();
    const w = width / 2;
    const d = depth / 2;
    const rnd = mulberry32(20261225);

    // 草地，中間挖掉地圖的大小
    const shape = new THREE.Shape([[-90, -90], [90, -90], [90, 90], [-90, 90]].map((p) => new THREE.Vector2(...p)));
    shape.holes.push(new THREE.Path([[-w, -d], [-w, d], [w, d], [w, -d]].map((p) => new THREE.Vector2(...p))));
    const ground = new THREE.Mesh(new THREE.ShapeGeometry(shape), groundMaterial);
    groundMaterial.color.set(color);
    groundMaterial.map = texture;
    groundMaterial.needsUpdate = true;
    ground.rotation.x = -Math.PI / 2;
    ground.position.y = level;
    ground.receiveShadow = true;
    group.add(ground);

    // 白色矮柵欄圍在後面和兩側，前面留空才不會擋住視線
    const gap = 2.6;
    const posts = [];
    for (let x = -w - gap; x <= w + gap; x += 1.2) posts.push({ x, z: -d - gap });
    for (let z = -d - gap + 0.6; z <= d + 1; z += 1.2) posts.push({ x: -w - gap - 0.6, z, turn: Math.PI / 2 }, { x: w + gap + 0.6, z, turn: Math.PI / 2 });
    scatter(fence, posts.map((p) => ({ ...p, y: level })), true);

    // 樹在柵欄外：後面和兩側，越遠越密
    const spots = [[], [], []];
    const taken = [];
    const free = (x, z, r) => taken.every((t) => Math.hypot(t.x - x, t.z - z) > t.r + r);
    for (let n = 0; n < (plenty ? 420 : 200) && taken.length < (plenty ? 64 : 34); n++) {
      const x = (rnd() - 0.5) * (width + 46);
      const z = -d - 34 + rnd() * (depth + 44);
      const outside = Math.abs(x) > w + 5 || z < -d - 5;
      if (!outside || z > d + 6 || !free(x, z, 1.5)) continue;
      taken.push({ x, z, r: 1.5 });
      spots[Math.floor(rnd() * 3)].push({ x, z, y: level, turn: rnd() * 6, size: 0.9 + rnd() * 0.7 });
    }
    trees.forEach((g, i) => scatter(g, spots[i], true));

    // 花、小樹叢和石頭，連前面也有，但都很矮
    const blooms = flowers.map(() => []);
    for (let n = 0; n < (plenty ? 330 : 150); n++) {
      const side = rnd();
      const edge = 0.9 + rnd() * rnd() * 9;
      const x = side < 0.5 ? (side < 0.25 ? -1 : 1) * (w + edge) : (rnd() - 0.5) * (width + 18);
      const z = side < 0.5 ? (rnd() - 0.5) * (depth + 18) : (side < 0.72 ? -1 : 1) * (d + edge);
      if (Math.abs(x) < w + 0.8 && Math.abs(z) < d + 0.8) continue;
      blooms[Math.floor(rnd() * 4)].push({ x, z, y: level, turn: rnd() * 6, size: 0.9 + rnd() * 0.8 });
    }
    flowers.forEach((g, i) => scatter(g, blooms[i], false));
    const low = [[], []];
    for (let n = 0; n < (plenty ? 30 : 14); n++) {
      const x = (rnd() < 0.5 ? -1 : 1) * (w + 4.4 + rnd() * 9);
      const z = (rnd() - 0.5) * (depth + 14);
      if (free(x, z, 1)) low[n % 2].push({ x, z, y: level, turn: rnd() * 6, size: 1 + rnd() * 1.1 });
    }
    scatter(rock, low[0], true);
    scatter(bush, low[1], true);

    // 幾隻蝴蝶繞著地圖飛
    const wing = new THREE.CircleGeometry(0.2, 10);
    wing.scale(0.75, 1, 1);
    wing.translate(0.15, 0, 0);
    wing.rotateX(-Math.PI / 2);
    for (const [i, c] of ['#ffd24a', '#ff9bbd', '#8fd0ff', '#ffffff'].entries()) {
      const fly = new THREE.Group();
      const paint = new THREE.MeshStandardMaterial({ color: c, side: THREE.DoubleSide, roughness: 0.7 });
      const left = new THREE.Mesh(wing, paint);
      const right = new THREE.Mesh(wing, paint);
      right.scale.x = -1;
      fly.add(left, right);
      group.add(fly);
      flutter.push({ fly, left, right, phase: i * 1.7, rx: w + 1.6 + i * 0.7, rz: d + 1.2 + (i % 2) * 1.4, level });
    }
  }

  // 立方體是浮在天上的花園：四周放幾朵雲
  function buildSky({ size, plenty }) {
    clear();
    const cloud = merge([
      [lump(1.5, 2, 0.06, 1), '#ffffff', at(0, 0, 0, { s: [1.2, 0.72, 1] })],
      [lump(1.15, 2, 0.06, 2), '#ffffff', at(1.5, -0.12, 0.2, { s: [1.1, 0.7, 1] })],
      [lump(1.05, 2, 0.06, 3), '#ffffff', at(-1.5, -0.15, 0.1, { s: [1.1, 0.68, 1] })],
      [lump(0.8, 2, 0.06, 4), '#ffffff', at(0.6, 0.62, 0.1)],
    ]);
    const rnd = mulberry32(12);
    const spots = [];
    for (let n = 0; n < (plenty ? 40 : 24); n++) {
      // 平均分布在外圍的球面上，鏡頭轉到哪一面都看得到雲
      const y = 1 - (2 * (n + 0.5)) / (plenty ? 40 : 24);
      const a = n * 2.39996;
      const r = size * (1.75 + rnd() * 0.9);
      const flat = Math.sqrt(1 - y * y);
      spots.push({ x: Math.cos(a) * flat * r, y: y * r, z: Math.sin(a) * flat * r, turn: rnd() * 6, size: 0.8 + rnd() * 0.9 });
    }
    // 雲不受霧影響，也不投影子，才會一直是乾淨的白色
    const mesh = new THREE.InstancedMesh(cloud, cloudMaterial, spots.length);
    spots.forEach((s, i) => mesh.setMatrixAt(i, at(s.x, s.y, s.z, { r: [0, s.turn, 0], s: s.size })));
    group.add(mesh);
  }

  function update(time, still) {
    for (const f of flutter) {
      const t = still ? f.phase : time / 5200 + f.phase;
      f.fly.position.set(Math.cos(t) * f.rx, f.level + 1.5 + Math.sin(t * 5) * 0.4, Math.sin(t) * f.rz);
      f.fly.rotation.y = -t;
      const flap = still ? 0.5 : 0.2 + Math.abs(Math.sin(time / 90 + f.phase)) * 0.95;
      f.left.rotation.z = flap;
      f.right.rotation.z = -flap;
    }
  }

  return { group, build, buildSky, clear, update };
}

// 蛇頭：圓圓的頭、大眼睛、腮紅、微笑、舌頭和一片小葉子。前方是 +x，上方是 +y
export function snakeHeadGeometry(skin) {
  const eye = (side) => [
    [ball(0.165, 14, 10), '#ffffff', at(0.24, 0.27, 0.2 * side)],
    [ball(0.095, 12, 8), '#1c2a1c', at(0.34, 0.3, 0.225 * side)],
    [ball(0.034, 8, 6), '#ffffff', at(0.41, 0.35, 0.21 * side)],
    [ball(0.07, 8, 6), '#ff9d9d', at(0.36, 0.03, 0.31 * side, { s: [0.5, 0.7, 1] })],
  ];
  return merge([
    [ball(0.5, 24, 18), skin, at(0, 0, 0, { s: [1.02, 0.88, 0.98] })],
    ...eye(1), ...eye(-1),
    [new THREE.TorusGeometry(0.15, 0.018, 6, 14, Math.PI), '#1f5a2b', at(0.46, -0.03, 0, { r: [Math.PI, Math.PI / 2, 0] })],
    [new THREE.BoxGeometry(0.2, 0.02, 0.05), '#e94f64', at(0.6, -0.13, 0)],
    [new THREE.BoxGeometry(0.09, 0.02, 0.03), '#e94f64', at(0.72, -0.13, 0.035, { r: [0, -0.5, 0] })],
    [new THREE.BoxGeometry(0.09, 0.02, 0.03), '#e94f64', at(0.72, -0.13, -0.035, { r: [0, 0.5, 0] })],
    [rod(0.018, 0.022, 0.16, 5), '#3d8a3e', at(-0.06, 0.5, 0)],
    [ball(0.12, 9, 6), '#8ed05f', at(0.03, 0.6, 0.02, { r: [0, 0, 0.5], s: [1, 0.28, 0.6] })],
    [ball(0.1, 9, 6), '#79c24f', at(-0.15, 0.58, 0, { r: [0, 0, -0.5], s: [1, 0.28, 0.6] })],
  ]);
}
