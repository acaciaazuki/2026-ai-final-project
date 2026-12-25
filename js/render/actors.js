// 會動的物件：蛇、食物與障礙物
import * as THREE from 'three';
import { DIRECTION_VECTORS } from '../worlds/cube.js';
import { appleGeometry, obstacleGeometries, snakeHeadGeometry } from './garden.js';

const SEGMENT_SIZE = 0.86;
const POP_MS = 250; // 新食物彈出的時間
const VANISH_MS = 200; // 被吃掉的食物縮小消失的時間
const TURN_MS = 70; // 立方體上蛇頭轉向的平滑時間常數，越小轉得越快

// 兩點距離超過這個值，代表是穿牆，不做內插、直接出現在另一邊
const WRAP_DISTANCE = 1.5;

// 坑洞各層的顏色（由上往下），讓玩家一眼看出每一節在第幾層
export const LAYER_COLORS = ['#ffe066', '#9be15d', '#36cfc9', '#4c8dff', '#9b5de5'];

// 物件放在格子底面往 up 方向 height 的位置
function placeOnCell(target, p, height) {
  return target.set(p.x + p.up.x * height, p.y + p.up.y * height, p.z + p.up.z * height);
}

export function createActors(scene, initialColors) {
  const segmentGeometry = new THREE.BoxGeometry(SEGMENT_SIZE, SEGMENT_SIZE, SEGMENT_SIZE);
  // 蛇身的顏色由每一節的 instance color 決定，材質本身用白色
  const bodyMaterial = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.5 });
  const layerColors = LAYER_COLORS.map((c) => new THREE.Color(c));
  const bodyColor = new THREE.Color();
  const stripeColor = new THREE.Color();
  const headColor = new THREE.Color();
  const tint = new THREE.Color();
  const obstacleGeometry = new THREE.BoxGeometry(0.92, 0.92, 0.92);
  // 障礙物的顏色同樣由 instance color 決定；坑洞裡比蛇頭高的障礙物改用半透明的材質
  const obstacleMaterial = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.7 });
  const ghostMaterial = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.7,
    transparent: true,
    opacity: 0.22,
    depthWrite: false,
  });
  const obstacleColor = new THREE.Color();
  const backgroundColor = new THREE.Color();
  const foodGeometry = new THREE.SphereGeometry(0.36, 24, 16);
  const foodMaterial = new THREE.MeshStandardMaterial({ roughness: 0.35 });

  // 蛇頭：方塊加兩隻眼睛，模型的前方是 +x
  const head = new THREE.Group();
  const headMaterial = new THREE.MeshStandardMaterial();
  const headBox = new THREE.Mesh(segmentGeometry, headMaterial);
  headBox.castShadow = true;
  head.add(headBox);
  const eyeGeometry = new THREE.SphereGeometry(0.12, 12, 8);
  const pupilGeometry = new THREE.SphereGeometry(0.06, 8, 6);
  const eyeMaterial = new THREE.MeshStandardMaterial();
  const pupilMaterial = new THREE.MeshStandardMaterial();
  for (const side of [-1, 1]) {
    const eye = new THREE.Mesh(eyeGeometry, eyeMaterial);
    eye.position.set(0.36, 0.2, 0.2 * side);
    const pupil = new THREE.Mesh(pupilGeometry, pupilMaterial);
    pupil.position.set(0.46, 0.2, 0.2 * side);
    head.add(eye, pupil);
  }

  // 花園主題的模型：第一次用到時才建立
  const boxParts = [...head.children];
  let garden = false;
  let kit = null;
  function gardenKit(colors) {
    if (kit) return kit;
    const paint = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6 });
    const ghostPaint = new THREE.MeshStandardMaterial({ vertexColors: true, transparent: true, opacity: 0.25, depthWrite: false });
    const face = new THREE.Mesh(snakeHeadGeometry(colors.snakeHead), paint);
    face.castShadow = true;
    head.add(face);
    kit = { paint, ghostPaint, face, apple: appleGeometry(), obstacles: obstacleGeometries(), bead: new THREE.SphereGeometry(0.44, 16, 12) };
    return kit;
  }

  const food = new THREE.Mesh(foodGeometry, foodMaterial);
  food.castShadow = true;
  const vanishing = new THREE.Mesh(foodGeometry, foodMaterial);
  scene.add(head, food, vanishing);

  let body = null;
  let obstacles = []; // 花園有三種障礙物，所以是陣列；其他主題只有一種
  let ghosts = [];
  let obstacleCells = [];
  let ghostLayer = null; // 目前以哪一層為界切換半透明
  let world = null;
  let heading = 0; // 蛇頭繞 y 軸的角度（平面與坑洞）
  let lastTime = null;
  const basis = new THREE.Matrix4();
  const targetQuaternion = new THREE.Quaternion();
  const Y_AXIS = new THREE.Vector3(0, 1, 0);
  const toVector = (v) => new THREE.Vector3(v.x, v.y, v.z);
  // 蛇頭與食物目前的中心位置，給坑洞的輔助線使用
  const headPosition = new THREE.Vector3();
  const foodPosition = new THREE.Vector3();
  let foodKey = null;
  let foodBornAt = -Infinity;
  let vanishAt = -Infinity;
  const dummy = new THREE.Object3D();

  // 換主題：更新材質與顏色；蛇身每一幀都會重設顏色，只有障礙物需要重新上色
  function applyTheme(colors) {
    const switched = garden !== (colors.name === 'garden');
    garden = colors.name === 'garden';
    if (garden) gardenKit(colors);
    for (const part of boxParts) part.visible = !garden;
    if (kit) kit.face.visible = garden;
    for (const mesh of [food, vanishing]) {
      mesh.geometry = garden ? kit.apple : foodGeometry;
      mesh.material = garden ? kit.paint : foodMaterial;
    }
    stripeColor.set(colors.snakeStripe ?? colors.snakeBody);
    bodyColor.set(colors.snakeBody);
    headColor.set(colors.snakeHead);
    obstacleColor.set(colors.obstacle);
    backgroundColor.set(colors.background);
    headMaterial.color.copy(headColor);
    eyeMaterial.color.set(colors.eye);
    pupilMaterial.color.set(colors.pupil);
    foodMaterial.color.set(colors.food);
    // 發光主題：蛇頭與食物帶自發光，Bloom 才有東西可以亮
    const glow = colors.glow;
    headMaterial.emissive.copy(headColor);
    headMaterial.emissiveIntensity = glow * 0.5;
    foodMaterial.emissive.set(colors.food);
    foodMaterial.emissiveIntensity = glow;
    bodyMaterial.emissive.set(colors.snakeBody);
    bodyMaterial.emissiveIntensity = glow * 0.35;
    if (!body) return;
    if (switched) buildInstances(); // 形狀不一樣，要重建
    layoutObstacles(ghostLayer ?? 0);
  }
  applyTheme(initialColors);

  function removeInstanced(mesh) {
    if (!mesh) return;
    scene.remove(mesh);
    mesh.dispose();
  }

  // 從方向向量算出蛇頭的角度（模型前方 +x 對準移動方向）
  const angleOf = (dx, dz) => Math.atan2(-dz, dx);

  // 建立蛇身與障礙物的 InstancedMesh
  function buildInstances() {
    removeBuilt();
    // 花園的蛇身是一顆一顆的圓珠，兩節之間再補一顆，看起來才是連著的
    const cells = world.cells().length;
    body = new THREE.InstancedMesh(garden ? kit.bead : segmentGeometry, bodyMaterial, garden ? cells * 2 : cells);
    body.castShadow = true;
    body.frustumCulled = false;
    body.count = 0;

    const capacity = Math.max(obstacleCells.length, 1);
    const shapes = garden ? kit.obstacles : [obstacleGeometry];
    obstacles = shapes.map((g) => new THREE.InstancedMesh(g, garden ? kit.paint : obstacleMaterial, capacity));
    ghosts = shapes.map((g) => new THREE.InstancedMesh(g, garden ? kit.ghostPaint : ghostMaterial, capacity));
    for (const mesh of obstacles) mesh.castShadow = mesh.receiveShadow = true;
    for (const mesh of [...obstacles, ...ghosts]) mesh.frustumCulled = false;
    scene.add(body, ...obstacles, ...ghosts);
  }

  function removeBuilt() {
    for (const mesh of [body, ...obstacles, ...ghosts]) removeInstanced(mesh);
    body = null;
    obstacles = [];
    ghosts = [];
  }

  // 開始新的一局：重建蛇身與障礙物
  function setGame(game) {
    world = game.world;
    obstacleCells = game.obstacles;
    ghostLayer = null;
    buildInstances();
    layoutObstacles(world.type === 'pit' ? game.snake[0].z : 0);

    // 蛇頭的初始角度：朝出生時的方向
    const start = world.toPosition(game.snake[0]);
    const next = world.move(game.snake[0], game.direction);
    if (next) {
      const p = world.toPosition(next.cell);
      heading = angleOf(p.x - start.x, p.z - start.z);
    }
    if (world.type === 'cube') head.quaternion.copy(cubeHeadQuaternion(game));
    lastTime = null;
    foodKey = null;
    vanishAt = -Infinity;
    head.visible = true;
    headMaterial.color.copy(headColor);
  }

  // 回到主選單時隱藏所有會動的物件
  function clear() {
    removeBuilt();
    head.visible = false;
    food.visible = false;
    vanishing.visible = false;
  }

  // 擺放障礙物；坑洞裡越深的顏色越暗，比蛇頭所在層更高的改成半透明，才不會擋住蛇
  function layoutObstacles(headLayer) {
    ghostLayer = headLayer;
    for (const mesh of [...obstacles, ...ghosts]) mesh.count = 0;
    obstacleCells.forEach((cell, i) => {
      const isPit = world.type === 'pit';
      const mesh = (isPit && cell.z < headLayer ? ghosts : obstacles)[i % obstacles.length];
      const p = world.toPosition(cell);
      placeOnCell(dummy.position, p, garden ? 0 : 0.46);
      dummy.rotation.set(0, 0, 0);
      if (garden) {
        // 立在所在的那一面上，再各自轉一點方向，看起來比較自然
        dummy.quaternion.setFromUnitVectors(Y_AXIS, toVector(p.up));
        dummy.rotateY(i * 2.4);
      }
      dummy.updateMatrix();
      mesh.setMatrixAt(mesh.count, dummy.matrix);
      const shade = isPit ? (cell.z / world.depth) * 0.55 : 0;
      if (garden) tint.setScalar(1 - shade * 0.6);
      else tint.copy(obstacleColor).lerp(backgroundColor, shade);
      mesh.setColorAt(mesh.count, tint);
      mesh.count++;
    });
    for (const mesh of [...obstacles, ...ghosts]) {
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    }
  }

  // 第 i 節在兩格之間的中心位置：從上一步的位置內插到現在的位置
  // dx、dz 是水平移動量，用來決定蛇頭的朝向；升降時為 0
  function segmentPosition(game, i, t) {
    const to = placeOnCell(new THREE.Vector3(), world.toPosition(game.snake[i]), SEGMENT_SIZE / 2);
    const fromCell = game.previous[Math.min(i, game.previous.length - 1)];
    const from = placeOnCell(new THREE.Vector3(), world.toPosition(fromCell), SEGMENT_SIZE / 2);
    const dx = to.x - from.x;
    const dz = to.z - from.z;
    if (from.distanceTo(to) > WRAP_DISTANCE) return { position: to, dx: 0, dz: 0 };

    // 立方體跨面：先走到邊角外側，再轉下去，不會直接穿過立方體
    const fromUp = world.toPosition(fromCell).up;
    const toUp = world.toPosition(game.snake[i]).up;
    if (world.type === 'cube' && fromUp !== toUp) {
      const corner = from.clone().addScaledVector(toVector(toUp), 0.5 + SEGMENT_SIZE / 2);
      const position = t < 0.5 ? from.lerp(corner, t * 2) : corner.lerp(to, t * 2 - 1);
      return { position, dx, dz };
    }
    return { position: from.lerp(to, t), dx, dz };
  }

  // 立方體上蛇頭的姿勢：模型的 +x 對準前進方向，+y 對準面朝外的方向
  function cubeHeadQuaternion(game) {
    const forward = toVector(DIRECTION_VECTORS[game.direction]);
    const up = toVector(world.toPosition(game.snake[0]).up);
    basis.makeBasis(forward, up, forward.clone().cross(up));
    return targetQuaternion.setFromRotationMatrix(basis);
  }

  // 坑洞依層數上色，其他世界維持原本的顏色
  const layerColor = (cell, fallback) => (world.type === 'pit' ? layerColors[cell.z] : fallback);

  // 方塊蛇身
  function updateBoxes(game, t) {
    body.count = game.snake.length - 1;
    for (let i = 1; i < game.snake.length; i++) {
      dummy.position.copy(segmentPosition(game, i, t).position);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.setScalar(1);
      dummy.updateMatrix();
      body.setMatrixAt(i - 1, dummy.matrix);
      body.setColorAt(i - 1, layerColor(game.snake[i], bodyColor));
    }
  }

  // 花園的圓珠蛇身：每隔一節換成淺黃色的花紋，尾巴越來越細
  function updateBeads(game, t, headAt) {
    const last = game.snake.length - 1;
    let count = 0;
    const put = (position, order, cell) => {
      dummy.position.copy(position);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.setScalar(Math.min(1, 0.5 + (last - order) * 0.2));
      dummy.updateMatrix();
      body.setMatrixAt(count, dummy.matrix);
      const striped = Math.round(order * 2) % 4 === 3;
      body.setColorAt(count, layerColor(cell, striped ? stripeColor : bodyColor));
      count++;
    };
    let ahead = headAt;
    for (let i = 1; i <= last; i++) {
      const { position } = segmentPosition(game, i, t);
      if (ahead.distanceTo(position) <= WRAP_DISTANCE) put(ahead.clone().lerp(position, 0.5), i - 0.5, game.snake[i]);
      put(position, i, game.snake[i]);
      ahead = position;
    }
    body.count = count;
    dummy.scale.setScalar(1);
  }

  // 每一幀依遊戲狀態更新位置與動畫
  function update(game, time, reducedMotion) {
    if (!game || !body) return;
    const t = game.progress();

    // 蛇頭
    const h = segmentPosition(game, 0, t);
    head.position.copy(h.position);
    if (world.type === 'cube') {
      // 轉向與跨面時平滑轉過去；減少動態效果時直接轉到定位
      const dt = lastTime === null ? 0 : time - lastTime;
      const amount = reducedMotion ? 1 : 1 - Math.exp(-dt / TURN_MS);
      head.quaternion.slerp(cubeHeadQuaternion(game), amount);
    } else {
      if (h.dx !== 0 || h.dz !== 0) heading = angleOf(h.dx, h.dz);
      head.rotation.set(0, heading, 0);
    }
    lastTime = time;
    headPosition.copy(h.position);
    if (world.type === 'pit' && game.snake[0].z !== ghostLayer) layoutObstacles(game.snake[0].z);
    // 坑洞的蛇頭混入一點所在層的顏色，深色的頭仍然和蛇身有區別
    if (world.type === 'pit') headMaterial.color.copy(headColor).lerp(tint.copy(layerColors[game.snake[0].z]), 0.35);

    // 蛇身
    if (garden) updateBeads(game, t, h.position);
    else updateBoxes(game, t);
    body.instanceMatrix.needsUpdate = true;
    if (body.instanceColor) body.instanceColor.needsUpdate = true;

    // 食物：換位置時，舊的縮小消失、新的彈出來
    const key = game.food ? world.key(game.food) : null;
    if (key !== foodKey) {
      if (foodKey !== null && !reducedMotion) {
        vanishing.position.copy(food.position);
        vanishAt = time;
      }
      foodKey = key;
      foodBornAt = reducedMotion ? -Infinity : time;
    }

    food.visible = Boolean(game.food);
    if (game.food) {
      const p = world.toPosition(game.food);
      const bob = reducedMotion ? 0 : Math.sin(time / 300) * 0.08;
      const grow = Math.min((time - foodBornAt) / POP_MS, 1);
      // 彈出時稍微超過原本大小再回來，看起來比較有彈性
      const scale = grow >= 1 ? 1 : Math.sin(grow * Math.PI * 0.75) / Math.sin(Math.PI * 0.75);
      placeOnCell(food.position, p, 0.42 + bob);
      placeOnCell(foodPosition, p, 0.42);
      food.scale.setScalar(Math.max(scale, 0.01) * (garden ? 1.12 : 1));
      food.quaternion.setFromUnitVectors(Y_AXIS, toVector(p.up));
      if (garden && !reducedMotion) food.rotateY(time / 900);
    }

    const shrink = 1 - (time - vanishAt) / VANISH_MS;
    vanishing.visible = shrink > 0;
    if (shrink > 0) vanishing.scale.setScalar(shrink);
  }

  clear();
  return {
    applyTheme,
    setGame,
    clear,
    update,
    headPosition,
    headQuaternion: head.quaternion,
    foodPosition,
    hasFood: () => food.visible,
  };
}
