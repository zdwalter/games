/* ============================================================
   怪物 · 侧面骨骼与动作帧
   五只：波克布林(近战) / 章鱼怪(远程) / 蝙蝠(飞行) / 丘丘(跳跃) / 骷髅兵(盾兵)
   画风对齐 link.js：抖线 + 水彩平铺 + 排线阴影，同样的墨线粗细
   朝向 +x（向右），要朝左时由游戏引擎整体镜像
   ============================================================ */
(function () {
  "use strict";
  const SKETCH = (window.SKETCH = window.SKETCH || {});
  const ink = SKETCH.ink, rig = SKETCH.rig, C = ink.PALETTE;
  const { rng, joint, capsulePts, shape, stroke, hatch, ellipsePts } = ink;

  // 几处调过的固有色（同色系，比调色板亮一档，免得层层 multiply 之后发黑）
  const PIG = "#a9cb8a";      // 波克布林浅色吻部
  const OCT = "#c1654f";      // 章鱼怪身体
  const OCT_D = "#9c4a3c";    // 章鱼怪暗部
  const JELLY = "#8cc6a4";    // 丘丘果冻
  const JELLY_D = "#5b9077";  // 丘丘内芯
  const BAT = "#9376b5";      // 蝙蝠身体
  const BAT_D = "#6b5188";    // 蝙蝠远翼

  // 每张精灵的抖动都挂到 boil 帧上，三版线才会真的不一样
  function seeded(seed) {
    return rng((seed + ink.boilFrame * 7919) >>> 0);
  }

  /* ============================================================
     通用零件
     ============================================================ */

  /** 软体轮廓：椭圆 + 正弦扰动，下半压扁（像坐在纸上） */
  function jellyPts(cx, cy, rx, ry, wob, rand, segs, bias) {
    const n = segs || 18;
    const b = bias || 0;
    const pts = [];
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      const r = 1 + Math.sin(a * 2 + wob) * 0.055 + Math.sin(a * 3 - wob * 0.8 + b) * 0.05 + (rand() - 0.5) * 0.025;
      const sq = Math.sin(a) > 0 ? 0.88 : 1;
      pts.push([cx + Math.cos(a) * rx * r, cy + Math.sin(a) * ry * r * sq]);
    }
    return pts;
  }

  /** 沿一条脊椎线生成宽度渐变的带子（触手 / 尾巴 / 黏液），cap 会补个圆头 */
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
    const lw = o.width == null ? 2.1 : o.width;
    const opt = {
      rand, fill: o.fill, line: C.ink, width: lw,
      jitter: o.jitter == null ? 0.9 : o.jitter,
    };
    if (o.fillAlpha != null) opt.fillAlpha = o.fillAlpha;
    if (o.multiply === false) opt.multiply = false;
    shape(ctx, poly, opt);
    if (o.cap) {
      const t = spine[spine.length - 1], w = ws[ws.length - 1] * 0.5;
      const co = { rand, fill: o.fill, line: C.ink, width: lw, jitter: 0.7 };
      if (o.fillAlpha != null) co.fillAlpha = o.fillAlpha;
      if (o.multiply === false) co.multiply = false;
      shape(ctx, ellipsePts(t[0], t[1], w, w, 9), co);
    }
    return poly;
  }

  /** 举着的木棍：细柄 + 粗头，带木纹和排线 */
  function club(ctx, o) {
    const rand = o.rand;
    const a = o.a, len = o.len == null ? 42 : o.len;
    const g = [o.x, o.y];
    const mid = joint(g[0], g[1], a, len * 0.32);
    const hd = joint(g[0], g[1], a, len * 0.76);
    const tip = joint(g[0], g[1], a, len);
    shape(ctx, capsulePts(g, mid, 6, 8.5, 3), { rand, fill: C.brownDark, line: C.ink, width: 2.0, jitter: 0.7 });
    shape(ctx, capsulePts(mid, hd, 9.5, 15, 5), { rand, fill: C.brown, line: C.ink, width: 2.3, jitter: 1.2 });
    shape(ctx, ellipsePts(tip[0], tip[1], 10, 9, 12), { rand, fill: C.brown, line: C.ink, width: 2.1, jitter: 1.1 });
    hatch(ctx, ellipsePts(tip[0], tip[1], 8.5, 7.5, 12), { rand, angle: Math.PI / 4.4, gap: 4, alpha: 0.28 });
    const n1 = joint(g[0], g[1], a, len * 0.2);
    stroke(ctx, [[n1[0] + 1, n1[1] + 1], [mid[0] + 1, mid[1] + 1]], { rand, width: 1.3, color: C.ink, alpha: 0.35, passes: 1 });
    stroke(ctx, [[g[0] - 2, g[1]], [g[0] - 4, g[1] - 1]], { rand, width: 1.6, color: C.ink, alpha: 0.5, passes: 1 });
    return { tip };
  }

  /** 蝙蝠翼：a 是翼尖方向（joint 角度，0=向下），dir=+1 朝前 / -1 朝后 */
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
      rand, fill: o.fill, line: C.ink, width: o.width == null ? 2.2 : o.width,
      jitter: 1.3,
    };
    if (o.fillAlpha != null) opt.fillAlpha = o.fillAlpha;
    if (o.multiply === false) opt.multiply = false;
    shape(ctx, pts, opt);
    stroke(ctx, [[0, 0], [L * 0.58, -L * 0.24]], { rand, width: 1.5, color: C.ink, alpha: 0.42, passes: 1, detail: 2 });
    stroke(ctx, [[0, 0], [L * 0.74, -L * 0.04]], { rand, width: 1.5, color: C.ink, alpha: 0.42, passes: 1, detail: 2 });
    stroke(ctx, [[0, 0], [L * 1.00, L * 0.03]], { rand, width: 1.7, color: C.ink, alpha: 0.55, passes: 1, detail: 2 });
    if (o.hatch) hatch(ctx, pts, { rand, angle: Math.PI / 5, gap: 5, alpha: 0.18 });
    ctx.restore();
  }

  /** 卡通眼：眼白 + 瞳孔 + 高光；closed / x / squint 三种闭眼方式 */
  function eyeBall(ctx, o) {
    const rand = o.rand, w = o.w, h = o.h;
    if (o.closed === "x") {
      const r = w * 0.32;
      stroke(ctx, [[o.x - r, o.y - r], [o.x + r, o.y + r]], { rand, width: 2.2, passes: 1, detail: 1 });
      stroke(ctx, [[o.x - r, o.y + r], [o.x + r, o.y - r]], { rand, width: 2.2, passes: 1, detail: 1 });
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
    // 眼白要亮：不能被 multiply 压暗
    shape(ctx, ellipsePts(o.x, o.y, w * 0.5, h * 0.5, 13), {
      rand, fill: C.paper, line: C.ink, width: 2.0, jitter: 0.6, multiply: false, soft: false, fillAlpha: 0.97,
    });
    shape(ctx, ellipsePts(o.x + (o.look || 0), o.y + (o.lookY || 0), w * 0.22, h * 0.28, 10), {
      rand, fill: C.ink, line: C.ink, width: 1.2, jitter: 0.4, soft: false,
    });
    ctx.save();
    ctx.fillStyle = C.paper;
    ctx.beginPath();
    ctx.arc(o.x + w * 0.16, o.y - h * 0.2, Math.max(1.1, w * 0.1), 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  /** 石头（章鱼吐的 / 地上掉的） */
  function rock(ctx, o) {
    const rand = o.rand, r = o.r || 7;
    const pts = [
      [o.x - r, o.y - r * 0.15], [o.x - r * 0.45, o.y - r * 0.9],
      [o.x + r * 0.4, o.y - r * 0.95], [o.x + r, o.y - r * 0.1],
      [o.x + r * 0.6, o.y + r * 0.8], [o.x - r * 0.5, o.y + r * 0.85],
    ];
    shape(ctx, pts, { rand, fill: C.stone, line: C.ink, width: 2.0, jitter: 1.0 });
    hatch(ctx, pts, { rand, angle: Math.PI / 4, gap: 4, alpha: 0.3 });
  }

  /** 骷髅头（侧面，露出两只眼窝） */
  function skullHead(ctx, o) {
    const rand = o.rand, x = o.x, y = o.y, r = o.r || 12;
    const jaw = o.jaw || 0;
    // 颅骨
    shape(ctx, jellyPts(x, y - r * 0.12, r * 0.98, r * 0.92, 0.4, rand, 15, 1.1), {
      rand, fill: C.cream, line: C.ink, width: 2.5, jitter: 1.0, multiply: false, fillAlpha: 0.97,
    });
    // 下颌
    shape(ctx, [
      [x + r * 0.05, y + r * 0.4], [x + r * 0.96, y + r * 0.36],
      [x + r * 0.9, y + r * (0.9 + jaw * 0.55)], [x - r * 0.02, y + r * (0.96 + jaw * 0.55)],
    ], { rand, fill: C.cream, line: C.ink, width: 2.0, jitter: 0.8, multiply: false, fillAlpha: 0.97 });
    // 上下牙之间的缝
    if (jaw > 0.05) {
      shape(ctx, [
        [x + r * 0.1, y + r * 0.34], [x + r * 0.95, y + r * 0.3],
        [x + r * 0.94, y + r * (0.4 + jaw * 0.2)], [x + r * 0.06, y + r * (0.44 + jaw * 0.2)],
      ], { rand, fill: "#4a3a26", line: C.ink, width: 1.4, jitter: 0.5, soft: false });
    }
    // 牙缝
    for (let i = 0; i < 3; i++) {
      const tx = x + r * (0.26 + i * 0.23);
      stroke(ctx, [[tx, y + r * 0.46], [tx + 1, y + r * (0.88 + jaw * 0.55)]], {
        rand, width: 1.3, color: C.ink, alpha: 0.5, passes: 1, detail: 1,
      });
    }
    // 眼窝
    shape(ctx, ellipsePts(x + r * 0.46, y - r * 0.06, r * 0.3, r * 0.35, 10), {
      rand, fill: C.ink, line: C.ink, width: 1.4, jitter: 0.3, soft: false,
    });
    shape(ctx, ellipsePts(x - r * 0.34, y - r * 0.08, r * 0.22, r * 0.26, 10), {
      rand, fill: C.ink, line: C.ink, width: 1.4, jitter: 0.3, soft: false,
    });
    if (o.dead) {
      const r2 = r * 0.26, ex = x + r * 0.46, ey = y - r * 0.06;
      stroke(ctx, [[ex - r2, ey - r2], [ex + r2, ey + r2]], { rand, width: 1.8, color: C.paper, passes: 1, detail: 1 });
      stroke(ctx, [[ex - r2, ey + r2], [ex + r2, ey - r2]], { rand, width: 1.8, color: C.paper, passes: 1, detail: 1 });
    }
    // 鼻孔
    stroke(ctx, [[x + r * 0.14, y + r * 0.16], [x + r * 0.32, y + r * 0.32]], { rand, width: 1.7, passes: 1, detail: 1 });
    // 颅骨裂缝 + 颧骨排线
    stroke(ctx, [[x - r * 0.52, y - r * 0.6], [x - r * 0.16, y - r * 0.32], [x - r * 0.36, y - r * 0.04]], {
      rand, width: 1.4, color: C.ink, alpha: 0.45, passes: 1, detail: 1,
    });
    hatch(ctx, ellipsePts(x - r * 0.52, y + r * 0.34, r * 0.32, r * 0.22, 10), { rand, angle: -Math.PI / 4, gap: 3.6, alpha: 0.24 });
  }

  /** 胸腔：肋骨 + 锁骨 + 背板 */
  function ribcage(ctx, o) {
    const rand = o.rand, x = o.x, yTop = o.yTop, yBot = o.yBot, w = o.w;
    // 背板（脊柱一侧稍暗）
    shape(ctx, [
      [x - w * 0.3, yTop + 1], [x + w * 0.5, yTop], [x + w * 0.44, yBot], [x - w * 0.34, yBot - 1],
    ], { rand, fill: C.cream, line: C.ink, width: 2.4, jitter: 1.1, multiply: false, fillAlpha: 0.97 });
    // 锁骨
    stroke(ctx, [[x - w * 0.24, yTop + 3], [x + w * 0.44, yTop + 6]], { rand, width: 1.9, color: C.ink, alpha: 0.45, passes: 1, detail: 2 });
    // 肋骨：往外下方弯
    const n = 3;
    for (let i = 0; i < n; i++) {
      const t = i / (n - 1);
      const yy = yTop + (yBot - yTop) * (0.2 + t * 0.66);
      const ww = w * (0.5 + t * 0.06);
      stroke(ctx, [
        [x - ww * 0.34, yy - 3.5], [x + ww * 0.16, yy], [x + ww * 0.54, yy + 6.5],
      ], { rand, width: 1.9, color: C.ink, alpha: 0.62, passes: 1, detail: 2 });
      stroke(ctx, [
        [x - ww * 0.34, yy - 3.5], [x + ww * 0.16, yy], [x + ww * 0.54, yy + 6.5],
      ], { rand, width: 1.4, color: C.ink, alpha: 0.22, passes: 1, detail: 2 });
    }
    hatch(ctx, ellipsePts(x - w * 0.36, (yTop + yBot) / 2, w * 0.2, (yBot - yTop) * 0.4, 12), {
      rand, angle: -Math.PI / 4, gap: 4, alpha: 0.22,
    });
  }

  /* ============================================================
     1. 波克布林 —— 猪头小怪，举木棍，poke 型近战
     ============================================================ */
  const BOK = { hip: -34, shoulder: -58, headY: -69 };

  const BOK_DEF = {
    bob: 0, crouch: 0, lean: 0, headTilt: 0, rotate: 0,
    armB: [0.3, 0.52], armF: [0.16, 0.36],
    legB: [0.12, 0.02], legF: [-0.12, -0.02],
    clubA: 1.34, clubLen: 40,
    eye: "open", jaw: 0, drop: 0,
  };

  function drawBokoblin(ctx, pose, seed) {
    const P = Object.assign({}, BOK_DEF, pose);
    const rand = seeded(seed);
    const skew = (rand() - 0.5) * 2.2;          // 每张画歪一点，别像图标
    const hipY = BOK.hip + P.bob + P.crouch;
    const shY = BOK.shoulder + P.bob + P.crouch;
    const headY = BOK.headY + P.bob + P.crouch + P.headTilt * 10;
    const hipX = 0;
    const shX = P.lean * 0.6;
    const bx = shX * 0.5;

    if (P.rotate) { ctx.save(); ctx.translate(0, -8); ctx.rotate(P.rotate); ctx.translate(0, 8); }

    // ---- 后臂 ----
    rig.limb(ctx, {
      x: shX - 5, y: shY + 2, a1: P.armB[0], l1: 17, a2: P.armB[1], l2: 16,
      w1: 12, w2: 10, w3: 8.5, fill: C.tunic, line: C.ink, rand, jointDot: false, lw: 1.9,
    });

    // ---- 后腿（短粗）----
    const bk = joint(hipX - 5, hipY, P.legB[0], 17);
    const bf = joint(bk[0], bk[1], P.legB[1], 16);
    rig.limb(ctx, {
      x: hipX - 5, y: hipY, a1: P.legB[0], l1: 17, a2: P.legB[1], l2: 16,
      w1: 14, w2: 11.5, w3: 9.5, fill: C.hill, line: C.ink, rand, jointDot: false,
    });
    shape(ctx, capsulePts([bf[0] - 5, bf[1] - 3], [bf[0] + 9, bf[1] - 2], 12, 10, 4), {
      rand, fill: C.brownDark, line: C.ink, width: 2.0, jitter: 0.8,
    });

    // ---- 躯干：驼背 + 前凸的大肚皮 ----
    shape(ctx, [
      [bx - 12, shY - 1], [bx + 12, shY],
      [bx + 21, shY + 13], [bx + 23, hipY - 4],
      [bx + 13, hipY + 6], [bx - 13, hipY + 4],
      [bx - 19, shY + 15], [bx - 16, shY + 4],
    ], { rand, fill: C.hill, line: C.ink, width: 2.7, jitter: 1.2 });
    // 肚皮：浅色压在深色上，不能被 multiply 吃掉
    shape(ctx, jellyPts(bx + 7, hipY - 8, 12.5, 10.5, 0.8, rand, 14, 1.6), {
      rand, fill: C.cream, line: C.ink, width: 1.8, jitter: 0.9,
      multiply: false, soft: false, fillAlpha: 0.92,
    });
    hatch(ctx, ellipsePts(bx - 12, shY + 15, 6, 8.5, 12), { rand, angle: -Math.PI / 4, gap: 4.5, alpha: 0.24 });
    // 腰绳
    shape(ctx, [
      [bx - 15, hipY - 6], [bx + 17, hipY - 7],
      [bx + 17, hipY - 3], [bx - 15, hipY - 2],
    ], { rand, fill: C.brownDark, line: C.ink, width: 1.6, jitter: 0.7 });

    // ---- 前腿 ----
    const fk = joint(hipX + 5, hipY, P.legF[0], 17);
    const ff = joint(fk[0], fk[1], P.legF[1], 16);
    rig.limb(ctx, {
      x: hipX + 5, y: hipY, a1: P.legF[0], l1: 17, a2: P.legF[1], l2: 16,
      w1: 15, w2: 12, w3: 10, fill: PIG, line: C.ink, rand, jointDot: false,
    });
    shape(ctx, capsulePts([ff[0] - 6, ff[1] - 3], [ff[0] + 10, ff[1] - 2], 13, 11, 4), {
      rand, fill: C.brown, line: C.ink, width: 2.1, jitter: 0.9,
    });
    stroke(ctx, [[ff[0] - 4, ff[1] - 5], [ff[0] + 8, ff[1] - 5]], { rand, width: 1.5, color: C.ink, alpha: 0.45, passes: 1 });

    // ---- 猪头 ----
    const hx = shX + 5 + skew * 0.4, hy = headY;
    // 耳（先画，只露尖）
    rig.ear(ctx, { x: hx - 7, y: hy - 3, len: 15, dir: -1, fill: C.tunicDark, line: C.ink, rand });
    rig.ear(ctx, { x: hx - 3, y: hy - 6, len: 12, dir: -1, fill: C.hill, line: C.ink, rand });
    // 颅
    shape(ctx, jellyPts(hx, hy, 17, 13.5, 0.3, rand, 16, 0.8), {
      rand, fill: C.hill, line: C.ink, width: 2.6, jitter: 1.2,
    });
    // 脸盘（浅一档，让猪脸跳出来）
    shape(ctx, ellipsePts(hx + 6, hy + 1.5, 9.5, 9.5, 12), {
      rand, fill: PIG, line: C.ink, width: 1.7, jitter: 0.9, multiply: false, soft: false, fillAlpha: 0.85,
    });
    // 吻部
    shape(ctx, [
      [hx + 10, hy - 1], [hx + 23, hy + 1], [hx + 24, hy + 8], [hx + 10, hy + 9],
    ], { rand, fill: PIG, line: C.ink, width: 2.2, jitter: 0.8, multiply: false, soft: false, fillAlpha: 0.95 });
    // 鼻孔
    shape(ctx, ellipsePts(hx + 19, hy + 3.5, 1.9, 2.3, 8), { rand, fill: C.ink, line: C.ink, width: 1.2, soft: false, jitter: 0.3 });
    shape(ctx, ellipsePts(hx + 14.5, hy + 4, 1.7, 2.1, 8), { rand, fill: C.ink, line: C.ink, width: 1.2, soft: false, jitter: 0.3 });
    // 下颌（会张开）
    const jw = P.jaw;
    shape(ctx, [
      [hx + 9, hy + 8], [hx + 24, hy + 7.5],
      [hx + 22, hy + 12 + jw * 4.5], [hx + 9, hy + 13 + jw * 4.5],
    ], { rand, fill: C.tunic, line: C.ink, width: 2.1, jitter: 0.8 });
    if (jw > 0.05) {
      shape(ctx, [
        [hx + 10, hy + 8], [hx + 23.5, hy + 7.5],
        [hx + 22.5, hy + 10 + jw * 3.4], [hx + 10.5, hy + 11 + jw * 3.4],
      ], { rand, fill: "#5b2f2a", line: C.ink, width: 1.4, jitter: 0.5, soft: false });
    }
    // 獠牙（从下颌往上翘）
    shape(ctx, [
      [hx + 12, hy + 12 + jw * 3], [hx + 13, hy + 5 + jw * 3],
      [hx + 16, hy + 5.5 + jw * 3], [hx + 16.5, hy + 12 + jw * 3],
    ], { rand, fill: C.cream, line: C.ink, width: 1.6, jitter: 0.5, multiply: false, soft: false });
    // 眼 + 眉
    if (P.eye === "x") eyeBall(ctx, { x: hx + 3, y: hy - 4, w: 8, h: 8, closed: "x", rand });
    else rig.eye(ctx, { x: hx + 3, y: hy - 4, w: 8, h: 9, closed: P.eye === "closed", color: C.ink, rand });
    stroke(ctx, [[hx - 4, hy - 11], [hx + 9, hy - 9]], { rand, width: 2.2, passes: 1, detail: 1 });
    rig.tuft(ctx, { x: hx - 5, y: hy - 11, n: 3, h: 5, color: C.brownDark, rand });
    hatch(ctx, ellipsePts(hx - 9, hy + 3, 5.5, 6, 10), { rand, angle: Math.PI / 4, gap: 3.6, alpha: 0.22 });

    // ---- 前臂 + 木棍 ----
    const fh = rig.limb(ctx, {
      x: shX + 5, y: shY + 3, a1: P.armF[0], l1: 17, a2: P.armF[1], l2: 16,
      w1: 13, w2: 10.5, w3: 8.5, fill: C.hill, line: C.ink, rand, jointDot: false, lw: 1.9,
    });
    shape(ctx, ellipsePts(fh.end[0], fh.end[1], 6, 6, 9), {
      rand, fill: PIG, line: C.ink, width: 1.8, jitter: 0.6, multiply: false, soft: false,
    });
    club(ctx, { x: fh.end[0] + 1, y: fh.end[1] - 1, a: P.clubA, len: P.clubLen, rand });

    if (P.rotate) ctx.restore();

    if (P.drop) club(ctx, { x: 24, y: -6, a: 1.62, len: 38, rand });
  }

  const BOK_POSES = {
    idle1: {},
    idle2: {
      bob: -1.5, armB: [0.36, 0.58], armF: [0.1, 0.3], clubA: 1.42,
      legB: [0.16, 0.0], legF: [-0.16, 0.0],
    },

    walk1: { bob: -2, lean: 2, legB: [0.82, 0.14], legF: [-0.72, -0.14], armB: [-0.4, -0.12], armF: [0.62, 0.86], clubA: 1.5 },
    walk2: { bob: 1.5, lean: 2.5, legB: [0.2, -0.6], legF: [-0.1, 0.56], armB: [0.2, 0.44], armF: [0.24, 0.46], clubA: 1.24 },
    walk3: { bob: -2, lean: 2, legB: [-0.72, -0.14], legF: [0.82, 0.14], armB: [0.6, 0.86], armF: [-0.34, -0.08], clubA: 1.36 },
    walk4: { bob: 1.5, lean: 2.5, legB: [-0.1, 0.56], legF: [0.2, -0.6], armB: [0.4, 0.62], armF: [-0.12, -0.3], clubA: 1.28 },

    // 起手：棍子抡到脑后；命中：砸在身前
    atk1: {
      bob: -1, lean: -6, crouch: 2, headTilt: -0.25,
      armB: [-0.5, -0.05], armF: [-1.3, -2.0], clubA: -2.42,
      legB: [0.34, 0.06], legF: [-0.3, -0.06], jaw: 0.35,
    },
    atk2: {
      bob: 1, lean: 10, crouch: 4, headTilt: 0.2,
      armB: [0.6, 0.12], armF: [1.05, 1.5], clubA: 1.42,
      legB: [0.52, 0.1], legF: [-0.48, -0.1], jaw: 1,
    },

    hurt: {
      lean: -10, crouch: 1, headTilt: -0.35,
      armB: [-1.05, -1.55], armF: [-1.15, -1.66], clubA: -1.95,
      legB: [-0.32, 0.14], legF: [0.36, -0.14], eye: "closed", jaw: 1,
    },
    dead: {
      rotate: -1.45, crouch: 6, headTilt: -0.2,
      armB: [-1.3, -1.85], armF: [0.9, 1.5], clubA: 0.35, clubLen: 34,
      legB: [0.5, 0.25], legF: [-0.45, -0.2], eye: "x", drop: 1, jaw: 0.8,
    },
  };

  /* ============================================================
     2. 章鱼怪 —— 圆顶脑袋 + 触手，从嘴里吐石头
     ============================================================ */
  const OCS = { cy: -36, rx: 28, ry: 24 };

  const OCT_DEF = {
    bob: 0, crouch: 0, lean: 0, rotate: 0,
    snout: 0.12, snoutLen: 19, mouth: 0, rock: 0,
    tent: 0.4, sway: 1, wob: 0.4, eye: "open", slump: 0,
  };

  function drawOctorok(ctx, pose, seed) {
    const P = Object.assign({}, OCT_DEF, pose);
    const rand = seeded(seed);
    const skew = (rand() - 0.5) * 2.4;
    const cx = P.lean * 0.45 + skew * 0.3;
    const cy = OCS.cy + P.bob + P.crouch + (P.slump ? 16 : 0);
    const rx = OCS.rx * (P.slump ? 1.26 : 1) * (1 + P.mouth * 0.04);
    const ry = OCS.ry * (P.slump ? 0.54 : 1);

    if (P.rotate) { ctx.save(); ctx.translate(cx, cy); ctx.rotate(P.rotate); ctx.translate(-cx, -cy); }

    // ---- 触手（先画，压在身体下面；要摊得够开才像章鱼）----
    const nT = 6;
    for (let i = 0; i < nT; i++) {
      const t = i / (nT - 1) - 0.5;
      const bx = cx + t * 46 * (P.slump ? 1.5 : 1);
      const by = cy + ry * 0.34;
      const ph = P.tent + (i >= 3 ? 0 : Math.PI) + i * 0.5;
      const spine = [[bx, by]];
      let px = bx, py = by;
      if (P.slump) {
        const ang = t * 2.6;
        for (let k = 1; k <= 3; k++) {
          px += Math.sin(ang) * 11 + (rand() - 0.5) * 2;
          py += 3.6 + k * 0.3;
          spine.push([px, py]);
        }
      } else {
        const step = (30 + Math.cos(t * 2.4) * 3) / 4;
        for (let k = 1; k <= 4; k++) {
          const curlOut = k >= 3 ? (k - 2) * 4.2 : 0;
          px += Math.sin(ph + k * 1.05) * 3.4 * P.sway + t * 2.4 * k - curlOut;
          py += step * (k >= 3 ? 0.55 : 1);
          spine.push([px, py]);
        }
      }
      ribbon(ctx, spine, P.slump ? [13, 11, 9, 6, 4] : [16, 14.5, 12, 8.5, 5.5], {
        rand, fill: i % 2 ? OCT_D : OCT, width: 2.0, jitter: 0.9, cap: true,
      });
      // 吸盘
      if (!P.slump) {
        for (let k = 1; k < spine.length; k++) {
          shape(ctx, ellipsePts(spine[k][0] - 2, spine[k][1] - 1.5, 1.7, 1.5, 7), {
            rand, fill: C.cream, line: C.ink, width: 0.9, jitter: 0.3, multiply: false, soft: false, fillAlpha: 0.75,
          });
        }
      }
    }

    // ---- 圆顶身体 ----
    const body = jellyPts(cx, cy, rx, ry, P.wob, rand, 20, 1.4);
    shape(ctx, body, { rand, fill: OCT, line: C.ink, width: 2.7, jitter: 1.2, multiply: false, fillAlpha: 0.97 });
    // 后脑勺暗一档
    shape(ctx, jellyPts(cx - rx * 0.5, cy + 1, rx * 0.42, ry * 0.86, P.wob + 1, rand, 14, 2.2), {
      rand, fill: OCT_D, line: OCT_D, width: 1.4, jitter: 1.0, fillAlpha: 0.55,
    });
    // 浅色腹部
    shape(ctx, ellipsePts(cx + 2, cy + ry * 0.42, rx * 0.6, ry * 0.42, 14), {
      rand, fill: C.cream, line: C.ink, width: 1.8, jitter: 0.9,
      multiply: false, soft: false, fillAlpha: 0.8,
    });
    // 斑点
    for (let i = 0; i < 4; i++) {
      const sx = cx - rx * 0.46 + i * 8 + (rand() - 0.5) * 3;
      const sy = cy - ry * 0.48 + (i % 2) * 8.5 + (rand() - 0.5) * 3;
      shape(ctx, ellipsePts(sx, sy, 3.6, 3.2, 9), {
        rand, fill: OCT_D, line: C.ink, width: 1.3, jitter: 0.5, fillAlpha: 0.85,
      });
    }
    hatch(ctx, ellipsePts(cx - rx * 0.6, cy + ry * 0.24, rx * 0.26, ry * 0.46, 12), {
      rand, angle: -Math.PI / 4, gap: 4.5, alpha: 0.24,
    });

    // ---- 眼睛（圆顶上两只大眼，直接长在皮上，不套黑圈）----
    const ex = cx + rx * 0.26, ey = cy - ry * 0.44;
    const ec = P.eye === "x" ? "x" : (P.eye === "closed" ? "closed" : null);
    eyeBall(ctx, { x: ex - 13, y: ey + 2.5, w: 10.5, h: 11.5, closed: ec, look: 1, rand });
    eyeBall(ctx, { x: ex, y: ey, w: 14, h: 15, closed: ec, look: 2, rand });
    // 眉骨
    stroke(ctx, [[ex - 20, ey - 6.5], [ex - 7, ey - 8]], { rand, width: 2.0, passes: 1, detail: 1 });
    stroke(ctx, [[ex - 6, ey - 9.5], [ex + 7.5, ey - 8.5]], { rand, width: 2.2, passes: 1, detail: 1 });

    // ---- 吻部 / 嘴 ----
    const sx = cx + rx * 0.54, sy = cy + ry * 0.18;
    const sa = Math.PI / 2 + P.snout;
    const tip = joint(sx, sy, sa, P.snoutLen);
    ribbon(ctx, [[sx - 6, sy - 2], [sx + 6, sy - 1], [tip[0], tip[1]]], [19, 17, 14], {
      rand, fill: OCT, line: OCT_D, width: 2.3, jitter: 1.0, multiply: false, fillAlpha: 0.97, cap: true,
    });
    // 嘴环 + 嘴洞
    const mr = 5.5 + P.mouth * 5;
    shape(ctx, ellipsePts(tip[0] + 1.5, tip[1], mr * 0.8, mr, 12), {
      rand, fill: "#43302a", line: C.ink, width: 2.2, jitter: 0.7, soft: false,
    });
    if (P.mouth > 0.15) {
      // 张开时露出嘴唇
      shape(ctx, ellipsePts(tip[0] + 1.5, tip[1] - mr * 0.9, mr * 0.95, mr * 0.42, 10), {
        rand, fill: OCT_D, line: C.ink, width: 1.8, jitter: 0.6, multiply: false,
      });
      shape(ctx, ellipsePts(tip[0] + 1.5, tip[1] + mr * 0.85, mr * 0.9, mr * 0.36, 10), {
        rand, fill: OCT_D, line: C.ink, width: 1.8, jitter: 0.6, multiply: false,
      });
    }
    // 含在嘴里的石头 / 刚吐出去的石头
    if (P.rock > 0.05) {
      const fired = P.rock >= 0.75;
      const rp = fired ? [tip[0] + 21, tip[1] - 3] : [tip[0] + 1, tip[1] + 1];
      rock(ctx, { x: rp[0], y: rp[1], r: 6.5, rand });
      if (fired) {
        stroke(ctx, [[rp[0] - 16, rp[1] - 4], [rp[0] - 7, rp[1] - 2]], { rand, width: 1.6, color: C.ink, alpha: 0.4, passes: 1 });
        stroke(ctx, [[rp[0] - 15, rp[1] + 4], [rp[0] - 8, rp[1] + 3]], { rand, width: 1.6, color: C.ink, alpha: 0.3, passes: 1 });
      }
    }

    if (P.rotate) ctx.restore();

    if (P.slump) {
      hatch(ctx, ellipsePts(cx, -3, 42, 6, 16), { rand, angle: 0, gap: 5, alpha: 0.18 });
      stroke(ctx, [[cx - 44, -1.5], [cx + 42, -2.5]], { rand, width: 1.6, color: C.ink, alpha: 0.32, passes: 1, detail: 3 });
    }
  }

  const OCT_POSES = {
    idle1: {},
    idle2: { bob: -2, snout: 0.06, tent: 1.5, wob: 0.9 },

    walk1: { bob: -1, lean: 3, tent: 0.7, sway: 1.15, wob: 0.6 },
    walk2: { bob: 1, lean: 4, tent: 2.9, sway: 0.85, wob: 1.4 },

    // 起手：缩起来、吻部抬起、嘴里含石头
    atk1: { bob: -3, lean: -8, crouch: 2, snout: 0.55, mouth: 0.35, rock: 0.4, tent: 0.3, sway: 0.6, wob: 0.2 },
    // 命中：整个身体前冲，把石头吐出去
    atk2: { bob: -1, lean: 11, snout: -0.04, mouth: 1, rock: 1, tent: 1.5, sway: 1.4, wob: 1.1 },

    hurt: { lean: -12, crouch: 3, snout: 0.35, mouth: 0.8, eye: "closed", tent: 0.9, sway: 1.5, bob: 2 },
    dead: { slump: 1, eye: "x", mouth: 0.5, wob: 1.8 },
  };

  /* ============================================================
     3. 蝙蝠 —— 独眼飞行怪，悬空然后俯冲
     ============================================================ */
  const KEE = { baseY: -13 };

  const KEE_DEF = {
    bob: 0, alt: 26, flap: 0.7, rotate: 0, mouth: 0,
    eye: "open", claw: 0, tail: 0, wing: 1,
  };

  function drawKeese(ctx, pose, seed) {
    const P = Object.assign({}, KEE_DEF, pose);
    const rand = seeded(seed);
    const skew = (rand() - 0.5) * 2;
    const cx = skew * 0.5;
    const cy = KEE.baseY - P.alt + P.bob;

    if (P.rotate) { ctx.save(); ctx.translate(cx, cy); ctx.rotate(P.rotate); ctx.translate(-cx, -cy); }

    // ---- 远侧翼（在身后，暗一档）----
    batWing(ctx, {
      x: cx - 3, y: cy - 3, a: -0.95 - P.flap * 1.15, dir: -1, len: 42 * P.wing,
      fill: BAT_D, fillAlpha: 0.95, rand, hatch: true,
    });

    // ---- 尾膜 ----
    if (P.tail) {
      ribbon(ctx, [[cx - 6, cy + 9], [cx - 13, cy + 17], [cx - 17, cy + 23]], [8, 5, 2.5], {
        rand, fill: BAT_D, width: 1.8, jitter: 0.8, fillAlpha: 0.95,
      });
    }

    // ---- 耳朵（先画，只露尖）----
    rig.ear(ctx, { x: cx - 6, y: cy - 7, len: 17, dir: -1, fill: BAT_D, line: C.ink, rand });
    rig.ear(ctx, { x: cx + 3, y: cy - 9, len: 14, dir: 1, fill: BAT, line: C.ink, rand });

    // ---- 身体：毛球 ----
    const body = jellyPts(cx, cy, 13, 12.5, 0.5 + P.bob * 0.12, rand, 16, 0.5);
    shape(ctx, body, { rand, fill: BAT, line: C.ink, width: 2.6, jitter: 1.3, multiply: false, fillAlpha: 0.97 });
    hatch(ctx, ellipsePts(cx - 7, cy + 3, 5.5, 6.5, 11), { rand, angle: -Math.PI / 4, gap: 4, alpha: 0.24 });
    // 头顶两撮毛
    stroke(ctx, [[cx - 3, cy - 11], [cx - 4, cy - 15]], { rand, width: 1.8, passes: 1, detail: 1 });
    stroke(ctx, [[cx + 1, cy - 12], [cx + 1.5, cy - 16]], { rand, width: 1.8, passes: 1, detail: 1 });

    // ---- 独眼（要亮）----
    const ec = P.eye === "x" ? "x" : (P.eye === "closed" ? "closed" : null);
    shape(ctx, ellipsePts(cx + 3.5, cy - 1, 8.5, 8.5, 12), { rand, fill: BAT_D, line: C.ink, width: 1.6, jitter: 0.6 });
    eyeBall(ctx, { x: cx + 3.5, y: cy - 1, w: 15, h: 15, closed: ec, look: 2.5, rand });
    // 眉骨
    stroke(ctx, [[cx - 5.5, cy - 10], [cx + 11, cy - 8]], { rand, width: 2.2, passes: 1, detail: 1 });

    // ---- 嘴 + 小尖牙 ----
    if (P.mouth > 0.05) {
      shape(ctx, ellipsePts(cx + 5, cy + 8, 4 + P.mouth * 3, 2.5 + P.mouth * 3.5, 11), {
        rand, fill: "#4b2b3f", line: C.ink, width: 1.8, jitter: 0.6, soft: false,
      });
      shape(ctx, [[cx + 1.5, cy + 5.5], [cx + 3.2, cy + 11.5], [cx + 5.2, cy + 6.8]], { rand, fill: C.cream, line: C.ink, width: 1.3, jitter: 0.4, multiply: false, soft: false });
      shape(ctx, [[cx + 7, cy + 6.5], [cx + 8.6, cy + 12], [cx + 10.6, cy + 7.2]], { rand, fill: C.cream, line: C.ink, width: 1.3, jitter: 0.4, multiply: false, soft: false });
    }

    // ---- 爪子 ----
    const cl = P.claw;
    if (cl > 0.05) {
      for (let i = 0; i < 2; i++) {
        const fx = cx + 5 + i * 5 + cl * 7;
        const fy = cy + 10 + i * 1.5 + cl * 3;
        const k = joint(fx, fy, 1.1 + i * 0.2, 9 + cl * 5);
        ribbon(ctx, [[cx + 2 + i * 4, cy + 7], [fx, fy], [k[0], k[1]]], [5, 4, 2.5], {
          rand, fill: BAT_D, width: 1.8, jitter: 0.7, cap: true,
        });
      }
    }

    // ---- 近侧翼（压在身体前面，但要避开眼睛）----
    batWing(ctx, {
      x: cx + 6, y: cy + 4, a: 0.9 + P.flap * 1.2, dir: 1, len: 46 * P.wing,
      fill: BAT, fillAlpha: 0.95, rand,
    });

    if (P.rotate) ctx.restore();

    if (P.alt < 6) {
      hatch(ctx, ellipsePts(cx, -2, 20, 5, 14), { rand, angle: 0, gap: 4, alpha: 0.18 });
    }
  }

  const KEE_POSES = {
    idle1: { alt: 26, flap: 0.78 },
    idle2: { alt: 22, flap: 0.3, bob: -1.5 },

    fly1: { alt: 23, flap: 0.98, bob: -2, tail: 1 },
    fly2: { alt: 30, flap: 0.5, bob: 1, tail: 1 },
    fly3: { alt: 26, flap: 0.02, bob: -1, tail: 1 },
    fly4: { alt: 19, flap: 0.52, bob: 2.5, tail: 1 },

    atk1: { alt: 44, flap: 1.0, rotate: -0.34, bob: -2, mouth: 0.25, tail: 1, wing: 0.92 },
    atk2: { alt: 9, flap: 0.42, rotate: 0.5, bob: 0, mouth: 1, claw: 1, wing: 0.62, tail: 1 },

    hurt: { alt: 16, flap: 0.22, rotate: -0.62, bob: 2, eye: "closed", mouth: 0.7, claw: 0.3 },
    dead: { alt: 0, flap: -0.3, rotate: 1.35, eye: "x", mouth: 0.6, claw: 0.15, bob: 3 },
  };

  /* ============================================================
     4. 丘丘 —— 半透明果冻，一跳一跳地逼近
     ============================================================ */
  const CHU = { rx: 29, ry: 34 };

  const CHU_DEF = {
    bob: 0, squash: 0, stretch: 0, lean: 0, wob: 0.4,
    eye: "open", mouth: 0, splat: 0, rotate: 0,
  };

  function drawChuchu(ctx, pose, seed) {
    const P = Object.assign({}, CHU_DEF, pose);
    const rand = seeded(seed);
    const skew = (rand() - 0.5) * 2.2;
    const ry = CHU.ry * (1 - P.squash * 0.72 + P.stretch * 0.34);
    const rx = CHU.rx * (1 + P.squash * 0.42 - P.stretch * 0.24);
    const cx = P.lean * 0.5 + skew * 0.4;
    const cy = -ry * 0.9 + P.bob;

    if (P.rotate) { ctx.save(); ctx.translate(cx, cy); ctx.rotate(P.rotate); ctx.translate(-cx, -cy); }

    // ---- 落地溅开的水花 ----
    if (P.splat > 0.05) {
      const n = Math.round(3 + P.splat * 4);
      for (let i = 0; i < n; i++) {
        const s = i % 2 ? 1 : -1;
        const dx = cx + s * (rx * 0.8 + i * 4.5 + rand() * 4);
        const dy = -1 - rand() * 5 * P.splat;
        const r = 3.2 - i * 0.25;
        shape(ctx, ellipsePts(dx, dy, r * 1.15, r, 9), {
          rand, fill: JELLY, line: C.ink, width: 1.5, jitter: 0.7, fillAlpha: 0.8, multiply: false,
        });
      }
    }

    // ---- 果冻本体（半透明）----
    const body = jellyPts(cx, cy, rx, ry, P.wob, rand, 20, 0.6);
    shape(ctx, body, {
      rand, fill: JELLY, line: C.ink, width: 2.7, jitter: 1.2,
      fillAlpha: 0.66, multiply: false, soft: false,
    });
    // 内芯
    shape(ctx, jellyPts(cx + 1, cy + ry * 0.24, rx * 0.44, ry * 0.34, P.wob + 1.2, rand, 14, 2), {
      rand, fill: JELLY_D, line: JELLY_D, width: 1.4, jitter: 1.0,
      fillAlpha: 0.55, multiply: false, soft: false,
    });
    // 顶部将落未落的一滴（软软地歪一边）
    const tipx = cx - rx * 0.08, tipy = cy - ry * 0.94;
    const tw = P.wob;
    ribbon(ctx, [
      [tipx - 3, tipy + 10], [tipx + 3 + tw * 1.5, tipy + 1],
      [tipx + 7 + tw * 2.5, tipy - 7], [tipx + 8 + tw * 3, tipy - 12],
    ], [17, 13, 9, 6], {
      rand, fill: JELLY, line: C.ink, width: 2.2, jitter: 1.2, fillAlpha: 0.66, multiply: false, cap: true,
    });
    // 高光
    shape(ctx, ellipsePts(cx - rx * 0.42, cy - ry * 0.3, rx * 0.18, ry * 0.14, 10), {
      rand, fill: C.paper, line: C.paper, width: 1.2, jitter: 0.9, fillAlpha: 0.75, multiply: false, soft: false,
    });
    // 底部排线
    hatch(ctx, ellipsePts(cx - rx * 0.5, cy + ry * 0.3, rx * 0.3, ry * 0.34, 12), {
      rand, angle: -Math.PI / 4, gap: 5, alpha: 0.2,
    });

    // ---- 眼睛（一大一小，不对称才像手绘）----
    const ex = cx + rx * 0.28, ey = cy - ry * 0.32;
    const ec = P.eye === "x" ? "x" : (P.eye === "closed" ? "closed" : (P.eye === "squint" ? "squint" : null));
    eyeBall(ctx, { x: ex - rx * 0.5, y: ey + 2.5, w: 13, h: 14, closed: ec, look: 1.5, rand });
    eyeBall(ctx, { x: ex, y: ey - 1, w: 10, h: 10.5, closed: ec, look: 1.5, rand });

    // ---- 嘴 ----
    if (P.mouth > 0.05) {
      const mw = 5 + P.mouth * 5;
      const mx = cx + rx * 0.04, my = cy + ry * 0.28;
      const mo = P.mouth * 3.5;
      shape(ctx, [
        [mx - mw * 0.6, my + 1], [mx + mw * 0.4, my - 0.5],
        [mx + mw * 0.75, my + mw * 0.4 + mo], [mx + mw * 0.1, my + mw * 0.65 + mo],
        [mx - mw * 0.55, my + mw * 0.45 + mo * 0.7],
      ], { rand, fill: "#3f6b52", line: C.ink, width: 1.9, jitter: 0.7, soft: false, fillAlpha: 0.95 });
    }

    if (P.rotate) ctx.restore();
  }

  const CHU_POSES = {
    idle1: { wob: 0.2 },
    idle2: { squash: 0.13, wob: 1.8 },

    // 蓄力 → 起跳 → 最高点 → 落地砸开
    hop1: { squash: 0.38, wob: 0.4, lean: 1, bob: 1 },
    hop2: { stretch: 0.5, bob: -7, wob: 1.0, mouth: 1 },
    hop3: { stretch: 0.12, bob: -14, wob: 2.6, mouth: 0.4 },
    hop4: { squash: 0.52, wob: 3.4, splat: 1, mouth: 0.9 },

    // 起手：压扁蓄力、眯眼；命中：整只扑出去
    atk1: { squash: 0.34, lean: -5, wob: 0.2, eye: "squint" },
    atk2: { stretch: 0.62, bob: -4, lean: 9, wob: 1.5, splat: 0.8, mouth: 1 },

    hurt: { squash: 0.24, lean: -8, wob: 3.0, eye: "closed", mouth: 0.7, bob: 1 },
    dead: { squash: 0.7, wob: 4.4, eye: "x", mouth: 0.45, splat: 1 },
  };

  /** 骨弯刀（骷髅兵的兵器，故意和林克的直剑区分开） */
  function boneBlade(ctx, o) {
    const rand = o.rand, a = o.a, len = o.len == null ? 48 : o.len;
    const g = [o.x, o.y];
    const guardC = joint(g[0], g[1], a, 9);
    // 握把
    shape(ctx, capsulePts(g, guardC, 6.5, 6, 3), { rand, fill: C.brownDark, line: C.ink, width: 1.9, jitter: 0.7 });
    // 护手
    const pa = a + Math.PI / 2;
    const g1 = joint(guardC[0], guardC[1], pa, 8.5);
    const g2 = joint(guardC[0], guardC[1], pa + Math.PI, 8.5);
    shape(ctx, capsulePts(g1, g2, 5, 5, 3), { rand, fill: C.stoneDark, line: C.ink, width: 1.8, jitter: 0.7 });
    // 刀身：沿一条弧线采样，越往前越细
    const n = 6, curve = o.curve == null ? 0.5 : o.curve;
    const spine = [], ws = [];
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      spine.push(joint(g[0], g[1], a + t * curve, 9 + len * t));
      ws.push(12 - t * 9);
    }
    ribbon(ctx, spine, ws, { rand, fill: "#efe7cf", width: 2.1, jitter: 0.8, cap: true });
    // 刀背一刀高光
    stroke(ctx, [spine[1], spine[3], spine[5]], { rand, width: 1.4, color: C.ink, alpha: 0.3, passes: 1, detail: 2 });
    hatch(ctx, [spine[0], spine[2], spine[4], spine[6], [spine[3][0] - 5, spine[3][1] + 5]], {
      rand, angle: Math.PI / 4, gap: 4, alpha: 0.2,
    });
    return { tip: spine[n], grip: g };
  }

  /* ============================================================
     5. 骷髅兵 —— 盾剑骷髅战士，正面格挡
     ============================================================ */
  const STA = { hip: -44, shoulder: -80, headY: -94 };

  const STA_DEF = {
    bob: 0, crouch: 0, lean: 0, headTilt: 0, rotate: 0,
    armB: [0.22, 0.46], armF: [0.16, 0.52],
    legB: [0.1, 0.0], legF: [-0.1, 0.0],
    swordA: 1.05, jaw: 0, eye: "open", detach: 0, drop: 0, guardX: 0, guardY: 0,
  };

  function drawStalfos(ctx, pose, seed) {
    const P = Object.assign({}, STA_DEF, pose);
    const rand = seeded(seed);
    const skew = (rand() - 0.5) * 2;
    const hipY = STA.hip + P.bob + P.crouch;
    const shY = STA.shoulder + P.bob + P.crouch;
    const headY = STA.headY + P.bob + P.crouch + P.headTilt * 10;
    const hipX = 0;
    const shX = P.lean * 0.6;

    if (P.rotate) { ctx.save(); ctx.translate(0, -10); ctx.rotate(P.rotate); ctx.translate(0, 10); }

    // ---- 后臂 ----
    rig.limb(ctx, {
      x: shX - 4, y: shY + 3, a1: P.armB[0], l1: 20, a2: P.armB[1], l2: 19,
      w1: 9, w2: 7.5, w3: 6.5, fill: C.stone, line: C.ink, rand,
    });

    // ---- 后腿 ----
    const bk = joint(hipX - 4, hipY, P.legB[0], 23);
    const bf = joint(bk[0], bk[1], P.legB[1], 22);
    rig.limb(ctx, {
      x: hipX - 4, y: hipY, a1: P.legB[0], l1: 23, a2: P.legB[1], l2: 22,
      w1: 10, w2: 8, w3: 6.5, fill: C.stoneDark, line: C.ink, rand,
    });
    shape(ctx, capsulePts([bf[0] - 4, bf[1] - 4], [bf[0] + 8, bf[1] - 2], 10, 8, 4), {
      rand, fill: C.stone, line: C.ink, width: 1.9, jitter: 0.7,
    });

    // ---- 脊椎 + 骨盆 ----
    shape(ctx, capsulePts([hipX, hipY + 2], [shX * 0.5, shY + 2], 9, 8, 4), {
      rand, fill: C.stone, line: C.ink, width: 2.0, jitter: 0.8,
    });
    shape(ctx, [
      [hipX - 11, hipY - 4], [hipX + 11, hipY - 4], [hipX + 8, hipY + 7], [hipX - 8, hipY + 7],
    ], { rand, fill: C.cream, line: C.ink, width: 2.2, jitter: 0.9, multiply: false, fillAlpha: 0.95 });

    // ---- 胸腔 ----
    ribcage(ctx, { x: shX * 0.5, yTop: shY + 1, yBot: hipY - 6, w: 30, ribs: 3, rand });
    for (let i = 0; i < 4; i++) {
      const t = i / 3;
      const sy = shY + 6 + (hipY - 8 - shY) * t;
      shape(ctx, ellipsePts(shX * 0.5 - 9, sy, 3.2, 2.6, 8), {
        rand, fill: C.stone, line: C.ink, width: 1.2, jitter: 0.4,
      });
    }

    // ---- 前腿 ----
    const fk = joint(hipX + 4, hipY, P.legF[0], 23);
    const ff = joint(fk[0], fk[1], P.legF[1], 22);
    rig.limb(ctx, {
      x: hipX + 4, y: hipY, a1: P.legF[0], l1: 23, a2: P.legF[1], l2: 22,
      w1: 11, w2: 8.5, w3: 7, fill: C.cream, line: C.ink, rand,
    });
    stroke(ctx, ellipsePts(fk[0], fk[1], 5.2, 4.4, 9), { rand, closed: true, width: 1.5, color: C.ink, alpha: 0.5 });
    shape(ctx, capsulePts([ff[0] - 5, ff[1] - 4], [ff[0] + 9, ff[1] - 2], 11, 9, 4), {
      rand, fill: C.stoneDark, line: C.ink, width: 2.0, jitter: 0.8,
    });

    // ---- 头（骷髅）----
    const hx = shX + 2 + skew * 0.5;
    const hy = headY + (P.detach ? 14 : 0);
    const hxx = hx + (P.detach ? 16 : 0);
    if (!P.detach) {
      shape(ctx, capsulePts([shX * 0.5, shY - 1], [hxx, hy + 9], 6.5, 6, 3), {
        rand, fill: C.stone, line: C.ink, width: 1.8, jitter: 0.6,
      });
    }
    skullHead(ctx, { x: hxx, y: hy, r: 12.5, jaw: P.jaw, dead: P.eye === "x", rand });

    // ---- 前臂 + 盾 + 剑 ----
    const fh = rig.limb(ctx, {
      x: shX + 4, y: shY + 3, a1: P.armF[0], l1: 20, a2: P.armF[1], l2: 19,
      w1: 10, w2: 8, w3: 6.5, fill: C.cream, line: C.ink, rand,
    });
    stroke(ctx, ellipsePts(fh.mid[0], fh.mid[1], 4.8, 4.1, 9), { rand, closed: true, width: 1.5, color: C.ink, alpha: 0.5 });

    // 盾（举在前手，压得低一点、往前一点，别把肋骨全挡住）
    const gx = P.armF[0] > 0.7 ? 2 : 0;
    const shX2 = fh.end[0] + 17 + P.guardX + gx;
    const shY2 = fh.end[1] - 1 + P.guardY;
    const sp = rig.shield(ctx, { x: shX2, y: shY2, w: 26, h: 34, fill: C.stoneDark, rand });
    hatch(ctx, sp, { rand, angle: -Math.PI / 4, gap: 5, alpha: 0.24 });
    shape(ctx, ellipsePts(shX2, shY2 - 2, 5.5, 7, 11), {
      rand, fill: C.red, line: C.ink, width: 1.6, jitter: 0.6,
    });
    stroke(ctx, [[sp[0][0] + 2, sp[0][1] + 3], [sp[4][0] + 1, sp[4][1] - 2]], { rand, width: 1.6, color: C.ink, alpha: 0.4, passes: 1 });

    // 骨弯刀
    boneBlade(ctx, { x: fh.end[0] - 2, y: fh.end[1] - 2, a: P.swordA, len: 46, rand });

    if (P.rotate) ctx.restore();

    if (P.drop) {
      boneBlade(ctx, { x: 26, y: -6, a: 1.62, len: 42, rand });
    }
  }

  const STA_POSES = {
    idle1: { swordA: 1.05 },
    idle2: { bob: -1.5, armB: [0.28, 0.5], armF: [0.2, 0.56], swordA: 1.2, headTilt: 0.05 },

    walk1: { bob: -1, lean: 2, legB: [0.52, 0.1], legF: [-0.44, -0.1], armB: [-0.36, -0.12], armF: [0.36, 0.62], swordA: 1.28 },
    walk2: { bob: 1, lean: 2, legB: [0.14, -0.46], legF: [-0.06, 0.42], armB: [0.05, 0.3], armF: [0.08, 0.34], swordA: 1.0 },
    walk3: { bob: -1, lean: 2, legB: [-0.44, -0.1], legF: [0.52, 0.1], armB: [0.4, 0.66], armF: [-0.28, -0.08], swordA: 1.28 },
    walk4: { bob: 1, lean: 2, legB: [-0.06, 0.42], legF: [0.14, -0.46], armB: [0.26, 0.52], armF: [-0.16, -0.42], swordA: 1.0 },

    // 起手：剑举过顶、身体后仰、盾稍微移开
    atk1: {
      bob: -1, lean: -7, crouch: 2, headTilt: -0.15,
      armB: [-0.72, -0.1], armF: [-1.2, -1.9], swordA: -2.3,
      legB: [0.32, 0.06], legF: [-0.3, -0.06], jaw: 0.5, guardY: 4, guardX: -3,
    },
    // 命中：整个身体压上去劈下，盾甩到外侧
    atk2: {
      bob: 1, lean: 11, crouch: 5, headTilt: 0.22,
      armB: [0.66, 0.2], armF: [1.0, 1.46], swordA: 1.42,
      legB: [0.54, 0.12], legF: [-0.5, -0.12], jaw: 1, guardX: -6, guardY: 8,
    },

    hurt: {
      lean: -9, crouch: 2, headTilt: -0.4,
      armB: [-1.0, -1.5], armF: [-0.85, -1.35], swordA: -1.15,
      legB: [-0.26, 0.14], legF: [0.32, -0.14], eye: "closed", jaw: 1, guardY: -3,
    },
    dead: {
      rotate: -1.45, crouch: 4, headTilt: 0.35,
      armB: [-1.35, -1.85], armF: [1.0, 1.6], swordA: 0.3,
      legB: [0.55, 0.3], legF: [-0.5, -0.3], eye: "x", jaw: 1,
      detach: 1, drop: 1, guardX: -10, guardY: 10,
    },
  };

  /* ============================================================
     姿势表 / 定义表
     ============================================================ */
  const POSES = {
    bokoblin: BOK_POSES,
    octorok: OCT_POSES,
    keese: KEE_POSES,
    chuchu: CHU_POSES,
    stalfos: STA_POSES,
  };

  const DEFS = {
    bokoblin: {
      name: "波克布林",
      w: 200, h: 150,
      bodyH: 82,
      hp: 30, speed: 96,
      score: 100,
      poses: BOK_POSES,
      ai: {
        type: "melee",
        sightRange: 420,
        attackRange: 46,
        windup: 380, active: 150, recover: 520,
        damage: 7, knock: 130,
        cooldown: 900,
        turnRate: 5.2,
      },
      anim: {
        idle: { frames: ["idle1", "idle2"], ms: 420 },
        walk: { frames: ["walk1", "walk2", "walk3", "walk4"], ms: 150 },
        attack: { frames: ["atk1", "atk2"], ms: 110 },
        hurt: { frames: ["hurt"], ms: 999 },
        dead: { frames: ["dead"], ms: 999 },
      },
      draw: drawBokoblin,
    },

    octorok: {
      name: "章鱼怪",
      w: 190, h: 150,
      bodyH: 66,
      hp: 46, speed: 34,
      score: 150,
      poses: OCT_POSES,
      ai: {
        type: "ranged",
        sightRange: 520,
        attackRange: 300,
        windup: 620, active: 200, recover: 700,
        damage: 9, knock: 90,
        cooldown: 1500,
        keepAway: 210,
        projectile: { kind: "rock", speed: 190, gravity: 0, life: 2600 },
      },
      anim: {
        idle: { frames: ["idle1", "idle2"], ms: 520 },
        walk: { frames: ["walk1", "walk2"], ms: 360 },
        attack: { frames: ["atk1", "atk2"], ms: 180 },
        hurt: { frames: ["hurt"], ms: 999 },
        dead: { frames: ["dead"], ms: 999 },
      },
      draw: drawOctorok,
    },

    keese: {
      name: "蝙蝠",
      w: 190, h: 160,
      bodyH: 46,
      hp: 14, speed: 140,
      score: 80,
      poses: KEE_POSES,
      ai: {
        type: "flyer",
        sightRange: 460,
        attackRange: 40,
        windup: 260, active: 130, recover: 420,
        damage: 5, knock: 100,
        cooldown: 700,
        hoverAlt: 26,
        waveAmp: 26, waveFreq: 3.4,
        diveSpeed: 260,
      },
      anim: {
        idle: { frames: ["idle1", "idle2"], ms: 300 },
        fly: { frames: ["fly1", "fly2", "fly3", "fly4"], ms: 90 },
        attack: { frames: ["atk1", "atk2"], ms: 110 },
        hurt: { frames: ["hurt"], ms: 999 },
        dead: { frames: ["dead"], ms: 999 },
      },
      draw: drawKeese,
    },

    chuchu: {
      name: "丘丘",
      w: 170, h: 150,
      bodyH: 72,
      hp: 90, speed: 30,
      score: 120,
      poses: CHU_POSES,
      ai: {
        type: "hopper",
        sightRange: 340,
        attackRange: 52,
        windup: 480, active: 200, recover: 760,
        damage: 11, knock: 180,
        cooldown: 1200,
        hopDist: 74, hopTime: 620,
        splashRadius: 40,
        hitsDuringHop: false,
      },
      anim: {
        idle: { frames: ["idle1", "idle2"], ms: 560 },
        hop: { frames: ["hop1", "hop2", "hop3", "hop4"], ms: 170 },
        attack: { frames: ["atk1", "atk2"], ms: 210 },
        hurt: { frames: ["hurt"], ms: 999 },
        dead: { frames: ["dead"], ms: 999 },
      },
      draw: drawChuchu,
    },

    stalfos: {
      name: "骷髅兵",
      w: 240, h: 170,
      bodyH: 104,
      hp: 76, speed: 44,
      score: 250,
      poses: STA_POSES,
      ai: {
        type: "shielded",
        sightRange: 480,
        attackRange: 62,
        windup: 560, active: 180, recover: 820,
        damage: 16, knock: 240,
        cooldown: 1400,
        blockArc: 1.15,
        blockReduce: 0.72,
        blockStagger: 220,
      },
      anim: {
        idle: { frames: ["idle1", "idle2"], ms: 600 },
        walk: { frames: ["walk1", "walk2", "walk3", "walk4"], ms: 210 },
        attack: { frames: ["atk1", "atk2"], ms: 200 },
        hurt: { frames: ["hurt"], ms: 999 },
        dead: { frames: ["dead"], ms: 999 },
      },
      draw: drawStalfos,
    },
  };

  // 飞行 / 跳跃怪顺手给个 walk 别名，AI 里少写一个分支也不会崩
  DEFS.keese.anim.walk = DEFS.keese.anim.fly;
  DEFS.chuchu.anim.walk = DEFS.chuchu.anim.hop;

  /* ---------- 预渲染所有姿势 ---------- */
  const VARIANTS = 3;
  let atlas = null;

  function build() {
    atlas = {};
    let seed = 4001;
    for (const id in DEFS) {
      const d = DEFS[id];
      const a = {};
      for (const name in d.poses) {
        a[name] = ink.makeBoiled(d.w, d.h, (c) => d.draw(c, d.poses[name], seed), VARIANTS);
        seed += 977;
      }
      atlas[id] = a;
    }
    return atlas;
  }

  SKETCH.monsters = { DEFS, POSES, build, get atlas() { return atlas; } };
})();
