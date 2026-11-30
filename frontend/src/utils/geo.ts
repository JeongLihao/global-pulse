import * as THREE from "three";

/**
 * 经纬度转 Three.js 球面坐标
 * Three.js SphereGeometry 默认纹理映射：lng=-180..180 对应 phi
 */
export function latLngToVector3(lat: number, lng: number, radius: number): THREE.Vector3 {
  const phi = (90 - lat) * (Math.PI / 180);
  const theta = (lng + 180) * (Math.PI / 180);

  const x = -radius * Math.sin(phi) * Math.cos(theta);
  const z = radius * Math.sin(phi) * Math.sin(theta);
  const y = radius * Math.cos(phi);

  return new THREE.Vector3(x, y, z);
}

/**
 * 精简全球主要大陆轮廓（[lng, lat] 多边形），用于零外网依赖生成高质感地球纹理
 */
const CONTINENTS: Array<Array<[number, number]>> = [
  // 北美洲
  [
    [-168, 65], [-160, 71], [-140, 70], [-125, 71], [-110, 73], [-95, 74],
    [-80, 70], [-65, 62], [-55, 52], [-66, 44], [-75, 35], [-81, 25],
    [-90, 29], [-97, 26], [-96, 19], [-88, 21], [-83, 10], [-78, 8],
    [-85, 11], [-93, 15], [-105, 20], [-112, 28], [-117, 32], [-124, 40],
    [-125, 49], [-135, 58], [-152, 60], [-165, 60],
  ],
  // 格陵兰
  [
    [-52, 60], [-42, 60], [-22, 70], [-18, 81], [-45, 83], [-68, 77], [-56, 68],
  ],
  // 南美洲
  [
    [-78, 9], [-72, 12], [-62, 10], [-50, 1], [-35, -6], [-38, -15],
    [-41, -22], [-48, -28], [-54, -34], [-62, -40], [-67, -50], [-70, -55],
    [-75, -52], [-74, -42], [-71, -30], [-71, -18], [-81, -5], [-79, 2],
  ],
  // 欧洲
  [
    [-9, 37], [-9, 43], [-2, 43], [-4, 48], [2, 51], [8, 54], [10, 58],
    [5, 61], [15, 69], [28, 71], [42, 68], [60, 68], [60, 52], [45, 44],
    [38, 45], [29, 41], [23, 37], [18, 40], [15, 38], [12, 44], [6, 43],
    [3, 42], [-5, 36],
  ],
  // 英国与爱尔兰
  [
    [-6, 50], [1, 51], [1, 53], [-2, 58], [-6, 58], [-6, 54],
  ],
  // 非洲
  [
    [-6, 36], [10, 37], [12, 33], [25, 32], [32, 31], [43, 12], [51, 12],
    [45, 2], [40, -10], [35, -24], [28, -33], [18, -35], [14, -22],
    [12, -6], [9, 4], [2, 6], [-8, 4], [-17, 15], [-16, 23], [-10, 31],
  ],
  // 马达加斯加
  [
    [44, -25], [47, -25], [50, -15], [48, -12], [44, -18],
  ],
  // 亚洲主体
  [
    [27, 41], [40, 42], [48, 40], [54, 37], [55, 26], [44, 13], [59, 22],
    [68, 24], [73, 18], [77, 8], [82, 16], [89, 22], [96, 16], [100, 13],
    [104, 2], [104, 10], [109, 12], [108, 21], [116, 22], [122, 31],
    [120, 35], [122, 39], [126, 35], [129, 35], [129, 40], [135, 44],
    [141, 53], [156, 51], [162, 60], [178, 66], [160, 70], [135, 72],
    [105, 77], [80, 73], [62, 69], [60, 52], [48, 45], [36, 45],
  ],
  // 日本列岛
  [
    [130, 32], [136, 34], [140, 36], [142, 41], [145, 44], [141, 45],
    [139, 39], [135, 36], [130, 34],
  ],
  // 台湾
  [
    [120.2, 22.0], [121.5, 22.7], [121.9, 25.1], [120.8, 24.8], [120.1, 23.2],
  ],
  // 东南亚群岛（苏门答腊、爪哇、婆罗洲、菲律宾）
  [
    [95, 5], [104, -2], [105, -6], [114, -8], [114, -7], [105, -5], [98, 2],
  ],
  [
    [109, 1], [117, 6], [118, 2], [115, -3], [110, -2],
  ],
  [
    [120, 18], [123, 14], [126, 7], [122, 7], [120, 14],
  ],
  // 澳大利亚
  [
    [114, -22], [122, -17], [131, -12], [136, -12], [142, -11], [146, -18],
    [153, -26], [151, -34], [146, -39], [138, -36], [129, -32], [115, -34],
  ],
  // 新西兰
  [
    [167, -46], [174, -41], [178, -38], [174, -35], [171, -42],
  ],
];

/** 主要城市夜间微光集群 */
const CITY_LIGHTS: Array<[number, number, number]> = [
  [-74, 40.7, 1.0], [-87.6, 41.8, 0.8], [-122.4, 37.7, 0.9], [-118.2, 34.0, 0.9],
  [-79.3, 43.6, 0.7], [-99.1, 19.4, 0.8], [-46.6, -23.5, 0.9], [-58.3, -34.6, 0.7],
  [-0.1, 51.5, 1.0], [2.3, 48.8, 0.95], [13.4, 52.5, 0.85], [8.6, 50.1, 0.8],
  [4.9, 52.3, 0.8], [12.4, 41.9, 0.75], [-3.7, 40.4, 0.75], [37.6, 55.7, 0.9],
  [31.2, 30.0, 0.85], [3.3, 6.5, 0.7], [28.0, -26.2, 0.7], [55.2, 25.2, 0.85],
  [72.8, 19.0, 0.95], [77.2, 28.6, 0.95], [103.8, 1.35, 0.9], [100.5, 13.7, 0.8],
  [116.4, 39.9, 1.0], [121.4, 31.2, 1.0], [114.1, 22.3, 0.95], [114.0, 22.5, 0.95],
  [121.5, 25.0, 0.85], [126.9, 37.5, 0.95], [139.6, 35.6, 1.0], [135.5, 34.6, 0.85],
  [151.2, -33.8, 0.8], [144.9, -37.8, 0.7],
];

/**
 * 生成程序化高质感深色地球纹理（白天/夜间双贴图）
 */
export function createEarthTextures(): {
  dayTexture: THREE.CanvasTexture;
  nightTexture: THREE.CanvasTexture;
} {
  const width = 2048;
  const height = 1024;

  const project = (lng: number, lat: number): [number, number] => {
    const x = ((lng + 180) / 360) * width;
    const y = ((90 - lat) / 180) * height;
    return [x, y];
  };

  // 1. 日间科技暗色调地球纹理
  const dayCanvas = document.createElement("canvas");
  dayCanvas.width = width;
  dayCanvas.height = height;
  const dCtx = dayCanvas.getContext("2d")!;

  const oceanGrad = dCtx.createLinearGradient(0, 0, 0, height);
  oceanGrad.addColorStop(0, "#122238");
  oceanGrad.addColorStop(0.5, "#172b47");
  oceanGrad.addColorStop(1, "#101e33");
  dCtx.fillStyle = oceanGrad;
  dCtx.fillRect(0, 0, width, height);

  // 细腻经纬网格
  dCtx.strokeStyle = "rgba(56, 189, 248, 0.16)";
  dCtx.lineWidth = 1.2;
  for (let lng = -180; lng <= 180; lng += 15) {
    const [x] = project(lng, 0);
    dCtx.beginPath();
    dCtx.moveTo(x, 0);
    dCtx.lineTo(x, height);
    dCtx.stroke();
  }
  for (let lat = -75; lat <= 75; lat += 15) {
    const [, y] = project(0, lat);
    dCtx.beginPath();
    dCtx.moveTo(0, y);
    dCtx.lineTo(width, y);
    dCtx.stroke();
  }

  // 绘制大陆填充与发光海岸线
  dCtx.fillStyle = "#253b5c";
  dCtx.strokeStyle = "rgba(56, 189, 248, 0.85)";
  dCtx.lineWidth = 2.4;
  for (const poly of CONTINENTS) {
    dCtx.beginPath();
    poly.forEach(([lng, lat], i) => {
      const [x, y] = project(lng, lat);
      if (i === 0) dCtx.moveTo(x, y);
      else dCtx.lineTo(x, y);
    });
    dCtx.closePath();
    dCtx.fill();
    dCtx.stroke();
  }

  // 2. 夜间城市灯光点阵纹理（保留清晰轮廓与深蓝夜海，避免黑球）
  const nightCanvas = document.createElement("canvas");
  nightCanvas.width = width;
  nightCanvas.height = height;
  const nCtx = nightCanvas.getContext("2d")!;
  nCtx.fillStyle = "#0e1a2b";
  nCtx.fillRect(0, 0, width, height);

  nCtx.strokeStyle = "rgba(56, 189, 248, 0.09)";
  nCtx.lineWidth = 1;
  for (let lng = -180; lng <= 180; lng += 15) {
    const [x] = project(lng, 0);
    nCtx.beginPath();
    nCtx.moveTo(x, 0);
    nCtx.lineTo(x, height);
    nCtx.stroke();
  }
  for (let lat = -75; lat <= 75; lat += 15) {
    const [, y] = project(0, lat);
    nCtx.beginPath();
    nCtx.moveTo(0, y);
    nCtx.lineTo(width, y);
    nCtx.stroke();
  }

  nCtx.fillStyle = "#192942";
  nCtx.strokeStyle = "rgba(56, 189, 248, 0.45)";
  nCtx.lineWidth = 1.6;
  for (const poly of CONTINENTS) {
    nCtx.beginPath();
    poly.forEach(([lng, lat], i) => {
      const [x, y] = project(lng, lat);
      if (i === 0) nCtx.moveTo(x, y);
      else nCtx.lineTo(x, y);
    });
    nCtx.closePath();
    nCtx.fill();
    nCtx.stroke();
  }

  for (const [lng, lat, intensity] of CITY_LIGHTS) {
    const [x, y] = project(lng, lat);
    const r = 14 * intensity;
    const grad = nCtx.createRadialGradient(x, y, 0, x, y, r);
    grad.addColorStop(0, `rgba(251, 191, 36, ${0.85 * intensity})`);
    grad.addColorStop(0.4, `rgba(245, 158, 11, ${0.35 * intensity})`);
    grad.addColorStop(1, "rgba(245, 158, 11, 0)");
    nCtx.fillStyle = grad;
    nCtx.beginPath();
    nCtx.arc(x, y, r, 0, Math.PI * 2);
    nCtx.fill();
  }

  const dayTexture = new THREE.CanvasTexture(dayCanvas);
  dayTexture.colorSpace = THREE.SRGBColorSpace;
  const nightTexture = new THREE.CanvasTexture(nightCanvas);
  nightTexture.colorSpace = THREE.SRGBColorSpace;

  return { dayTexture, nightTexture };
}
