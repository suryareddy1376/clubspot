"use client";

import * as React from "react";
import { LockKey, UsersThree } from "@phosphor-icons/react";

/**
 * Minimal local WebGPU type surface so we avoid pulling @webgpu/types into
 * package.json while keeping strict TypeScript checks.
 */
interface WgpuBuffer {
  destroy(): void;
}
interface WgpuTexture {
  createView(): unknown;
}
interface WgpuPassEncoder {
  setPipeline(pipeline: unknown): void;
  setBindGroup(index: number, bindGroup: unknown): void;
  draw(vertexCount: number): void;
  end(): void;
}
interface WgpuCommandEncoder {
  beginRenderPass(desc: unknown): WgpuPassEncoder;
  finish(): unknown;
}
interface WgpuQueue {
  writeBuffer(buffer: WgpuBuffer, offset: number, data: BufferSource): void;
  submit(commands: unknown[]): void;
}
interface WgpuDevice {
  queue: WgpuQueue;
  lost: Promise<{ reason: string; message: string }>;
  createShaderModule(desc: { code: string }): unknown;
  createBuffer(desc: { size: number; usage: number }): WgpuBuffer;
  createBindGroupLayout(desc: unknown): unknown;
  createPipelineLayout(desc: unknown): unknown;
  createRenderPipeline(desc: unknown): unknown;
  createBindGroup(desc: unknown): unknown;
  createCommandEncoder(): WgpuCommandEncoder;
  destroy(): void;
}
interface WgpuAdapter {
  requestDevice(): Promise<WgpuDevice>;
}
interface WgpuCanvasContext {
  configure(desc: {
    device: WgpuDevice;
    format: string;
    alphaMode: "opaque" | "premultiplied";
  }): void;
  getCurrentTexture(): WgpuTexture;
}
interface WgpuNavigator {
  gpu?: {
    requestAdapter(): Promise<WgpuAdapter | null>;
    getPreferredCanvasFormat(): string;
  };
}

const GPUBufferUsageFlags = {
  UNIFORM: 0x0040,
  COPY_DST: 0x0008,
} as const;

const GPUShaderStageFlags = {
  FRAGMENT: 0x0002,
} as const;

/**
 * WGSL holographic foil shader inspired by vercel-labs/vgpu (MIT License)
 * holographic-card example: wavy guilloche micro-engravings, subtle arcs,
 * and sweeping white + peach pearlescent sheen over an orange gradient.
 */
const HOLO_CARD_WGSL = /* wgsl */ `
struct Uniforms {
  resolution: vec2f,
  pointer: vec2f,
  time: f32,
  _pad: f32,
};

@group(0) @binding(0) var<uniform> u: Uniforms;

struct VertexOut {
  @builtin(position) position: vec4f,
  @location(0) uv: vec2f,
};

@vertex
fn vs_main(@builtin(vertex_index) vid: u32) -> VertexOut {
  var pos = array<vec2f, 3>(
    vec2f(-1.0, -1.0),
    vec2f( 3.0, -1.0),
    vec2f(-1.0,  3.0)
  );
  var out: VertexOut;
  let p = pos[vid];
  out.position = vec4f(p, 0.0, 1.0);
  out.uv = vec2f(p.x * 0.5 + 0.5, 0.5 - p.y * 0.5);
  return out;
}

fn hash21(p: vec2f) -> f32 {
  return fract(sin(dot(p, vec2f(127.1, 311.7))) * 43758.5453123);
}

@fragment
fn fs_main(in: VertexOut) -> @location(0) vec4f {
  let uv = in.uv;
  let aspect = u.resolution.x / max(u.resolution.y, 1.0);
  let p = vec2f((uv.x - 0.5) * aspect, uv.y - 0.5);

  let deepOrange = vec3f(0.58, 0.19, 0.06);
  let midOrange  = vec3f(0.76, 0.25, 0.05);
  let brightOrg  = vec3f(0.92, 0.35, 0.05);
  let peach      = vec3f(1.00, 0.87, 0.72);
  let warmWhite  = vec3f(1.00, 0.98, 0.95);

  let diag = clamp(uv.x * 0.65 + (1.0 - uv.y) * 0.35 + u.pointer.x * 0.08, 0.0, 1.0);
  var base = mix(deepOrange, midOrange, smoothstep(0.0, 0.45, diag));
  base = mix(base, brightOrg, smoothstep(0.38, 0.88, diag));

  let edgeVig = smoothstep(0.2, 0.92, length(vec2f(p.x * 0.8, p.y * 1.15)));
  base *= mix(1.04, 0.82, edgeVig);

  let waveArg = (uv.x * 16.0 - uv.y * 11.0)
    + sin(uv.y * 9.0 + u.time * 0.45 + u.pointer.x * 2.2) * 1.15
    + cos(uv.x * 7.5 - u.time * 0.3 + u.pointer.y * 1.8) * 0.8;
  let foilLine = smoothstep(0.82, 0.99, abs(sin(waveArg * 3.14159)));
  let fineGroove = 0.5 + 0.5 * sin((uv.x * 72.0 + uv.y * 54.0) + u.pointer.x * 8.0);

  let arcDist = length(vec2f(p.x - 0.36, p.y + 0.14));
  let arcRing = smoothstep(0.92, 0.995, abs(sin(arcDist * 26.0 - u.time * 0.22)));

  let bandPos = (uv.x * 0.72 + uv.y * 0.48) - (0.58 + u.pointer.x * 0.32 + u.pointer.y * 0.18 + sin(u.time * 0.5) * 0.14);
  let sweepPrimary = exp(-bandPos * bandPos * 24.0);
  let sweepPeach = exp(-(bandPos + 0.16) * (bandPos + 0.16) * 18.0);

  let lightPos = vec2f(0.68 + u.pointer.x * 0.28, 0.28 + u.pointer.y * 0.22);
  let specDist = length(uv - lightPos);
  let specular = exp(-specDist * specDist * 5.2);

  var color = base;
  color = mix(color, peach, sweepPeach * 0.36);
  color = mix(color, warmWhite, sweepPrimary * 0.28);
  color += mix(peach, warmWhite, 0.55) * (foilLine * 0.08 * (0.4 + sweepPrimary * 1.2 + specular * 0.9));
  color += peach * (arcRing * 0.06 * (0.5 + specular));
  color += warmWhite * (fineGroove * 0.025 * sweepPrimary);
  color += mix(peach, warmWhite, 0.65) * (specular * 0.26);

  let grain = (hash21(in.position.xy) - 0.5) * 0.016;
  color = clamp(color + vec3f(grain), vec3f(0.0), vec3f(1.0));

  return vec4f(color, 1.0);
}
`;

export function HolographicMemberPass() {
  const stageRef = React.useRef<HTMLDivElement | null>(null);
  const canvasRef = React.useRef<HTMLCanvasElement | null>(null);
  const pointerTargetRef = React.useRef({ x: 0, y: 0 });
  const pointerCurrentRef = React.useRef({ x: 0, y: 0 });

  const [renderMode, setRenderMode] = React.useState<"css" | "webgpu">("css");
  const [tilt, setTilt] = React.useState({ rx: 0, ry: 0, px: 68, py: 26 });
  const [reducedMotion, setReducedMotion] = React.useState(false);

  React.useEffect(() => {
    if (typeof window.matchMedia !== "function") return;
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => setReducedMotion(mq.matches);
    update();
    mq.addEventListener("change", update);
    return () => mq.removeEventListener("change", update);
  }, []);

  React.useEffect(() => {
    if (reducedMotion) {
      setRenderMode("css");
      return;
    }

    const canvas = canvasRef.current;
    const gpu = (navigator as unknown as WgpuNavigator).gpu;
    if (!canvas || !gpu) {
      setRenderMode("css");
      return;
    }

    let cancelled = false;
    let rafId = 0;
    let device: WgpuDevice | null = null;
    let uniformBuffer: WgpuBuffer | null = null;

    const init = async () => {
      try {
        const adapter = await gpu.requestAdapter();
        if (!adapter || cancelled) return;

        device = await adapter.requestDevice();
        if (cancelled) {
          device.destroy();
          return;
        }

        const context = canvas.getContext(
          "webgpu"
        ) as unknown as WgpuCanvasContext | null;
        if (!context) {
          device.destroy();
          return;
        }

        const format = gpu.getPreferredCanvasFormat();
        context.configure({
          device,
          format,
          alphaMode: "opaque",
        });

        device.lost.then(() => {
          if (!cancelled) setRenderMode("css");
        });

        const shaderModule = device.createShaderModule({ code: HOLO_CARD_WGSL });
        uniformBuffer = device.createBuffer({
          size: 32,
          usage: GPUBufferUsageFlags.UNIFORM | GPUBufferUsageFlags.COPY_DST,
        });

        const bindGroupLayout = device.createBindGroupLayout({
          entries: [
            {
              binding: 0,
              visibility: GPUShaderStageFlags.FRAGMENT,
              buffer: { type: "uniform" },
            },
          ],
        });

        const pipelineLayout = device.createPipelineLayout({
          bindGroupLayouts: [bindGroupLayout],
        });

        const pipeline = device.createRenderPipeline({
          layout: pipelineLayout,
          vertex: { module: shaderModule, entryPoint: "vs_main" },
          fragment: {
            module: shaderModule,
            entryPoint: "fs_main",
            targets: [{ format }],
          },
          primitive: { topology: "triangle-list" },
        });

        const bindGroup = device.createBindGroup({
          layout: bindGroupLayout,
          entries: [{ binding: 0, resource: { buffer: uniformBuffer } }],
        });

        const uniformData = new Float32Array(8);
        const startTime = performance.now();

        const syncSize = () => {
          const rect = canvas.getBoundingClientRect();
          const dpr = Math.min(window.devicePixelRatio || 1, 2);
          const w = Math.max(1, Math.round(rect.width * dpr));
          const h = Math.max(1, Math.round(rect.height * dpr));
          if (canvas.width !== w || canvas.height !== h) {
            canvas.width = w;
            canvas.height = h;
          }
        };

        syncSize();
        setRenderMode("webgpu");

        const renderFrame = (now: number) => {
          if (cancelled || !device || !uniformBuffer) return;
          syncSize();

          pointerCurrentRef.current.x +=
            (pointerTargetRef.current.x - pointerCurrentRef.current.x) * 0.12;
          pointerCurrentRef.current.y +=
            (pointerTargetRef.current.y - pointerCurrentRef.current.y) * 0.12;

          uniformData[0] = canvas.width;
          uniformData[1] = canvas.height;
          uniformData[2] = pointerCurrentRef.current.x;
          uniformData[3] = pointerCurrentRef.current.y;
          uniformData[4] = (now - startTime) * 0.001;
          uniformData[5] = 0;

          device.queue.writeBuffer(uniformBuffer, 0, uniformData);

          const encoder = device.createCommandEncoder();
          const pass = encoder.beginRenderPass({
            colorAttachments: [
              {
                view: context.getCurrentTexture().createView(),
                loadOp: "clear",
                storeOp: "store",
                clearValue: { r: 0.76, g: 0.25, b: 0.05, a: 1 },
              },
            ],
          });
          pass.setPipeline(pipeline);
          pass.setBindGroup(0, bindGroup);
          pass.draw(3);
          pass.end();
          device.queue.submit([encoder.finish()]);

          rafId = requestAnimationFrame(renderFrame);
        };

        rafId = requestAnimationFrame(renderFrame);
      } catch {
        if (!cancelled) setRenderMode("css");
      }
    };

    void init();

    return () => {
      cancelled = true;
      if (rafId) cancelAnimationFrame(rafId);
      uniformBuffer?.destroy();
      device?.destroy();
    };
  }, [reducedMotion]);

  function updateFromPoint(clientX: number, clientY: number) {
    if (reducedMotion) return;
    const rect = stageRef.current?.getBoundingClientRect();
    if (!rect || rect.width === 0 || rect.height === 0) return;

    const nx = ((clientX - rect.left) / rect.width) * 2 - 1;
    const ny = ((clientY - rect.top) / rect.height) * 2 - 1;
    const clampedX = Math.max(-1, Math.min(1, nx));
    const clampedY = Math.max(-1, Math.min(1, ny));

    pointerTargetRef.current = { x: clampedX, y: clampedY };
    setTilt({
      rx: -clampedY * 10,
      ry: clampedX * 10,
      px: 50 + clampedX * 36,
      py: 50 + clampedY * 36,
    });
  }

  function handlePointerMove(e: React.PointerEvent<HTMLDivElement>) {
    updateFromPoint(e.clientX, e.clientY);
  }

  function handlePointerUpOrLeave() {
    pointerTargetRef.current = { x: 0, y: 0 };
    setTilt({ rx: 0, ry: 0, px: 68, py: 26 });
  }

  return (
    <div
      ref={stageRef}
      onPointerMove={handlePointerMove}
      onPointerLeave={handlePointerUpOrLeave}
      onPointerUp={handlePointerUpOrLeave}
      onPointerCancel={handlePointerUpOrLeave}
      className="home-pass-stage relative mx-auto w-full max-w-[430px] pt-14 pb-14 sm:pt-14 sm:pb-14 px-2 sm:px-0 select-none"
      aria-label="Interactive ClubSpot member pass preview card"
    >
      {/* Floating depth chip 1 (clear above top edge, never covers card text or logo) */}
      <div
        aria-hidden="true"
        className="home-pass-chip-a flex absolute top-0 left-1 sm:top-0 sm:-left-6 lg:-left-10 z-20 items-center gap-1.5 sm:gap-2.5 rounded-xl sm:rounded-2xl border border-[var(--h-border-strong)] bg-[var(--h-surface)] px-2.5 py-1.5 sm:px-3.5 sm:py-2.5"
      >
        <span className="flex h-6 w-6 sm:h-8 sm:w-8 items-center justify-center rounded-lg sm:rounded-xl bg-[var(--h-surface-tint)] text-[var(--h-accent-text)] border border-[var(--h-border-strong)]">
          <UsersThree size={13} weight="bold" className="sm:hidden" />
          <UsersThree size={16} weight="bold" className="hidden sm:block" />
        </span>
        <div className="leading-tight">
          <p className="font-mono text-[10px] sm:text-[11px] font-semibold text-[var(--h-ink)] whitespace-nowrap">
            reg_no keyed
          </p>
          <p className="hidden sm:block text-[11px] text-[var(--h-body)]">
            0 duplicate rows
          </p>
        </div>
      </div>

      {/* Floating depth chip 2 (clear below bottom edge, never covers card text or logo) */}
      <div
        aria-hidden="true"
        className="home-pass-chip-b flex absolute bottom-0 right-1 sm:bottom-0 sm:-right-4 lg:-right-9 z-20 items-center gap-1.5 sm:gap-2.5 rounded-xl sm:rounded-2xl border border-[var(--h-border-strong)] bg-[var(--h-surface)] px-2.5 py-1.5 sm:px-3.5 sm:py-2.5"
      >
        <span className="flex h-6 w-6 sm:h-8 sm:w-8 items-center justify-center rounded-lg sm:rounded-xl bg-[var(--h-surface-tint)] text-[var(--h-accent-text)] border border-[var(--h-border-strong)]">
          <LockKey size={13} weight="bold" className="sm:hidden" />
          <LockKey size={16} weight="bold" className="hidden sm:block" />
        </span>
        <div className="leading-tight">
          <p className="font-mono text-[10px] sm:text-[11px] font-semibold text-[var(--h-ink)] whitespace-nowrap">
            RLS enforced
          </p>
          <p className="hidden sm:block text-[11px] text-[var(--h-body)]">
            48px check-in
          </p>
        </div>
      </div>

      {/* 3D motion wrapper (gentle resting tilt + auto sway on mobile & desktop) */}
      <div className="home-pass-motion relative z-10">
        {/* Pointer / touch interactive tilt wrapper */}
        <div
          className="home-pass-tilt-wrap relative"
          style={{
            transform: reducedMotion
              ? undefined
              : `rotateX(${tilt.rx.toFixed(2)}deg) rotateY(${tilt.ry.toFixed(2)}deg)`,
          }}
        >
          {/* Extruded physical 3D card thickness layers */}
          <div
            aria-hidden="true"
            className="home-pass-thickness pointer-events-none absolute inset-0"
          />
          <div
            aria-hidden="true"
            className="home-pass-thickness-mid pointer-events-none absolute inset-0"
          />

          {/* Main front card face */}
          <div
            data-render-mode={renderMode}
            className="home-pass-card relative aspect-[1.586/1] w-full overflow-hidden border border-white/40"
            style={{
              ["--pointer-x" as string]: `${tilt.px.toFixed(1)}%`,
              ["--pointer-y" as string]: `${tilt.py.toFixed(1)}%`,
            }}
          >
            {/* Single WebGPU holographic canvas */}
            <canvas
              ref={canvasRef}
              aria-hidden="true"
              className={[
                "pointer-events-none absolute inset-0 h-full w-full transition-opacity duration-500",
                renderMode === "webgpu" ? "opacity-100" : "opacity-0",
              ].join(" ")}
            />

            {/* CSS holographic foil layer */}
            <div
              aria-hidden="true"
              className={[
                "home-pass-sheen-css pointer-events-none absolute inset-0 transition-opacity duration-500",
                renderMode === "webgpu" ? "opacity-0" : "opacity-100",
              ].join(" ")}
            />

            {/* Animated moving white & peach sheen sweep */}
            <div
              aria-hidden="true"
              className="home-pass-sweep pointer-events-none absolute inset-0"
            />

            {/* Readability scrim & crisp inner bevel */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#7C2D12]/60 via-transparent to-[#7C2D12]/18"
            />
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-[1px] rounded-[19px] border border-white/28"
            />

            {/* Placeholder member pass overlay (zero real member data) */}
            <div className="relative z-10 flex h-full flex-col justify-between p-4 sm:p-6 text-white">
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2 sm:gap-2.5 min-w-0">
                  <span className="flex h-8 w-8 sm:h-10 sm:w-10 shrink-0 items-center justify-center rounded-xl bg-white/20 backdrop-blur-sm border border-white/35">
                    <svg
                      xmlns="http://www.w3.org/2000/svg"
                      viewBox="0 0 256 256"
                      width="20"
                      height="20"
                      aria-hidden="true"
                    >
                      <path
                        fill="#FFFFFF"
                        d="M 52 28 H 94 A 24 24 0 0 1 118 52 V 112 A 6 6 0 0 1 112 118 H 52 A 24 24 0 0 1 28 94 V 52 A 24 24 0 0 1 52 28 Z"
                      />
                      <path
                        fill="#FFFFFF"
                        d="M 52 138 H 112 A 6 6 0 0 1 118 144 V 204 A 24 24 0 0 1 94 228 H 52 A 24 24 0 0 1 28 204 V 162 A 24 24 0 0 1 52 138 Z"
                      />
                      <path
                        fill="#FFFFFF"
                        d="M 144 138 H 204 A 24 24 0 0 1 228 162 V 204 A 24 24 0 0 1 204 228 H 162 A 24 24 0 0 1 138 204 V 144 A 6 6 0 0 1 144 138 Z"
                      />
                      <circle cx="183" cy="73" r="46" fill="#FFEDD5" />
                    </svg>
                  </span>
                  <div className="leading-tight min-w-0">
                    <p className="home-display text-[15px] sm:text-base font-bold tracking-[-0.015em] text-white">
                      ClubSpot
                    </p>
                    <p className="text-[9px] sm:text-[10px] font-medium uppercase tracking-[0.06em] sm:tracking-[0.09em] text-white/90 whitespace-nowrap">
                      AWS Builder Group
                    </p>
                  </div>
                </div>

                <span className="shrink-0 rounded-full border border-white/35 bg-white/15 px-2.5 py-1 font-mono text-[9px] sm:text-[10px] font-semibold uppercase tracking-[0.08em] text-white backdrop-blur-sm whitespace-nowrap">
                  Member Pass
                </span>
              </div>

              <div className="flex items-end justify-between gap-3">
                <div className="space-y-0.5 min-w-0">
                  <p className="font-mono text-[9px] sm:text-[10px] uppercase tracking-[0.14em] text-white/85">
                    Pass Holder
                  </p>
                  <p className="home-display truncate text-xl sm:text-2xl font-bold tracking-[-0.02em] text-white drop-shadow-[0_1px_3px_rgba(124,45,18,0.5)]">
                    Your Name Here
                  </p>
                </div>

                <div
                  aria-hidden="true"
                  className="h-7 w-10 shrink-0 rounded-md border border-white/45 bg-gradient-to-br from-white/35 to-[#FFEDD5]/20 backdrop-blur-sm flex items-center justify-center"
                >
                  <div className="h-4 w-6 rounded-[3px] border border-white/55 grid grid-cols-2">
                    <span className="border-r border-white/40" />
                    <span />
                  </div>
                </div>
              </div>

              <div className="flex items-end justify-between gap-3 border-t border-white/25 pt-3">
                <div className="flex items-center gap-4 sm:gap-6 min-w-0">
                  <div className="min-w-0">
                    <p className="font-mono text-[9px] uppercase tracking-[0.12em] text-white/80">
                      Reg No
                    </p>
                    <p className="font-mono text-xs sm:text-[13px] font-semibold tracking-[0.04em] text-white">
                      REG-2026-000
                    </p>
                  </div>
                  <div className="min-w-0">
                    <p className="font-mono text-[9px] uppercase tracking-[0.12em] text-white/80">
                      Role
                    </p>
                    <p className="text-xs sm:text-[13px] font-semibold text-white truncate">
                      Member / Superior
                    </p>
                  </div>
                </div>

                <svg
                  aria-hidden="true"
                  width="44"
                  height="24"
                  viewBox="0 0 44 24"
                  fill="none"
                  className="shrink-0 opacity-90"
                >
                  <rect x="0" y="2" width="2" height="20" fill="#FFFFFF" />
                  <rect x="4" y="2" width="1" height="20" fill="#FFFFFF" />
                  <rect x="7" y="2" width="3" height="20" fill="#FFFFFF" />
                  <rect x="12" y="2" width="1" height="20" fill="#FFFFFF" />
                  <rect x="15" y="2" width="2" height="20" fill="#FFFFFF" />
                  <rect x="19" y="2" width="3" height="20" fill="#FFFFFF" />
                  <rect x="24" y="2" width="1" height="20" fill="#FFFFFF" />
                  <rect x="27" y="2" width="2" height="20" fill="#FFFFFF" />
                  <rect x="31" y="2" width="1" height="20" fill="#FFFFFF" />
                  <rect x="34" y="2" width="3" height="20" fill="#FFFFFF" />
                  <rect x="39" y="2" width="1" height="20" fill="#FFFFFF" />
                  <rect x="42" y="2" width="2" height="20" fill="#FFFFFF" />
                </svg>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Soft orange-tinted floor shadow beneath the floating card */}
      <div
        aria-hidden="true"
        className="home-pass-shadow mx-auto mt-5 h-7 w-[78%] rounded-full blur-xl"
      />
    </div>
  );
}
