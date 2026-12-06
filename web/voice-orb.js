(function (root) {
  'use strict';

  const PALETTE = {
    cBlue:  [0.57, 0.61, 1.00], // periwinkle blue
    cLilac: [0.80, 0.60, 1.00], // soft orchid lilac
    cPink:  [0.99, 0.84, 0.96], // delicate blush mist
    cDone:  [0.45, 0.87, 0.75]  // serene pearl-mint completion tint
  };

  const VERT_SRC = `
    attribute vec2 a_pos;
    varying vec2 v_uv;
    void main() {
      v_uv = a_pos;
      gl_Position = vec4(a_pos, 0.0, 1.0);
    }
  `;

  const FRAG_SRC = `
    precision highp float;
    varying vec2 v_uv;

    uniform float u_time;
    uniform float u_amp;
    uniform float u_vortex;
    uniform float u_done;
    uniform float u_check;
    uniform float u_dark;
    uniform float u_pulse;
    uniform vec3 u_cBlue;
    uniform vec3 u_cLilac;
    uniform vec3 u_cPink;
    uniform vec3 u_cDone;

    float hash(vec3 p) {
      p = fract(p * 0.3183099 + 0.1);
      p *= 17.0;
      return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
    }

    float noise(vec3 x) {
      vec3 i = floor(x);
      vec3 f = fract(x);
      f = f * f * (3.0 - 2.0 * f);
      return mix(
        mix(mix(hash(i + vec3(0,0,0)), hash(i + vec3(1,0,0)), f.x),
            mix(hash(i + vec3(0,1,0)), hash(i + vec3(1,1,0)), f.x), f.y),
        mix(mix(hash(i + vec3(0,0,1)), hash(i + vec3(1,0,1)), f.x),
            mix(hash(i + vec3(0,1,1)), hash(i + vec3(1,1,1)), f.x), f.y),
        f.z
      );
    }

    float fbm(vec3 p) {
      float v = 0.0;
      float a = 0.55;
      for (int i = 0; i < 3; i++) {
        v += a * noise(p);
        p = p * 1.92 + vec3(1.7, 9.2, 4.3);
        a *= 0.48;
      }
      return v;
    }

    mat2 rot2(float a) {
      float c = cos(a), s = sin(a);
      return mat2(c, -s, s, c);
    }

    float sdSeg(vec2 p, vec2 a, vec2 b) {
      vec2 pa = p - a, ba = b - a;
      float h = clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0);
      return length(pa - ba * h);
    }

    void main() {
      float floatY = sin(u_time * 1.35) * 0.022;
      vec2 p = v_uv - vec2(0.0, floatY);

      float R = 0.64 + u_amp * 0.056 + sin(u_time * 1.6) * 0.008 + u_pulse * 0.026;
      float dist = length(p);
      float rn = dist / R;

      float outerGlow = exp(-max(rn - 0.85, 0.0) * 3.1) * (0.28 + u_amp * 0.24);
      float echoWave = exp(-pow((rn - (1.06 + fract(u_time * 0.35) * 0.32)) * 6.5, 2.0))
                       * (1.0 - fract(u_time * 0.35)) * smoothstep(0.18, 0.75, u_amp) * 0.22;

      vec3 haloColor = mix(u_cLilac, u_cBlue, 0.45);
      haloColor = mix(haloColor, u_cDone, u_done * 0.5);

      float sphereMask = 1.0 - smoothstep(0.965, 1.025, rn);
      if (sphereMask <= 0.001) {
        float a = clamp(outerGlow + echoWave, 0.0, 1.0);
        vec3 col = mix(haloColor, vec3(1.0), 0.35 * (1.0 - u_dark));
        gl_FragColor = vec4(col * a, a);
        return;
      }

      vec2 sp = p / R;
      float z = sqrt(max(0.0, 1.0 - dot(sp, sp)));

      float ang = u_time * 0.18 + u_vortex * u_time * 0.95;
      vec2 rsp = rot2(sin(ang) * 0.35 + u_vortex * u_time * 0.8) * sp;

      vec3 q = vec3(rsp * 1.38, u_time * 0.24);
      float warpX = fbm(q + vec3(0.0, 0.0, u_time * 0.12)) - 0.5;
      float warpY = fbm(q + vec3(5.2, 1.3, -u_time * 0.10)) - 0.5;
      vec2 w = rsp + vec2(warpX, warpY) * (0.38 + u_amp * 0.18);

      float bluePocket1 = exp(-dot(w - vec2(-0.46, -0.34), w - vec2(-0.46, -0.34)) * 2.5);
      float bluePocket2 = exp(-dot(w - vec2( 0.26,  0.22), w - vec2( 0.26,  0.22)) * 2.1);
      float fBlue = clamp(bluePocket1 * 0.92 + bluePocket2 * 0.82, 0.0, 1.0);

      float lilacPocket1 = exp(-dot(w - vec2( 0.52,  0.04), w - vec2( 0.52,  0.04)) * 2.3);
      float lilacPocket2 = exp(-dot(w - vec2(-0.34, -0.52), w - vec2(-0.34, -0.52)) * 2.6);
      float fLilac = clamp(lilacPocket1 * 0.95 + lilacPocket2 * 0.72, 0.0, 1.0);

      float pinkPocket = exp(-dot(w - vec2(-0.14, -0.06), w - vec2(-0.14, -0.06)) * 2.3);
      float fPink = clamp(pinkPocket * (0.78 + u_amp * 0.22), 0.0, 1.0);

      float whiteTopLeft = exp(-dot(sp - vec2(-0.44, 0.44), sp - vec2(-0.44, 0.44)) * 1.9);
      float whiteBotRight = exp(-dot(sp - vec2( 0.46, -0.44), sp - vec2( 0.46, -0.44)) * 2.0);
      float cloudSoft = fbm(vec3(w * 1.65, u_time * 0.20));

      vec3 col = mix(vec3(0.97, 0.96, 1.00), vec3(0.24, 0.25, 0.38), u_dark * 0.42);
      col = mix(col, u_cPink,  fPink * (0.58 + u_dark * 0.16));
      col = mix(col, u_cBlue,  fBlue * (0.76 + u_amp * 0.12));
      col = mix(col, u_cLilac, fLilac * (0.74 + u_amp * 0.10));

      col = mix(col, vec3(1.0, 0.99, 1.0), smoothstep(0.42, 0.88, cloudSoft) * (0.34 - u_dark * 0.08));
      col = mix(col, mix(u_cDone, vec3(1.0), 0.32), u_done * 0.42);

      col = mix(col, vec3(1.0), clamp(whiteTopLeft * 0.86, 0.0, 0.92));
      col = mix(col, vec3(1.0), clamp(whiteBotRight * 0.82, 0.0, 0.90));

      float fresnel = pow(1.0 - z, 2.35);
      col = mix(col, vec3(1.0), fresnel * (0.86 - u_dark * 0.12));

      col += vec3(0.06, 0.05, 0.08) * u_amp * z;

      if (u_check > 0.01) {
        vec2 cp = sp;
        vec2 a = vec2(-0.22, -0.01);
        vec2 b = vec2(-0.04, -0.18);
        vec2 c = vec2( 0.25,  0.16);
        float p1 = clamp(u_check / 0.45, 0.0, 1.0);
        float p2 = clamp((u_check - 0.45) / 0.55, 0.0, 1.0);
        float d1 = sdSeg(cp, a, mix(a, b, p1));
        float d2 = p2 > 0.001 ? sdSeg(cp, b, mix(b, c, p2)) : 99.0;
        float d = min(d1, d2);
        float checkMask = 1.0 - smoothstep(0.028, 0.044, d);
        vec3 checkCol = mix(vec3(0.22, 0.34, 0.48), vec3(1.0), u_dark);
        col = mix(col, checkCol, checkMask * 0.92);
      }

      float totalAlpha = clamp(sphereMask + (1.0 - sphereMask) * (outerGlow + echoWave), 0.0, 1.0);
      vec3 finalCol = mix(mix(haloColor, vec3(1.0), 0.35 * (1.0 - u_dark)), col, sphereMask);
      gl_FragColor = vec4(finalCol * totalAlpha, totalAlpha);
    }
  `;

  function createRenderer(canvas) {
    let gl = null;
    try {
      gl = canvas.getContext('webgl', {alpha: true, antialias: true, premultipliedAlpha: true});
    } catch {}

    if (gl) {
      const compile = (type, src) => {
        const shader = gl.createShader(type);
        if (!shader) return null;
        gl.shaderSource(shader, src);
        gl.compileShader(shader);
        if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
          gl.deleteShader(shader);
          return null;
        }
        return shader;
      };
      const vs = compile(gl.VERTEX_SHADER, VERT_SRC);
      const fs = compile(gl.FRAGMENT_SHADER, FRAG_SRC);
      if (vs && fs) {
        const prog = gl.createProgram();
        gl.attachShader(prog, vs);
        gl.attachShader(prog, fs);
        gl.linkProgram(prog);
        if (gl.getProgramParameter(prog, gl.LINK_STATUS)) {
          const buf = gl.createBuffer();
          gl.bindBuffer(gl.ARRAY_BUFFER, buf);
          gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]), gl.STATIC_DRAW);
          const posLoc = gl.getAttribLocation(prog, 'a_pos');
          const locs = {
            time: gl.getUniformLocation(prog, 'u_time'),
            amp: gl.getUniformLocation(prog, 'u_amp'),
            vortex: gl.getUniformLocation(prog, 'u_vortex'),
            done: gl.getUniformLocation(prog, 'u_done'),
            check: gl.getUniformLocation(prog, 'u_check'),
            dark: gl.getUniformLocation(prog, 'u_dark'),
            pulse: gl.getUniformLocation(prog, 'u_pulse'),
            cBlue: gl.getUniformLocation(prog, 'u_cBlue'),
            cLilac: gl.getUniformLocation(prog, 'u_cLilac'),
            cPink: gl.getUniformLocation(prog, 'u_cPink'),
            cDone: gl.getUniformLocation(prog, 'u_cDone')
          };

          return {
            kind: 'webgl',
            draw(st, dark) {
              const rect = canvas.getBoundingClientRect();
              const dpr = Math.min(root.devicePixelRatio || 1, 2);
              const w = Math.max(160, Math.round((rect.width || 200) * dpr));
              const h = Math.max(160, Math.round((rect.height || 200) * dpr));
              if (canvas.width !== w || canvas.height !== h) {
                canvas.width = w;
                canvas.height = h;
              }
              gl.viewport(0, 0, w, h);
              gl.clearColor(0, 0, 0, 0);
              gl.clear(gl.COLOR_BUFFER_BIT);
              gl.useProgram(prog);
              gl.bindBuffer(gl.ARRAY_BUFFER, buf);
              gl.enableVertexAttribArray(posLoc);
              gl.vertexAttribPointer(posLoc, 2, gl.FLOAT, false, 0, 0);
              gl.uniform1f(locs.time, st.driftPhase);
              gl.uniform1f(locs.amp, st.amp);
              gl.uniform1f(locs.vortex, st.vortex);
              gl.uniform1f(locs.done, st.doneMix);
              gl.uniform1f(locs.check, st.checkDraw);
              gl.uniform1f(locs.dark, dark ? 1.0 : 0.0);
              gl.uniform1f(locs.pulse, st.pulse);
              gl.uniform3fv(locs.cBlue, PALETTE.cBlue);
              gl.uniform3fv(locs.cLilac, PALETTE.cLilac);
              gl.uniform3fv(locs.cPink, PALETTE.cPink);
              gl.uniform3fv(locs.cDone, PALETTE.cDone);
              gl.drawArrays(gl.TRIANGLES, 0, 6);
            }
          };
        }
      }
    }

    // Smooth Canvas 2D volumetric cloud fallback (zero hard lines)
    const ctx = canvas.getContext('2d');
    const rgb = (arr, a) => `rgba(${Math.round(arr[0] * 255)},${Math.round(arr[1] * 255)},${Math.round(arr[2] * 255)},${a})`;
    return {
      kind: '2d',
      draw(st, dark) {
        if (!ctx) return;
        const rect = canvas.getBoundingClientRect();
        const dpr = Math.min(root.devicePixelRatio || 1, 2);
        const w = Math.max(160, Math.round(rect.width || 200));
        const h = Math.max(160, Math.round(rect.height || 200));
        if (canvas.width !== w * dpr || canvas.height !== h * dpr) {
          canvas.width = w * dpr;
          canvas.height = h * dpr;
        }
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.clearRect(0, 0, w, h);

        const t = st.driftPhase;
        const cx = w / 2;
        const cy = h / 2 + Math.sin(t * 1.35) * 4;
        const R = Math.min(w, h) * (0.32 + st.amp * 0.03 + st.pulse * 0.015);

        const halo = ctx.createRadialGradient(cx, cy, R * 0.72, cx, cy, R * 1.48);
        const haloRgb = st.doneMix > 0.5 ? PALETTE.cDone : PALETTE.cLilac;
        halo.addColorStop(0, rgb(haloRgb, 0.28 + st.amp * 0.18));
        halo.addColorStop(1, rgb(haloRgb, 0));
        ctx.fillStyle = halo;
        ctx.beginPath();
        ctx.arc(cx, cy, R * 1.48, 0, Math.PI * 2);
        ctx.fill();

        ctx.save();
        ctx.beginPath();
        ctx.arc(cx, cy, R, 0, Math.PI * 2);
        ctx.fillStyle = dark ? '#25263d' : '#faf8ff';
        ctx.fill();
        ctx.clip();

        const swirl = st.vortex * t * 1.1;
        const clouds = [
          {col: PALETTE.cBlue,  x: cx - R * 0.42 + Math.cos(t * 0.5 + swirl) * R * 0.14, y: cy + R * 0.32 + Math.sin(t * 0.6 + swirl) * R * 0.12, r: R * 0.88, a: 0.72},
          {col: PALETTE.cBlue,  x: cx + R * 0.24 + Math.sin(t * 0.45 + swirl) * R * 0.12, y: cy - R * 0.22 + Math.cos(t * 0.5 + swirl) * R * 0.12, r: R * 0.85, a: 0.68},
          {col: PALETTE.cLilac, x: cx + R * 0.48 + Math.cos(t * 0.4 + 2 + swirl) * R * 0.12, y: cy + R * 0.02 + Math.sin(t * 0.5 + 1 + swirl) * R * 0.12, r: R * 0.84, a: 0.74},
          {col: PALETTE.cPink,  x: cx - R * 0.12 + Math.sin(t * 0.55) * R * 0.1, y: cy + R * 0.06 + Math.cos(t * 0.45) * R * 0.1, r: R * 0.78, a: 0.65}
        ];
        for (const c of clouds) {
          const g = ctx.createRadialGradient(c.x, c.y, 1, c.x, c.y, c.r);
          g.addColorStop(0, rgb(c.col, c.a));
          g.addColorStop(1, rgb(c.col, 0));
          ctx.fillStyle = g;
          ctx.beginPath();
          ctx.arc(c.x, c.y, c.r, 0, Math.PI * 2);
          ctx.fill();
        }

        if (st.doneMix > 0.02) {
          ctx.fillStyle = rgb(PALETTE.cDone, st.doneMix * 0.28);
          ctx.fillRect(cx - R, cy - R, R * 2, R * 2);
        }

        const rim = ctx.createRadialGradient(cx, cy, R * 0.62, cx, cy, R);
        rim.addColorStop(0, 'rgba(255,255,255,0)');
        rim.addColorStop(0.76, 'rgba(255,255,255,0.22)');
        rim.addColorStop(1, 'rgba(255,255,255,0.92)');
        ctx.fillStyle = rim;
        ctx.beginPath();
        ctx.arc(cx, cy, R, 0, Math.PI * 2);
        ctx.fill();

        const hi1 = ctx.createRadialGradient(cx - R * 0.44, cy - R * 0.44, 1, cx - R * 0.44, cy - R * 0.44, R * 0.82);
        hi1.addColorStop(0, 'rgba(255,255,255,0.92)');
        hi1.addColorStop(1, 'rgba(255,255,255,0)');
        ctx.fillStyle = hi1;
        ctx.fillRect(cx - R, cy - R, R * 2, R * 2);

        const hi2 = ctx.createRadialGradient(cx + R * 0.46, cy + R * 0.44, 1, cx + R * 0.46, cy + R * 0.44, R * 0.78);
        hi2.addColorStop(0, 'rgba(255,255,255,0.88)');
        hi2.addColorStop(1, 'rgba(255,255,255,0)');
        ctx.fillStyle = hi2;
        ctx.fillRect(cx - R, cy - R, R * 2, R * 2);

        if (st.checkDraw > 0.02) {
          const p = st.checkDraw;
          const x1 = cx - R * 0.22, y1 = cy + R * 0.01;
          const x2 = cx - R * 0.04, y2 = cy + R * 0.18;
          const x3 = cx + R * 0.25, y3 = cy - R * 0.16;
          ctx.strokeStyle = dark ? '#ffffff' : '#38577a';
          ctx.lineWidth = Math.max(2.6, R * 0.075);
          ctx.lineCap = 'round';
          ctx.lineJoin = 'round';
          ctx.beginPath();
          ctx.moveTo(x1, y1);
          if (p <= 0.45) {
            const f = p / 0.45;
            ctx.lineTo(x1 + (x2 - x1) * f, y1 + (y2 - y1) * f);
          } else {
            ctx.lineTo(x2, y2);
            const f = Math.min(1, (p - 0.45) / 0.55);
            ctx.lineTo(x2 + (x3 - x2) * f, y2 + (y3 - y2) * f);
          }
          ctx.stroke();
        }

        ctx.restore();
      }
    };
  }

  function createVoiceOrb(canvas) {
    if (!canvas) {
      return {start() {}, stop() {}, setPhase() {}, setLevel() {}, renderStatic() {}};
    }
    const reducedMotion = typeof matchMedia === 'function' ? matchMedia('(prefers-reduced-motion: reduce)') : {matches: false};
    const renderer = createRenderer(canvas);
    const st = {
      phase: 'idle',
      inputLevel: 0,
      amp: 0.08,
      driftPhase: 0.6,
      vortex: 0,
      doneMix: 0,
      checkDraw: 0,
      pulse: 0
    };
    let raf = 0;
    let running = false;
    let lastMs = 0;

    const isDark = () => document.documentElement.dataset.theme === 'dark';
    const isReduced = () => reducedMotion.matches || document.documentElement.dataset.effects === 'off';

    function renderStatic() {
      st.amp = st.phase === 'recording' ? 0.16 : 0.06;
      st.vortex = st.phase === 'busy' ? 0.5 : 0;
      st.doneMix = (st.phase === 'done' || st.phase === 'replying') ? 1 : 0;
      st.checkDraw = (st.phase === 'done' || st.phase === 'replying') ? 1 : 0;
      st.pulse = 0;
      renderer.draw(st, isDark());
    }

    function step(nowMs) {
      if (!running) return;
      if (isReduced()) {
        renderStatic();
        raf = 0;
        running = false;
        return;
      }
      const dt = lastMs ? Math.min(0.05, (nowMs - lastMs) / 1000) : 0.016;
      lastMs = nowMs;
      const t = nowMs / 1000;

      let targetAmp = 0.06;
      let speedMul = 0.68;
      let targetVortex = 0;
      let targetDone = 0;
      let targetCheck = 0;

      if (st.phase === 'recording') {
        targetAmp = Math.max(0.08, Math.min(1, st.inputLevel * 0.85));
        speedMul = 0.78 + targetAmp * 0.9;
        // Gently decay input level between Android RMS callbacks so breathing stays fluid
        st.inputLevel = Math.max(0, st.inputLevel - dt * 1.15);
      } else if (st.phase === 'busy') {
        targetAmp = 0.24;
        speedMul = 1.7;
        targetVortex = 1.0;
      } else if (st.phase === 'replying') {
        targetAmp = 0.18 + 0.22 * Math.abs(Math.sin(t * 5.0));
        speedMul = 1.05;
        targetDone = 0.85;
        targetCheck = 1.0;
      } else if (st.phase === 'done') {
        targetAmp = 0.05;
        speedMul = 0.55;
        targetDone = 1.0;
        targetCheck = 1.0;
      }

      const k = Math.min(1, dt * 4.5);
      st.amp += (targetAmp - st.amp) * Math.min(1, dt * 6.5);
      st.driftPhase += dt * 0.82 * speedMul;
      st.vortex += (targetVortex - st.vortex) * k;
      st.doneMix += (targetDone - st.doneMix) * k;
      st.checkDraw += (targetCheck - st.checkDraw) * Math.min(1, dt * (targetCheck > 0 ? 4.4 : 9.0));
      st.pulse = Math.max(0, st.pulse - dt * 1.4);

      renderer.draw(st, isDark());
      raf = requestAnimationFrame(step);
    }

    function start() {
      if (isReduced()) {
        renderStatic();
        return;
      }
      if (running) return;
      running = true;
      lastMs = 0;
      raf = requestAnimationFrame(step);
    }

    function stop() {
      running = false;
      if (raf) cancelAnimationFrame(raf);
      raf = 0;
    }

    function setPhase(next) {
      if ((next === 'done' || next === 'replying') && st.phase !== next) {
        st.pulse = 1.0;
      }
      st.phase = next || 'idle';
      if (st.phase !== 'recording') st.inputLevel = 0;
      if (isReduced()) renderStatic();
      else if (running === false && canvas.isConnected) start();
    }

    function setLevel(level) {
      if (!Number.isFinite(level)) return;
      const clamped = Math.max(0, Math.min(1, level));
      st.inputLevel = Math.max(clamped, st.inputLevel * 0.65);
      if (isReduced()) renderStatic();
    }

    return {start, stop, setPhase, setLevel, renderStatic, kind: renderer.kind};
  }

  const api = {createVoiceOrb, PALETTE};
  if (typeof module !== 'undefined') module.exports = api;
  else root.MonkVoiceOrb = api;
})(globalThis);
