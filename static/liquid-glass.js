/**
 * LoomTrain × Liquid Glass WebGL2 Optical Engine
 * 复刻自 https://liquidglass.onemorethink.dev (MIT) 核心光学架构：
 * - 单例共享 WebGL2 渲染器（全页仅占 1 个 WebGL2 上下文）+ 组件 2D Canvas 零泄漏拷贝
 * - 真实圆角矩形 SDF 倒角高度场（height field）与表面法线（normal）
 * - 三通道光学色散折射（edge / radial 模式 + R/G/B 通道分离 + mipmap 变模糊）
 * - 工作室级 Fresnel^6 镜面边缘高光（随鼠标方向动态倾斜）+ 3 段内倒角明暗 + 暖色底部焦散
 * - 按压内部亮度守恒发光（GLOW）+ 触点径向光晕（LIGHT）+ 双层 SDF 浮动投影（near + far）
 * - 果冻异相弹簧悬停微颤（hoverX ω=17 ζ=0.42, hoverY ω=12 ζ=0.34）、按压膨胀（1.08×）与橡皮筋拖拽拉伸（PULL）
 * - 真实文字折射滑动透镜导航（GlassTabs）与真实轨道折射液态玻璃滑块（GlassSlider）
 */
window.LoomGlass = (() => {
  'use strict';

  const PAD = 18; // 画布四边留白，容纳双层 SDF 柔和投影、悬停膨胀与果冻拉扯绝不裁切

  const SPRINGS = {
    press:  { omega: 16, zeta: 0.60 },
    hoverX: { omega: 17, zeta: 0.42 },
    hoverY: { omega: 12, zeta: 0.34 },
    pull:   { omega: 18, zeta: 0.54 },
    slide:  { omega: 14, zeta: 0.75 },
    drag:   { omega: 38, zeta: 0.95 },
    glow:   { omega: 12, zeta: 0.85 },
  };

  const state = {
    theme: document.documentElement.dataset.theme || 'dark',
    reducedMotion: window.matchMedia('(prefers-reduced-motion: reduce)').matches,
    tabHidden: document.hidden,
    pointerX: window.innerWidth * 0.5,
    pointerY: window.innerHeight * 0.35,
    pointerMovedAt: 0,
  };

  function isDark() {
    return (document.documentElement.dataset.theme || state.theme) !== 'light';
  }

  function stepSpring(s, target, cfg, dt) {
    if (state.reducedMotion) {
      s.x = target;
      s.v = 0;
      return false;
    }
    const w = cfg.omega;
    const z = cfg.zeta;
    const a = -w * w * (s.x - target) - 2 * z * w * s.v;
    s.v += a * dt;
    s.x += s.v * dt;
    if (Math.abs(s.x - target) < 0.0006 && Math.abs(s.v) < 0.0006) {
      s.x = target;
      s.v = 0;
      return false;
    }
    return true;
  }

  function rubberBand(offset, limit, c = 0.55) {
    if (limit <= 0) return 0;
    const abs = Math.abs(offset);
    return Math.sign(offset) * ((abs * limit * c) / (limit + abs * c));
  }

  function lerp(a, b, t) { return a + (b - a) * t; }
  function clamp(v, lo, hi) { return Math.min(hi, Math.max(lo, v)); }

  window.addEventListener('pointermove', e => {
    state.pointerX = e.clientX;
    state.pointerY = e.clientY;
    state.pointerMovedAt = performance.now();
    // 唤醒指针附近的玻璃控件以平滑更新工作室镜面边缘高光方向
    hosts.forEach(h => {
      if (!h.visible) return;
      const r = h.lastRect;
      if (!r) return;
      const cx = r.left + r.width * 0.5;
      const cy = r.top + r.height * 0.5;
      if (Math.abs(e.clientX - cx) < r.width * 0.5 + 180 && Math.abs(e.clientY - cy) < r.height * 0.5 + 140) {
        h.dirty = true;
      }
    });
  }, { passive: true });

  document.addEventListener('visibilitychange', () => {
    state.tabHidden = document.hidden;
  });

  // =========================================================================
  // 1. 单例共享 WebGL2 着色器渲染核心（移植自 engine.ts FRAGMENT）
  // =========================================================================
  const VERT_SRC = `#version 300 es
    in vec2 aPos;
    out vec2 vUv;
    void main() {
      vUv = aPos * 0.5 + 0.5;
      gl_Position = vec4(aPos, 0.0, 1.0);
    }`;

  const FRAG_SRC = `#version 300 es
    precision highp float;

    in vec2 vUv;
    uniform sampler2D uBack;
    uniform vec2 uCanvasPx;      // 画布物理像素尺寸
    uniform float uDpr;          // devicePixelRatio
    uniform vec2 uCenter;        // 玻璃中心（CSS px，相对画布左上角）
    uniform vec2 uHalf;          // 玻璃半宽高（设计单位 120-unit）
    uniform float uRadius;       // 圆角半径（设计单位）
    uniform float uUnit;         // restHeight / 120.0
    uniform vec2 uUvOrigin;      // 画布在背景纹理中的起点 UV
    uniform vec2 uUvSize;        // 画布在背景纹理中的跨度 UV
    uniform float uDark;         // 1.0 暗色 / 0.0 亮色

    // 光学参数（完整复刻 liquidglass.onemorethink.dev）
    uniform float uBevel;        // 倒角宽度（设计单位，默认 42~62）
    uniform float uRefract;      // 折射强度（6 静息 ~ 37 按压透镜）
    uniform float uEdgeBand;     // 边缘折射带宽（0.35~0.55）
    uniform float uBendCurve;    // 边缘折射曲线幂（1.6）
    uniform float uMag;          // 中心放大倍率（0 ~ 0.10）
    uniform float uDisp;         // RGB 三通道色散系数（0.12）
    uniform float uBlurCenter;   // 中心 mip 模糊（0.35）
    uniform float uBlurEdge;     // 边缘 mip 模糊（2.2）
    uniform float uFrost;        // 磨砂混合度（0 透明透镜 ~ 1 磨砂玻璃）
    uniform vec3 uFrostCenter;   // 磨砂中心色
    uniform vec3 uFrostEdge;     // 磨砂边缘色
    uniform float uVivid;        // Rec.709 鲜艳度增强（1.15 ~ 1.5）
    uniform float uTopRefl;      // 顶部天光反射
    uniform float uInner;        // 3 段内倒角深度明暗
    uniform float uRim;          // Fresnel^6 工作室边缘高光强度
    uniform float uCaustic;      // 底部暖色光学焦散
    uniform vec2 uLightDir;      // 指针偏向光源方向（归一化）
    uniform float uLightMix;     // 指针光源倾斜权重

    // 着色玻璃（用于主按钮 / 激活胶囊 / 语义标签）与无色透明模式（iOS 26 原生 Clear Liquid Glass）
    uniform vec3 uTintColor;
    uniform float uTintAlpha;
    uniform float uClearGlass;   // 1.0 无色透明 iOS 原生液态玻璃 / 0.0 有色柔和玻璃或实底滑行透镜
    uniform float uBodyOpacity;  // 有色玻璃整体透光度（主按钮 ~0.90，浅语义标签 ~0.26）
    uniform float uBackAlpha;    // 1.0 保留 uBack 真实 Alpha（用于 GlassSlider 轨道折射透视）

    // 按压内部发光 GLOW + 触点径向光晕 LIGHT
    uniform vec2 uPressPos;      // 按压点（相对中心 CSS px）
    uniform float uPressGlow;    // 0..1 按压内部提亮
    uniform float uPressLight;   // 0..1 触点径向高光

    // 双层 SDF 柔和投影
    uniform float uShadow;       // 投影透明度（0.10 ~ 0.24）
    uniform float uShadowSoft;   // 投影柔和度（设计单位）
    uniform float uShadowOffset; // 投影下偏（设计单位）
    uniform vec3 uShadowColor;   // 投影色调（主按钮带柔和蓝光阴影）

    // 邻近元素边缘环境镜像（复刻 liquidglass.onemorethink.dev MIRROR：相邻蓝/红/绿控件会自然映入清晰玻璃倒角）
    uniform vec4 uMirrorL;
    uniform vec4 uMirrorR;
    uniform vec4 uMirrorT;
    uniform vec4 uMirrorB;

    out vec4 outColor;

    float roundRect(vec2 p, vec2 b, float r) {
      vec2 q = abs(p) - b + r;
      return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r;
    }

    float heightAt(vec2 p, vec2 b, float r, float bevel) {
      float d = roundRect(p, b, r);
      float t = pow(clamp(-d / max(bevel, 1.0), 0.0, 1.0), 1.0 / 1.4);
      return sqrt(max(0.0, 1.0 - (1.0 - t) * (1.0 - t)));
    }

    vec4 sampleBackRGBA(vec2 pxPos, float lod) {
      vec2 norm = pxPos / (uCanvasPx / uDpr);
      vec2 uv = clamp(uUvOrigin + norm * uUvSize, vec2(0.002), vec2(0.998));
      return textureLod(uBack, uv, lod);
    }

    vec3 sampleBack(vec2 pxPos, float lod) {
      return sampleBackRGBA(pxPos, lod).rgb;
    }

    vec4 bentSampleRGBA(vec2 pxPos, vec2 bendPx, float split, float lod) {
      if (split < 0.002) {
        return sampleBackRGBA(pxPos + bendPx, lod);
      }
      vec4 sr = sampleBackRGBA(pxPos + bendPx * (1.0 + split), lod);
      vec4 sg = sampleBackRGBA(pxPos + bendPx, lod);
      vec4 sb = sampleBackRGBA(pxPos + bendPx * (1.0 - split), lod);
      float a = max(sg.a, max(sr.a, sb.a) * 0.85);
      return vec4(sr.r, sg.g, sb.b, a);
    }

    vec3 bentSample(vec2 pxPos, vec2 bendPx, float split, float lod) {
      return bentSampleRGBA(pxPos, bendPx, split, lod).rgb;
    }

    vec3 dimSrgb(vec3 k) {
      return pow(clamp(k, 0.0, 1.0), vec3(1.0 / 2.2));
    }

    void main() {
      // 当前片元 CSS 像素坐标（左上角为原点）
      vec2 cssSize = uCanvasPx / uDpr;
      vec2 px = vec2(gl_FragCoord.x, uCanvasPx.y - gl_FragCoord.y) / uDpr;
      vec2 relPx = px - uCenter;
      vec2 local = relPx / uUnit;

      float bevel = clamp(uBevel, 2.0, min(uHalf.x, uHalf.y) * 0.96);
      float rad = min(uRadius, min(uHalf.x, uHalf.y));
      float dist = roundRect(local, uHalf, rad);

      // ── 1. 双层 SDF 柔和投影（near 贴地接触影 + far 漫射悬浮影） ──
      float nyShadow = clamp(local.y / max(uHalf.y, 1.0), -1.0, 1.0);
      float shWeight = smoothstep(-0.15, 0.90, nyShadow) * 0.88 + 0.12;
      float dNear = roundRect(local - vec2(0.0, uShadowOffset), uHalf, rad);
      float dFar  = roundRect(local - vec2(0.0, uShadowOffset * 1.65), uHalf, rad);
      float shNear = 1.0 - smoothstep(-6.0, max(uShadowSoft, 4.0), dNear);
      float shFar  = 1.0 - smoothstep(-10.0, max(uShadowSoft * 1.55, 8.0), dFar);
      float shadowA = clamp((shNear * 0.62 + shFar * 0.45) * uShadow * shWeight, 0.0, 0.82);

      // 抗锯齿边缘遮罩
      float aa = max(1.0 / (uDpr * uUnit), 0.45);
      float shapeA = 1.0 - smoothstep(-aa, aa, dist);

      if (shapeA <= 0.001) {
        outColor = vec4(uShadowColor * shadowA, shadowA);
        return;
      }

      // ── 2. 倒角高度场、法线与折射方向（对齐 liquidglass.onemorethink.dev 厚晶透镜曲率） ──
      float e = 1.2;
      float h = heightAt(local, uHalf, rad, bevel);
      vec2 grad = vec2(
        heightAt(local + vec2(e, 0.0), uHalf, rad, bevel) - h,
        heightAt(local + vec2(0.0, e), uHalf, rad, bevel) - h
      ) / e;
      vec3 normal = normalize(vec3(-grad * 58.0, 1.0));
      vec2 dir = normalize(vec2(
        roundRect(local + vec2(e, 0.0), uHalf, rad) - dist,
        roundRect(local + vec2(0.0, e), uHalf, rad) - dist
      ) + vec2(1e-5));

      float depthNorm = clamp(-dist / bevel, 0.0, 1.0);
      float bendEdge = 1.0 - smoothstep(0.0, bevel * uEdgeBand, -dist);
      float shoulder = pow(bendEdge, uBendCurve);

      // 放大 + 边缘光学折射 + RGB 三通道色散
      vec2 magnifiedPx = uCenter + (relPx / (uMag * h + 1.0));
      vec2 bendPx = -dir * (uRefract * uUnit) * shoulder;
      float lod = max(mix(uBlurCenter, uBlurEdge, pow(bendEdge, 1.25)) + uFrost * 2.1, 0.0);
      float split = uDisp * 0.56 * (0.28 + 0.72 * pow(bendEdge, 0.78));

      vec4 backSample = bentSampleRGBA(magnifiedPx, bendPx, split, lod);
      vec3 glass = backSample.rgb;

      // Rec.709 鲜艳度增强
      float luma = dot(glass, vec3(0.2126, 0.7152, 0.0722));
      glass = mix(vec3(luma), glass, uVivid);

      // 公共方向量与双对角工作室高光（iOS 26 原生 Liquid Glass 标志性双对角镜面弧）
      vec2 nPos = local / max(uHalf, vec2(1.0));
      float up    = clamp(-dir.y, 0.0, 1.0);
      float down  = clamp(dir.y, 0.0, 1.0);
      float left  = clamp(-dir.x, 0.0, 1.0);
      float right = clamp(dir.x, 0.0, 1.0);

      float topBand = (1.0 - smoothstep(-0.14, 0.66, nPos.y)) * (1.0 - nPos.x * 0.12) * uTopRefl * 0.62 + 0.015;
      float inner1 = smoothstep(-bevel * 0.18, -bevel * 0.022, dist) * (up * 0.90 + 0.70 * left + 0.45 * right + 0.35 * down) * 2.05;
      float inner2 = smoothstep(-bevel * 0.46, -bevel * 0.08, dist) * (left * 0.95 + right * 0.80 + down * 0.72) * 1.15;
      float ringG  = exp(-pow((dist + bevel * 0.24) / max(bevel * 0.16, 1.0), 2.0));
      float inner3 = ringG * (0.85 * right + 0.80 * down + 0.50 * left + 0.40 * up) * 1.25;
      float innerShade = (inner1 * 0.42 + inner2 * 0.30 + inner3 * 0.38) * uInner;

      float fresnel = pow(clamp(1.0 - normal.z, 0.0, 1.0), 4.6);
      float rimW = max(1.0 / uDpr * 1.12, 1.0 / uUnit) * 1.08;
      float rimLine = 1.0 - smoothstep(0.0, rimW * 1.65, abs(dist + rimW * 1.28));
      float rimBroad = (1.0 - smoothstep(0.0, bevel * 0.26, -dist)) * (1.0 - smoothstep(0.0, rimW * 0.85, -dist) * 0.15);

      vec2 diagTL = normalize(vec2(-0.72, -0.69));
      vec2 diagBR = normalize(vec2( 0.72,  0.69));
      float arcTL = pow(clamp(dot(dir, diagTL), 0.0, 1.0), 2.0);
      float arcBR = pow(clamp(dot(dir, diagBR), 0.0, 1.0), 2.35);
      float diagPeak = max(arcTL, arcBR * 0.84);
      float studio = arcTL * 1.12
                   + arcBR * 0.86
                   + pow(up, 2.0) * 0.54
                   + pow(right, 2.2) * exp(-pow(nPos.y * 0.85, 2.0)) * 0.46
                   + pow(left, 2.2) * exp(-pow(nPos.y * 0.85, 2.0)) * 0.40
                   + pow(down, 2.4) * 0.16;
      float cursorAlign = pow(clamp(dot(dir, uLightDir) * 0.5 + 0.5, 0.0, 1.0), 2.5);
      float lightFactor = mix(studio, cursorAlign * 1.25 + studio * 0.55, uLightMix * 0.45);
      float rimSoft = clamp((rimLine * (0.42 + 0.62 * lightFactor) + rimBroad * 0.16 * lightFactor + fresnel * (0.28 + 0.48 * lightFactor)) * uRim, 0.0, 1.0);

      // ── 分支 A：iOS 26 原生无色透明液态玻璃（真实透明通道，中心绝不发白，以折射边/弯月厚感/双对角镜面高光塑形） ──
      if (uClearGlass > 0.5) {
        vec3 premul = vec3(0.0);
        float alpha = 0.0;

        // A1. 极微弱无色玻璃基底膜（仅中心 ~4%~9% 通透水膜，让底层真实画面完全透出）
        float veilA = uDark > 0.5
          ? (0.045 + 0.065 * pow(bendEdge, 1.15) + topBand * 0.08)
          : (0.065 + 0.095 * pow(bendEdge, 1.15) + topBand * 0.14);
        vec3 veilCol = uDark > 0.5 ? vec3(0.94, 0.97, 1.0) : vec3(1.0);
        premul += veilCol * veilA;
        alpha = veilA;

        // A2. 透明纹理折射内容（如 GlassSlider 透明轨道中的蓝条与刻度：真实放大弯曲穿透水晶玻璃）
        if (uBackAlpha > 0.5 && backSample.a > 0.004) {
          float bA = clamp(backSample.a, 0.0, 1.0);
          vec3 bRgb = clamp(glass, 0.0, 1.0);
          premul = bRgb * bA + premul * (1.0 - bA);
          alpha = bA + alpha * (1.0 - bA);
        }

        // A3. 弯月内倒角微暗厚玻璃立体感（仅贴合边缘形成真实光学厚度，中心零灰斑）
        float menisA = clamp(innerShade * (uDark > 0.5 ? 0.22 : 0.26), 0.0, uDark > 0.5 ? 0.16 : 0.18);
        vec3 menisCol = uDark > 0.5 ? vec3(0.02, 0.03, 0.05) : vec3(0.24, 0.28, 0.36);
        premul = menisCol * menisA + premul * (1.0 - menisA);
        alpha = menisA + alpha * (1.0 - menisA);

        // A4. 微妙真实棱镜色散边（高曲率倒角肩部极轻冷暖色散）
        if (uDisp > 0.01) {
          float prismBand = smoothstep(0.14, 0.72, bendEdge) * (1.0 - smoothstep(0.84, 1.0, bendEdge));
          float coolSide = clamp(dot(dir, normalize(vec2(0.72, -0.69))) * 0.5 + 0.5, 0.0, 1.0);
          vec3 prismCol = mix(vec3(1.0, 0.84, 0.80), vec3(0.74, 0.92, 1.0), coolSide);
          float pA = clamp(prismBand * uDisp * (uDark > 0.5 ? 0.36 : 0.32), 0.0, 0.14);
          premul = prismCol * pA + premul * (1.0 - pA);
          alpha = pA + alpha * (1.0 - pA);
        }

        // A5. 邻近有色按钮边缘环境倒映（MIRROR：无色玻璃弯曲边自然映入相邻蓝色/彩色余光）
        float mirrorBand = pow(bendEdge, 0.82);
        if (mirrorBand > 0.004) {
          float mL = uMirrorL.a * pow(left, 1.35) * mirrorBand;
          float mR = uMirrorR.a * pow(right, 1.35) * mirrorBand;
          float mT = uMirrorT.a * pow(up, 1.35) * mirrorBand;
          float mB = uMirrorB.a * pow(down, 1.35) * mirrorBand;
          float mTot = mL + mR + mT + mB;
          if (mTot > 0.002) {
            vec3 mCol = (uMirrorL.rgb * mL + uMirrorR.rgb * mR + uMirrorT.rgb * mT + uMirrorB.rgb * mB) / mTot;
            float mA = clamp(mTot * (uDark > 0.5 ? 0.42 : 0.36), 0.0, 0.34);
            premul = mCol * mA + premul * (1.0 - mA);
            alpha = mA + alpha * (1.0 - mA);
          }
        }

        // A6. iOS 26 标志性纯白双对角镜面高光环（135° 左上主天光 + 315° 右下对角回光）+ 极细光学外轮廓
        if (uDark > 0.5) {
          float specA = clamp(rimSoft * 0.34 + (1.0 - smoothstep(0.0, rimW * 1.05, abs(dist + rimW * 0.48))) * (0.09 + 0.28 * diagPeak), 0.0, 0.62);
          vec3 specCol = vec3(0.96, 0.98, 1.0);
          premul = specCol * specA + premul * (1.0 - specA);
          alpha = specA + alpha * (1.0 - specA);
        } else {
          // 亮色：极细微冷灰折射外沿（让无色透明玻璃在浅底上轮廓清晰）+ 锐利纯白双对角镜面高光
          float outerLipA = (1.0 - smoothstep(0.0, rimW * 1.15, abs(dist + rimW * 0.38))) * (0.08 + 0.11 * down + 0.06 * (left + right) * 0.5) * (1.0 - arcTL * 0.58);
          vec3 lipCol = vec3(0.22, 0.26, 0.34);
          premul = lipCol * outerLipA + premul * (1.0 - outerLipA);
          alpha = outerLipA + alpha * (1.0 - outerLipA);

          float specA = clamp(rimSoft * 0.78 + (1.0 - smoothstep(0.0, rimW * 1.12, abs(dist + rimW * 1.15))) * (0.20 + 0.56 * diagPeak), 0.0, 0.90);
          premul = vec3(1.0) * specA + premul * (1.0 - specA);
          alpha = specA + alpha * (1.0 - specA);
        }

        // A7. 按压/悬停交互光斑（在无色玻璃表面流动的透明高光）
        if (uPressGlow > 0.002 || uPressLight > 0.002) {
          float maxSide = max(uHalf.x, uHalf.y) * uUnit;
          float rPress = length(relPx - uPressPos);
          float lightRad = clamp(maxSide * 0.95, 36.0, 170.0);
          float spotA = exp(-pow(rPress / lightRad, 2.0)) * (uPressLight * 0.26 + uPressGlow * 0.16);
          spotA = clamp(spotA, 0.0, 0.38);
          premul = vec3(1.0) * spotA + premul * (1.0 - spotA);
          alpha = spotA + alpha * (1.0 - spotA);
        }

        // 柔和浮动投影仅落在透明玻璃外侧（内部衰减 86%，杜绝透明按钮中央发暗发脏）
        float outsideShadow = shadowA * (1.0 - shapeA * 0.86);
        vec3 finalPremul = clamp(premul, 0.0, 1.0) * shapeA;
        float finalA = clamp(alpha, 0.0, 1.0) * shapeA;
        vec3 outRgb = finalPremul + uShadowColor * outsideShadow * (1.0 - finalA);
        float outA = finalA + outsideShadow * (1.0 - finalA);
        outColor = vec4(outRgb, clamp(outA, 0.0, 1.0));
        return;
      }

      // ── 分支 B：有色组件（柔和自然的液态玻璃，减弱夸大反光/色散，保留温润通透色彩） ──
      float radialNorm = clamp(length(local / max(uHalf, vec2(1.0))), 0.0, 1.0);
      vec3 frostCol = mix(uFrostCenter, uFrostEdge, smoothstep(0.18, 1.0, radialNorm));
      float centerKeep = mix(1.0, 0.48, bendEdge);
      glass = mix(glass, frostCol, clamp(uFrost * centerKeep * (uDark > 0.5 ? 0.50 : 0.60), 0.0, 0.82));

      float isJewel = smoothstep(0.62, 0.82, uTintAlpha);
      if (uTintAlpha > 0.001) {
        vec2 nPosT = local / max(uHalf, vec2(1.0));
        float coreDepth = smoothstep(0.0, 0.78, depthNorm);
        vec3 deepCore = uTintColor * mix(0.98, uDark > 0.5 ? 0.94 : 0.96, isJewel);
        vec3 brightRimCol = mix(uTintColor, mix(uTintColor, vec3(0.70, 0.88, 1.0), 0.32), mix(0.16, 0.30, isJewel));
        vec3 tintedBody = mix(brightRimCol, deepCore, coreDepth * mix(0.55, 0.72, isJewel));
        float domeTop = smoothstep(0.45, -0.95, nPosT.y);
        float bottomCaustic = smoothstep(0.25, 0.96, nPosT.y) * (0.40 + 0.60 * bendEdge);
        tintedBody += mix(uTintColor, vec3(0.88, 0.95, 1.0), 0.45) * domeTop * mix(0.08, 0.07, isJewel);
        tintedBody += mix(uTintColor, vec3(0.55, 0.88, 1.0), 0.40) * bottomCaustic * mix(0.06, 0.08, isJewel);
        float tintMix = clamp(uTintAlpha * mix(mix(0.84, 0.95, isJewel), 1.0, coreDepth), 0.0, 0.97);
        glass = mix(glass, tintedBody, tintMix);
      }

      // 轻微柔和的顶部天光与内倒角
      if (uDark > 0.5) {
        glass += vec3(0.92, 0.96, 1.0) * topBand * mix(0.12, 0.07, isJewel);
        glass *= clamp(1.0 - innerShade * mix(0.22, 0.14, isJewel), 0.82, 1.0);
      } else {
        vec3 skyTarget = mix(vec3(1.0), mix(uTintColor, vec3(0.86, 0.94, 1.0), 0.55), isJewel);
        glass = mix(glass, skyTarget, clamp(topBand * mix(0.20, 0.09, isJewel), 0.0, 0.24));
        vec3 meniscusDark = mix(vec3(0.84, 0.87, 0.91), uTintColor * 0.78, uTintAlpha * 0.85);
        glass = mix(glass, glass * meniscusDark, clamp(innerShade * mix(0.22, 0.14, isJewel), 0.0, 0.16));
      }

      // 克制自然的有色玻璃边缘高光（不再耀眼塑料感）
      vec3 jewelSpecTint = mix(uTintColor, vec3(0.88, 0.95, 1.0), 0.58);
      if (uDark > 0.5) {
        vec3 specCol = mix(vec3(0.95, 0.97, 1.0), jewelSpecTint, isJewel);
        glass += specCol * rimSoft * mix(0.20, 0.17, isJewel);
        float darkCrisp = (1.0 - smoothstep(0.0, rimW * 1.05, abs(dist + rimW * 0.48))) * (0.04 + 0.11 * diagPeak);
        glass += specCol * darkCrisp;
      } else {
        vec3 specCol = mix(vec3(1.0), jewelSpecTint, isJewel);
        glass = mix(glass, specCol, clamp(rimSoft * mix(0.46, 0.26, isJewel), 0.0, mix(0.54, 0.32, isJewel)));
        float outerLip = (1.0 - smoothstep(0.0, rimW * 1.15, abs(dist + rimW * 0.40))) * (0.05 + 0.07 * down);
        vec3 lipCol = mix(vec3(0.46, 0.50, 0.58), uTintColor * 0.62, uTintAlpha * 0.88);
        glass = mix(glass, lipCol, outerLip * (1.0 - arcTL * 0.55) * mix(0.75, 0.35, isJewel));
      }

      // 极克制底部焦散
      float caustic = smoothstep(0.48, 0.98, depthNorm) * down * uCaustic;
      vec3 causticCol = isJewel > 0.5 ? mix(uTintColor, vec3(0.80, 0.96, 1.0), 0.50) : vec3(1.0, 0.95, 0.90);
      glass += causticCol * caustic * (uDark > 0.5 ? 0.30 : 0.24);

      // 按压内部发光 GLOW + 触点光晕 LIGHT
      if (uPressGlow > 0.002 || uPressLight > 0.002) {
        float maxSide = max(uHalf.x, uHalf.y) * uUnit;
        float rPress = length(relPx - uPressPos);
        float glowReach = exp(-pow(rPress / max(maxSide * 1.45, 42.0), 2.0));
        float gAmt = uPressGlow * glowReach * 1.35;
        if (gAmt > 0.001) {
          float gL = max(dot(glass, vec3(0.2126, 0.7152, 0.0722)), 0.05);
          float boosted = pow(gL, 1.0 / (1.0 + gAmt));
          glass *= clamp(boosted / gL, 1.0, 1.65);
          glass += vec3(0.95, 0.98, 1.0) * gAmt * (uDark > 0.5 ? 0.10 : 0.07);
        }
        float lightRad = clamp(maxSide * 0.95, 36.0, 170.0);
        float spot = exp(-pow(rPress / lightRad, 2.0)) * uPressLight * (uDark > 0.5 ? 0.20 : 0.26);
        glass = mix(glass, vec3(1.0), clamp(spot, 0.0, 0.34));
      }

      glass = clamp(glass, 0.0, 1.0);

      // 有色玻璃支持自然半透明（浅语义标签透出底层背景，主按钮保高饱和质感）
      float bodyA = clamp(uBodyOpacity + rimSoft * 0.16 * (1.0 - uBodyOpacity), 0.0, 1.0);
      float glassA = bodyA * shapeA;
      float outsideShadow = shadowA * (1.0 - shapeA * (1.0 - bodyA * 0.12));
      vec3 outRgb = glass * glassA + uShadowColor * outsideShadow * (1.0 - glassA);
      float outA = glassA + outsideShadow * (1.0 - glassA);
      outColor = vec4(outRgb, clamp(outA, 0.0, 1.0));
    }`;

  const glCore = (() => {
    let canvas = null;
    let gl = null;
    let prog = null;
    let locs = {};
    let quad = null;
    let envTex = null;
    let envTheme = null;
    let supported = null;

    function compile(type, src) {
      const sh = gl.createShader(type);
      gl.shaderSource(sh, src);
      gl.compileShader(sh);
      if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
        console.warn('[LoomGlass] shader error:', gl.getShaderInfoLog(sh));
        gl.deleteShader(sh);
        return null;
      }
      return sh;
    }

    function init() {
      if (supported !== null) return supported;
      try {
        canvas = document.createElement('canvas');
        canvas.width = 512;
        canvas.height = 256;
        gl = canvas.getContext('webgl2', {
          alpha: true,
          premultipliedAlpha: true,
          antialias: false,
          depth: false,
          stencil: false,
          preserveDrawingBuffer: true,
        });
        if (!gl) { supported = false; return false; }
        const vs = compile(gl.VERTEX_SHADER, VERT_SRC);
        const fs = compile(gl.FRAGMENT_SHADER, FRAG_SRC);
        if (!vs || !fs) { supported = false; return false; }
        prog = gl.createProgram();
        gl.attachShader(prog, vs);
        gl.attachShader(prog, fs);
        gl.bindAttribLocation(prog, 0, 'aPos');
        gl.linkProgram(prog);
        if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
          supported = false;
          return false;
        }
        quad = gl.createBuffer();
        gl.bindBuffer(gl.ARRAY_BUFFER, quad);
        gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);

        const names = [
          'uBack', 'uCanvasPx', 'uDpr', 'uCenter', 'uHalf', 'uRadius', 'uUnit',
          'uUvOrigin', 'uUvSize', 'uDark', 'uBevel', 'uRefract', 'uEdgeBand',
          'uBendCurve', 'uMag', 'uDisp', 'uBlurCenter', 'uBlurEdge', 'uFrost',
          'uFrostCenter', 'uFrostEdge', 'uVivid', 'uTopRefl', 'uInner', 'uRim',
          'uCaustic', 'uLightDir', 'uLightMix', 'uTintColor', 'uTintAlpha',
          'uClearGlass', 'uBodyOpacity', 'uBackAlpha',
          'uPressPos', 'uPressGlow', 'uPressLight', 'uShadow', 'uShadowSoft',
          'uShadowOffset', 'uShadowColor', 'uMirrorL', 'uMirrorR', 'uMirrorT', 'uMirrorB',
        ];
        names.forEach(n => { locs[n] = gl.getUniformLocation(prog, n); });
        supported = true;
        rebuildEnvTexture();
      } catch (err) {
        console.warn('[LoomGlass] WebGL2 init failed:', err);
        supported = false;
      }
      return supported;
    }

    function createMipTexture(sourceCanvas) {
      const tex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, sourceCanvas);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.generateMipmap(gl.TEXTURE_2D);
      return tex;
    }

    function updateMipTexture(tex, sourceCanvas) {
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, sourceCanvas);
      gl.generateMipmap(gl.TEXTURE_2D);
    }

    // 合成与页面环境氛围匹配的 512×512 环境光场纹理（供普通按钮与状态栏做真实边缘折射采样）
    function rebuildEnvTexture() {
      if (!gl) return;
      const dark = isDark();
      if (envTex && envTheme === dark) return;
      envTheme = dark;
      const c = document.createElement('canvas');
      c.width = 512;
      c.height = 512;
      const ctx = c.getContext('2d');

      if (dark) {
        // 烟熏黑曜石工作室环境光场：柔和克制，避免暗色清澈胶囊过灰过亮
        const bg = ctx.createLinearGradient(0, 0, 0, 512);
        bg.addColorStop(0.00, '#262b38');
        bg.addColorStop(0.28, '#181c26');
        bg.addColorStop(0.58, '#10131a');
        bg.addColorStop(0.84, '#191e2a');
        bg.addColorStop(1.00, '#232937');
        ctx.fillStyle = bg;
        ctx.fillRect(0, 0, 512, 512);

        const blobs = [
          [256, 40, 240, 'rgba(255, 255, 255, 0.16)'],
          [92, 160, 185, 'rgba(180, 202, 245, 0.10)'],
          [420, 160, 185, 'rgba(182, 205, 245, 0.10)'],
          [256, 455, 210, 'rgba(190, 208, 242, 0.10)'],
        ];
        blobs.forEach(([x, y, r, col]) => {
          const g = ctx.createRadialGradient(x, y, 0, x, y, r);
          g.addColorStop(0, col);
          g.addColorStop(1, 'rgba(0,0,0,0)');
          ctx.fillStyle = g;
          ctx.fillRect(0, 0, 512, 512);
        });
      } else {
        // 高调通透纯白影棚环境光场：中心绝对干净透亮，仅在底部边缘形成柔和光学明暗（杜绝宽胶囊中间灰带）
        const bg = ctx.createLinearGradient(0, 0, 0, 512);
        bg.addColorStop(0.00, '#ffffff');
        bg.addColorStop(0.36, '#fbfcfd');
        bg.addColorStop(0.70, '#f3f5f9');
        bg.addColorStop(0.88, '#e8ecf4');
        bg.addColorStop(1.00, '#ffffff');
        ctx.fillStyle = bg;
        ctx.fillRect(0, 0, 512, 512);

        const blobs = [
          [256, 38, 260, 'rgba(255, 255, 255, 0.96)'],
          [72, 220, 175, 'rgba(218, 225, 238, 0.28)'],
          [440, 220, 175, 'rgba(218, 225, 238, 0.28)'],
          [256, 468, 220, 'rgba(255, 255, 255, 0.88)'],
        ];
        blobs.forEach(([x, y, r, col]) => {
          const g = ctx.createRadialGradient(x, y, 0, x, y, r);
          g.addColorStop(0, col);
          g.addColorStop(1, 'rgba(255,255,255,0)');
          ctx.fillStyle = g;
          ctx.fillRect(0, 0, 512, 512);
        });
      }

      if (!envTex) envTex = createMipTexture(c);
      else updateMipTexture(envTex, c);
    }

    function renderTo(targetCanvas, targetCtx, pw, ph, dpr, params) {
      if (!init()) return false;
      if (envTheme !== isDark()) rebuildEnvTexture();

      if (canvas.width < pw || canvas.height < ph) {
        canvas.width = Math.max(canvas.width, pw);
        canvas.height = Math.max(canvas.height, ph);
      }

      gl.viewport(0, 0, pw, ph);
      gl.disable(gl.BLEND);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.useProgram(prog);

      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, params.backTex || envTex);
      gl.uniform1i(locs.uBack, 0);

      gl.uniform2f(locs.uCanvasPx, pw, ph);
      gl.uniform1f(locs.uDpr, dpr);
      gl.uniform2f(locs.uCenter, params.cx, params.cy);
      gl.uniform2f(locs.uHalf, params.halfW, params.halfH);
      gl.uniform1f(locs.uRadius, params.radius);
      gl.uniform1f(locs.uUnit, params.unit);
      gl.uniform2f(locs.uUvOrigin, params.uvOx, params.uvOy);
      gl.uniform2f(locs.uUvSize, params.uvW, params.uvH);
      gl.uniform1f(locs.uDark, isDark() ? 1.0 : 0.0);

      gl.uniform1f(locs.uBevel, params.bevel);
      gl.uniform1f(locs.uRefract, params.refract);
      gl.uniform1f(locs.uEdgeBand, params.edgeBand);
      gl.uniform1f(locs.uBendCurve, params.bendCurve);
      gl.uniform1f(locs.uMag, params.mag);
      gl.uniform1f(locs.uDisp, params.disp);
      gl.uniform1f(locs.uBlurCenter, params.blurCenter);
      gl.uniform1f(locs.uBlurEdge, params.blurEdge);
      gl.uniform1f(locs.uFrost, params.frost);
      gl.uniform3fv(locs.uFrostCenter, params.frostCenter);
      gl.uniform3fv(locs.uFrostEdge, params.frostEdge);
      gl.uniform1f(locs.uVivid, params.vivid);
      gl.uniform1f(locs.uTopRefl, params.topRefl);
      gl.uniform1f(locs.uInner, params.inner);
      gl.uniform1f(locs.uRim, params.rim);
      gl.uniform1f(locs.uCaustic, params.caustic);
      gl.uniform2f(locs.uLightDir, params.lightX, params.lightY);
      gl.uniform1f(locs.uLightMix, params.lightMix);

      gl.uniform3fv(locs.uTintColor, params.tintColor);
      gl.uniform1f(locs.uTintAlpha, params.tintAlpha);
      gl.uniform1f(locs.uClearGlass, params.clearGlass ? 1.0 : 0.0);
      gl.uniform1f(locs.uBodyOpacity, params.bodyOpacity ?? 1.0);
      gl.uniform1f(locs.uBackAlpha, params.backAlpha ? 1.0 : 0.0);

      gl.uniform2f(locs.uPressPos, params.pressX, params.pressY);
      gl.uniform1f(locs.uPressGlow, params.pressGlow);
      gl.uniform1f(locs.uPressLight, params.pressLight);

      gl.uniform1f(locs.uShadow, params.shadow);
      gl.uniform1f(locs.uShadowSoft, params.shadowSoft);
      gl.uniform1f(locs.uShadowOffset, params.shadowOffset);
      gl.uniform3fv(locs.uShadowColor, params.shadowColor);
      gl.uniform4fv(locs.uMirrorL, params.mirrorL || [0, 0, 0, 0]);
      gl.uniform4fv(locs.uMirrorR, params.mirrorR || [0, 0, 0, 0]);
      gl.uniform4fv(locs.uMirrorT, params.mirrorT || [0, 0, 0, 0]);
      gl.uniform4fv(locs.uMirrorB, params.mirrorB || [0, 0, 0, 0]);

      gl.bindBuffer(gl.ARRAY_BUFFER, quad);
      gl.enableVertexAttribArray(0);
      gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

      if (targetCanvas.width !== pw || targetCanvas.height !== ph) {
        targetCanvas.width = pw;
        targetCanvas.height = ph;
      }
      targetCtx.clearRect(0, 0, pw, ph);
      // WebGL 缓冲区原点在左下，从 (0, canvas.height - ph) 精准拷贝到目标 2D 画布
      targetCtx.drawImage(canvas, 0, canvas.height - ph, pw, ph, 0, 0, pw, ph);
      return true;
    }

    return { init, renderTo, rebuildEnvTexture, createMipTexture, updateMipTexture, get ok() { return init(); } };
  })();

  // =========================================================================
  // 2. 光学配色工具（完全对齐 liquidglass.onemorethink.dev tokens.ts）
  // =========================================================================
  function getGlassColors(el) {
    const dark = isDark();
    const cl = el.classList;
    const isPrimary = cl.contains('primary') || cl.contains('is-done')
      || (cl.contains('h-connect-btn') && el.closest('.harness-row.connected'))
      || (cl.contains('model-chip') && cl.contains('active'));
    const isDoneBtn = cl.contains('is-done');
    const isActive = cl.contains('active') || cl.contains('connected') || cl.contains('accent-chip')
      || cl.contains('accent') || cl.contains('is-analyzing') || el.getAttribute('aria-pressed') === 'true'
      || el.getAttribute('aria-expanded') === 'true' && cl.contains('dock-pill');
    const isOk = cl.contains('ok') || cl.contains('done') || cl.contains('is-done');
    const isWarn = cl.contains('warn');
    const isDanger = cl.contains('danger') || cl.contains('blocked');

    const frostCenter = dark ? [0.155, 0.165, 0.190] : [0.992, 0.994, 0.998];
    const frostEdge   = dark ? [0.100, 0.108, 0.128] : [0.925, 0.935, 0.955];
    let tintColor = [0, 0, 0];
    let tintAlpha = 0.0;
    let bodyOpacity = 1.0;
    let isColored = false;
    let shadowColor = dark ? [0.0, 0.0, 0.0] : [0.05, 0.07, 0.14];
    let shadow = dark ? 0.24 : 0.095;

    if (isDoneBtn) {
      tintColor = [0.06, 0.62, 0.41];
      tintAlpha = 0.88;
      bodyOpacity = dark ? 0.88 : 0.90;
      isColored = true;
      shadowColor = [0.04, 0.42, 0.26];
      shadow = dark ? 0.24 : 0.13;
    } else if (isPrimary) {
      tintColor = dark ? [0.11, 0.44, 0.98] : [0.09, 0.39, 0.96];
      tintAlpha = dark ? 0.86 : 0.88;
      bodyOpacity = dark ? 0.88 : 0.90;
      isColored = true;
      shadowColor = [0.07, 0.30, 0.86];
      shadow = dark ? 0.24 : 0.135;
    } else if (isDanger) {
      tintColor = dark ? [0.92, 0.28, 0.34] : [0.92, 0.24, 0.28];
      tintAlpha = dark ? 0.72 : 0.76;
      bodyOpacity = dark ? 0.26 : 0.17;
      isColored = true;
      shadowColor = dark ? [0.46, 0.10, 0.16] : [0.64, 0.18, 0.22];
      shadow = dark ? 0.16 : 0.07;
    } else if (isWarn) {
      tintColor = dark ? [0.94, 0.66, 0.16] : [0.90, 0.56, 0.08];
      tintAlpha = dark ? 0.72 : 0.76;
      bodyOpacity = dark ? 0.25 : 0.18;
      isColored = true;
      shadowColor = dark ? [0.44, 0.30, 0.05] : [0.60, 0.40, 0.08];
      shadow = dark ? 0.16 : 0.07;
    } else if (isOk) {
      tintColor = dark ? [0.12, 0.74, 0.48] : [0.09, 0.64, 0.36];
      tintAlpha = dark ? 0.72 : 0.76;
      bodyOpacity = dark ? 0.24 : 0.16;
      isColored = true;
      shadowColor = dark ? [0.05, 0.36, 0.22] : [0.10, 0.46, 0.28];
      shadow = dark ? 0.16 : 0.07;
    } else if (isActive) {
      tintColor = dark ? [0.24, 0.50, 0.98] : [0.14, 0.42, 0.94];
      tintAlpha = dark ? 0.72 : 0.76;
      bodyOpacity = dark ? 0.28 : 0.17;
      isColored = true;
      shadowColor = dark ? [0.08, 0.22, 0.68] : [0.10, 0.30, 0.80];
      shadow = dark ? 0.18 : 0.08;
    }

    return { frostCenter, frostEdge, tintColor, tintAlpha, bodyOpacity, isColored, shadowColor, shadow, isPrimary };
  }

  // 邻近彩色控件镜像采样（复刻 liquidglass.onemorethink.dev MIRROR：邻近蓝色/红色/绿色按钮自然映入清晰玻璃边缘）
  function computeNeighborMirrors(el, r) {
    const mL = [0, 0, 0, 0];
    const mR = [0, 0, 0, 0];
    const mT = [0, 0, 0, 0];
    const mB = [0, 0, 0, 0];
    const apply = (slot, col, str) => {
      if (str > slot[3]) {
        slot[0] = col[0]; slot[1] = col[1]; slot[2] = col[2]; slot[3] = str;
      }
    };
    const cy = r.top + r.height * 0.5;
    const cx = r.left + r.width * 0.5;

    hosts.forEach(other => {
      if (other.el === el || !other.visible || !other.lastRect) return;
      const oc = getGlassColors(other.el);
      let tint = oc.tintColor;
      let baseStr = oc.isPrimary ? 0.54 : (oc.tintAlpha >= 0.26 ? 0.32 : 0);
      if (baseStr <= 0 && other.el.id === 'btn-open-brain') {
        tint = [0.24, 0.58, 1.0];
        baseStr = 0.34;
      }
      if (baseStr <= 0) return;

      const or = other.lastRect;
      const ocy = or.top + or.height * 0.5;
      const ocx = or.left + or.width * 0.5;
      const vOverlap = Math.min(r.bottom, or.bottom) - Math.max(r.top, or.top);
      const hOverlap = Math.min(r.right, or.right) - Math.max(r.left, or.left);

      if (vOverlap > 4) {
        const gapR = or.left - r.right;
        if (gapR >= -6 && gapR < 92) {
          apply(mR, tint, baseStr * (1 - Math.max(0, gapR) / 92));
        }
        const gapL = r.left - or.right;
        if (gapL >= -6 && gapL < 92) {
          apply(mL, tint, baseStr * (1 - Math.max(0, gapL) / 92));
        }
      } else if (hOverlap > 8) {
        const gapB = or.top - r.bottom;
        if (gapB >= -6 && gapB < 56) {
          apply(mB, tint, baseStr * 0.85 * (1 - Math.max(0, gapB) / 56));
        }
        const gapT = r.top - or.bottom;
        if (gapT >= -6 && gapT < 56) {
          apply(mT, tint, baseStr * 0.85 * (1 - Math.max(0, gapT) / 56));
        }
      } else if (Math.abs(ocx - cx) < 120 && Math.abs(ocy - cy) < 60) {
        // 轻微斜向余光
        const dx = ocx - cx;
        if (dx > 0) apply(mR, tint, baseStr * 0.35);
        else apply(mL, tint, baseStr * 0.35);
      }
    });

    return { mL, mR, mT, mB };
  }

  // =========================================================================
  // 3. 通用液态玻璃按钮与状态栏控制器（[data-lg-host]）
  // =========================================================================
  const hosts = new Set();
  const hostMap = new WeakMap();

  const AUTO_SELECTOR = [
    '.btn',
    '.dock-pill',
    '.brain-pill',
    '.icon-pill',
    '.island',
    '.kpi-strip.compact-kpi',
    '.preset-chip',
    '.style-suggest-bar',
    '.export-badge',
    '.fact-chip',
    '.p-node',
    '.pill-opt',
    '.metal-badge',
    '.info-orb',
    '.quick-toggle',
    '.sim-chip',
    '.choice-btn',
    '.h-connect-btn',
    '.model-chip',
    '.batch-actions',
    '.step-orb-badge',
    '.ai-think-phase',
    '.ai-think-timer',
    '.tag',
  ].join(', ');

  const STATIC_STATUS_SEL = '.island, .kpi-strip, .export-badge, .fact-chip, .style-suggest-bar, .metal-badge, .tag, .batch-actions, .step-orb-badge, .ai-think-phase, .ai-think-timer';

  function attachHost(el) {
    if (!el || hostMap.has(el) || !glCore.ok) return null;
    if (el.closest('.seg-tabs') || el.classList.contains('btn-link')) return null;

    el.setAttribute('data-lg-host', '');
    const interactive = !el.matches(STATIC_STATUS_SEL);

    const canvas = document.createElement('canvas');
    canvas.className = 'lg-canvas';
    canvas.setAttribute('aria-hidden', 'true');
    el.prepend(canvas);
    const ctx = canvas.getContext('2d');

    const inst = {
      el,
      canvas,
      ctx,
      interactive,
      visible: true,
      dirty: true,
      lastRect: null,
      hovered: false,
      pressed: false,
      pressX: 0,
      pressY: 0,
      dragStartX: 0,
      dragStartY: 0,
      pullTargetX: 0,
      pullTargetY: 0,
      sx: { x: 1, v: 0 },
      sy: { x: 1, v: 0 },
      pressS: { x: 0, v: 0 },
      pullX: { x: 0, v: 0 },
      pullY: { x: 0, v: 0 },
      glowVal: 0,
      lightVal: 0,
      classSig: '',
      render(dt) {
        if (!el.isConnected) {
          hosts.delete(inst);
          return;
        }
        if (el.offsetParent === null) return;

        const r = el.getBoundingClientRect();
        if (r.width < 4 || r.height < 4) return;
        inst.lastRect = r;

        // 检测画布是否被业务代码 .textContent 覆写移除，若移除则瞬间无感恢复
        if (canvas.parentNode !== el) {
          el.prepend(canvas);
          inst.dirty = true;
        }

        // 检测类名/状态变化（如 active / primary / is-done / aria-pressed）
        const sig = el.className + '|' + el.getAttribute('aria-pressed') + '|' + el.getAttribute('aria-expanded') + '|' + Math.round(r.width) + 'x' + Math.round(r.height);
        if (sig !== inst.classSig) {
          inst.classSig = sig;
          inst.dirty = true;
        }

        // 驱动异相悬停微颤 + 按压膨胀 + 橡皮筋拉伸弹簧
        const targetHover = (inst.interactive && inst.hovered && !el.disabled) ? 1 : 0;
        const targetPress = (inst.interactive && inst.pressed && !el.disabled) ? 1 : 0;
        const targetScaleX = 1 + targetHover * 0.036 + targetPress * 0.048;
        const targetScaleY = 1 + targetHover * 0.036 + targetPress * 0.048;

        let moving = false;
        moving = stepSpring(inst.sx, targetScaleX, SPRINGS.hoverX, dt) || moving;
        moving = stepSpring(inst.sy, targetScaleY, SPRINGS.hoverY, dt) || moving;
        moving = stepSpring(inst.pressS, targetPress, SPRINGS.press, dt) || moving;
        moving = stepSpring(inst.pullX, inst.pullTargetX, SPRINGS.pull, dt) || moving;
        moving = stepSpring(inst.pullY, inst.pullTargetY, SPRINGS.pull, dt) || moving;

        // GLOW 与 LIGHT 按压亮度包络（riseSpeed: 60 / fadeSpeed: 5.5）
        const glowTarget = targetPress ? 1 : 0;
        const lightTarget = targetPress ? 1 : (targetHover ? 0.35 : 0);
        const gRate = glowTarget > inst.glowVal ? 26 : 5.5;
        const lRate = lightTarget > inst.lightVal ? 18 : 6.0;
        const prevG = inst.glowVal, prevL = inst.lightVal;
        inst.glowVal += (glowTarget - inst.glowVal) * Math.min(1, gRate * dt);
        inst.lightVal += (lightTarget - inst.lightVal) * Math.min(1, lRate * dt);
        if (Math.abs(inst.glowVal - glowTarget) > 0.004 || Math.abs(inst.lightVal - lightTarget) > 0.004 || Math.abs(prevG - inst.glowVal) > 0.001 || Math.abs(prevL - inst.lightVal) > 0.001) {
          moving = true;
        } else {
          inst.glowVal = glowTarget;
          inst.lightVal = lightTarget;
        }

        if (!inst.dirty && !moving) return;
        inst.dirty = moving;

        const dpr = Math.min(2, window.devicePixelRatio || 1);
        const cw = Math.ceil(r.width + PAD * 2);
        const ch = Math.ceil(r.height + PAD * 2);
        const pw = Math.round(cw * dpr);
        const ph = Math.round(ch * dpr);

        const cs = inst._cssRadius && inst._lastW === Math.round(r.width) && inst._lastH === Math.round(r.height)
          ? null
          : getComputedStyle(el);
        if (cs) {
          inst._cssRadius = parseFloat(cs.borderTopLeftRadius) || Math.min(r.width, r.height) * 0.5;
          inst._lastW = Math.round(r.width);
          inst._lastH = Math.round(r.height);
        }
        const cssRadius = inst._cssRadius || Math.min(r.width, r.height) * 0.5;
        const unit = Math.max(0.24, r.height / 120.0);

        // 体积守恒橡皮筋拉伸形变
        const pullMag = Math.hypot(inst.pullX.x, inst.pullY.x);
        const stretchX = 1 + Math.abs(inst.pullX.x) / Math.max(r.width, 32) * 0.45 - Math.abs(inst.pullY.x) / Math.max(r.height, 24) * 0.14;
        const stretchY = 1 + Math.abs(inst.pullY.x) / Math.max(r.height, 24) * 0.45 - Math.abs(inst.pullX.x) / Math.max(r.width, 32) * 0.14;

        const effW = r.width * inst.sx.x * clamp(stretchX, 0.88, 1.16);
        const effH = r.height * inst.sy.x * clamp(stretchY, 0.88, 1.16);

        // 指针相对方向（工作室 Fresnel 边缘高光跟随）
        const cxScreen = r.left + r.width * 0.5;
        const cyScreen = r.top + r.height * 0.5;
        const pdx = state.pointerX - cxScreen;
        const pdy = state.pointerY - cyScreen;
        const pdist = Math.hypot(pdx, pdy) || 1;
        const lightMix = state.reducedMotion ? 0 : clamp(1 - pdist / 360, 0, 1);

        const colors = getGlassColors(el);
        const pAmt = clamp(inst.pressS.x, 0, 1.15);
        const isSmall = r.height <= 28;
        const isClear = !colors.isColored;
        const baseFrost = isClear ? 0.02 : (colors.isPrimary ? 0.02 : 0.06);
        const frost = clamp(lerp(baseFrost, 0.01, pAmt), 0.01, 0.65);

        const vw = Math.max(window.innerWidth, 1);
        const uvOx = clamp(0.10 + (r.left / vw) * 0.22, 0.06, 0.34);
        const uvOy = 0.08;
        const uvW = 0.58;
        const uvH = 0.84;

        // 轻量邻近彩色元素边缘镜像（仅对无色透明玻璃启用；导航滑行期间延后计算保 120fps）
        const nowMs = performance.now();
        if (isClear && !state.tabSliding && (!inst._mirrors || nowMs - (inst._mirrorAt || 0) > 480)) {
          inst._mirrors = computeNeighborMirrors(el, r);
          inst._mirrorAt = nowMs;
        }
        const mir = (isClear && inst._mirrors)
          ? inst._mirrors
          : { mL: [0, 0, 0, 0], mR: [0, 0, 0, 0], mT: [0, 0, 0, 0], mB: [0, 0, 0, 0] };

        const shScale = isSmall ? 0.62 : 1.0;
        const ok = glCore.renderTo(canvas, ctx, pw, ph, dpr, {
          backTex: null,
          cx: PAD + r.width * 0.5 + inst.pullX.x,
          cy: PAD + r.height * 0.5 + inst.pullY.x,
          halfW: (effW * 0.5) / unit,
          halfH: (effH * 0.5) / unit,
          radius: Math.min(cssRadius, Math.min(effW, effH) * 0.5) / unit,
          unit,
          uvOx, uvOy, uvW, uvH,
          // 无色透明控件：饱满 iOS 26 原生液态玻璃光学折射与双对角高光；有色控件：柔和克制自然玻璃质感
          bevel: isClear ? lerp(isSmall ? 40 : 50, 62, pAmt) : lerp(isSmall ? 26 : 32, 42, pAmt),
          refract: isClear ? lerp(isSmall ? 34 : 42, 48, pAmt) : lerp(16, 26, pAmt),
          edgeBand: isClear ? 0.38 : 0.30,
          bendCurve: 1.6,
          mag: isClear ? lerp(0.04, 0.11, pAmt) : lerp(0.01, 0.05, pAmt),
          disp: isClear ? lerp(0.14, 0.24, pAmt) : lerp(0.025, 0.08, pAmt),
          blurCenter: 0.35,
          blurEdge: 2.2,
          frost,
          frostCenter: colors.frostCenter,
          frostEdge: colors.frostEdge,
          vivid: isClear ? 1.48 : 1.18,
          topRefl: isClear ? (isDark() ? 0.32 : 0.42) : (isDark() ? 0.12 : 0.15),
          inner: isClear ? (isDark() ? 0.15 : 0.18) : 0.055,
          rim: isClear
            ? lerp(isDark() ? 0.66 : 0.78, 0.96, Math.max(pAmt, targetHover * 0.5))
            : lerp(isDark() ? 0.28 : 0.34, 0.54, Math.max(pAmt, targetHover * 0.5)),
          caustic: isClear ? 0.12 : 0.035,
          lightX: pdx / pdist,
          lightY: pdy / pdist,
          lightMix,
          tintColor: colors.tintColor,
          tintAlpha: colors.tintAlpha,
          clearGlass: isClear,
          bodyOpacity: colors.bodyOpacity,
          backAlpha: false,
          pressX: inst.pressX,
          pressY: inst.pressY,
          pressGlow: inst.glowVal,
          pressLight: inst.lightVal,
          shadow: colors.shadow * shScale * lerp(1.0, 1.22, Math.max(targetHover * 0.5, pAmt)),
          shadowSoft: lerp(isSmall ? 14 : 18, isSmall ? 22 : 28, Math.max(targetHover * 0.4, pAmt)),
          shadowOffset: lerp(isSmall ? 5 : 7, isSmall ? 8 : 13, Math.max(targetHover * 0.4, pAmt)) + pullMag * 0.25,
          shadowColor: colors.shadowColor,
          mirrorL: mir.mL,
          mirrorR: mir.mR,
          mirrorT: mir.mT,
          mirrorB: mir.mB,
        });

        if (ok && !el.hasAttribute('data-lg-ready')) {
          pendingReadyEls.push(el);
        }
        return ok;
      },
    };

    if (interactive) {
      el.addEventListener('pointerenter', e => {
        inst.hovered = true;
        const r = el.getBoundingClientRect();
        inst.pressX = e.clientX - (r.left + r.width * 0.5);
        inst.pressY = e.clientY - (r.top + r.height * 0.5);
        // 触发微弱异相初速，增强液态果冻轻颤触感
        if (!state.reducedMotion) {
          inst.sx.v += 0.42;
          inst.sy.v -= 0.24;
        }
        inst.dirty = true;
      });
      el.addEventListener('pointerleave', () => {
        inst.hovered = false;
        inst.pressed = false;
        inst.pullTargetX = 0;
        inst.pullTargetY = 0;
        inst.dirty = true;
      });
      el.addEventListener('pointerdown', e => {
        if (e.button !== 0 || el.disabled) return;
        inst.pressed = true;
        const r = el.getBoundingClientRect();
        inst.pressX = e.clientX - (r.left + r.width * 0.5);
        inst.pressY = e.clientY - (r.top + r.height * 0.5);
        inst.dragStartX = e.clientX;
        inst.dragStartY = e.clientY;
        inst.dirty = true;
      });
      el.addEventListener('pointermove', e => {
        const r = el.getBoundingClientRect();
        inst.pressX = e.clientX - (r.left + r.width * 0.5);
        inst.pressY = e.clientY - (r.top + r.height * 0.5);
        if (inst.pressed && !state.reducedMotion) {
          const limX = Math.min(9, 3 + r.width * 0.04);
          const limY = Math.min(7, 3 + r.height * 0.06);
          inst.pullTargetX = rubberBand(e.clientX - inst.dragStartX, limX, 0.55);
          inst.pullTargetY = rubberBand(e.clientY - inst.dragStartY, limY, 0.55);
        }
        inst.dirty = true;
      }, { passive: true });
      window.addEventListener('pointerup', () => {
        if (!inst.pressed) return;
        inst.pressed = false;
        inst.pullTargetX = 0;
        inst.pullTargetY = 0;
        if (!state.reducedMotion) {
          // 释放回弹余震（releaseBounce）
          inst.sx.v -= 0.35;
          inst.sy.v += 0.28;
        }
        inst.dirty = true;
      }, { passive: true });
    }

    const io = new IntersectionObserver(entries => {
      inst.visible = entries[0]?.isIntersecting ?? true;
      if (inst.visible) inst.dirty = true;
    }, { rootMargin: '80px' });
    io.observe(el);

    hostMap.set(el, inst);
    hosts.add(inst);
    return inst;
  }

  // =========================================================================
  // 4. 丝滑无撕裂 iOS 26 无色透明液态玻璃滑动导航（GlassTabs）
  //    全程保持无色透明玻璃位于原生清晰文字下方（z-index 零切换、零米色闪屏、零帧内 DOM 测量）
  // =========================================================================
  const glassTabsSet = new Set();

  function createGlassTabs(navEl) {
    if (!navEl || !glCore.ok) return null;

    navEl.classList.add('has-glass-tabs');
    const canvas = document.createElement('canvas');
    canvas.className = 'lg-tabs-canvas';
    canvas.setAttribute('aria-hidden', 'true');
    navEl.appendChild(canvas);
    const ctx = canvas.getContext('2d');

    const inst = {
      navEl,
      canvas,
      ctx,
      visible: true,
      dirty: true,
      sliding: false,
      x: { x: 0, v: 0 },
      w: { x: 0, v: 0 },
      pressS: { x: 0, v: 0 },
      targetX: 0,
      targetW: 0,
      navW: 0,
      navH: 0,
      boxW: 148,
      boxH: 72,
      padY: 3.5,
      pillH: 30,
      pressing: false,
      activeBtn: null,
      initialized: false,
      forceRedraw: true,
      _lastEffW: -1,
      _lastEffH: -1,
      _lastLightX: -99,
      _lastLens: -1,
      _lastDark: null,

      measure(btn) {
        const r = navEl.getBoundingClientRect();
        if (r.width < 10 || r.height < 10) return false;
        inst.navW = r.width;
        inst.navH = r.height;
        const btns = navEl.querySelectorAll('.seg-btn');
        let maxBtnW = 72;
        btns.forEach(b => {
          const bw = b.getBoundingClientRect().width;
          if (bw > maxBtnW) maxBtnW = bw;
        });
        const newBoxW = Math.ceil(Math.max(maxBtnW * 1.24, 96) + PAD * 2);
        const newBoxH = Math.ceil(r.height + PAD * 2);
        if (newBoxW !== inst.boxW || newBoxH !== inst.boxH || !inst.initialized) {
          inst.boxW = newBoxW;
          inst.boxH = newBoxH;
          canvas.style.width = `${newBoxW}px`;
          canvas.style.height = `${newBoxH}px`;
          inst.forceRedraw = true;
        }
        const target = btn || inst.activeBtn || navEl.querySelector('.seg-btn.active') || navEl.querySelector('.seg-btn');
        if (!target) return false;
        const br = target.getBoundingClientRect();
        if (br.width <= 0 || br.height <= 0) return false;
        inst.activeBtn = target;
        inst.padY = br.top - r.top;
        inst.pillH = br.height;
        inst.targetX = (br.left - r.left) + br.width * 0.5;
        inst.targetW = br.width;
        return true;
      },

      moveTo(btn, animate = true) {
        if (!btn) return;
        if (!inst.measure(btn)) return;
        if (!animate || !inst.initialized || state.reducedMotion) {
          inst.x.x = inst.targetX;
          inst.x.v = 0;
          inst.w.x = inst.targetW;
          inst.w.v = 0;
          inst.pressS.x = 0;
          inst.pressS.v = 0;
          inst.initialized = true;
          inst.forceRedraw = true;
        } else {
          // 切换瞬间激起柔和液态膨胀脉冲，全程 GPU translate3d 无撕裂滑行
          inst.pressS.v = Math.min(inst.pressS.v + 4.2, 6.0);
        }
        inst.dirty = true;
      },

      syncSize() {
        const prevW = inst.navW;
        const prevH = inst.navH;
        const target = inst.activeBtn || navEl.querySelector('.seg-btn.active') || navEl.querySelector('.seg-btn');
        if (!target) return;
        const inFlight = inst.initialized && (Math.abs(inst.x.x - inst.targetX) > 0.6 || Math.abs(inst.x.v) > 1.0);
        if (!inst.measure(target)) return;
        // 若正在滑行中且容器尺寸未变，绝不打断弹簧速度与位置，彻底根除切页跳变撕裂！
        if (!inFlight || Math.abs(inst.navW - prevW) > 1.5 || Math.abs(inst.navH - prevH) > 1.5) {
          inst.x.x = inst.targetX;
          inst.x.v = 0;
          inst.w.x = inst.targetW;
          inst.w.v = 0;
          inst.initialized = true;
        }
        inst.forceRedraw = true;
        inst.dirty = true;
      },

      render(dt) {
        if (!navEl.isConnected || navEl.offsetParent === null) {
          inst.sliding = false;
          return;
        }

        if (!inst.initialized || inst.navW < 10 || inst.navH < 10) {
          const active = navEl.querySelector('.seg-btn.active') || navEl.querySelector('.seg-btn');
          if (!active || !inst.measure(active)) return;
          inst.x.x = inst.targetX;
          inst.w.x = inst.targetW;
          inst.initialized = true;
          inst.forceRedraw = true;
        }

        let moving = false;
        moving = stepSpring(inst.x, inst.targetX, SPRINGS.slide, dt) || moving;
        moving = stepSpring(inst.w, inst.targetW, SPRINGS.slide, dt) || moving;
        const speedNorm = clamp(Math.abs(inst.x.v) / 420, 0, 1);
        const lensTarget = inst.pressing ? 0.85 : speedNorm * 0.82;
        moving = stepSpring(inst.pressS, lensTarget, SPRINGS.press, dt) || moving;
        inst.sliding = moving;

        if (!inst.dirty && !moving) return;
        inst.dirty = moving;

        // 1. 纯 GPU 合成层平移紧凑胶囊画布（亚像素硬件 120Hz，绝无跨栏整条清屏撕裂！）
        canvas.style.transform = `translate3d(${(inst.x.x - inst.boxW * 0.5).toFixed(2)}px, 0, 0)`;

        const dpr = Math.min(2, window.devicePixelRatio || 1);
        const lensOpen = clamp(inst.pressS.x, 0, 1.0);
        const stretchW = 1 + speedNorm * 0.11 + lensOpen * 0.05;
        const stretchH = 1 + lensOpen * 0.10 - speedNorm * 0.03;
        const effW = Math.max(24, inst.w.x * stretchW);
        const effH = Math.max(20, inst.pillH * stretchH);
        const lightX = clamp(inst.x.v / 320, -1, 1);
        const dark = isDark();

        // 2. 仅当胶囊尺寸、形变、速度高光或主题变化时重绘紧凑画布（面积缩小 4 倍，单帧 < 0.25ms）
        const needDraw = inst.forceRedraw
          || inst._lastDark !== dark
          || Math.abs(effW - inst._lastEffW) > 0.22
          || Math.abs(effH - inst._lastEffH) > 0.18
          || Math.abs(lightX - inst._lastLightX) > 0.04
          || Math.abs(lensOpen - inst._lastLens) > 0.025;
        if (!needDraw) return;

        inst.forceRedraw = false;
        inst._lastDark = dark;
        inst._lastEffW = effW;
        inst._lastEffH = effH;
        inst._lastLightX = lightX;
        inst._lastLens = lensOpen;

        const pw = Math.round(inst.boxW * dpr);
        const ph = Math.round(inst.boxH * dpr);
        const unit = Math.max(0.24, inst.pillH / 120.0);

        glCore.renderTo(canvas, ctx, pw, ph, dpr, {
          backTex: null,
          cx: inst.boxW * 0.5,
          cy: PAD + inst.padY + inst.pillH * 0.5,
          halfW: (effW * 0.5) / unit,
          halfH: (effH * 0.5) / unit,
          radius: (effH * 0.5) / unit,
          unit,
          uvOx: 0.12, uvOy: 0.08, uvW: 0.58, uvH: 0.84,
          bevel: lerp(46, 58, lensOpen),
          refract: lerp(32, 44, lensOpen),
          edgeBand: 0.38,
          bendCurve: 1.6,
          mag: lerp(0.04, 0.12, lensOpen),
          disp: lerp(0.12, 0.22, lensOpen),
          blurCenter: 0.24,
          blurEdge: 1.9,
          frost: 0.02,
          frostCenter: dark ? [0.23, 0.25, 0.30] : [1.0, 1.0, 1.0],
          frostEdge: dark ? [0.16, 0.18, 0.23] : [0.95, 0.96, 0.99],
          vivid: 1.45,
          topRefl: dark ? 0.30 : 0.42,
          inner: dark ? 0.14 : 0.16,
          rim: lerp(dark ? 0.64 : 0.78, 0.96, lensOpen),
          caustic: 0.10,
          lightX,
          lightY: -0.65,
          lightMix: 0.58,
          tintColor: [0, 0, 0],
          tintAlpha: 0.0,
          clearGlass: true,
          bodyOpacity: 1.0,
          backAlpha: false,
          pressX: 0,
          pressY: 0,
          pressGlow: lensOpen * 0.36,
          pressLight: lensOpen * 0.45,
          shadow: lerp(dark ? 0.22 : 0.085, dark ? 0.32 : 0.15, lensOpen),
          shadowSoft: lerp(16, 24, lensOpen),
          shadowOffset: lerp(6, 11, lensOpen),
          shadowColor: dark ? [0.0, 0.0, 0.0] : [0.06, 0.08, 0.14],
        });
      },
    };

    navEl.addEventListener('pointerdown', e => {
      if (e.target && e.target.closest && e.target.closest('.seg-btn.is-locked')) return;
      inst.pressing = true;
      inst.dirty = true;
    });
    window.addEventListener('pointerup', () => {
      if (!inst.pressing) return;
      inst.pressing = false;
      inst.dirty = true;
    }, { passive: true });

    if (typeof ResizeObserver !== 'undefined') {
      const ro = new ResizeObserver(() => { inst.syncSize(); });
      ro.observe(navEl);
    }

    const io = new IntersectionObserver(entries => {
      inst.visible = entries[0]?.isIntersecting ?? true;
      if (inst.visible) inst.dirty = true;
    }, { rootMargin: '64px' });
    io.observe(navEl);

    glassTabsSet.add(inst);
    return inst;
  }

  // =========================================================================
  // 5. 真实轨道折射液态玻璃滑块（GlassSlider，精准复刻 Brightness Slider 透镜）
  // =========================================================================
  const glassSliders = new Set();

  function createGlassSlider(el, opts = {}) {
    if (!el || !glCore.ok) return null;
    const min = opts.min ?? 15;
    const max = opts.max ?? 95;
    let value = opts.value ?? 55;
    const onChange = opts.onChange || (() => {});

    el.classList.add('has-glass-slider');
    el.innerHTML = '';
    const canvas = document.createElement('canvas');
    canvas.className = 'lg-slider-canvas';
    canvas.setAttribute('aria-hidden', 'true');
    el.appendChild(canvas);
    const ctx = canvas.getContext('2d');

    const backCanvas = document.createElement('canvas');
    const backCtx = backCanvas.getContext('2d');
    let backTex = null;

    const inst = {
      el,
      visible: true,
      dirty: true,
      dragging: false,
      hovered: false,
      pos: { x: (value - min) / (max - min), v: 0 },
      pressS: { x: 0, v: 0 },
      lastNorm: (value - min) / (max - min),
      setValue(v, silent = false) {
        value = clamp(Math.round(v), min, max);
        inst.lastNorm = (value - min) / (max - min);
        el.setAttribute('aria-valuenow', String(value));
        inst.dirty = true;
        if (!silent) onChange(value);
      },
      getValue() { return value; },

      drawTrackArtwork(targetCtx, cw, ch, norm, dark) {
        const padX = 32;
        const trackW = Math.max(40, cw - padX * 2);
        const trackH = 11;
        const trackY = ch * 0.5 - trackH * 0.5;
        const thumbX = padX + trackW * norm;

        // 精细刻度线（透过透镜折射放大）
        const ticks = 35;
        for (let i = 0; i < ticks; i++) {
          const frac = i / (ticks - 1);
          const tx = padX + frac * trackW;
          const dist = Math.abs(tx - thumbX);
          const near = Math.exp(-(dist * dist) / (58 * 58));
          const th = 6 + near * 11;
          targetCtx.fillStyle = frac <= norm
            ? (dark ? 'rgba(91, 140, 255, 0.55)' : 'rgba(50, 145, 255, 0.44)')
            : (dark ? 'rgba(255, 255, 255, 0.15)' : 'rgba(20, 22, 28, 0.14)');
          targetCtx.fillRect(tx - 0.75, ch * 0.5 - 14 - th * 0.45, 1.5, th * 0.45);
          targetCtx.fillRect(tx - 0.75, ch * 0.5 + 14, 1.5, th * 0.45);
        }

        // 凹槽轨道（完全对齐 tokens.ts track）
        targetCtx.fillStyle = dark ? '#34353b' : '#c6c5c9';
        targetCtx.beginPath();
        targetCtx.roundRect(padX, trackY, trackW, trackH, trackH * 0.5);
        targetCtx.fill();

        // 激活蓝色进度条（#3291FF，折射进液态透镜）
        const fillW = Math.max(trackH, trackW * norm);
        const fillG = targetCtx.createLinearGradient(padX, trackY, padX + fillW, trackY);
        fillG.addColorStop(0, '#3291FF');
        fillG.addColorStop(1, dark ? '#5aa6ff' : '#2468eb');
        targetCtx.fillStyle = fillG;
        targetCtx.beginPath();
        targetCtx.roundRect(padX, trackY, fillW, trackH, trackH * 0.5);
        targetCtx.fill();
      },

      paintTrack(cw, ch, dpr, norm) {
        const dark = isDark();
        backCanvas.width = Math.round(cw * dpr);
        backCanvas.height = Math.round(ch * dpr);
        backCtx.setTransform(dpr, 0, 0, dpr, 0, 0);

        // 透明底轨道画布：让无色透明 iOS 26 液态玻璃滑块仅折射轨道与刻度，其余玻璃区域 100% 透出底层背景
        backCtx.clearRect(0, 0, cw, ch);
        inst.drawTrackArtwork(backCtx, cw, ch, norm, dark);

        if (!backTex) backTex = glCore.createMipTexture(backCanvas);
        else glCore.updateMipTexture(backTex, backCanvas);
      },

      render(dt) {
        if (!el.isConnected || el.offsetParent === null) return;
        const r = el.getBoundingClientRect();
        if (r.width < 40) return;

        let moving = false;
        const springCfg = inst.dragging ? SPRINGS.drag : SPRINGS.slide;
        moving = stepSpring(inst.pos, inst.lastNorm, springCfg, dt) || moving;
        const pressTarget = inst.dragging ? 1.0 : (inst.hovered ? 0.55 : 0.0);
        moving = stepSpring(inst.pressS, pressTarget, SPRINGS.press, dt) || moving;

        if (!inst.dirty && !moving) return;
        inst.dirty = moving;

        const dpr = Math.min(2, window.devicePixelRatio || 1);
        const cw = Math.round(r.width);
        const ch = Math.round(r.height || 64);
        const pw = Math.round(cw * dpr);
        const ph = Math.round(ch * dpr);

        const norm = clamp(inst.pos.x, 0, 1);
        inst.paintTrack(cw, ch, dpr, norm);

        const padX = 32;
        const trackW = Math.max(40, cw - padX * 2);
        const cx = padX + trackW * norm;
        const cy = ch * 0.5;

        const p = clamp(inst.pressS.x, 0, 1.1);
        const velStretch = clamp(Math.abs(inst.pos.v) * 0.055, 0, 0.22);
        // 静息即呈现清澈边缘折射透镜，按压/拖拽展开为大尺寸高折射液态玻璃镜片
        const thumbW = lerp(62, 78, p) * (1 + velStretch);
        const thumbH = lerp(34, 42, p) * (1 - velStretch * 0.38);
        const unit = 36 / 120.0;
        const dark = isDark();

        // 1. 在完全透明的主画布上直接绘制轨道与刻度（彻底消除深/浅色卡片底色矩形边界！）
        if (canvas.width !== pw || canvas.height !== ph) {
          canvas.width = pw;
          canvas.height = ph;
        }
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.clearRect(0, 0, pw, ph);
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        inst.drawTrackArtwork(ctx, cw, ch, norm, dark);
        ctx.setTransform(1, 0, 0, 1, 0, 0);

        // 2. 在离屏临时画布渲染 WebGL2 液态透镜，再平滑叠加到轨道之上
        const lensCanvas = inst._lensCanvas || (inst._lensCanvas = document.createElement('canvas'));
        const lensCtx = inst._lensCtx || (inst._lensCtx = lensCanvas.getContext('2d'));

        // iOS 26 原生无色透明液态玻璃滑块：静息与拖拽皆呈澄澈透明水晶透镜，真实折射放大蓝轨与刻度
        glCore.renderTo(lensCanvas, lensCtx, pw, ph, dpr, {
          backTex,
          cx, cy,
          halfW: (thumbW * 0.5) / unit,
          halfH: (thumbH * 0.5) / unit,
          radius: (thumbH * 0.5) / unit,
          unit,
          uvOx: 0, uvOy: 0, uvW: 1, uvH: 1,
          bevel: lerp(50, 62, p),
          refract: lerp(36, 48, p),
          edgeBand: 0.40,
          bendCurve: 1.6,
          mag: lerp(0.08, 0.16, p),
          disp: lerp(0.14, 0.24, p),
          blurCenter: lerp(0.18, 0.04, p),
          blurEdge: 2.0,
          frost: 0.02,
          frostCenter: [1.0, 1.0, 1.0],
          frostEdge: [0.95, 0.96, 0.99],
          vivid: 1.5,
          topRefl: dark ? 0.34 : 0.44,
          inner: dark ? 0.16 : 0.18,
          rim: lerp(dark ? 0.72 : 0.82, 0.96, p),
          caustic: 0.12,
          lightX: clamp(inst.pos.v * 0.25, -1, 1),
          lightY: -0.7,
          lightMix: 0.45,
          tintColor: [0, 0, 0],
          tintAlpha: 0.0,
          clearGlass: true,
          bodyOpacity: 1.0,
          backAlpha: true,
          pressX: 0,
          pressY: 0,
          pressGlow: p * 0.34,
          pressLight: p * 0.42,
          shadow: lerp(dark ? 0.26 : 0.11, dark ? 0.40 : 0.20, p),
          shadowSoft: lerp(18, 30, p),
          shadowOffset: lerp(7, 15, p),
          shadowColor: dark ? [0, 0, 0] : [0.05, 0.08, 0.16],
          mirrorL: [0.196, 0.569, 1.0, norm > 0.08 ? lerp(0.28, 0.44, p) : 0],
          mirrorR: [0, 0, 0, 0],
          mirrorT: [0, 0, 0, 0],
          mirrorB: [0, 0, 0, 0],
        });

        // 挖空透镜轮廓内的原轨道，确保透明玻璃内部只呈现经 WebGL2 真实折射放大的单层蓝轨与刻度（零重影）
        ctx.save();
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.globalCompositeOperation = 'destination-out';
        ctx.beginPath();
        ctx.roundRect(
          cx - thumbW * 0.5 + 0.5,
          cy - thumbH * 0.5 + 0.5,
          Math.max(2, thumbW - 1),
          Math.max(2, thumbH - 1),
          Math.max(2, thumbH * 0.5 - 0.5)
        );
        ctx.fill();
        ctx.restore();

        ctx.drawImage(lensCanvas, 0, 0, pw, ph);
      },
    };

    const updateFromClientX = clientX => {
      const r = el.getBoundingClientRect();
      const padX = 32;
      const trackW = Math.max(40, r.width - padX * 2);
      const norm = clamp((clientX - r.left - padX) / trackW, 0, 1);
      inst.setValue(min + norm * (max - min));
    };

    el.addEventListener('pointerenter', () => { inst.hovered = true; inst.dirty = true; });
    el.addEventListener('pointerleave', () => { inst.hovered = false; inst.dirty = true; });
    el.addEventListener('pointerdown', e => {
      if (e.button !== 0) return;
      inst.dragging = true;
      el.setPointerCapture(e.pointerId);
      updateFromClientX(e.clientX);
    });
    el.addEventListener('pointermove', e => {
      if (!inst.dragging) return;
      updateFromClientX(e.clientX);
    });
    el.addEventListener('pointerup', () => {
      if (!inst.dragging) return;
      inst.dragging = false;
      inst.dirty = true;
    });
    el.addEventListener('pointercancel', () => {
      inst.dragging = false;
      inst.dirty = true;
    });

    const io = new IntersectionObserver(entries => {
      inst.visible = entries[0]?.isIntersecting ?? true;
      if (inst.visible) inst.dirty = true;
    }, { rootMargin: '64px' });
    io.observe(el);

    glassSliders.add(inst);
    return inst;
  }

  // =========================================================================
  // 6. 自动扫描绑定 + 动态节点监听（MutationObserver） + 统一休眠渲染循环
  // =========================================================================
  function scanAndAttach(root = document) {
    if (!glCore.ok) return;
    if (root.matches && root.matches(AUTO_SELECTOR)) attachHost(root);
    if (root.querySelectorAll) {
      root.querySelectorAll(AUTO_SELECTOR).forEach(el => attachHost(el));
    }
  }

  function refreshSubtree(root) {
    if (!root || !glCore.ok) return;
    scanAndAttach(root);
    hosts.forEach(h => {
      if (root === document || root.contains(h.el)) {
        h._mirrors = null;
        h.dirty = true;
      }
    });
    glassSliders.forEach(s => {
      if (root === document || root.contains(s.el)) s.dirty = true;
    });
  }

  function markAllDirty() {
    glCore.rebuildEnvTexture();
    hosts.forEach(h => { h._mirrors = null; h.dirty = true; });
    glassTabsSet.forEach(t => { t.syncSize(); });
    glassSliders.forEach(s => { s.dirty = true; });
  }

  function setTheme(theme) {
    state.theme = theme === 'light' ? 'light' : 'dark';
    markAllDirty();
  }

  function setReducedMotion(on) {
    state.reducedMotion = !!on;
    markAllDirty();
  }

  // 监听动态插入的按钮（以及防止 .textContent 覆写误删画布的瞬间恢复）
  const mo = new MutationObserver(mutations => {
    for (const m of mutations) {
      if (m.type === 'childList') {
        if (m.target && hostMap.has(m.target)) {
          const inst = hostMap.get(m.target);
          if (inst && inst.canvas.parentNode !== m.target) {
            m.target.prepend(inst.canvas);
          }
          if (inst) inst.dirty = true;
        }
        m.addedNodes.forEach(n => {
          if (n.nodeType === 1) scanAndAttach(n);
        });
      } else if (m.type === 'attributes' && m.target && hostMap.has(m.target)) {
        hostMap.get(m.target).dirty = true;
      }
    }
  });

  window.addEventListener('resize', () => markAllDirty(), { passive: true });

  let lastTs = performance.now();
  const pendingReadyEls = [];

  function loop(now) {
    const dt = Math.min((now - lastTs) / 1000, 0.032);
    lastTs = now;
    if (!state.tabHidden && glCore.ok) {
      // 1. 最高优先级：先渲染顶栏 GlassTabs 与 GlassSlider，确保导航滑行每帧 < 0.5ms 零掉帧零撕裂
      let anySliding = false;
      glassTabsSet.forEach(t => {
        if (t.visible) t.render(dt);
        if (t.sliding) anySliding = true;
      });
      state.tabSliding = anySliding;
      glassSliders.forEach(s => { if (s.visible) s.render(dt); });

      // 2. 帧时间预算渲染 hosts：正在交互动画的控件立刻重绘；批量静息控件按帧预算平滑分批（避免切页 90+ 次同步回读卡顿）
      const startMs = performance.now();
      const budgetMs = anySliding ? 2.8 : 7.5;
      const maxStatic = anySliding ? 4 : 14;
      let staticCount = 0;

      for (const h of hosts) {
        if (!h.visible) continue;
        const isActiveMotion = h.hovered || h.pressed
          || Math.abs(h.sx.v) > 0.002 || Math.abs(h.sy.v) > 0.002
          || Math.abs(h.pressS.v) > 0.002 || Math.abs(h.pullX.v) > 0.002 || Math.abs(h.pullY.v) > 0.002
          || h.glowVal > 0.004 || h.lightVal > 0.004;
        if (isActiveMotion) {
          h.render(dt);
        } else if (h.dirty) {
          if (staticCount < maxStatic && (performance.now() - startMs) < budgetMs) {
            if (h.render(dt)) staticCount++;
          }
        }
      }

      // 3. 批量写入 data-lg-ready（与上文所有 getBoundingClientRect 读取完全分离，杜绝 N× 布局抖动）
      if (pendingReadyEls.length) {
        for (let i = 0; i < pendingReadyEls.length; i++) {
          pendingReadyEls[i].setAttribute('data-lg-ready', 'true');
        }
        pendingReadyEls.length = 0;
      }
    }
    requestAnimationFrame(loop);
  }

  function init() {
    if (!glCore.ok) return false;
    scanAndAttach(document);
    mo.observe(document.body, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['class', 'aria-pressed', 'aria-expanded', 'disabled', 'hidden'],
    });
    requestAnimationFrame(loop);
    return true;
  }

  return {
    init,
    attachHost,
    scanAndAttach,
    refreshSubtree,
    createGlassTabs,
    createGlassSlider,
    markAllDirty,
    setTheme,
    setReducedMotion,
    get supported() { return glCore.ok; },
  };
})();
