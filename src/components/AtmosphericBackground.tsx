import { useEffect, useRef } from "react";
import { useSessionStore } from "@store/sessionStore";

const VERTEX_SHADER = `
  attribute vec2 a_position;
  void main() {
    gl_Position = vec4(a_position, 0.0, 1.0);
  }
`;

// React Bits-inspired Aurora Borealis WebGL shader with 2D simplex noise,
// 3-stop horizontal color ramps, smooth theme cross-fading, and 8-bit dithering.
const FRAGMENT_SHADER = `
  precision highp float;

  uniform vec2 u_resolution;
  uniform float u_time;
  uniform float u_dark;
  uniform float u_aurora;
  uniform float u_amplitude;
  uniform float u_blend;
  uniform float u_speed;

  // 2D Simplex Noise (Ashima / React Bits Aurora)
  vec3 permute(vec3 x) {
    return mod(((x * 34.0) + 1.0) * x, 289.0);
  }

  float snoise(vec2 v) {
    const vec4 C = vec4(
      0.211324865405187, 0.366025403784439,
      -0.577350269189626, 0.024390243902439
    );
    vec2 i  = floor(v + dot(v, C.yy));
    vec2 x0 = v - i + dot(i, C.xx);
    vec2 i1 = (x0.x > x0.y) ? vec2(1.0, 0.0) : vec2(0.0, 1.0);
    vec4 x12 = x0.xyxy + C.xxzz;
    x12.xy -= i1;
    i = mod(i, 289.0);

    vec3 p = permute(
      permute(i.y + vec3(0.0, i1.y, 1.0))
      + i.x + vec3(0.0, i1.x, 1.0)
    );

    vec3 m = max(
      0.5 - vec3(
        dot(x0, x0),
        dot(x12.xy, x12.xy),
        dot(x12.zw, x12.zw)
      ),
      0.0
    );
    m = m * m;
    m = m * m;

    vec3 x = 2.0 * fract(p * C.www) - 1.0;
    vec3 h = abs(x) - 0.5;
    vec3 ox = floor(x + 0.5);
    vec3 a0 = x - ox;
    m *= 1.79284291400159 - 0.85373472095314 * (a0 * a0 + h * h);

    vec3 g;
    g.x  = a0.x  * x0.x  + h.x  * x0.y;
    g.yz = a0.yz * x12.xz + h.yz * x12.yw;
    return 130.0 * dot(m, g);
  }

  // Subtle hash for 8-bit dithering (eliminates dark gradient banding)
  float hash(vec2 p) {
    p = fract(p * vec2(123.34, 456.21));
    p += dot(p, p + 45.32);
    return fract(p.x * p.y);
  }

  vec3 colorRamp(vec3 c0, vec3 c1, vec3 c2, float factor) {
    float f = clamp(factor, 0.0, 1.0);
    if (f < 0.5) {
      return mix(c0, c1, f * 2.0);
    }
    return mix(c1, c2, (f - 0.5) * 2.0);
  }

  void main() {
    vec2 uv = gl_FragCoord.xy / u_resolution.xy;
    float t = u_time * u_speed;

    // Undulating northern-lights curtain draped from the top of the viewport
    float height = snoise(vec2(uv.x * 2.0 + t * 0.1, t * 0.25)) * 0.5 * u_amplitude;
    height = exp(height);
    height = (uv.y * 2.0 - height + 0.2);
    float intensity = 0.6 * height;

    float midPoint = 0.20;
    float auroraAlpha = smoothstep(
      midPoint - u_blend * 0.5,
      midPoint + u_blend * 0.5,
      intensity
    );
    float glowIntensity = clamp(intensity, 0.0, 1.35);

    // Dark palette: Cozy Midnight Plum with Berry-Rose -> Twilight Violet -> Sky Ocean aurora
    vec3 dBase  = vec3(0.055, 0.047, 0.098); // #0e0c19
    vec3 dStop0 = vec3(0.925, 0.282, 0.600); // #ec4899 berry-rose
    vec3 dStop1 = vec3(0.486, 0.227, 0.929); // #7c3aed twilight violet
    vec3 dStop2 = vec3(0.220, 0.741, 0.973); // #38bdf8 ocean sky
    vec3 darkRamp = colorRamp(dStop0, dStop1, dStop2, uv.x);
    vec3 darkCol = dBase * (1.0 - auroraAlpha * 0.35) + (glowIntensity * darkRamp) * auroraAlpha * 0.68;

    // Light palette: Sky-Milk Porcelain with Cotton-Candy -> Lavender -> Pastel Sky aurora
    vec3 lBase  = vec3(0.953, 0.965, 0.988); // #f3f6fc
    vec3 lStop0 = vec3(0.957, 0.447, 0.714); // #f472b6 cotton-candy pink
    vec3 lStop1 = vec3(0.655, 0.545, 0.980); // #a78bfa soft lavender
    vec3 lStop2 = vec3(0.220, 0.741, 0.973); // #38bdf8 pastel sky
    vec3 lightRamp = colorRamp(lStop0, lStop1, lStop2, uv.x);
    float lightStrength = auroraAlpha * clamp(intensity * 0.52, 0.0, 0.46);
    vec3 lightCol = mix(lBase, lightRamp, lightStrength);

    vec3 col = mix(lightCol, darkCol, u_dark);

    // Secret TEAM AURA / Aurora boreal curtain palette (classic northern lights)
    if (u_aurora > 0.001) {
      vec3 aBase  = vec3(0.024, 0.067, 0.072); // #061112 deep obsidian pine
      vec3 aStop0 = vec3(0.055, 0.647, 0.914); // #0ea5e9 arctic cyan
      vec3 aStop1 = vec3(0.204, 0.827, 0.600); // #34d399 aurora emerald
      vec3 aStop2 = vec3(0.365, 1.000, 0.675); // #5dffac luminous boreal mint
      vec3 auroraRamp = colorRamp(aStop0, aStop1, aStop2, uv.x);
      vec3 auroraCol = aBase * (1.0 - auroraAlpha * 0.35) + (glowIntensity * auroraRamp) * auroraAlpha * 0.72;
      col = mix(col, auroraCol, u_aurora);
    }

    // Subtle film-grain dithering (eliminates 8-bit gradient banding)
    float grain = (hash(gl_FragCoord.xy + fract(u_time * 0.25)) - 0.5) * mix(0.012, 0.022, max(u_dark, u_aurora));
    col = clamp(col + grain, 0.0, 1.0);

    gl_FragColor = vec4(col, 1.0);
  }
`;

function compileShader(
  gl: WebGLRenderingContext,
  type: number,
  source: string
): WebGLShader | null {
  const shader = gl.createShader(type);
  if (!shader) return null;
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    gl.deleteShader(shader);
    return null;
  }
  return shader;
}

interface AtmosphericBackgroundProps {
  amplitude?: number;
  blend?: number;
  speed?: number;
}

/**
 * Full-viewport WebGL Aurora Borealis backdrop inspired by React Bits Aurora.
 * Falls back silently to the CSS .app-shell background if WebGL is unavailable.
 */
export function AtmosphericBackground({
  amplitude = 1.0,
  blend = 0.5,
  speed = 0.6,
}: AtmosphericBackgroundProps = {}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const colorMode = useSessionStore((state) => state.colorMode);
  const reducedMotionSetting = useSessionStore((state) => state.reducedMotion);
  const secretTheme = useSessionStore((state) => state.secretTheme);
  const darkTargetRef = useRef(colorMode === "dark" ? 1 : 0);
  const auroraTargetRef = useRef(secretTheme === "aurora" ? 1 : 0);
  const paramsRef = useRef({ amplitude, blend, speed });

  useEffect(() => {
    darkTargetRef.current = colorMode === "dark" ? 1 : 0;
  }, [colorMode]);

  useEffect(() => {
    auroraTargetRef.current = secretTheme === "aurora" ? 1 : 0;
  }, [secretTheme]);

  useEffect(() => {
    paramsRef.current = { amplitude, blend, speed };
  }, [amplitude, blend, speed]);

  useEffect(() => {
    if (reducedMotionSetting) return;
    const canvas = canvasRef.current;
    if (!canvas) return;

    let gl: WebGLRenderingContext | null = null;
    try {
      gl = canvas.getContext("webgl", {
        alpha: false,
        antialias: false,
        depth: false,
        stencil: false,
        powerPreference: "low-power",
      });
    } catch {
      return;
    }
    if (!gl) return;

    const vert = compileShader(gl, gl.VERTEX_SHADER, VERTEX_SHADER);
    const frag = compileShader(gl, gl.FRAGMENT_SHADER, FRAGMENT_SHADER);
    if (!vert || !frag) return;

    const program = gl.createProgram();
    if (!program) return;
    gl.attachShader(program, vert);
    gl.attachShader(program, frag);
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      gl.deleteProgram(program);
      return;
    }

    gl.useProgram(program);

    const buffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(
      gl.ARRAY_BUFFER,
      new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]),
      gl.STATIC_DRAW
    );

    const posLoc = gl.getAttribLocation(program, "a_position");
    gl.enableVertexAttribArray(posLoc);
    gl.vertexAttribPointer(posLoc, 2, gl.FLOAT, false, 0, 0);

    const resLoc = gl.getUniformLocation(program, "u_resolution");
    const timeLoc = gl.getUniformLocation(program, "u_time");
    const darkLoc = gl.getUniformLocation(program, "u_dark");
    const auroraLoc = gl.getUniformLocation(program, "u_aurora");
    const amplitudeLoc = gl.getUniformLocation(program, "u_amplitude");
    const blendLoc = gl.getUniformLocation(program, "u_blend");
    const speedLoc = gl.getUniformLocation(program, "u_speed");

    const resize = () => {
      // Cap DPR at 1.25 for silky look without wasting fragment work on 4K displays
      const dpr = Math.min(window.devicePixelRatio || 1, 1.25);
      const w = Math.max(1, Math.floor(window.innerWidth * dpr));
      const h = Math.max(1, Math.floor(window.innerHeight * dpr));
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
        gl!.viewport(0, 0, w, h);
      }
    };

    resize();
    window.addEventListener("resize", resize);

    const motionQuery =
      typeof window.matchMedia === "function"
        ? window.matchMedia("(prefers-reduced-motion: reduce)")
        : null;
    let reducedMotion = motionQuery?.matches ?? false;

    let rafId = 0;
    let currentDark = darkTargetRef.current;
    let currentAurora = auroraTargetRef.current;
    const start = performance.now();

    const renderFrame = (now: number) => {
      if (!gl) return;
      const target = darkTargetRef.current;
      const auroraTarget = auroraTargetRef.current;
      // Smoothly cross-fade between Light, Dark, and Aurora shader palettes
      currentDark += (target - currentDark) * 0.08;
      if (Math.abs(target - currentDark) < 0.002) {
        currentDark = target;
      }
      currentAurora += (auroraTarget - currentAurora) * 0.08;
      if (Math.abs(auroraTarget - currentAurora) < 0.002) {
        currentAurora = auroraTarget;
      }

      const { amplitude: amp, blend: bl, speed: spd } = paramsRef.current;
      gl.uniform2f(resLoc, canvas.width, canvas.height);
      gl.uniform1f(timeLoc, (now - start) * 0.001);
      gl.uniform1f(darkLoc, currentDark);
      gl.uniform1f(auroraLoc, currentAurora);
      gl.uniform1f(amplitudeLoc, amp);
      gl.uniform1f(blendLoc, bl);
      gl.uniform1f(speedLoc, spd);
      gl.drawArrays(gl.TRIANGLES, 0, 6);

      if (!reducedMotion && !document.hidden) {
        rafId = window.requestAnimationFrame(renderFrame);
      }
    };

    rafId = window.requestAnimationFrame(renderFrame);

    const onVisibilityChange = () => {
      if (!document.hidden && !reducedMotion) {
        window.cancelAnimationFrame(rafId);
        rafId = window.requestAnimationFrame(renderFrame);
      }
    };
    document.addEventListener("visibilitychange", onVisibilityChange);

    const onMotionChange = (event: MediaQueryListEvent) => {
      reducedMotion = event.matches;
      window.cancelAnimationFrame(rafId);
      if (!reducedMotion && !document.hidden) {
        rafId = window.requestAnimationFrame(renderFrame);
      }
    };
    motionQuery?.addEventListener?.("change", onMotionChange);

    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener("resize", resize);
      document.removeEventListener("visibilitychange", onVisibilityChange);
      motionQuery?.removeEventListener?.("change", onMotionChange);
      gl?.deleteBuffer(buffer);
      gl?.deleteProgram(program);
      gl?.deleteShader(vert);
      gl?.deleteShader(frag);
    };
  }, [reducedMotionSetting]);

  if (reducedMotionSetting) return null;

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="fixed inset-0 z-0 size-full pointer-events-none select-none"
    />
  );
}
