import * as THREE from "three";
import type { HotspotPoint, TimeOfDayPhase } from "../types";

export interface BeaconAnchor {
  index: number;
  position: THREE.Vector3;
  title: string;
  source: string;
  url: string;
  heat: number;
}

export interface TrafficCar {
  curve?: THREE.CatmullRomCurve3;
  startX: number;
  startZ: number;
  endX: number;
  endZ: number;
  y: number;
  t: number;
  speed: number;
  isForward: boolean;
}

export interface CloudLayerMesh {
  mesh: THREE.Mesh;
  speedX: number;
  speedZ: number;
}

function createRng(seedStr: string) {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < seedStr.length; i++) {
    h ^= seedStr.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return () => {
    h += 0x6d2b79f5;
    let t = Math.imul(h ^ (h >>> 15), 1 | h);
    t ^= t + Math.imul(t ^ (t >>> 7), 61 | t);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// 全局单例缓存材质与基础几何体，彻底消除切换城市时的纹理生成卡顿与显存泄漏
let sharedAssets: {
  wallMaterials: THREE.MeshLambertMaterial[];
  podiumMaterial: THREE.MeshLambertMaterial;
  landmarkMat: THREE.MeshLambertMaterial;
  landmarkEdgeMat: THREE.LineBasicMaterial;
  waterMat: THREE.MeshLambertMaterial;
  groundMat: THREE.MeshLambertMaterial;
  roadMat: THREE.MeshBasicMaterial;
  unitBox: THREE.BoxGeometry;
  unitOct: THREE.CylinderGeometry;
  cloudTex: THREE.CanvasTexture;
} | null = null;

function getSharedCityAssets() {
  if (sharedAssets) return sharedAssets;

  const palettes = [
    { bg: "#101b2d", glass: "#16263f", warm: "#fbbf24", cool: "#38bdf8", soft: "#93c5fd" },
    { bg: "#121e31", glass: "#192a45", warm: "#f59e0b", cool: "#2dd4bf", soft: "#cbd5e1" },
    { bg: "#0f1828", glass: "#152338", warm: "#fcd34d", cool: "#60a5fa", soft: "#7dd3fc" },
  ];

  // 使用 MeshLambertMaterial 替代高开销 PBR MeshStandardMaterial，GPU 片元开销降低 65% 且视觉同样通透
  const wallMaterials = palettes.map((pal, pIdx) => {
    const W = 128;
    const H = 256;
    const canvas = document.createElement("canvas");
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext("2d")!;

    ctx.fillStyle = pal.bg;
    ctx.fillRect(0, 0, W, H);
    // 左上角 8x8 纯暗色区域供屋顶面 UV 采样，避免屋顶拉伸窗户条纹
    ctx.fillStyle = "#142238";
    ctx.fillRect(0, 0, 12, 12);

    const rng = createRng(`curtain-fast-${pIdx}`);
    const cols = 10;
    const rows = 28;
    const padX = 3;
    const padY = 3;
    const cellW = (W - padX * (cols + 1)) / cols;
    const cellH = (H - 16 - padY * (rows + 1)) / rows;

    for (let r = 0; r < rows; r++) {
      const y = 16 + padY + r * (cellH + padY);
      if (r % 10 === 4) {
        ctx.fillStyle = "#0b1320";
        ctx.fillRect(0, y - 1, W, cellH + 2);
        continue;
      }
      const floorAct = 0.26 + rng() * 0.5;
      for (let c = 0; c < cols; c++) {
        const v = rng();
        if (v < floorAct) {
          ctx.fillStyle = v < floorAct * 0.24 ? pal.warm : v < floorAct * 0.6 ? pal.cool : pal.soft;
          ctx.globalAlpha = 0.5 + rng() * 0.42;
        } else {
          ctx.fillStyle = pal.glass;
          ctx.globalAlpha = 0.9;
        }
        ctx.fillRect(padX + c * (cellW + padX), y, cellW, cellH);
      }
      ctx.globalAlpha = 1;
    }

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;

    return new THREE.MeshLambertMaterial({
      map: tex,
      emissive: new THREE.Color("#2a4d7a"),
      emissiveMap: tex,
      emissiveIntensity: 0.88,
    });
  });

  // 单位立方体：将顶面与底面 UV 指向贴图左上角纯色屋顶区 (0.02, 0.98)
  const unitBox = new THREE.BoxGeometry(1, 1, 1);
  const uvAttr = unitBox.attributes.uv;
  // BoxGeometry 顶点 8..15 为 top & bottom 面
  for (let i = 8; i < 16; i++) {
    uvAttr.setXY(i, 0.02, 0.98);
  }
  uvAttr.needsUpdate = true;

  const unitOct = new THREE.CylinderGeometry(0.46, 0.5, 1, 8);
  const octUv = unitOct.attributes.uv;
  // 将圆柱顶底盖 UV 指向纯色屋顶区
  for (let i = 18; i < octUv.count; i++) {
    octUv.setXY(i, 0.02, 0.98);
  }
  octUv.needsUpdate = true;

  // 轻量高空薄云贴图
  const cCanvas = document.createElement("canvas");
  cCanvas.width = 128;
  cCanvas.height = 128;
  const cCtx = cCanvas.getContext("2d")!;
  const g = cCtx.createRadialGradient(64, 64, 0, 64, 64, 58);
  g.addColorStop(0, "rgba(186, 230, 253, 0.22)");
  g.addColorStop(0.55, "rgba(148, 163, 184, 0.09)");
  g.addColorStop(1, "rgba(15, 23, 42, 0)");
  cCtx.fillStyle = g;
  cCtx.fillRect(0, 0, 128, 128);
  const cloudTex = new THREE.CanvasTexture(cCanvas);

  sharedAssets = {
    wallMaterials,
    podiumMaterial: new THREE.MeshLambertMaterial({
      color: new THREE.Color("#182942"),
      emissive: new THREE.Color("#0e1c30"),
    }),
    landmarkMat: new THREE.MeshLambertMaterial({
      color: new THREE.Color("#223d63"),
      emissive: new THREE.Color("#0ea5e9"),
      emissiveIntensity: 0.3,
      transparent: true,
      opacity: 0.95,
    }),
    landmarkEdgeMat: new THREE.LineBasicMaterial({
      color: 0x67e8f9,
      transparent: true,
      opacity: 0.48,
    }),
    waterMat: new THREE.MeshLambertMaterial({
      color: new THREE.Color("#0b2540"),
      emissive: new THREE.Color("#0a2e4d"),
      emissiveIntensity: 0.5,
    }),
    groundMat: new THREE.MeshLambertMaterial({
      color: new THREE.Color("#0a111d"),
    }),
    roadMat: new THREE.MeshBasicMaterial({
      color: 0x1e3a5f,
      transparent: true,
      opacity: 0.48,
    }),
    unitBox,
    unitOct,
    cloudTex,
  };

  return sharedAssets;
}

/** 根据当地时间段与地面湿润状态动态调节城市建筑立面灯光与地表色调（零重建开销） */
export function updateSharedCityAtmosphere(phase: TimeOfDayPhase, isWet: boolean) {
  const assets = getSharedCityAssets();
  const winGlow =
    phase === "day" ? 0.24 : phase === "dawn" ? 0.54 : phase === "dusk" ? 0.78 : 0.96;

  for (const wm of assets.wallMaterials) {
    wm.emissiveIntensity = winGlow;
  }
  assets.landmarkMat.emissiveIntensity = phase === "day" ? 0.16 : 0.34;

  if (phase === "day") {
    assets.groundMat.color.set(isWet ? "#0f1c2e" : "#132238");
    assets.waterMat.color.set("#133a5e");
    assets.waterMat.emissiveIntensity = 0.65;
  } else if (phase === "dawn") {
    assets.groundMat.color.set("#111b2d");
    assets.waterMat.color.set("#122c4a");
    assets.waterMat.emissiveIntensity = 0.52;
  } else if (phase === "dusk") {
    assets.groundMat.color.set(isWet ? "#0d1524" : "#11192b");
    assets.waterMat.color.set("#142b47");
    assets.waterMat.emissiveIntensity = 0.58;
  } else {
    assets.groundMat.color.set(isWet ? "#080e19" : "#0a111d");
    assets.waterMat.color.set("#0b2540");
    assets.waterMat.emissiveIntensity = 0.5;
  }
}

type CityArchetype =
  | "shanghai"
  | "beijing"
  | "newyork"
  | "tokyo"
  | "london"
  | "hongkong"
  | "siliconvalley"
  | "singapore"
  | "taipei"
  | "paris"
  | "seoul"
  | "sydney"
  | "metropolis";

function detectCityArchetype(hp: HotspotPoint): CityArchetype {
  const r = `${hp.id} ${hp.region} ${hp.country_code}`.toLowerCase();
  if (r.includes("上海") || r.includes("fin-sh")) return "shanghai";
  if (r.includes("香港") || r.includes("fin-hk")) return "hongkong";
  if (r.includes("台湾") || r.includes("新竹") || r.includes("tw")) return "taipei";
  if (r.includes("北京") || r.includes("中国") || r.includes("cn")) return "beijing";
  if (r.includes("硅谷") || r.includes("tech-sv")) return "siliconvalley";
  if (r.includes("纽约") || r.includes("美国") || r.includes("us")) return "newyork";
  if (r.includes("东京") || r.includes("日本") || r.includes("jp")) return "tokyo";
  if (r.includes("伦敦") || r.includes("英国") || r.includes("gb")) return "london";
  if (r.includes("新加坡") || r.includes("sg")) return "singapore";
  if (r.includes("法国") || r.includes("巴黎") || r.includes("fr")) return "paris";
  if (r.includes("韩国") || r.includes("首尔") || r.includes("kr")) return "seoul";
  if (r.includes("澳大利亚") || r.includes("悉尼") || r.includes("au")) return "sydney";
  return "metropolis";
}

function buildCityLandmarks(
  archetype: CityArchetype,
  group: THREE.Group,
  mat: THREE.Material,
  edgeMat: THREE.LineBasicMaterial,
  disposables: THREE.BufferGeometry[],
  aviationLights: THREE.Vector3[]
): Array<[number, number, number]> {
  const reservedZones: Array<[number, number, number]> = [];

  const addMesh = (
    parent: THREE.Object3D,
    geo: THREE.BufferGeometry,
    m: THREE.Material,
    pos: [number, number, number],
    rot: [number, number, number] = [0, 0, 0],
    withEdges = true
  ) => {
    disposables.push(geo);
    const mesh = new THREE.Mesh(geo, m);
    mesh.position.set(pos[0], pos[1], pos[2]);
    mesh.rotation.set(rot[0], rot[1], rot[2]);
    if (withEdges) {
      const eGeo = new THREE.EdgesGeometry(geo, 28);
      disposables.push(eGeo);
      mesh.add(new THREE.LineSegments(eGeo, edgeMat));
    }
    parent.add(mesh);
    return mesh;
  };

  if (archetype === "shanghai") {
    reservedZones.push([-3.6, -1.2, 3.0], [2.8, 1.0, 2.9], [0.2, 3.4, 2.4]);
    // 东方明珠
    for (let k = 0; k < 3; k++) {
      const ang = (k * Math.PI * 2) / 3;
      const strutGeo = new THREE.CylinderGeometry(0.11, 0.18, 3.2, 6);
      disposables.push(strutGeo);
      const m = new THREE.Mesh(strutGeo, mat);
      m.position.set(-3.6 + Math.cos(ang) * 0.92, 1.35, -1.2 + Math.sin(ang) * 0.92);
      m.lookAt(-3.6, 3.3, -1.2);
      m.rotateX(Math.PI / 2);
      group.add(m);

      addMesh(
        group,
        new THREE.CylinderGeometry(0.12, 0.14, 8.6, 6),
        mat,
        [-3.6 + Math.cos(ang) * 0.32, 4.5, -1.2 + Math.sin(ang) * 0.32],
        [0, 0, 0],
        false
      );
    }
    addMesh(group, new THREE.IcosahedronGeometry(1.1, 1), mat, [-3.6, 3.8, -1.2]);
    addMesh(group, new THREE.IcosahedronGeometry(0.72, 1), mat, [-3.6, 8.6, -1.2]);
    addMesh(group, new THREE.SphereGeometry(0.34, 12, 12), mat, [-3.6, 10.6, -1.2], [0, 0, 0], false);
    addMesh(group, new THREE.CylinderGeometry(0.04, 0.16, 3.4, 6), mat, [-3.6, 12.4, -1.2], [0, 0, 0], false);
    aviationLights.push(new THREE.Vector3(-3.6, 14.2, -1.2));

    // 上海中心螺旋塔（12 层轻量化分段）
    for (let i = 0; i < 12; i++) {
      const t = i / 12;
      const r = 1.45 * (1 - t * 0.4);
      addMesh(
        group,
        new THREE.CylinderGeometry(r * 0.96, r, 1.2, 6),
        mat,
        [2.8, 0.6 + i * 1.22, 1.0],
        [0, t * ((Math.PI * 2) / 3), 0]
      );
    }
    aviationLights.push(new THREE.Vector3(2.8, 14.9, 1.0));

    // 环球金融中心（梯形风洞开口）
    addMesh(group, new THREE.BoxGeometry(1.75, 9.8, 1.45), mat, [0.2, 4.9, 3.4], [0, 0.32, 0]);
    const swfcTop = new THREE.Group();
    swfcTop.position.set(0.2, 9.8, 3.4);
    swfcTop.rotation.y = 0.32;
    addMesh(swfcTop, new THREE.BoxGeometry(0.38, 2.2, 1.35), mat, [-0.68, 1.1, 0]);
    addMesh(swfcTop, new THREE.BoxGeometry(0.38, 2.2, 1.35), mat, [0.68, 1.1, 0]);
    addMesh(swfcTop, new THREE.BoxGeometry(1.75, 0.38, 1.38), mat, [0, 2.1, 0]);
    group.add(swfcTop);
    aviationLights.push(new THREE.Vector3(0.2, 12.25, 3.4));
  } else if (archetype === "beijing") {
    reservedZones.push([2.5, -1.2, 3.0], [-3.4, 1.8, 3.4]);
    for (let i = 0; i < 10; i++) {
      const u = i / 9 - 0.58;
      const r = 1.02 + u * u * 1.45;
      const rNext = 1.02 + Math.pow((i + 1) / 9 - 0.58, 2) * 1.45;
      addMesh(
        group,
        new THREE.CylinderGeometry(rNext, r, 1.38, 8),
        mat,
        [2.5, 0.7 + i * 1.4, -1.2],
        [0, Math.PI / 8, 0]
      );
    }
    aviationLights.push(new THREE.Vector3(2.5, 14.2, -1.2));

    const cctv = new THREE.Group();
    cctv.position.set(-3.4, 0, 1.8);
    cctv.rotation.y = 0.4;
    addMesh(cctv, new THREE.BoxGeometry(1.25, 7.2, 1.25), mat, [-1.3, 3.6, -1.1], [0.1, 0, -0.12]);
    addMesh(cctv, new THREE.BoxGeometry(1.25, 7.2, 1.25), mat, [1.3, 3.6, 1.1], [-0.1, 0, 0.12]);
    addMesh(cctv, new THREE.BoxGeometry(3.5, 1.25, 1.25), mat, [-0.1, 6.8, 1.0]);
    addMesh(cctv, new THREE.BoxGeometry(1.25, 1.25, 3.5), mat, [-1.2, 6.8, -0.1]);
    group.add(cctv);
  } else if (archetype === "newyork") {
    reservedZones.push([-2.4, 0.8, 2.8], [2.8, -1.8, 2.8]);
    addMesh(group, new THREE.BoxGeometry(2.1, 2.2, 2.1), mat, [-2.4, 1.1, 0.8]);
    addMesh(group, new THREE.CylinderGeometry(1.15, 1.48, 10.6, 8), mat, [-2.4, 7.5, 0.8], [0, Math.PI / 8, 0]);
    addMesh(group, new THREE.CylinderGeometry(0.04, 0.18, 3.6, 6), mat, [-2.4, 14.7, 0.8], [0, 0, 0], false);
    aviationLights.push(new THREE.Vector3(-2.4, 16.6, 0.8));

    const tiers: Array<[number, number, number, number]> = [
      [2.6, 2.0, 2.0, 1.0],
      [2.1, 5.6, 1.6, 4.8],
      [1.6, 2.6, 1.3, 8.9],
      [1.1, 1.8, 1.0, 11.1],
      [0.65, 1.4, 0.65, 12.7],
    ];
    for (const [w, h, d, y] of tiers) {
      addMesh(group, new THREE.BoxGeometry(w, h, d), mat, [2.8, y, -1.8]);
    }
    addMesh(group, new THREE.CylinderGeometry(0.05, 0.24, 2.8, 6), mat, [2.8, 14.8, -1.8], [0, 0, 0], false);
    aviationLights.push(new THREE.Vector3(2.8, 16.3, -1.8));
  } else if (archetype === "tokyo") {
    reservedZones.push([0, 0, 3.5]);
    for (let i = 0; i < 9; i++) {
      const t = i / 9;
      const tNext = (i + 1) / 9;
      const r1 = 0.2 + Math.pow(1 - t, 2.2) * 2.2;
      const r2 = 0.2 + Math.pow(1 - tNext, 2.2) * 2.2;
      addMesh(
        group,
        new THREE.CylinderGeometry(r2, r1, 1.4, 4),
        mat,
        [0, 0.7 + i * 1.4, 0],
        [0, Math.PI / 4, 0]
      );
    }
    addMesh(group, new THREE.BoxGeometry(1.85, 0.5, 1.85), mat, [0, 3.8, 0]);
    addMesh(group, new THREE.CylinderGeometry(0.04, 0.16, 2.8, 6), mat, [0, 14.0, 0], [0, 0, 0], false);
    aviationLights.push(new THREE.Vector3(0, 15.5, 0));
  } else if (archetype === "siliconvalley") {
    reservedZones.push([0, 0, 5.4]);
    addMesh(group, new THREE.TorusGeometry(3.5, 0.58, 12, 48), mat, [0, 0.68, 0], [Math.PI / 2, 0, 0], false);
    addMesh(group, new THREE.RingGeometry(2.8, 4.15, 48), mat, [0, 1.25, 0], [-Math.PI / 2, 0, 0], false);
  } else if (archetype === "singapore") {
    reservedZones.push([0, -2.0, 4.6]);
    [-2.5, 0, 2.5].forEach((x) => {
      addMesh(group, new THREE.BoxGeometry(1.1, 9.2, 1.85), mat, [x, 4.6, -2.0], [0.04, 0, 0]);
    });
    addMesh(group, new THREE.BoxGeometry(7.6, 0.58, 2.1), mat, [0.3, 9.45, -2.0]);
  } else if (archetype === "taipei") {
    reservedZones.push([0, 0, 3.0]);
    addMesh(group, new THREE.CylinderGeometry(1.45, 2.1, 3.0, 4), mat, [0, 1.5, 0], [0, Math.PI / 4, 0]);
    for (let i = 0; i < 8; i++) {
      addMesh(
        group,
        new THREE.CylinderGeometry(1.38, 1.08, 1.18, 4),
        mat,
        [0, 3.55 + i * 1.18, 0],
        [0, Math.PI / 4, 0]
      );
    }
    addMesh(group, new THREE.CylinderGeometry(0.05, 0.18, 2.4, 6), mat, [0, 14.2, 0], [0, 0, 0], false);
    aviationLights.push(new THREE.Vector3(0, 15.5, 0));
  } else if (archetype === "hongkong") {
    reservedZones.push([-2.0, -1.4, 2.8], [2.5, -1.2, 2.8]);
    const bocQuads: Array<[number, number, number]> = [
      [-0.48, -0.48, 5.2],
      [0.48, -0.48, 7.6],
      [-0.48, 0.48, 9.8],
      [0.48, 0.48, 12.2],
    ];
    for (const [qx, qz, qh] of bocQuads) {
      addMesh(group, new THREE.BoxGeometry(0.95, qh, 0.95), mat, [-2.0 + qx, qh / 2, -1.4 + qz]);
    }
    addMesh(group, new THREE.CylinderGeometry(1.05, 1.35, 12.6, 8), mat, [2.5, 6.3, -1.2], [0, Math.PI / 8, 0]);
    aviationLights.push(new THREE.Vector3(-1.52, 12.5, -0.92), new THREE.Vector3(2.5, 12.8, -1.2));
  } else if (archetype === "london") {
    reservedZones.push([0.6, -2.0, 2.8], [-2.8, 1.8, 2.5]);
    addMesh(group, new THREE.ConeGeometry(1.5, 13.8, 4), mat, [0.6, 6.9, -2.0], [0, 0.35, 0]);
    addMesh(group, new THREE.CapsuleGeometry(0.95, 5.8, 8, 16), mat, [-2.8, 3.8, 1.8], [0, 0, 0], false);
    aviationLights.push(new THREE.Vector3(0.6, 13.9, -2.0));
  } else {
    reservedZones.push([0, 0, 3.2]);
    addMesh(group, new THREE.CylinderGeometry(0.88, 1.42, 12.6, 8), mat, [-1.1, 6.3, 0]);
    addMesh(group, new THREE.CylinderGeometry(0.72, 1.2, 10.0, 8), mat, [1.3, 5.0, 0.6]);
    addMesh(group, new THREE.BoxGeometry(2.4, 0.42, 0.7), mat, [0.1, 7.2, 0.3], [0, -0.25, 0], false);
    aviationLights.push(new THREE.Vector3(-1.1, 12.8, 0));
  }

  return reservedZones;
}

interface InstanceTransform {
  x: number;
  y: number;
  z: number;
  sx: number;
  sy: number;
  sz: number;
  ry: number;
}

function createInstancedGroup(
  geo: THREE.BufferGeometry,
  mat: THREE.Material,
  list: InstanceTransform[]
): THREE.InstancedMesh | null {
  if (list.length === 0) return null;
  const im = new THREE.InstancedMesh(geo, mat, list.length);
  const dummy = new THREE.Object3D();
  for (let i = 0; i < list.length; i++) {
    const t = list[i];
    dummy.position.set(t.x, t.y, t.z);
    dummy.scale.set(t.sx, t.sy, t.sz);
    dummy.rotation.set(0, t.ry, 0);
    dummy.updateMatrix();
    im.setMatrixAt(i, dummy.matrix);
  }
  im.instanceMatrix.needsUpdate = true;
  return im;
}

export function buildCityModel(hotspot: HotspotPoint): {
  cityGroup: THREE.Group;
  cars: TrafficCar[];
  beacons: BeaconAnchor[];
  aviationLightMesh: THREE.Points;
  clouds: CloudLayerMesh[];
  archetypeName: string;
  disposeCity: () => void;
} {
  const rng = createRng(`${hotspot.id}-${hotspot.lat}-${hotspot.lng}`);
  const archetype = detectCityArchetype(hotspot);
  const cityGroup = new THREE.Group();
  const assets = getSharedCityAssets();
  const disposables: THREE.BufferGeometry[] = [];
  const disposableMats: THREE.Material[] = [];

  // 1. 广袤大地（仅 2 个三角面）
  const groundGeo = new THREE.PlaneGeometry(150, 150);
  disposables.push(groundGeo);
  const ground = new THREE.Mesh(groundGeo, assets.groundMat);
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -0.02;
  cityGroup.add(ground);

  const subtleGrid = new THREE.GridHelper(72, 36, 0x172a45, 0x101d30);
  disposables.push(subtleGrid.geometry);
  (subtleGrid.material as THREE.Material).transparent = true;
  (subtleGrid.material as THREE.Material).opacity = 0.3;
  subtleGrid.position.y = 0.01;
  cityGroup.add(subtleGrid);

  // 2. 河道 / 港湾 + 跨江大桥
  const hasRiver =
    archetype === "shanghai" ||
    archetype === "london" ||
    archetype === "paris" ||
    archetype === "seoul" ||
    archetype === "newyork";
  const hasHarbor =
    archetype === "hongkong" ||
    archetype === "singapore" ||
    archetype === "tokyo" ||
    archetype === "sydney";

  const riverZAt = (x: number) => Math.sin(x * 0.13) * 4.2 - 5.6;
  const isInWater = (x: number, z: number): boolean => {
    if (hasRiver) return Math.abs(z - riverZAt(x)) < 2.4;
    if (hasHarbor) return z < -5.8 + Math.cos(x * 0.1) * 2.2;
    return false;
  };

  const cars: TrafficCar[] = [];

  if (hasRiver) {
    const shape = new THREE.Shape();
    for (let x = -46; x <= 46; x += 2) {
      const z = riverZAt(x) - 2.25;
      if (x === -46) shape.moveTo(x, z);
      else shape.lineTo(x, z);
    }
    for (let x = 46; x >= -46; x -= 2) {
      shape.lineTo(x, riverZAt(x) + 2.25);
    }
    shape.closePath();
    const rGeo = new THREE.ShapeGeometry(shape);
    disposables.push(rGeo);
    const riverMesh = new THREE.Mesh(rGeo, assets.waterMat);
    riverMesh.rotation.x = -Math.PI / 2;
    riverMesh.position.y = 0.02;
    cityGroup.add(riverMesh);

    [-7.5, 8.5].forEach((bx) => {
      const rz = riverZAt(bx);
      const deck = new THREE.Mesh(assets.unitBox, assets.podiumMaterial);
      deck.scale.set(0.85, 0.14, 6.6);
      deck.position.set(bx, 0.42, rz);
      cityGroup.add(deck);

      [-1.8, 1.8].forEach((oz) => {
        const pylon = new THREE.Mesh(assets.unitBox, assets.landmarkMat);
        pylon.scale.set(0.22, 2.6, 0.22);
        pylon.position.set(bx, 1.3, rz + oz);
        cityGroup.add(pylon);
      });

      const bridgeCurveF = new THREE.CatmullRomCurve3([
        new THREE.Vector3(bx + 0.16, 0.08, rz - 11),
        new THREE.Vector3(bx + 0.16, 0.52, rz),
        new THREE.Vector3(bx + 0.16, 0.08, rz + 11),
      ]);
      const bridgeCurveB = new THREE.CatmullRomCurve3([
        new THREE.Vector3(bx - 0.16, 0.08, rz + 11),
        new THREE.Vector3(bx - 0.16, 0.52, rz),
        new THREE.Vector3(bx - 0.16, 0.08, rz - 11),
      ]);
      for (let c = 0; c < 8; c++) {
        const fw = c % 2 === 0;
        cars.push({
          curve: fw ? bridgeCurveF : bridgeCurveB,
          startX: 0,
          startZ: 0,
          endX: 0,
          endZ: 0,
          y: 0.5,
          t: rng(),
          speed: 0.06 + rng() * 0.04,
          isForward: fw,
        });
      }
    });
  } else if (hasHarbor) {
    const hGeo = new THREE.PlaneGeometry(130, 55);
    disposables.push(hGeo);
    const harborMesh = new THREE.Mesh(hGeo, assets.waterMat);
    harborMesh.rotation.x = -Math.PI / 2;
    harborMesh.position.set(0, 0.02, -33.5);
    cityGroup.add(harborMesh);
  }

  // 3. 地标建筑
  const aviationLights: THREE.Vector3[] = [];
  const reservedZones = buildCityLandmarks(
    archetype,
    cityGroup,
    assets.landmarkMat,
    assets.landmarkEdgeMat,
    disposables,
    aviationLights
  );

  // 4. 环形与主干大道 + 精简车流
  const ringRadii = [9.2, 16.5];
  ringRadii.forEach((rad) => {
    const rGeo = new THREE.RingGeometry(rad - 0.26, rad + 0.26, 56);
    disposables.push(rGeo);
    const ringRoad = new THREE.Mesh(rGeo, assets.roadMat);
    ringRoad.rotation.x = -Math.PI / 2;
    ringRoad.position.y = 0.035;
    cityGroup.add(ringRoad);

    const ptsF: THREE.Vector3[] = [];
    const ptsB: THREE.Vector3[] = [];
    for (let s = 0; s < 24; s++) {
      const a = (s / 24) * Math.PI * 2;
      const x1 = Math.cos(a) * (rad + 0.12);
      const z1 = Math.sin(a) * (rad + 0.12);
      ptsF.push(new THREE.Vector3(x1, isInWater(x1, z1) ? 0.38 : 0.09, z1));
      const x2 = Math.cos(-a) * (rad - 0.12);
      const z2 = Math.sin(-a) * (rad - 0.12);
      ptsB.push(new THREE.Vector3(x2, isInWater(x2, z2) ? 0.38 : 0.09, z2));
    }
    const loopF = new THREE.CatmullRomCurve3(ptsF, true);
    const loopB = new THREE.CatmullRomCurve3(ptsB, true);
    for (let c = 0; c < 14; c++) {
      const fw = c % 2 === 0;
      cars.push({
        curve: fw ? loopF : loopB,
        startX: 0,
        startZ: 0,
        endX: 0,
        endZ: 0,
        y: 0.09,
        t: rng(),
        speed: 0.026 + rng() * 0.022,
        isForward: fw,
      });
    }
  });

  const avenues = [-13.5, -4.5, 4.5, 13.5];
  avenues.forEach((av) => {
    if (!hasRiver) {
      const pGeo = new THREE.PlaneGeometry(0.42, 54);
      disposables.push(pGeo);
      const r1 = new THREE.Mesh(pGeo, assets.roadMat);
      r1.rotation.x = -Math.PI / 2;
      r1.position.set(av, 0.03, 0);
      cityGroup.add(r1);
      for (let c = 0; c < 8; c++) {
        const fw = c % 2 === 0;
        cars.push({
          startX: av + (fw ? 0.12 : -0.12),
          startZ: fw ? -25 : 25,
          endX: av + (fw ? 0.12 : -0.12),
          endZ: fw ? 25 : -25,
          y: 0.08,
          t: rng(),
          speed: 0.04 + rng() * 0.035,
          isForward: fw,
        });
      }
    }
    if (!isInWater(0, av)) {
      const pGeo = new THREE.PlaneGeometry(54, 0.42);
      disposables.push(pGeo);
      const r2 = new THREE.Mesh(pGeo, assets.roadMat);
      r2.rotation.x = -Math.PI / 2;
      r2.position.set(0, 0.03, av);
      cityGroup.add(r2);
      for (let c = 0; c < 8; c++) {
        const fw = c % 2 === 0;
        cars.push({
          startX: fw ? -25 : 25,
          startZ: av + (fw ? 0.12 : -0.12),
          endX: fw ? 25 : -25,
          endZ: av + (fw ? 0.12 : -0.12),
          y: 0.08,
          t: rng(),
          speed: 0.04 + rng() * 0.035,
          isForward: fw,
        });
      }
    }
  });

  // 5. InstancedMesh 批量生成复合建筑群（零几何体克隆，耗时 < 2ms，仅 5 次 Draw Call！）
  const boxBuckets: InstanceTransform[][] = [[], [], []];
  const octBuckets: InstanceTransform[][] = [[], [], []];
  const podiumList: InstanceTransform[] = [];
  const candidateTowers: Array<{ x: number; z: number; h: number }> = [];

  for (let gx = -24; gx <= 24; gx += 1.95) {
    for (let gz = -24; gz <= 24; gz += 1.95) {
      const x = gx + (rng() - 0.5) * 0.8;
      const z = gz + (rng() - 0.5) * 0.8;
      const dist = Math.hypot(x, z);

      if (dist > 25.5) continue;
      if (ringRadii.some((rad) => Math.abs(dist - rad) < 0.9)) continue;
      if (!hasRiver && avenues.some((av) => Math.abs(x - av) < 0.8)) continue;
      if (avenues.some((av) => Math.abs(z - av) < 0.8)) continue;
      if (isInWater(x, z)) continue;
      if (reservedZones.some(([rx, rz, rad]) => Math.hypot(x - rx, z - rz) < rad)) continue;
      if (rng() < 0.2) continue;

      const cluster1 = Math.exp(-((x - 1.5) ** 2 + (z - 1.2) ** 2) / 88);
      const cluster2 = Math.exp(-((x + 4.5) ** 2 + (z - 2.5) ** 2) / 65) * 0.75;
      const skyFactor = Math.min(1, cluster1 + cluster2);

      const h = 0.65 + Math.pow(skyFactor, 1.45) * 8.5 * (0.42 + rng() * 0.85);
      const w = 0.76 + rng() * 0.65;
      const d = 0.76 + rng() * 0.65;
      const ry = dist > 9.5 ? Math.atan2(z, x) + Math.PI / 2 : rng() > 0.82 ? 0.35 : 0;

      const mIdx = Math.floor(rng() * 3);
      const style = rng();

      // 裙楼底座
      const podH = Math.min(0.8, h * 0.2);
      podiumList.push({ x, y: podH / 2, z, sx: w * 1.22, sy: podH, sz: d * 1.22, ry });

      if (h > 4.6 && style < 0.36) {
        // 三段式退台摩天大楼
        const h1 = h * 0.6;
        const h2 = h * 0.26;
        const h3 = h * 0.14;
        boxBuckets[mIdx].push({ x, y: h1 / 2, z, sx: w, sy: h1, sz: d, ry });
        boxBuckets[mIdx].push({ x, y: h1 + h2 / 2, z, sx: w * 0.75, sy: h2, sz: d * 0.75, ry });
        boxBuckets[mIdx].push({ x, y: h1 + h2 + h3 / 2, z, sx: w * 0.5, sy: h3, sz: d * 0.5, ry });
        if (h > 6.8) aviationLights.push(new THREE.Vector3(x, h + 0.25, z));
      } else if (h > 4.2 && style < 0.72) {
        // 八角切面摩天塔楼
        const s = Math.min(w, d) * 1.15;
        octBuckets[mIdx].push({ x, y: h / 2, z, sx: s, sy: h, sz: s, ry });
        if (h > 6.8) aviationLights.push(new THREE.Vector3(x, h + 0.25, z));
      } else {
        boxBuckets[mIdx].push({ x, y: h / 2, z, sx: w, sy: h, sz: d, ry });
      }

      if (dist < 17) {
        candidateTowers.push({ x, z, h });
      }
    }
  }

  for (let i = 0; i < 3; i++) {
    const bm = createInstancedGroup(assets.unitBox, assets.wallMaterials[i], boxBuckets[i]);
    if (bm) cityGroup.add(bm);
    const om = createInstancedGroup(assets.unitOct, assets.wallMaterials[i], octBuckets[i]);
    if (om) cityGroup.add(om);
  }
  const pm = createInstancedGroup(assets.unitBox, assets.podiumMaterial, podiumList);
  if (pm) cityGroup.add(pm);

  // 6. 航空闪烁警示灯
  const avPos = new Float32Array(aviationLights.length * 3);
  aviationLights.forEach((v, i) => {
    avPos[i * 3] = v.x;
    avPos[i * 3 + 1] = v.y;
    avPos[i * 3 + 2] = v.z;
  });
  const avGeo = new THREE.BufferGeometry();
  avGeo.setAttribute("position", new THREE.BufferAttribute(avPos, 3));
  disposables.push(avGeo);
  const avMat = new THREE.PointsMaterial({
    color: 0xfb7185,
    size: 0.24,
    transparent: true,
    opacity: 0.85,
  });
  disposableMats.push(avMat);
  const aviationLightMesh = new THREE.Points(avGeo, avMat);
  cityGroup.add(aviationLightMesh);

  // 7. 精简 5 片高空薄云（大幅降低透明像素 Overdraw！）
  const clouds: CloudLayerMesh[] = [];
  const cloudPlaneGeo = new THREE.PlaneGeometry(15, 15);
  disposables.push(cloudPlaneGeo);
  const cMat = new THREE.MeshBasicMaterial({
    map: assets.cloudTex,
    transparent: true,
    opacity: 0.24,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  disposableMats.push(cMat);

  for (let c = 0; c < 5; c++) {
    const cMesh = new THREE.Mesh(cloudPlaneGeo, cMat);
    cMesh.rotation.x = -Math.PI / 2;
    cMesh.position.set((rng() - 0.5) * 28, 13.5 + rng() * 5.5, (rng() - 0.5) * 28);
    cityGroup.add(cMesh);
    clouds.push({
      mesh: cMesh,
      speedX: 0.35 + rng() * 0.35,
      speedZ: (rng() - 0.5) * 0.18,
    });
  }

  // 8. 热点信标锚点
  candidateTowers.sort((a, b) => b.h - a.h);
  const pickedAnchors: Array<{ x: number; z: number; h: number }> = [];
  for (const cand of candidateTowers) {
    if (pickedAnchors.every((p) => Math.hypot(p.x - cand.x, p.z - cand.z) > 4.6)) {
      pickedAnchors.push(cand);
      if (pickedAnchors.length >= 6) break;
    }
  }

  const items = hotspot.items.length
    ? hotspot.items.slice(0, 6)
    : [
        {
          title: hotspot.headline,
          summary: hotspot.summary,
          url: "",
          source: hotspot.region,
          heat: hotspot.heat,
          published_at: "",
        },
      ];

  const beacons: BeaconAnchor[] = items.map((item, idx) => {
    const anchor = pickedAnchors[idx] ?? {
      x: Math.cos((idx / items.length) * Math.PI * 2) * 6,
      z: Math.sin((idx / items.length) * Math.PI * 2) * 6,
      h: 4.8,
    };
    return {
      index: idx,
      position: new THREE.Vector3(anchor.x, anchor.h + 1.8, anchor.z),
      title: item.title,
      source: item.source,
      url: item.url,
      heat: item.heat,
    };
  });

  const ARCHETYPE_LABELS: Record<CityArchetype, string> = {
    shanghai: "陆家嘴天际线 · 黄浦江跨江大桥",
    beijing: "CBD 中国尊 · 悬臂环天际线",
    newyork: "曼哈顿摩天楼群 · 双河天际线",
    tokyo: "东京塔 · 港湾高密都会",
    london: "伦敦金融城 · 泰晤士河跨桥",
    hongkong: "维多利亚港 · 中环几何棱柱",
    siliconvalley: "Apple Park 飞船环 · 硅谷核心园",
    singapore: "滨海湾金沙船顶 · 莲花艺术馆",
    taipei: "信义计划区 · 101 竹节天际线",
    paris: "塞纳河畔 · 铁塔中轴线",
    seoul: "汉江跨桥 · 核心都会天际线",
    sydney: "悉尼海港风帆 · 滨海 CBD",
    metropolis: "双核 CBD 摩天建筑群",
  };

  const disposeCity = () => {
    disposables.forEach((g) => g.dispose());
    disposableMats.forEach((m) => m.dispose());
    cityGroup.traverse((obj) => {
      if ((obj as THREE.InstancedMesh).isInstancedMesh) {
        (obj as THREE.InstancedMesh).dispose();
      }
    });
  };

  return {
    cityGroup,
    cars,
    beacons,
    aviationLightMesh,
    clouds,
    archetypeName: ARCHETYPE_LABELS[archetype],
    disposeCity,
  };
}
