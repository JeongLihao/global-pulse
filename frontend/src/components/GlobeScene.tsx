import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import type {
  ArcLink,
  EffectMode,
  HotspotPoint,
  SatelliteNode,
  SelectionState,
} from "../types";
import { latLngToVector3 } from "../utils/geo";

interface GlobeSceneProps {
  hotspots: HotspotPoint[];
  satellites: SatelliteNode[];
  arcs: ArcLink[];
  selection: SelectionState;
  effectMode: EffectMode;
  flyTarget: {
    lat: number;
    lng: number;
    ts: number;
    dive?: boolean;
    emerge?: boolean;
  } | null;
  onSelect: (sel: SelectionState) => void;
  onEnterCity: (hp: HotspotPoint) => void;
  onUserInteract: () => void;
}

const EARTH_RADIUS = 1;
const ORBIT_RADII = [1.34, 1.44, 1.54];
const ORBIT_TILTS: Array<[number, number]> = [
  [0.34, 0.18],
  [-0.48, 0.26],
  [0.78, -0.32],
];
const ORBIT_SPEEDS = [0.13, -0.1, 0.08];

// 模块级缓存大陆点阵几何体与共享小几何体，返回太空时 0ms 瞬开、零重复采样开销
let cachedLandGeo: THREE.BufferGeometry | null = null;
let landGeoLoading: Promise<THREE.BufferGeometry> | null = null;

function loadCachedLandDotGeometry(): Promise<THREE.BufferGeometry> {
  if (cachedLandGeo) return Promise.resolve(cachedLandGeo);
  if (landGeoLoading) return landGeoLoading;

  landGeoLoading = new Promise((resolve) => {
    const img = new Image();
    img.src = "/textures/earth_mask.jpg";
    img.onload = () => {
      const w = 512;
      const h = 256;
      const canvas = document.createElement("canvas");
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext("2d")!;
      ctx.drawImage(img, 0, 0, w, h);
      const pixels = ctx.getImageData(0, 0, w, h).data;

      const sampleBrightness = (lat: number, lng: number): number => {
        const u = ((lng + 180) / 360) % 1;
        const v = (90 - lat) / 180;
        const px = Math.min(w - 1, Math.max(0, Math.floor(u * w)));
        const py = Math.min(h - 1, Math.max(0, Math.floor(v * h)));
        const idx = (py * w + px) * 4;
        return (pixels[idx] + pixels[idx + 1] + pixels[idx + 2]) / 3;
      };

      const oceanVal = sampleBrightness(0, -150);
      const landVal = sampleBrightness(50, 90);
      const threshold = (oceanVal + landVal) / 2;
      const landIsDarker = landVal < oceanVal;

      const sampleCount = 19000;
      const positions: number[] = [];
      const phases: number[] = [];
      const goldenRatio = (1 + Math.sqrt(5)) / 2;

      for (let i = 0; i < sampleCount; i++) {
        const y = 1 - (i / (sampleCount - 1)) * 2;
        const lat = Math.asin(Math.max(-1, Math.min(1, y))) * (180 / Math.PI);
        if (lat < -64 || lat > 82) continue;

        const theta = ((2 * Math.PI * i) / goldenRatio) % (2 * Math.PI);
        const lng = (theta * 180) / Math.PI - 180;

        const val = sampleBrightness(lat, lng);
        const isLand = landIsDarker ? val < threshold : val > threshold;
        if (isLand) {
          const vec = latLngToVector3(lat, lng, EARTH_RADIUS + 0.004);
          positions.push(vec.x, vec.y, vec.z);
          phases.push((lng + 180) / 360 + (lat + 90) / 180);
        }
      }

      const geo = new THREE.BufferGeometry();
      geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
      geo.setAttribute("aPhase", new THREE.Float32BufferAttribute(phases, 1));
      cachedLandGeo = geo;
      resolve(geo);
    };
  });

  return landGeoLoading;
}

const SHARED_TIP_GEO = new THREE.SphereGeometry(0.015, 10, 10);
const SHARED_SAT_GEO = new THREE.SphereGeometry(0.018, 10, 10);
const SHARED_RING_GEO = new THREE.RingGeometry(0.018, 0.025, 20);
const SHARED_TARGET_RING_GEO = new THREE.RingGeometry(0.03, 0.042, 24);
const SHARED_HIT_GEO = new THREE.CylinderGeometry(0.038, 0.038, 0.12, 6);
const SHARED_PARTICLE_GEO = new THREE.SphereGeometry(0.011, 8, 8);
const UP_VEC = new THREE.Vector3(0, 1, 0);
const Z_VEC = new THREE.Vector3(0, 0, 1);

function isOccludedBySphere(
  camPos: THREE.Vector3,
  targetPos: THREE.Vector3,
  radius: number
): boolean {
  const vx = targetPos.x - camPos.x;
  const vy = targetPos.y - camPos.y;
  const vz = targetPos.z - camPos.z;
  const dist = Math.hypot(vx, vy, vz);
  if (dist < 1e-5) return false;
  const dx = vx / dist;
  const dy = vy / dist;
  const dz = vz / dist;
  const tProj = -(camPos.x * dx + camPos.y * dy + camPos.z * dz);
  if (tProj <= 0 || tProj >= dist) return false;
  const perpSq = camPos.lengthSq() - tProj * tProj;
  return perpSq < radius * radius;
}

export function GlobeScene({
  hotspots,
  satellites,
  arcs,
  selection,
  effectMode,
  flyTarget,
  onSelect,
  onEnterCity,
  onUserInteract,
}: GlobeSceneProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const satDomRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const hoveredOrbitRef = useRef<number | null>(null);
  const hoveredSatIdRef = useRef<string | null>(null);
  const [hoveredHotspot, setHoveredHotspot] = useState<{
    hp: HotspotPoint;
    x: number;
    y: number;
  } | null>(null);

  const onSelectRef = useRef(onSelect);
  onSelectRef.current = onSelect;
  const onEnterCityRef = useRef(onEnterCity);
  onEnterCityRef.current = onEnterCity;
  const onUserInteractRef = useRef(onUserInteract);
  onUserInteractRef.current = onUserInteract;
  const hotspotsRef = useRef(hotspots);
  hotspotsRef.current = hotspots;
  const selectionRef = useRef(selection);
  selectionRef.current = selection;
  const effectModeRef = useRef(effectMode);
  effectModeRef.current = effectMode;

  const flyAnimRef = useRef<{
    active: boolean;
    startDir: THREE.Vector3;
    endDir: THREE.Vector3;
    startDist: number;
    endDist: number;
    startFov: number;
    endFov: number;
    dive: boolean;
    speed: number;
    progress: number;
  } | null>(null);

  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);

  useEffect(() => {
    if (!flyTarget || !cameraRef.current) return;
    const cam = cameraRef.current;

    if (flyTarget.emerge) {
      const nearPos = latLngToVector3(flyTarget.lat, flyTarget.lng, 1.24);
      const dir = nearPos.clone().normalize();
      cam.position.copy(nearPos);
      cam.fov = 56;
      cam.updateProjectionMatrix();
      flyAnimRef.current = {
        active: true,
        startDir: dir,
        endDir: dir.clone(),
        startDist: 1.24,
        endDist: 2.82,
        startFov: 56,
        endFov: 42,
        dive: false,
        speed: 1.15,
        progress: 0,
      };
      return;
    }

    const startPos = cam.position;
    const startDist = startPos.length();
    const isDive = Boolean(flyTarget.dive);
    const endDist = isDive ? 1.14 : 2.35;
    const endPos = latLngToVector3(flyTarget.lat, flyTarget.lng, endDist);
    flyAnimRef.current = {
      active: true,
      startDir: startPos.clone().normalize(),
      endDir: endPos.normalize(),
      startDist,
      endDist,
      startFov: cam.fov,
      endFov: isDive ? 60 : 42,
      dive: isDive,
      speed: isDive ? 1.25 : 1.35,
      progress: 0,
    };
  }, [flyTarget]);

  const sceneObjectsRef = useRef<{
    hotspotGroup: THREE.Group;
    hitMeshes: THREE.Object3D[];
    arcGroup: THREE.Group;
    highlightGroup: THREE.Group;
    orbitGroups: THREE.Group[];
    pulseMeshes: Array<{ mesh: THREE.Mesh; baseScale: number; phase: number }>;
    arcParticles: Array<{
      mesh: THREE.Mesh;
      curve: THREE.QuadraticBezierCurve3;
      t: number;
      speed: number;
    }>;
    satNodes: Array<{
      sat: SatelliteNode;
      mesh: THREE.Mesh;
      orbitIndex: number;
    }>;
  } | null>(null);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const width = container.clientWidth;
    const height = container.clientHeight;
    const isUltra = effectModeRef.current === "ultra";
    const dpr = isUltra ? Math.min(window.devicePixelRatio, 1.5) : 1;

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(42, width / height, 0.1, 100);
    camera.position.copy(latLngToVector3(26, 112, 2.85));
    cameraRef.current = camera;

    const renderer = new THREE.WebGLRenderer({
      antialias: isUltra,
      alpha: true,
      powerPreference: "high-performance",
    });
    renderer.setSize(width, height);
    renderer.setPixelRatio(dpr);
    container.appendChild(renderer.domElement);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.06;
    controls.enablePan = false;
    controls.minDistance = 1.55;
    controls.maxDistance = 4.4;
    controls.rotateSpeed = 0.62;
    controls.autoRotate = true;
    controls.autoRotateSpeed = 0.32;

    controls.addEventListener("start", () => {
      flyAnimRef.current = null;
      onUserInteractRef.current();
    });

    scene.add(new THREE.AmbientLight(0x94a3b8, 0.95));
    const dirLight = new THREE.DirectionalLight(0x60a5fa, 1.3);
    dirLight.position.set(4, 3, 5);
    scene.add(dirLight);

    // 1. 星空粒子
    const starCount = isUltra ? 900 : 400;
    const starGeo = new THREE.BufferGeometry();
    const starPos = new Float32Array(starCount * 3);
    for (let i = 0; i < starCount; i++) {
      const r = 14 + Math.random() * 22;
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(2 * Math.random() - 1);
      starPos[i * 3] = r * Math.sin(phi) * Math.cos(theta);
      starPos[i * 3 + 1] = r * Math.sin(phi) * Math.sin(theta);
      starPos[i * 3 + 2] = r * Math.cos(phi);
    }
    starGeo.setAttribute("position", new THREE.BufferAttribute(starPos, 3));
    const starMat = new THREE.PointsMaterial({
      color: 0xcbd5e1,
      size: 0.055,
      transparent: true,
      opacity: 0.6,
    });
    const stars = new THREE.Points(starGeo, starMat);
    scene.add(stars);

    // 2. 轻量 Lambert 海洋球体（48x48 分段，大幅降低片元开销）
    const oceanGeo = new THREE.SphereGeometry(EARTH_RADIUS, 48, 48);
    const oceanMat = new THREE.MeshLambertMaterial({
      color: new THREE.Color("#121e33"),
      emissive: new THREE.Color("#0b1322"),
    });
    scene.add(new THREE.Mesh(oceanGeo, oceanMat));

    // 3. 模块级缓存全息大陆点阵
    const dotUniforms = {
      uTime: { value: 0 },
      uPixelRatio: { value: dpr },
    };
    const dotMat = new THREE.ShaderMaterial({
      uniforms: dotUniforms,
      vertexShader: `
        attribute float aPhase;
        uniform float uTime;
        uniform float uPixelRatio;
        varying float vGlow;
        void main() {
          vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
          float wave = 0.5 + 0.5 * sin(uTime * 1.4 + aPhase * 9.0);
          vGlow = wave;
          gl_PointSize = (3.8 + wave * 0.9) * uPixelRatio * (2.6 / -mvPosition.z);
          gl_Position = projectionMatrix * mvPosition;
        }
      `,
      fragmentShader: `
        varying float vGlow;
        void main() {
          float d = length(gl_PointCoord - vec2(0.5));
          if (d > 0.5) discard;
          float alpha = smoothstep(0.5, 0.14, d);
          vec3 baseCol = mix(vec3(0.28, 0.58, 0.88), vec3(0.56, 0.85, 0.99), vGlow);
          gl_FragColor = vec4(baseCol, alpha * 0.92);
        }
      `,
      transparent: true,
      depthWrite: false,
    });

    let unmounted = false;
    loadCachedLandDotGeometry().then((geo) => {
      if (!unmounted) {
        scene.add(new THREE.Points(geo, dotMat));
      }
    });

    // 4. 大气层边缘光晕
    const atmosGeo = new THREE.SphereGeometry(1.115, 40, 40);
    const atmosMat = new THREE.ShaderMaterial({
      uniforms: {
        uColor: { value: new THREE.Color(0x38bdf8) },
      },
      vertexShader: `
        varying vec3 vNormal;
        void main() {
          vNormal = normalize(normalMatrix * normal);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        uniform vec3 uColor;
        varying vec3 vNormal;
        void main() {
          float intensity = pow(0.66 - dot(vNormal, vec3(0.0, 0.0, 1.0)), 3.2);
          gl_FragColor = vec4(uColor, 1.0) * intensity * 0.7;
        }
      `,
      blending: THREE.AdditiveBlending,
      side: THREE.BackSide,
      transparent: true,
      depthWrite: false,
    });
    scene.add(new THREE.Mesh(atmosGeo, atmosMat));

    const hotspotGroup = new THREE.Group();
    const arcGroup = new THREE.Group();
    const highlightGroup = new THREE.Group();
    scene.add(hotspotGroup, arcGroup, highlightGroup);

    const orbitGroups: THREE.Group[] = [];
    const orbitDisposables: Array<THREE.BufferGeometry | THREE.Material> = [];
    ORBIT_RADII.forEach((radius, idx) => {
      const group = new THREE.Group();
      group.rotation.x = ORBIT_TILTS[idx][0];
      group.rotation.z = ORBIT_TILTS[idx][1];

      const curve = new THREE.EllipseCurve(0, 0, radius, radius, 0, Math.PI * 2, false, 0);
      const pts = curve.getPoints(96).map((p) => new THREE.Vector3(p.x, 0, p.y));
      const orbitGeo = new THREE.BufferGeometry().setFromPoints(pts);
      const orbitMat = new THREE.LineBasicMaterial({
        color: idx === 0 ? 0x38bdf8 : idx === 1 ? 0x818cf8 : 0x2dd4bf,
        transparent: true,
        opacity: 0.28,
      });
      orbitDisposables.push(orbitGeo, orbitMat);
      group.add(new THREE.LineLoop(orbitGeo, orbitMat));
      scene.add(group);
      orbitGroups.push(group);
    });

    sceneObjectsRef.current = {
      hotspotGroup,
      hitMeshes: [],
      arcGroup,
      highlightGroup,
      orbitGroups,
      pulseMeshes: [],
      arcParticles: [],
      satNodes: [],
    };

    // 节流 Raycaster：仅检测 24 个隐形碰撞柱（不遍历子几何体），且节流至 40ms 一次
    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();
    let downPos = { x: 0, y: 0 };
    let lastMoveCheck = 0;

    const pickHotspot = (clientX: number, clientY: number): HotspotPoint | null => {
      const objs = sceneObjectsRef.current;
      if (!objs || objs.hitMeshes.length === 0) return null;

      const rect = renderer.domElement.getBoundingClientRect();
      pointer.x = ((clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointer, camera);
      const hits = raycaster.intersectObjects(objs.hitMeshes, false);
      for (const hit of hits) {
        if (isOccludedBySphere(camera.position, hit.point, EARTH_RADIUS * 0.98)) {
          continue;
        }
        const id = hit.object.userData?.hotspotId;
        if (id) {
          return hotspotsRef.current.find((h) => h.id === id) ?? null;
        }
      }
      return null;
    };

    const handlePointerDown = (e: PointerEvent) => {
      downPos = { x: e.clientX, y: e.clientY };
    };

    const handlePointerUp = (e: PointerEvent) => {
      if (Math.hypot(e.clientX - downPos.x, e.clientY - downPos.y) > 6) return;
      const found = pickHotspot(e.clientX, e.clientY);
      if (found) {
        onEnterCityRef.current(found);
      } else {
        onSelectRef.current(null);
      }
    };

    const handlePointerMove = (e: PointerEvent) => {
      const now = performance.now();
      if (now - lastMoveCheck < 40) return;
      lastMoveCheck = now;

      const found = pickHotspot(e.clientX, e.clientY);
      renderer.domElement.style.cursor = found ? "pointer" : "grab";
      if (found) {
        setHoveredHotspot({ hp: found, x: e.clientX, y: e.clientY });
      } else {
        setHoveredHotspot((prev) => (prev ? null : prev));
      }
    };

    renderer.domElement.addEventListener("pointerdown", handlePointerDown);
    renderer.domElement.addEventListener("pointerup", handlePointerUp);
    renderer.domElement.addEventListener("pointermove", handlePointerMove);

    const handleResize = () => {
      if (!container) return;
      const w = container.clientWidth;
      const h = container.clientHeight;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    window.addEventListener("resize", handleResize);

    const clock = new THREE.Clock();
    const tempVec = new THREE.Vector3();
    const lerpDir = new THREE.Vector3();
    let animId = 0;

    const animate = () => {
      animId = requestAnimationFrame(animate);
      const dt = Math.min(clock.getDelta(), 0.05);
      const elapsed = clock.getElapsedTime();
      dotUniforms.uTime.value = elapsed;

      if (flyAnimRef.current?.active) {
        const anim = flyAnimRef.current;
        anim.progress = Math.min(1, anim.progress + dt * anim.speed);
        const ease = anim.dive
          ? anim.progress < 0.5
            ? 2 * anim.progress * anim.progress
            : 1 - Math.pow(-2 * anim.progress + 2, 2) / 2
          : 1 - Math.pow(1 - anim.progress, 3);
        const dirEase = 1 - Math.pow(1 - anim.progress, 2.6);
        lerpDir.copy(anim.startDir).lerp(anim.endDir, dirEase).normalize();
        const dist = THREE.MathUtils.lerp(anim.startDist, anim.endDist, ease);
        camera.position.copy(lerpDir.multiplyScalar(dist));
        camera.fov = THREE.MathUtils.lerp(anim.startFov, anim.endFov, ease);
        camera.updateProjectionMatrix();
        if (anim.progress >= 1) {
          anim.active = false;
        }
      }

      controls.autoRotate =
        selectionRef.current === null &&
        hoveredOrbitRef.current === null &&
        !flyAnimRef.current?.active;
      controls.update();

      stars.rotation.y += dt * 0.006;

      const objs = sceneObjectsRef.current;
      if (objs) {
        for (const p of objs.pulseMeshes) {
          const t = (elapsed * 0.75 + p.phase) % 1;
          const s = p.baseScale * (1 + t * 2.1);
          p.mesh.scale.set(s, s, 1);
          (p.mesh.material as THREE.MeshBasicMaterial).opacity = (1 - t) * 0.72;
        }

        for (const ap of objs.arcParticles) {
          ap.t = (ap.t + dt * ap.speed) % 1;
          ap.mesh.position.copy(ap.curve.getPoint(ap.t));
        }

        objs.orbitGroups.forEach((grp, idx) => {
          if (hoveredOrbitRef.current !== idx) {
            grp.rotation.y += dt * ORBIT_SPEEDS[idx];
          }
        });

        const halfW = renderer.domElement.clientWidth / 2;
        const halfH = renderer.domElement.clientHeight / 2;

        for (const sn of objs.satNodes) {
          const el = satDomRefs.current[sn.sat.id];
          if (!el) continue;

          sn.mesh.getWorldPosition(tempVec);
          if (isOccludedBySphere(camera.position, tempVec, EARTH_RADIUS * 1.01)) {
            el.style.visibility = "hidden";
            el.style.pointerEvents = "none";
            continue;
          }

          tempVec.project(camera);
          const x = tempVec.x * halfW + halfW;
          const y = -tempVec.y * halfH + halfH;

          const isSelected =
            selectionRef.current?.kind === "satellite" &&
            selectionRef.current.data.id === sn.sat.id;
          const isHovered = hoveredSatIdRef.current === sn.sat.id;

          el.style.visibility = "visible";
          el.style.pointerEvents = "auto";
          el.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0) translate(-50%, -50%) scale(${
            isSelected || isHovered ? 1.08 : 0.96
          })`;
        }
      }

      renderer.render(scene, camera);
    };

    animate();

    return () => {
      unmounted = true;
      cancelAnimationFrame(animId);
      window.removeEventListener("resize", handleResize);
      renderer.domElement.removeEventListener("pointerdown", handlePointerDown);
      renderer.domElement.removeEventListener("pointerup", handlePointerUp);
      renderer.domElement.removeEventListener("pointermove", handlePointerMove);
      controls.dispose();
      starGeo.dispose();
      starMat.dispose();
      oceanGeo.dispose();
      oceanMat.dispose();
      dotMat.dispose();
      atmosGeo.dispose();
      atmosMat.dispose();
      orbitDisposables.forEach((d) => d.dispose());
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, []);

  // 更新热点光针与飞线（复用全局基础几何体）
  useEffect(() => {
    const objs = sceneObjectsRef.current;
    if (!objs) return;

    const clearGroup = (g: THREE.Group) => {
      while (g.children.length > 0) g.remove(g.children[0]);
    };

    clearGroup(objs.hotspotGroup);
    clearGroup(objs.arcGroup);
    clearGroup(objs.highlightGroup);
    objs.hitMeshes = [];
    objs.pulseMeshes = [];
    objs.arcParticles = [];
    objs.satNodes = [];

    const satMat = new THREE.MeshBasicMaterial({ color: 0x67e8f9 });
    const invisibleMat = new THREE.MeshBasicMaterial({ visible: false });

    hotspots.forEach((hp, idx) => {
      const pos = latLngToVector3(hp.lat, hp.lng, EARTH_RADIUS + 0.006);
      const normal = pos.clone().normalize();
      const group = new THREE.Group();
      group.position.copy(pos);

      const color =
        hp.category === "finance"
          ? (hp.change_pct ?? 0) >= 0
            ? 0x10b981
            : 0xf43f5e
          : hp.category === "trends"
            ? 0xf59e0b
            : 0x22d3ee;

      const pinH = 0.045 + (hp.heat / 100) * 0.065;

      const hitCylinder = new THREE.Mesh(SHARED_HIT_GEO, invisibleMat);
      hitCylinder.position.copy(normal.clone().multiplyScalar(pinH / 2));
      hitCylinder.quaternion.setFromUnitVectors(UP_VEC, normal);
      hitCylinder.userData = { hotspotId: hp.id };
      group.add(hitCylinder);
      objs.hitMeshes.push(hitCylinder);

      const stemGeo = new THREE.CylinderGeometry(0.004, 0.008, pinH, 6);
      stemGeo.translate(0, pinH / 2, 0);
      const stem = new THREE.Mesh(
        stemGeo,
        new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.88 })
      );
      stem.quaternion.setFromUnitVectors(UP_VEC, normal);
      group.add(stem);

      const tip = new THREE.Mesh(SHARED_TIP_GEO, new THREE.MeshBasicMaterial({ color }));
      tip.position.copy(normal.clone().multiplyScalar(pinH));
      group.add(tip);

      const ring = new THREE.Mesh(
        SHARED_RING_GEO,
        new THREE.MeshBasicMaterial({
          color,
          side: THREE.DoubleSide,
          transparent: true,
          opacity: 0.72,
        })
      );
      ring.quaternion.setFromUnitVectors(Z_VEC, normal);
      group.add(ring);
      objs.pulseMeshes.push({ mesh: ring, baseScale: 1, phase: idx * 0.29 });

      objs.hotspotGroup.add(group);
    });

    objs.orbitGroups.forEach((grp) => {
      while (grp.children.length > 1) grp.remove(grp.children[1]);
    });

    satellites.forEach((sat) => {
      const orbitIdx = sat.orbit_index % 3;
      const radius = ORBIT_RADII[orbitIdx];
      const satMesh = new THREE.Mesh(SHARED_SAT_GEO, satMat);
      satMesh.position.set(Math.cos(sat.phase) * radius, 0, Math.sin(sat.phase) * radius);
      objs.orbitGroups[orbitIdx].add(satMesh);
      objs.satNodes.push({ sat, mesh: satMesh, orbitIndex: orbitIdx });
    });

    const activeSatId = selection?.kind === "satellite" ? selection.data.id : null;
    const visibleArcs = activeSatId
      ? arcs.filter((a) => a.source_id === activeSatId)
      : arcs.slice(0, effectMode === "ultra" ? 8 : 4);

    visibleArcs.forEach((arc, idx) => {
      const start = latLngToVector3(arc.from_lat, arc.from_lng, EARTH_RADIUS + 0.008);
      const end = latLngToVector3(arc.to_lat, arc.to_lng, EARTH_RADIUS + 0.008);
      const dist = start.distanceTo(end);
      const mid = start
        .clone()
        .add(end)
        .multiplyScalar(0.5)
        .normalize()
        .multiplyScalar(EARTH_RADIUS + 0.14 + dist * 0.24);

      const curve = new THREE.QuadraticBezierCurve3(start, mid, end);
      const lineGeo = new THREE.BufferGeometry().setFromPoints(curve.getPoints(36));
      const lineMat = new THREE.LineBasicMaterial({
        color: activeSatId ? 0x22d3ee : 0x38bdf8,
        transparent: true,
        opacity: activeSatId ? 0.85 : 0.26,
      });
      objs.arcGroup.add(new THREE.Line(lineGeo, lineMat));

      const particle = new THREE.Mesh(
        SHARED_PARTICLE_GEO,
        new THREE.MeshBasicMaterial({ color: activeSatId ? 0xfbbf24 : 0x7dd3fc })
      );
      objs.arcGroup.add(particle);
      objs.arcParticles.push({
        mesh: particle,
        curve,
        t: (idx * 0.23) % 1,
        speed: activeSatId ? 0.52 : 0.3,
      });
    });

    if (selection?.kind === "satellite") {
      selection.data.related_regions.forEach((rel, idx) => {
        const pos = latLngToVector3(rel.lat, rel.lng, EARTH_RADIUS + 0.01);
        const normal = pos.clone().normalize();
        const ring = new THREE.Mesh(
          SHARED_TARGET_RING_GEO,
          new THREE.MeshBasicMaterial({
            color: 0x22d3ee,
            side: THREE.DoubleSide,
            transparent: true,
            opacity: 0.9,
          })
        );
        ring.position.copy(pos);
        ring.quaternion.setFromUnitVectors(Z_VEC, normal);
        objs.highlightGroup.add(ring);
        objs.pulseMeshes.push({ mesh: ring, baseScale: 1.2, phase: idx * 0.3 });
      });
    }
  }, [hotspots, satellites, arcs, selection, effectMode]);

  return (
    <div className="relative h-full w-full overflow-hidden bg-[radial-gradient(ellipse_at_center,_#16233a_0%,_#0d131f_68%,_#090e17_100%)]">
      <div ref={containerRef} className="h-full w-full" />

      {hoveredHotspot && (
        <div
          style={{
            left: hoveredHotspot.x + 14,
            top: hoveredHotspot.y - 14,
          }}
          className="pointer-events-none fixed z-40 max-w-[240px] rounded-xl border border-sky-400/40 bg-[#0f1726]/95 px-3 py-2 shadow-2xl"
        >
          <div className="flex items-center justify-between gap-2 text-[11px] font-medium text-sky-300">
            <span>{hoveredHotspot.hp.region}</span>
            <span className="font-mono text-[10px] text-amber-300">点击进入 3D 城市</span>
          </div>
          <p className="mt-0.5 truncate text-xs text-slate-100">
            {hoveredHotspot.hp.headline}
          </p>
        </div>
      )}

      {/* 外围 3D 轨道卫星标签：移除移动元素上的 backdrop-blur，消除浏览器每帧模糊回读开销 */}
      <div className="pointer-events-none absolute inset-0 overflow-hidden">
        {satellites.map((sat) => {
          const isSelected =
            selection?.kind === "satellite" && selection.data.id === sat.id;
          return (
            <button
              key={sat.id}
              ref={(el) => {
                satDomRefs.current[sat.id] = el;
              }}
              onMouseEnter={() => {
                hoveredOrbitRef.current = sat.orbit_index % 3;
                hoveredSatIdRef.current = sat.id;
              }}
              onMouseLeave={() => {
                hoveredOrbitRef.current = null;
                hoveredSatIdRef.current = null;
              }}
              onClick={(e) => {
                e.stopPropagation();
                onSelect({ kind: "satellite", data: sat });
              }}
              className={`absolute top-0 left-0 flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-medium transition-colors duration-150 cursor-pointer shadow-md ${
                isSelected
                  ? "z-30 border-cyan-300 bg-cyan-900/95 text-white"
                  : "z-20 border-cyan-400/35 bg-[#111927]/94 text-cyan-200 hover:border-cyan-300 hover:bg-cyan-950"
              }`}
            >
              <span className="h-1.5 w-1.5 rounded-full bg-cyan-300" />
              <span className="max-w-[125px] truncate">{sat.tag}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
