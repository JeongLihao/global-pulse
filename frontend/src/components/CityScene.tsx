import { useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import {
  ArrowLeft,
  Building2,
  Cloud,
  CloudFog,
  CloudLightning,
  CloudRain,
  CloudSnow,
  Clock,
  ExternalLink,
  RotateCw,
  Sun,
} from "lucide-react";
import type {
  CityWeather,
  EffectMode,
  HotspotPoint,
  TimeOfDayPhase,
  WeatherCondition,
} from "../types";
import { buildCityModel, updateSharedCityAtmosphere } from "../utils/cityGenerator";

interface CitySceneProps {
  hotspot: HotspotPoint;
  effectMode: EffectMode;
  exiting?: boolean;
  onExitToSpace: () => void;
}

function gtaDescentEase(t: number): number {
  const base = 1 - Math.pow(1 - t, 3.1);
  const pulse = Math.sin(t * Math.PI * 2.0) * 0.025 * (1 - t);
  return Math.min(1, Math.max(0, base + pulse));
}

/** 根据 UTC 偏移秒数计算该城市当前的真实当地时间与昼夜阶段 */
function computeLocalClock(utcOffsetSec: number): {
  clockStr: string;
  phase: TimeOfDayPhase;
} {
  const nowUtcMs = Date.now();
  const localDate = new Date(nowUtcMs + utcOffsetSec * 1000);
  const hours = localDate.getUTCHours();
  const mins = localDate.getUTCMinutes();
  const clockStr = `${String(hours).padStart(2, "0")}:${String(mins).padStart(2, "0")}`;

  const decimalHour = hours + mins / 60;
  let phase: TimeOfDayPhase = "night";
  if (decimalHour >= 5.5 && decimalHour < 8.0) phase = "dawn";
  else if (decimalHour >= 8.0 && decimalHour < 16.75) phase = "day";
  else if (decimalHour >= 16.75 && decimalHour < 19.5) phase = "dusk";
  else phase = "night";

  return { clockStr, phase };
}

const PHASE_LABELS: Record<TimeOfDayPhase, string> = {
  dawn: "清晨",
  day: "白昼",
  dusk: "黄昏",
  night: "深夜",
};

const SKY_GRADIENTS: Record<TimeOfDayPhase, string> = {
  dawn: "radial-gradient(ellipse at 72% 14%, #352f5b 0%, #1d2740 48%, #0f1626 100%)",
  day: "radial-gradient(ellipse at 50% 0%, #274873 0%, #18304f 55%, #101f36 100%)",
  dusk: "radial-gradient(ellipse at 24% 12%, #4c2c3f 0%, #232846 48%, #0d1524 100%)",
  night: "radial-gradient(ellipse at 50% 0%, #17253d 0%, #0a111d 65%, #070c15 100%)",
};

const WEATHER_LABELS: Record<WeatherCondition, string> = {
  clear: "晴朗",
  cloudy: "多云",
  fog: "薄雾",
  rain: "降雨",
  snow: "降雪",
  storm: "雷阵雨",
};

// 模块级缓存雪花柔和圆点贴图
let cachedSnowTex: THREE.CanvasTexture | null = null;
function getSnowTexture(): THREE.CanvasTexture {
  if (cachedSnowTex) return cachedSnowTex;
  const c = document.createElement("canvas");
  c.width = 32;
  c.height = 32;
  const ctx = c.getContext("2d")!;
  const g = ctx.createRadialGradient(16, 16, 0, 16, 16, 15);
  g.addColorStop(0, "rgba(255,255,255,0.95)");
  g.addColorStop(0.5, "rgba(224,242,254,0.55)");
  g.addColorStop(1, "rgba(255,255,255,0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 32, 32);
  cachedSnowTex = new THREE.CanvasTexture(c);
  return cachedSnowTex;
}

const PHASE_CYCLE: Array<"auto" | TimeOfDayPhase> = ["auto", "dawn", "day", "dusk", "night"];
const WEATHER_CYCLE: Array<"auto" | WeatherCondition> = [
  "auto",
  "rain",
  "snow",
  "storm",
  "fog",
  "clear",
];

export function CityScene({
  hotspot,
  effectMode,
  exiting = false,
  onExitToSpace,
}: CitySceneProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const beaconDomRefs = useRef<Record<number, HTMLDivElement | null>>({});
  const [activeBeaconIdx, setActiveBeaconIdx] = useState<number>(0);

  // 初始按经度瞬间估算时区，不等接口即可在 0ms 呈现准确的当地昼夜
  const approxOffsetSec = Math.round(hotspot.lng / 15) * 3600;
  const [weather, setWeather] = useState<CityWeather | null>(null);
  const [phaseOverride, setPhaseOverride] = useState<"auto" | TimeOfDayPhase>("auto");
  const [weatherOverride, setWeatherOverride] = useState<"auto" | WeatherCondition>("auto");

  const effectiveOffsetSec = weather?.utc_offset_seconds ?? approxOffsetSec;
  const [localClock, setLocalClock] = useState(() => computeLocalClock(effectiveOffsetSec));

  // 拉取该城市实时天气与精确夏令时时区
  useEffect(() => {
    let cancelled = false;
    setWeather(null);
    setPhaseOverride("auto");
    setWeatherOverride("auto");

    fetch(`/api/weather?lat=${hotspot.lat}&lng=${hotspot.lng}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((data: CityWeather | null) => {
        if (!cancelled && data) {
          setWeather(data);
          setLocalClock(computeLocalClock(data.utc_offset_seconds));
        }
      })
      .catch(() => {});

    return () => {
      cancelled = true;
    };
  }, [hotspot.lat, hotspot.lng]);

  // 每 15 秒刷新一次当地时间分钟读数
  useEffect(() => {
    setLocalClock(computeLocalClock(effectiveOffsetSec));
    const timer = window.setInterval(() => {
      setLocalClock(computeLocalClock(effectiveOffsetSec));
    }, 15000);
    return () => window.clearInterval(timer);
  }, [effectiveOffsetSec]);

  const effectivePhase: TimeOfDayPhase =
    phaseOverride === "auto" ? localClock.phase : phaseOverride;
  const effectiveCondition: WeatherCondition =
    weatherOverride === "auto" ? (weather?.condition ?? "clear") : weatherOverride;

  const cityData = useMemo(() => buildCityModel(hotspot), [hotspot]);
  const focusTargetRef = useRef<THREE.Vector3>(new THREE.Vector3(0, 2.6, 0));
  const exitingRef = useRef(exiting);
  exitingRef.current = exiting;

  // 将最新昼夜与天气状态同步给动画循环引用，无需重建 WebGL 场景！
  const atmosphereRef = useRef({
    phase: effectivePhase,
    condition: effectiveCondition,
    windKmh: weather?.wind_kmh ?? 12,
  });
  atmosphereRef.current = {
    phase: effectivePhase,
    condition: effectiveCondition,
    windKmh: weather?.wind_kmh ?? 12,
  };

  useEffect(() => {
    const isWet = effectiveCondition === "rain" || effectiveCondition === "storm";
    updateSharedCityAtmosphere(effectivePhase, isWet);
  }, [effectivePhase, effectiveCondition]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onExitToSpace();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onExitToSpace]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const width = container.clientWidth;
    const height = container.clientHeight;
    const isUltra = effectMode === "ultra";

    const scene = new THREE.Scene();
    const fog = new THREE.FogExp2(0x0a111d, 0.018);
    scene.fog = fog;

    const camera = new THREE.PerspectiveCamera(58, width / height, 0.2, 180);
    camera.position.set(0.5, 48, 3.8);

    const renderer = new THREE.WebGLRenderer({
      antialias: isUltra,
      alpha: true,
      powerPreference: "high-performance",
    });
    renderer.setSize(width, height);
    renderer.setPixelRatio(isUltra ? Math.min(window.devicePixelRatio, 1.5) : 1);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.15;
    container.appendChild(renderer.domElement);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.055;
    controls.maxPolarAngle = Math.PI / 2 - 0.06;
    controls.minPolarAngle = 0.18;
    controls.minDistance = 7.5;
    controls.maxDistance = 38;
    controls.target.set(0, 2.6, 0);
    controls.autoRotate = true;
    controls.autoRotateSpeed = 0.45;

    // 动态可调灯光组
    const hemiLight = new THREE.HemisphereLight(0x7dd3fc, 0x0f172a, 1.2);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(0xbae6fd, 1.65);
    keyLight.position.set(22, 32, 18);
    scene.add(keyLight);

    const warmRim = new THREE.DirectionalLight(0xfbbf24, 0.95);
    warmRim.position.set(-22, 15, -20);
    scene.add(warmRim);

    scene.add(cityData.cityGroup);

    // 摩天楼顶热点光柱
    const accentHex =
      hotspot.category === "finance"
        ? (hotspot.change_pct ?? 0) >= 0
          ? 0x10b981
          : 0xf43f5e
        : hotspot.category === "trends"
          ? 0xf59e0b
          : 0x22d3ee;

    const beamMeshes: THREE.Mesh[] = [];
    cityData.beacons.forEach((b) => {
      const beamGeo = new THREE.CylinderGeometry(0.02, 0.16, 4.5, 12, 1, true);
      const beamMat = new THREE.MeshBasicMaterial({
        color: accentHex,
        transparent: true,
        opacity: 0.4,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const beam = new THREE.Mesh(beamGeo, beamMat);
      beam.position.set(b.position.x, b.position.y - 0.5, b.position.z);
      scene.add(beam);
      beamMeshes.push(beam);

      const ringGeo = new THREE.RingGeometry(0.26, 0.4, 20);
      const ringMat = new THREE.MeshBasicMaterial({
        color: accentHex,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.85,
      });
      const ring = new THREE.Mesh(ringGeo, ringMat);
      ring.rotation.x = -Math.PI / 2;
      ring.position.set(b.position.x, b.position.y - 1.75, b.position.z);
      scene.add(ring);
      beamMeshes.push(ring);
    });

    // InstancedMesh 车流
    const carCount = isUltra ? cityData.cars.length : Math.floor(cityData.cars.length * 0.55);
    const carGeo = new THREE.BoxGeometry(0.11, 0.055, 0.44);
    const carMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    const carInstanced = new THREE.InstancedMesh(carGeo, carMat, carCount);
    const dummy = new THREE.Object3D();
    const colorCyan = new THREE.Color(0xbae6fd);
    const colorAmber = new THREE.Color(0xfbbf24);

    for (let i = 0; i < carCount; i++) {
      carInstanced.setColorAt(i, cityData.cars[i].isForward ? colorCyan : colorAmber);
    }
    if (carInstanced.instanceColor) carInstanced.instanceColor.needsUpdate = true;
    scene.add(carInstanced);

    // ========= 实时天气粒子层（单次 DrawCall，非雨雪天气自动隐藏零开销） =========
    // 1. 雨丝系统（LineSegments）
    const rainCount = isUltra ? 360 : 180;
    const rainPositions = new Float32Array(rainCount * 6);
    const rainSeeds = new Float32Array(rainCount * 3);
    for (let i = 0; i < rainCount; i++) {
      const rx = (Math.random() - 0.5) * 44;
      const ry = Math.random() * 26;
      const rz = (Math.random() - 0.5) * 44;
      rainSeeds[i * 3] = rx;
      rainSeeds[i * 3 + 1] = ry;
      rainSeeds[i * 3 + 2] = rz;
    }
    const rainGeo = new THREE.BufferGeometry();
    rainGeo.setAttribute("position", new THREE.BufferAttribute(rainPositions, 3));
    const rainMat = new THREE.LineBasicMaterial({
      color: 0x93c5fd,
      transparent: true,
      opacity: 0.48,
      depthWrite: false,
    });
    const rainLines = new THREE.LineSegments(rainGeo, rainMat);
    rainLines.visible = false;
    scene.add(rainLines);

    // 2. 飘雪系统（Points）
    const snowCount = isUltra ? 320 : 160;
    const snowPositions = new Float32Array(snowCount * 3);
    for (let i = 0; i < snowCount; i++) {
      snowPositions[i * 3] = (Math.random() - 0.5) * 44;
      snowPositions[i * 3 + 1] = Math.random() * 24;
      snowPositions[i * 3 + 2] = (Math.random() - 0.5) * 44;
    }
    const snowGeo = new THREE.BufferGeometry();
    snowGeo.setAttribute("position", new THREE.BufferAttribute(snowPositions, 3));
    const snowMat = new THREE.PointsMaterial({
      map: getSnowTexture(),
      size: 0.34,
      transparent: true,
      opacity: 0.85,
      depthWrite: false,
    });
    const snowPoints = new THREE.Points(snowGeo, snowMat);
    snowPoints.visible = false;
    scene.add(snowPoints);

    const descentCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0.4, 48, 3.2),
      new THREE.Vector3(4.8, 29, 8.8),
      new THREE.Vector3(10.6, 17.5, 14.8),
      new THREE.Vector3(14.5, 12.2, 20.2),
    ]);

    let introProgress = 0;
    let exitProgress = 0;
    let userTouched = false;
    let lightningFlash = 0;
    let nextLightningAt = 3.5;

    controls.addEventListener("start", () => {
      userTouched = true;
    });

    const handleResize = () => {
      if (!container) return;
      const w = container.clientWidth;
      const h = container.clientHeight;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    window.addEventListener("resize", handleResize);

    // 预设目标颜色对象复用，零 GC
    const targetFogCol = new THREE.Color();
    const targetHemiSky = new THREE.Color();
    const targetHemiGnd = new THREE.Color();
    const targetKeyCol = new THREE.Color();
    const targetKeyPos = new THREE.Vector3();
    const targetRimCol = new THREE.Color();

    const clock = new THREE.Clock();
    const projVec = new THREE.Vector3();
    const ptVec = new THREE.Vector3();
    const tanVec = new THREE.Vector3();
    let rafId = 0;

    const animate = () => {
      rafId = requestAnimationFrame(animate);
      const dt = Math.min(clock.getDelta(), 0.05);
      const elapsed = clock.getElapsedTime();

      if (exitingRef.current) {
        exitProgress = Math.min(1, exitProgress + dt * 2.1);
        const e = exitProgress * exitProgress;
        camera.position.y += dt * (28 + e * 65);
        camera.position.x *= 1 - dt * 1.4;
        camera.position.z *= 1 - dt * 1.4;
        camera.fov = THREE.MathUtils.lerp(camera.fov, 64, dt * 4.5);
        camera.updateProjectionMatrix();
      } else if (!userTouched && introProgress < 1) {
        introProgress = Math.min(1, introProgress + dt * 0.62);
        const eased = gtaDescentEase(introProgress);
        camera.position.copy(descentCurve.getPointAt(eased));
        camera.fov = THREE.MathUtils.lerp(58, 43, eased);
        camera.updateProjectionMatrix();
      }

      controls.target.lerp(focusTargetRef.current, 0.065);
      controls.update();

      // ========= 平滑插值昼夜天光与雾效 =========
      const { phase, condition, windKmh } = atmosphereRef.current;
      let targetHemiInt = 1.15;
      let targetKeyInt = 1.5;
      let targetRimInt = 0.9;

      if (phase === "dawn") {
        targetFogCol.set("#182238");
        targetHemiSky.set("#fda4af");
        targetHemiGnd.set("#1e293b");
        targetKeyCol.set("#fdba74");
        targetKeyPos.set(26, 11, -14);
        targetRimCol.set("#818cf8");
        targetHemiInt = 1.35;
        targetKeyInt = 1.85;
      } else if (phase === "day") {
        targetFogCol.set("#172b46");
        targetHemiSky.set("#bae6fd");
        targetHemiGnd.set("#1e3a5f");
        targetKeyCol.set("#f0f9ff");
        targetKeyPos.set(18, 36, 20);
        targetRimCol.set("#7dd3fc");
        targetHemiInt = 1.8;
        targetKeyInt = 2.15;
        targetRimInt = 0.95;
      } else if (phase === "dusk") {
        targetFogCol.set("#1c1f33");
        targetHemiSky.set("#fb923c");
        targetHemiGnd.set("#1e1b4b");
        targetKeyCol.set("#f59e0b");
        targetKeyPos.set(-28, 10, -16);
        targetRimCol.set("#38bdf8");
        targetHemiInt = 1.4;
        targetKeyInt = 2.1;
      } else {
        targetFogCol.set("#0a111d");
        targetHemiSky.set("#60a5fa");
        targetHemiGnd.set("#0f172a");
        targetKeyCol.set("#93c5fd");
        targetKeyPos.set(20, 30, 16);
        targetRimCol.set("#fbbf24");
        targetHemiInt = 1.1;
        targetKeyInt = 1.45;
      }

      // 阴雨雾天气柔化直射光并加深雾气浓度
      const isOvercast = condition !== "clear";
      if (isOvercast) targetKeyInt *= 0.72;
      const targetFogDensity =
        condition === "fog"
          ? 0.031
          : condition === "rain" || condition === "storm"
            ? 0.023
            : 0.017;

      // 雷阵雨闪电微光
      if (condition === "storm") {
        if (elapsed > nextLightningAt) {
          lightningFlash = 1.8;
          nextLightningAt = elapsed + 3.2 + Math.random() * 5.0;
        }
      }
      if (lightningFlash > 0.01) {
        lightningFlash *= Math.exp(-dt * 9.0);
      } else {
        lightningFlash = 0;
      }

      const lerpRate = Math.min(1, dt * 3.5);
      fog.color.lerp(targetFogCol, lerpRate);
      fog.density = THREE.MathUtils.lerp(fog.density, targetFogDensity, lerpRate);
      hemiLight.color.lerp(targetHemiSky, lerpRate);
      hemiLight.groundColor.lerp(targetHemiGnd, lerpRate);
      hemiLight.intensity =
        THREE.MathUtils.lerp(hemiLight.intensity, targetHemiInt, lerpRate) + lightningFlash;
      keyLight.color.lerp(targetKeyCol, lerpRate);
      keyLight.position.lerp(targetKeyPos, lerpRate);
      keyLight.intensity = THREE.MathUtils.lerp(keyLight.intensity, targetKeyInt, lerpRate);
      warmRim.color.lerp(targetRimCol, lerpRate);
      warmRim.intensity = THREE.MathUtils.lerp(warmRim.intensity, targetRimInt, lerpRate);

      // ========= 更新天气粒子 =========
      const showRain = condition === "rain" || condition === "storm";
      rainLines.visible = showRain;
      if (showRain) {
        const windDrift = Math.min(0.35, windKmh * 0.009);
        const fallSpeed = condition === "storm" ? 32 : 24;
        const streakLen = condition === "storm" ? 1.35 : 0.95;
        const arr = rainGeo.attributes.position.array as Float32Array;
        for (let i = 0; i < rainCount; i++) {
          let ry = rainSeeds[i * 3 + 1] - dt * fallSpeed;
          let rx = rainSeeds[i * 3] + dt * windDrift * 8;
          if (ry < 0) {
            ry += 26;
            rx = (Math.random() - 0.5) * 44;
          }
          rainSeeds[i * 3] = rx;
          rainSeeds[i * 3 + 1] = ry;
          const rz = rainSeeds[i * 3 + 2];

          const base = i * 6;
          arr[base] = rx;
          arr[base + 1] = ry;
          arr[base + 2] = rz;
          arr[base + 3] = rx - windDrift * streakLen;
          arr[base + 4] = ry + streakLen;
          arr[base + 5] = rz;
        }
        rainGeo.attributes.position.needsUpdate = true;
      }

      const showSnow = condition === "snow";
      snowPoints.visible = showSnow;
      if (showSnow) {
        const arr = snowGeo.attributes.position.array as Float32Array;
        for (let i = 0; i < snowCount; i++) {
          let sy = arr[i * 3 + 1] - dt * 2.6;
          let sx = arr[i * 3] + Math.sin(elapsed * 1.5 + i) * dt * 0.8;
          if (sy < 0) {
            sy = 24;
            sx = (Math.random() - 0.5) * 44;
          }
          arr[i * 3] = sx;
          arr[i * 3 + 1] = sy;
        }
        snowGeo.attributes.position.needsUpdate = true;
      }

      // 车流更新
      for (let i = 0; i < carCount; i++) {
        const car = cityData.cars[i];
        car.t = (car.t + dt * car.speed) % 1;
        if (car.curve) {
          car.curve.getPointAt(car.t, ptVec);
          car.curve.getTangentAt(car.t, tanVec);
          dummy.position.copy(ptVec);
          dummy.lookAt(ptVec.x + tanVec.x, ptVec.y + tanVec.y, ptVec.z + tanVec.z);
        } else {
          const cx = car.startX + (car.endX - car.startX) * car.t;
          const cz = car.startZ + (car.endZ - car.startZ) * car.t;
          dummy.position.set(cx, car.y, cz);
          dummy.rotation.set(0, Math.atan2(car.endX - car.startX, car.endZ - car.startZ), 0);
        }
        dummy.updateMatrix();
        carInstanced.setMatrixAt(i, dummy.matrix);
      }
      carInstanced.instanceMatrix.needsUpdate = true;

      // 高空薄云飘动与阴云浓度联动
      const cloudOpacityTarget =
        condition === "fog" ? 0.38 : condition === "clear" ? 0.18 : 0.32;
      for (const cl of cityData.clouds) {
        cl.mesh.position.x += dt * cl.speedX;
        cl.mesh.position.z += dt * cl.speedZ;
        if (cl.mesh.position.x > 24) cl.mesh.position.x = -24;
        if (cl.mesh.position.z > 24) cl.mesh.position.z = -24;
        if (cl.mesh.position.z < -24) cl.mesh.position.z = 24;
        (cl.mesh.material as THREE.MeshBasicMaterial).opacity = cloudOpacityTarget;
      }

      // 夜间/黄昏闪烁航空红灯，白昼减弱
      const avBase = phase === "day" ? 0.15 : 0.42;
      (cityData.aviationLightMesh.material as THREE.PointsMaterial).opacity =
        avBase + 0.52 * (0.5 + 0.5 * Math.sin(elapsed * 3.4));

      const introAlpha = exitingRef.current
        ? Math.max(0, 1 - exitProgress * 3)
        : Math.min(1, Math.max(0, (introProgress - 0.25) / 0.45));
      const halfW = renderer.domElement.clientWidth / 2;
      const halfH = renderer.domElement.clientHeight / 2;

      cityData.beacons.forEach((b) => {
        const el = beaconDomRefs.current[b.index];
        if (!el) return;
        projVec.copy(b.position).project(camera);
        if (projVec.z > 1 || introAlpha <= 0.02) {
          el.style.visibility = "hidden";
          return;
        }
        const x = projVec.x * halfW + halfW;
        const y = -projVec.y * halfH + halfH;
        el.style.visibility = "visible";
        el.style.opacity = introAlpha.toFixed(2);
        el.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0) translate(-50%, -100%)`;
      });

      renderer.render(scene, camera);
    };
    animate();

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener("resize", handleResize);
      controls.dispose();
      carGeo.dispose();
      carMat.dispose();
      carInstanced.dispose();
      rainGeo.dispose();
      rainMat.dispose();
      snowGeo.dispose();
      snowMat.dispose();
      beamMeshes.forEach((bm) => {
        bm.geometry.dispose();
        (bm.material as THREE.Material).dispose();
      });
      cityData.disposeCity();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, [cityData, effectMode, hotspot]);

  const handleSelectBeacon = (idx: number) => {
    setActiveBeaconIdx(idx);
    const b = cityData.beacons[idx];
    if (b) {
      focusTargetRef.current.set(b.position.x * 0.55, 2.8, b.position.z * 0.55);
    }
  };

  const cyclePhase = () => {
    const nextIdx = (PHASE_CYCLE.indexOf(phaseOverride) + 1) % PHASE_CYCLE.length;
    setPhaseOverride(PHASE_CYCLE[nextIdx]);
  };

  const cycleWeather = () => {
    const nextIdx = (WEATHER_CYCLE.indexOf(weatherOverride) + 1) % WEATHER_CYCLE.length;
    setWeatherOverride(WEATHER_CYCLE[nextIdx]);
  };

  const WeatherIcon =
    effectiveCondition === "rain"
      ? CloudRain
      : effectiveCondition === "snow"
        ? CloudSnow
        : effectiveCondition === "storm"
          ? CloudLightning
          : effectiveCondition === "fog"
            ? CloudFog
            : effectiveCondition === "cloudy"
              ? Cloud
              : Sun;

  const badgeTone =
    hotspot.category === "finance"
      ? (hotspot.change_pct ?? 0) >= 0
        ? "border-emerald-400/50 bg-emerald-500/15 text-emerald-200"
        : "border-rose-400/50 bg-rose-500/15 text-rose-200"
      : hotspot.category === "trends"
        ? "border-amber-400/50 bg-amber-500/15 text-amber-200"
        : "border-cyan-400/50 bg-cyan-500/15 text-cyan-200";

  const displayWeatherLabel =
    weatherOverride === "auto"
      ? (weather?.condition_label ?? "同步中")
      : `${WEATHER_LABELS[weatherOverride]} (预览)`;

  return (
    <div
      style={{ background: SKY_GRADIENTS[effectivePhase] }}
      className="relative h-full w-full overflow-hidden transition-[background] duration-700"
    >
      <div ref={containerRef} className="h-full w-full" />

      {/* 城市上空 3D 锚定热点全息信标卡片 */}
      <div className="pointer-events-none absolute inset-0 overflow-hidden">
        {cityData.beacons.map((b) => {
          const isActive = activeBeaconIdx === b.index;
          return (
            <div
              key={b.index}
              ref={(el) => {
                beaconDomRefs.current[b.index] = el;
              }}
              className="pointer-events-auto absolute top-0 left-0 z-20 transition-opacity duration-150"
            >
              <button
                onClick={() => handleSelectBeacon(b.index)}
                className={`group flex flex-col items-start gap-0.5 rounded-xl border px-3 py-1.5 text-left transition-colors duration-150 cursor-pointer shadow-xl ${
                  isActive
                    ? `${badgeTone} scale-105 bg-[#121e33]/95`
                    : "border-slate-700/80 bg-[#0f1726]/94 text-slate-200 hover:border-sky-400/50 hover:bg-[#152036]"
                }`}
              >
                <div className="flex items-center gap-1.5 text-[10px] font-mono text-slate-400">
                  <span className="font-semibold text-sky-400">#{b.index + 1}</span>
                  <span>{b.source}</span>
                </div>
                <div className="max-w-[190px] truncate text-xs font-medium text-slate-100">
                  {b.title}
                </div>
                {isActive && b.url && (
                  <a
                    href={b.url}
                    target="_blank"
                    rel="noreferrer"
                    onClick={(e) => e.stopPropagation()}
                    className="mt-0.5 inline-flex items-center gap-1 text-[10px] text-sky-300 hover:text-sky-200"
                  >
                    <span>打开原文</span>
                    <ExternalLink className="h-2.5 w-2.5" />
                  </a>
                )}
              </button>
              <div className="mx-auto h-3 w-px bg-gradient-to-b from-sky-400/70 to-transparent" />
            </div>
          );
        })}
      </div>

      {/* 左上角城市沙盘状态栏 & 当地实时时间昼夜 + 实时天气粒子控制 */}
      <div className="fixed top-20 left-4 z-30 flex flex-wrap items-center gap-2">
        <button
          onClick={onExitToSpace}
          className="flex items-center gap-1.5 rounded-xl border border-sky-400/45 bg-[#121a2b]/95 px-3.5 py-2 text-xs font-medium text-sky-200 shadow-lg hover:bg-sky-900/50 transition-colors cursor-pointer"
        >
          <ArrowLeft className="h-3.5 w-3.5 text-sky-400" />
          <span>返回太空地球 (Esc)</span>
        </button>

        <div className="flex items-center gap-2 rounded-xl border border-slate-700/70 bg-[#121924]/95 px-3 py-2 text-xs shadow-lg">
          <Building2 className="h-3.5 w-3.5 text-cyan-400" />
          <span className="font-semibold text-slate-100">{hotspot.region}</span>
          <span className="text-slate-500">·</span>
          <span className="text-slate-400">{cityData.archetypeName}</span>
          <span className="ml-1 hidden sm:inline-flex items-center gap-1 rounded bg-slate-800/90 px-1.5 py-0.5 text-[10px] text-slate-400">
            <RotateCw className="h-2.5 w-2.5" />
            360° 旋转
          </span>
        </div>

        {/* 当地时间与昼夜光影胶囊（点击可手动循环预览 清晨/白昼/黄昏/深夜） */}
        <button
          onClick={cyclePhase}
          title="默认同步当地真实时区时间，点击可切换预览清晨/白昼/黄昏/深夜天色"
          className="flex items-center gap-1.5 rounded-xl border border-slate-700/70 bg-[#121924]/95 px-3 py-2 text-xs text-slate-200 hover:border-amber-400/50 transition-colors cursor-pointer shadow-lg"
        >
          <Clock className="h-3.5 w-3.5 text-amber-300" />
          <span className="font-mono">{localClock.clockStr}</span>
          <span className="text-slate-500">·</span>
          <span className="text-amber-200">
            {phaseOverride === "auto"
              ? PHASE_LABELS[effectivePhase]
              : `${PHASE_LABELS[effectivePhase]} (预览)`}
          </span>
        </button>

        {/* 当地实时天气与粒子胶囊（点击可手动预览 降雨/降雪/雷阵雨/薄雾） */}
        <button
          onClick={cycleWeather}
          title="默认同步当地实时天气，点击可手动预览降雨/降雪/雷阵雨/薄雾效果"
          className="flex items-center gap-1.5 rounded-xl border border-slate-700/70 bg-[#121924]/95 px-3 py-2 text-xs text-slate-200 hover:border-sky-400/50 transition-colors cursor-pointer shadow-lg"
        >
          <WeatherIcon className="h-3.5 w-3.5 text-sky-300" />
          <span>{displayWeatherLabel}</span>
          {weather && (
            <>
              <span className="text-slate-500">·</span>
              <span className="font-mono text-sky-200">{weather.temperature_c}°C</span>
            </>
          )}
        </button>
      </div>
    </div>
  );
}
