/* ============================================================
   关卡 Boss · 十只 —— 侧面骨骼 + 姿势表 + 招式表
   写法与 monsters.js 完全一致：POSES 表 → draw(ctx, pose, seed) → build() 预渲染
   画风对齐 link.js / monsters.js：抖线 + 水彩平铺 + 排线阴影，同样的墨线粗细
   朝向 +x（向右），要朝左时由引擎整体镜像
   原点在脚底中心，y 向上为负

   ⚠ 时间单位一律是「秒」（windup / active / recover / cooldown）
   ============================================================ */
(function () {
  "use strict";
  const SKETCH = (window.SKETCH = window.SKETCH || {});
  const ink = SKETCH.ink, rig = SKETCH.rig, C = ink.PALETTE;
  const { joint, capsulePts, shape, stroke, hatch, ellipsePts } = ink;

  /* ---------- 各 Boss 的固有色（同一色系里挑，层层 multiply 之后不发黑） ---------- */
  const K = {
    bokHide: "#7fa661", bokHideD: "#5f8449", bokPig: "#b3cf94",
    lynCoat: "#b0573f", lynCoatD: "#8b4030", lynMane: "#cf7a3c", lynSkin: "#c98a5e",
    molHide: "#dcc48f", molHideD: "#bda571", molFin: "#c9a86a", molMouth: "#5d3a30",
    magRock: "#9d7a6c", magRockD: "#7a5a51", magLava: "#ef7c33", magLavaD: "#c4501f", magVent: "#f7b545",
    iceFur: "#a8c8de", iceFurD: "#7ba3c2", iceWing: "#c3d9e8", iceCrys: "#dcecf6",
    serHide: "#5f9f8d", serHideD: "#41786a", serBelly: "#c6ded2", serFin: "#8fc4b0",
    talRock: "#cdc0a0", talRockD: "#a89a78", talMoss: "#7c9a62", talOre: "#7fd2c2",
    staBone: "#efe3c6", staBoneD: "#cbbb96", staRobe: "#6e4b7c", staRobeD: "#553a60",
    gdnShell: "#cabfa4", gdnShellD: "#a2977b", gdnGlow: "#4fc9c0", gdnDark: "#5c5546",
    gnnSkin: "#63708c", gnnSkinD: "#48536b", gnnHair: "#c25c38", gnnRobe: "#4a4260", gnnGlow: "#8ad0e8",
  };

  /* ---------- 通用零件（与 monsters.js 里同名零件等价，只是这边独立一份） ---------- */

  /** 软体轮廓：椭圆 + 正弦扰动，bias 让上圆下扁 */
  function blobPts(cx, cy, rx, ry, wob, rand, segs, bias) {
    const n = segs || 18;
    const b = bias || 0;
    const pts = [];
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      const r = 1 + Math.sin(a * 2 + wob) * 0.05 + Math.sin(a * 3 - wob * 0.8 + b) * 0.045 + (rand() - 0.5) * 0.022;
      const sq = Math.sin(a) > 0 ? 0.9 : 1;
      pts.push([cx + Math.cos(a) * rx * r, cy + Math.sin(a) * ry * r * sq]);
    }
    return pts;
  }

  /** 沿脊椎线生成宽度渐变的带子（脖子 / 尾巴 / 触手 / 披风） */
  function ribbon(ctx, spine, ws, o) {
    const rand = o.rand;
    const left = [], right = [];
    for (let i = 0; i < spine.length; i++) {
      const p = spine[i];
      const a = spine[Math.max(i - 1, 0)];
      const b = spine[Math.min(i + 1, spine.length - 1)];
      let dx = b[0] - a[0], dy = b[1] - a[1];
      const l = Math.hypot(dx, dy) || 1;
      dx /= l; dy /= l;
      const w = ws[Math.min(i, ws.length - 1)] / 2;
      left.push([p[0] - dy * w, p[1] + dx * w]);
      right.push([p[0] + dy * w, p[1] - dx * w]);
    }
    const poly = left.concat(right.reverse());
    const opt = {
      rand, fill: o.fill, line: o.line || C.ink, width: o.width == null ? 2.3 : o.width,
      jitter: o.jitter == null ? 1.0 : o.jitter,
    };
    if (o.fillAlpha != null) opt.fillAlpha = o.fillAlpha;
    if (o.multiply === false) opt.multiply = false;
    shape(ctx, poly, opt);
    if (o.cap) {
      const t = spine[spine.length - 1], w = ws[ws.length - 1] * 0.5;
      const co = { rand, fill: o.fill, line: o.line || C.ink, width: opt.width, jitter: 0.7 };
      if (o.fillAlpha != null) co.fillAlpha = o.fillAlpha;
      if (o.multiply === false) co.multiply = false;
      shape(ctx, ellipsePts(t[0], t[1], w, w, 9), co);
    }
    return poly;
  }

  /** 卡通眼：眼白 + 瞳孔 + 高光；closed = "x" / "squint" / true */
  function eyeBall(ctx, o) {
    const rand = o.rand, w = o.w, h = o.h;
    if (o.closed === "x") {
      const r = w * 0.3;
      stroke(ctx, [[o.x - r, o.y - r], [o.x + r, o.y + r]], { rand, width: 2.4, passes: 1, detail: 1 });
      stroke(ctx, [[o.x - r, o.y + r], [o.x + r, o.y - r]], { rand, width: 2.4, passes: 1, detail: 1 });
      return;
    }
    if (o.closed === "squint") {
      const y = o.y + h * 0.12;
      shape(ctx, [
        [o.x - w * 0.5, y], [o.x - w * 0.16, y - h * 0.24], [o.x + w * 0.3, y - h * 0.1],
        [o.x + w * 0.5, y + h * 0.06], [o.x, y + h * 0.34], [o.x - w * 0.4, y + h * 0.26],
      ], { rand, fill: C.ink, line: C.ink, width: 1.6, jitter: 0.5, soft: false });
      return;
    }
    if (o.closed) {
      stroke(ctx, [[o.x - w * 0.5, o.y], [o.x, o.y + h * 0.22], [o.x + w * 0.5, o.y - h * 0.1]], {
        rand, width: 2.2, passes: 1, detail: 2,
      });
      return;
    }
    shape(ctx, ellipsePts(o.x, o.y, w * 0.5, h * 0.5, 13), {
      rand, fill: o.white || C.paper, line: C.ink, width: 2.1, jitter: 0.6,
      multiply: false, soft: false, fillAlpha: 0.97,
    });
    shape(ctx, ellipsePts(o.x + (o.look || 0), o.y + (o.lookY || 0), w * 0.22, h * 0.28, 10), {
      rand, fill: o.pupil || C.ink, line: o.pupil || C.ink, width: 1.2, jitter: 0.4, soft: false,
    });
    ctx.save();
    ctx.fillStyle = C.paper;
    ctx.beginPath();
    ctx.arc(o.x + w * 0.16, o.y - h * 0.2, Math.max(1.1, w * 0.1), 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  /** 发光的独眼（守护者 / 加侬那种），用两圈光晕表示能量 */
  function glowEye(ctx, o) {
    const rand = o.rand, r = o.r;
    for (let i = 3; i >= 1; i--) {
      shape(ctx, ellipsePts(o.x, o.y, r * (1 + i * 0.42), r * (1 + i * 0.42), 14), {
        rand, fill: o.glow, line: o.glow, width: 1.0, jitter: 0.8,
        soft: true, blur: 3 + i * 2, fillAlpha: 0.2, multiply: false,
      });
    }
    shape(ctx, ellipsePts(o.x, o.y, r, r, 14), {
      rand, fill: o.glow, line: C.ink, width: 2.2, jitter: 0.7, multiply: false, soft: false, fillAlpha: 0.97,
    });
    if (o.closed === "x") {
      const q = r * 0.72;
      stroke(ctx, [[o.x - q, o.y - q], [o.x + q, o.y + q]], { rand, width: 2.6, passes: 1, detail: 1 });
      stroke(ctx, [[o.x - q, o.y + q], [o.x + q, o.y - q]], { rand, width: 2.6, passes: 1, detail: 1 });
    } else if (o.closed) {
      stroke(ctx, [[o.x - r * 0.8, o.y], [o.x, o.y + r * 0.3], [o.x + r * 0.8, o.y - r * 0.14]], {
        rand, width: 2.6, passes: 1, detail: 2,
      });
    } else {
      shape(ctx, ellipsePts(o.x + (o.lookX || 0), o.y + (o.lookY || 0), r * 0.36, r * 0.46, 11), {
        rand, fill: C.ink, line: C.ink, width: 1.2, jitter: 0.3, soft: false,
      });
    }
  }

  /** 尖角：从根部往外弯，dir=+1 朝前 */
  function horn(ctx, o) {
    const rand = o.rand, L = o.len, d = o.dir == null ? 1 : o.dir;
    const pts = [
      [o.x - d * o.w * 0.5, o.y + o.w * 0.35],
      [o.x + d * L * 0.30, o.y - L * 0.42],
      [o.x + d * L * 0.82, o.y - L * 0.80],
      [o.x + d * L * 1.02, o.y - L * 0.62],
      [o.x + d * L * 0.52, o.y - L * 0.20],
      [o.x + d * o.w * 0.5, o.y + o.w * 0.2],
    ];
    shape(ctx, pts, {
      rand, fill: o.fill, line: C.ink, width: o.width == null ? 2.3 : o.width, jitter: 0.9,
    });
    if (o.ring) {
      for (let i = 1; i <= 3; i++) {
        const t = i / 4;
        stroke(ctx, [
          [o.x + d * L * t * 0.5 - d * o.w * 0.3, o.y - L * t * 0.6],
          [o.x + d * L * t * 0.5 + d * o.w * 0.24, o.y - L * t * 0.72],
        ], { rand, width: 1.4, color: C.ink, alpha: 0.35, passes: 1, detail: 1 });
      }
    }
  }

  /** 巨棒：细柄 + 粗头 + 铁刺 */
  function warClub(ctx, o) {
    const rand = o.rand, a = o.a, len = o.len;
    const g = [o.x, o.y];
    const b1 = joint(g[0], g[1], a, len * 0.22);
    const b2 = joint(g[0], g[1], a, len * 0.62);
    const tip = joint(g[0], g[1], a, len);
    shape(ctx, capsulePts(g, b1, 8, 11, 3), { rand, fill: C.brownDark, line: C.ink, width: 2.0, jitter: 0.6 });
    shape(ctx, capsulePts(b1, b2, 13, 22, 5), { rand, fill: C.brown, line: C.ink, width: 2.4, jitter: 1.1 });
    shape(ctx, blobPts(tip[0], tip[1], 17, 15, 0.5, rand, 14, 1.3), {
      rand, fill: C.brown, line: C.ink, width: 2.4, jitter: 1.2,
    });
    hatch(ctx, ellipsePts(tip[0], tip[1], 13.5, 12, 13), { rand, angle: Math.PI / 4.4, gap: 4.5, alpha: 0.26 });
    // 铁刺
    for (let i = 0; i < 5; i++) {
      const t = 0.42 + i * 0.12;
      const p = joint(g[0], g[1], a, len * t);
      const side = i % 2 ? 1 : -1;
      const nx = Math.cos(a) * side, ny = -Math.sin(a) * side;
      shape(ctx, [
        [p[0] + nx * 6, p[1] + ny * 6],
        [p[0] + nx * 16 + Math.sin(a) * 4, p[1] + ny * 16 + Math.cos(a) * 4],
        [p[0] - nx * 5 + Math.sin(a) * 9, p[1] - ny * 5 + Math.cos(a) * 9],
      ], { rand, fill: C.stoneDark, line: C.ink, width: 1.7, jitter: 0.5 });
    }
    // 缠绳
    for (let i = 0; i < 3; i++) {
      const p = joint(g[0], g[1], a, len * (0.06 + i * 0.055));
      stroke(ctx, [[p[0] - 5, p[1] - 3], [p[0] + 5, p[1] + 3]], { rand, width: 1.5, color: C.ink, alpha: 0.4, passes: 1, detail: 1 });
    }
    return tip;
  }

  /** 巨石块：一个多边形石头，可带排线 */
  function boulder(ctx, o) {
    const rand = o.rand, r = o.r;
    const pts = [
      [o.x - r * 1.02, o.y - r * 0.1], [o.x - r * 0.72, o.y - r * 0.86],
      [o.x - r * 0.06, o.y - r * 1.08], [o.x + r * 0.72, o.y - r * 0.82],
      [o.x + r * 1.04, o.y - r * 0.06], [o.x + r * 0.74, o.y + r * 0.82],
      [o.x + r * 0.02, o.y + r * 1.0], [o.x - r * 0.76, o.y + r * 0.78],
    ];
    shape(ctx, pts, {
      rand, fill: o.fill || C.stone, line: C.ink, width: o.width == null ? 2.5 : o.width, jitter: 1.3,
    });
    stroke(ctx, [[o.x - r * 0.5, o.y - r * 0.5], [o.x - r * 0.1, o.y - r * 0.1], [o.x + r * 0.42, o.y - r * 0.44]], {
      rand, width: 1.5, color: C.ink, alpha: 0.4, passes: 1, detail: 1,
    });
    if (o.hatch !== false) hatch(ctx, ellipsePts(o.x - r * 0.4, o.y + r * 0.35, r * 0.42, r * 0.34, 11), {
      rand, angle: -Math.PI / 4, gap: 4.5, alpha: 0.26,
    });
    return pts;
  }

  /** 一簇火焰 / 能量团 */
  function flame(ctx, o) {
    const rand = o.rand, r = o.r, n = o.n || 3;
    for (let i = 0; i < n; i++) {
      const t = i / Math.max(1, n - 1) - 0.5;
      const fx = o.x + t * r * 0.75 + (rand() - 0.5) * r * 0.2;
      const fy = o.y - r * (0.5 + rand() * 0.5) + Math.abs(t) * r * 0.5;
      const rr = r * (0.55 + rand() * 0.4) * (1 - Math.abs(t) * 0.4);
      shape(ctx, blobPts(fx, fy, rr, rr * 1.25, i * 1.7, rand, 12, 0.6), {
        rand, fill: i === 0 ? (o.core || "#f7d96a") : (i % 2 ? o.col : o.col2), line: o.line,
        width: 1.6, jitter: 0.8, multiply: false, soft: false, fillAlpha: 0.9,
      });
    }
  }

  /** 披风 / 破布：主体 + 褶子 + 破烂下摆 */
  function cape(ctx, o) {
    const rand = o.rand;
    const spine = [];
    const n = 5;
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      spine.push([
        o.x + o.dx * t - Math.sin(t * 2.4 + o.wave) * o.flare,
        o.y + o.dy * t + t * t * o.sag,
      ]);
    }
    const ws = [];
    for (let i = 0; i <= n; i++) ws.push(o.w * (1 - i / n * 0.42));
    const poly = ribbon(ctx, spine, ws, {
      rand, fill: o.fill, line: C.ink, width: 2.4, jitter: 1.2, fillAlpha: 0.95,
    });
    // 褶子：从肩往下顺几道
    for (let i = 0; i < 4; i++) {
      const t = 0.16 + i * 0.2;
      const p0 = spine[Math.min(n, Math.round(t * n))];
      const p1 = spine[Math.min(n, Math.round((t + 0.34) * n))];
      const p2 = spine[n];
      stroke(ctx, [
        [p0[0] + (i - 1.5) * 9, p0[1] + 4],
        [p1[0] + (i - 1.5) * 14, p1[1]],
        [p2[0] + (i - 1.5) * 20, p2[1] - 6],
      ], { rand, width: 1.9, color: C.ink, alpha: 0.3, passes: 1, detail: 2 });
    }
    // 破烂下摆
    const end = spine[n];
    const w = ws[n] / 2;
    const zig = [];
    const steps = 6;
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      zig.push([end[0] - w + 2 * w * t, end[1] + (i % 2 ? 9 : -3)]);
    }
    shape(ctx, zig.concat([[end[0] + w, end[1] - 6], [end[0] - w, end[1] - 6]]), {
      rand, fill: o.fill, line: C.ink, width: 2.0, jitter: 1.2, fillAlpha: 0.95,
    });
    return poly;
  }

  /** 裂纹（岩石 / 熔岩纹） */
  function cracks(ctx, o) {
    const rand = o.rand;
    for (let i = 0; i < o.n; i++) {
      const a = o.a0 + (i / o.n) * o.spread;
      const x0 = o.x + Math.cos(a) * o.r * 0.2;
      const y0 = o.y + Math.sin(a) * o.r * 0.2;
      const p1 = [x0 + Math.cos(a) * o.r * 0.55, y0 + Math.sin(a) * o.r * 0.55];
      const p2 = [x0 + Math.cos(a + 0.2) * o.r * 0.95, y0 + Math.sin(a + 0.2) * o.r * 0.95];
      stroke(ctx, [[x0, y0], p1, p2], {
        rand, width: o.width || 2.2, color: o.color || C.ink, alpha: o.alpha == null ? 0.6 : o.alpha,
        passes: 1, detail: 2,
      });
    }
  }

  function seeded(s) { return ink.rng((s >>> 0) ^ (ink.boilFrame * 2654435761)); }

  /* ============================================================
     1. 波克布林王 —— 驼背巨猪，扛一根钉满铁刺的巨棒
     ============================================================ */
  const BOK = { hip: -62, sh: -136, head: -166, cx: -22 };

  const BOK_DEF = {
    bob: 0, crouch: 0, lean: 0, headTilt: 0, rotate: 0,
    armB: [0.34, 0.6], armF: [0.2, 0.42],
    legB: [0.14, 0.04], legF: [-0.14, -0.04],
    clubA: 1.22, clubLen: 82,
    eye: "open", jaw: 0, drop: 0, crown: 1,
  };

  function drawBokoblinKing(ctx, pose, seed) {
    const P = Object.assign({}, BOK_DEF, pose);
    const rand = seeded(seed);
    const skew = (rand() - 0.5) * 3;
    const bx = BOK.cx + P.lean * 0.8;
    const hipY = BOK.hip + P.bob + P.crouch;
    const shY = BOK.sh + P.bob + P.crouch;
    const hx = bx + 17 + skew * 0.4;
    const hy = BOK.head + P.bob + P.crouch + P.headTilt * 12;

    if (P.rotate) { ctx.save(); ctx.translate(bx * 0.5, -12); ctx.rotate(P.rotate); ctx.translate(-bx * 0.5, 12); }

    // ---- 远侧臂（压在身后） ----
    rig.limb(ctx, {
      x: bx - 16, y: shY + 8, a1: P.armB[0], l1: 30, a2: P.armB[1], l2: 28,
      w1: 24, w2: 19, w3: 15, fill: C.hillDark, line: C.ink, rand, jointDot: false, lw: 2.0,
    });

    // ---- 远侧腿 ----
    const bk = joint(bx - 16, hipY, P.legB[0], 30);
    const bf = joint(bk[0], bk[1], P.legB[1], 30);
    rig.limb(ctx, {
      x: bx - 16, y: hipY, a1: P.legB[0], l1: 30, a2: P.legB[1], l2: 30,
      w1: 27, w2: 22, w3: 18, fill: C.hillDark, line: C.ink, rand, jointDot: false, lw: 2.0,
    });
    shape(ctx, capsulePts([bf[0] - 11, bf[1] - 5], [bf[0] + 13, bf[1] - 4], 22, 17, 4), {
      rand, fill: C.brownDark, line: C.ink, width: 2.2, jitter: 0.9,
    });

    // ---- 驼峰（脊背上的大鼓包，先画） ----
    shape(ctx, blobPts(bx - 30, shY - 2, 30, 26, 0.7, rand, 15, 0.6), {
      rand, fill: C.hillDark, line: C.ink, width: 2.5, jitter: 1.2,
    });

    // ---- 躯干：驼背 + 前凸大肚 ----
    shape(ctx, [
      [bx - 22, shY + 4], [bx + 20, shY - 6],
      [bx + 38, shY + 22], [bx + 42, hipY - 14],
      [bx + 26, hipY + 12], [bx - 26, hipY + 10],
      [bx - 40, shY + 34], [bx - 34, shY + 12],
    ], { rand, fill: C.hill, line: C.ink, width: 2.8, jitter: 1.3 });
    // 肚皮
    shape(ctx, blobPts(bx + 16, hipY - 20, 24, 21, 0.8, rand, 15, 1.7), {
      rand, fill: K.bokPig, line: C.ink, width: 2.0, jitter: 1.0,
      multiply: false, soft: false, fillAlpha: 0.9,
    });
    hatch(ctx, ellipsePts(bx - 30, shY + 26, 13, 18, 12), { rand, angle: -Math.PI / 4, gap: 5, alpha: 0.24 });
    // 腰绳 + 兽皮裙
    shape(ctx, [
      [bx - 26, hipY - 10], [bx + 40, hipY - 12], [bx + 40, hipY - 2], [bx - 26, hipY],
    ], { rand, fill: C.brownDark, line: C.ink, width: 1.8, jitter: 0.7 });
    shape(ctx, [
      [bx - 24, hipY - 4], [bx + 38, hipY - 6], [bx + 30, hipY + 16], [bx - 16, hipY + 14],
    ], { rand, fill: C.brown, line: C.ink, width: 2.2, jitter: 1.0 });

    // ---- 近侧腿 ----
    const fk = joint(bx + 6, hipY, P.legF[0], 30);
    const ff = joint(fk[0], fk[1], P.legF[1], 30);
    rig.limb(ctx, {
      x: bx + 6, y: hipY, a1: P.legF[0], l1: 30, a2: P.legF[1], l2: 30,
      w1: 29, w2: 24, w3: 19, fill: K.bokHide, line: C.ink, rand, jointDot: false, lw: 2.1,
    });
    shape(ctx, capsulePts([ff[0] - 12, ff[1] - 5], [ff[0] + 15, ff[1] - 4], 24, 18, 4), {
      rand, fill: C.brown, line: C.ink, width: 2.3, jitter: 1.0,
    });
    stroke(ctx, [[ff[0] - 8, ff[1] - 8], [ff[0] + 12, ff[1] - 8]], { rand, width: 1.6, color: C.ink, alpha: 0.45, passes: 1 });

    // ---- 猪头 ----
    rig.ear(ctx, { x: hx - 14, y: hy - 6, len: 22, dir: -1, fill: C.tunicDark, line: C.ink, rand });
    rig.ear(ctx, { x: hx - 8, y: hy - 10, len: 18, dir: -1, fill: K.bokHide, line: C.ink, rand });
    shape(ctx, blobPts(hx, hy, 33, 27, 0.3, rand, 17, 0.8), {
      rand, fill: K.bokHide, line: C.ink, width: 2.8, jitter: 1.3,
    });
    // 脸盘
    shape(ctx, ellipsePts(hx + 12, hy + 3, 18, 18, 13), {
      rand, fill: K.bokPig, line: C.ink, width: 1.9, jitter: 0.9, multiply: false, soft: false, fillAlpha: 0.85,
    });
    // 吻部
    shape(ctx, [
      [hx + 18, hy - 2], [hx + 44, hy + 1], [hx + 46, hy + 14], [hx + 18, hy + 16],
    ], { rand, fill: K.bokPig, line: C.ink, width: 2.4, jitter: 0.9, multiply: false, soft: false, fillAlpha: 0.95 });
    shape(ctx, ellipsePts(hx + 36, hy + 6, 3.4, 4.2, 8), { rand, fill: C.ink, line: C.ink, width: 1.2, soft: false, jitter: 0.3 });
    shape(ctx, ellipsePts(hx + 27, hy + 7, 3.0, 3.8, 8), { rand, fill: C.ink, line: C.ink, width: 1.2, soft: false, jitter: 0.3 });
    // 下颌（会张开）
    const jw = P.jaw;
    shape(ctx, [
      [hx + 17, hy + 15], [hx + 45, hy + 13],
      [hx + 42, hy + 22 + jw * 8], [hx + 17, hy + 24 + jw * 8],
    ], { rand, fill: C.tunic, line: C.ink, width: 2.2, jitter: 0.9 });
    if (jw > 0.05) {
      shape(ctx, [
        [hx + 19, hy + 15], [hx + 44, hy + 13],
        [hx + 42, hy + 19 + jw * 6], [hx + 19, hy + 21 + jw * 6],
      ], { rand, fill: "#5b2f2a", line: C.ink, width: 1.5, jitter: 0.5, soft: false });
    }
    // 獠牙
    shape(ctx, [
      [hx + 23, hy + 22 + jw * 6], [hx + 25, hy + 8 + jw * 6],
      [hx + 30, hy + 9 + jw * 6], [hx + 31, hy + 22 + jw * 6],
    ], { rand, fill: C.cream, line: C.ink, width: 1.7, jitter: 0.5, multiply: false, soft: false });
    shape(ctx, [
      [hx + 37, hy + 21 + jw * 5], [hx + 39, hy + 10 + jw * 5],
      [hx + 43, hy + 11 + jw * 5], [hx + 44, hy + 21 + jw * 5],
    ], { rand, fill: C.cream, line: C.ink, width: 1.6, jitter: 0.5, multiply: false, soft: false });
    // 眼 + 怒眉
    if (P.eye === "x") eyeBall(ctx, { x: hx + 6, y: hy - 7, w: 15, h: 16, closed: "x", rand });
    else eyeBall(ctx, {
      x: hx + 6, y: hy - 7, w: 15, h: 16, rand, look: 2,
      closed: P.eye === "closed" ? true : (P.eye === "squint" ? "squint" : null),
      pupil: P.eye === "rage" ? "#8c2b1e" : C.ink,
    });
    stroke(ctx, [[hx - 9, hy - 20], [hx + 18, hy - 16]], { rand, width: 2.8, passes: 1, detail: 1 });
    rig.tuft(ctx, { x: hx - 10, y: hy - 20, n: 3, h: 9, color: C.brownDark, rand });
    hatch(ctx, ellipsePts(hx - 20, hy + 5, 10, 12, 10), { rand, angle: Math.PI / 4, gap: 4, alpha: 0.22 });
    // 王冠
    if (P.crown) {
      const cy = hy - 27;
      shape(ctx, [[hx - 20, cy + 8], [hx + 21, cy + 7], [hx + 20, cy - 3], [hx - 19, cy - 2]], {
        rand, fill: C.gold, line: C.ink, width: 2.1, jitter: 0.6,
      });
      for (let i = 0; i < 4; i++) {
        const px = hx - 15 + i * 10;
        shape(ctx, [[px - 5, cy - 1], [px, cy - 17], [px + 5, cy - 1]], {
          rand, fill: C.gold, line: C.ink, width: 1.9, jitter: 0.5,
        });
      }
    }

    // ---- 近侧臂 + 巨棒 ----
    const fh = rig.limb(ctx, {
      x: bx + 28, y: shY + 6, a1: P.armF[0], l1: 30, a2: P.armF[1], l2: 28,
      w1: 25, w2: 20, w3: 16, fill: K.bokHide, line: C.ink, rand, jointDot: false, lw: 2.1,
    });
    // 肩甲
    shape(ctx, [
      [bx + 14, shY - 6], [bx + 40, shY - 2], [bx + 44, shY + 16], [bx + 16, shY + 12],
    ], { rand, fill: C.stoneDark, line: C.ink, width: 2.3, jitter: 0.9 });
    shape(ctx, ellipsePts(bx + 28, shY + 4, 3, 3, 8), { rand, fill: C.stone, line: C.ink, width: 1.2, jitter: 0.3 });
    shape(ctx, ellipsePts(fh.end[0], fh.end[1], 10, 10, 10), {
      rand, fill: K.bokPig, line: C.ink, width: 1.9, jitter: 0.7, multiply: false, soft: false,
    });
    warClub(ctx, { x: fh.end[0] + 2, y: fh.end[1] - 2, a: P.clubA, len: P.clubLen, rand });

    if (P.rotate) ctx.restore();

    if (P.drop) warClub(ctx, { x: bx + 46, y: -14, a: 1.5, len: 96, rand });
  }

  const BOK_POSES = {
    idle1: {},
    idle2: {
      bob: -2, armB: [0.42, 0.68], armF: [0.14, 0.34], clubA: 1.32,
      legB: [0.18, 0.02], legF: [-0.18, -0.02],
    },

    walk1: { bob: -3, lean: 3, legB: [0.9, 0.18], legF: [-0.8, -0.16], armB: [-0.45, -0.1], armF: [0.5, 0.7], clubA: 1.5, clubLen: 78 },
    walk2: { bob: 2, lean: 4, legB: [0.22, -0.62], legF: [-0.12, 0.6], armB: [0.24, 0.5], armF: [0.3, 0.5], clubA: 1.05 },
    walk3: { bob: -3, lean: 3, legB: [-0.8, -0.16], legF: [0.9, 0.18], armB: [0.66, 0.92], armF: [-0.36, -0.06], clubA: 1.3 },
    walk4: { bob: 2, lean: 4, legB: [-0.12, 0.6], legF: [0.22, -0.62], armB: [0.46, 0.7], armF: [-0.14, -0.32], clubA: 1.14 },

    // 普通挥击
    atk1: {
      bob: -2, lean: -7, crouch: 2, headTilt: -0.3,
      armB: [-0.5, -0.1], armF: [-1.2, -1.75], clubA: 3.05, clubLen: 92, jaw: 0.35,
      legB: [0.34, 0.06], legF: [-0.3, -0.06],
    },
    atk2: {
      bob: 1, lean: 12, crouch: 5, headTilt: 0.22,
      armB: [0.62, 0.16], armF: [0.9, 1.1], clubA: 0.6, jaw: 1, eye: "squint",
      legB: [0.56, 0.1], legF: [-0.52, -0.1],
    },

    // ★招牌一：巨棒横扫 —— 起手抡到脑后，命中横着扫过身前
    sweep1: {
      bob: -3, lean: -9, crouch: 3, headTilt: -0.34, rotate: -0.12,
      armB: [-0.85, -0.42], armF: [-1.3, -1.85], clubA: 2.72, clubLen: 92, jaw: 0.4,
      legB: [0.42, 0.08], legF: [-0.38, -0.08],
    },
    sweep2: {
      bob: 0, lean: 15, crouch: 6, headTilt: 0.26, rotate: 0.14,
      armB: [0.7, 0.2], armF: [0.44, 0.62], clubA: 1.44, clubLen: 72, jaw: 1, eye: "rage",
      legB: [0.62, 0.12], legF: [-0.58, -0.12],
    },

    // ★招牌二：跳砸 —— 起跳举棒过顶，落地棒子砸在脚前
    slam1: {
      bob: -6, crouch: -14, lean: -5, headTilt: -0.2,
      armB: [-0.6, -0.2], armF: [-1.15, -1.6], clubA: 3.2, clubLen: 80, jaw: 0.7,
      legB: [0.52, 0.5], legF: [-0.52, -0.5], eye: "squint",
    },
    slam2: {
      bob: 5, crouch: 13, lean: 11, headTilt: 0.3,
      armB: [0.5, 0.15], armF: [0.92, 1.12], clubA: 0.52, clubLen: 90, jaw: 1.2, eye: "rage",
      legB: [0.72, 0.2], legF: [-0.68, -0.2],
    },

    // 二阶段咆哮
    roar: {
      bob: -4, lean: -13, crouch: 5, headTilt: -0.5,
      armB: [-1.3, -1.9], armF: [-1.0, -1.55], clubA: 3.6, clubLen: 90, jaw: 1.35, eye: "closed",
      legB: [0.4, 0.16], legF: [-0.36, -0.16],
    },

    hurt: {
      lean: -12, crouch: 2, headTilt: -0.36, rotate: -0.06,
      armB: [-1.05, -1.55], armF: [-1.15, -1.66], clubA: 2.5, jaw: 1, eye: "closed",
      legB: [-0.34, 0.14], legF: [0.38, -0.14],
    },
    dead: {
      rotate: -0.45, crouch: 6, headTilt: -0.2,
      armB: [-1.3, -1.85], armF: [0.9, 1.5], clubA: 1.5, clubLen: 74,
      legB: [0.5, 0.25], legF: [-0.45, -0.2], eye: "x", drop: 1, jaw: 0.8,
    },
  };

  /* ============================================================
     2. 莱尼尔 —— 半人马：四足马身 + 人形上身，持巨剑背长弓
     ============================================================ */
  const LYN = { barrelY: -98, legTop: -74, hipY: -118, shY: -168, headY: -193, cx: -8 };

  const LYN_DEF = {
    bob: 0, crouch: 0, lean: 0, headTilt: 0, rotate: 0,
    legF1: [0.12, 0.04], legF2: [-0.1, -0.04], legB1: [-0.12, -0.04], legB2: [0.1, 0.04],
    armB: [0.3, 0.55], armF: [0.16, 0.4],
    swordA: 1.2, swordLen: 66, bowA: -1.2, draw: 0, fire: 0,
    eye: "open", jaw: 0, mane: 1, tail: 0.4, drop: 0,
  };

  function drawLynel(ctx, pose, seed) {
    const P = Object.assign({}, LYN_DEF, pose);
    const rand = seeded(seed);
    const skew = (rand() - 0.5) * 3;
    const bx = LYN.cx + P.lean * 0.7;
    const barrelY = LYN.barrelY + P.bob + P.crouch;
    const legTop = LYN.legTop + P.bob + P.crouch;
    const hipY = LYN.hipY + P.bob + P.crouch;
    const shY = LYN.shY + P.bob + P.crouch;
    const hy = LYN.headY + P.bob + P.crouch + P.headTilt * 12;

    if (P.rotate) { ctx.save(); ctx.translate(bx, -84); ctx.rotate(P.rotate); ctx.translate(-bx, 84); }

    // ---- 远侧两条腿（暗一档，位置略后） ----
    const farLegs = [
      { x: bx + 28, a: P.legF2, fill: K.lynCoatD },
      { x: bx - 50, a: P.legB2, fill: K.lynCoatD },
    ];
    for (const L of farLegs) {
      const k = joint(L.x - 6, legTop + 4, L.a[0], 36);
      const f = joint(k[0], k[1], L.a[1], 36);
      rig.limb(ctx, {
        x: L.x - 6, y: legTop + 4, a1: L.a[0], l1: 36, a2: L.a[1], l2: 36,
        w1: 20, w2: 14, w3: 10, fill: L.fill, line: C.ink, rand, jointDot: false, lw: 2.0,
      });
      shape(ctx, capsulePts([f[0] - 7, f[1] - 4], [f[0] + 9, f[1] - 3], 14, 11, 4), {
        rand, fill: "#3f2b22", line: C.ink, width: 1.9, jitter: 0.7,
      });
    }

    // ---- 马尾 ----
    const tx = bx - 62, ty = barrelY - 6;
    const tailSpine = [[tx, ty]];
    let px = tx, py = ty;
    for (let i = 1; i <= 4; i++) {
      px -= 7 + i * 1.2;
      py -= 4 - i * 3.4 * (0.4 + P.tail);
      tailSpine.push([px, py]);
    }
    ribbon(ctx, tailSpine, [16, 14, 11, 7, 3.5], { rand, fill: K.lynMane, width: 2.1, jitter: 0.9, cap: true });

    // ---- 马身 ----
    shape(ctx, blobPts(bx - 14, barrelY, 58, 27, 0.5, rand, 17, 0.5), {
      rand, fill: K.lynCoat, line: C.ink, width: 2.7, jitter: 1.2,
    });
    // 浅色肚皮
    shape(ctx, ellipsePts(bx - 12, barrelY + 16, 44, 11, 14), {
      rand, fill: C.cream, line: C.ink, width: 1.8, jitter: 0.9, multiply: false, soft: false, fillAlpha: 0.62,
    });
    hatch(ctx, ellipsePts(bx - 44, barrelY - 6, 14, 18, 12), { rand, angle: -Math.PI / 4, gap: 5, alpha: 0.22 });

    // ---- 近侧两条腿 ----
    const nearLegs = [
      { x: bx + 34, a: P.legF1 },
      { x: bx - 44, a: P.legB1 },
    ];
    for (const L of nearLegs) {
      const k = joint(L.x, legTop, L.a[0], 36);
      const f = joint(k[0], k[1], L.a[1], 36);
      rig.limb(ctx, {
        x: L.x, y: legTop, a1: L.a[0], l1: 36, a2: L.a[1], l2: 36,
        w1: 22, w2: 15, w3: 11, fill: K.lynCoat, line: C.ink, rand, jointDot: false, lw: 2.1,
      });
      shape(ctx, capsulePts([f[0] - 8, f[1] - 4], [f[0] + 10, f[1] - 3], 15, 12, 4), {
        rand, fill: "#3f2b22", line: C.ink, width: 2.0, jitter: 0.8,
      });
      stroke(ctx, [[f[0] - 5, f[1] - 6], [f[0] + 8, f[1] - 6]], { rand, width: 1.5, color: C.ink, alpha: 0.4, passes: 1 });
    }

    // ---- 人形上身：腰 ----
    shape(ctx, [
      [bx + 18, hipY - 6], [bx + 48, hipY - 8], [bx + 44, barrelY + 4], [bx + 10, barrelY + 4],
    ], { rand, fill: K.lynSkin, line: C.ink, width: 2.5, jitter: 1.1 });
    // 腰甲
    shape(ctx, [
      [bx + 14, hipY - 2], [bx + 50, hipY - 4], [bx + 48, hipY + 14], [bx + 14, hipY + 12],
    ], { rand, fill: C.stoneDark, line: C.ink, width: 2.3, jitter: 0.9 });

    // ---- 躯干 ----
    const lean = P.lean * 0.5;
    shape(ctx, [
      [bx + 20 + lean, shY + 2], [bx + 50 + lean, shY], [bx + 56, hipY - 10], [bx + 16, hipY - 8],
    ], { rand, fill: K.lynSkin, line: C.ink, width: 2.7, jitter: 1.2 });
    // 胸肌 / 腹肌
    stroke(ctx, [[bx + 26 + lean, shY + 12], [bx + 46 + lean, shY + 14]], { rand, width: 2.2, color: C.ink, alpha: 0.5, passes: 1, detail: 2 });
    stroke(ctx, [[bx + 24 + lean, shY + 28], [bx + 50, shY + 30]], { rand, width: 2.0, color: C.ink, alpha: 0.4, passes: 1, detail: 2 });
    // 肩甲
    shape(ctx, [
      [bx + 26 + lean, shY - 10], [bx + 56 + lean, shY - 6], [bx + 58 + lean, shY + 12], [bx + 28 + lean, shY + 8],
    ], { rand, fill: C.gold, line: C.ink, width: 2.4, jitter: 0.9 });
    hatch(ctx, ellipsePts(bx + 44 + lean, shY + 2, 8, 8, 10), { rand, angle: Math.PI / 4, gap: 4, alpha: 0.24 });

    // ---- 远侧臂（持弓） ----
    const bowHand = rig.limb(ctx, {
      x: bx + 40 + lean, y: shY + 6, a1: P.armB[0], l1: 30, a2: P.armB[1], l2: 30,
      w1: 18, w2: 14, w3: 11, fill: "#a06a48", line: C.ink, rand, jointDot: false, lw: 2.0,
    });

    // ---- 长弓 ----
    {
      const gx = bowHand.end[0], gy = bowHand.end[1];
      const ba = P.bowA;
      const t1 = joint(gx, gy, ba - 1.5, 40);
      const t2 = joint(gx, gy, ba + 1.5, 40);
      shape(ctx, capsulePts(t1, t2, 5, 5, 3), { rand, fill: C.brownDark, line: C.ink, width: 2.0, jitter: 0.6 });
      const bp = joint(gx, gy, ba, 40);
      const pull = P.draw * 30;
      const nock = joint(gx, gy, ba, 40 - pull * 0.9);
      stroke(ctx, [[t1[0], t1[1]], [nock[0] - Math.sin(ba) * pull * 0.1, nock[1] - Math.cos(ba) * pull * 0.1], [t2[0], t2[1]]], {
        rand, width: 1.6, color: C.ink, alpha: 0.75, passes: 1, detail: 2,
      });
      if (P.draw > 0.05) {
        shape(ctx, capsulePts([gx, gy], [nock[0] - pull * 0.2, nock[1]], 3, 2, 3), {
          rand, fill: C.brown, line: C.ink, width: 1.5, jitter: 0.4, multiply: false, soft: false,
        });
      }
      void bp;
    }

    // ---- 头 ----
    const hx = bx + 42 + skew * 0.4, hyy = hy;
    // 鬃毛（脖子后面一片）
    if (P.mane) {
      const maneSpine = [];
      for (let i = 0; i <= 4; i++) {
        const t = i / 4;
        maneSpine.push([bx + 30 + Math.sin(t * 2.2) * 26 - t * 8, hyy + 14 + t * (hipY - hyy - 20)]);
      }
      ribbon(ctx, maneSpine, [26, 30, 32, 30, 24], { rand, fill: K.lynMane, width: 2.4, jitter: 1.4 });
      for (let i = 0; i < 7; i++) {
        const t = i / 6;
        const mx = bx + 6 + Math.sin(t * 2.2) * 26 - t * 10;
        const my = hyy + 10 + t * (hipY - hyy - 16);
        stroke(ctx, [[mx, my], [mx - 14 - rand() * 6, my + 8]], { rand, width: 2.0, color: "#a85a26", passes: 1, detail: 2 });
      }
    }
    // 兽头
    shape(ctx, blobPts(hx, hyy, 19, 18, 0.4, rand, 15, 0.9), {
      rand, fill: K.lynSkin, line: C.ink, width: 2.6, jitter: 1.1,
    });
    // 吻
    shape(ctx, [[hx + 12, hyy - 3], [hx + 34, hyy + 2], [hx + 32, hyy + 12], [hx + 11, hyy + 10]], {
      rand, fill: "#dda878", line: C.ink, width: 2.2, jitter: 0.8, multiply: false, soft: false, fillAlpha: 0.95,
    });
    // 鼻
    shape(ctx, ellipsePts(hx + 30, hyy + 2, 3, 2.6, 8), { rand, fill: C.ink, line: C.ink, width: 1.0, soft: false, jitter: 0.3 });
    // 下颌
    const jw = P.jaw;
    shape(ctx, [[hx + 11, hyy + 10], [hx + 33, hyy + 11], [hx + 30, hyy + 17 + jw * 8], [hx + 10, hyy + 17 + jw * 8]], {
      rand, fill: K.lynSkin, line: C.ink, width: 2.1, jitter: 0.8,
    });
    if (jw > 0.05) {
      shape(ctx, [[hx + 12, hyy + 10], [hx + 32, hyy + 11], [hx + 30, hyy + 14 + jw * 6], [hx + 12, hyy + 14 + jw * 6]], {
        rand, fill: "#5d2b28", line: C.ink, width: 1.5, jitter: 0.5, soft: false,
      });
    }
    // 尖牙
    for (let i = 0; i < 3; i++) {
      const fx2 = hx + 14 + i * 7;
      shape(ctx, [[fx2, hyy + 10], [fx2 + 2, hyy + 16 + jw * 5], [fx2 + 4, hyy + 10]], {
        rand, fill: C.cream, line: C.ink, width: 1.3, jitter: 0.4, multiply: false, soft: false,
      });
    }
    // 角
    horn(ctx, { x: hx - 2, y: hyy - 15, len: 30, w: 11, dir: -1, fill: C.cream, rand, ring: true, width: 2.2 });
    horn(ctx, { x: hx + 10, y: hyy - 13, len: 24, w: 9, dir: 1, fill: "#e0d3b4", rand, ring: true, width: 2.0 });
    // 眼
    if (P.eye === "x") eyeBall(ctx, { x: hx + 6, y: hyy - 5, w: 12, h: 13, closed: "x", rand });
    else eyeBall(ctx, {
      x: hx + 6, y: hyy - 5, w: 12, h: 13, rand, look: 2,
      closed: P.eye === "closed" ? true : (P.eye === "squint" ? "squint" : null),
      pupil: P.eye === "rage" ? "#c03a20" : C.ink,
    });
    stroke(ctx, [[hx - 5, hyy - 14], [hx + 16, hyy - 11]], { rand, width: 2.5, passes: 1, detail: 1 });

    // ---- 近侧臂 + 巨剑 ----
    const sh = rig.limb(ctx, {
      x: bx + 46 + lean, y: shY + 8, a1: P.armF[0], l1: 26, a2: P.armF[1], l2: 26,
      w1: 19, w2: 15, w3: 12, fill: K.lynSkin, line: C.ink, rand, jointDot: false, lw: 2.1,
    });
    shape(ctx, ellipsePts(sh.end[0], sh.end[1], 8, 8, 10), {
      rand, fill: "#dda878", line: C.ink, width: 1.7, jitter: 0.6, multiply: false, soft: false,
    });
    rig.sword(ctx, {
      x: sh.end[0] + 2, y: sh.end[1] - 2, a: P.swordA, bladeLen: P.swordLen, gripLen: 13,
      bladeFill: "#efe6d2", guardFill: C.gold, gripFill: "#7a4a3a", rand,
    });

    // ---- 喷火 ----
    if (P.fire > 0.05) {
      const fx = hx + 32, fy = hyy + 6;
      const n = 4;
      for (let i = 0; i < n; i++) {
        const t = i / n;
        const rr = (9 + t * 26) * P.fire;
        const cx2 = fx + t * 40 + (rand() - 0.5) * 6;
        const cy2 = fy + 4 + t * 8 + (rand() - 0.5) * 8;
        shape(ctx, blobPts(cx2, cy2, rr, rr * 0.86, i * 1.6, rand, 13, 0.6), {
          rand, fill: i % 2 ? "#e2622c" : "#f0a13c", line: "#a83c18", width: 1.8, jitter: 1.0,
          multiply: false, soft: false, fillAlpha: 0.88,
        });
      }
      shape(ctx, blobPts(fx + 14, fy + 6, 13 * P.fire, 10 * P.fire, 0.4, rand, 12, 0.6), {
        rand, fill: "#f7d96a", line: "#e2661f", width: 1.6, jitter: 0.8, multiply: false, soft: false, fillAlpha: 0.95,
      });
    }
    if (P.rotate) ctx.restore();

    if (P.drop) {
      rig.sword(ctx, { x: bx + 60, y: -16, a: 1.5, bladeLen: 92, gripLen: 12, bladeFill: "#efe6d2", rand });
    }
  }

  const LYN_POSES = {
    idle1: {},
    idle2: { bob: -2, armB: [0.36, 0.62], armF: [0.12, 0.34], swordA: 1.28, tail: 0.7, headTilt: -0.06 },

    walk1: { bob: -2, lean: 3, legF1: [0.62, 0.1], legF2: [-0.5, -0.1], legB1: [-0.56, -0.1], legB2: [0.5, 0.1], armF: [0.5, 0.8], swordA: 1.62, tail: 0.8 },
    walk2: { bob: 2, lean: 4, legF1: [0.16, -0.44], legF2: [-0.14, 0.4], legB1: [-0.18, 0.44], legB2: [0.16, -0.4], armF: [0.26, 0.5], swordA: 1.12, tail: 0.5 },
    walk3: { bob: -2, lean: 3, legF1: [-0.5, -0.1], legF2: [0.62, 0.1], legB1: [0.56, 0.1], legB2: [-0.52, -0.1], armF: [-0.32, -0.06], swordA: 1.3, tail: 0.9 },
    walk4: { bob: 2, lean: 4, legF1: [-0.14, 0.4], legF2: [0.16, -0.44], legB1: [0.2, -0.4], legB2: [-0.16, 0.44], armF: [0.14, 0.36], swordA: 1.16, tail: 0.55 },

    // ★招牌一：冲刺撞击 —— 低头、前腿收、鬃毛炸开
    charge1: {
      bob: 4, crouch: 8, lean: -12, headTilt: 0.3, rotate: -0.1,
      legF1: [-0.6, -1.0], legF2: [0.5, 0.9], legB1: [0.5, 0.6], legB2: [-0.45, -0.6],
      armF: [-0.6, -1.1], armB: [-0.5, -0.9], swordA: 2.5, tail: 1.2, eye: "squint", jaw: 0.5,
    },
    charge2: {
      bob: -3, crouch: 0, lean: 10, headTilt: 0.22, rotate: 0.12,
      legF1: [1.05, 0.35], legF2: [-0.95, -0.35], legB1: [-1.0, -0.3], legB2: [0.95, 0.3],
      armF: [0.42, 0.6], armB: [-0.7, -1.2], swordA: 2.2, swordLen: 70, tail: 1.0, eye: "rage", jaw: 1,
    },

    // ★招牌二：喷火 —— 仰头蓄力 → 前扑吐火
    fire1: {
      bob: 1, crouch: 4, lean: -14, headTilt: -0.5,
      armF: [-0.2, -0.6], armB: [0.2, 0.5], swordA: 1.9, tail: 0.4, jaw: 0.35, eye: "closed",
      legF1: [0.3, 0.1], legF2: [-0.28, -0.1], legB1: [-0.3, -0.1], legB2: [0.28, 0.1],
    },
    fire2: {
      bob: 1, lean: 13, headTilt: 0.32, fire: 1,
      armF: [0.6, 0.9], armB: [-0.4, -0.7], swordA: 1.0, tail: 0.9, jaw: 1.25, eye: "rage",
      legF1: [0.5, 0.14], legF2: [-0.46, -0.14], legB1: [-0.5, -0.14], legB2: [0.46, 0.14],
    },

    // 巨剑斩
    slash1: {
      bob: -2, lean: -10, crouch: 3, headTilt: -0.28,
      armF: [-1.05, -1.5], armB: [-0.6, -0.2], swordA: 2.9, swordLen: 74, eye: "squint",
      legF1: [0.36, 0.08], legF2: [-0.3, -0.08], legB1: [-0.34, -0.08], legB2: [0.3, 0.08],
    },
    slash2: {
      bob: 1, lean: 14, crouch: 6, headTilt: 0.24,
      armF: [0.8, 1.0], armB: [0.5, 0.2], swordA: 0.58, swordLen: 76, jaw: 1, eye: "rage",
      legF1: [0.6, 0.12], legF2: [-0.56, -0.12], legB1: [-0.6, -0.12], legB2: [0.56, 0.12],
    },

    // 弓箭
    bow1: { bob: -1, lean: -6, headTilt: -0.1, armB: [-1.35, -1.75], armF: [-1.2, -1.5], bowA: -1.5, draw: 1, swordA: 2.2, eye: "squint" },
    bow2: { bob: 0, lean: 6, headTilt: 0.1, armB: [-0.2, -1.6], armF: [-1.0, -1.4], bowA: -1.5, draw: 0, swordA: 2.0, jaw: 0.4 },

    hurt: {
      lean: -14, crouch: 2, headTilt: -0.4, rotate: -0.08,
      armF: [-1.0, -1.5], armB: [-0.95, -1.4], swordA: 2.3, eye: "closed", jaw: 1,
      legF1: [-0.4, 0.2], legF2: [0.34, -0.2], legB1: [0.4, -0.2], legB2: [-0.34, 0.2],
    },
    dead: {
      rotate: -0.8, crouch: -2, headTilt: -0.2,
      legF1: [0.5, 0.28], legF2: [-0.46, -0.28], legB1: [-0.5, -0.28], legB2: [0.46, 0.28],
      armF: [0.9, 1.5], armB: [-1.2, -1.8], swordA: 1.5, swordLen: 64, eye: "x", drop: 1, jaw: 0.8, tail: 0.1,
    },
  };

  /* ============================================================
     3. 莫尔德拉基 —— 沙虫：大半截埋在沙里，只探出巨颚
     ============================================================ */
  const MOL = { headY: -168, sandY: -10, cx: 0 };

  const MOL_DEF = {
    rise: 0, reach: 0, headTilt: 0, rotate: 0, jaw: 0, bury: 0,
    wob: 0.4, sand: 1, puff: 0, eye: "open", rock: 0, tailUp: 0, fin: 1,
  };

  /** 沙丘：一大片起伏的沙，虫子从它后面钻出来 */
  function sandMound(ctx, o) {
    const rand = o.rand, s = o.s;
    const top = o.y - 44 * s;
    const pts = [];
    const n = 11;
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      const x = o.x0 + (o.x1 - o.x0) * t;
      const y = top + Math.sin(t * 5.4 + o.wob) * 10 * s - Math.cos(t * 11 + o.wob * 2) * 4.5 * s;
      pts.push([x, y]);
    }
    pts.push([o.x1, o.y + 6], [o.x0, o.y + 6]);
    shape(ctx, pts, { rand, fill: C.dune, line: C.ink, width: 2.6, jitter: 1.6 });
    // 沙纹
    for (let i = 0; i < 5; i++) {
      const sx = o.x0 + 18 + i * 58 + (rand() - 0.5) * 10;
      const sy = top + 12 + (i % 2) * 9;
      stroke(ctx, [[sx, sy], [sx + 22, sy - 3]], {
        rand, width: 1.6, color: C.ink, alpha: 0.26, passes: 1, detail: 2,
      });
    }
    return pts;
  }

  function drawMolduga(ctx, pose, seed) {
    const P = Object.assign({}, MOL_DEF, pose);
    const rand = seeded(seed);
    const skew = (rand() - 0.5) * 3;
    const rise = P.rise;
    const bu = P.bury;

    // 脊椎：从沙里的尾巴甩出来 → 弓起 → 头。
    // bury=1 时整条虫缩回沙下，只剩一道背脊拱出沙面
    const tail = [-56, -12];
    const c1 = [-116, -104 + rise * 0.2 + bu * 96];
    const c2 = [-30, -214 - rise * 0.55 + bu * 150];
    const headUp = [48 + P.reach, -178 - rise];
    const headDown = [-18, -34];
    const headBase = [
      headUp[0] * (1 - bu) + headDown[0] * bu,
      headUp[1] * (1 - bu) + headDown[1] * bu,
    ];

    const spine = [];
    const N = 10;
    for (let i = 0; i <= N; i++) {
      const t = i / N;
      const mt = 1 - t;
      const x = mt * mt * mt * tail[0] + 3 * mt * mt * t * c1[0] + 3 * mt * t * t * c2[0] + t * t * t * headBase[0];
      const y = mt * mt * mt * tail[1] + 3 * mt * mt * t * c1[1] + 3 * mt * t * t * c2[1] + t * t * t * headBase[1];
      const wv = Math.sin(t * 5.2 + P.wob * 3.4) * 10 * (0.3 + t * 0.7);
      spine.push([x + wv * 0.5 + skew * 0.2, y - wv * 0.3]);
    }
    const ws = [62, 60, 57, 54, 50, 46, 42, 38, 34, 31, 28];

    if (P.rotate) { ctx.save(); ctx.translate(20, -60); ctx.rotate(P.rotate); ctx.translate(-20, 60); }

    // ---- 背鳍（先画，露在身体外） ----
    if (P.fin) {
      for (let i = 2; i <= 8; i += 1) {
        const p = spine[i];
        const h = 30 - i * 1.6;
        shape(ctx, [
          [p[0] - 16, p[1] - ws[i] * 0.42],
          [p[0] - 2, p[1] - ws[i] * 0.42 - h],
          [p[0] + 17, p[1] - ws[i] * 0.44],
        ], { rand, fill: K.molFin, line: C.ink, width: 2.2, jitter: 0.9 });
      }
    }

    // ---- 体节 ----
    for (let i = 2; i < spine.length - 1; i += 1) {
      const p = spine[i];
      const a = spine[i - 1], b = spine[i + 1];
      let dx = b[0] - a[0], dy = b[1] - a[1];
      const l = Math.hypot(dx, dy) || 1;
      dx /= l; dy /= l;
      const w = ws[i] * 0.52;
      stroke(ctx, [[p[0] - dy * w, p[1] + dx * w], [p[0] + dy * w, p[1] - dx * w]], {
        rand, width: 2.4, color: C.ink, alpha: 0.45, passes: 1, detail: 1,
      });
    }

    // ---- 身体 ----
    ribbon(ctx, spine, ws, { rand, fill: K.molHide, width: 3.0, jitter: 1.3 });
    const backSpine = spine.map((p, i) => [p[0], p[1] - ws[i] * 0.26]);
    ribbon(ctx, backSpine, ws.map((w) => w * 0.42), {
      rand, fill: K.molHideD, width: 1.6, jitter: 1.0, fillAlpha: 0.6,
    });
    const bellySpine = spine.map((p, i) => [p[0], p[1] + ws[i] * 0.24]);
    ribbon(ctx, bellySpine, ws.map((w) => w * 0.46), {
      rand, fill: C.cream, width: 1.5, jitter: 0.9, multiply: false, soft: false, fillAlpha: 0.5,
    });

    // ---- 头 ----
    const hb = headBase;
    const prev = spine[spine.length - 2];
    let ha = Math.atan2(hb[1] - prev[1], hb[0] - prev[0]) - Math.PI / 2;
    ha += 0.72 + P.headTilt * 0.5;
    ctx.save();
    ctx.translate(hb[0], hb[1]);
    ctx.rotate(ha);

    const jw = P.jaw;
    // 上颚
    shape(ctx, [
      [-42, -20], [50, -26], [84, -6], [80, 11], [42, 16], [-42, 20],
    ], { rand, fill: K.molHide, line: C.ink, width: 2.9, jitter: 1.3 });
    shape(ctx, [[-34, 3], [48, 0], [76, 8], [42, 14], [-34, 15]], {
      rand, fill: C.cream, line: C.ink, width: 1.8, jitter: 0.9, multiply: false, soft: false, fillAlpha: 0.6,
    });
    // 上排牙
    for (let i = 0; i < 8; i++) {
      const tx = -32 + i * 14;
      shape(ctx, [[tx, 11], [tx + 5, 29 + (i % 2) * 5], [tx + 11, 11]], {
        rand, fill: C.cream, line: C.ink, width: 1.6, jitter: 0.4, multiply: false, soft: false,
      });
    }
    // 下颚
    ctx.save();
    ctx.translate(-10, 16);
    ctx.rotate(jw * 0.85);
    shape(ctx, [
      [-32, -5], [64, -3], [76, 14], [34, 24], [-32, 19],
    ], { rand, fill: K.molHide, line: C.ink, width: 2.7, jitter: 1.1 });
    shape(ctx, [[-24, -4], [62, -2], [70, 8], [-24, 10]], {
      rand, fill: K.molMouth, line: C.ink, width: 1.7, jitter: 0.6, soft: false,
    });
    for (let i = 0; i < 7; i++) {
      const tx = -22 + i * 14;
      shape(ctx, [[tx, 1], [tx + 5, -16 - (i % 2) * 5], [tx + 11, 0]], {
        rand, fill: "#f3ead2", line: C.ink, width: 1.5, jitter: 0.4, multiply: false, soft: false,
      });
    }
    ctx.restore();
    if (jw > 0.05) {
      shape(ctx, [[-16, 15], [54, 16], [34, 17 + jw * 22], [-14, 17 + jw * 16]], {
        rand, fill: K.molMouth, line: C.ink, width: 1.7, jitter: 0.6, soft: false,
      });
    }
    // 眼（长在头顶）
    const eh = P.eye === "x" ? "x" : (P.eye === "closed" ? true : (P.eye === "squint" ? "squint" : null));
    eyeBall(ctx, { x: 22, y: -22, w: 24, h: 24, closed: eh, look: 3, rand });
    eyeBall(ctx, { x: -12, y: -18, w: 15, h: 15, closed: eh, look: 2, rand });
    stroke(ctx, [[0, -38], [40, -35]], { rand, width: 2.8, passes: 1, detail: 1 });
    stroke(ctx, [[-20, -30], [4, -29]], { rand, width: 2.3, passes: 1, detail: 1 });
    // 触须（顺着脖子往后甩，别垂在身前）
    for (let i = 0; i < 2; i++) {
      const sy = -10 + i * 16;
      const sp = [[-28, sy], [-56, sy - 8 - i * 4], [-82, sy - 10 - i * 2], [-102, sy + 2 + i * 10]];
      ribbon(ctx, sp, [12, 9, 6.5, 3], { rand, fill: K.molFin, width: 1.9, jitter: 0.8, cap: true });
    }
    hatch(ctx, ellipsePts(-26, -6, 15, 13, 11), { rand, angle: Math.PI / 4, gap: 4.5, alpha: 0.22 });
    ctx.restore();

    // ---- 扬沙 / 岩石 ----
    if (P.rock > 0.05) {
      for (let i = 0; i < 3; i++) {
        boulder(ctx, {
          x: hb[0] + 38 + i * 20, y: hb[1] - 4 + i * 8, r: 9 - i, rand,
          fill: K.molHideD, width: 2.0,
        });
      }
    }
    if (P.puff > 0.05) {
      for (let i = 0; i < 5; i++) {
        const px = -60 + i * 32 + (rand() - 0.5) * 16;
        const py = -14 - rand() * 40 * P.puff;
        shape(ctx, ellipsePts(px, py, 15 + rand() * 12, 11 + rand() * 8, 11), {
          rand, fill: C.smoke, line: C.ink, width: 1.6, jitter: 1.0,
          multiply: false, soft: true, blur: 3, fillAlpha: 0.5 * P.puff,
        });
      }
    }

    if (P.rotate) ctx.restore();

    // ---- 沙丘（压在最前面，虫子从沙里钻出来的感觉） ----
    if (P.sand) {
      sandMound(ctx, { rand, x0: -146, x1: 146, y: 0, s: P.sand * 0.92, wob: P.wob + 1.2 });
      sandMound(ctx, { rand, x0: -134, x1: 134, y: 12, s: P.sand, wob: P.wob });
    }
  }

  const MOL_POSES = {
    idle1: { rise: 6, wob: 0.2 },
    idle2: { rise: 16, wob: 1.2, headTilt: -0.12, reach: 4 },

    swim1: { rise: 20, wob: 0.6, reach: 8, jaw: 0.15 },
    swim2: { rise: 16, wob: 2.0, reach: 10, headTilt: 0.1 },
    swim3: { rise: 12, wob: 3.1, reach: -6, bury: 0.25 },
    swim4: { rise: 18, wob: 4.3, reach: 8, jaw: 0.1 },

    // ★招牌一：钻地突袭 —— 整条虫沉进沙里（只留一道背脊）→ 从地下窜出来张口就咬
    dive1: { rise: -20, reach: -12, jaw: 0.1, bury: 0.72, sand: 1.2, puff: 0.8, eye: "closed", wob: 1.0 },
    dive2: { rise: -30, reach: -24, jaw: 0, bury: 1, sand: 1.3, puff: 1, eye: "closed", wob: 2.2 },
    erupt1: { rise: 8, reach: 8, jaw: 0.9, sand: 1.0, puff: 0.8, headTilt: -0.25, eye: "rage" },
    erupt2: { rise: 12, reach: 12, jaw: 1.35, sand: 0.95, puff: 0.5, headTilt: 0.28, eye: "rage" },

    // ★招牌二：扬沙 —— 低头把沙和碎石一起喷出来
    spray1: { rise: -8, reach: 0, jaw: 0.75, headTilt: -0.4, sand: 1.05, puff: 0.5, eye: "squint" },
    spray2: { rise: 10, reach: 12, jaw: 1.15, headTilt: 0.15, sand: 1.0, puff: 0.35, rock: 1, eye: "rage" },

    // 近身咬
    bite1: { rise: 22, reach: 16, jaw: 1.1, headTilt: 0.2, sand: 1.0 },
    bite2: { rise: 16, reach: 28, jaw: 0.1, headTilt: 0.34, sand: 1.0, eye: "squint" },

    hurt: {
      rise: 8, reach: -20, headTilt: -0.5, jaw: 1.0, eye: "closed", wob: 2.4, sand: 1.05, puff: 0.4,
    },
    dead: {
      rise: -18, reach: 26, headTilt: 0.55, jaw: 1.3, eye: "x", wob: 3.4, sand: 1.15,
      bury: 0.55, rotate: 0.42, puff: 0.7,
    },
  };

  /* ============================================================
     4. 熔岩章鱼 —— 圆胖火山章鱼：岩浆纹 + 八条触手，喷火球 / 跳砸
     ============================================================ */
  const MAG = { cy: -104, rx: 62, ry: 52 };

  const MAG_DEF = {
    bob: 0, crouch: 0, lean: 0, rotate: 0, squash: 0, lift: 0,
    mouth: 0, ball: 0, tent: 0.4, sway: 1, wob: 0.4,
    eye: "open", heat: 0, slump: 0, fire: 0,
  };

  function drawMagmaOctorok(ctx, pose, seed) {
    const P = Object.assign({}, MAG_DEF, pose);
    const rand = seeded(seed);
    const skew = (rand() - 0.5) * 2.6;
    const cx = P.lean * 0.5 + skew * 0.3;
    const cy = MAG.cy + P.bob + P.crouch - P.lift + (P.slump ? 30 : 0);
    const rx = MAG.rx * (P.slump ? 1.34 : 1) * (1 + P.squash * 0.4 - P.lift * 0.0016) * (1 + P.mouth * 0.03);
    const ry = MAG.ry * (P.slump ? 0.46 : 1) * (1 - P.squash * 0.34 + P.lift * 0.0022);

    if (P.rotate) { ctx.save(); ctx.translate(cx, cy); ctx.rotate(P.rotate); ctx.translate(-cx, -cy); }

    // ---- 触手（先画，压在身体下面） ----
    const nT = 7;
    for (let i = 0; i < nT; i++) {
      const t = i / (nT - 1) - 0.5;
      const bxx = cx + t * 104 * (P.slump ? 1.12 : 1);
      const byy = cy + ry * 0.3 + (P.slump ? 6 : 0);
      const ph = P.tent + (i >= 4 ? 0 : Math.PI) + i * 0.55;
      const reach = -(cy + ry * 0.3) - P.lift * 0.7;
      const spine = [[bxx, byy]];
      let px = bxx, py = byy;
      if (P.slump) {
        const ang = t * 2.4;
        for (let k = 1; k <= 4; k++) {
          px += Math.sin(ang) * 18 + (rand() - 0.5) * 3;
          py += 6 + k * 0.6;
          spine.push([px, py]);
        }
      } else {
        const step = (reach + 26) / 4;
        for (let k = 1; k <= 4; k++) {
          const curlOut = k >= 3 ? (k - 2) * 9 : 0;
          px += Math.sin(ph + k * 1.05) * 6 * P.sway + t * 5.5 * k - curlOut;
          py += step * (k >= 3 ? 0.5 : 1);
          spine.push([px, py]);
        }
      }
      const base = i % 2 ? K.magRockD : K.magRock;
      ribbon(ctx, spine, P.slump ? [30, 26, 21, 15, 9] : [34, 31, 26, 19, 12], {
        rand, fill: base, line: C.ink, width: 2.3, jitter: 1.1, cap: true,
      });
      // 吸盘 / 岩浆点
      if (!P.slump) {
        for (let k = 1; k < spine.length; k++) {
          shape(ctx, ellipsePts(spine[k][0] - 3, spine[k][1] - 2.5, 3, 2.6, 7), {
            rand, fill: P.heat > 0.4 ? K.magLava : C.cream, line: C.ink, width: 1.0, jitter: 0.3,
            multiply: false, soft: false, fillAlpha: P.heat > 0.4 ? 0.95 : 0.72,
          });
        }
      }
    }

    // ---- 圆顶身体 ----
    shape(ctx, blobPts(cx, cy, rx, ry, P.wob, rand, 20, 1.4), {
      rand, fill: K.magRock, line: C.ink, width: 2.9, jitter: 1.3, multiply: false, fillAlpha: 0.97,
    });
    shape(ctx, blobPts(cx - rx * 0.5, cy + 2, rx * 0.4, ry * 0.84, P.wob + 1, rand, 14, 2.2), {
      rand, fill: K.magRockD, line: K.magRockD, width: 1.4, jitter: 1.0, fillAlpha: 0.5,
    });
    // 岩浆裂纹
    cracks(ctx, {
      rand, x: cx, y: cy, r: Math.max(rx, ry), n: 5, a0: -2.3, spread: 3.4,
      color: P.heat > 0.4 ? K.magVent : K.magLava, width: 2.6 + P.heat * 1.4, alpha: 0.75,
    });
    cracks(ctx, {
      rand, x: cx + 14, y: cy + 14, r: rx * 0.7, n: 3, a0: 0.6, spread: 1.8,
      color: K.magLavaD, width: 2.0, alpha: 0.6,
    });
    // 火山口
    shape(ctx, [
      [cx - 22, cy - ry * 0.9], [cx + 20, cy - ry * 0.92], [cx + 14, cy - ry * 1.3], [cx - 14, cy - ry * 1.32],
    ], { rand, fill: K.magRockD, line: C.ink, width: 2.4, jitter: 1.0 });
    shape(ctx, ellipsePts(cx, cy - ry * 1.28, 13, 6, 11), {
      rand, fill: K.magLava, line: C.ink, width: 2.0, jitter: 0.7, multiply: false, soft: false, fillAlpha: 0.95,
    });
    if (P.heat > 0.05) {
      const vy = cy - ry * 1.3;
      const HH = 14 + P.heat * 30;
      for (let i = -1; i <= 1; i++) {
        const bx4 = cx + i * 7;
        const hh = HH * (i === 0 ? 1 : 0.58);
        shape(ctx, [
          [bx4 - 5, vy + 3], [bx4 + i * 6, vy - hh], [bx4 + 5, vy + 3],
        ], {
          rand, fill: i === 0 ? "#f7d96a" : "#e2622c", line: "#a83c18", width: 1.8, jitter: 1.0,
          multiply: false, soft: false, fillAlpha: 0.92,
        });
      }
    }
    hatch(ctx, ellipsePts(cx - rx * 0.62, cy + ry * 0.22, rx * 0.24, ry * 0.4, 12), {
      rand, angle: -Math.PI / 4, gap: 4.5, alpha: 0.24,
    });

    // ---- 眼睛 ----
    const ex = cx + rx * 0.26, ey = cy - ry * 0.44;
    const ec = P.eye === "x" ? "x" : (P.eye === "closed" ? "closed" : (P.eye === "squint" ? "squint" : null));
    eyeBall(ctx, { x: ex - 27, y: ey + 5, w: 22, h: 24, closed: ec, look: 2, rand });
    eyeBall(ctx, {
      x: ex, y: ey, w: 30, h: 32, closed: ec, look: 4, rand,
      pupil: P.eye === "rage" ? "#8c2b1e" : C.ink,
    });
    stroke(ctx, [[ex - 42, ey - 14], [ex - 14, ey - 18]], { rand, width: 3.0, passes: 1, detail: 1 });
    stroke(ctx, [[ex - 12, ey - 21], [ex + 17, ey - 19]], { rand, width: 3.2, passes: 1, detail: 1 });

    // ---- 巨喙 ----
    const sx = cx + rx * 0.5, sy = cy + ry * 0.24;
    const mr = 12 + P.mouth * 13;
    shape(ctx, ellipsePts(sx + 6, sy, mr * 0.82, mr, 12), {
      rand, fill: "#43302a", line: C.ink, width: 2.4, jitter: 0.8, soft: false,
    });
    if (P.mouth > 0.15) {
      shape(ctx, ellipsePts(sx + 6, sy - mr * 0.92, mr, mr * 0.42, 10), {
        rand, fill: K.magRockD, line: C.ink, width: 1.9, jitter: 0.6, multiply: false,
      });
      shape(ctx, ellipsePts(sx + 6, sy + mr * 0.88, mr * 0.95, mr * 0.36, 10), {
        rand, fill: K.magRockD, line: C.ink, width: 1.9, jitter: 0.6, multiply: false,
      });
    }
    // 嘴里 / 刚吐出去的火球
    if (P.ball > 0.05) {
      const fired = P.ball >= 0.75;
      const bx2 = fired ? sx + 46 : sx + 8;
      const by2 = fired ? sy - 6 : sy + 2;
      flame(ctx, { rand, x: bx2, y: by2, r: 13, n: 4, col: "#e2622c", col2: "#f0a13c", line: "#8f3010" });
      if (fired) {
        stroke(ctx, [[bx2 - 30, by2 - 6], [bx2 - 14, by2 - 3]], { rand, width: 1.8, color: C.ink, alpha: 0.4, passes: 1 });
        stroke(ctx, [[bx2 - 28, by2 + 7], [bx2 - 13, by2 + 5]], { rand, width: 1.8, color: C.ink, alpha: 0.3, passes: 1 });
      }
    }
    // 扇形喷火
    if (P.fire > 0.05) {
      for (let i = 0; i < 3; i++) {
        const ang = -0.55 + i * 0.55;
        const bx3 = sx + Math.cos(ang) * (30 + 26 * P.fire);
        const by3 = sy + Math.sin(ang) * (30 + 26 * P.fire);
        flame(ctx, { rand, x: bx3, y: by3, r: 12 + i, n: 3, col: "#e2622c", col2: "#f0a13c", line: "#8f3010" });
      }
    }

    if (P.rotate) ctx.restore();

    if (P.slump) {
      hatch(ctx, ellipsePts(cx, -4, 96, 8, 16), { rand, angle: 0, gap: 5, alpha: 0.18 });
      stroke(ctx, [[cx - 100, -2], [cx + 96, -3]], { rand, width: 1.7, color: C.ink, alpha: 0.32, passes: 1, detail: 3 });
    }
  }

  const MAG_POSES = {
    idle1: { tent: 0.3 },
    idle2: { bob: -3, tent: 1.5, wob: 0.9, heat: 0.15 },

    walk1: { bob: -2, lean: 4, tent: 0.7, sway: 1.15, wob: 0.6 },
    walk2: { bob: 2, lean: 5, tent: 3.0, sway: 0.85, wob: 1.5 },
    walk3: { bob: -2, lean: 4, tent: 1.9, sway: 1.2, wob: 1.0 },
    walk4: { bob: 2, lean: 5, tent: 3.7, sway: 0.9, wob: 1.9 },

    // ★招牌一：扇形喷火球
    fire1: {
      bob: -5, lean: -9, crouch: 3, mouth: 0.5, ball: 0.4, heat: 0.5,
      tent: 0.2, sway: 0.6, wob: 0.2, eye: "squint",
    },
    fire2: {
      bob: -1, lean: 12, mouth: 1, ball: 1, fire: 1, heat: 0.9,
      tent: 1.6, sway: 1.3, wob: 1.0, eye: "rage",
    },

    // ★招牌二：跳砸
    jump1: { bob: 2, crouch: 12, squash: 0.8, tent: 0.4, sway: 1.3, wob: 0.6, mouth: 0.3, eye: "squint" },
    jump2: { bob: -6, lift: 22, squash: -0.25, tent: 0.1, sway: 0.7, wob: 0.3, mouth: 0.7, heat: 0.6, eye: "rage" },
    jump3: { crouch: 16, squash: 1.0, tent: 1.0, sway: 1.5, wob: 1.4, mouth: 0.5, heat: 0.8, eye: "rage" },

    // 二阶段：过热
    overheat: {
      bob: -6, lean: -4, mouth: 0.8, heat: 1.0, tent: 1.2, sway: 1.6, wob: 1.2,
      eye: "closed", ball: 0.3,
    },

    hurt: { lean: -14, crouch: 4, mouth: 0.85, eye: "closed", tent: 0.9, sway: 1.5, bob: 2, wob: 1.4, heat: 0.4 },
    dead: { slump: 1, eye: "x", mouth: 0.5, wob: 1.9, heat: 0.2 },
  };

  /* ============================================================
     5. 冰霜蝠王 —— 巨型寒冰蝙蝠：俯冲 + 冰锥雨 + 召唤蝠群
     ============================================================ */
  const KEE = { cy: -104 };

  const KEE_DEF = {
    bob: 0, alt: 34, flap: 0.7, rotate: 0, mouth: 0,
    eye: "open", claw: 0, tail: 0, wing: 1, screech: 0, ice: 0, swarm: 0, drop: 0,
  };

  /** 蝙蝠翼（与 monsters.js 的写法一致，翼膜换成冰蓝色） */
  function batWing(ctx, o) {
    const rand = o.rand, L = o.len, A = o.a;
    ctx.save();
    ctx.translate(o.x, o.y);
    if (o.dir >= 0) ctx.rotate(Math.PI / 2 - A);
    else { ctx.rotate(-(A + Math.PI / 2)); ctx.scale(-1, 1); }
    const pts = [
      [0, -L * 0.04],
      [L * 0.30, -L * 0.34],
      [L * 0.58, -L * 0.24],
      [L * 0.74, -L * 0.04],
      [L * 1.00, L * 0.03],
      [L * 0.72, L * 0.23],
      [L * 0.60, L * 0.10],
      [L * 0.40, L * 0.31],
      [L * 0.28, L * 0.16],
      [L * 0.11, L * 0.33],
      [0, L * 0.17],
    ];
    const opt = {
      rand, fill: o.fill, line: C.ink, width: o.width == null ? 2.3 : o.width, jitter: 1.3,
    };
    if (o.fillAlpha != null) opt.fillAlpha = o.fillAlpha;
    shape(ctx, pts, opt);
    stroke(ctx, [[0, 0], [L * 0.58, -L * 0.24]], { rand, width: 1.6, color: C.ink, alpha: 0.42, passes: 1, detail: 2 });
    stroke(ctx, [[0, 0], [L * 0.74, -L * 0.04]], { rand, width: 1.6, color: C.ink, alpha: 0.42, passes: 1, detail: 2 });
    stroke(ctx, [[0, 0], [L * 1.00, L * 0.03]], { rand, width: 1.8, color: C.ink, alpha: 0.55, passes: 1, detail: 2 });
    hatch(ctx, pts, { rand, angle: Math.PI / 5, gap: 5.5, alpha: 0.16 });
    // 翼骨指节上的冰晶（钉在翼膜顶点，不浮空）
    for (const v of [[0.30, -0.34, 13], [0.58, -0.24, 10]]) {
      const px = L * v[0], py = L * v[1];
      shape(ctx, [[px - 4.5, py + 3], [px, py - v[2]], [px + 4.5, py + 3]], {
        rand, fill: K.iceCrys, line: C.ink, width: 1.3, jitter: 0.4, multiply: false, soft: false, fillAlpha: 0.88,
      });
    }
    ctx.restore();
  }

  function drawFrostKeese(ctx, pose, seed) {
    const P = Object.assign({}, KEE_DEF, pose);
    const rand = seeded(seed);
    const skew = (rand() - 0.5) * 2.4;
    const cx = skew * 0.6;
    const cy = KEE.cy - P.alt + P.bob;

    if (P.rotate) { ctx.save(); ctx.translate(cx, cy); ctx.rotate(P.rotate); ctx.translate(-cx, -cy); }

    // ---- 远侧翼 ----
    batWing(ctx, {
      x: cx - 6, y: cy - 6, a: -0.95 - P.flap * 1.15, dir: -1, len: 124 * P.wing,
      fill: K.iceFurD, fillAlpha: 0.95, rand,
    });
    // ---- 尾膜 ----
    if (P.tail) {
      ribbon(ctx, [[cx - 14, cy + 20], [cx - 30, cy + 38], [cx - 40, cy + 50]], [16, 10, 4], {
        rand, fill: K.iceFurD, width: 2.0, jitter: 0.9, fillAlpha: 0.95,
      });
    }

    // ---- 耳朵 ----
    rig.ear(ctx, { x: cx - 12, y: cy - 14, len: 28, dir: -1, fill: K.iceFurD, line: C.ink, rand });
    rig.ear(ctx, { x: cx + 6, y: cy - 17, len: 24, dir: 1, fill: K.iceFur, line: C.ink, rand });

    // ---- 身体：大毛球 ----
    shape(ctx, blobPts(cx, cy, 26, 24, 0.5 + P.bob * 0.08, rand, 17, 0.5), {
      rand, fill: K.iceFur, line: C.ink, width: 2.8, jitter: 1.4, multiply: false, fillAlpha: 0.97,
    });
    hatch(ctx, ellipsePts(cx - 16, cy + 7, 13, 15, 11), { rand, angle: -Math.PI / 4, gap: 4.5, alpha: 0.24 });
    // 胸口浅毛
    shape(ctx, ellipsePts(cx + 8, cy + 12, 15, 13, 13), {
      rand, fill: C.cream, line: C.ink, width: 1.7, jitter: 0.9, multiply: false, soft: false, fillAlpha: 0.75,
    });
    // 头顶冰冠
    for (let i = 0; i < 5; i++) {
      const px = cx - 18 + i * 9;
      const hgt = 12 + (i === 2 ? 12 : (i === 1 || i === 3 ? 6 : 2));
      shape(ctx, [[px - 4, cy - 20], [px, cy - 20 - hgt], [px + 4, cy - 20]], {
        rand, fill: K.iceCrys, line: C.ink, width: 1.7, jitter: 0.5, multiply: false, soft: false, fillAlpha: 0.95,
      });
    }
    // ---- 独眼 ----
    const ec = P.eye === "x" ? "x" : (P.eye === "closed" ? "closed" : (P.eye === "squint" ? "squint" : null));
    shape(ctx, ellipsePts(cx + 8, cy - 4, 17, 17, 13), { rand, fill: K.iceFurD, line: C.ink, width: 1.7, jitter: 0.7 });
    eyeBall(ctx, {
      x: cx + 8, y: cy - 4, w: 28, h: 28, closed: ec, look: 5, rand,
      pupil: P.eye === "rage" ? "#3f7fa8" : C.ink,
    });
    stroke(ctx, [[cx - 12, cy - 21], [cx + 24, cy - 18]], { rand, width: 2.8, passes: 1, detail: 1 });

    // ---- 嘴 + 冰牙 ----
    if (P.mouth > 0.05) {
      shape(ctx, ellipsePts(cx + 12, cy + 17, 9 + P.mouth * 7, 5 + P.mouth * 8, 12), {
        rand, fill: "#3a3050", line: C.ink, width: 2.0, jitter: 0.6, soft: false,
      });
      shape(ctx, [[cx + 3, cy + 12], [cx + 6, cy + 23], [cx + 11, cy + 14]], { rand, fill: C.cream, line: C.ink, width: 1.4, jitter: 0.4, multiply: false, soft: false });
      shape(ctx, [[cx + 15, cy + 14], [cx + 19, cy + 25], [cx + 23, cy + 15]], { rand, fill: C.cream, line: C.ink, width: 1.4, jitter: 0.4, multiply: false, soft: false });
    }

    // ---- 利爪 ----
    if (P.claw > 0.05) {
      for (let i = 0; i < 3; i++) {
        const fx = cx + 6 + i * 9 + P.claw * 9;
        const fy = cy + 22 + i * 2 + P.claw * 7;
        const k = joint(fx, fy, 1.1 + i * 0.22, 20 + P.claw * 12);
        ribbon(ctx, [[cx + 2 + i * 6, cy + 14], [fx, fy], [k[0], k[1]]], [11, 8, 4], {
          rand, fill: K.iceFurD, width: 1.9, jitter: 0.7, cap: true,
        });
        shape(ctx, [[k[0] - 4, k[1] + 2], [k[0] + 2, k[1] + 16], [k[0] + 6, k[1] + 2]], {
          rand, fill: K.iceCrys, line: C.ink, width: 1.4, jitter: 0.4, multiply: false, soft: false,
        });
      }
    }

    // ---- 近侧翼 ----
    batWing(ctx, {
      x: cx + 10, y: cy + 6, a: 0.9 + P.flap * 1.2, dir: 1, len: 136 * P.wing,
      fill: K.iceWing, fillAlpha: 0.95, rand,
    });

    // ---- 冰锥雨 / 冰锥蓄力 ----
    if (P.ice > 0.05) {
      for (let i = 0; i < 6; i++) {
        const ix = cx - 90 + i * 36 + (rand() - 0.5) * 12;
        const iy = cy - 10 - rand() * 40 * P.ice;
        shape(ctx, [[ix - 8, iy], [ix, iy - 24], [ix + 8, iy]], {
          rand, fill: K.iceCrys, line: C.ink, width: 1.8, jitter: 0.6, multiply: false, soft: false, fillAlpha: 0.92,
        });
        stroke(ctx, [[ix, iy - 7], [ix, iy - 19]], { rand, width: 1.2, color: C.ink, alpha: 0.3, passes: 1, detail: 1 });
      }
    }
    // ---- 尖啸音波 ----
    if (P.screech > 0.05) {
      for (let i = 0; i < 3; i++) {
        const r = 34 + i * 26 + P.screech * 10;
        stroke(ctx, [
          [cx + 6 + Math.cos(-0.7) * r, cy - 6 + Math.sin(-0.7) * r],
          [cx + 6 + Math.cos(-0.2) * (r * 1.1), cy - 6 + Math.sin(-0.2) * (r * 1.1)],
          [cx + 6 + Math.cos(0.3) * r, cy - 6 + Math.sin(0.3) * r],
        ], { rand, width: 2.0, color: "#4a7fa6", alpha: 0.5 - i * 0.12, passes: 1, detail: 2 });
      }
    }
    // ---- 召唤来的小蝠 ----
    if (P.swarm > 0.05) {
      for (let i = 0; i < 2; i++) {
        const sx2 = cx - 78 - i * 30;
        const sy2 = cy + 30 + i * 24;
        batWing(ctx, { x: sx2 - 4, y: sy2, a: -1.3 - i * 0.3, dir: -1, len: 20, fill: "#6b5188", rand, width: 1.6 });
        shape(ctx, blobPts(sx2, sy2, 8, 7.5, 0.4, rand, 12, 0.5), {
          rand, fill: "#9376b5", line: C.ink, width: 1.8, jitter: 0.8, multiply: false, fillAlpha: 0.95,
        });
        batWing(ctx, { x: sx2 + 3, y: sy2 + 2, a: 1.2 + i * 0.3, dir: 1, len: 23, fill: "#9376b5", rand, width: 1.6 });
      }
    }

    if (P.rotate) ctx.restore();

    if (P.alt < 20) {
      shape(ctx, ellipsePts(cx, -4, 54, 11, 14), {
        rand, fill: K.iceCrys, line: C.ink, width: 1.8, jitter: 1.0, multiply: false, soft: true, blur: 4, fillAlpha: 0.4,
      });
      hatch(ctx, ellipsePts(cx, -3, 50, 8, 14), { rand, angle: 0, gap: 5, alpha: 0.2 });
    }
    if (P.drop) {
      stroke(ctx, [[cx - 40, -3], [cx + 40, -4]], { rand, width: 2.0, color: C.ink, alpha: 0.3, passes: 1, detail: 3 });
    }
  }

  const KEE_POSES = {
    idle1: { alt: 26, flap: 0.78 },
    idle2: { alt: 22, flap: 0.3, bob: -3, tail: 1 },

    fly1: { alt: 24, flap: 1.0, bob: -3, tail: 1 },
    fly2: { alt: 30, flap: 0.5, bob: 1, tail: 1 },
    fly3: { alt: 26, flap: 0.0, bob: -1, tail: 1 },
    fly4: { alt: 20, flap: 0.54, bob: 3, tail: 1 },

    // ★招牌一：俯冲
    dive1: {
      alt: 26, flap: 1.0, rotate: -0.36, bob: -2, mouth: 0.3, tail: 1, wing: 0.8, eye: "squint",
    },
    dive2: {
      alt: 12, flap: 0.34, rotate: 0.62, bob: 0, mouth: 1, claw: 1, wing: 0.56, tail: 1, eye: "rage",
    },

    // ★招牌二：冰锥雨
    ice1: {
      alt: 30, flap: 0.9, rotate: -0.16, bob: -2, wing: 0.95, ice: 0.25, mouth: 0.2, tail: 1, eye: "closed",
    },
    ice2: {
      alt: 26, flap: 0.16, rotate: 0.1, bob: 2, wing: 1.02, ice: 1, mouth: 0.6, tail: 1, eye: "rage",
    },

    // 召唤蝠群
    call1: { alt: 28, flap: 1.05, rotate: -0.18, bob: -3, mouth: 1, screech: 1, tail: 1, eye: "closed" },
    call2: { alt: 26, flap: 0.36, rotate: 0.06, bob: 1, mouth: 0.5, screech: 0.5, swarm: 1, tail: 1, eye: "rage" },

    hurt: { alt: 20, flap: 0.22, rotate: -0.66, bob: 3, eye: "closed", mouth: 0.7, claw: 0.3, wing: 0.9 },
    dead: { alt: 0, flap: -0.3, rotate: 1.4, eye: "x", mouth: 0.6, claw: 0.15, bob: 4, drop: 1 },
  };

  /* ============================================================
     6. 湖之蛇 —— 长条蛇形：只有上半身探出水面，其余是水里的盘绕
     ============================================================ */
  const SER = { headY: -158, waterY: -14 };

  const SER_DEF = {
    rise: 0, reach: 0, headTilt: 0, curl: 0, rotate: 0, wave: 0.4, lean: 0,
    spout: 0, spray: 0, eye: "open", fin: 1, sink: 0, glow: 0, drop: 0,
  };

  /** 水面：一波浪线 + 波纹 + 几圈露出水面的蛇身 */
  function waterLine(ctx, o) {
    const rand = o.rand, y = o.y;
    const pts = [];
    const n = 14;
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      pts.push([o.x0 + (o.x1 - o.x0) * t, y + Math.sin(t * 9 + o.wave) * 4 + Math.sin(t * 21 + o.wave * 2) * 1.8]);
    }
    shape(ctx, pts.concat([[o.x1, 8], [o.x0, 8]]), {
      rand, fill: C.blue, line: C.ink, width: 2.4, jitter: 1.2, fillAlpha: 0.42,
    });
    stroke(ctx, pts, { rand, width: 2.4, color: C.ink, alpha: 0.8, passes: 1, detail: 2 });
    for (let i = 0; i < 5; i++) {
      const sx = o.x0 + 20 + i * 46 + (rand() - 0.5) * 12;
      stroke(ctx, [[sx, y + 7], [sx + 22, y + 6]], { rand, width: 1.7, color: C.ink, alpha: 0.3, passes: 1, detail: 2 });
    }
  }

  function drawLakeSerpent(ctx, pose, seed) {
    const P = Object.assign({}, SER_DEF, pose);
    const rand = seeded(seed);
    const skew = (rand() - 0.5) * 3;
    const rise = P.rise;
    const base = [-62 + P.lean, SER.waterY + 10 + P.sink * 52];
    const c1 = [-16 + P.reach * 0.5, -78 - rise * 0.35 + P.curl * 10];
    const c2 = [-96 + P.reach * 0.2, -188 - rise * 0.8 + P.curl * 14];
    const headBase = [14 + P.reach, SER.headY - rise];

    const spine = [];
    const N = 9;
    for (let i = 0; i <= N; i++) {
      const t = i / N;
      const mt = 1 - t;
      const x = mt * mt * mt * base[0] + 3 * mt * mt * t * c1[0] + 3 * mt * t * t * c2[0] + t * t * t * headBase[0];
      const y = mt * mt * mt * base[1] + 3 * mt * mt * t * c1[1] + 3 * mt * t * t * c2[1] + t * t * t * headBase[1];
      const wv = Math.sin(t * 4.6 + P.wave * 3) * 9 * (0.35 + t * 0.7);
      spine.push([x + wv + skew, y - wv * 0.35]);
    }
    const ws = [56, 53, 49, 45, 41, 37, 33, 29, 26, 24];

    if (P.rotate) { ctx.save(); ctx.translate(0, -70); ctx.rotate(P.rotate); ctx.translate(0, 70); }

    // ---- 背鳍（先画，露在身体外） ----
    if (P.fin) {
      for (let i = 1; i <= 6; i++) {
        const p = spine[i];
        const h = 30 - i * 2;
        shape(ctx, [
          [p[0] - 15, p[1] - ws[i] * 0.3],
          [p[0] - 4 + i * 1.5, p[1] - ws[i] * 0.3 - h],
          [p[0] + 14, p[1] - ws[i] * 0.34],
        ], { rand, fill: K.serFin, line: C.ink, width: 2.2, jitter: 0.9 });
      }
    }

    // ---- 蛇身 ----
    ribbon(ctx, spine, ws, { rand, fill: K.serHide, width: 2.8, jitter: 1.3 });
    ribbon(ctx, spine.map((p, i) => [p[0], p[1] + ws[i] * 0.26]), ws.map((w) => w * 0.44), {
      rand, fill: K.serBelly, width: 1.6, jitter: 0.9, multiply: false, soft: false, fillAlpha: 0.62,
    });
    // 鳞纹
    for (let i = 1; i < spine.length; i++) {
      const p = spine[i];
      const w = ws[i] * 0.46;
      stroke(ctx, [[p[0] - w, p[1] - 3], [p[0], p[1] + 3], [p[0] + w, p[1] - 3]], {
        rand, width: 1.7, color: C.ink, alpha: 0.32, passes: 1, detail: 2,
      });
    }
    hatch(ctx, ellipsePts(spine[2][0] - ws[2] * 0.44, spine[2][1] + 6, 13, 20, 12), {
      rand, angle: -Math.PI / 4, gap: 5, alpha: 0.22,
    });

    // ---- 头 ----
    const hb = headBase;
    const prev = spine[spine.length - 2];
    let ha = Math.atan2(hb[1] - prev[1], hb[0] - prev[0]) - Math.PI / 2;
    ha += 0.9 + P.headTilt * 0.6;
    ctx.save();
    ctx.translate(hb[0], hb[1]);
    ctx.rotate(ha);
    const jw = P.jaw;
    // 头冠
    shape(ctx, [[-22, -22], [6, -48], [36, -40], [48, -16], [14, -18]], {
      rand, fill: K.serFin, line: C.ink, width: 2.4, jitter: 1.0,
    });
    // 颅 + 吻
    shape(ctx, [
      [-33, -26], [28, -29], [66, -14], [80, 3], [58, 18], [6, 20], [-33, 10],
    ], { rand, fill: K.serHide, line: C.ink, width: 2.8, jitter: 1.2 });
    shape(ctx, [[-26, 3], [70, -3], [78, 6], [54, 17], [-24, 15]], {
      rand, fill: K.serBelly, line: C.ink, width: 1.8, jitter: 0.8, multiply: false, soft: false, fillAlpha: 0.6,
    });
    // 上排牙
    for (let i = 0; i < 7; i++) {
      const tx = -16 + i * 14;
      shape(ctx, [[tx, 14], [tx + 5, 29], [tx + 10, 14]], {
        rand, fill: C.cream, line: C.ink, width: 1.5, jitter: 0.4, multiply: false, soft: false,
      });
    }
    // 下颌
    ctx.save();
    ctx.translate(-12, 19);
    ctx.rotate(jw * 0.8);
    shape(ctx, [[-22, -5], [70, -4], [64, 16], [-22, 19]], {
      rand, fill: K.serHideD, line: C.ink, width: 2.5, jitter: 1.0,
    });
    for (let i = 0; i < 6; i++) {
      const tx = -12 + i * 14;
      shape(ctx, [[tx, 0], [tx + 5, -15], [tx + 10, 0]], {
        rand, fill: "#f3ead2", line: C.ink, width: 1.5, jitter: 0.4, multiply: false, soft: false,
      });
    }
    ctx.restore();
    if (jw > 0.05) {
      shape(ctx, [[-12, 16], [52, 15], [42, 19 + jw * 22], [-10, 19 + jw * 16]], {
        rand, fill: "#4a2b2b", line: C.ink, width: 1.7, jitter: 0.6, soft: false,
      });
    }
    // 眼
    const ec = P.eye === "x" ? "x" : (P.eye === "closed" ? true : (P.eye === "squint" ? "squint" : null));
    eyeBall(ctx, { x: 22, y: -14, w: 25, h: 25, closed: ec, look: 4, rand, pupil: P.eye === "rage" ? "#b8452c" : C.ink });
    eyeBall(ctx, { x: -14, y: -17, w: 16, h: 16, closed: ec, look: 2.5, rand });
    stroke(ctx, [[2, -30], [40, -27]], { rand, width: 2.8, passes: 1, detail: 1 });
    // 龙须
    for (let i = 0; i < 2; i++) {
      const sp = [[-30, -8 + i * 16], [-58, -14 + i * 22], [-86, -6 + i * 36], [-110, 14 + i * 40]];
      ribbon(ctx, sp, [10, 7.5, 5.5, 3], { rand, fill: K.serFin, width: 1.8, jitter: 0.7, cap: true });
    }
    hatch(ctx, ellipsePts(-30, -6, 18, 15, 11), { rand, angle: Math.PI / 4, gap: 5, alpha: 0.22 });
    ctx.restore();

    // ---- 水柱（从嘴里喷出来） ----
    if (P.spout > 0.05) {
      const sx = hb[0] + 44;
      const sy = hb[1] + 6;
      const top = Math.max(-268, sy - 72 * P.spout);
      ribbon(ctx, [
        [sx, sy], [sx + 12, (sy + top) / 2 + 12], [sx + 5, (sy + top) / 2 - 12], [sx + 2, top],
      ], [30, 26, 30, 38], {
        rand, fill: C.blue, width: 2.4, jitter: 1.2, fillAlpha: 0.72, multiply: false, line: "#3d6a94",
      });
      for (let i = 0; i < 7; i++) {
        const dx = sx + (rand() - 0.5) * 44;
        const dy = top + rand() * 46 * P.spout;
        shape(ctx, ellipsePts(dx, dy, 7 + rand() * 8, 9 + rand() * 10, 10), {
          rand, fill: C.blue, line: "#3d6a94", width: 1.5, jitter: 0.8,
          multiply: false, soft: true, blur: 2, fillAlpha: 0.6,
        });
      }
    }
    if (P.spray > 0.05) {
      for (let i = 0; i < 4; i++) {
        const ang = -0.5 + i * 0.34;
        const dx = hb[0] + 56 + Math.cos(ang) * 46 * P.spray;
        const dy = hb[1] + Math.sin(ang) * 56 * P.spray;
        shape(ctx, ellipsePts(dx, dy, 11, 15, 11), {
          rand, fill: C.blue, line: "#3d6a94", width: 1.7, jitter: 0.8, multiply: false, soft: true, blur: 2, fillAlpha: 0.72,
        });
      }
    }
    if (P.glow > 0.05) {
      for (let i = 0; i < 3; i++) {
        shape(ctx, ellipsePts(hb[0] + 46 + i * 22, hb[1] + 14, 12 - i * 2, 12 - i * 2, 10), {
          rand, fill: K.serFin, line: C.ink, width: 1.6, jitter: 0.6,
          multiply: false, soft: true, blur: 3, fillAlpha: 0.6,
        });
      }
    }

    if (P.rotate) ctx.restore();

    // ---- 露出水面的两段盘绕 ----
    for (const hp of [[-86, 1], [74, -0.6]]) {
      const hx0 = hp[0];
      const sp = [];
      for (let i = 0; i <= 5; i++) {
        const t = i / 5;
        sp.push([hx0 - 28 + t * 56, -6 - Math.sin(t * Math.PI) * 28 * hp[1]]);
      }
      ribbon(ctx, sp, [26, 30, 32, 32, 30, 26], {
        rand, fill: K.serHideD, line: C.ink, width: 2.4, jitter: 1.1, fillAlpha: 0.96,
      });
      for (let i = 1; i < 5; i++) {
        stroke(ctx, [
          [sp[i][0], sp[i][1] - 14],
          [sp[i][0] + 3, sp[i][1] + 15],
        ], { rand, width: 1.8, color: C.ink, alpha: 0.35, passes: 1, detail: 1 });
      }
    }

    // ---- 水面（压在最前，蛇从水里出来） ----
    waterLine(ctx, { rand, x0: -130, x1: 130, y: -4, wave: P.wave * 2 });
    for (let i = 0; i < 7; i++) {
      const sx = -116 + i * 36;
      stroke(ctx, [[sx, 12], [sx + 24, 11]], {
        rand, width: 1.7, color: C.ink, alpha: 0.26, passes: 1, detail: 2,
      });
    }
    // 入水处的涟漪
    for (let i = 0; i < 3; i++) {
      shape(ctx, ellipsePts(base[0], -2, 34 + i * 15, 8 + i * 3.6, 13), {
        rand, fill: C.paper, line: C.ink, width: 1.6, jitter: 1.0,
        multiply: false, soft: false, fillAlpha: 0,
      });
    }
  }

  const SER_POSES = {
    idle1: { rise: 10, wave: 0.2 },
    idle2: { rise: 22, wave: 1.3, headTilt: -0.14, reach: 5 },

    swim1: { rise: 30, wave: 0.5, reach: 10, curl: 0.4, jaw: 0.12 },
    swim2: { rise: 42, wave: 1.9, reach: 18, curl: -0.6, headTilt: 0.12 },
    swim3: { rise: 24, wave: 3.0, reach: -6, curl: 0.8, lean: -8 },
    swim4: { rise: 36, wave: 4.2, reach: 12, curl: -0.3, jaw: 0.1 },

    // ★招牌一：水柱 —— 缩回去吸水 → 抬头喷出冲天水柱
    jet1: {
      rise: -12, reach: -12, headTilt: 0.3, jaw: 0.4, wave: 0.6, glow: 0.5, eye: "closed", sink: 0.2,
    },
    jet2: {
      rise: 18, reach: 8, headTilt: -0.34, jaw: 1.15, spout: 1, wave: 1.0, eye: "rage",
    },

    // ★招牌二：横扫 —— 头甩到身后再横着扫过整个身前
    sweep1: {
      rise: 20, reach: -32, headTilt: -0.3, jaw: 0.5, curl: 1.2, lean: -16, wave: 1.4, eye: "squint",
    },
    sweep2: {
      rise: 12, reach: 44, headTilt: 0.34, jaw: 1.05, curl: -1.0, lean: 14, wave: 2.2, eye: "rage",
    },

    // 吐水箭
    spray1: { rise: 28, reach: -8, headTilt: 0.2, jaw: 0.5, glow: 0.4, wave: 0.8, eye: "squint" },
    spray2: { rise: 24, reach: 22, headTilt: -0.06, jaw: 1.0, spray: 1, wave: 1.1, eye: "rage" },

    // 沉下去（burrow 用）
    sink1: { rise: -54, reach: -18, sink: 0.42, headTilt: 0.34, wave: 1.6, eye: "squint", jaw: 0.3 },
    sink2: { rise: -142, reach: -26, sink: 0.7, headTilt: 0.5, wave: 2.4, eye: "closed", jaw: 0.1 },

    hurt: { rise: 2, reach: -22, headTilt: -0.5, jaw: 1.0, eye: "closed", wave: 2.2, lean: -10 },
    dead: {
      rise: -16, reach: -28, headTilt: 0.62, jaw: 1.25, eye: "x", wave: 3.2, rotate: 0.42,
      sink: 0.34, spray: 0.5, drop: 1,
    },
  };

  /* ============================================================
     7. 岩石巨人 —— 一堆石头拼的：巨石当拳，胸口一块发光矿脉
     ============================================================ */
  /** 不规则石块轮廓 */
  function rockPts(cx, cy, rx, ry, rand, segs, seedA) {
    const n = segs || 8;
    const pts = [];
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + (seedA || 0);
      const r = 0.76 + rand() * 0.42;
      pts.push([cx + Math.cos(a) * rx * r, cy + Math.sin(a) * ry * r]);
    }
    return pts;
  }

  const TAL = { torsoY: -152, headY: -226, shY: -188, hipY: -98, cx: 6 };

  const TAL_DEF = {
    bob: 0, crouch: 0, lean: 0, rotate: 0,
    armB: [0.3, 0.5], armF: [0.2, 0.4], legB: [0.1, 0.04], legF: [-0.1, -0.04],
    hold: 0, throwA: 0, ore: 0.35, chunk: 0, eye: "open", crumble: 0, boulder: 0, shake: 0,
  };

  function drawStoneTalus(ctx, pose, seed) {
    const P = Object.assign({}, TAL_DEF, pose);
    const rand = seeded(seed);
    const shake = (rand() - 0.5) * 3 * P.shake;
    const bx = TAL.cx + P.lean * 0.9 + shake;
    const torsoY = TAL.torsoY + P.bob + P.crouch;
    const headY = TAL.headY + P.bob + P.crouch * 1.2;
    const shY = TAL.shY + P.bob + P.crouch;
    const hipY = TAL.hipY + P.bob + P.crouch;

    if (P.rotate) { ctx.save(); ctx.translate(bx, -70); ctx.rotate(P.rotate); ctx.translate(-bx, 70); }

    // ---- 远侧臂（一摞石头） ----
    {
      const segs = [[bx - 54, shY + 4, 26, 22], [bx - 66, shY + 48, 23, 20], [bx - 62, shY + 92, 21, 18]];
      let ex = 0, ey = 0;
      for (const s of segs) {
        const p = rockPts(s[0] + P.armB[0] * 6, s[1], s[2], s[3], rand, 7, 0.4);
        shape(ctx, p, { rand, fill: K.talRockD, line: C.ink, width: 2.4, jitter: 1.2 });
        ex = s[0]; ey = s[1];
      }
      shape(ctx, rockPts(ex - 4, ey + 42, 30, 27, rand, 8, 1.1), {
        rand, fill: K.talRockD, line: C.ink, width: 2.6, jitter: 1.3,
      });
    }

    // ---- 远侧腿 ----
    {
      const k = joint(bx - 26, hipY, P.legB[0], 50);
      const f = joint(k[0], k[1], P.legB[1], 50);
      shape(ctx, rockPts(bx - 26, (hipY + k[1]) / 2, 24, 28, rand, 7, 0.2), {
        rand, fill: K.talRockD, line: C.ink, width: 2.4, jitter: 1.1,
      });
      shape(ctx, rockPts(k[0], (k[1] + f[1]) / 2, 21, 26, rand, 7, 0.9), {
        rand, fill: K.talRockD, line: C.ink, width: 2.3, jitter: 1.0,
      });
      shape(ctx, rockPts(f[0] + 4, f[1] - 6, 28, 15, rand, 7, 1.6), {
        rand, fill: K.talRockD, line: C.ink, width: 2.3, jitter: 1.0,
      });
    }

    // ---- 躯干：一块大石 + 几块小石 ----
    const torso = rockPts(bx, torsoY, 72, 62, rand, 9, 0.5);
    shape(ctx, torso, { rand, fill: K.talRock, line: C.ink, width: 3.0, jitter: 1.5 });
    // 胸口矿脉
    shape(ctx, rockPts(bx + 14, torsoY + 6, 30, 24, rand, 8, 2.1), {
      rand, fill: K.talOre, line: C.ink, width: 2.4, jitter: 1.0,
      multiply: false, soft: false, fillAlpha: 0.55 + P.ore * 0.45,
    });
    for (let i = 0; i < 4; i++) {
      const a = -1.4 + i * 0.7;
      stroke(ctx, [
        [bx + 14, torsoY + 6],
        [bx + 14 + Math.cos(a) * 20, torsoY + 6 + Math.sin(a) * 18],
      ], { rand, width: 2.0, color: C.ink, alpha: 0.5, passes: 1, detail: 1 });
    }
    // 石头接缝
    cracks(ctx, { rand, x: bx, y: torsoY, r: 70, n: 5, a0: -2.6, spread: 4.0, color: C.ink, width: 2.2, alpha: 0.4 });
    // 苔藓
    shape(ctx, rockPts(bx - 26, torsoY - 46, 30, 14, rand, 8, 0.3), {
      rand, fill: K.talMoss, line: C.ink, width: 2.2, jitter: 1.1,
    });
    hatch(ctx, rockPts(bx - 44, torsoY + 30, 24, 22, rand, 7, 0.7), {
      rand, angle: -Math.PI / 4, gap: 5, alpha: 0.26,
    });

    // ---- 近侧腿 ----
    {
      const k = joint(bx + 22, hipY, P.legF[0], 50);
      const f = joint(k[0], k[1], P.legF[1], 50);
      shape(ctx, rockPts(bx + 22, (hipY + k[1]) / 2, 27, 31, rand, 7, 1.3), {
        rand, fill: K.talRock, line: C.ink, width: 2.6, jitter: 1.2,
      });
      shape(ctx, rockPts(k[0], (k[1] + f[1]) / 2, 23, 28, rand, 7, 2.0), {
        rand, fill: K.talRock, line: C.ink, width: 2.5, jitter: 1.1,
      });
      shape(ctx, rockPts(f[0] + 5, f[1] - 6, 31, 16, rand, 7, 2.6), {
        rand, fill: K.talRock, line: C.ink, width: 2.5, jitter: 1.1,
      });
    }

    // ---- 头：一块小石 + 独眼 ----
    const hx = bx + 10, hyy = headY;
    shape(ctx, rockPts(hx, hyy, 38, 33, rand, 8, 1.9), {
      rand, fill: K.talRock, line: C.ink, width: 2.7, jitter: 1.3,
    });
    shape(ctx, rockPts(hx - 16, hyy - 26, 18, 10, rand, 7, 0.8), {
      rand, fill: K.talMoss, line: C.ink, width: 2.0, jitter: 0.9,
    });
    const ec = P.eye === "x" ? "x" : (P.eye === "closed" ? true : (P.eye === "squint" ? "squint" : null));
    shape(ctx, ellipsePts(hx + 6, hyy - 2, 16, 15, 12), {
      rand, fill: "#3b352c", line: C.ink, width: 2.0, jitter: 0.7,
    });
    glowEye(ctx, {
      x: hx + 6, y: hyy - 2, r: 10, glow: P.eye === "rage" ? "#f0a13c" : K.talOre,
      closed: ec, rand, lookX: 2,
    });
    stroke(ctx, [[hx - 10, hyy - 20], [hx + 24, hyy - 16]], { rand, width: 2.6, passes: 1, detail: 1 });
    cracks(ctx, { rand, x: hx + 4, y: hyy + 8, r: 34, n: 3, a0: 0.2, spread: 2.4, color: C.ink, width: 2.0, alpha: 0.42 });

    // ---- 近侧臂 ----
    {
      const isThrow = P.throwA;
      const A1 = 35, A2 = 32;
      const elbow = [bx + 54 + Math.sin(P.armF[0]) * A1, shY + 4 + Math.cos(P.armF[0]) * A1];
      const hand = [elbow[0] + Math.sin(P.armF[1]) * A2, elbow[1] + Math.cos(P.armF[1]) * A2];
      void isThrow;
      shape(ctx, rockPts(bx + 54, shY + 8, 30, 26, rand, 7, 2.4), {
        rand, fill: K.talRock, line: C.ink, width: 2.6, jitter: 1.2,
      });
      shape(ctx, rockPts(elbow[0], elbow[1] + 22, 26, 24, rand, 7, 0.6), {
        rand, fill: K.talRock, line: C.ink, width: 2.5, jitter: 1.1,
      });
      // 拳头（更大）
      shape(ctx, rockPts(hand[0], hand[1] + 20, 26, 24, rand, 8, 1.4), {
        rand, fill: K.talRock, line: C.ink, width: 2.8, jitter: 1.4,
      });
      cracks(ctx, { rand, x: hand[0], y: hand[1] + 22, r: 34, n: 4, a0: -2.4, spread: 3.4, color: C.ink, width: 2.0, alpha: 0.4 });
      if (P.boulder > 0.05) {
        // 手里的大石
        boulder(ctx, { x: hand[0] + 4, y: hand[1] + 8, r: 22, rand, fill: K.talRock, width: 2.8 });
      }
    }

    // ---- 落石 / 碎块 ----
    if (P.chunk > 0.05) {
      for (let i = 0; i < 4; i++) {
        const px = bx + 30 + i * 26 + (rand() - 0.5) * 14;
        const py = torsoY - 40 + rand() * 70;
        shape(ctx, rockPts(px, py, 12 + rand() * 8, 12 + rand() * 8, rand, 6, i), {
          rand, fill: K.talRock, line: C.ink, width: 2.2, jitter: 1.0,
        });
      }
    }
    if (P.crumble > 0.05) {
      for (let i = 0; i < 5; i++) {
        const px = -80 + i * 40 + (rand() - 0.5) * 20;
        const py = -8 - rand() * 12;
        shape(ctx, rockPts(px, py, 10 + rand() * 9, 7 + rand() * 6, rand, 6, i * 1.3), {
          rand, fill: K.talRockD, line: C.ink, width: 2.0, jitter: 0.9,
        });
      }
    }

    if (P.rotate) ctx.restore();
  }

  const TAL_POSES = {
    idle1: { ore: 0.35 },
    idle2: { bob: -3, armB: [0.36, 0.56], armF: [0.16, 0.36], ore: 0.5 },

    walk1: { bob: -3, lean: 3, legB: [0.5, 0.1], legF: [-0.44, -0.1], armB: [-0.3, -0.1], armF: [0.5, 0.8], shake: 1 },
    walk2: { bob: 4, lean: 4, legB: [0.14, -0.5], legF: [-0.1, 0.46], armB: [0.2, 0.44], armF: [0.22, 0.44], shake: 1 },
    walk3: { bob: -3, lean: 3, legB: [-0.44, -0.1], legF: [0.5, 0.1], armB: [0.44, 0.8], armF: [-0.3, -0.06], shake: 1 },
    walk4: { bob: 4, lean: 4, legB: [-0.1, 0.46], legF: [0.14, -0.5], armB: [0.3, 0.5], armF: [0.1, 0.3], shake: 1 },

    // ★招牌一：扔巨石
    throw1: {
      bob: -4, lean: -12, crouch: 3, ore: 0.8, boulder: 1, shake: 1,
      armF: [-1.35, -2.2], armB: [-0.6, -0.2], eye: "squint",
      legB: [0.36, 0.08], legF: [-0.32, -0.08],
    },
    throw2: {
      bob: 0, lean: 14, crouch: 4, ore: 1, boulder: 0, chunk: 0.3, shake: 1,
      armF: [0.96, 1.18], armB: [0.5, 0.15], eye: "rage",
      legB: [0.56, 0.12], legF: [-0.52, -0.12],
    },

    // ★招牌二：震地
    smash1: {
      bob: -4, crouch: -6, lean: -6, ore: 1, shake: 1,
      armB: [-0.95, -1.35], armF: [-0.9, -1.3], eye: "squint",
      legB: [0.4, 0.4], legF: [-0.4, -0.4],
    },
    smash2: {
      bob: 6, crouch: 16, lean: 8, ore: 1, chunk: 0.8, shake: 1,
      armB: [0.95, 1.15], armF: [0.9, 1.1], eye: "rage",
      legB: [0.7, 0.22], legF: [-0.66, -0.22],
    },

    // 二阶段：散架后重新拼起来
    assemble1: {
      bob: 10, crouch: 22, crumble: 1, ore: 0.9, oreDim: 1, eye: "closed",
      armB: [0.9, 1.2], armF: [0.85, 1.15], legB: [0.2, 0.4], legF: [-0.2, -0.4],
    },
    assemble2: {
      bob: -6, crouch: -8, crumble: 0.25, ore: 1, shake: 1, eye: "rage",
      armB: [-1.1, -1.6], armF: [-1.05, -1.55], legB: [0.3, 0.1], legF: [-0.3, -0.1],
    },

    // 近身抡拳
    punch1: { bob: -2, lean: -10, crouch: 2, ore: 0.6, armF: [-1.4, -2.2], armB: [-0.5, -0.1], eye: "squint" },
    punch2: { bob: 1, lean: 13, crouch: 5, ore: 0.9, armF: [0.98, 1.2], armB: [0.5, 0.16], eye: "rage" },

    hurt: {
      bob: 2, lean: -14, crouch: 5, ore: 0.15, chunk: 0.5, eye: "closed", shake: 1,
      armB: [-1.0, -1.4], armF: [-0.95, -1.35], legB: [-0.3, 0.2], legF: [0.34, -0.2],
    },
    dead: {
      rotate: -1.35, crouch: 26, crumble: 1, ore: 0, eye: "x",
      armB: [0.9, 1.4], armF: [-0.9, -1.4], legB: [0.4, 0.3], legF: [-0.4, -0.3],
    },
  };

  /* ============================================================
     8. 骷髅王 —— 戴王冠的巨型骷髅，一柄巨剑 + 一件破披风
     ============================================================ */
  const STA = { headY: -222, shY: -196, hipY: -108, cx: 4 };

  const STA_DEF = {
    bob: 0, crouch: 0, lean: 0, headTilt: 0, rotate: 0,
    armB: [0.34, 0.6], armF: [0.2, 0.42],
    legB: [0.12, 0.04], legF: [-0.12, -0.04],
    swordA: 1.2, swordLen: 70, jaw: 0, eye: "open",
    glow: 0, glowHand: 0, drop: 0, cape: 1, wave: 0.3,
  };

  function drawStalfosKing(ctx, pose, seed) {
    const P = Object.assign({}, STA_DEF, pose);
    const rand = seeded(seed);
    const skew = (rand() - 0.5) * 3;
    const bx = STA.cx + P.lean * 0.8;
    const hipY = STA.hipY + P.bob + P.crouch;
    const shY = STA.shY + P.bob + P.crouch;
    const hx = bx + 6 + skew * 0.4;
    const hy = STA.headY + P.bob + P.crouch + P.headTilt * 12;

    if (P.rotate) { ctx.save(); ctx.translate(bx, -60); ctx.rotate(P.rotate); ctx.translate(-bx, 60); }

    // ---- 披风（最先画，压在身后） ----
    if (P.cape) {
      cape(ctx, {
        x: bx - 10, y: shY - 6, dx: -96, dy: 116, flare: 16, sag: 16, wave: P.wave,
        w: 92, fill: K.staRobe, rand,
      });
      cape(ctx, {
        x: bx + 4, y: shY - 2, dx: -70, dy: 108, flare: 10, sag: 12, wave: P.wave + 1.2,
        w: 70, fill: K.staRobeD, rand,
      });
    }

    // ---- 远侧臂 ----
    rig.limb(ctx, {
      x: bx - 26, y: shY + 4, a1: P.armB[0], l1: 42, a2: P.armB[1], l2: 40,
      w1: 13, w2: 11, w3: 9, fill: K.staBoneD, line: C.ink, rand, jointDot: false, lw: 2.0,
    });

    // ---- 远侧腿 ----
    {
      const k = joint(bx - 14, hipY, P.legB[0], 54);
      const f = joint(k[0], k[1], P.legB[1], 54);
      rig.limb(ctx, {
        x: bx - 14, y: hipY, a1: P.legB[0], l1: 54, a2: P.legB[1], l2: 54,
        w1: 15, w2: 12, w3: 9, fill: K.staBoneD, line: C.ink, rand, jointDot: false, lw: 2.0,
      });
      shape(ctx, capsulePts([f[0] - 10, f[1] - 4], [f[0] + 14, f[1] - 3], 17, 12, 4), {
        rand, fill: K.staBoneD, line: C.ink, width: 2.2, jitter: 0.8,
      });
    }

    // ---- 骨盆 ----
    shape(ctx, [
      [bx - 30, hipY - 14], [bx + 30, hipY - 16], [bx + 22, hipY + 12], [bx - 22, hipY + 10],
    ], { rand, fill: K.staBone, line: C.ink, width: 2.6, jitter: 1.1, multiply: false, soft: false, fillAlpha: 0.97 });
    shape(ctx, ellipsePts(bx + 2, hipY + 6, 9, 12, 11), { rand, fill: "#cbbb96", line: C.ink, width: 1.8, jitter: 0.6 });

    // ---- 胸腔 ----
    {
      const yTop = shY - 4, yBot = hipY - 16, w = 68;
      shape(ctx, [
        [bx - w * 0.32, yTop + 2], [bx + w * 0.5, yTop], [bx + w * 0.44, yBot], [bx - w * 0.36, yBot - 2],
      ], { rand, fill: K.staBone, line: C.ink, width: 2.8, jitter: 1.3, multiply: false, soft: false, fillAlpha: 0.97 });
      stroke(ctx, [[bx - w * 0.26, yTop + 8], [bx + w * 0.46, yTop + 12]], { rand, width: 2.2, color: C.ink, alpha: 0.45, passes: 1, detail: 2 });
      for (let i = 0; i < 4; i++) {
        const t = i / 3;
        const yy = yTop + (yBot - yTop) * (0.2 + t * 0.62);
        const ww = w * (0.52 + t * 0.08);
        stroke(ctx, [[bx - ww * 0.34, yy - 6], [bx + ww * 0.16, yy], [bx + ww * 0.56, yy + 11]], {
          rand, width: 2.2, color: C.ink, alpha: 0.6, passes: 1, detail: 2,
        });
      }
      hatch(ctx, ellipsePts(bx - w * 0.4, (yTop + yBot) / 2, w * 0.16, (yBot - yTop) * 0.4, 12), {
        rand, angle: -Math.PI / 4, gap: 5, alpha: 0.22,
      });
    }

    // ---- 肩甲 ----
    shape(ctx, [
      [bx - 30, shY - 16], [bx + 40, shY - 12], [bx + 46, shY + 10], [bx - 28, shY + 6],
    ], { rand, fill: C.stoneDark, line: C.ink, width: 2.5, jitter: 1.0 });
    shape(ctx, [
      [bx - 34, shY - 18], [bx + 2, shY - 22], [bx + 4, shY - 6], [bx - 32, shY - 4],
    ], { rand, fill: C.gold, line: C.ink, width: 2.2, jitter: 0.8 });

    // ---- 近侧腿 ----
    {
      const k = joint(bx + 14, hipY, P.legF[0], 54);
      const f = joint(k[0], k[1], P.legF[1], 54);
      rig.limb(ctx, {
        x: bx + 14, y: hipY, a1: P.legF[0], l1: 54, a2: P.legF[1], l2: 54,
        w1: 16, w2: 13, w3: 10, fill: K.staBone, line: C.ink, rand, jointDot: false, lw: 2.1,
      });
      shape(ctx, capsulePts([f[0] - 11, f[1] - 4], [f[0] + 16, f[1] - 3], 18, 13, 4), {
        rand, fill: K.staBone, line: C.ink, width: 2.3, jitter: 0.9,
      });
      stroke(ctx, [[f[0] - 8, f[1] - 7], [f[0] + 12, f[1] - 7]], { rand, width: 1.6, color: C.ink, alpha: 0.42, passes: 1 });
    }

    // ---- 头骨 ----
    {
      const r = 30;
      const jw = P.jaw;
      shape(ctx, blobPts(hx, hy - r * 0.12, r * 1.0, r * 0.94, 0.4, rand, 16, 1.1), {
        rand, fill: K.staBone, line: C.ink, width: 2.8, jitter: 1.1, multiply: false, soft: false, fillAlpha: 0.97,
      });
      shape(ctx, [
        [hx + r * 0.04, hy + r * 0.4], [hx + r * 0.98, hy + r * 0.34],
        [hx + r * 0.9, hy + r * (0.92 + jw * 0.5)], [hx - r * 0.04, hy + r * (0.98 + jw * 0.5)],
      ], { rand, fill: K.staBone, line: C.ink, width: 2.2, jitter: 0.9, multiply: false, soft: false, fillAlpha: 0.97 });
      if (jw > 0.05) {
        shape(ctx, [
          [hx + r * 0.1, hy + r * 0.34], [hx + r * 0.96, hy + r * 0.3],
          [hx + r * 0.94, hy + r * (0.4 + jw * 0.2)], [hx + r * 0.06, hy + r * (0.44 + jw * 0.2)],
        ], { rand, fill: "#4a3a26", line: C.ink, width: 1.5, jitter: 0.5, soft: false });
      }
      for (let i = 0; i < 3; i++) {
        const tx = hx + r * (0.26 + i * 0.23);
        stroke(ctx, [[tx, hy + r * 0.46], [tx + 1, hy + r * (0.88 + jw * 0.5)]], {
          rand, width: 1.4, color: C.ink, alpha: 0.5, passes: 1, detail: 1,
        });
      }
      // 眼窝（发光）
      shape(ctx, ellipsePts(hx + r * 0.46, hy - r * 0.06, r * 0.3, r * 0.35, 10), {
        rand, fill: "#3a2f22", line: C.ink, width: 1.5, jitter: 0.3, soft: false,
      });
      shape(ctx, ellipsePts(hx - r * 0.34, hy - r * 0.08, r * 0.22, r * 0.26, 10), {
        rand, fill: "#3a2f22", line: C.ink, width: 1.4, jitter: 0.3, soft: false,
      });
      const gc = P.eye === "x" ? "#6b7f5a" : (P.glow > 0.3 ? "#7fe08a" : "#c9d47a");
      if (P.eye !== "closed") {
        shape(ctx, ellipsePts(hx + r * 0.46, hy - r * 0.06, r * 0.17, r * 0.2, 9), {
          rand, fill: gc, line: C.ink, width: 1.3, jitter: 0.3, multiply: false, soft: true, blur: 2, fillAlpha: 0.95,
        });
        shape(ctx, ellipsePts(hx - r * 0.34, hy - r * 0.08, r * 0.12, r * 0.14, 9), {
          rand, fill: gc, line: C.ink, width: 1.3, jitter: 0.3, multiply: false, soft: true, blur: 2, fillAlpha: 0.9,
        });
      } else {
        stroke(ctx, [[hx + r * 0.16, hy - r * 0.1], [hx + r * 0.72, hy - r * 0.02]], { rand, width: 2.4, passes: 1, detail: 1 });
      }
      if (P.eye === "x") {
        const q = r * 0.2, ex = hx + r * 0.46, ey = hy - r * 0.06;
        stroke(ctx, [[ex - q, ey - q], [ex + q, ey + q]], { rand, width: 2.0, color: C.paper, passes: 1, detail: 1 });
        stroke(ctx, [[ex - q, ey + q], [ex + q, ey - q]], { rand, width: 2.0, color: C.paper, passes: 1, detail: 1 });
      }
      stroke(ctx, [[hx + r * 0.14, hy + r * 0.16], [hx + r * 0.32, hy + r * 0.32]], { rand, width: 1.8, passes: 1, detail: 1 });
      stroke(ctx, [[hx - r * 0.54, hy - r * 0.62], [hx - r * 0.16, hy - r * 0.34], [hx - r * 0.38, hy - r * 0.04]], {
        rand, width: 1.6, color: C.ink, alpha: 0.45, passes: 1, detail: 1,
      });
      // 王冠
      const cy = hy - r * 1.0;
      shape(ctx, [[hx - 24, cy + 11], [hx + 24, cy + 9], [hx + 22, cy - 2], [hx - 22, cy - 1]], {
        rand, fill: C.gold, line: C.ink, width: 2.2, jitter: 0.6,
      });
      for (let i = 0; i < 4; i++) {
        const px = hx - 17 + i * 12;
        shape(ctx, [[px - 6, cy], [px, cy - 16], [px + 6, cy]], {
          rand, fill: C.gold, line: C.ink, width: 2.0, jitter: 0.5,
        });
      }
    }

    // ---- 近侧臂 + 巨剑 ----
    const sh = rig.limb(ctx, {
      x: bx + 34, y: shY + 6, a1: P.armF[0], l1: 42, a2: P.armF[1], l2: 40,
      w1: 14, w2: 12, w3: 10, fill: K.staBone, line: C.ink, rand, jointDot: false, lw: 2.1,
    });
    shape(ctx, ellipsePts(sh.end[0], sh.end[1], 8, 8, 10), {
      rand, fill: K.staBone, line: C.ink, width: 1.8, jitter: 0.6, multiply: false, soft: false,
    });
    rig.sword(ctx, {
      x: sh.end[0] + 2, y: sh.end[1] - 2, a: P.swordA, bladeLen: P.swordLen, gripLen: 16,
      bladeFill: "#efe6d2", guardFill: C.gold, gripFill: "#5a4a3a", rand,
    });
    if (P.glow > 0.05) {
      for (let i = 0; i < 4; i++) {
        const a = -1.6 + i * 0.8;
        const gx = sh.end[0] + Math.cos(a) * 40, gy = sh.end[1] + Math.sin(a) * 34;
        shape(ctx, ellipsePts(gx, gy, 6, 6, 9), {
          rand, fill: "#9fe89a", line: C.ink, width: 1.5, jitter: 0.6,
          multiply: false, soft: true, blur: 3, fillAlpha: 0.5 * P.glow,
        });
      }
    }
    // ---- 另一只手的召唤法阵 ----
    if (P.glowHand > 0.05) {
      const ghx = bx - 4, ghy = -2;
      // 地上的法阵
      for (let i = 0; i < 3; i++) {
        shape(ctx, ellipsePts(ghx, ghy - i * 4, 96 - i * 22, 26 - i * 6, 16), {
          rand, fill: i === 1 ? "#c8f5b8" : "#7fe07a", line: "#3f7a46", width: 1.8, jitter: 0.8,
          multiply: false, soft: true, blur: 3, fillAlpha: 0.42 * P.glowHand,
        });
      }
      // 破土而出的骨头
      for (let i = 0; i < 5; i++) {
        const rx = ghx - 74 + i * 37;
        const hgt = 54 + (i % 2) * 28 + (i === 2 ? 32 : 0);
        shape(ctx, [
          [rx - 7, 2], [rx + 4 - (i % 2 ? -4 : 4), -hgt], [rx + 9, 2],
        ], { rand, fill: K.staBone, line: C.ink, width: 2.1, jitter: 0.7, multiply: false, soft: false, fillAlpha: 0.95 });
        shape(ctx, ellipsePts(rx + 1, -hgt + 4, 6, 6, 9), {
          rand, fill: K.staBone, line: C.ink, width: 1.8, jitter: 0.5, multiply: false, soft: false, fillAlpha: 0.95,
        });
      }
      // 举起的法杖手
      shape(ctx, ellipsePts(sh.end[0], sh.end[1], 18, 18, 12), {
        rand, fill: "#9fe89a", line: C.ink, width: 1.8, jitter: 0.7,
        multiply: false, soft: true, blur: 3, fillAlpha: 0.55 * P.glowHand,
      });
    }

    if (P.rotate) ctx.restore();

    if (P.drop) {
      rig.sword(ctx, { x: bx + 56, y: -18, a: 1.5, bladeLen: 100, gripLen: 14, bladeFill: "#efe6d2", rand });
      shape(ctx, blobPts(bx + 30, -16, 24, 18, 0.5, rand, 14, 1.1), {
        rand, fill: K.staBone, line: C.ink, width: 2.4, jitter: 1.1, multiply: false, soft: false, fillAlpha: 0.97,
      });
    }
  }

  const STA_POSES = {
    idle1: { wave: 0.3 },
    idle2: { bob: -3, armB: [0.42, 0.68], armF: [0.14, 0.34], swordA: 1.32, wave: 1.1, glow: 0.2 },

    walk1: { bob: -4, lean: 3, legB: [0.66, 0.14], legF: [-0.6, -0.14], armB: [-0.42, -0.1], armF: [0.42, 0.62], swordA: 1.6, wave: 0.6 },
    walk2: { bob: 2, lean: 4, legB: [0.16, -0.5], legF: [-0.12, 0.48], armB: [0.24, 0.5], armF: [0.26, 0.48], swordA: 1.12, wave: 0.9 },
    walk3: { bob: -4, lean: 3, legB: [-0.6, -0.14], legF: [0.66, 0.14], armB: [0.6, 0.86], armF: [-0.34, -0.06], swordA: 1.3, wave: 1.4 },
    walk4: { bob: 2, lean: 4, legB: [-0.12, 0.48], legF: [0.16, -0.5], armB: [0.4, 0.66], armF: [0.12, 0.3], swordA: 1.16, wave: 0.4 },

    // ★招牌一：巨剑劈砍 —— 剑举到脑后 → 砸到身前
    slash1: {
      bob: -4, lean: -12, crouch: 4, headTilt: -0.3, wave: 1.8,
      armB: [-1.05, -1.05], armF: [-1.05, -2.45], swordA: 4.3, swordLen: 86, jaw: 0.4, eye: "squint",
      legB: [0.4, 0.08], legF: [-0.36, -0.08],
    },
    slash2: {
      bob: 0, lean: 15, crouch: 7, headTilt: 0.26, wave: 0.2,
      armB: [0.6, 0.2], armF: [0.8, 1.05], swordA: 0.55, swordLen: 88, jaw: 1, eye: "rage",
      legB: [0.62, 0.12], legF: [-0.58, -0.12],
    },

    // 连斩：从下往上撩
    combo1: {
      bob: -2, lean: -6, crouch: 2, headTilt: -0.2, wave: 1.4,
      armB: [-0.5, -0.2], armF: [0.55, 1.35], swordA: 0.2, swordLen: 86, eye: "squint",
      legB: [0.3, 0.06], legF: [-0.28, -0.06],
    },
    combo2: {
      bob: -6, lean: 6, crouch: -6, headTilt: 0.2, wave: 0.6,
      armB: [-0.4, -0.7], armF: [-0.7, -1.3], swordA: 2.85, swordLen: 80, jaw: 0.7, eye: "rage",
      legB: [0.24, 0.06], legF: [-0.22, -0.06],
    },

    // ★招牌二：召唤小骷髅
    summon1: {
      bob: -5, lean: -10, crouch: 3, headTilt: -0.34, glow: 1, glowHand: 1, wave: 2.0,
      armB: [-1.5, -1.9], armF: [-0.4, -1.0], swordA: 3.2, jaw: 1, eye: "closed",
      legB: [0.3, 0.1], legF: [-0.28, -0.1],
    },
    summon2: {
      bob: 0, lean: 8, crouch: 6, headTilt: 0.24, glow: 1, glowHand: 0.8, wave: 0.4,
      armB: [-1.2, -1.7], armF: [-0.1, -0.5], swordA: 2.6, jaw: 1.3, eye: "rage",
      legB: [0.44, 0.12], legF: [-0.4, -0.12],
    },

    // 骨刺扇形
    cast1: {
      bob: -3, lean: -8, crouch: 2, glow: 0.8, glowHand: 0.4,
      armB: [-1.1, -1.5], armF: [0.6, 1.1], swordA: 2.2, jaw: 0.5, eye: "squint",
    },
    cast2: {
      bob: 0, lean: 10, glow: 1, glowHand: 0.2,
      armB: [-0.6, -1.0], armF: [0.5, 0.75], swordA: 2.2, swordLen: 70, jaw: 1, eye: "rage",
    },

    hurt: {
      lean: -14, crouch: 3, headTilt: -0.4, rotate: -0.07, wave: 2.4,
      armB: [-1.0, -1.5], armF: [-1.1, -1.6], swordA: 2.5, eye: "closed", jaw: 1,
      legB: [-0.34, 0.16], legF: [0.38, -0.16],
    },
    dead: {
      rotate: -0.94, crouch: 8, headTilt: -0.22, wave: 0.2,
      armB: [-1.3, -1.85], armF: [0.9, 1.5], swordA: 1.5, swordLen: 68,
      legB: [0.46, 0.24], legF: [-0.42, -0.2], eye: "x", drop: 1, jaw: 0.85,
    },
  };

  /* ============================================================
     9. 守护者 —— 蜘蛛形古代机械：六条活塞腿，独眼激光
     ============================================================ */
  const GDN = { podY: -196, podRX: 60, podRY: 46 };

  const GDN_LEGS = [
    { ax: 34, ay: -182, a1: 0.95, l1: 76, a2: 0.22, l2: 132, d: "d0" },
    { ax: 2, ay: -196, a1: 0.5, l1: 80, a2: 0.05, l2: 118, d: "d1" },
    { ax: -34, ay: -182, a1: -0.6, l1: 78, a2: -0.2, l2: 120, d: "d2" },
  ];

  const GDN_DEF = {
    bob: 0, crouch: 0, lean: 0, rotate: 0,
    d0: [0, 0], d1: [0, 0], d2: [0, 0],
    eye: "open", open: 0, charge: 0, beam: 0, beamA: 0, spark: 0,
    overload: 0, glow: 0.5, antenna: 0, cannon: 0, drop: 0,
  };

  function drawGuardian(ctx, pose, seed) {
    const P = Object.assign({}, GDN_DEF, pose);
    const rand = seeded(seed);
    const skew = (rand() - 0.5) * 3;
    const cx = P.lean * 0.6 + skew * 0.3;
    const cy = GDN.podY + P.bob + P.crouch;
    const podRX = GDN.podRX * (1 + P.open * 0.06);
    const podRY = GDN.podRY * (1 - P.open * 0.1);

    if (P.rotate) { ctx.save(); ctx.translate(cx, -60); ctx.rotate(P.rotate); ctx.translate(-cx, 60); }

    // ---- 六条腿：远侧三条（暗） + 近侧三条 ----
    const drawLeg = (L, dark, side) => {
      const off = P[L.d] || [0, 0];
      const ax = L.ax + cx + side * 10;
      const ay = L.ay + P.bob + P.crouch;
      // 摆幅限死，任何姿势都不会把脚甩出画布
      const a1 = L.a1 + Math.max(-0.18, Math.min(0.2, off[0]));
      const a2 = L.a2 + Math.max(-0.16, Math.min(0.2, off[1]));
      const knee = joint(ax, ay, a1, L.l1);
      const foot = joint(knee[0], knee[1], a2, L.l2);
      const fill = dark ? K.gdnShellD : K.gdnShell;
      // 大腿
      shape(ctx, capsulePts([ax, ay], knee, 30, 20, 4), {
        rand, fill, line: C.ink, width: 2.6, jitter: 1.1,
      });
      // 液压管
      stroke(ctx, [
        [ax + 6, ay - 2],
        [(ax + knee[0]) / 2 + 5, (ay + knee[1]) / 2 - 4],
        [knee[0] + 4, knee[1] - 2],
      ], { rand, width: 2.2, color: dark ? K.gdnDark : "#7f8f86", alpha: 0.7, passes: 1, detail: 2 });
      // 关节
      shape(ctx, ellipsePts(knee[0], knee[1], 15, 15, 11), {
        rand, fill: dark ? K.gdnDark : "#8d8778", line: C.ink, width: 2.2, jitter: 0.7,
      });
      // 小腿
      shape(ctx, capsulePts(knee, foot, 20, 12, 4), {
        rand, fill, line: C.ink, width: 2.5, jitter: 1.0,
      });
      shape(ctx, ellipsePts(foot[0], foot[1], 13, 10, 10), {
        rand, fill: dark ? K.gdnDark : "#8d8778", line: C.ink, width: 2.1, jitter: 0.6,
      });
      // 三趾爪
      for (let i = -1; i <= 1; i++) {
        const t = joint(foot[0], foot[1], a2 + i * 0.55, 15);
        shape(ctx, capsulePts([foot[0], foot[1]], t, 9, 4, 3), {
          rand, fill: dark ? K.gdnDark : "#8d8778", line: C.ink, width: 2.0, jitter: 0.6,
        });
      }
      // 关节发光
      shape(ctx, ellipsePts(knee[0], knee[1], 4.5, 4.5, 8), {
        rand, fill: K.gdnGlow, line: C.ink, width: 1.2, jitter: 0.3,
        multiply: false, soft: false, fillAlpha: 0.5 + P.glow * 0.5,
      });
      return foot;
    };
    for (const L of GDN_LEGS) drawLeg(L, true, -1);
    for (const L of GDN_LEGS) drawLeg(L, false, 1);

    // ---- 触角 ----
    for (let i = 0; i < 2; i++) {
      const bx0 = cx - 12 + i * 22;
      const sp = [
        [bx0, cy - podRY * 0.9], [bx0 - 10 - i * 4, cy - podRY - 18 - P.antenna * 5],
        [bx0 - 24 - i * 8, cy - podRY - 32 - P.antenna * 9],
      ];
      ribbon(ctx, sp, [8, 5.5, 3], { rand, fill: K.gdnShell, width: 2.1, jitter: 0.7, cap: true });
      shape(ctx, ellipsePts(sp[2][0], sp[2][1], 4, 4, 8), {
        rand, fill: K.gdnGlow, line: C.ink, width: 1.3, jitter: 0.3,
        multiply: false, soft: false, fillAlpha: 0.55 + P.glow * 0.45,
      });
    }

    // ---- 身体舱 ----
    shape(ctx, blobPts(cx, cy, podRX, podRY, 0.3, rand, 18, 0.6), {
      rand, fill: K.gdnShell, line: C.ink, width: 3.0, jitter: 1.2, multiply: false, fillAlpha: 0.97,
    });
    // 装甲板
    shape(ctx, [
      [cx - podRX * 0.9, cy - podRY * 0.3], [cx + podRX * 0.7, cy - podRY * 0.62],
      [cx + podRX * 0.86, cy + podRY * 0.06], [cx - podRX * 0.72, cy + podRY * 0.2],
    ], { rand, fill: K.gdnShellD, line: C.ink, width: 2.4, jitter: 0.9 });
    shape(ctx, [
      [cx - podRX * 0.7, cy + podRY * 0.32], [cx + podRX * 0.6, cy + podRY * 0.22],
      [cx + podRX * 0.44, cy + podRY * 0.86], [cx - podRX * 0.5, cy + podRY * 0.9],
    ], { rand, fill: "#b3a88c", line: C.ink, width: 2.4, jitter: 1.0 });
    hatch(ctx, ellipsePts(cx - podRX * 0.55, cy + podRY * 0.5, podRX * 0.26, podRY * 0.34, 12), {
      rand, angle: -Math.PI / 4, gap: 4.5, alpha: 0.24,
    });
    // 展开的舱盖
    if (P.open > 0.05) {
      shape(ctx, [
        [cx - 34, cy - podRY * 0.86], [cx + 30, cy - podRY * 1.0],
        [cx + 26 - P.open * 22, cy - podRY * 1.6], [cx - 30 - P.open * 22, cy - podRY * 1.45],
      ], { rand, fill: K.gdnShellD, line: C.ink, width: 2.4, jitter: 0.9 });
      // 内部炮管
      for (let i = 0; i < 3; i++) {
        const gx = cx - 14 + i * 16;
        shape(ctx, capsulePts([gx, cy - podRY * 0.5], [gx + P.open * 16, cy - podRY * 0.95], 10, 8, 3), {
          rand, fill: "#6f6a5c", line: C.ink, width: 2.1, jitter: 0.6,
        });
      }
    }
    // 独眼
    const ex = cx + 20, ey = cy - 8;
    const ec = P.eye === "x" ? "x" : (P.eye === "closed" ? true : (P.eye === "squint" ? "squint" : null));
    shape(ctx, ellipsePts(ex, ey, 34, 32, 14), {
      rand, fill: "#2f2b24", line: C.ink, width: 2.6, jitter: 0.9,
    });
    glowEye(ctx, {
      x: ex, y: ey, r: 22, glow: P.overload > 0.4 ? "#f0a13c" : K.gdnGlow,
      closed: ec, rand, lookX: 4,
    });
    // 眼周刻纹
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      stroke(ctx, [
        [ex + Math.cos(a) * 36, ey + Math.sin(a) * 34],
        [ex + Math.cos(a) * 46, ey + Math.sin(a) * 44],
      ], { rand, width: 1.8, color: C.ink, alpha: 0.4, passes: 1, detail: 1 });
    }
    // 能量线
    for (let i = 0; i < 3; i++) {
      stroke(ctx, [
        [cx - podRX * 0.8, cy + podRY * (0.2 + i * 0.22)],
        [cx + podRX * 0.5, cy + podRY * (0.12 + i * 0.22)],
      ], {
        rand, width: 2.0, color: K.gdnGlow, alpha: 0.4 + P.glow * 0.4, passes: 1, detail: 2,
      });
    }
    // 激光（只在蓄力和发射时有；粗细随 charge）
    if (P.beam > 0.05) {
      const bx0 = ex + 30, by0 = ey + P.beamA;
      const ex2 = 158;
      const ey2 = by0 + Math.tan(P.beamA * 0.35) * (ex2 - bx0);
      const w0 = 10 + P.charge * 16;
      shape(ctx, [
        [bx0, by0 - w0], [ex2, ey2 - w0 * 0.5],
        [ex2 + 6, ey2 + w0 * 0.5], [bx0, by0 + w0],
      ], {
        rand, fill: P.overload > 0.4 ? "#f5c24a" : "#63e0d6", line: C.ink, width: 2.2, jitter: 0.9,
        multiply: false, soft: true, blur: 3, fillAlpha: 0.85,
      });
      shape(ctx, [
        [bx0, by0 - w0 * 0.38], [ex2, ey2 - w0 * 0.18],
        [ex2, ey2 + w0 * 0.18], [bx0, by0 + w0 * 0.38],
      ], { rand, fill: C.paper, line: C.paper, width: 1.0, multiply: false, soft: false, fillAlpha: 0.9 });
    } else if (P.charge > 0.05) {
      for (let i = 0; i < 4; i++) {
        shape(ctx, ellipsePts(ex + 20 + i * 12, ey, 5 + i * 2, 5 + i * 2, 10), {
          rand, fill: P.overload > 0.4 ? "#f5c24a" : "#9ff0e8", line: C.ink, width: 1.5, jitter: 0.6,
          multiply: false, soft: true, blur: 3, fillAlpha: 0.45 * P.charge,
        });
      }
    }
    // 火花（受伤）
    if (P.spark > 0.05) {
      for (let i = 0; i < 5; i++) {
        const sx = cx - 30 + i * 18 + (rand() - 0.5) * 12;
        const sy = cy - 30 + rand() * 60;
        stroke(ctx, [[sx, sy], [sx + 8 + rand() * 10, sy - 8 - rand() * 10]], {
          rand, width: 2.0, color: "#e8a13c", passes: 1, detail: 1,
        });
      }
    }
    if (P.cannon > 0.05) {
      for (let i = 0; i < 3; i++) {
        shape(ctx, ellipsePts(cx + 60 + i * 30, cy - 30 + i * 26, 9, 9, 10), {
          rand, fill: "#f7d96a", line: "#c07a20", width: 1.7, jitter: 0.6,
          multiply: false, soft: false, fillAlpha: 0.9 * P.cannon,
        });
      }
    }

    if (P.rotate) ctx.restore();

    if (P.drop) {
      for (let i = 0; i < 3; i++) {
        const px = -80 + i * 70;
        shape(ctx, capsulePts([px, -20], [px + 30 - i * 10, -4], 20, 14, 3), {
          rand, fill: K.gdnShell, line: C.ink, width: 2.4, jitter: 1.0,
        });
      }
    }
  }

  const GDN_POSES = {
    idle1: { glow: 0.5 },
    idle2: { bob: -4, glow: 0.7, d0: [0.04, -0.04], d1: [-0.03, 0.03], d2: [0.04, -0.03] },

    walk1: { bob: -3, d0: [0.38, 0.28], d1: [-0.3, -0.22], d2: [0.36, 0.26], glow: 0.5 },
    walk2: { bob: 2, d0: [-0.1, -0.16], d1: [0.2, 0.16], d2: [-0.12, -0.18], glow: 0.5 },
    walk3: { bob: -3, d0: [-0.34, -0.24], d1: [0.34, 0.26], d2: [-0.32, -0.22], glow: 0.5 },
    walk4: { bob: 2, d0: [0.2, 0.16], d1: [-0.12, -0.18], d2: [0.22, 0.18], glow: 0.5 },

    // ★招牌一：激光横扫
    laser1: {
      bob: -6, crouch: 4, charge: 1, glow: 1, beamA: -0.5, open: 0.3, eye: "squint",
      d0: [0.22, 0.3], d1: [-0.16, -0.2], d2: [-0.4, -0.36],
    },
    laser2: {
      bob: 2, crouch: 0, charge: 0.8, beam: 1, beamA: 0.5, glow: 1, open: 0.3, eye: "rage",
      d0: [-0.2, -0.24], d1: [0.2, 0.24], d2: [0.44, 0.4],
    },

    // ★招牌二：活塞腿砸地
    stomp1: {
      bob: -8, crouch: -8, glow: 0.8, antenna: 0.3, eye: "squint",
      d0: [-0.95, -0.9], d1: [-0.7, -0.8], d2: [-0.85, -0.85],
    },
    stomp2: {
      bob: 6, crouch: 14, glow: 1, eye: "rage",
      d0: [0.5, 0.42], d1: [0.46, 0.4], d2: [0.52, 0.44],
    },

    // 炮击
    turret1: { bob: -2, open: 1, glow: 0.9, eye: "squint", d0: [0.16, 0.1], d1: [-0.1, -0.08], d2: [-0.14, -0.1] },
    turret2: { bob: 2, open: 1, cannon: 1, glow: 1, eye: "rage", d0: [-0.1, -0.16], d1: [0.12, 0.16], d2: [0.18, 0.2] },

    // 二阶段：过载
    overload: {
      bob: -8, crouch: 6, charge: 1, glow: 1, overload: 1, open: 0.6, eye: "rage", antenna: 1,
      d0: [0.3, 0.36], d1: [-0.24, -0.28], d2: [-0.5, -0.46],
    },

    hurt: {
      bob: 4, crouch: 8, lean: -10, spark: 1, glow: 0.2, eye: "closed", drop: 0,
      d0: [-0.28, -0.3], d1: [0.3, 0.34], d2: [0.36, 0.4],
    },
    dead: {
      crouch: 50, lean: -14, rotate: -0.2, glow: 0, eye: "x", spark: 0.5,
      d0: [1.1, 1.0], d1: [0.9, 0.9], d2: [1.1, 1.05],
    },
  };

  /* ============================================================
     10. 加侬 —— 终 Boss：最大最凶，三叉戟 + 魔法弹幕 + 瞬移 + 召唤
     ============================================================ */
  const GNN = { hipY: -146, shY: -248, headY: -262, cx: 4 };

  const GNN_DEF = {
    bob: 0, crouch: 0, lean: 0, headTilt: 0, rotate: 0, fade: 1,
    armB: [0.34, 0.6], armF: [0.2, 0.42],
    legB: [0.14, 0.04], legF: [-0.14, -0.04],
    tridentA: 1.2, tridentLen: 96, jaw: 0, eye: "open",
    glow: 0.2, orb: 0, portal: 0, cape: 1, wave: 0.3, halo: 0, drop: 0,
  };

  /** 三叉戟 */
  function trident(ctx, o) {
    const rand = o.rand, a = o.a, len = o.len;
    const g = [o.x, o.y];
    const mid = joint(g[0], g[1], a, len * 0.62);
    const head = joint(g[0], g[1], a, len * 0.82);
    const tip = joint(g[0], g[1], a, len);
    shape(ctx, capsulePts(g, mid, 6, 8, 3), { rand, fill: "#5a4a3a", line: C.ink, width: 2.1, jitter: 0.6 });
    // 护环
    shape(ctx, ellipsePts(head[0], head[1], 10, 10, 11), {
      rand, fill: C.gold, line: C.ink, width: 2.2, jitter: 0.6,
    });
    // 三根戟尖
    for (let i = -1; i <= 1; i++) {
      const pa = a + i * 0.3;
      const t0 = joint(head[0], head[1], pa, len * 0.22);
      shape(ctx, capsulePts(head, t0, 6, 2.5, 4), {
        rand, fill: "#e8e2d2", line: C.ink, width: 2.0, jitter: 0.5,
      });
    }
    // 中间长尖
    shape(ctx, capsulePts(head, tip, 7, 2, 5), {
      rand, fill: "#f2ecdc", line: C.ink, width: 2.2, jitter: 0.6,
    });
    if (o.glow > 0.05) {
      shape(ctx, blobPts(tip[0], tip[1], 13, 13, 0.4, rand, 12, 0.6), {
        rand, fill: o.glowCol || "#a06ad0", line: C.ink, width: 1.6, jitter: 0.6,
        multiply: false, soft: true, blur: 3, fillAlpha: 0.55 * o.glow,
      });
    }
  }

  function drawGanon(ctx, pose, seed) {
    const P = Object.assign({}, GNN_DEF, pose);
    const rand = seeded(seed);
    const skew = (rand() - 0.5) * 3.4;
    const bx = GNN.cx + P.lean * 0.9;
    const hipY = GNN.hipY + P.bob + P.crouch;
    const shY = GNN.shY + P.bob + P.crouch;
    const hx = bx + 10 + skew * 0.5;
    const hy = GNN.headY + P.bob + P.crouch + P.headTilt * 12;

    ctx.save();
    ctx.globalAlpha = Math.max(0.06, P.fade);

    if (P.rotate) { ctx.save(); ctx.translate(bx, -80); ctx.rotate(P.rotate); ctx.translate(-bx, 80); }

    // ---- 披风 ----
    if (P.cape) {
      cape(ctx, {
        x: bx - 16, y: shY - 10, dx: -112, dy: 154, flare: 20, sag: 22, wave: P.wave,
        w: 108, fill: K.gnnRobe, rand,
      });
      cape(ctx, {
        x: bx + 2, y: shY - 4, dx: -92, dy: 140, flare: 14, sag: 16, wave: P.wave + 1.4,
        w: 90, fill: "#3b3450", rand,
      });
    }

    // ---- 远侧臂 ----
    rig.limb(ctx, {
      x: bx - 34, y: shY + 6, a1: P.armB[0], l1: 50, a2: P.armB[1], l2: 48,
      w1: 24, w2: 19, w3: 15, fill: K.gnnSkinD, line: C.ink, rand, jointDot: false, lw: 2.1,
    });

    // ---- 远侧腿 ----
    {
      const k = joint(bx - 20, hipY, P.legB[0], 74);
      const f = joint(k[0], k[1], P.legB[1], 74);
      rig.limb(ctx, {
        x: bx - 20, y: hipY, a1: P.legB[0], l1: 74, a2: P.legB[1], l2: 74,
        w1: 28, w2: 22, w3: 17, fill: K.gnnSkinD, line: C.ink, rand, jointDot: false, lw: 2.1,
      });
      shape(ctx, capsulePts([f[0] - 16, f[1] - 6], [f[0] + 22, f[1] - 5], 26, 19, 4), {
        rand, fill: "#35303f", line: C.ink, width: 2.4, jitter: 1.0,
      });
    }

    // ---- 躯干 ----
    shape(ctx, [
      [bx - 34, shY + 2], [bx + 34, shY - 4],
      [bx + 52, shY + 40], [bx + 58, hipY - 16],
      [bx + 34, hipY + 14], [bx - 34, hipY + 12],
      [bx - 54, shY + 44], [bx - 46, shY + 12],
    ], { rand, fill: K.gnnSkin, line: C.ink, width: 3.0, jitter: 1.4 });
    // 胸甲 / 腹甲
    shape(ctx, [
      [bx - 26, shY + 16], [bx + 32, shY + 12], [bx + 40, shY + 62], [bx - 30, shY + 64],
    ], { rand, fill: "#3b3450", line: C.ink, width: 2.5, jitter: 1.1 });
    // 发光符文
    for (let i = 0; i < 3; i++) {
      const px = bx - 12 + i * 22;
      stroke(ctx, [[px, shY + 24], [px + 8, shY + 34], [px - 2, shY + 46]], {
        rand, width: 2.4, color: K.gnnGlow, alpha: 0.5 + P.glow * 0.5, passes: 1, detail: 2,
      });
    }
    hatch(ctx, ellipsePts(bx - 44, hipY - 40, 14, 30, 12), { rand, angle: -Math.PI / 4, gap: 5.5, alpha: 0.24 });

    // ---- 近侧腿 ----
    {
      const k = joint(bx + 20, hipY, P.legF[0], 74);
      const f = joint(k[0], k[1], P.legF[1], 74);
      rig.limb(ctx, {
        x: bx + 20, y: hipY, a1: P.legF[0], l1: 74, a2: P.legF[1], l2: 74,
        w1: 30, w2: 23, w3: 18, fill: K.gnnSkin, line: C.ink, rand, jointDot: false, lw: 2.2,
      });
      shape(ctx, capsulePts([f[0] - 18, f[1] - 6], [f[0] + 24, f[1] - 5], 28, 20, 4), {
        rand, fill: "#41414f", line: C.ink, width: 2.5, jitter: 1.1,
      });
      stroke(ctx, [[f[0] - 12, f[1] - 9], [f[0] + 20, f[1] - 9]], { rand, width: 1.7, color: C.ink, alpha: 0.42, passes: 1 });
    }

    // ---- 头 ----
    // 鬃毛
    for (let i = 0; i < 7; i++) {
      const a = -2.5 + i * 0.36;
      const rx = hx + Math.cos(a) * 36;
      const ry = hy + Math.sin(a) * 33;
      shape(ctx, [
        [hx + Math.cos(a) * 20, hy + Math.sin(a) * 19],
        [rx + Math.cos(a) * 16, ry + Math.sin(a) * 15],
        [hx + Math.cos(a + 0.4) * 22, hy + Math.sin(a + 0.4) * 21],
      ], { rand, fill: K.gnnHair, line: C.ink, width: 2.2, jitter: 1.0 });
    }
    shape(ctx, blobPts(hx, hy, 34, 31, 0.4, rand, 16, 0.9), {
      rand, fill: K.gnnSkin, line: C.ink, width: 2.9, jitter: 1.2,
    });
    // 长吻
    shape(ctx, [[hx + 20, hy - 6], [hx + 66, hy + 2], [hx + 64, hy + 20], [hx + 18, hy + 18]], {
      rand, fill: K.gnnSkin, line: C.ink, width: 2.5, jitter: 1.0,
    });
    // 鼻
    shape(ctx, ellipsePts(hx + 56, hy + 4, 5, 4.4, 9), { rand, fill: C.ink, line: C.ink, width: 1.1, soft: false, jitter: 0.3 });
    // 下颌
    const jw = P.jaw;
    shape(ctx, [[hx + 16, hy + 18], [hx + 62, hy + 20], [hx + 56, hy + 30 + jw * 12], [hx + 14, hy + 30 + jw * 12]], {
      rand, fill: K.gnnSkinD, line: C.ink, width: 2.3, jitter: 0.9,
    });
    if (jw > 0.05) {
      shape(ctx, [[hx + 18, hy + 18], [hx + 60, hy + 20], [hx + 56, hy + 25 + jw * 9], [hx + 18, hy + 25 + jw * 9]], {
        rand, fill: "#4a2430", line: C.ink, width: 1.6, jitter: 0.5, soft: false,
      });
    }
    for (let i = 0; i < 4; i++) {
      const tx = hx + 22 + i * 11;
      shape(ctx, [[tx, hy + 18], [tx + 3, hy + 28 + jw * 6], [tx + 6, hy + 18]], {
        rand, fill: C.cream, line: C.ink, width: 1.4, jitter: 0.4, multiply: false, soft: false,
      });
    }
    // 角
    horn(ctx, { x: hx - 10, y: hy - 22, len: 40, w: 15, dir: -1, fill: "#e6dcc4", rand, ring: true, width: 2.5 });
    horn(ctx, { x: hx + 18, y: hy - 18, len: 32, w: 12, dir: 1, fill: "#ded2b8", rand, ring: true, width: 2.3 });
    // 眼
    const ec = P.eye === "x" ? "x" : (P.eye === "closed" ? true : (P.eye === "squint" ? "squint" : null));
    eyeBall(ctx, {
      x: hx + 14, y: hy - 10, w: 24, h: 25, closed: ec, look: 4, rand,
      pupil: P.eye === "rage" ? "#c8452a" : "#2a2a3a",
    });
    stroke(ctx, [[hx - 12, hy - 26], [hx + 34, hy - 21]], { rand, width: 3.0, passes: 1, detail: 1 });
    // 王冠式额饰
    shape(ctx, [[hx - 24, hy - 26], [hx + 26, hy - 22], [hx + 22, hy - 14], [hx - 22, hy - 18]], {
      rand, fill: C.gold, line: C.ink, width: 2.2, jitter: 0.7,
    });
    shape(ctx, ellipsePts(hx + 2, hy - 22, 7, 5, 10), {
      rand, fill: P.glow > 0.5 ? K.gnnGlow : C.red, line: C.ink, width: 1.6, jitter: 0.4,
      multiply: false, soft: false, fillAlpha: 0.95,
    });

    // ---- 近侧臂 + 三叉戟 ----
    const sh = rig.limb(ctx, {
      x: bx + 40, y: shY + 10, a1: P.armF[0], l1: 50, a2: P.armF[1], l2: 48,
      w1: 26, w2: 21, w3: 17, fill: K.gnnSkin, line: C.ink, rand, jointDot: false, lw: 2.2,
    });
    shape(ctx, ellipsePts(sh.end[0], sh.end[1], 12, 12, 11), {
      rand, fill: K.gnnSkin, line: C.ink, width: 2.0, jitter: 0.7,
    });
    trident(ctx, {
      x: sh.end[0] + 3, y: sh.end[1] - 3, a: P.tridentA, len: P.tridentLen, rand,
      glow: P.glow, glowCol: "#a06ad0",
    });

    // ---- 魔法弹幕蓄力 ----
    if (P.orb > 0.05) {
      const ox = bx + 30, oy = shY + 40;
      for (let i = 0; i < 5; i++) {
        const a = -1.9 + i * 0.8;
        const gx = ox + Math.cos(a) * (52 + P.orb * 20);
        const gy = oy + Math.sin(a) * (46 + P.orb * 18);
        shape(ctx, blobPts(gx, gy, 11 + P.orb * 5, 11 + P.orb * 5, i * 1.3, rand, 12, 0.6), {
          rand, fill: i % 2 ? "#a06ad0" : "#6a9ce0", line: C.ink, width: 1.8, jitter: 0.8,
          multiply: false, soft: true, blur: 3, fillAlpha: 0.85,
        });
      }
      shape(ctx, blobPts(ox, oy, 22 * P.orb, 22 * P.orb, 0.5, rand, 14, 0.7), {
        rand, fill: "#c69ae8", line: C.ink, width: 2.2, jitter: 0.9,
        multiply: false, soft: false, fillAlpha: 0.9,
      });
    }
    // ---- 召唤传送门 ----
    if (P.portal > 0.05) {
      const px = bx - 122, py = -92;
      for (let i = 0; i < 3; i++) {
        shape(ctx, ellipsePts(px, py, 54 - i * 9, 68 - i * 11, 16), {
          rand, fill: i === 1 ? "#8fb0e8" : "#6a5aa0", line: C.ink, width: 2.0, jitter: 1.0,
          multiply: false, soft: true, blur: 3, fillAlpha: 0.4 * P.portal,
        });
      }
      for (let i = 0; i < 3; i++) {
        const sx2 = px - 30 + i * 30;
        shape(ctx, blobPts(sx2, py + 24, 20, 26, i * 1.5, rand, 12, 0.6), {
          rand, fill: K.staBone, line: C.ink, width: 2.2, jitter: 1.0, multiply: false, soft: false, fillAlpha: 0.9 * P.portal,
        });
        shape(ctx, ellipsePts(sx2 + 4, py + 16, 5, 5.6, 8), {
          rand, fill: "#4a3a26", line: C.ink, width: 1.1, soft: false, jitter: 0.3,
        });
        shape(ctx, ellipsePts(sx2 - 5, py + 17, 4.4, 4.8, 8), {
          rand, fill: "#4a3a26", line: C.ink, width: 1.1, soft: false, jitter: 0.3,
        });
        for (let k = 0; k < 3; k++) {
          stroke(ctx, [[sx2 - 8 + k * 8, py + 34], [sx2 - 8 + k * 8, py + 46]], {
            rand, width: 1.6, color: C.ink, alpha: 0.6, passes: 1, detail: 1,
          });
        }
      }
    }
    // ---- 暗黑光环 ----
    if (P.halo > 0.05) {
      for (let i = 0; i < 4; i++) {
        const a = i * 1.6 + P.wave * 2;
        shape(ctx, ellipsePts(bx + Math.cos(a) * 78, -120 + Math.sin(a) * 40, 16, 16, 12), {
          rand, fill: "#8a5ad0", line: C.ink, width: 1.8, jitter: 0.7,
          multiply: false, soft: true, blur: 4, fillAlpha: 0.6 * P.halo,
        });
      }
    }

    if (P.rotate) ctx.restore();
    ctx.restore();

    if (P.drop) {
      trident(ctx, { x: bx + 74, y: -20, a: 1.5, len: 118, rand });
    }
  }

  const GNN_POSES = {
    idle1: { wave: 0.3, glow: 0.2 },
    idle2: { bob: -4, armB: [0.42, 0.68], armF: [0.14, 0.34], tridentA: 1.3, wave: 1.2, glow: 0.35, headTilt: -0.05 },

    walk1: { bob: -4, lean: 3, legB: [0.72, 0.16], legF: [-0.66, -0.16], armB: [-0.44, -0.1], armF: [0.3, 0.5], tridentA: 1.4, wave: 0.6, glow: 0.3 },
    walk2: { bob: 3, lean: 4, legB: [0.18, -0.54], legF: [-0.14, 0.5], armB: [0.24, 0.5], armF: [0.2, 0.4], tridentA: 1.5, wave: 0.9, glow: 0.3 },
    walk3: { bob: -4, lean: 3, legB: [-0.66, -0.16], legF: [0.72, 0.16], armB: [0.62, 0.9], armF: [-0.34, -0.06], tridentA: 1.6, wave: 1.4, glow: 0.3 },
    walk4: { bob: 3, lean: 4, legB: [-0.14, 0.5], legF: [0.18, -0.54], armB: [0.42, 0.68], armF: [0.14, 0.32], tridentA: 1.55, wave: 0.4, glow: 0.3 },

    // ★招牌一：魔法弹幕
    cast1: {
      bob: -1, crouch: 0, lean: -12, headTilt: -0.4, orb: 0.6, glow: 0.9, wave: 1.8,
      armB: [-1.35, -1.5], armF: [-1.1, -1.5], tridentA: 2.6, jaw: 0.6, eye: "closed",
      legB: [0.3, 0.12], legF: [-0.28, -0.12],
    },
    cast2: {
      bob: 2, lean: 14, headTilt: 0.3, orb: 1, glow: 1, halo: 0.6, wave: 0.2,
      armB: [-0.5, -0.8], armF: [0.25, 0.45], tridentA: 1.5, tridentLen: 88, jaw: 1.3, eye: "rage",
      legB: [0.56, 0.16], legF: [-0.52, -0.16],
    },

    // ★招牌二：瞬移
    blink1: {
      bob: -2, crouch: 0, fade: 0.3, lean: -10, glow: 1, halo: 0.8, wave: 2.2,
      armB: [-1.1, -1.4], armF: [-1.2, -1.6], tridentA: 1.9, tridentLen: 112, jaw: 0.8, eye: "closed",
    },
    blink2: {
      bob: 0, lean: 16, crouch: 6, fade: 1, glow: 1, halo: 0.3, wave: 0.3,
      armB: [0.6, 0.2], armF: [0.5, 0.7], tridentA: 0.75, jaw: 1.2, eye: "rage",
      legB: [0.6, 0.14], legF: [-0.56, -0.14],
    },

    // 三叉戟突刺
    thrust1: {
      bob: -4, lean: -12, crouch: 3, headTilt: -0.3, glow: 0.6,
      armB: [-0.55, -0.2], armF: [-0.9, -1.35], tridentA: 2.95, tridentLen: 96, jaw: 0.5, eye: "squint",
      legB: [0.4, 0.08], legF: [-0.36, -0.08],
    },
    thrust2: {
      bob: 2, lean: 15, crouch: 7, headTilt: 0.26, glow: 1,
      armB: [0.55, 0.2], armF: [0.48, 0.68], tridentA: 0.6, tridentLen: 88, jaw: 1.3, eye: "rage",
      legB: [0.62, 0.12], legF: [-0.58, -0.12],
    },

    // ★招牌三：召唤
    summon1: {
      bob: -6, crouch: -2, lean: -14, headTilt: -0.36, portal: 0.6, glow: 1, wave: 2.0,
      armB: [-1.4, -1.9], armF: [-0.2, -0.6], tridentA: 2.9, jaw: 1.1, eye: "closed",
      legB: [0.32, 0.14], legF: [-0.3, -0.14],
    },
    summon2: {
      bob: 0, lean: 10, crouch: 4, headTilt: 0.24, portal: 1, glow: 1, halo: 0.4, wave: 0.4,
      armB: [-1.0, -1.5], armF: [0.22, 0.48], tridentA: 2.2, tridentLen: 96, jaw: 1.35, eye: "rage",
      legB: [0.5, 0.14], legF: [-0.46, -0.14],
    },

    hurt: {
      lean: -16, crouch: 4, headTilt: -0.45, rotate: -0.08, wave: 2.4, glow: 0.1,
      armB: [-1.0, -1.5], armF: [-1.1, -1.62], tridentA: 2.4, eye: "closed", jaw: 1,
      legB: [-0.36, 0.18], legF: [0.4, -0.18],
    },
    dead: {
      rotate: -0.88, crouch: 20, headTilt: -0.2, fade: 0.82, glow: 0, wave: 0.2,
      armB: [-1.3, -1.85], armF: [0.9, 1.5], tridentA: 1.5, tridentLen: 82,
      legB: [0.5, 0.26], legF: [-0.46, -0.22], eye: "x", drop: 1, jaw: 0.9,
    },
  };

  /* ============================================================
     姿势总表 + 定义表
     ============================================================ */
  const POSES = {
    bokoblinKing: BOK_POSES,
    lynel: LYN_POSES,
    molduga: MOL_POSES,
    magmaOctorok: MAG_POSES,
    frostKeese: KEE_POSES,
    lakeSerpent: SER_POSES,
    stoneTalus: TAL_POSES,
    stalfosKing: STA_POSES,
    guardian: GDN_POSES,
    ganon: GNN_POSES,
  };

  const DEFS = {
    /* ---------- 1. 草原 ---------- */
    bokoblinKing: {
      name: "波克布林王",
      level: 1, biome: "草原",
      w: 292, h: 240,
      bodyH: 150,
      hp: 320, speed: 46, score: 1200,
      contactDamage: 10,
      barColor: "#8a5f3f",
      poses: BOK_POSES,
      anim: {
        idle: { frames: ["idle1", "idle2"], ms: 420 },
        walk: { frames: ["walk1", "walk2", "walk3", "walk4"], ms: 150 },
        attack: { frames: ["atk1", "atk2"], ms: 130 },
        hurt: { frames: ["hurt"], ms: 999 },
        dead: { frames: ["dead"], ms: 999 },
      },
      moves: [
        {
          id: "clubSmash", kind: "slash", rangeMin: 0, rangeMax: 150,
          windup: 0.55, active: 0.18, recover: 0.6, cooldown: 1.6,
          damage: 16, knock: 280, weight: 3, phase: 1,
          frames: ["atk1", "atk2"],
        },
        {
          id: "giantSweep", kind: "slash", rangeMin: 30, rangeMax: 195,
          windup: 0.75, active: 0.3, recover: 0.7, cooldown: 2.4,
          damage: 22, knock: 380, weight: 3, phase: 1, signature: true,
          frames: ["sweep1", "sweep2"],
        },
        {
          id: "leapSlam", kind: "slam",
          windup: 0.7, active: 0.28, recover: 0.85, cooldown: 2.8,
          damage: 24, knock: 330, shockRadius: 190, weight: 2, phase: 1, signature: true,
          frames: ["slam1", "slam2"],
        },
        {
          id: "rageSweep", kind: "slash", rangeMin: 40, rangeMax: 215,
          windup: 0.5, active: 0.32, recover: 0.6, cooldown: 2.0,
          damage: 28, knock: 420, weight: 3, phase: 2,
          frames: ["roar", "sweep2"],
        },
        {
          id: "rageSlam", kind: "slam",
          windup: 0.55, active: 0.3, recover: 0.7, cooldown: 2.2,
          damage: 30, knock: 380, shockRadius: 230, weight: 3, phase: 2,
          frames: ["slam1", "slam2"],
        },
      ],
      draw: drawBokoblinKing,
    },

    /* ---------- 2. 森林 ---------- */
    lynel: {
      name: "莱尼尔",
      level: 2, biome: "森林",
      w: 300, h: 240,
      bodyH: 165,
      hp: 380, speed: 62, score: 1600,
      contactDamage: 12,
      barColor: "#a8513c",
      poses: LYN_POSES,
      anim: {
        idle: { frames: ["idle1", "idle2"], ms: 400 },
        walk: { frames: ["walk1", "walk2", "walk3", "walk4"], ms: 120 },
        attack: { frames: ["slash1", "slash2"], ms: 120 },
        hurt: { frames: ["hurt"], ms: 999 },
        dead: { frames: ["dead"], ms: 999 },
      },
      moves: [
        {
          id: "gallop", kind: "charge",
          windup: 0.6, active: 0.75, recover: 0.9, cooldown: 3.0,
          damage: 26, knock: 440, chargeSpeed: 620, weight: 3, phase: 1, signature: true,
          frames: ["charge1", "charge2"],
        },
        {
          id: "fireBreath", kind: "spread", count: 4, spreadAngle: 0.5, speed: 300,
          windup: 0.6, active: 0.3, recover: 0.7, cooldown: 2.2,
          damage: 12, knock: 180, projectile: "fire", weight: 2, phase: 1, signature: true,
          frames: ["fire1", "fire2"],
        },
        {
          id: "swordSlash", kind: "slash", rangeMin: 0, rangeMax: 175,
          windup: 0.45, active: 0.18, recover: 0.5, cooldown: 1.2,
          damage: 18, knock: 300, weight: 3, phase: 1,
          frames: ["slash1", "slash2"],
        },
        {
          id: "arrowVolley", kind: "aimed", count: 3, interval: 0.18, speed: 460,
          windup: 0.5, active: 0.5, recover: 0.6, cooldown: 2.0,
          damage: 10, knock: 120, projectile: "arrow", weight: 2, phase: 1,
          frames: ["bow1", "bow2"],
        },
        {
          id: "fireStorm", kind: "spread", count: 7, spreadAngle: 0.9, speed: 340,
          windup: 0.5, active: 0.35, recover: 0.6, cooldown: 2.6,
          damage: 16, knock: 200, projectile: "fire", weight: 3, phase: 2,
          frames: ["fire1", "fire2"],
        },
        {
          id: "rageGallop", kind: "charge",
          windup: 0.4, active: 0.9, recover: 0.6, cooldown: 2.2,
          damage: 32, knock: 480, chargeSpeed: 760, weight: 3, phase: 2,
          frames: ["charge1", "charge2"],
        },
      ],
      draw: drawLynel,
    },

    /* ---------- 3. 沙漠 ---------- */
    molduga: {
      name: "莫尔德拉基",
      level: 3, biome: "沙漠",
      w: 320, h: 260,
      bodyH: 120,
      hp: 430, speed: 40, score: 1900,
      contactDamage: 14,
      barColor: "#c2a56d",
      poses: MOL_POSES,
      anim: {
        idle: { frames: ["idle1", "idle2"], ms: 520 },
        walk: { frames: ["swim1", "swim2", "swim3", "swim4"], ms: 190 },
        attack: { frames: ["bite1", "bite2"], ms: 150 },
        hurt: { frames: ["hurt"], ms: 999 },
        dead: { frames: ["dead"], ms: 999 },
      },
      moves: [
        {
          id: "burrowStrike", kind: "burrow",
          windup: 0.8, active: 0.35, recover: 0.9, cooldown: 3.4,
          damage: 28, knock: 380, weight: 3, phase: 1, signature: true,
          frames: ["dive1", "dive2", "erupt1"],
        },
        {
          id: "sandSpray", kind: "spread", count: 5, spreadAngle: 0.7, speed: 260,
          windup: 0.5, active: 0.25, recover: 0.6, cooldown: 2.0,
          damage: 11, knock: 160, projectile: "rock", weight: 2, phase: 1, signature: true,
          frames: ["spray1", "spray2"],
        },
        {
          id: "mawBite", kind: "slash", rangeMin: 0, rangeMax: 165,
          windup: 0.45, active: 0.2, recover: 0.55, cooldown: 1.5,
          damage: 22, knock: 340, weight: 3, phase: 1,
          frames: ["bite1", "bite2"],
        },
        {
          id: "rockRain", kind: "rain", count: 4,
          windup: 0.6, active: 0.4, recover: 0.6, cooldown: 2.4,
          damage: 14, projectile: "rock", weight: 2, phase: 1,
          frames: ["spray1", "spray2"],
        },
        {
          id: "eruptSlam", kind: "slam",
          windup: 0.7, active: 0.3, recover: 0.8, cooldown: 2.8,
          damage: 30, knock: 400, shockRadius: 210, weight: 3, phase: 2,
          frames: ["erupt1", "erupt2"],
        },
      ],
      draw: drawMolduga,
    },

    /* ---------- 4. 火山 ---------- */
    magmaOctorok: {
      name: "熔岩章鱼",
      level: 4, biome: "火山",
      w: 280, h: 250,
      bodyH: 150,
      hp: 470, speed: 38, score: 2100,
      contactDamage: 12,
      barColor: "#c1603a",
      poses: MAG_POSES,
      anim: {
        idle: { frames: ["idle1", "idle2"], ms: 480 },
        walk: { frames: ["walk1", "walk2", "walk3", "walk4"], ms: 200 },
        attack: { frames: ["fire1", "fire2"], ms: 150 },
        hurt: { frames: ["hurt"], ms: 999 },
        dead: { frames: ["dead"], ms: 999 },
      },
      moves: [
        {
          id: "fireFan", kind: "spread", count: 5, spreadAngle: 0.85, speed: 250,
          windup: 0.55, active: 0.25, recover: 0.6, cooldown: 2.0,
          damage: 12, knock: 180, projectile: "fire", weight: 3, phase: 1, signature: true,
          frames: ["fire1", "fire2"],
        },
        {
          id: "magmaSlam", kind: "slam",
          windup: 0.6, active: 0.25, recover: 0.8, cooldown: 2.6,
          damage: 24, knock: 340, shockRadius: 200, weight: 3, phase: 1, signature: true,
          frames: ["jump1", "jump2", "jump3"],
        },
        {
          id: "lavaSpit", kind: "aimed", count: 2, interval: 0.3, speed: 300,
          windup: 0.45, active: 0.4, recover: 0.5, cooldown: 1.8,
          damage: 14, knock: 160, projectile: "fire", weight: 2, phase: 1,
          frames: ["fire1", "fire2"],
        },
        {
          id: "fireRing", kind: "spread", count: 9, spreadAngle: 1.5, speed: 260,
          windup: 0.6, active: 0.3, recover: 0.6, cooldown: 2.6,
          damage: 16, knock: 200, projectile: "fire", weight: 3, phase: 2,
          frames: ["overheat", "fire2"],
        },
        {
          id: "eruptionSlam", kind: "slam",
          windup: 0.5, active: 0.28, recover: 0.7, cooldown: 2.2,
          damage: 30, knock: 380, shockRadius: 240, weight: 3, phase: 2,
          frames: ["jump2", "jump3"],
        },
      ],
      draw: drawMagmaOctorok,
    },

    /* ---------- 5. 雪山 ---------- */
    frostKeese: {
      name: "冰霜蝠王",
      level: 5, biome: "雪山",
      w: 300, h: 230,
      bodyH: 110,
      hp: 510, speed: 96, score: 2300,
      contactDamage: 11,
      barColor: "#7aa6c4",
      poses: KEE_POSES,
      anim: {
        idle: { frames: ["idle1", "idle2"], ms: 320 },
        walk: { frames: ["fly1", "fly2", "fly3", "fly4"], ms: 100 },
        attack: { frames: ["dive1", "dive2"], ms: 110 },
        hurt: { frames: ["hurt"], ms: 999 },
        dead: { frames: ["dead"], ms: 999 },
      },
      moves: [
        {
          id: "diveBomb", kind: "slash", rangeMin: 0, rangeMax: 165,
          windup: 0.45, active: 0.2, recover: 0.5, cooldown: 1.6,
          damage: 20, knock: 340, weight: 3, phase: 1, signature: true,
          frames: ["dive1", "dive2"],
        },
        {
          id: "iceRain", kind: "rain", count: 4,
          windup: 0.7, active: 0.35, recover: 0.7, cooldown: 2.6,
          damage: 12, projectile: "ice", weight: 3, phase: 1, signature: true,
          frames: ["ice1", "ice2"],
        },
        {
          id: "shardSpray", kind: "spread", count: 3, spreadAngle: 0.45, speed: 320,
          windup: 0.4, active: 0.25, recover: 0.5, cooldown: 1.6,
          damage: 10, knock: 140, projectile: "ice", weight: 2, phase: 1,
          frames: ["ice1", "ice2"],
        },
        {
          id: "swarmCall", kind: "summon", spawn: ["keese", "keese"],
          windup: 0.9, active: 0.4, recover: 0.6, cooldown: 4.5,
          weight: 2, phase: 1, signature: true,
          frames: ["call1", "call2"],
        },
        {
          id: "blizzard", kind: "rain", count: 7,
          windup: 0.6, active: 0.45, recover: 0.6, cooldown: 3.0,
          damage: 15, projectile: "ice", weight: 3, phase: 2,
          frames: ["ice1", "ice2"],
        },
        {
          id: "screechDive", kind: "slash", rangeMin: 0, rangeMax: 200,
          windup: 0.35, active: 0.22, recover: 0.45, cooldown: 2.0,
          damage: 26, knock: 420, weight: 3, phase: 2,
          frames: ["call1", "dive2"],
        },
      ],
      draw: drawFrostKeese,
    },

    /* ---------- 6. 湖泊 ---------- */
    lakeSerpent: {
      name: "湖之蛇",
      level: 6, biome: "湖泊",
      w: 300, h: 290,
      bodyH: 175,
      hp: 560, speed: 44, score: 2500,
      contactDamage: 13,
      barColor: "#4f8a7c",
      poses: SER_POSES,
      anim: {
        idle: { frames: ["idle1", "idle2"], ms: 460 },
        walk: { frames: ["swim1", "swim2", "swim3", "swim4"], ms: 170 },
        attack: { frames: ["sweep1", "sweep2"], ms: 140 },
        hurt: { frames: ["hurt"], ms: 999 },
        dead: { frames: ["dead"], ms: 999 },
      },
      moves: [
        {
          id: "waterJet", kind: "spread", count: 4, spreadAngle: 0.3, speed: 360,
          windup: 0.5, active: 0.3, recover: 0.6, cooldown: 1.9,
          damage: 14, knock: 200, projectile: "ice", weight: 3, phase: 1,
          frames: ["jet1", "jet2"],
        },
        {
          id: "tailSweep", kind: "slash", rangeMin: 20, rangeMax: 220,
          windup: 0.6, active: 0.25, recover: 0.65, cooldown: 2.2,
          damage: 24, knock: 400, weight: 3, phase: 1, signature: true,
          frames: ["sweep1", "sweep2"],
        },
        {
          id: "waterspout", kind: "rain", count: 3,
          windup: 0.55, active: 0.35, recover: 0.6, cooldown: 2.2,
          damage: 14, projectile: "ice", weight: 2, phase: 1, signature: true,
          frames: ["jet1", "jet2"],
        },
        {
          id: "coilLunge", kind: "slash", rangeMin: 0, rangeMax: 180,
          windup: 0.4, active: 0.2, recover: 0.5, cooldown: 1.4,
          damage: 20, knock: 320, weight: 3, phase: 1,
          frames: ["spray1", "spray2"],
        },
        {
          id: "submerge", kind: "burrow",
          windup: 0.7, active: 0.35, recover: 0.8, cooldown: 3.0,
          damage: 22, knock: 340, weight: 2, phase: 1,
          frames: ["sink1", "sink2"],
        },
        {
          id: "tidalCrush", kind: "slam",
          windup: 0.65, active: 0.3, recover: 0.8, cooldown: 2.8,
          damage: 30, knock: 400, shockRadius: 240, weight: 3, phase: 2,
          frames: ["sink2", "jet2"],
        },
        {
          id: "rageSpout", kind: "spread", count: 8, spreadAngle: 1.1, speed: 320,
          windup: 0.5, active: 0.35, recover: 0.6, cooldown: 2.4,
          damage: 17, knock: 240, projectile: "ice", weight: 3, phase: 2,
          frames: ["spray1", "jet2"],
        },
      ],
      draw: drawLakeSerpent,
    },

    /* ---------- 7. 遗迹 ---------- */
    stoneTalus: {
      name: "岩石巨人",
      level: 7, biome: "遗迹",
      w: 340, h: 290,
      bodyH: 200,
      hp: 620, speed: 34, score: 3000,
      contactDamage: 16,
      barColor: "#a89a78",
      poses: TAL_POSES,
      anim: {
        idle: { frames: ["idle1", "idle2"], ms: 560 },
        walk: { frames: ["walk1", "walk2", "walk3", "walk4"], ms: 240 },
        attack: { frames: ["punch1", "punch2"], ms: 170 },
        hurt: { frames: ["hurt"], ms: 999 },
        dead: { frames: ["dead"], ms: 999 },
      },
      moves: [
        {
          id: "boulderToss", kind: "aimed", count: 1, interval: 0.5, speed: 300,
          windup: 0.7, active: 0.3, recover: 0.7, cooldown: 2.4,
          damage: 22, knock: 320, projectile: "rock", weight: 3, phase: 1, signature: true,
          frames: ["throw1", "throw2"],
        },
        {
          id: "groundSmash", kind: "slam",
          windup: 0.8, active: 0.28, recover: 0.9, cooldown: 3.0,
          damage: 26, knock: 400, shockRadius: 230, weight: 3, phase: 1, signature: true,
          frames: ["smash1", "smash2"],
        },
        {
          id: "stonePunch", kind: "slash", rangeMin: 0, rangeMax: 160,
          windup: 0.5, active: 0.2, recover: 0.55, cooldown: 1.4,
          damage: 18, knock: 300, weight: 3, phase: 1,
          frames: ["punch1", "punch2"],
        },
        {
          id: "rockBarrage", kind: "rain", count: 4,
          windup: 0.65, active: 0.4, recover: 0.6, cooldown: 2.6,
          damage: 15, projectile: "rock", weight: 2, phase: 1,
          frames: ["throw1", "throw2"],
        },
        {
          id: "reassemble", kind: "slam",
          windup: 0.9, active: 0.35, recover: 0.7, cooldown: 4.0,
          damage: 22, knock: 360, shockRadius: 210, weight: 2, phase: 2,
          frames: ["assemble1", "assemble2"],
        },
        {
          id: "rockSlide", kind: "rain", count: 8,
          windup: 0.6, active: 0.45, recover: 0.6, cooldown: 3.0,
          damage: 18, projectile: "rock", weight: 3, phase: 2,
          frames: ["throw1", "throw2"],
        },
        {
          id: "titanSmash", kind: "slam",
          windup: 0.6, active: 0.3, recover: 0.8, cooldown: 2.6,
          damage: 34, knock: 460, shockRadius: 270, weight: 3, phase: 2,
          frames: ["smash1", "smash2"],
        },
      ],
      draw: drawStoneTalus,
    },

    /* ---------- 8. 迷失森林 ---------- */
    stalfosKing: {
      name: "骷髅王",
      level: 8, biome: "迷失森林",
      w: 340, h: 280,
      bodyH: 200,
      hp: 680, speed: 50, score: 3400,
      contactDamage: 15,
      barColor: "#8e6f9c",
      poses: STA_POSES,
      anim: {
        idle: { frames: ["idle1", "idle2"], ms: 500 },
        walk: { frames: ["walk1", "walk2", "walk3", "walk4"], ms: 180 },
        attack: { frames: ["slash1", "slash2"], ms: 140 },
        hurt: { frames: ["hurt"], ms: 999 },
        dead: { frames: ["dead"], ms: 999 },
      },
      moves: [
        {
          id: "greatCleave", kind: "slash", rangeMin: 0, rangeMax: 200,
          windup: 0.6, active: 0.22, recover: 0.7, cooldown: 2.0,
          damage: 24, knock: 380, weight: 3, phase: 1, signature: true,
          frames: ["slash1", "slash2"],
        },
        {
          id: "raiseDead", kind: "summon", spawn: ["stalfos", "stalfos"],
          windup: 0.9, active: 0.4, recover: 0.7, cooldown: 4.5,
          weight: 3, phase: 1, signature: true,
          frames: ["summon1", "summon2"],
        },
        {
          id: "tripleSlash", kind: "slash", rangeMin: 0, rangeMax: 175,
          windup: 0.3, active: 0.18, recover: 0.35, cooldown: 1.0,
          damage: 13, knock: 200, weight: 3, phase: 1,
          frames: ["combo1", "combo2"],
        },
        {
          id: "boneSpray", kind: "spread", count: 5, spreadAngle: 0.6, speed: 300,
          windup: 0.5, active: 0.28, recover: 0.6, cooldown: 2.2,
          damage: 12, knock: 180, projectile: "magic", weight: 2, phase: 1,
          frames: ["cast1", "cast2"],
        },
        {
          id: "boneStorm", kind: "rain", count: 6,
          windup: 0.6, active: 0.4, recover: 0.6, cooldown: 2.8,
          damage: 16, projectile: "magic", weight: 3, phase: 2,
          frames: ["cast1", "cast2"],
        },
        {
          id: "deathCombo", kind: "slash", rangeMin: 0, rangeMax: 215,
          windup: 0.45, active: 0.26, recover: 0.6, cooldown: 2.2,
          damage: 30, knock: 430, weight: 3, phase: 2,
          frames: ["combo1", "combo2"],
        },
        {
          id: "legionCall", kind: "summon", spawn: ["stalfos", "stalfos", "keese"],
          windup: 0.8, active: 0.4, recover: 0.6, cooldown: 4.5,
          weight: 2, phase: 2,
          frames: ["summon1", "summon2"],
        },
      ],
      draw: drawStalfosKing,
    },

    /* ---------- 9. 天空 ---------- */
    guardian: {
      name: "守护者",
      level: 9, biome: "天空",
      w: 360, h: 300,
      bodyH: 210,
      hp: 760, speed: 52, score: 4000,
      contactDamage: 18,
      barColor: "#4fa8a0",
      poses: GDN_POSES,
      anim: {
        idle: { frames: ["idle1", "idle2"], ms: 440 },
        walk: { frames: ["walk1", "walk2", "walk3", "walk4"], ms: 140 },
        attack: { frames: ["laser1", "laser2"], ms: 130 },
        hurt: { frames: ["hurt"], ms: 999 },
        dead: { frames: ["dead"], ms: 999 },
      },
      moves: [
        {
          id: "beamSweep", kind: "laser", sweep: 1.2,
          windup: 0.9, active: 0.6, recover: 0.8, cooldown: 3.2,
          damage: 26, knock: 240, weight: 3, phase: 1, signature: true,
          frames: ["laser1", "laser2"],
        },
        {
          id: "legStomp", kind: "slam",
          windup: 0.7, active: 0.25, recover: 0.8, cooldown: 2.6,
          damage: 24, knock: 360, shockRadius: 200, weight: 3, phase: 1, signature: true,
          frames: ["stomp1", "stomp2"],
        },
        {
          id: "cannonBurst", kind: "aimed", count: 3, interval: 0.15, speed: 420,
          windup: 0.5, active: 0.5, recover: 0.55, cooldown: 2.2,
          damage: 12, knock: 160, projectile: "magic", weight: 2, phase: 1,
          frames: ["turret1", "turret2"],
        },
        {
          id: "mineDrop", kind: "rain", count: 4,
          windup: 0.6, active: 0.4, recover: 0.6, cooldown: 2.4,
          damage: 15, projectile: "fire", weight: 2, phase: 1,
          frames: ["turret1", "turret2"],
        },
        {
          id: "overdriveBeam", kind: "laser", sweep: 2.2,
          windup: 0.7, active: 0.8, recover: 0.7, cooldown: 3.4,
          damage: 34, knock: 300, weight: 3, phase: 2,
          frames: ["overload", "laser2"],
        },
        {
          id: "droneCall", kind: "summon", spawn: ["keese", "keese"],
          windup: 0.8, active: 0.35, recover: 0.6, cooldown: 4.5,
          weight: 2, phase: 2,
          frames: ["turret1", "turret2"],
        },
      ],
      draw: drawGuardian,
    },

    /* ---------- 10. 城堡 ---------- */
    ganon: {
      name: "加侬",
      level: 10, biome: "城堡",
      w: 380, h: 340,
      bodyH: 240,
      hp: 900, speed: 54, score: 6000,
      contactDamage: 20,
      barColor: "#6a5a8c",
      poses: GNN_POSES,
      anim: {
        idle: { frames: ["idle1", "idle2"], ms: 480 },
        walk: { frames: ["walk1", "walk2", "walk3", "walk4"], ms: 160 },
        attack: { frames: ["thrust1", "thrust2"], ms: 130 },
        hurt: { frames: ["hurt"], ms: 999 },
        dead: { frames: ["dead"], ms: 999 },
      },
      moves: [
        {
          id: "magicBarrage", kind: "spread", count: 7, spreadAngle: 1.0, speed: 300,
          windup: 0.6, active: 0.3, recover: 0.6, cooldown: 2.2,
          damage: 14, knock: 200, projectile: "magic", weight: 3, phase: 1, signature: true,
          frames: ["cast1", "cast2"],
        },
        {
          id: "blinkStrike", kind: "blink", blinkDist: 220,
          windup: 0.4, active: 0.2, recover: 0.5, cooldown: 2.4,
          damage: 26, knock: 380, weight: 3, phase: 1, signature: true,
          frames: ["blink1", "blink2"],
        },
        {
          id: "summonHorde", kind: "summon", spawn: ["stalfos", "bokoblin", "keese"],
          windup: 1.0, active: 0.45, recover: 0.8, cooldown: 5.0,
          weight: 2, phase: 1, signature: true,
          frames: ["summon1", "summon2"],
        },
        {
          id: "tridentSlash", kind: "slash", rangeMin: 0, rangeMax: 190,
          windup: 0.5, active: 0.2, recover: 0.6, cooldown: 1.8,
          damage: 22, knock: 340, weight: 3, phase: 1,
          frames: ["thrust1", "thrust2"],
        },
        {
          id: "darkRain", kind: "rain", count: 6,
          windup: 0.6, active: 0.45, recover: 0.6, cooldown: 2.8,
          damage: 18, projectile: "magic", weight: 3, phase: 2,
          frames: ["cast1", "cast2"],
        },
        {
          id: "tridentQuake", kind: "slam",
          windup: 0.7, active: 0.3, recover: 0.8, cooldown: 3.0,
          damage: 34, knock: 460, shockRadius: 260, weight: 3, phase: 2,
          frames: ["thrust1", "thrust2"],
        },
        {
          id: "apocalypse", kind: "spread", count: 12, spreadAngle: 1.6, speed: 320,
          windup: 0.6, active: 0.4, recover: 0.7, cooldown: 3.4,
          damage: 20, knock: 260, projectile: "magic", weight: 3, phase: 2,
          frames: ["cast1", "cast2"],
        },
      ],
      draw: drawGanon,
    },
  };

  /* ---------- 预渲染所有姿势 ---------- */
  const VARIANTS = 3;
  let atlas = null;

  function build() {
    atlas = {};
    let seed = 9001;
    for (const id in DEFS) {
      const d = DEFS[id], a = {};
      for (const name in d.poses) {
        a[name] = ink.makeBoiled(d.w, d.h, (c) => d.draw(c, d.poses[name], seed), VARIANTS);
        seed += 977;
      }
      atlas[id] = a;
    }
    return atlas;
  }

  SKETCH.bosses = { DEFS, POSES, build, get atlas() { return atlas; } };
})();
