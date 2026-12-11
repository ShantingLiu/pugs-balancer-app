import { useEffect, useRef } from "react";
import { useSessionStore } from "@store/sessionStore";

const VERTEX_SHADER = `
  attribute vec2 a_position;
  void main() {
    gl_Position = vec4(a_position, 0.0, 1.0);
  }
`;

// Domain-warped organic silk/mesh gradient with smooth dithering & subtle film grain
const FRAGMENT_SHADER = `
  precision highp float;

  uniform vec2 u_resolution;
  uniform float u_time;
  uniform float u_dark;
  uniform float u_aurora;

  // Hash & 2D value noise
  float hash(vec2 p) {
    p = fract(p * vec2(123.34, 456.21));
    p += dot(p, p + 45.32);
    return fract(p.x * p.y);
  }

  float noise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(hash(i + vec2(0.0, 0.0)), hash(i + vec2(1.0, 0.0)), u.x),
      mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x),
      u.y
    );
  }

  float fbm(vec2 p) {
    float v = 0.0;
    float a = 0.52;
    mat2 rot = mat2(0.80, 0.60, -0.60, 0.80);
    for (int i = 0; i < 4; i++) {
      v += a * noise(p);
      p = rot * p * 1.92;
      a *= 0.5;
    }
    return v;
  }

  void main() {
    vec2 uv = gl_FragCoord.xy / u_resolution.xy;
    float aspect = u_resolution.x / max(u_resolution.y, 1.0);
    vec2 p = (uv - 0.5) * vec2(aspect, 1.0);

    float t = u_time * 0.14;

    // Two-stage domain warping for flowing silk folds
    vec2 q = vec2(
      fbm(p * 1.15 + vec2(t * 0.6, -t * 0.35)),
      fbm(p * 1.15 + vec2(-t * 0.4, t * 0.5) + vec2(4.2, 1.7))
    );

    vec2 r = vec2(
      fbm(p * 1.35 + 1.45 * q + vec2(1.7, 9.2) + 0.32 * t),
      fbm(p * 1.35 + 1.45 * q + vec2(8.3, 2.8) - 0.28 * t)
    );

    float f = fbm(p * 1.25 + 1.35 * r);

    // Directional silk sheen along fold crests
    float fold = smoothstep(0.18, 0.88, f);
    float ribbonA = smoothstep(0.22, 0.85, length(q));
    float ribbonB = smoothstep(0.15, 0.85, r.x);

    // Spatial anchoring: berry-rose bias left/top-left, sapphire-sky bias right/bottom-right
    float roseMask = smoothstep(0.95, 0.05, uv.x * 0.85 + uv.y * 0.25);
    float skyMask  = smoothstep(0.05, 0.95, uv.x * 0.85 + (1.0 - uv.y) * 0.25);

    // Dark palette: Midnight Velvet Silk (obsidian-plum, deep indigo, muted berry-rose, twilight sapphire)
    vec3 dBase   = vec3(0.055, 0.047, 0.098); // #0e0c19
    vec3 dIndigo = vec3(0.118, 0.094, 0.220); // #1e1838
    vec3 dRose   = vec3(0.365, 0.102, 0.255); // #5d1a41
    vec3 dSky    = vec3(0.075, 0.205, 0.340); // #133457
    vec3 dEdge   = vec3(0.240, 0.145, 0.365); // subtle violet silk crest

    vec3 darkCol = mix(dBase, dIndigo, fold * 0.85);
    darkCol = mix(darkCol, dRose, ribbonA * roseMask * 0.62);
    darkCol = mix(darkCol, dSky,  ribbonB * skyMask  * 0.62);
    darkCol += dEdge * pow(clamp(f, 0.0, 1.0), 3.0) * 0.26;

    // Gentle vignette so edges stay calm and grounded
    float vig = 1.0 - smoothstep(0.45, 1.35, length(p));
    darkCol *= mix(0.84, 1.06, vig);

    // Light palette: Sky-Milk Silk (porcelain, airy periwinkle, blush quartz, soft mist)
    vec3 lBase  = vec3(0.945, 0.962, 0.985);
    vec3 lMist  = vec3(0.895, 0.935, 0.985);
    vec3 lBlush = vec3(0.978, 0.895, 0.935);
    vec3 lSky   = vec3(0.855, 0.925, 0.988);

    vec3 lightCol = mix(lBase, lMist, fold * 0.7);
    lightCol = mix(lightCol, lBlush, ribbonA * roseMask * 0.55);
    lightCol = mix(lightCol, lSky,   ribbonB * skyMask  * 0.55);

    vec3 col = mix(lightCol, darkCol, u_dark);

    // Secret TEAM AURA / Aurora boreal curtain palette
    if (u_aurora > 0.001) {
      vec3 aBase   = vec3(0.024, 0.067, 0.072); // #061112 deep obsidian pine
      vec3 aTeal   = vec3(0.055, 0.188, 0.196); // #0e3032 boreal slate teal
      vec3 aGreen  = vec3(0.065, 0.430, 0.340); // #116e57 aurora emerald
      vec3 aMint   = vec3(0.365, 0.960, 0.675); // #5df5ac luminous mint crest

      // Shimmering vertical-diagonal aurora curtains
      float curtainWave = sin(p.x * 3.1 + q.x * 2.6 + t * 1.4) * 0.5 + 0.5;
      float curtain = smoothstep(0.15, 0.92, curtainWave * fold + ribbonA * 0.35);
      float topGlow = smoothstep(0.05, 0.95, uv.y * 0.85 + 0.15);

      vec3 auroraCol = mix(aBase, aTeal, fold * 0.9);
      auroraCol = mix(auroraCol, aGreen, curtain * topGlow * 0.72);
      auroraCol += aMint * pow(clamp(curtain * topGlow, 0.0, 1.0), 3.4) * 0.42;
      auroraCol *= mix(0.84, 1.08, vig);

      col = mix(col, auroraCol, u_aurora);
    }

    // Subtle film-grain dithering (eliminates 8-bit gradient banding)
    float grain = (hash(gl_FragCoord.xy + fract(u_time * 0.25)) - 0.5) * mix(0.016, 0.028, max(u_dark, u_aurora));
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

/**
 * Full-viewport domain-warped WebGL silk gradient backdrop.
 * Falls back silently to the CSS .app-shell background if WebGL is unavailable.
 */
export function AtmosphericBackground() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const colorMode = useSessionStore((state) => state.colorMode);
  const reducedMotionSetting = useSessionStore((state) => state.reducedMotion);
  const secretTheme = useSessionStore((state) => state.secretTheme);
  const darkTargetRef = useRef(colorMode === "dark" ? 1 : 0);
  const auroraTargetRef = useRef(secretTheme === "aurora" ? 1 : 0);

  useEffect(() => {
    darkTargetRef.current = colorMode === "dark" ? 1 : 0;
  }, [colorMode]);

  useEffect(() => {
    auroraTargetRef.current = secretTheme === "aurora" ? 1 : 0;
  }, [secretTheme]);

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

    const reducedMotion =
      typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;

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

      gl.uniform2f(resLoc, canvas.width, canvas.height);
      gl.uniform1f(timeLoc, (now - start) * 0.001);
      gl.uniform1f(darkLoc, currentDark);
      gl.uniform1f(auroraLoc, currentAurora);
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

    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener("resize", resize);
      document.removeEventListener("visibilitychange", onVisibilityChange);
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
