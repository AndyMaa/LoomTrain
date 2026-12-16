/**
 * LoomTrain × Libraries.dev Next-Gen UI & Motion Engine (v2 Full Interactive Edition)
 * 忠实移植自本地归档的 Libraries.dev MIT 开源组件：
 * - ThinkingOrb (thinking-orbs): 3D 投影 z-sort 点阵思考球（6 种手调态，2D Canvas，共享时钟）
 * - BotAvatar (bot-avatars): 真实 SHAPE_PATHS 3D 光照拟人 AI 头像（眼神追随、眨眼、悬停/点击跳跃、working 态）
 * - MetalEngine (metal-fx): WebGL2 实时液态铬金属着色器（Hero 大标题 MetalText + 按钮/徽章 MetalFx 铬银边框 + 光标弯曲）
 * - HorizonBeam (voice-glow): 底部多瓣声波/输入响应极光束（键击涌动 + processing 态游走光带）
 * - LiquidGooey (liquid-gooey): 多实例 SVG 液态滤镜轮廓层 + 锐利前景文字（增强拉丝粘连）
 * - DistortionWave (distortion-waves): 触点三通道色散玻璃波转场（支持 full / subtle 双档与多色板）
 * - ImageReveal (img-fx): 交错像素马赛克翻涌渐显为真实图片
 * - InteractiveOptics: 轻量级全局指针追随镜面高光层（零抖动）
 */
window.LoomFX = (() => {
  const state = {
    theme: document.documentElement.dataset.theme || 'dark',
    reducedMotion: window.matchMedia('(prefers-reduced-motion: reduce)').matches,
    tabHidden: document.hidden,
    pointerX: -9999,
    pointerY: -9999,
  };

  // 全局指针坐标 + 交互面镜面光斑追随（使用单监听零布局抖动）
  let spotTarget = null;
  const SPOT_SEL = '.btn, .dock-pill, .brain-pill, .icon-pill, .preset-chip, .img-card, .p-node, .harness-row, .harness-tile, .pill-opt, .model-chip, .h-connect-btn, .choice-btn, .sim-chip, .surface-card, .dropzone, .export-row, .deploy-mini';
  window.addEventListener('pointermove', e => {
    state.pointerX = e.clientX;
    state.pointerY = e.clientY;
    if (state.reducedMotion) return;
    const hit = e.target && e.target.closest ? e.target.closest(SPOT_SEL) : null;
    if (spotTarget && spotTarget !== hit) {
      spotTarget.classList.remove('fx-spot-on');
    }
    spotTarget = hit;
    if (hit) {
      const r = hit.getBoundingClientRect();
      hit.style.setProperty('--mx', `${(e.clientX - r.left).toFixed(1)}px`);
      hit.style.setProperty('--my', `${(e.clientY - r.top).toFixed(1)}px`);
      hit.classList.add('fx-spot-on');
    }
  }, { passive: true });

  document.addEventListener('pointerleave', () => {
    if (spotTarget) {
      spotTarget.classList.remove('fx-spot-on');
      spotTarget = null;
    }
  });

  document.addEventListener('visibilitychange', () => {
    state.tabHidden = document.hidden;
  });

  function isDark() {
    return (document.documentElement.dataset.theme || state.theme) !== 'light';
  }

  function setTheme(theme) {
    state.theme = theme === 'light' ? 'light' : 'dark';
    document.documentElement.dataset.theme = state.theme;
    orbs.forEach(o => o.drawStaticIfNeeded());
    bots.forEach(b => b.drawFrame(performance.now() / 1000));
    metalEngine.redrawAll();
    horizonBeams.forEach(h => h.draw(performance.now() / 1000));
    thinkingBeams.forEach(tb => tb.draw(performance.now() / 1000));
  }

  function setReducedMotion(on) {
    state.reducedMotion = !!on;
    if (state.reducedMotion) distortionEngine.stop();
    orbs.forEach(o => o.drawStaticIfNeeded());
    bots.forEach(b => b.drawFrame(performance.now() / 1000));
    metalEngine.redrawAll();
    horizonBeams.forEach(h => h.draw(performance.now() / 1000));
    thinkingBeams.forEach(tb => tb.draw(performance.now() / 1000));
  }

  // =========================================================================
  // 1. ThinkingOrb — 移植自 thinking-orbs/src/engine/core.ts & presets.ts
  // =========================================================================
  const orbs = new Set();

  function makeProj(yaw, tilt, cx, cy, scale) {
    const st = Math.sin(tilt), ct = Math.cos(tilt);
    const sy = Math.sin(yaw), cyw = Math.cos(yaw);
    return (x, y, z) => {
      const x1 = x * cyw + z * sy;
      const z1 = -x * sy + z * cyw;
      const y1 = y * ct - z1 * st;
      const z2 = y * st + z1 * ct;
      return [cx + x1 * scale, cy - y1 * scale, z2];
    };
  }

  function fibDir(i, n) {
    const golden = Math.PI * (3 - Math.sqrt(5));
    const y = 1 - (2 * (i + 0.5)) / n;
    const rad = Math.sqrt(Math.max(0, 1 - y * y));
    const a = i * golden;
    return [rad * Math.cos(a), y, rad * Math.sin(a)];
  }

  function orbFrame(mode, size, t) {
    const cx = size / 2;
    const cy = size / 2;
    const scale = size * 0.42;
    const dots = [];
    const lines = [];
    const compact = size <= 24;

    if (mode === 'searching') {
      const proj = makeProj(t * 0.9, 0.36, cx, cy, scale);
      const n = compact ? 32 : 96;
      const scanA = (t * 2.25) % (Math.PI * 2);
      for (let i = 0; i < n; i++) {
        const [x, y, z] = fibDir(i, n);
        const [px, py, pz] = proj(x, y, z);
        const lon = Math.atan2(z, x);
        const diff = Math.abs(Math.atan2(Math.sin(lon - scanA), Math.cos(lon - scanA)));
        const boost = Math.max(0, 1 - diff / 0.65);
        const depth = (pz + 1) * 0.5;
        dots.push({
          x: px, y: py, z: pz,
          r: (compact ? 0.72 : 1.2) + depth * (compact ? 0.58 : 1.05) + boost * (compact ? 0.62 : 1.05),
          white: Math.max(0, 0.78 - depth * 0.48 - boost * 0.38),
          a: 0.28 + depth * 0.52 + boost * 0.22,
        });
      }
    } else if (mode === 'solving') {
      const cycle = t * 1.15;
      const phase = cycle % 2;
      const twist = phase < 1 ? Math.sin(phase * Math.PI) * (Math.PI * 0.5) : 0;
      const proj = makeProj(t * 0.65, 0.42, cx, cy, scale);
      const rings = compact ? [-0.52, 0, 0.52] : [-0.66, -0.22, 0.22, 0.66];
      const perRing = compact ? 8 : 16;
      rings.forEach((ry, ri) => {
        const rad = Math.sqrt(Math.max(0.08, 1 - ry * ry));
        const extra = ri % 2 === 0 ? twist : -twist * 0.6;
        for (let j = 0; j < perRing; j++) {
          const a = (j / perRing) * Math.PI * 2 + extra;
          const [px, py, pz] = proj(Math.cos(a) * rad, ry, Math.sin(a) * rad);
          const depth = (pz + 1) * 0.5;
          dots.push({
            x: px, y: py, z: pz,
            r: (compact ? 0.78 : 1.25) + depth * (compact ? 0.65 : 1.15),
            white: 0.74 - depth * 0.68,
            a: 0.3 + depth * 0.7,
          });
        }
      });
    } else if (mode === 'connecting') {
      const proj = makeProj(t * 0.9, 0.32, cx, cy, scale);
      const n = compact ? 10 : 24;
      const pts = [];
      for (let i = 0; i < n; i++) {
        const [x, y, z] = fibDir(i, n);
        const pulse = 0.88 + 0.14 * Math.sin(t * 2.4 + i);
        const [px, py, pz] = proj(x * pulse, y * pulse, z * pulse);
        pts.push([px, py, pz]);
        const depth = (pz + 1) * 0.5;
        dots.push({
          x: px, y: py, z: pz,
          r: (compact ? 0.92 : 1.6) + depth * (compact ? 0.55 : 0.95),
          white: 0.68 - depth * 0.62,
          a: 0.35 + depth * 0.65,
        });
      }
      const maxDist = size * (compact ? 0.45 : 0.38);
      for (let i = 0; i < pts.length; i++) {
        for (let j = i + 1; j < pts.length; j++) {
          const d = Math.hypot(pts[i][0] - pts[j][0], pts[i][1] - pts[j][1]);
          if (d < maxDist) {
            const depth = ((pts[i][2] + pts[j][2]) * 0.5 + 1) * 0.5;
            lines.push({
              x1: pts[i][0], y1: pts[i][1], x2: pts[j][0], y2: pts[j][1],
              white: 0.72 - depth * 0.5,
              a: (1 - d / maxDist) * (0.24 + depth * 0.48),
              w: compact ? 0.7 : 0.95,
            });
          }
        }
      }
    } else if (mode === 'weaving') {
      const proj = makeProj(t * 0.8, 0.35, cx, cy, scale);
      const strands = 3;
      const ptsPer = compact ? 10 : 30;
      for (let s = 0; s < strands; s++) {
        const offset = (s / strands) * Math.PI * 2;
        for (let i = 0; i < ptsPer; i++) {
          const u = (i / ptsPer) * Math.PI * 2;
          const a = u + t * 1.55 + offset;
          const lat = Math.sin(u * 2 + offset) * 0.78;
          const rad = Math.sqrt(Math.max(0.1, 1 - lat * lat));
          const [px, py, pz] = proj(Math.cos(a) * rad, lat, Math.sin(a) * rad);
          const depth = (pz + 1) * 0.5;
          dots.push({
            x: px, y: py, z: pz,
            r: (compact ? 0.74 : 1.25) + depth * (compact ? 0.65 : 1.15),
            white: 0.7 - depth * 0.64,
            a: 0.28 + depth * 0.72,
          });
        }
      }
    } else if (mode === 'composing') {
      // 移植自 thinking-orbs/src/engine/ribbon.ts：多轨波动飘带（composing）
      const R = scale * 0.94;
      const proj = makeProj(0, 0.3, cx, cy, 1);
      const ghostN = compact ? 18 : 64;
      for (let i = 0; i < ghostN; i++) {
        const [gx, gy, gz] = fibDir(i, ghostN);
        const [px, py, pz] = proj(gx * R, gy * R, gz * R);
        const depth = (pz / R + 1) * 0.5;
        dots.push({ x: px, y: py, z: pz / R, r: compact ? 0.5 : 0.75, white: 0.78, a: 0.1 + 0.2 * depth });
      }
      const ta = 0.55;
      const ux = 1, uy = 0, uz = 0;
      const vx = 0, vy = Math.cos(ta), vz = Math.sin(ta);
      const nx = 0, ny = -vz, nz = vy;
      const lanes = compact ? 3 : 5;
      const segs = compact ? 22 : 48;
      for (let w = 0; w < lanes; w++) {
        const laneOff = (w - (lanes - 1) / 2) * (compact ? 0.12 : 0.085);
        const edge = Math.abs(w - (lanes - 1) / 2) / Math.max(1, (lanes - 1) / 2);
        for (let k = 0; k < segs; k++) {
          const a = (k / segs) * Math.PI * 2;
          const wob = 0.16 * Math.sin(a * 3 - t * 2.4 + w * 0.28) + 0.07 * Math.sin(a * 5 + t * 1.6);
          const off = laneOff + wob;
          const x = ux * Math.cos(a) + vx * Math.sin(a) + nx * off;
          const y = uy * Math.cos(a) + vy * Math.sin(a) + ny * off;
          const z = uz * Math.cos(a) + vz * Math.sin(a) + nz * off;
          const l = Math.hypot(x, y, z) || 1;
          const [px, py, zr] = proj((x / l) * R, (y / l) * R, (z / l) * R);
          const depth = (zr / R + 1) * 0.5;
          dots.push({
            x: px, y: py, z: zr / R,
            r: ((compact ? 0.68 : 1.05) + (compact ? 0.62 : 1.15) * depth) * (1 - 0.22 * edge),
            white: 0.52 - 0.44 * depth + 0.18 * edge,
            a: 0.38 + 0.62 * depth,
          });
        }
      }
    } else if (mode === 'shaping') {
      // 移植自 thinking-orbs/src/engine/morph.ts：圆 → 三角 → 方 均匀点阵形变（shaping）
      const smoothE = x => x * x * (3 - 2 * x);
      const polyPath = verts => {
        const V = verts.length;
        const L = [];
        let total = 0;
        for (let i = 0; i < V; i++) {
          const a = verts[i], b = verts[(i + 1) % V];
          const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
          L.push(l);
          total += l;
        }
        return f => {
          let target = f * total, i = 0;
          while (target > L[i] && i < V - 1) { target -= L[i]; i++; }
          const a = verts[i], b = verts[(i + 1) % V];
          const ff = L[i] ? Math.min(1, target / L[i]) : 0;
          return [a[0] + (b[0] - a[0]) * ff, a[1] + (b[1] - a[1]) * ff];
        };
      };
      const circle = f => {
        const a = -Math.PI / 2 + f * Math.PI * 2;
        return [Math.cos(a) * 0.34, Math.sin(a) * 0.34];
      };
      const tri = polyPath([[0, -0.37], [0.34, 0.23], [-0.34, 0.23]]);
      const sq = polyPath([[0, -0.29], [0.29, -0.29], [0.29, 0.29], [-0.29, 0.29], [-0.29, -0.29]]);
      const cycle = [circle, tri, sq];
      const HOLD = 1.0, MORPH = 0.75, SEG = HOLD + MORPH;
      const tc = (t * 1.15) % (SEG * 3);
      const k = Math.floor(tc / SEG);
      const local = tc - k * SEG;
      const m = local > HOLD ? smoothE((local - HOLD) / MORPH) : 0;
      const pA = cycle[k], pB = cycle[(k + 1) % 3];
      const M = 72;
      const pts = [];
      for (let i = 0; i < M; i++) {
        const a = pA(i / M), b = pB(i / M);
        pts.push([a[0] + (b[0] - a[0]) * m, a[1] + (b[1] - a[1]) * m]);
      }
      const L = [];
      let total = 0;
      for (let i = 0; i < M; i++) {
        const a = pts[i], b = pts[(i + 1) % M];
        const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
        L.push(l);
        total += l;
      }
      const n = compact ? 18 : 30;
      const pulse = 1 + 0.03 * Math.sin(t * 3.8);
      let seg = 0, acc = 0;
      for (let i = 0; i < n; i++) {
        const target = (i / n) * total;
        while (acc + L[seg] < target && seg < M - 1) { acc += L[seg]; seg++; }
        const a = pts[seg], b = pts[(seg + 1) % M];
        const ff = L[seg] ? Math.min(1, (target - acc) / L[seg]) : 0;
        const x = (a[0] + (b[0] - a[0]) * ff) * pulse;
        const y = (a[1] + (b[1] - a[1]) * ff) * pulse;
        const glint = 0.5 + 0.5 * Math.sin((i / n) * Math.PI * 2 - t * 3.2);
        dots.push({
          x: cx + x * size,
          y: cy + y * size,
          z: glint,
          r: (compact ? 0.85 : 1.35) + glint * (compact ? 0.42 : 0.72),
          white: 0.36 - glint * 0.28,
          a: 0.55 + glint * 0.45,
        });
      }
    } else if (mode === 'listening') {
      // 3D 音频脉冲波环（listening）
      const proj = makeProj(t * 0.45, 0.48, cx, cy, scale);
      const rings = compact ? 2 : 3;
      const perRing = compact ? 14 : 26;
      for (let rIdx = 0; rIdx < rings; rIdx++) {
        const rad = 0.55 + rIdx * 0.22;
        for (let i = 0; i < perRing; i++) {
          const a = (i / perRing) * Math.PI * 2;
          const waveY = Math.sin(a * 3 - t * 4.2 + rIdx * 1.4) * 0.24;
          const [px, py, pz] = proj(Math.cos(a) * rad, waveY, Math.sin(a) * rad);
          const depth = (pz + 1) * 0.5;
          dots.push({
            x: px, y: py, z: pz,
            r: (compact ? 0.72 : 1.15) + depth * (compact ? 0.65 : 1.1),
            white: 0.68 - depth * 0.6,
            a: 0.32 + depth * 0.68,
          });
        }
      }
    } else if (mode === 'breathing') {
      const count = compact ? 16 : 44;
      const breath = 0.82 + 0.16 * Math.sin(t * 2.1);
      for (let i = 0; i < count; i++) {
        const a = (i / count) * Math.PI * 2 + t * 0.5;
        const wobble = 1 + 0.08 * Math.sin(a * 3 - t * 2.2);
        const rad = scale * breath * wobble;
        const glow = 0.5 + 0.5 * Math.sin(a - t * 2.5);
        dots.push({
          x: cx + Math.cos(a) * rad,
          y: cy + Math.sin(a) * rad,
          z: glow,
          r: (compact ? 0.76 : 1.3) + glow * (compact ? 0.68 : 1.3),
          white: 0.66 - glow * 0.58,
          a: 0.38 + glow * 0.62,
        });
      }
    } else {
      const orbits = [
        { tiltX: 0.55, tiltZ: 0.25, speed: 1.75, n: compact ? 8 : 22 },
        { tiltX: -0.65, tiltZ: 1.15, speed: -1.45, n: compact ? 7 : 18 },
        { tiltX: 1.1, tiltZ: -0.6, speed: 2.05, n: compact ? 6 : 16 },
      ];
      orbits.forEach((ob, oi) => {
        const proj = makeProj(t * 0.48 + oi, ob.tiltX, cx, cy, scale);
        for (let i = 0; i < ob.n; i++) {
          const a = (i / ob.n) * Math.PI * 2 + t * ob.speed;
          const x = Math.cos(a), y = Math.sin(a) * Math.sin(ob.tiltZ), z = Math.sin(a) * Math.cos(ob.tiltZ);
          const [px, py, pz] = proj(x, y, z);
          const depth = (pz + 1) * 0.5;
          dots.push({
            x: px, y: py, z: pz,
            r: (compact ? 0.72 : 1.18) + depth * (compact ? 0.68 : 1.2),
            white: 0.7 - depth * 0.65,
            a: 0.26 + depth * 0.74,
          });
        }
      });
    }

    dots.sort((a, b) => a.z - b.z);
    return { dots, lines };
  }

  function createThinkingOrb(canvas, opts = {}) {
    if (!canvas) return null;
    const size = opts.size || Number(canvas.dataset.orbSize || 20);
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = size * dpr;
    canvas.height = size * dpr;
    canvas.style.width = `${size}px`;
    canvas.style.height = `${size}px`;
    const ctx = canvas.getContext('2d');

    const inst = {
      canvas,
      ctx,
      size,
      dpr,
      state: opts.state || canvas.dataset.orbState || 'working',
      paused: Boolean(opts.paused),
      visible: true,
      tint: opts.tint || null,
      setState(next) { this.state = next || 'working'; this.draw(performance.now() / 1000); },
      setTint(rgb) { this.tint = rgb || null; this.draw(performance.now() / 1000); },
      setPaused(p) { this.paused = !!p; if (p) this.draw(performance.now() / 1000); },
      drawStaticIfNeeded() { this.draw(1.2); },
      draw(sec) {
        const dark = isDark();
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.clearRect(0, 0, size, size);
        const frame = orbFrame(this.state, size, sec);
        for (const l of frame.lines) {
          if (this.tint) {
            ctx.strokeStyle = `rgba(${this.tint.r},${this.tint.g},${this.tint.b},${l.a * 0.85})`;
          } else {
            const g = Math.round((dark ? 1 - l.white : l.white) * 255);
            ctx.strokeStyle = `rgba(${g},${g},${g},${l.a})`;
          }
          ctx.lineWidth = l.w;
          ctx.beginPath();
          ctx.moveTo(l.x1, l.y1);
          ctx.lineTo(l.x2, l.y2);
          ctx.stroke();
        }
        for (const d of frame.dots) {
          const w = Math.min(1, Math.max(0, d.white));
          if (this.tint) {
            const ramp = c => Math.round(dark ? Math.min(255, c + (255 - c) * (1 - w) * 0.45) : Math.max(0, c * (1 - w * 0.45)));
            ctx.fillStyle = `rgba(${ramp(this.tint.r)},${ramp(this.tint.g)},${ramp(this.tint.b)},${d.a})`;
          } else {
            const g = Math.round((dark ? 1 - w : w) * 255);
            ctx.fillStyle = `rgba(${g},${g},${g},${d.a})`;
          }
          ctx.beginPath();
          ctx.arc(d.x, d.y, Math.max(0.45, d.r), 0, Math.PI * 2);
          ctx.fill();
        }
      },
    };

    const io = new IntersectionObserver(entries => {
      inst.visible = entries[0]?.isIntersecting ?? true;
    }, { rootMargin: '64px' });
    io.observe(canvas);
    orbs.add(inst);
    inst.draw(1.2);
    return inst;
  }

  // =========================================================================
  // 2. BotAvatar — 移植自 bot-avatars/src/shapes.ts & presets.ts（2D Canvas 3D 质感）
  // =========================================================================
  const BOT_SHAPES = {
    clover: {
      path: 'M26.53 22.38A25 25 0 0 1 73.47 22.38A7 7 0 0 0 77.62 26.53A25 25 0 0 1 77.62 73.47A7 7 0 0 0 73.47 77.62A25 25 0 0 1 26.53 77.62A7 7 0 0 0 22.38 73.47A25 25 0 0 1 22.38 26.53A7 7 0 0 0 26.53 22.38Z',
      color: ['#7CE0FF', '#2C9FF8', '#1455B8'],
      faceY: 50,
    },
    mech: {
      path: 'M10 48C10 38.06 18.06 30 28 30H72C81.94 30 90 38.06 90 48V70C90 79.94 81.94 88 72 88H28C18.06 88 10 79.94 10 70ZM3 54C3 51.79 4.79 50 7 50H11V72H7C4.79 72 3 70.21 3 68ZM89 50H93C95.21 50 97 51.79 97 54V68C97 70.21 95.21 72 93 72H89Z',
      parts: 'M19.5 32L24.5 32L17 13L12 13ZM75.5 32L80.5 32L88 13L83 13ZM10 11.5A4.5 4.5 0 1 1 19 11.5A4.5 4.5 0 1 1 10 11.5ZM81 11.5A4.5 4.5 0 1 1 90 11.5A4.5 4.5 0 1 1 81 11.5Z',
      color: ['#CBD9F0', '#8CA2CB', '#4B5E82'],
      faceY: 59,
    },
    star: {
      path: 'M45.77 9.7A5 5 0 0 1 54.23 9.7L65.02 26.81A4 4 0 0 0 67.42 28.55L87.02 33.53A5 5 0 0 1 89.63 41.57L76.7 57.12A4 4 0 0 0 75.78 59.94L77.11 80.12A5 5 0 0 1 70.26 85.09L51.48 77.59A4 4 0 0 0 48.52 77.59L29.74 85.09A5 5 0 0 1 22.89 80.12L24.22 59.94A4 4 0 0 0 23.3 57.12L10.37 41.57A5 5 0 0 1 12.98 33.53L32.58 28.55A4 4 0 0 0 34.98 26.81L45.77 9.7Z',
      color: ['#FDEEB4', '#ECC453', '#A67A1A'],
      faceY: 52,
    },
  };

  const bots = new Set();

  function createBotAvatar(canvas, opts = {}) {
    if (!canvas) return null;
    const type = opts.type || canvas.dataset.botType || 'clover';
    const spec = BOT_SHAPES[type] || BOT_SHAPES.clover;
    const size = opts.size || Number(canvas.dataset.botSize || 32);
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const box = Math.round(size * 1.34);
    canvas.width = box * dpr;
    canvas.height = box * dpr;
    canvas.style.width = `${box}px`;
    canvas.style.height = `${box}px`;
    const padOffset = -Math.round((box - size) / 2);
    canvas.style.margin = `${padOffset}px`;
    const ctx = canvas.getContext('2d');
    const bodyPath = new Path2D(spec.path);
    const partsPath = spec.parts ? new Path2D(spec.parts) : null;

    const inst = {
      canvas,
      ctx,
      size,
      box,
      dpr,
      spec,
      bodyPath,
      partsPath,
      botState: opts.state || 'default',
      seed: Math.random() * 10,
      hopUntil: 0,
      visible: true,
      setState(next) {
        this.botState = next === 'working' ? 'working' : 'default';
        if (state.reducedMotion) this.drawFrame(performance.now() / 1000);
      },
      triggerHop() {
        if (!state.reducedMotion) this.hopUntil = performance.now() / 1000 + 0.56;
      },
      drawFrame(t) {
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.clearRect(0, 0, box, box);

        const working = this.botState === 'working';
        const hopping = t < this.hopUntil;
        let dy = 0, sx = 1, sy = 1, rot = 0;

        if (!state.reducedMotion) {
          if (working) {
            const cyc = (t * 2.7 + this.seed) % 1;
            const jump = Math.max(0, Math.sin(cyc * Math.PI));
            dy = -jump * (size * 0.16);
            sx = 1 + (0.08 * (1 - jump) - 0.05 * jump);
            sy = 1 / sx;
            rot = Math.sin(t * 5.2 + this.seed) * 0.08;
          } else if (hopping) {
            const p = 1 - (this.hopUntil - t) / 0.56;
            const jump = Math.sin(p * Math.PI);
            dy = -jump * (size * 0.22);
            rot = Math.sin(p * Math.PI * 2) * 0.11;
            sx = 1 - jump * 0.07;
            sy = 1 + jump * 0.09;
          } else {
            dy = Math.sin(t * 2.2 + this.seed) * (size * 0.032);
          }
        }

        let lookX = 0, lookY = 0;
        if (!state.reducedMotion && state.pointerX > -5000) {
          const r = canvas.getBoundingClientRect();
          const dx = state.pointerX - (r.left + r.width / 2);
          const dyP = state.pointerY - (r.top + r.height / 2);
          const dist = Math.hypot(dx, dyP) || 1;
          const pull = Math.min(1, dist / 240);
          lookX = (dx / dist) * 4.6 * pull;
          lookY = (dyP / dist) * 3.1 * pull;
        }

        ctx.save();
        ctx.translate(box / 2, box / 2 + dy);
        ctx.rotate(rot);
        ctx.scale((size / 100) * sx, (size / 100) * sy);
        ctx.translate(-50, -50);

        const grad = ctx.createRadialGradient(35, 28, 8, 52, 56, 56);
        grad.addColorStop(0, spec.color[0]);
        grad.addColorStop(0.54, spec.color[1]);
        grad.addColorStop(1, spec.color[2]);

        if (partsPath) {
          ctx.fillStyle = spec.color[1];
          ctx.fill(partsPath);
        }

        ctx.save();
        ctx.shadowColor = 'rgba(0,0,0,0.36)';
        ctx.shadowBlur = 11;
        ctx.shadowOffsetY = 5;
        ctx.fillStyle = grad;
        ctx.fill(bodyPath);
        ctx.restore();

        ctx.save();
        ctx.clip(bodyPath);
        const hi = ctx.createRadialGradient(34, 24, 2, 36, 26, 34);
        hi.addColorStop(0, 'rgba(255,255,255,0.65)');
        hi.addColorStop(0.6, 'rgba(255,255,255,0.14)');
        hi.addColorStop(1, 'rgba(255,255,255,0)');
        ctx.fillStyle = hi;
        ctx.fillRect(0, 0, 100, 100);
        ctx.restore();

        ctx.strokeStyle = 'rgba(255,255,255,0.32)';
        ctx.lineWidth = 2.1;
        ctx.stroke(bodyPath);

        const blinkCycle = (t + this.seed * 0.7) % 4.1;
        const blinking = !state.reducedMotion && blinkCycle > 3.94;
        const eyeY = spec.faceY + lookY;
        const leftX = 39 + lookX;
        const rightX = 61 + lookX;

        ctx.fillStyle = '#0e1118';
        ctx.strokeStyle = '#0e1118';
        ctx.lineCap = 'round';

        if (working || hopping) {
          ctx.lineWidth = 4.2;
          [leftX, rightX].forEach(ex => {
            ctx.beginPath();
            ctx.arc(ex, eyeY + 2, 5.2, Math.PI * 1.12, Math.PI * 1.88);
            ctx.stroke();
          });
        } else if (blinking) {
          ctx.lineWidth = 3.6;
          [leftX, rightX].forEach(ex => {
            ctx.beginPath();
            ctx.moveTo(ex - 4.5, eyeY);
            ctx.lineTo(ex + 4.5, eyeY);
            ctx.stroke();
          });
        } else {
          [leftX, rightX].forEach(ex => {
            ctx.beginPath();
            ctx.ellipse(ex, eyeY, 4.5, 5.7, 0, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = '#ffffff';
            ctx.beginPath();
            ctx.arc(ex - 1.4, eyeY - 1.8, 1.65, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = '#0e1118';
          });
        }

        ctx.restore();
      },
    };

    canvas.addEventListener('click', () => inst.triggerHop());
    const io = new IntersectionObserver(entries => {
      inst.visible = entries[0]?.isIntersecting ?? true;
    }, { rootMargin: '64px' });
    io.observe(canvas);
    bots.add(inst);
    inst.drawFrame(performance.now() / 1000);
    return inst;
  }

  // =========================================================================
  // 3. MetalEngine — 移植自 metal-fx v2（共享单一 chromatic 液态铬金属着色器）
  // =========================================================================
  const metalEngine = (() => {
    const instances = new Set();
    let gl = null;
    let glCanvas = null;
    let prog = null;
    let uniforms = {};
    let supported = false;
    const TEX_W = 280, TEX_H = 140;

    function initGL() {
      if (glCanvas) return supported;
      try {
        glCanvas = document.createElement('canvas');
        glCanvas.width = TEX_W;
        glCanvas.height = TEX_H;
        gl = glCanvas.getContext('webgl2', { alpha: true, premultipliedAlpha: true, antialias: false });
        if (!gl) return false;

        const vsSrc = `#version 300 es
          in vec2 a_pos;
          out vec2 v_uv;
          void main() {
            v_uv = a_pos * 0.5 + 0.5;
            gl_Position = vec4(a_pos, 0.0, 1.0);
          }`;

        const fsSrc = `#version 300 es
          precision mediump float;
          in vec2 v_uv;
          uniform float u_time;
          uniform float u_dark;
          uniform vec2 u_bend;
          out vec4 fragColor;

          float hash(vec2 p) {
            return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
          }
          float noise(vec2 p) {
            vec2 i = floor(p);
            vec2 f = fract(p);
            f = f * f * (3.0 - 2.0 * f);
            float a = hash(i);
            float b = hash(i + vec2(1.0, 0.0));
            float c = hash(i + vec2(0.0, 1.0));
            float d = hash(i + vec2(1.0, 1.0));
            return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
          }

          float metalBand(vec2 uv, float phase) {
            vec2 p = uv * vec2(2.8, 1.9) + u_bend * 0.28;
            float n1 = noise(p * 1.45 + vec2(phase * 0.38, -phase * 0.22));
            float n2 = noise(p * 3.1 - vec2(phase * 0.26, phase * 0.3));
            float warp = (n1 * 0.65 + n2 * 0.35) * 0.92;
            float diag = uv.x * 2.25 + uv.y * 0.95 + warp + sin(phase * 0.6) * 0.28;
            float wave = sin(diag * 6.28318 * 1.15 - phase * 1.35);
            float ridge = smoothstep(-0.32, 0.72, wave);
            float spec = pow(max(0.0, sin(diag * 6.28318 * 1.15 - phase * 1.35 + 0.52)), 5.0);
            return clamp(mix(0.18, 0.98, ridge) + spec * 0.45, 0.0, 1.0);
          }

          void main() {
            float t = u_time;
            float shift = 0.038;
            float r = metalBand(v_uv + vec2(shift, -shift * 0.45), t);
            float g = metalBand(v_uv, t);
            float b = metalBand(v_uv - vec2(shift, -shift * 0.45), t);

            vec3 chrome = vec3(r, g, b);
            vec3 tint = u_dark > 0.5 ? vec3(0.78, 0.92, 1.08) : vec3(0.46, 0.66, 0.98);
            vec3 col = mix(chrome, chrome * tint, 0.44);
            if (u_dark < 0.5) {
              col = mix(col * 0.74, vec3(0.96, 0.98, 1.0), pow(g, 2.8) * 0.58);
            }
            fragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
          }`;

        const compile = (type, src) => {
          const sh = gl.createShader(type);
          gl.shaderSource(sh, src);
          gl.compileShader(sh);
          if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
            gl.deleteShader(sh);
            return null;
          }
          return sh;
        };
        const vs = compile(gl.VERTEX_SHADER, vsSrc);
        const fs = compile(gl.FRAGMENT_SHADER, fsSrc);
        if (!vs || !fs) return false;
        prog = gl.createProgram();
        gl.attachShader(prog, vs);
        gl.attachShader(prog, fs);
        gl.linkProgram(prog);
        if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return false;

        const buf = gl.createBuffer();
        gl.bindBuffer(gl.ARRAY_BUFFER, buf);
        gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
        const loc = gl.getAttribLocation(prog, 'a_pos');
        gl.enableVertexAttribArray(loc);
        gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);

        uniforms = {
          time: gl.getUniformLocation(prog, 'u_time'),
          dark: gl.getUniformLocation(prog, 'u_dark'),
          bend: gl.getUniformLocation(prog, 'u_bend'),
        };
        supported = true;
      } catch (_) {
        supported = false;
      }
      return supported;
    }

    function renderShared(t) {
      if (!initGL()) return false;
      gl.viewport(0, 0, TEX_W, TEX_H);
      gl.useProgram(prog);
      gl.uniform1f(uniforms.time, t);
      gl.uniform1f(uniforms.dark, isDark() ? 1.0 : 0.0);
      const bx = state.pointerX > -5000 ? (state.pointerX / Math.max(1, window.innerWidth) - 0.5) * 1.65 : 0;
      const by = state.pointerY > -5000 ? (state.pointerY / Math.max(1, window.innerHeight) - 0.5) * 1.65 : 0;
      gl.uniform2f(uniforms.bend, state.reducedMotion ? 0 : bx, state.reducedMotion ? 0 : by);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      return true;
    }

    function drawInstance(inst, t) {
      const { canvas, ctx, mode, el } = inst;
      const rect = el.getBoundingClientRect();
      const w = Math.max(1, Math.round(rect.width));
      const h = Math.max(1, Math.round(rect.height));
      if (w <= 1 || h <= 1) return;
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const pw = Math.round(w * dpr);
      const ph = Math.round(h * dpr);
      if (canvas.width !== pw || canvas.height !== ph) {
        canvas.width = pw;
        canvas.height = ph;
      }
      // 始终同步 CSS 显示宽高与画布真实逻辑宽高，防止切换长短语言（如 西语→中文）后残留旧 style.width 造成横向拉伸与遮挡相邻按钮
      if (inst._cssW !== w || inst._cssH !== h) {
        canvas.style.width = `${w}px`;
        canvas.style.height = `${h}px`;
        inst._cssW = w;
        inst._cssH = h;
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);

      const hasGL = supported && glCanvas;
      const paintMetal = () => {
        if (hasGL) {
          ctx.drawImage(glCanvas, 0, 0, w, h);
        } else {
          const g = ctx.createLinearGradient(0, 0, w, h);
          const s = (Math.sin(t) + 1) * 0.25;
          g.addColorStop(0, '#99c4ff');
          g.addColorStop(0.35 + s * 0.2, '#ffffff');
          g.addColorStop(0.65, '#4c566a');
          g.addColorStop(1, '#c6e2ff');
          ctx.fillStyle = g;
          ctx.fillRect(0, 0, w, h);
        }
      };

      if (mode === 'ring') {
        const radius = Math.min(h / 2, parseFloat(getComputedStyle(el).borderRadius) || 12);
        const bw = inst.hovered ? (inst.ringWidth || 2.2) + 0.6 : (inst.ringWidth || 2.2);
        ctx.save();
        roundRectPath(ctx, 0, 0, w, h, radius);
        ctx.clip();
        paintMetal();
        ctx.globalCompositeOperation = 'destination-out';
        roundRectPath(ctx, bw, bw, w - bw * 2, h - bw * 2, Math.max(0, radius - bw));
        ctx.fill();
        ctx.restore();
      } else if (mode === 'text') {
        const text = el.dataset.metalText || el.textContent.trim();
        const cs = getComputedStyle(el);
        const dark = isDark();
        const isHero = parseFloat(cs.fontSize) >= 24;
        ctx.save();
        ctx.font = `${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
        try {
          if ('letterSpacing' in ctx && cs.letterSpacing && cs.letterSpacing !== 'normal') {
            ctx.letterSpacing = cs.letterSpacing;
          }
        } catch (_) {}
        ctx.textBaseline = 'middle';
        ctx.textAlign = 'left';
        const measured = ctx.measureText(text).width;
        ctx.fillStyle = dark ? '#dce7ff' : '#1b2436';
        if (measured > w - 1) {
          ctx.fillText(text, 0, h * 0.52, Math.max(1, w - 1));
        } else {
          ctx.fillText(text, 0, h * 0.52);
        }
        ctx.globalCompositeOperation = 'source-atop';
        ctx.globalAlpha = isHero ? (dark ? 0.72 : 0.58) : (dark ? 0.58 : 0.48);
        if (hasGL) {
          ctx.drawImage(glCanvas, 0, 0, w, h);
        } else {
          paintMetal();
        }
        ctx.restore();
      }
    }

    function roundRectPath(ctx, x, y, w, h, r) {
      const rr = Math.min(r, w / 2, h / 2);
      ctx.beginPath();
      ctx.moveTo(x + rr, y);
      ctx.arcTo(x + w, y, x + w, y + h, rr);
      ctx.arcTo(x + w, y + h, x, y + h, rr);
      ctx.arcTo(x, y + h, x, y, rr);
      ctx.arcTo(x, y, x + w, y, rr);
      ctx.closePath();
    }

    function attach(el, mode = 'ring', opts = {}) {
      if (!el || el._metalAttached) return;
      el._metalAttached = true;
      const canvas = document.createElement('canvas');
      canvas.className = mode === 'text' ? 'metal-text-canvas' : 'metal-ring-canvas';
      canvas.setAttribute('aria-hidden', 'true');
      el.appendChild(canvas);
      const ctx = canvas.getContext('2d');
      const inst = { el, canvas, ctx, mode, ringWidth: opts.ringWidth || 2.2, visible: true, hovered: false };
      if (mode === 'ring') {
        el.addEventListener('pointerenter', () => { inst.hovered = true; });
        el.addEventListener('pointerleave', () => { inst.hovered = false; });
      }
      const io = new IntersectionObserver(entries => {
        inst.visible = entries[0]?.isIntersecting ?? true;
      }, { rootMargin: '64px' });
      io.observe(el);
      instances.add(inst);
      renderShared(1.1);
      requestAnimationFrame(() => drawInstance(inst, 1.1));
      return inst;
    }

    let lastMetalTs = 0;
    function tick(now) {
      if (!instances.size || state.tabHidden) return;
      if (now - lastMetalTs < 50) return; // 20fps silky liquid chrome
      lastMetalTs = now;
      const t = state.reducedMotion ? 1.1 : now / 1000;
      const anyVisible = Array.from(instances).some(i => i.visible && i.el.offsetParent !== null);
      if (!anyVisible) return;
      renderShared(t);
      instances.forEach(i => {
        if (i.visible && i.el.offsetParent !== null) drawInstance(i, t);
      });
    }

    function redrawAll() {
      const t = performance.now() / 1000;
      renderShared(t);
      instances.forEach(i => {
        if (i.el.offsetParent !== null) drawInstance(i, t);
      });
    }

    return { attach, tick, redrawAll };
  })();

  // =========================================================================
  // 4. HorizonBeam — 移植自 voice-glow（多瓣声波/输入响应极光底边 + processing 游走光带）
  // =========================================================================
  const horizonBeams = new Set();

  function createHorizonBeam(hostEl, opts = {}) {
    if (!hostEl) return null;
    const canvas = document.createElement('canvas');
    canvas.className = 'horizon-beam-canvas';
    canvas.setAttribute('aria-hidden', 'true');
    hostEl.appendChild(canvas);
    const ctx = canvas.getContext('2d');

    const lobes = opts.palette === 'ocean'
      ? ['#2b82ff', '#00d4ff', '#6c5ce7', '#38ef7d', '#5b8cff']
      : ['#387aff', '#ed3190', '#f5b82e', '#24d6b8', '#8b5cf6'];

    const inst = {
      hostEl,
      canvas,
      ctx,
      energy: 0.16,
      targetEnergy: 0.16,
      processing: false,
      visible: true,
      pulse(strength = 0.72) {
        this.targetEnergy = Math.max(this.targetEnergy, Math.min(1, strength));
      },
      setProcessing(on) {
        this.processing = !!on;
        this.targetEnergy = on ? 0.95 : 0.18;
      },
      draw(t) {
        const rect = hostEl.getBoundingClientRect();
        const w = Math.max(1, Math.round(rect.width));
        const h = 96;
        if (w <= 1) return;
        const dpr = Math.min(2, window.devicePixelRatio || 1);
        if (canvas.width !== w * dpr || canvas.height !== h * dpr) {
          canvas.width = w * dpr;
          canvas.height = h * dpr;
        }
        // 平滑包络（attack 快、release 柔）
        const decayBase = this.processing ? 0.95 : 0.14;
        this.targetEnergy += (decayBase - this.targetEnergy) * 0.045;
        this.energy += (this.targetEnergy - this.energy) * (this.targetEnergy > this.energy ? 0.24 : 0.08);

        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.clearRect(0, 0, w, h);

        const dark = isDark();
        ctx.save();
        ctx.globalCompositeOperation = dark ? 'screen' : 'source-over';

        // 纵向椭圆压缩绘制贴底极光，确保色块远离画布顶边，彻底消除锐利横线
        const drawLobe = (cx, rx, ry, col, alpha) => {
          ctx.save();
          ctx.translate(cx, h + 4);
          ctx.scale(1, ry / rx);
          const g = ctx.createRadialGradient(0, 0, 0, 0, 0, rx);
          g.addColorStop(0, col);
          g.addColorStop(0.42, col + '55');
          g.addColorStop(0.75, col + '16');
          g.addColorStop(1, 'rgba(0,0,0,0)');
          ctx.globalAlpha = alpha;
          ctx.fillStyle = g;
          ctx.beginPath();
          ctx.arc(0, 0, rx, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        };

        if (this.processing && !state.reducedMotion) {
          const sweep = 0.5 + 0.40 * Math.sin(t * 2.5);
          const cx = w * sweep;
          const rx = Math.max(110, w * 0.24);
          const ry = 54;
          lobes.slice(0, 3).forEach((col, i) => {
            drawLobe(cx + (i - 1) * 32, rx, ry, col, dark ? 0.58 : 0.28);
          });
        } else {
          const e = state.reducedMotion ? 0.14 : this.energy;
          const ry = 34 + e * 30;
          lobes.forEach((col, i) => {
            const frac = (i + 0.5) / lobes.length;
            const drift = state.reducedMotion ? 0 : Math.sin(t * (0.85 + i * 0.22) + i * 1.7) * 0.075;
            const cx = w * (frac + drift);
            const rx = (w * 0.20) * (0.72 + e * 0.42);
            const alpha = (dark ? 0.16 : 0.075) + e * (dark ? 0.38 : 0.18);
            drawLobe(cx, rx, ry, col, alpha);
          });
        }

        // 顶部柔和渐隐遮罩（destination-in），确保顶部 100% 透明过渡无任何断层边线
        ctx.globalCompositeOperation = 'destination-in';
        ctx.globalAlpha = 1;
        const fade = ctx.createLinearGradient(0, 0, 0, h);
        fade.addColorStop(0, 'rgba(0,0,0,0)');
        fade.addColorStop(0.32, 'rgba(0,0,0,0.12)');
        fade.addColorStop(0.68, 'rgba(0,0,0,0.62)');
        fade.addColorStop(1, 'rgba(0,0,0,1)');
        ctx.fillStyle = fade;
        ctx.fillRect(0, 0, w, h);

        // 贴底柔光极光丝线（两端透明渐隐）
        ctx.globalCompositeOperation = dark ? 'screen' : 'source-over';
        const lineG = ctx.createLinearGradient(0, 0, w, 0);
        const shift = state.reducedMotion ? 0 : (Math.sin(t * 1.1) + 1) * 0.18;
        lineG.addColorStop(0, 'rgba(56,122,255,0)');
        lineG.addColorStop(0.22 + shift * 0.25, lobes[0]);
        lineG.addColorStop(0.5, lobes[1]);
        lineG.addColorStop(0.78 - shift * 0.25, lobes[3]);
        lineG.addColorStop(1, 'rgba(36,214,184,0)');
        ctx.globalAlpha = Math.min(dark ? 0.85 : 0.55, (dark ? 0.24 : 0.16) + this.energy * 0.52);
        ctx.fillStyle = lineG;
        ctx.fillRect(0, h - 1.5, w, 1.5);
        ctx.restore();
      },
    };

    const io = new IntersectionObserver(entries => {
      inst.visible = entries[0]?.isIntersecting ?? true;
    }, { rootMargin: '64px' });
    io.observe(hostEl);
    horizonBeams.add(inst);
    inst.draw(1.0);
    return inst;
  }

  // =========================================================================
  // 4.5 ThinkingBeam — Google Gemini 风格 60fps 全幅彩色呼吸极光背景
  //     柔和漫射钴蓝 / 薰衣草紫 / 珊瑚粉 / 冰青四色云雾呼吸 + 丝绸斜向流光扫影
  // =========================================================================
  const thinkingBeams = new Set();

  function createThinkingBeam(canvas) {
    if (!canvas) return null;
    const ctx = canvas.getContext('2d');

    // Google Gemini 标志性四色极光云配置（独立慢速 Lissajous 呼吸轨道，柔和无硬边）
    const blobs = [
      { // Gemini 标志性钴蓝（主色，左中缓缓起伏）
        bx: 0.22, by: 0.42, ax: 0.17, ay: 0.26, fx: 0.44, fy: 0.33, px: 0.0, py: 0.8,
        r: 0.56, breathFreq: 1.15, breathPhase: 0.0,
        light: [66, 133, 244, 0.20], dark: [66, 133, 244, 0.28],
      },
      { // Gemini 柔紫薰衣草（中偏右过渡枢纽）
        bx: 0.52, by: 0.55, ax: 0.20, ay: 0.28, fx: 0.37, fy: 0.48, px: 1.9, py: 2.4,
        r: 0.58, breathFreq: 0.98, breathPhase: 1.6,
        light: [155, 114, 203, 0.18], dark: [161, 118, 255, 0.25],
      },
      { // Gemini 暖珊瑚玫粉（右侧轻盈呼吸呼应）
        bx: 0.78, by: 0.44, ax: 0.16, ay: 0.28, fx: 0.49, fy: 0.35, px: 3.7, py: 0.4,
        r: 0.52, breathFreq: 1.28, breathPhase: 3.1,
        light: [217, 101, 112, 0.155], dark: [232, 105, 140, 0.21],
      },
      { // Gemini 澄澈天青（左上与底部清透提亮）
        bx: 0.36, by: 0.72, ax: 0.22, ay: 0.22, fx: 0.31, fy: 0.43, px: 5.1, py: 4.0,
        r: 0.48, breathFreq: 1.08, breathPhase: 4.5,
        light: [74, 184, 240, 0.15], dark: [56, 189, 248, 0.20],
      },
      { // 柔和中心亮息云（增加纵深呼吸起伏层次）
        bx: 0.64, by: 0.30, ax: 0.18, ay: 0.24, fx: 0.41, fy: 0.29, px: 2.5, py: 5.3,
        r: 0.46, breathFreq: 1.36, breathPhase: 2.2,
        light: [122, 152, 248, 0.14], dark: [110, 154, 255, 0.19],
      },
    ];

    const inst = {
      canvas,
      ctx,
      active: false,
      visible: true,
      fade: 0,
      setActive(on) {
        this.active = !!on;
        if (!on) this.draw(performance.now() / 1000);
      },
      draw(t) {
        const rect = canvas.getBoundingClientRect();
        const w = Math.max(1, Math.round(rect.width));
        const h = Math.max(1, Math.round(rect.height || 140));
        if (w <= 1 || h <= 1) return;
        const dpr = Math.min(2, window.devicePixelRatio || 1);
        if (canvas.width !== w * dpr || canvas.height !== h * dpr) {
          canvas.width = w * dpr;
          canvas.height = h * dpr;
        }
        const target = this.active ? 1 : 0;
        this.fade += (target - this.fade) * (target > this.fade ? 0.09 : 0.14);
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.clearRect(0, 0, w, h);
        if (this.fade < 0.01) return;

        const dark = isDark();
        const time = state.reducedMotion ? 1.2 : t;
        const globalBreath = state.reducedMotion ? 0.92 : (0.82 + 0.18 * Math.sin(time * 1.25));

        ctx.save();
        ctx.globalAlpha = this.fade;

        // 1. Google Gemini 多云团柔和呼吸极光网格（高斯衰减，零硬边、零杂点）
        const aspectY = Math.max(0.45, Math.min(1.0, (h * 1.45) / Math.max(w, 1)));
        for (const b of blobs) {
          const cx = w * (b.bx + b.ax * Math.sin(time * b.fx + b.px));
          const cy = h * (b.by + b.ay * Math.cos(time * b.fy + b.py));
          const breath = state.reducedMotion ? 1 : (0.82 + 0.18 * Math.sin(time * b.breathFreq + b.breathPhase));
          const rad = Math.max(140, w * b.r * (0.90 + 0.14 * breath));
          const [cr, cg, cb, baseA] = dark ? b.dark : b.light;
          const a = baseA * breath * globalBreath;

          ctx.save();
          ctx.translate(cx, cy);
          ctx.scale(1, aspectY);
          const g = ctx.createRadialGradient(0, 0, 0, 0, 0, rad);
          g.addColorStop(0, `rgba(${cr},${cg},${cb},${a.toFixed(4)})`);
          g.addColorStop(0.28, `rgba(${cr},${cg},${cb},${(a * 0.72).toFixed(4)})`);
          g.addColorStop(0.58, `rgba(${cr},${cg},${cb},${(a * 0.28).toFixed(4)})`);
          g.addColorStop(0.84, `rgba(${cr},${cg},${cb},${(a * 0.06).toFixed(4)})`);
          g.addColorStop(1, `rgba(${cr},${cg},${cb},0)`);
          ctx.fillStyle = g;
          ctx.beginPath();
          ctx.arc(0, 0, rad, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }

        // 2. Gemini 标志性斜向丝绸呼吸流光扫影（轻盈拂过整张卡片，赋予从容思考节奏）
        if (!state.reducedMotion) {
          const sweepPhase = (time * 0.24) % 1; // 约 4.1s 柔和掠过一次
          const sweepX = -w * 0.55 + sweepPhase * (w * 2.1);
          const sweepW = Math.max(260, w * 0.58);
          const sheen = ctx.createLinearGradient(sweepX - sweepW, 0, sweepX + sweepW, h * 0.7);
          const sA = (dark ? 0.115 : 0.085) * globalBreath;
          sheen.addColorStop(0, 'rgba(66, 133, 244, 0)');
          sheen.addColorStop(0.30, `rgba(66, 133, 244, ${(sA * 0.85).toFixed(4)})`);
          sheen.addColorStop(0.50, `rgba(161, 118, 255, ${sA.toFixed(4)})`);
          sheen.addColorStop(0.70, `rgba(217, 101, 112, ${(sA * 0.78).toFixed(4)})`);
          sheen.addColorStop(1, 'rgba(217, 101, 112, 0)');
          ctx.fillStyle = sheen;
          ctx.fillRect(0, 0, w, h);
        }

        ctx.restore();
      },
    };

    const io = new IntersectionObserver(entries => {
      inst.visible = entries[0]?.isIntersecting ?? true;
    }, { rootMargin: '64px' });
    io.observe(canvas);
    thinkingBeams.add(inst);
    return inst;
  }

  // =========================================================================
  // 5. LiquidGooey — 多实例 SVG 液态滤镜轮廓层 + 锐利前景文字（强化拉丝质感）
  // =========================================================================
  function createLiquidTabs(navEl) {
    if (!navEl) return null;
    const ns = 'http://www.w3.org/2000/svg';
    const uid = 'goo-' + Math.random().toString(36).slice(2, 7);
    const svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('class', 'liquid-goo-svg');
    svg.setAttribute('aria-hidden', 'true');
    svg.innerHTML = `
      <defs>
        <filter id="${uid}" x="-22%" y="-45%" width="144%" height="190%">
          <feGaussianBlur in="SourceGraphic" stdDeviation="7" result="blur"/>
          <feColorMatrix in="blur" mode="matrix" values="1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 22 -9" result="goo"/>
        </filter>
      </defs>
      <g filter="url(#${uid})" class="liquid-goo-group">
        <rect class="liquid-pill-main" rx="14" ry="14" x="0" y="0" width="0" height="0"/>
        <rect class="liquid-pill-trail" rx="14" ry="14" x="0" y="0" width="0" height="0"/>
      </g>`;
    navEl.prepend(svg);

    const mainRect = svg.querySelector('.liquid-pill-main');
    const trailRect = svg.querySelector('.liquid-pill-trail');

    let cur = { x: 0, w: 0, tx: 0, tw: 0, h: 32, y: 4 };
    let target = { x: 0, w: 0 };
    let animating = false;

    function syncSize() {
      const r = navEl.getBoundingClientRect();
      if (r.width <= 0 || r.height <= 0) return false;
      svg.setAttribute('viewBox', `0 0 ${r.width} ${r.height}`);
      svg.style.width = `${r.width}px`;
      svg.style.height = `${r.height}px`;
      return true;
    }

    function applyRects() {
      const dist = Math.abs(cur.x - cur.tx);
      const squash = Math.min(3.5, dist * 0.045);
      const r = Math.min(16, cur.h / 2);

      // 补偿 SVG gooey 滤镜收缩，使液态胶囊饱满包裹文字
      mainRect.setAttribute('x', (cur.x - 1).toFixed(1));
      mainRect.setAttribute('y', (cur.y - 2 + squash * 0.3).toFixed(1));
      mainRect.setAttribute('width', Math.max(0, cur.w + 2).toFixed(1));
      mainRect.setAttribute('height', Math.max(4, cur.h + 4 - squash * 0.6).toFixed(1));
      mainRect.setAttribute('rx', (r + 2).toFixed(1));
      mainRect.setAttribute('ry', (r + 2).toFixed(1));

      trailRect.setAttribute('x', cur.tx.toFixed(1));
      trailRect.setAttribute('y', (cur.y + squash * 0.55).toFixed(1));
      trailRect.setAttribute('width', Math.max(0, cur.tw).toFixed(1));
      trailRect.setAttribute('height', Math.max(4, cur.h - squash * 1.1).toFixed(1));
      trailRect.setAttribute('rx', r.toFixed(1));
      trailRect.setAttribute('ry', r.toFixed(1));
    }

    function step() {
      const dx = target.x - cur.x;
      const dw = target.w - cur.w;
      const tdx = target.x - cur.tx;
      const tdw = target.w - cur.tw;
      // 主胶囊敏捷到达 + 拖尾液滴明显拉丝回弹
      cur.x += dx * 0.30;
      cur.w += dw * 0.30;
      cur.tx += tdx * 0.11;
      cur.tw += tdw * 0.11;
      applyRects();
      if (Math.abs(dx) + Math.abs(dw) + Math.abs(tdx) + Math.abs(tdw) > 0.35) {
        requestAnimationFrame(step);
      } else {
        cur.x = cur.tx = target.x;
        cur.w = cur.tw = target.w;
        applyRects();
        animating = false;
      }
    }

    function moveTo(btn, animate = true) {
      if (!btn || !syncSize()) return;
      const cRect = navEl.getBoundingClientRect();
      const bRect = btn.getBoundingClientRect();
      if (bRect.width <= 0) return;
      cur.y = bRect.top - cRect.top;
      cur.h = bRect.height;
      target.x = bRect.left - cRect.left;
      target.w = bRect.width;
      if (!animate || state.reducedMotion || cur.w === 0) {
        cur.x = cur.tx = target.x;
        cur.w = cur.tw = target.w;
        applyRects();
        return;
      }
      if (!animating) {
        animating = true;
        requestAnimationFrame(step);
      }
    }

    return { moveTo, syncSize };
  }

  // =========================================================================
  // 6. DistortionWave — 忠实移植自 Libraries.dev distortion-waves (model.ts + renderer.ts)
  //    真实 WebGL2 OKLab 厚重波浪着色器 + 蓄力内吸(anticipation) + 阻尼减速(cubic-bezier)
  //    + 有机波缘起伏(bend) + 屏幕边缘呼吸流光(rimLumps + hairline) + 飘逸闪烁微粒(particles)
  // =========================================================================
  const distortionEngine = (() => {
    const DW_PALETTES = {
      colorful: {
        colors: [[255, 201, 21], [126, 196, 255], [180, 40, 230], [235, 100, 160], [255, 176, 122], [154, 160, 255], [127, 217, 238]],
        ahead: [255, 122, 182],
        behind: [90, 190, 255],
      },
      green: {
        colors: [[53, 186, 0], [140, 235, 90], [0, 196, 110], [190, 250, 130], [40, 160, 60], [110, 225, 160], [90, 210, 40]],
        ahead: [196, 255, 120],
        behind: [0, 150, 70],
      },
      ocean: {
        colors: [[40, 120, 255], [90, 200, 255], [20, 80, 200], [120, 230, 240], [60, 150, 255], [150, 180, 255], [0, 180, 220]],
        ahead: [150, 230, 255],
        behind: [30, 70, 220],
      },
      sunset: {
        colors: [[255, 140, 60], [255, 90, 120], [255, 200, 80], [240, 70, 90], [255, 170, 120], [220, 90, 200], [255, 120, 80]],
        ahead: [255, 220, 120],
        behind: [200, 60, 160],
      },
      mono: {
        colors: [[240, 240, 245], [200, 205, 215], [255, 255, 255], [170, 175, 190], [225, 228, 235], [190, 195, 205], [245, 245, 250]],
        ahead: [255, 255, 255],
        behind: [160, 165, 180],
      },
    };

    const DW_LIGHT_PALETTES = {
      colorful: {
        colors: [[255, 186, 0], [70, 160, 255], [180, 40, 230], [235, 90, 150], [255, 140, 80], [120, 110, 255], [40, 190, 220]],
        ahead: [235, 90, 150],
        behind: [70, 160, 255],
      },
      green: {
        colors: [[53, 186, 0], [40, 160, 60], [0, 196, 110], [90, 210, 40], [0, 150, 70], [60, 200, 120], [70, 180, 20]],
        ahead: [53, 186, 0],
        behind: [0, 150, 70],
      },
      ocean: {
        colors: [[40, 120, 255], [20, 80, 200], [60, 150, 255], [0, 140, 220], [30, 70, 220], [90, 130, 255], [0, 160, 230]],
        ahead: [60, 150, 255],
        behind: [30, 70, 220],
      },
      sunset: {
        colors: [[255, 140, 60], [255, 90, 120], [240, 150, 40], [240, 70, 90], [255, 120, 80], [220, 90, 200], [235, 100, 60]],
        ahead: [255, 140, 60],
        behind: [200, 60, 160],
      },
      mono: {
        colors: [[150, 154, 162], [120, 124, 134], [175, 178, 186], [105, 109, 118], [140, 144, 152], [165, 168, 176], [128, 132, 140]],
        ahead: [175, 178, 186],
        behind: [100, 104, 112],
      },
    };

    const LUMPS = 7;
    const LUMP_BUF = new Float32Array(LUMPS * 3);

    function smooth(a, b, x) {
      const t = Math.min(Math.max((x - a) / (b - a), 0), 1);
      return t * t * (3 - 2 * t);
    }

    function bezierEase(x1, y1, x2, y2) {
      const b = (s, a, c) => {
        const r = 1 - s;
        return 3 * r * r * s * a + 3 * r * s * s * c + s * s * s;
      };
      return x => {
        if (x <= 0) return 0;
        if (x >= 1) return 1;
        let lo = 0, hi = 1;
        for (let i = 0; i < 20; i++) {
          const s = (lo + hi) * 0.5;
          if (b(s, x1, x2) < x) lo = s;
          else hi = s;
        }
        return b((lo + hi) * 0.5, y1, y2);
      };
    }

    // 真实流体阻尼减速曲线：爆发瞬推 + 黏性流体平滑沉降
    const FRONT_EASE = bezierEase(0.18, 1.0, 0.30, 1.0);
    const RIM_EASE = bezierEase(0.42, 0.0, 0.58, 1.0);

    function oklab(c) {
      const lin = v => {
        const x = v / 255;
        return x <= 0.04045 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4);
      };
      const r = lin(c[0]), g = lin(c[1]), b = lin(c[2]);
      const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
      const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
      const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
      return [
        0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
        1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
        0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
      ];
    }

    function lumpHash(i, a, b) {
      const v = Math.sin(i * a + b) * 43758.5453;
      return v - Math.floor(v);
    }

    function computeLumps(time, w, h, cornerRadius, pulse) {
      const ex = Math.max(w / 2 - cornerRadius, 0);
      const ey = Math.max(h / 2 - cornerRadius, 0);
      const P = 4 * (ex + ey + 0.5 * Math.PI * cornerRadius);
      for (let i = 0; i < LUMPS; i++) {
        const a = lumpHash(i, 12.9898, 1.3);
        const b = lumpHash(i, 78.233, 4.1);
        const c = lumpHash(i, 39.425, 2.7);
        const centre = (P * (i + 0.35 * a)) / LUMPS + time * (-22 + 44 * b) * (1 + 2 * pulse);
        const length = (P / LUMPS) * (0.2 + 0.25 * c);
        const breath = (0.25 + 0.3 * pulse) * Math.sin(time * (1.1 + 1.2 * a) * (1 + pulse) + i * 2.4);
        LUMP_BUF[i * 3] = centre;
        LUMP_BUF[i * 3 + 1] = length;
        LUMP_BUF[i * 3 + 2] = (0.2 + 2.6 * b) * (1 + breath);
      }
      return LUMP_BUF;
    }

    function pHash(i, n, salt) {
      const v = Math.sin(i * 12.9898 + n * 78.233 + salt * 37.719) * 43758.5453;
      return v - Math.floor(v);
    }

    function makeParticles(count, particleLife, particleSize) {
      const out = [];
      for (let k = 0; k < count; k++) {
        const i = k + 1;
        const sc = step => (i * step) % 1;
        const small = sc(0.5497004779);
        out.push({
          index: i,
          heading: sc(0.7548776662) * Math.PI * 2,
          pace: 0.42 + 0.68 * Math.sqrt(sc(0.8191725134)),
          drift: 18 + 56 * sc(0.6710436067),
          sway: 4 + 12 * sc(0.4142135624),
          swayRate: 2.4 + 3.4 * sc(0.7320508076),
          twinkleRate: 8 + 12 * sc(0.2360679775),
          phase: sc(0.6180339887) * Math.PI * 2,
          life: particleLife * (0.45 + 0.55 * sc(0.6457513111)),
          size: particleSize * (0.62 + 0.48 * small * small),
          brightness: 0.38 + 0.62 * sc(0.6055512755),
          hop: 0.14 + 0.11 * sc(0.1231056256),
          hopOffset: sc(0.472135955),
        });
      }
      return out;
    }

    // WebGL2 着色器（移植自 distortion-waves/src/renderer.ts 并强化 alpha 覆盖层波峰质感与二次阻尼尾波）
    const WAVE_VERT = `#version 300 es
      in vec2 aPos;
      void main() { gl_Position = vec4(aPos, 0.0, 1.0); }`;

    const WAVE_FRAG = `#version 300 es
      precision highp float;
      uniform vec2 uSize;
      uniform vec2 uPx;
      uniform float uF[19];
      uniform vec3 uPal[9];
      uniform int uPalCount;
      uniform vec3 uAhead;
      uniform vec3 uBehind;
      uniform float uLead;
      uniform float uTail;
      uniform float uStrength;
      uniform float uRimWidth;
      uniform float uRimSoftness;
      uniform float uCorner;
      uniform float uUneven;
      uniform float uPulse;
      uniform float uHairW;
      uniform float uHairO;
      uniform float uHairWhite;
      uniform float uLight;
      uniform vec3 uLumps[${LUMPS}];
      out vec4 outColor;

      const float PI = 3.14159265;

      float edgeSDF(vec2 p, vec2 halfSize, float radius) {
        float r = min(radius, min(halfSize.x, halfSize.y));
        vec2 q = abs(p) - (halfSize - r);
        return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r;
      }

      vec2 perimeterAt(vec2 p, vec2 halfSize, float r) {
        float ex = max(halfSize.x - r, 0.0);
        float ey = max(halfSize.y - r, 0.0);
        float arc = 0.5 * PI * r;
        float P = 4.0 * (ex + ey + arc);
        float ax = abs(p.x), ay = abs(p.y);
        if (ax > ex && ay > ey) {
          vec2 v = p - vec2(sign(p.x) * ex, sign(p.y) * ey);
          float a, base;
          if (p.x >= 0.0 && p.y < 0.0) { a = atan(v.x, -v.y); base = ex; }
          else if (p.x >= 0.0) { a = atan(v.y, v.x); base = ex + arc + 2.0 * ey; }
          else if (p.y >= 0.0) { a = atan(-v.x, v.y); base = 3.0 * ex + 2.0 * arc + 2.0 * ey; }
          else { a = atan(-v.y, -v.x); base = 3.0 * ex + 3.0 * arc + 4.0 * ey; }
          return vec2(base + r * clamp(a, 0.0, 0.5 * PI), P);
        }
        bool sideHit = ax > ex ? true : (ay > ey ? false : (halfSize.x - ax) < (halfSize.y - ay));
        if (sideHit) return vec2(p.x >= 0.0 ? ex + arc + (p.y + ey) : 3.0 * ex + 3.0 * arc + 2.0 * ey + (ey - p.y), P);
        return vec2(p.y < 0.0 ? (p.x >= 0.0 ? p.x : P + p.x) : ex + 2.0 * arc + 2.0 * ey + (ex - p.x), P);
      }

      float rimThickness(float s, float P) {
        float t = 0.08;
        for (int i = 0; i < ${LUMPS}; i++) {
          float ds = s - uLumps[i].x;
          ds -= P * floor(ds / P + 0.5);
          float k = ds / max(uLumps[i].y, 1.0);
          t += uLumps[i].z * exp(-k * k);
        }
        return t / 1.0498;
      }

      float dither(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))) - 0.5; }

      vec3 paletteAt(float u) {
        float x = fract(u) * float(uPalCount);
        int i = min(int(x), uPalCount - 1);
        int j = i + 1 == uPalCount ? 0 : i + 1;
        float m = fract(x);
        m = m * m * (3.0 - 2.0 * m);
        return mix(uPal[i], uPal[j], m);
      }

      vec3 oklabToSRGB(vec3 c) {
        float l = c.x + 0.3963377774 * c.y + 0.2158037573 * c.z;
        float m = c.x - 0.1055613458 * c.y - 0.0638541728 * c.z;
        float s = c.x - 0.0894841775 * c.y - 1.2914855480 * c.z;
        l = l * l * l; m = m * m * m; s = s * s * s;
        vec3 lin = clamp(vec3(
          4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
          -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
          -0.0041960863 * l - 0.7034186147 * m + 1.7076147010 * s
        ), 0.0, 1.0);
        return mix(12.92 * lin, 1.055 * pow(lin, vec3(1.0 / 2.4)) - 0.055, step(vec3(0.0031308), lin));
      }

      void main() {
        vec2 p = vec2(gl_FragCoord.x, uPx.y - gl_FragCoord.y) * (uSize.x / uPx.x);
        vec2 raw = p - vec2(uF[0], uF[1]);
        float radius = uF[3], time = uF[5], energy = uF[6], swell = uF[7];
        float glow = uF[11], rim = uF[13], hold = uF[16];
        float len = max(length(raw), 1e-3);
        float aAng = atan(raw.y, raw.x);

        // 有机波面起伏（主波 + 细微高阶流体涟漪）
        float bend = 0.62 * sin(2.0 * aAng + time * 1.25)
                   + 0.38 * sin(3.0 * aAng - time * 1.65 + 1.7)
                   + 0.14 * sin(5.0 * aAng + time * 2.1);
        float d = (len - radius) + swell * bend;
        float held = hold > 0.0 ? smoothstep(hold * 0.45, hold * 1.55, len) : 1.0;

        vec2 c = p - uSize * 0.5;
        float inset = max(-edgeSDF(c, uSize * 0.5, uCorner), 0.0);
        bool nearEdge = rim > 0.001 && inset < max(uRimWidth * 2.4 * (1.0 + 1.9 * uUneven), uHairW * 0.5 + 1.0);

        if (glow <= 0.0005 && !nearEdge) {
          outColor = vec4(0.0);
          return;
        }

        // 多瓣流体拖尾（厚重体积感，非单薄细环）
        float lobes = 0.5 + 0.5 * sin(2.0 * aAng + time * 1.45) * cos(aAng - time * 0.75 + 1.2);
        float bandA = 0.0;
        if (glow > 0.0 && d < uLead) {
          if (d >= 0.0) {
            float k = 1.0 - d / uLead;
            bandA = k * k * k * (k * (k * 6.0 - 15.0) + 10.0);
          } else {
            float effTail = uTail * mix(0.68, 1.32, lobes);
            bandA = pow(1.0 - clamp(-d / effTail, 0.0, 1.0), 2.15);
          }
          // 紧随主峰后的次级阻尼尾波（增强流体厚度与真实惯性回荡）
          float wakeD = d + uTail * 0.34;
          float wake = exp(-pow(wakeD / max(uLead * 0.42, 18.0), 2.0)) * 0.24 * energy;
          // 柔和折射玻璃波峰脊线
          float ridge = exp(-pow((d + 3.0) / 11.0, 2.0)) * 0.28 * energy;
          bandA = clamp(bandA + wake + ridge, 0.0, 1.0);
          bandA *= glow * uStrength * mix(0.72, 1.0, exp(-inset / 160.0)) * held;
        }

        // 视口边缘不均匀呼吸流光与锐利玻璃细边线
        float aroundA = atan(c.y / max(uSize.y, 1.0), c.x / max(uSize.x, 1.0));
        float rimA = 0.0;
        float hairA = 0.0;
        float shimmer = 0.5;
        if (nearEdge) {
          vec2 edge = perimeterAt(c, uSize * 0.5, uCorner);
          float thickness = 1.0;
          if (uUneven > 0.0) thickness = max(1.0 + (rimThickness(edge.x, edge.y) - 1.0) * uUneven, 0.08);
          float hk = inset / max(uRimWidth * thickness, 0.5);
          float hug = exp(-hk * hk);
          float reached = 1.0 - smoothstep(-uLead * 0.75, uLead * 0.55, d);
          float kept = smoothstep(-uRimSoftness, uRimSoftness, d + (radius - uF[12]));
          shimmer = 0.5 + 0.5 * sin(time * 3.4 - edge.x / max(edge.y, 1.0) * 4.0 * PI);
          rimA = hug * reached * kept * rim * mix(1.0, 0.7 + 0.3 * shimmer, uPulse);
          if (uHairW > 0.0 && uHairO > 0.0) {
            float line = 1.0 - smoothstep(uHairW * 0.5, uHairW * 0.5 + 0.85, inset);
            float hairKept = smoothstep(-uRimSoftness, uRimSoftness, d + (radius - uF[18]));
            hairA = line * reached * hairKept * rim * uHairO
              * mix(0.5, 1.0, smoothstep(0.1, 1.5, thickness))
              * mix(1.0, 0.55 + 0.45 * shimmer, uPulse);
          }
        }

        float a = 1.0 - (1.0 - bandA) * (1.0 - rimA);
        float total = 1.0 - (1.0 - a) * (1.0 - hairA);
        if (total <= 0.001) {
          outColor = vec4(0.0);
          return;
        }

        // OKLab 感知均匀色彩流 + 前缘/后缘色散分离
        float flow = 0.62 + aAng / (2.0 * PI) + time * 0.14 + d * 0.0016;
        vec3 lab = paletteAt(flow);
        lab = mix(lab, uAhead, 0.54 * exp(-pow((d - 28.0) / 48.0, 2.0)));
        lab = mix(lab, uBehind, 0.54 * exp(-pow((d + 86.0) / 76.0, 2.0)));
        lab.yz *= 1.24;
        // 暗色背景上波峰后叠加温润玻璃高光核；亮色背景省略乳白发灰，改为通透折射微暗脊线
        lab = mix(lab, vec3(0.99, 0.0, 0.0), 0.62 * (1.0 - uLight) * exp(-pow((d + 6.0) / 24.0, 2.0)));
        lab.x -= 0.07 * uLight * exp(-pow((d + 2.0) / 14.0, 2.0));

        vec3 rimLab = paletteAt(aroundA / (2.0 * PI) + time * (0.12 + 0.25 * uPulse) + inset * 0.0012);
        rimLab.yz *= 1.12;
        lab = mix(lab, rimLab, rimA / (rimA + bandA + 1e-4));
        vec3 rgb = oklabToSRGB(lab);

        if (hairA > 0.0) {
          vec3 hair = mix(oklabToSRGB(rimLab), mix(vec3(1.0), vec3(0.08), uLight), uHairWhite * (0.5 + 0.5 * shimmer));
          rgb = (rgb * a * (1.0 - hairA) + hair * hairA) / total;
        }

        float noise = dither(gl_FragCoord.xy) * 2.0 / 255.0;
        float over = clamp(total + noise, 0.0, 1.0);
        outColor = vec4(clamp(rgb + noise, 0.0, 1.0) * over, over);
      }`;

    const DOT_VERT = `#version 300 es
      in vec3 aDot;
      uniform vec2 uSize;
      uniform float uPoint;
      out float vA;
      void main() {
        vec2 clip = vec2(aDot.x / uSize.x * 2.0 - 1.0, 1.0 - aDot.y / uSize.y * 2.0);
        gl_Position = vec4(clip, 0.0, 1.0);
        gl_PointSize = uPoint;
        vA = aDot.z;
      }`;

    const DOT_FRAG = `#version 300 es
      precision highp float;
      in float vA;
      uniform float uScale;
      uniform float uPoint;
      uniform float uLight;
      out vec4 outColor;
      void main() {
        float a = fract(vA);
        float size = floor(vA) / 10.0;
        float r = length(gl_PointCoord - 0.5) * uPoint;
        float edge = size * uScale * 0.5;
        float cov = clamp(edge - r + 0.5, 0.0, 1.0);
        vec3 col = mix(vec3(1.0), vec3(0.10, 0.12, 0.18), uLight);
        outColor = vec4(col * a * cov, a * cov);
      }`;

    let canvas = null;
    let gl = null;
    let waveProg = null;
    let dotProg = null;
    let quadBuf = null;
    let dotBuf = null;
    let dotBufCap = 0;
    let glReady = false;
    let glFailed = false;
    let activeRun = null;
    let rafId = 0;
    const fieldArr = new Float32Array(19);
    const palArr = new Float32Array(27);
    const aheadArr = new Float32Array(3);
    const behindArr = new Float32Array(3);

    function makeProgram(glCtx, vsSrc, fsSrc, attribName) {
      const compile = (type, src) => {
        const sh = glCtx.createShader(type);
        glCtx.shaderSource(sh, src);
        glCtx.compileShader(sh);
        if (!glCtx.getShaderParameter(sh, glCtx.COMPILE_STATUS)) {
          glCtx.deleteShader(sh);
          return null;
        }
        return sh;
      };
      const vs = compile(glCtx.VERTEX_SHADER, vsSrc);
      const fs = compile(glCtx.FRAGMENT_SHADER, fsSrc);
      if (!vs || !fs) return null;
      const p = glCtx.createProgram();
      glCtx.attachShader(p, vs);
      glCtx.attachShader(p, fs);
      glCtx.bindAttribLocation(p, 0, attribName);
      glCtx.linkProgram(p);
      if (!glCtx.getProgramParameter(p, glCtx.LINK_STATUS)) return null;
      const cache = new Map();
      const loc = name => {
        if (!cache.has(name)) cache.set(name, glCtx.getUniformLocation(p, name));
        return cache.get(name);
      };
      return { p, loc };
    }

    function ensureGL() {
      if (glReady) return true;
      if (glFailed) return false;
      try {
        canvas = document.createElement('canvas');
        canvas.className = 'distortion-wave-overlay';
        canvas.setAttribute('aria-hidden', 'true');
        canvas.style.display = 'none';
        document.body.appendChild(canvas);
        gl = canvas.getContext('webgl2', {
          antialias: false,
          premultipliedAlpha: true,
          alpha: true,
          depth: false,
          stencil: false,
          preserveDrawingBuffer: false,
        });
        if (!gl) { glFailed = true; canvas.remove(); canvas = null; return false; }
        waveProg = makeProgram(gl, WAVE_VERT, WAVE_FRAG, 'aPos');
        dotProg = makeProgram(gl, DOT_VERT, DOT_FRAG, 'aDot');
        if (!waveProg || !dotProg) { glFailed = true; canvas.remove(); canvas = null; return false; }
        quadBuf = gl.createBuffer();
        gl.bindBuffer(gl.ARRAY_BUFFER, quadBuf);
        gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
        dotBuf = gl.createBuffer();
        glReady = true;
        return true;
      } catch (_) {
        glFailed = true;
        if (canvas) { canvas.remove(); canvas = null; }
        return false;
      }
    }

    function fallback2DWave(cx, cy, paletteName, mode) {
      const c2 = document.createElement('canvas');
      c2.className = 'distortion-wave-overlay';
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const W = window.innerWidth, H = window.innerHeight;
      c2.width = W * dpr;
      c2.height = H * dpr;
      document.body.appendChild(c2);
      const ctx = c2.getContext('2d');
      const isSubtle = mode === 'subtle';
      const maxR = isSubtle ? Math.min(W, H) * 0.56 : Math.hypot(Math.max(cx, W - cx), Math.max(cy, H - cy)) * 1.18;
      const start = performance.now();
      const dur = isSubtle ? 900 : 1450;
      const pal = (isDark() ? DW_PALETTES : DW_LIGHT_PALETTES)[paletteName] || DW_PALETTES.colorful;

      function tick2D(now) {
        const p = Math.min(1, (now - start) / dur);
        const eased = FRONT_EASE(p);
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.clearRect(0, 0, W, H);
        const r = 18 + eased * maxR;
        const fade = smooth(0, 0.08, p) * (1 - smooth(0.32, 0.96, p));
        const band = isSubtle ? 84 : 150;
        const [r0, g0, b0] = pal.colors[0];
        const [r1, g1, b1] = pal.ahead;
        const [r2, g2, b2] = pal.behind;
        ctx.save();
        ctx.globalCompositeOperation = isDark() ? 'screen' : 'source-over';
        const g = ctx.createRadialGradient(cx, cy, Math.max(0, r - band), cx, cy, r + band * 0.55);
        g.addColorStop(0, 'rgba(0,0,0,0)');
        g.addColorStop(0.45, `rgba(${r2},${g2},${b2},${(isDark() ? 0.34 : 0.22) * fade})`);
        g.addColorStop(0.75, `rgba(${r0},${g0},${b0},${(isDark() ? 0.48 : 0.30) * fade})`);
        g.addColorStop(0.90, `rgba(${r1},${g1},${b1},${(isDark() ? 0.36 : 0.22) * fade})`);
        g.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(cx, cy, r + band * 0.55, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
        if (p < 1) requestAnimationFrame(tick2D);
        else c2.remove();
      }
      requestAnimationFrame(tick2D);
    }

    function stopCurrent() {
      if (rafId) { cancelAnimationFrame(rafId); rafId = 0; }
      activeRun = null;
      if (gl && canvas) {
        gl.viewport(0, 0, canvas.width, canvas.height);
        gl.clearColor(0, 0, 0, 0);
        gl.clear(gl.COLOR_BUFFER_BIT);
        canvas.style.display = 'none';
      }
    }

    function trigger(originEl, paletteName = 'colorful', mode = 'full') {
      if (state.reducedMotion) return;
      const rect = originEl && originEl.getBoundingClientRect ? originEl.getBoundingClientRect() : null;
      const W = window.innerWidth;
      const H = window.innerHeight;
      const cx = rect ? rect.left + rect.width / 2 : (state.pointerX > -5000 ? state.pointerX : W / 2);
      const cy = rect ? rect.top + rect.height / 2 : (state.pointerY > -5000 ? state.pointerY : H * 0.5);
      const startRadius = rect ? Math.min(Math.max(Math.min(rect.width, rect.height) * 0.36, 12), 44) : 18;

      if (!ensureGL()) {
        fallback2DWave(cx, cy, paletteName, mode);
        return;
      }

      const isSubtle = mode === 'subtle';
      const light = !isDark();
      const basePal = (light ? DW_LIGHT_PALETTES : DW_PALETTES)[paletteName] || (light ? DW_LIGHT_PALETTES : DW_PALETTES).colorful;

      // 计算波浪抵达四角或局部半径
      let cornerReach = 0;
      for (let i = 0; i < 4; i++) {
        const dx = (i & 1 ? W : 0) - cx;
        const dy = (i & 2 ? H : 0) - cy;
        cornerReach = Math.max(cornerReach, Math.hypot(dx, dy));
      }
      const reach = isSubtle ? Math.min(cornerReach * 0.52, Math.min(W, H) * 0.55) : cornerReach;

      // 物理参数：源自 model.ts defaultStyle + lightStyle，针对桌面高频点击做了优雅收束
      const style = {
        anticipation: isSubtle ? 0.065 : 0.115,
        travel: isSubtle ? 1.12 : 1.78,
        inhale: isSubtle ? 22 : 38,
        gatherGlow: isSubtle ? 0.38 : 0.52,
        gatherDots: isSubtle ? 0.65 : 1.0,
        swell: isSubtle ? 15 : 25,
        lead: isSubtle ? 72 : 118,
        tail: isSubtle ? 175 : 295,
        strength: (isSubtle ? 0.68 : 0.88) * (light ? 0.66 : 1.0),
        rimWidth: isSubtle ? 0 : 15,
        rimUnevenness: 1.0,
        rimStrength: (isSubtle ? 0 : 0.74) * (light ? 0.62 : 1.0),
        rimSoftness: 240,
        cornerRadius: 24,
        rimPulse: 0.65,
        linger: -0.22,
        rimFade: isSubtle ? 0.4 : 1.65,
        hairlineWidth: isSubtle ? 0 : 1.5,
        hairlineOpacity: (isSubtle ? 0 : 0.85) * (light ? 0.58 : 1.0),
        hairlineWhite: 0.92,
        hairlineLinger: 0.24,
        hairlineFade: 1.55,
        particleCount: isSubtle ? 34 : 68,
        particleSize: isSubtle ? 2.0 : 2.35,
        particleReach: isSubtle ? 72 : 112,
        particleFlight: isSubtle ? 16 : 24,
        particleGap: 14,
        particleLife: isSubtle ? 1.05 : 1.72,
        particleSpread: isSubtle ? 0.68 : 0.88,
      };
      const totalDur = style.anticipation + Math.max(
        style.travel * 0.72,
        style.linger + style.rimFade,
        style.linger + style.hairlineLinger + style.hairlineFade,
        style.particleLife
      );

      // 上传 OKLab 调色板
      const pColors = basePal.colors;
      const pCount = Math.min(pColors.length, 9);
      for (let i = 0; i < pCount; i++) palArr.set(oklab(pColors[i]), i * 3);
      aheadArr.set(oklab(basePal.ahead));
      behindArr.set(oklab(basePal.behind));

      const particles = makeParticles(style.particleCount, style.particleLife, style.particleSize);
      const dotData = new Float32Array(particles.length * 3);

      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const pw = Math.round(W * dpr);
      const ph = Math.round(H * dpr);
      if (canvas.width !== pw || canvas.height !== ph) {
        canvas.width = pw;
        canvas.height = ph;
      }
      canvas.style.display = 'block';

      if (rafId) cancelAnimationFrame(rafId);
      const tStart = performance.now();
      activeRun = { tStart, totalDur };

      const frame = now => {
        if (!activeRun || activeRun.tStart !== tStart) return;
        const elapsed = (now - tStart) / 1000;
        const progress = Math.min(elapsed / totalDur, 1);
        const sinceLaunch = elapsed - style.anticipation;
        const gathered = smooth(0, Math.max(style.anticipation, 0.001), elapsed);
        const x = Math.min(Math.max(sinceLaunch / style.travel, 0), 1);
        const moved = FRONT_EASE(x);

        const crossed = reach + style.swell + 72;
        const settling = 1 - smooth(0.22, 0.78, x);
        const radius = sinceLaunch < 0
          ? startRadius + style.inhale * (1 - gathered)
          : startRadius + (crossed + 85 - startRadius) * moved;
        const energy = smooth(0, 0.06, x) * settling;
        const swellVal = style.swell * smooth(0, 0.28, moved);
        const gGlow = Math.min(0.55 * style.gatherGlow, 1);
        const glowVal = sinceLaunch < 0
          ? gGlow * gathered
          : (gGlow + (1 - gGlow) * smooth(0, 0.07, x)) * settling;

        const clearStart = startRadius - style.rimSoftness;
        const clearEnd = reach + style.rimSoftness + style.swell;
        const clearRadius = clearStart + (clearEnd - clearStart) * RIM_EASE((sinceLaunch - style.linger) / Math.max(style.rimFade, 0.01));
        const hairClearRadius = clearStart + (clearEnd - clearStart) * RIM_EASE((sinceLaunch - style.linger - style.hairlineLinger) / Math.max(style.hairlineFade, 0.01));
        const rimVal = style.rimStrength * smooth(0, 0.12, x) * (1 - smooth(0.86, 1.0, progress));
        const sparkle = smooth(0, Math.max(style.anticipation, 0.001) * 0.4, elapsed);
        const flying = Math.max(sinceLaunch, 0);
        const launched = sinceLaunch > 0;

        fieldArr[0] = cx;
        fieldArr[1] = cy;
        fieldArr[2] = 0;
        fieldArr[3] = radius;
        fieldArr[4] = 1;
        fieldArr[5] = elapsed;
        fieldArr[6] = energy;
        fieldArr[7] = swellVal;
        fieldArr[8] = W;
        fieldArr[9] = H;
        fieldArr[10] = 0;
        fieldArr[11] = glowVal;
        fieldArr[12] = clearRadius;
        fieldArr[13] = rimVal;
        fieldArr[14] = 0;
        fieldArr[15] = 1;
        fieldArr[16] = startRadius;
        fieldArr[17] = launched ? 1 : 0;
        fieldArr[18] = hairClearRadius;

        const lumps = computeLumps(elapsed, W, H, style.cornerRadius, style.rimPulse);

        // Pass 1: 主波浪 + 视口流光边
        gl.viewport(0, 0, pw, ph);
        gl.disable(gl.BLEND);
        gl.useProgram(waveProg.p);
        gl.uniform2f(waveProg.loc('uSize'), W, H);
        gl.uniform2f(waveProg.loc('uPx'), pw, ph);
        gl.uniform1fv(waveProg.loc('uF'), fieldArr);
        gl.uniform3fv(waveProg.loc('uPal'), palArr);
        gl.uniform1i(waveProg.loc('uPalCount'), pCount);
        gl.uniform3fv(waveProg.loc('uAhead'), aheadArr);
        gl.uniform3fv(waveProg.loc('uBehind'), behindArr);
        gl.uniform1f(waveProg.loc('uLead'), style.lead);
        gl.uniform1f(waveProg.loc('uTail'), style.tail);
        gl.uniform1f(waveProg.loc('uStrength'), style.strength);
        gl.uniform1f(waveProg.loc('uRimWidth'), style.rimWidth);
        gl.uniform1f(waveProg.loc('uRimSoftness'), style.rimSoftness);
        gl.uniform1f(waveProg.loc('uCorner'), style.cornerRadius);
        gl.uniform1f(waveProg.loc('uUneven'), style.rimUnevenness);
        gl.uniform1f(waveProg.loc('uPulse'), style.rimPulse);
        gl.uniform1f(waveProg.loc('uHairW'), style.hairlineWidth);
        gl.uniform1f(waveProg.loc('uHairO'), style.hairlineOpacity);
        gl.uniform1f(waveProg.loc('uHairWhite'), style.hairlineWhite);
        gl.uniform1f(waveProg.loc('uLight'), light ? 1.0 : 0.0);
        gl.uniform3fv(waveProg.loc('uLumps'), lumps);

        gl.bindBuffer(gl.ARRAY_BUFFER, quadBuf);
        gl.enableVertexAttribArray(0);
        gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

        // Pass 2: 闪烁微粒点阵（蓄力内吸 + 随波阻尼漂散）
        let dotCount = 0;
        for (let i = 0; i < particles.length; i++) {
          const pt = particles[i];
          const twinkle = 0.5 + 0.5 * Math.sin(elapsed * pt.twinkleRate + pt.phase);
          const glint = pt.brightness * (0.7 + 0.3 * twinkle);
          let px = 0, py = 0, pa = 0;
          if (!launched) {
            const hops = elapsed / pt.hop + pt.hopOffset;
            const cnt = Math.floor(hops);
            const along = hops - cnt;
            const hopping = smooth(0, 0.25, along) * (1 - smooth(0.55, 1, along));
            const ending = 1 - smooth(style.anticipation * 0.7, style.anticipation, elapsed);
            pa = sparkle * hopping * ending * glint * style.gatherDots;
            const ang = pHash(pt.index, cnt, 1) * Math.PI * 2;
            const nearest = startRadius + style.particleGap + style.particleFlight;
            const away = nearest + Math.max(style.particleReach - nearest, 0) * pHash(pt.index, cnt, 2);
            const dd = away - style.particleFlight * along * along;
            px = cx + Math.cos(ang) * dd;
            py = cy + Math.sin(ang) * dd;
          } else {
            const burning = 1 - smooth(pt.life * 0.52, pt.life, flying);
            pa = burning * glint * (light ? 0.58 : 0.88);
            const swaying = pt.sway * Math.sin(pt.swayRate * flying + pt.phase) * Math.min(flying / 0.22, 1);
            const dd = startRadius + ((radius - startRadius) * pt.pace + pt.drift * flying) * style.particleSpread;
            const dx = Math.cos(pt.heading);
            const dy = Math.sin(pt.heading);
            px = cx + dx * dd - dy * swaying;
            py = cy + dy * dd + dx * swaying;
          }
          if (pa > 0.015 && px > -12 && px < W + 12 && py > -12 && py < H + 12) {
            const packed = Math.round(pt.size * 10) + Math.min(0.995, Math.max(0.005, pa));
            dotData[dotCount * 3] = px;
            dotData[dotCount * 3 + 1] = py;
            dotData[dotCount * 3 + 2] = packed;
            dotCount++;
          }
        }

        if (dotCount > 0) {
          gl.enable(gl.BLEND);
          gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
          gl.useProgram(dotProg.p);
          gl.uniform2f(dotProg.loc('uSize'), W, H);
          gl.uniform1f(dotProg.loc('uScale'), dpr);
          gl.uniform1f(dotProg.loc('uLight'), light ? 1.0 : 0.0);
          gl.uniform1f(dotProg.loc('uPoint'), Math.ceil((style.particleSize + 1.2) * dpr) + 2);
          gl.bindBuffer(gl.ARRAY_BUFFER, dotBuf);
          if (dotBufCap < dotData.length) {
            gl.bufferData(gl.ARRAY_BUFFER, dotData.byteLength, gl.DYNAMIC_DRAW);
            dotBufCap = dotData.length;
          }
          gl.bufferSubData(gl.ARRAY_BUFFER, 0, dotData.subarray(0, dotCount * 3));
          gl.enableVertexAttribArray(0);
          gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
          gl.drawArrays(gl.POINTS, 0, dotCount);
          gl.disable(gl.BLEND);
        }

        if (progress < 1) {
          rafId = requestAnimationFrame(frame);
        } else {
          stopCurrent();
        }
      };

      rafId = requestAnimationFrame(frame);
    }

    return { trigger, stop: stopCurrent };
  })();

  function triggerDistortionWave(originEl, palette = 'colorful', mode = 'full') {
    distortionEngine.trigger(originEl, palette, mode);
  }

  // =========================================================================
  // 7. ImageReveal — 移植自 img-fx（交错像素马赛克翻涌渐显为真实图片）
  // =========================================================================
  function attachImageReveal(imgEl, wrapEl, index = 0) {
    if (!imgEl || !wrapEl || state.reducedMotion) return;
    const canvas = document.createElement('canvas');
    canvas.className = 'img-fx-canvas';
    canvas.setAttribute('aria-hidden', 'true');
    canvas.width = 48;
    canvas.height = 48;
    wrapEl.appendChild(canvas);
    const ctx = canvas.getContext('2d');
    let alive = true;
    const seed = Math.random() * 100;
    const minRevealMs = 200 + Math.min(index, 12) * 28;
    const tStart = performance.now();

    function tick(now) {
      if (!alive) return;
      const t = now / 360 + seed;
      const dark = isDark();
      const cols = 8, rows = 8;
      const cw = 48 / cols, ch = 48 / rows;
      for (let y = 0; y < rows; y++) {
        for (let x = 0; x < cols; x++) {
          const v = Math.sin(x * 0.9 + t) * Math.cos(y * 0.9 - t * 0.75) * 0.5 + 0.5;
          if (dark) {
            const r = Math.round(28 + v * 58);
            const g = Math.round(38 + v * 72);
            const b = Math.round(64 + v * 110);
            ctx.fillStyle = `rgb(${r},${g},${b})`;
          } else {
            const v2 = Math.round(226 - v * 36);
            ctx.fillStyle = `rgb(${v2},${v2 + 4},${v2 + 12})`;
          }
          ctx.fillRect(x * cw, y * ch, cw + 0.5, ch + 0.5);
        }
      }
      requestAnimationFrame(tick);
    }
    requestAnimationFrame(tick);

    const finish = () => {
      if (!alive) return;
      const wait = Math.max(0, minRevealMs - (performance.now() - tStart));
      setTimeout(() => {
        if (!alive) return;
        alive = false;
        canvas.classList.add('done');
        setTimeout(() => canvas.remove(), 360);
      }, wait);
    };
    if (imgEl.complete && imgEl.naturalWidth > 0) {
      finish();
    } else {
      imgEl.addEventListener('load', finish, { once: true });
      imgEl.addEventListener('error', finish, { once: true });
      setTimeout(finish, 2600);
    }
  }

  // =========================================================================
  // 8. FloatingTip — Grok / Codex 极简空间连续悬浮解释浮层（微光边框 + 跨按钮丝滑滑移）
  // =========================================================================
  const floatingTip = (() => {
    let tipEl = null;
    let titleEl = null;
    let bodyEl = null;
    let metaEl = null;
    let activeTarget = null;
    let showTimer = null;
    let hideTimer = null;
    let isShown = false;

    function ensureEl() {
      if (tipEl) return tipEl;
      tipEl = document.createElement('div');
      tipEl.id = 'loom-float-tip';
      tipEl.className = 'loom-float-tip';
      tipEl.setAttribute('role', 'tooltip');
      tipEl.setAttribute('aria-hidden', 'true');
      tipEl.innerHTML = `
        <span class="ft-border" aria-hidden="true"></span>
        <div class="ft-inner">
          <div class="ft-title" hidden></div>
          <div class="ft-body"></div>
          <div class="ft-meta" hidden></div>
        </div>`;
      document.body.appendChild(tipEl);
      titleEl = tipEl.querySelector('.ft-title');
      bodyEl = tipEl.querySelector('.ft-body');
      metaEl = tipEl.querySelector('.ft-meta');
      return tipEl;
    }

    function readTipData(el) {
      if (!el) return null;
      const tr = s => (window.LoomI18n && window.LoomI18n.translateTip && s ? window.LoomI18n.translateTip(s) : s);
      const text = tr((el.dataset.tip || '').trim());
      const title = tr((el.dataset.tipTitle || '').trim());
      const meta = tr((el.dataset.tipMeta || '').trim());
      if (!text && !title) return null;
      return { text, title, meta, prefer: el.dataset.tipSide || 'auto' };
    }

    function positionFor(target, prefer = 'auto') {
      if (!tipEl || !target) return;
      const r = target.getBoundingClientRect();
      if (r.width === 0 && r.height === 0) return;
      const tw = tipEl.offsetWidth || 260;
      const th = tipEl.offsetHeight || 64;
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const gap = 11;

      let x = r.left + r.width / 2 - tw / 2;
      x = Math.max(12, Math.min(vw - tw - 12, x));

      let placeBelow = false;
      if (prefer === 'bottom') {
        placeBelow = (r.bottom + gap + th <= vh - 10) || (r.top - gap - th < 10);
      } else if (prefer === 'top') {
        placeBelow = r.top - gap - th < 10;
      } else {
        // 默认优先上方；顶栏或顶部空间不足时优雅翻至下方
        placeBelow = r.top - gap - th < 14;
      }

      let y = placeBelow ? (r.bottom + gap) : (r.top - th - gap);
      y = Math.max(10, Math.min(vh - th - 10, y));

      tipEl.dataset.side = placeBelow ? 'bottom' : 'top';
      tipEl.style.setProperty('--ft-x', `${Math.round(x)}px`);
      tipEl.style.setProperty('--ft-y', `${Math.round(y)}px`);
    }

    function renderContent(data) {
      if (data.title) {
        titleEl.textContent = data.title;
        titleEl.hidden = false;
      } else {
        titleEl.hidden = true;
      }
      bodyEl.textContent = data.text;
      bodyEl.hidden = !data.text;
      if (data.meta) {
        metaEl.textContent = data.meta;
        metaEl.hidden = false;
      } else {
        metaEl.hidden = true;
      }
    }

    function showFor(target, immediate = false) {
      const data = readTipData(target);
      if (!data) { hide(true); return; }
      ensureEl();
      clearTimeout(hideTimer);
      clearTimeout(showTimer);

      const wasShown = isShown;
      const switched = wasShown && activeTarget && activeTarget !== target;
      activeTarget = target;

      const commit = () => {
        if (activeTarget !== target) return;
        renderContent(data);
        tipEl.classList.toggle('is-gliding', switched && !state.reducedMotion);
        positionFor(target, data.prefer);
        if (!wasShown) {
          tipEl.offsetWidth; // 确保从起始缩放平滑弹入
        }
        tipEl.classList.add('is-visible');
        tipEl.setAttribute('aria-hidden', 'false');
        isShown = true;
      };

      if (wasShown || immediate || state.reducedMotion) {
        commit();
      } else {
        showTimer = setTimeout(commit, 65);
      }
    }

    function hide(immediate = false) {
      clearTimeout(showTimer);
      clearTimeout(hideTimer);
      activeTarget = null;
      if (!tipEl || !isShown) return;
      const doHide = () => {
        if (activeTarget) return;
        tipEl.classList.remove('is-visible', 'is-gliding');
        tipEl.setAttribute('aria-hidden', 'true');
        isShown = false;
      };
      if (immediate || state.reducedMotion) doHide();
      else hideTimer = setTimeout(doHide, 130);
    }

    document.addEventListener('pointerover', e => {
      const hit = e.target && e.target.closest ? e.target.closest('[data-tip], [data-tip-title]') : null;
      if (hit) {
        if (hit !== activeTarget) showFor(hit, false);
      } else if (activeTarget) {
        hide(false);
      }
    }, { passive: true });

    document.addEventListener('pointerout', e => {
      if (!activeTarget) return;
      const to = e.relatedTarget;
      if (!to || !to.closest || !to.closest('[data-tip], [data-tip-title]')) {
        hide(false);
      }
    }, { passive: true });

    document.addEventListener('focusin', e => {
      const hit = e.target && e.target.closest ? e.target.closest('[data-tip], [data-tip-title]') : null;
      if (hit && hit.matches && hit.matches(':focus-visible')) showFor(hit, true);
    });

    document.addEventListener('focusout', () => hide(true));
    document.addEventListener('pointerdown', () => hide(true), { passive: true });
    window.addEventListener('scroll', () => hide(true), { passive: true, capture: true });
    window.addEventListener('keydown', e => { if (e.key === 'Escape') hide(true); });

    return {
      hide: () => hide(true),
      refresh: el => {
        if (isShown && activeTarget && (!el || el === activeTarget)) {
          showFor(activeTarget, true);
        }
      },
    };
  })();

  // =========================================================================
  // 9.5 BorderBeam60 — 60fps 等弧长周界循环流动彩色边框引擎（彻底消除 conic 中心挤压）
  //     沿圆角矩形精确弧长匀速流动，双明暗呼吸波峰 + 柔和外溢光晕 + 零卡顿 60/120fps rAF
  // =========================================================================
  const borderBeamFlow = (() => {
    const PAD = 14;
    const PALETTES = {
      colorful: [
        [56, 122, 255],   // 钴蓝
        [0, 212, 255],    // 冰青
        [36, 214, 184],   // 翡翠绿
        [245, 184, 46],   // 琥珀金
        [237, 49, 144],   // 霓虹品红
        [124, 92, 255],   // 靛紫
      ],
      ocean: [
        [43, 130, 255],
        [0, 212, 255],
        [124, 92, 255],
        [56, 178, 255],
      ],
    };

    const instances = new Set();
    const map = new WeakMap();
    const haloCanvas = document.createElement('canvas');
    const haloCtx = haloCanvas.getContext('2d');
    const HAS_FILTER = !!(haloCtx && typeof haloCtx.filter === 'string');
    const HAS_CONIC = !!(haloCtx && typeof haloCtx.createConicGradient === 'function');

    function samplePalette(pal, u) {
      const len = pal.length;
      const wrapped = ((u % 1) + 1) % 1;
      const scaled = wrapped * len;
      const i0 = Math.floor(scaled) % len;
      const i1 = (i0 + 1) % len;
      const f = scaled - Math.floor(scaled);
      const s = f * f * (3 - 2 * f);
      const a = pal[i0], b = pal[i1];
      return [
        Math.round(a[0] + (b[0] - a[0]) * s),
        Math.round(a[1] + (b[1] - a[1]) * s),
        Math.round(a[2] + (b[2] - a[2]) * s),
      ];
    }

    function attach(el) {
      if (!el || map.has(el)) return null;
      const canvas = document.createElement('canvas');
      canvas.className = 'bb-flow-canvas';
      canvas.setAttribute('aria-hidden', 'true');
      el.appendChild(canvas);
      el.setAttribute('data-bb-flow', 'true');
      const ctx = canvas.getContext('2d');

      const inst = {
        el,
        canvas,
        ctx,
        visible: true,
        fade: 0,
        lastKey: '',
      };

      const io = new IntersectionObserver(entries => {
        inst.visible = entries[0]?.isIntersecting ?? true;
      }, { rootMargin: '96px' });
      io.observe(el);

      map.set(el, inst);
      instances.add(inst);
      return inst;
    }

    function drawOne(inst, sec, dt) {
      const { el, canvas, ctx } = inst;
      if (!el.isConnected) {
        instances.delete(inst);
        return;
      }
      if (!inst.visible || el.offsetParent === null) return;

      const isActive = el.dataset.bbActive === 'true' || el.classList.contains('selected') || el.matches(':focus-within');
      const targetFade = isActive ? 1 : 0;
      const rate = targetFade > inst.fade ? 10 : 7;
      inst.fade += (targetFade - inst.fade) * Math.min(1, rate * dt);
      if (Math.abs(inst.fade - targetFade) < 0.004) inst.fade = targetFade;

      if (inst.fade <= 0.004) {
        if (inst.lastKey !== 'cleared') {
          ctx.clearRect(0, 0, canvas.width, canvas.height);
          inst.lastKey = 'cleared';
        }
        return;
      }

      const rect = el.getBoundingClientRect();
      const w = Math.round(rect.width);
      const h = Math.round(rect.height);
      if (w < 8 || h < 8) return;

      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const cw = w + PAD * 2;
      const ch = h + PAD * 2;
      const pw = Math.round(cw * dpr);
      const ph = Math.round(ch * dpr);
      if (canvas.width !== pw || canvas.height !== ph) {
        canvas.width = pw;
        canvas.height = ph;
      }
      inst.lastKey = 'drawn';

      const child = el.querySelector('input, .ai-stream-surface') || el;
      const cssR = parseFloat(getComputedStyle(child).borderTopLeftRadius)
        || parseFloat(getComputedStyle(el).borderTopLeftRadius)
        || 12;
      const r = Math.max(2, Math.min(Math.round(cssR), Math.floor(w * 0.5), Math.floor(h * 0.5)));

      const palKey = el.dataset.bbPalette === 'ocean' ? 'ocean' : 'colorful';
      const pal = PALETTES[palKey];
      const busy = el.dataset.bbSize === 'line' || el.dataset.bbSize === 'md';
      // 60fps 等速周界循环流动（静息 3.2s/圈，处理中提速至 1.95s/圈）
      const speed = busy ? 0.51 : 0.31;
      const phase = state.reducedMotion ? 0.12 : ((sec * speed) % 1);
      const breathe = state.reducedMotion ? 0.92 : (0.86 + 0.14 * Math.sin(sec * 2.1));
      const dark = isDark();

      // 精确周界弧长分段（4 条连续直线渐变 + 4 段 90° 圆锥渐变圆角弧，零分段顶点与端帽重叠）
      const x = PAD;
      const y = PAD;
      const topL = Math.max(0, w - 2 * r);
      const sideL = Math.max(0, h - 2 * r);
      const arcL = Math.PI * 0.5 * r;
      const total = Math.max(1, 2 * topL + 2 * sideL + 4 * arcL);

      const u0 = 0;
      const u1 = topL / total;
      const u2 = (topL + arcL) / total;
      const u3 = (topL + arcL + sideL) / total;
      const u4 = (topL + 2 * arcL + sideL) / total;
      const u5 = (2 * topL + 2 * arcL + sideL) / total;
      const u6 = (2 * topL + 3 * arcL + sideL) / total;
      const u7 = (2 * topL + 3 * arcL + 2 * sideL) / total;

      const stopColor = (u, alphaBase, boostCrest) => {
        const wave = 0.36 + 0.64 * Math.pow(0.5 + 0.5 * Math.sin(Math.PI * 2 * (u * 2 - phase * 2)), 1.5);
        let [cr, cg, cb] = samplePalette(pal, u - phase);
        if (boostCrest && wave > 0.72) {
          const k = ((wave - 0.72) / 0.28) * (dark ? 0.38 : 0.24);
          cr = Math.round(cr + (255 - cr) * k);
          cg = Math.round(cg + (255 - cg) * k);
          cb = Math.round(cb + (255 - cb) * k);
        }
        const a = Math.min(1, alphaBase * (0.42 + 0.58 * wave));
        return `rgba(${cr},${cg},${cb},${a.toFixed(3)})`;
      };

      const strokeContinuousPerimeter = (tCtx, lineWidth, alphaBase, boostCrest) => {
        tCtx.lineCap = 'butt';
        tCtx.lineJoin = 'round';
        tCtx.lineWidth = lineWidth;

        const strokeEdge = (x0, y0, x1, y1, ua, ub, stops) => {
          if (Math.hypot(x1 - x0, y1 - y0) <= 0.5) return;
          const g = tCtx.createLinearGradient(x0, y0, x1, y1);
          for (let i = 0; i <= stops; i++) {
            const f = i / stops;
            g.addColorStop(f, stopColor(ua + (ub - ua) * f, alphaBase, boostCrest));
          }
          tCtx.strokeStyle = g;
          tCtx.beginPath();
          tCtx.moveTo(x0, y0);
          tCtx.lineTo(x1, y1);
          tCtx.stroke();
        };

        const strokeCorner = (cx, cy, a0, ua, ub) => {
          if (HAS_CONIC) {
            const g = tCtx.createConicGradient(a0, cx, cy);
            for (let i = 0; i <= 6; i++) {
              const f = i / 6;
              g.addColorStop(f * 0.25, stopColor(ua + (ub - ua) * f, alphaBase, boostCrest));
            }
            g.addColorStop(0.28, stopColor(ub, alphaBase, boostCrest));
            g.addColorStop(0.97, stopColor(ua, alphaBase, boostCrest));
            tCtx.strokeStyle = g;
          } else {
            const x0 = cx + Math.cos(a0) * r;
            const y0 = cy + Math.sin(a0) * r;
            const x1 = cx + Math.cos(a0 + Math.PI * 0.5) * r;
            const y1 = cy + Math.sin(a0 + Math.PI * 0.5) * r;
            const g = tCtx.createLinearGradient(x0, y0, x1, y1);
            g.addColorStop(0, stopColor(ua, alphaBase, boostCrest));
            g.addColorStop(0.5, stopColor((ua + ub) * 0.5, alphaBase, boostCrest));
            g.addColorStop(1, stopColor(ub, alphaBase, boostCrest));
            tCtx.strokeStyle = g;
          }
          tCtx.beginPath();
          tCtx.arc(cx, cy, r, a0, a0 + Math.PI * 0.5);
          tCtx.stroke();
        };

        const hStops = topL > 360 ? 18 : 12;
        const vStops = sideL > 180 ? 12 : 8;
        strokeEdge(x + r, y, x + w - r, y, u0, u1, hStops);
        strokeCorner(x + w - r, y + r, -Math.PI * 0.5, u1, u2);
        strokeEdge(x + w, y + r, x + w, y + h - r, u2, u3, vStops);
        strokeCorner(x + w - r, y + h - r, 0, u3, u4);
        strokeEdge(x + w - r, y + h, x + r, y + h, u4, u5, hStops);
        strokeCorner(x + r, y + h - r, Math.PI * 0.5, u5, u6);
        strokeEdge(x, y + h - r, x, y + r, u6, u7, vStops);
        strokeCorner(x + r, y + r, Math.PI, u7, 1.0);
      };

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, cw, ch);

      // 1. 连续丝绸高斯柔光外晕（彻底杜绝分段圆帽重叠产生的小光点）
      if (HAS_FILTER && haloCtx) {
        if (haloCanvas.width !== pw || haloCanvas.height !== ph) {
          haloCanvas.width = pw;
          haloCanvas.height = ph;
        }
        haloCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
        haloCtx.clearRect(0, 0, cw, ch);
        strokeContinuousPerimeter(haloCtx, 4.2, inst.fade * breathe * (dark ? 0.88 : 0.72), false);

        ctx.save();
        ctx.filter = 'blur(5.5px)';
        ctx.globalAlpha = dark ? 0.64 : 0.52;
        ctx.drawImage(haloCanvas, 0, 0, cw, ch);
        ctx.filter = 'blur(2.0px)';
        ctx.globalAlpha = dark ? 0.66 : 0.52;
        ctx.drawImage(haloCanvas, 0, 0, cw, ch);
        ctx.restore();
      } else {
        strokeContinuousPerimeter(ctx, 11.0, (dark ? 0.08 : 0.06) * inst.fade * breathe, false);
        strokeContinuousPerimeter(ctx, 6.5, (dark ? 0.16 : 0.12) * inst.fade * breathe, false);
        strokeContinuousPerimeter(ctx, 3.6, (dark ? 0.28 : 0.20) * inst.fade * breathe, false);
      }

      // 2. 精确挖空内部，确保柔光仅向外扩散，绝不发灰污染文字与卡片底色
      ctx.save();
      ctx.globalCompositeOperation = 'destination-out';
      ctx.fillStyle = '#000';
      ctx.beginPath();
      ctx.roundRect(PAD + 0.7, PAD + 0.7, w - 1.4, h - 1.4, Math.max(0, r - 0.7));
      ctx.fill();
      ctx.restore();

      // 3. 主 60fps 丝滑连续流光边框（无任何分段节点与光斑）
      strokeContinuousPerimeter(ctx, 1.95, inst.fade * breathe * (dark ? 1.0 : 0.94), true);
    }

    function scan(root = document) {
      if (!root || !root.querySelectorAll) return;
      root.querySelectorAll('.bb-wrap').forEach(attach);
    }

    let lastTs = performance.now();
    function tick(now) {
      const dt = Math.min((now - lastTs) / 1000, 0.05);
      lastTs = now;
      const sec = now / 1000;
      instances.forEach(inst => drawOne(inst, sec, dt));
    }

    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', () => scan(document), { once: true });
    } else {
      scan(document);
    }

    return { scan, attach, tick };
  })();

  // =========================================================================
  // 共享主渲染循环（60fps BorderBeamFlow + ThinkingOrb + BotAvatar + MetalEngine + HorizonBeam）
  // =========================================================================
  let lastOrbBotTs = 0;
  function masterLoop(now) {
    if (!state.tabHidden) {
      const secNow = now / 1000;
      // 60fps 全速驱动彩色周界循环流动边框与 Gemini 全幅呼吸极光背景
      borderBeamFlow.tick(now);
      thinkingBeams.forEach(tb => {
        if (tb.visible && (tb.active || tb.fade > 0.01) && tb.canvas.offsetParent !== null) {
          tb.draw(secNow);
        }
      });

      if (!state.reducedMotion && now - lastOrbBotTs >= 24) {
        lastOrbBotTs = now;
        const sec = secNow;
        orbs.forEach(o => {
          if (o.visible && !o.paused && o.canvas.offsetParent !== null) {
            o.draw(sec);
          }
        });
        bots.forEach(b => {
          if (b.visible && b.canvas.offsetParent !== null) {
            b.drawFrame(sec);
          }
        });
        horizonBeams.forEach(h => {
          if (h.visible && h.hostEl.offsetParent !== null) {
            h.draw(sec);
          }
        });
      }
      metalEngine.tick(now);
    }
    requestAnimationFrame(masterLoop);
  }
  requestAnimationFrame(masterLoop);

  return {
    createThinkingOrb,
    createBotAvatar,
    attachMetal: metalEngine.attach,
    redrawMetal: metalEngine.redrawAll,
    createHorizonBeam,
    createThinkingBeam,
    createLiquidTabs,
    scanBorderBeams: borderBeamFlow.scan,
    triggerDistortionWave,
    attachImageReveal,
    hideTip: floatingTip.hide,
    refreshTip: floatingTip.refresh,
    setTheme,
    setReducedMotion,
    isDark,
  };
})();
