import { useEffect, useRef } from "react";

interface CloudTransitionProps {
  active: boolean;
  direction: "enter-city" | "exit-city";
  targetName: string;
  durationMs?: number;
}

interface Puff {
  angle: number;
  radial: number;
  z: number;
  size: number;
}

// 模块级缓存云朵精灵贴图，避免每次转场重复创建 Canvas
let cachedCloudSprite: HTMLCanvasElement | null = null;
function getCloudSprite(): HTMLCanvasElement {
  if (cachedCloudSprite) return cachedCloudSprite;
  const sprite = document.createElement("canvas");
  sprite.width = 128;
  sprite.height = 128;
  const sCtx = sprite.getContext("2d")!;
  const subPuffs = [
    [64, 64, 54, 0.42],
    [45, 60, 39, 0.3],
    [83, 66, 41, 0.3],
    [63, 46, 37, 0.28],
  ];
  for (const [cx, cy, r, a] of subPuffs) {
    const g = sCtx.createRadialGradient(cx, cy, 0, cx, cy, r);
    g.addColorStop(0, `rgba(224, 242, 254, ${a})`);
    g.addColorStop(0.5, `rgba(125, 211, 252, ${a * 0.45})`);
    g.addColorStop(1, "rgba(15, 23, 42, 0)");
    sCtx.fillStyle = g;
    sCtx.beginPath();
    sCtx.arc(cx, cy, r, 0, Math.PI * 2);
    sCtx.fill();
  }
  cachedCloudSprite = sprite;
  return sprite;
}

export function CloudTransition({
  active,
  direction,
  targetName,
  durationMs = 1050,
}: CloudTransitionProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const altRef = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    if (!active) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    // 云雾本身是柔和低频图像，采用 0.5x 分辨率渲染可降低约 94% 像素填充开销，确保满帧丝滑
    const scale = 0.5;
    const resize = () => {
      canvas.width = Math.max(320, Math.floor(window.innerWidth * scale));
      canvas.height = Math.max(200, Math.floor(window.innerHeight * scale));
    };
    resize();

    const sprite = getCloudSprite();
    const puffs: Puff[] = Array.from({ length: 20 }, (_, i) => ({
      angle: (i / 20) * Math.PI * 2 + (i % 3) * 0.35,
      radial: 0.07 + (i % 6) * 0.09,
      z: (i / 20) % 1,
      size: 0.34 + (i % 4) * 0.12,
    }));

    const start = performance.now();
    let rafId = 0;

    const render = (now: number) => {
      const p = Math.min(1, (now - start) / durationMs);
      const bell = Math.pow(Math.sin(p * Math.PI), 0.78);

      const W = canvas.width;
      const H = canvas.height;
      const cx = W / 2;
      const cy = H / 2;
      const maxDim = Math.max(W, H);

      ctx.clearRect(0, 0, W, H);

      ctx.fillStyle = `rgba(13, 22, 38, ${(bell * 0.99).toFixed(3)})`;
      ctx.fillRect(0, 0, W, H);

      for (const pf of puffs) {
        const travel =
          direction === "enter-city" ? (pf.z - p * 1.4 + 2) % 1 : (pf.z + p * 1.4) % 1;
        const depth = Math.max(0.08, travel);
        const perspective = 1 / depth;

        const offset = pf.radial * maxDim * 0.34 * perspective;
        const x = cx + Math.cos(pf.angle) * offset;
        const y = cy + Math.sin(pf.angle) * offset;
        const drawR = pf.size * maxDim * 0.22 * perspective;

        const fadeNear = Math.min(1, depth * 3.2);
        const fadeFar = Math.min(1, (1 - depth) * 3.0);
        ctx.globalAlpha = bell * fadeNear * fadeFar * 0.88;
        ctx.drawImage(sprite, x - drawR, y - drawR, drawR * 2, drawR * 2);
      }
      ctx.globalAlpha = 1;

      if (altRef.current) {
        const altKm =
          direction === "enter-city"
            ? Math.max(0.8, (1 - p) * (1 - p) * 3800)
            : 0.8 + p * p * 3800;
        altRef.current.textContent =
          altKm > 10 ? `ALT ${Math.round(altKm)} KM` : `ALT ${altKm.toFixed(1)} KM`;
      }

      if (p < 1) {
        rafId = requestAnimationFrame(render);
      }
    };

    rafId = requestAnimationFrame(render);
    window.addEventListener("resize", resize);
    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener("resize", resize);
    };
  }, [active, direction, durationMs]);

  if (!active) return null;

  return (
    <div className="pointer-events-none fixed inset-0 z-50 flex items-center justify-center overflow-hidden">
      <canvas ref={canvasRef} className="absolute inset-0 h-full w-full" />

      <div className="relative z-10 flex flex-col items-center gap-2">
        <div className="h-16 w-16 rounded-full border border-cyan-300/40 flex items-center justify-center">
          <div className="h-1.5 w-1.5 rounded-full bg-cyan-300" />
        </div>
        <div className="flex items-center gap-2 rounded-full border border-sky-300/30 bg-[#0d1626]/90 px-3.5 py-1 font-mono text-[11px] tracking-wider text-sky-200">
          <span>{direction === "enter-city" ? targetName : "ORBIT ASCENT"}</span>
          <span className="text-sky-400/60">|</span>
          <span ref={altRef} className="text-cyan-300">
            ALT 1200 KM
          </span>
        </div>
      </div>
    </div>
  );
}
