/* ============================================================
   纸上对决 · 十张地貌背景
   全部程序化 canvas 绘制：墨线 + 水彩铺色 + 铅笔排线。
   每张背景只在地貌切换时画一次到离屏 canvas。

   图层顺序固定：天空底色 → 远景 → 中景 → 地面 → 前景装饰
   x ∈ [0,960]  y ∈ [0,540]  地面线 y = 452
   中心打斗区（x 100~860, y 250~452）保持干净。
   ============================================================ */
(function () {
  "use strict";
  const SKETCH = (window.SKETCH = window.SKETCH || {});
  const ink = SKETCH.ink, rig = SKETCH.rig, C = ink.PALETTE;

  const W = 960, H = 540, GROUND = 452;

  /* ============================================================
     通用小工具
     ============================================================ */

  /** 把 #rrggbb 按 t 混向另一个颜色（t=0 返回 a，t=1 返回 b） */
  function mix(a, b, t) {
    const pa = [parseInt(a.slice(1, 3), 16), parseInt(a.slice(3, 5), 16), parseInt(a.slice(5, 7), 16)];
    const pb = [parseInt(b.slice(1, 3), 16), parseInt(b.slice(3, 5), 16), parseInt(b.slice(5, 7), 16)];
    const r = pa.map((v, i) => Math.round(v + (pb[i] - v) * t));
    return "#" + r.map((v) => Math.max(0, Math.min(255, v)).toString(16).padStart(2, "0")).join("");
  }

  /**
   * 整张纸的"手抖"：轻微旋转 + 非等比缩放，让每张背景的整体笔法都不一样，
   * 破掉"纯矢量"的齐整感。用 save/restore 包住，不会漏到调用方。
   */
  function handWobble(ctx, rand) {
    ctx.save();
    ctx.translate(W / 2, H / 2);
    ctx.rotate((rand() - 0.5) * 0.024);
    const sx = 1 + (rand() - 0.5) * 0.03;
    const sy = 1 + (rand() - 0.5) * 0.03;
    ctx.scale(sx, sy);
    ctx.translate(-W / 2, -H / 2);
  }

  /** 纸面底子：米白 + 淡淡的暖色渗染，让天空不是死平色 */
  function paper(ctx, rand, tint) {
    ctx.save();
    ctx.fillStyle = C.paper;
    ctx.fillRect(0, 0, W, H);
    // 几团大水彩，颜色分层全靠它
    for (let i = 0; i < 9; i++) {
      const x = -40 + rand() * (W + 80);
      const y = -30 + rand() * (GROUND - 90);
      const rx = 150 + rand() * 220;
      const ry = 60 + rand() * 100;
      ctx.globalCompositeOperation = "multiply";
      ctx.globalAlpha = 0.1 + rand() * 0.13;
      ctx.fillStyle = tint;
      if (ctx.filter !== undefined) ctx.filter = "blur(9px)";
      ctx.beginPath();
      ctx.ellipse(x, y, rx, ry, (rand() - 0.5) * 0.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.filter = "none";
    }
    ctx.restore();
  }

  /**
   * 天空垂直渐层：0 天顶 → 1 地平线。
   * 渐层只铺个大概，边缘用抖动的多边形盖住，免得出现"矢量渐变"那种笔直的分界。
   */
  function skyGrad(ctx, rand, top, bottom, horizonY) {
    const hy = horizonY || GROUND;
    const g = ctx.createLinearGradient(0, 0, 0, hy);
    g.addColorStop(0, top);
    g.addColorStop(1, bottom);
    ctx.save();
    ctx.fillStyle = g;
    ctx.fillRect(-10, -10, W + 20, hy + 20);
    ctx.restore();
    // 用湿画法的横向色块破一破渐层（正片叠底，很淡）
    ctx.save();
    ctx.globalCompositeOperation = "multiply";
    for (let i = 0; i < 7; i++) {
      const y = 20 + (i / 7) * (hy - 60) + (rand() - 0.5) * 26;
      const t = i / 6;
      ctx.globalAlpha = 0.05 + rand() * 0.06;
      ctx.fillStyle = t < 0.5 ? top : bottom;
      if (ctx.filter !== undefined) ctx.filter = "blur(14px)";
      ctx.beginPath();
      ctx.ellipse(-40 + rand() * (W + 80), y, 220 + rand() * 240, 34 + rand() * 30, (rand() - 0.5) * 0.16, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.filter = "none";
    ctx.restore();
  }

  /** 一层很轻的纸纹，盖在整张图上，收掉"纯矢量"的塑料味 */
  function paperGrain(ctx, rand, n, alpha) {
    ctx.save();
    ctx.globalCompositeOperation = "multiply";
    for (let i = 0; i < (n || 260); i++) {
      const x = rand() * W;
      const y = rand() * H;
      ctx.globalAlpha = (alpha || 0.045) * (0.5 + rand());
      ctx.fillStyle = rand() < 0.5 ? C.inkSoft : "#8a7a5c";
      ctx.fillRect(x, y, 1 + rand() * 2.4, 1 + rand() * 1.8);
    }
    ctx.restore();
  }

  /** 水平方向的柔和色带（远山的空气感） */
  function hazeBand(ctx, y0, y1, color, alpha) {
    const g = ctx.createLinearGradient(0, y0, 0, y1);
    g.addColorStop(0, "rgba(247,240,222,0)");
    g.addColorStop(0.55, color);
    g.addColorStop(1, "rgba(247,240,222,0)");
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.fillStyle = g;
    ctx.fillRect(-10, y0, W + 20, y1 - y0);
    ctx.restore();
  }

  /** 一点点纸面颗粒（很轻，靠它避免"纯矢量"味） */
  function speckle(ctx, rand, n, x0, y0, x1, y1, color, alpha) {
    ctx.save();
    ctx.fillStyle = color || C.inkSoft;
    ctx.globalAlpha = alpha == null ? 0.07 : alpha;
    for (let i = 0; i < n; i++) {
      const x = x0 + rand() * (x1 - x0);
      const y = y0 + rand() * (y1 - y0);
      ctx.fillRect(x, y, 1 + rand() * 1.6, 1 + rand() * 1.2);
    }
    ctx.restore();
  }

  /**
   * 地面（所有地貌共用）：一层起伏的上缘 + 土色填充 + 排线 + 前景草簇
   * o = { surf: 表层色, soil: 底层色, edge: 上缘墨色, tuft: 草色, tuftN, stoneN, hatchAlpha }
   */
  function ground(ctx, rand, o) {
    // 地表色带（地平线上面一层薄薄的地皮，制造纵深）
    ink.shape(ctx, [[-30, GROUND - 30], [180, GROUND - 44], [430, GROUND - 32], [700, GROUND - 42], [990, GROUND - 30], [990, GROUND + 4], [-30, GROUND + 4]],
      { rand, fill: o.band || o.surf, line: null, stroke: false, fillAlpha: 0.32, blur: 3, jitter: 2 });

    // 土层：上缘起伏，必须压在 y=452
    const soil = [
      [-30, GROUND], [140, GROUND - 3], [330, GROUND + 1], [520, GROUND - 4],
      [700, GROUND + 2], [860, GROUND - 2], [990, GROUND - 3],
      [990, H + 20], [-30, H + 20],
    ];
    ink.shape(ctx, soil, { rand, fill: o.soil, line: C.ink, width: 3, jitter: 1.4, fillAlpha: 0.62 });
    // 上层薄土
    ink.shape(ctx, [[-30, GROUND], [140, GROUND - 3], [330, GROUND + 1], [520, GROUND - 4], [700, GROUND + 2], [860, GROUND - 2], [990, GROUND - 3], [990, GROUND + 16], [-30, GROUND + 16]],
      { rand, fill: o.surf, line: null, stroke: false, fillAlpha: 0.5, blur: 2 });

    // 铅笔排线阴影：左密右疏，方向随地貌
    ink.hatch(ctx, [[-30, GROUND + 4], [500, GROUND + 4], [500, H + 20], [-30, H + 20]],
      { rand, angle: o.hatchA == null ? -Math.PI / 4 : o.hatchA, gap: 9, alpha: o.hatchAlpha == null ? 0.2 : o.hatchAlpha, color: o.hatchColor || C.inkSoft });
    ink.hatch(ctx, [[500, GROUND + 4], [990, GROUND + 4], [990, H + 20], [500, H + 20]],
      { rand, angle: o.hatchA == null ? -Math.PI / 4 : o.hatchA, gap: 15, alpha: (o.hatchAlpha == null ? 0.2 : o.hatchAlpha) * 0.65, color: o.hatchColor || C.inkSoft });

    // 地面上的碎笔触（草 / 砂砾 / 雪粒）
    const n = o.tuftN == null ? 24 : o.tuftN;
    for (let i = 0; i < n; i++) {
      const x = 14 + (i / n) * (W - 28) + (rand() - 0.5) * 22;
      if (x < 6 || x > W - 6) continue;
      rig.tuft(ctx, { x, y: GROUND + 3 + rand() * 3, n: 2 + ((rand() * 2) | 0), h: (o.tuftH || 11) * (0.7 + rand() * 0.7), rand, color: o.tuft });
    }
    // 几块石头
    const sn = o.stoneN == null ? 4 : o.stoneN;
    for (let i = 0; i < sn; i++) {
      const x = 40 + rand() * (W - 80);
      const r = 9 + rand() * 8;
      ink.shape(ctx, ink.ellipsePts(x, GROUND - 2 + rand() * 4, r, r * 0.55, 9),
        { rand, fill: o.stone || C.stoneDark, line: C.ink, width: 1.8, jitter: 1.2, fillAlpha: 0.75 });
    }
    speckle(ctx, rand, 130, 0, GROUND + 8, W, H, o.speck || C.inkSoft, 0.05);
  }

  /** 木栅栏 / 木桩（中景两边用） */
  function fence(ctx, rand, x, yBase, hgt, color) {
    ink.shape(ctx, ink.capsulePts([x, yBase], [x, yBase - hgt], 6, 5, 3),
      { rand, fill: color || C.brown, line: C.ink, width: 2, jitter: 1 });
    ink.shape(ctx, [[x - 10, yBase - hgt + 4], [x + 11, yBase - hgt], [x + 9, yBase - hgt - 6], [x - 9, yBase - hgt - 2]],
      { rand, fill: C.red, line: C.ink, width: 1.6, jitter: 0.8 });
  }

  /** 圆墩墩的云：几个团子坐同一条底线 */
  function cloud(ctx, rand, cx, cy, sc, fill, line, alpha, lineAlpha, jit) {
    const base = cy + 10 * sc;
    const balls = [[-46, 17], [-22, 24], [6, 27], [34, 21], [56, 15]];
    const pts = [];
    balls.forEach((b) => {
      const r = b[1] * sc, bx = cx + b[0] * sc, by = base - r;
      for (let k = 0; k <= 7; k++) {
        const a = Math.PI + (k / 7) * Math.PI;
        pts.push([bx + Math.cos(a) * r, by + Math.sin(a) * r]);
      }
    });
    pts.push([cx + 71 * sc, base], [cx - 63 * sc, base]);
    ink.shape(ctx, pts, {
      rand, fill: fill || "#ffffff", line: line || C.inkSoft, width: 1.6,
      jitter: jit == null ? 1.3 : jit, detail: 4, lineAlpha: lineAlpha == null ? 1 : lineAlpha,
      fillAlpha: alpha == null ? 0.7 : alpha, blur: 1.2,
    });
  }

  /** 三角形松树 / 杉树 */
  function pine(ctx, rand, x, base, s, dark, light) {
    ink.shape(ctx, ink.capsulePts([x, base], [x, base - 24 * s], 5 * s, 4 * s, 3),
      { rand, fill: C.brownDark, line: C.ink, width: 1.6, jitter: 0.8 });
    for (let i = 0; i < 3; i++) {
      const ty = base - (16 + i * 17) * s;
      const wdt = (30 - i * 7) * s;
      const hh = (28 - i * 2) * s;
      ink.shape(ctx, [[x - wdt, ty + hh * 0.15], [x, ty - hh * 0.9], [x + wdt, ty + hh * 0.15], [x + wdt * 0.2, ty + hh * 0.3], [x - wdt * 0.5, ty + hh * 0.24]],
        { rand, fill: i === 2 ? light : dark, line: C.ink, width: 2, jitter: 1.3, fillAlpha: 0.88 });
    }
  }

  /** 阔叶树：团状树冠 + 树干，可以指定树冠色 */
  function broadleaf(ctx, rand, x, y, s, crown, crownLight) {
    ink.shape(ctx, ink.capsulePts([x, y + 22 * s], [x + 3 * s, y + 52 * s], 10 * s, 9 * s, 3),
      { rand, fill: C.brown, line: C.ink, width: 2, jitter: 1 });
    const blobs = [[-24, -6, 30], [6, -14, 34], [30, 2, 26], [-6, 10, 28], [16, 14, 22]];
    blobs.forEach((b, i) => {
      ink.shape(ctx, blobPts(x + b[0] * s, y + b[1] * s, b[2] * s, b[2] * 0.82 * s, rand, 22, 0.13),
        { rand, fill: i % 2 ? crown : crownLight || crown, line: C.ink, width: 2, jitter: 1.3, detail: 4, fillAlpha: 0.9 });
    });
    // 树冠里补几笔叶脉 + 一小块排线，别让树冠是一坨死色
    for (let i = 0; i < 4; i++) {
      const bx = x + (rand() - 0.5) * 56 * s;
      const by = y + (rand() - 0.5) * 40 * s;
      ink.stroke(ctx, [[bx, by], [bx + (rand() - 0.5) * 14 * s, by - 9 * s]],
        { rand, width: 1.4, color: C.inkSoft, alpha: 0.42, passes: 1, detail: 2 });
    }
    const hx = x - 24 * s, hy = y + 12 * s;
    ink.hatch(ctx, blobPts(hx, hy, 20 * s, 15 * s, rand, 16, 0.16),
      { rand, angle: Math.PI / 4, gap: 7, alpha: 0.16, color: C.inkSoft });
  }

  /**
   * 一团不规则的圆（树冠、灌木、云团都用它）。
   * 半径扰动走低频正弦而不是逐点随机，不然 13 个点会连成一个多面体；
   * 点密 + 低频扰动 = 手画的圆弧，但轮廓不是正圆。
   */
  function blobPts(cx, cy, rx, ry, rand, segs, wob) {
    segs = segs || 22;
    wob = wob == null ? 0.2 : wob;
    const p1 = rand() * 6.283, p2 = rand() * 6.283, p3 = rand() * 6.283;
    const s1 = 1 + rand(), s2 = 2 + rand(), s3 = 3 + rand();
    const w1 = 0.5 + rand() * 0.3, w2 = 0.25 + rand() * 0.2, w3 = 0.12 + rand() * 0.14;
    const pts = [];
    for (let i = 0; i < segs; i++) {
      const a = (i / segs) * Math.PI * 2;
      const n = Math.sin(a * s1 + p1) * w1 + Math.sin(a * s2 + p2) * w2 + Math.sin(a * s3 + p3) * w3;
      const k = 1 + n * wob;
      pts.push([cx + Math.cos(a) * rx * k, cy + Math.sin(a) * ry * k]);
    }
    return pts;
  }

  /** 石柱：底 -> 顶，capW>0 时加柱头；broken=true 时顶端是断口 */
  function stoneCol(ctx, rand, x, base, w, hh, capW, fill, broken) {
    const top = base - hh;
    const pts = broken
      ? [[x - w / 2, base], [x - w / 2, top + 7], [x - w * 0.22, top], [x + w * 0.1, top + 9],
         [x + w * 0.36, top + 1], [x + w / 2, top + 11], [x + w / 2, base]]
      : ink.rectPts(x - w / 2, top, w, hh, 3);
    ink.shape(ctx, pts, { rand, fill: fill || "#e0d0ac", line: C.ink, width: 2.4, jitter: 1.8, fillAlpha: 0.94 });
    // 柱身凹槽
    for (let i = 1; i < 4; i++) {
      ink.stroke(ctx, [[x - w / 2 + (w / 4) * i, top + 10], [x - w / 2 + (w / 4) * i - 2, base - 6]],
        { rand, width: 1.4, color: C.inkSoft, alpha: 0.42, passes: 1, detail: 2 });
    }
    // 柱脚的排线
    ink.hatch(ctx, [[x - w / 2 + 2, base - 16], [x + w / 2 - 2, base - 16], [x + w / 2 - 2, base], [x - w / 2 + 2, base]],
      { rand, angle: -Math.PI / 4, gap: 6, alpha: 0.2, color: C.brownDark });
    if (capW) {
      ink.shape(ctx, ink.rectPts(x - capW / 2, top - 12, capW, 14, 3),
        { rand, fill: "#e6dcc6", line: C.ink, width: 2.2, jitter: 1.4, fillAlpha: 0.92 });
      ink.shape(ctx, ink.rectPts(x - capW / 2 - 4, top - 2, capW + 8, 8, 2),
        { rand, fill: "#cfc0a0", line: C.ink, width: 1.8, jitter: 1.2 });
    }
  }

  /** 一块石头（多边形，比椭圆更"山"） */
  function rock(ctx, rand, x, y, w, h, fill) {
    ink.shape(ctx, [
      [x - w, y], [x - w * 0.55, y - h * 0.85], [x - w * 0.05, y - h], [x + w * 0.6, y - h * 0.72],
      [x + w, y - h * 0.1], [x + w * 0.5, y + h * 0.12], [x - w * 0.4, y + h * 0.1],
    ], { rand, fill: fill || C.stoneDark, line: C.ink, width: 2.2, jitter: 1.5, fillAlpha: 0.9 });
  }

  /** 远山剪影（重复的山脊线） */
  function ridge(ctx, rand, y0, amp, color, alpha, seedStep) {
    const pts = [[-30, y0 + amp * 0.4]];
    let up = true;
    for (let x = -10; x <= W + 30; x += seedStep || 110) {
      pts.push([x, y0 + (up ? -amp * (0.55 + rand() * 0.75) : amp * (0.1 + rand() * 0.3))]);
      up = !up;
    }
    pts.push([W + 30, y0 + amp * 0.3], [W + 30, GROUND + 4], [-30, GROUND + 4]);
    ink.shape(ctx, pts, { rand, fill: color, line: C.ink, width: 1.8, jitter: 2.4, fillAlpha: alpha, blur: 2.4 });
  }

  /* ============================================================
     1. 海拉鲁草原
     ============================================================ */
  function paintPlains(ctx, rand) {
    handWobble(ctx, rand);
    paper(ctx, rand, "#bcd6f2");
    skyGrad(ctx, rand, "#a7c6ea", "#f0f4e4");

    // 云：圆墩墩的团子，和现役那张一个路数
    for (let i = 0; i < 3; i++) {
      cloud(ctx, rand, 168 + i * 300, 78 + (i % 2) * 42, 0.86 + (i % 3) * 0.12, "#fffdf6", C.inkSoft, 0.78);
    }

    /* ---- 远景：一道主山脉（比中景淡、比天空实） ---- */
    ink.shape(ctx, [[-30, 306], [92, 206], [186, 278], [302, 172], [404, 262], [512, 230], [604, 292], [712, 182], [812, 268], [916, 224], [990, 286],
      [990, 386], [-30, 386]],
      { rand, fill: mix(C.mountain, "#f7f0de", 0.24), line: C.ink, width: 2.2, jitter: 2.0, fillAlpha: 0.44, blur: 2.6 });
    // 山体的背光面排线
    ink.hatch(ctx, [[302, 180], [404, 260], [340, 376], [250, 376]],
      { rand, angle: Math.PI / 4, gap: 13, alpha: 0.13, color: "#6b6480" });
    ink.hatch(ctx, [[712, 190], [812, 266], [756, 376], [664, 376]],
      { rand, angle: Math.PI / 4, gap: 14, alpha: 0.12, color: "#6b6480" });
    // 山尖的雪
    ink.shape(ctx, [[302, 176], [320, 198], [302, 214], [286, 196]],
      { rand, fill: "#ffffff", line: C.inkSoft, width: 1.3, jitter: 1, fillAlpha: 0.7 });
    ink.shape(ctx, [[712, 186], [728, 208], [710, 224], [698, 204]],
      { rand, fill: "#ffffff", line: C.inkSoft, width: 1.3, jitter: 1, fillAlpha: 0.62 });
    ink.shape(ctx, [[92, 210], [104, 226], [90, 238], [80, 224]],
      { rand, fill: "#ffffff", line: C.inkSoft, width: 1.2, jitter: 1, fillAlpha: 0.5 });
    // 山脚下的树线（把远山和中景连起来）
    for (let i = 0; i < 22; i++) {
      const x = -10 + i * 46 + rand() * 24;
      const s = 0.5 + rand() * 0.32;
      ink.shape(ctx, blobPts(x, 378 + rand() * 14, 20 * s, 11 * s, rand, 18, 0.16),
        { rand, fill: mix(C.hillDark, "#f7f0de", 0.4), line: null, stroke: false, fillAlpha: 0.55, blur: 2.6 });
    }

    /* ---- 中景：起伏的坡地 ---- */
    ink.shape(ctx, [[-30, 372], [150, 346], [340, 366], [520, 342], [700, 362], [880, 344], [990, 356], [990, GROUND + 4], [-30, GROUND + 4]],
      { rand, fill: C.hillDark, line: C.ink, width: 2.2, jitter: 1.9, fillAlpha: 0.34, blur: 2.2 });
    ink.shape(ctx, [[-30, 400], [180, 386], [400, 404], [620, 384], [840, 402], [990, 388], [990, GROUND + 4], [-30, GROUND + 4]],
      { rand, fill: C.hill, line: C.ink, width: 2.2, jitter: 1.8, fillAlpha: 0.4, blur: 2 });
    ink.hatch(ctx, [[-30, 392], [990, 392], [990, GROUND], [-30, GROUND]],
      { rand, angle: -Math.PI / 4, gap: 12, alpha: 0.14, color: C.hillDark });

    /* ---- 中景的树：两边各一棵大树把画面框住 + 中间一棵远的 ---- */
    broadleaf(ctx, rand, 150, 356, 1.0, C.hillDark, C.hill);
    broadleaf(ctx, rand, 846, 350, 1.2, C.hillDark, C.hill);
    broadleaf(ctx, rand, 502, 348, 0.74, C.hillDark, C.hill);
    broadleaf(ctx, rand, 62, 384, 1.5, mix(C.hillDark, "#4a6b47", 0.35), C.hillDark);
    broadleaf(ctx, rand, 902, 380, 1.62, mix(C.hillDark, "#4a6b47", 0.35), C.hillDark);

    /* ---- 地面 ---- */
    ground(ctx, rand, {
      surf: mix(C.hill, "#f7f0de", 0.3), soil: C.dune, band: C.hill,
      tuft: C.hillDark, tuftN: 26, tuftH: 12, stone: C.stoneDark, stoneN: 5,
      hatchAlpha: 0.2, hatchA: Math.PI / 4,
    });
    // 地平线上零星的小草，把 y=452 那条线打散
    for (let i = 0; i < 14; i++) {
      rig.tuft(ctx, { x: 20 + i * 68 + rand() * 30, y: GROUND - 2, n: 2, h: 8 + rand() * 5, rand, color: "#6f9a68" });
    }
    // 前景两端的高草
    for (let i = 0; i < 5; i++) {
      rig.tuft(ctx, { x: 18 + i * 9, y: GROUND + 8, n: 3, h: 21 - i * 2, rand, color: C.hillDark });
      rig.tuft(ctx, { x: 942 - i * 9, y: GROUND + 8, n: 3, h: 21 - i * 2, rand, color: C.hillDark });
    }
    paperGrain(ctx, rand, 240, 0.05);
    ctx.restore(); // handWobble
  }

  /* ============================================================
     2. 科吉里森林
     ============================================================ */
  function paintForest(ctx, rand) {
    handWobble(ctx, rand);
    paper(ctx, rand, "#8fd6a0");
    skyGrad(ctx, rand, "#cfe8bb", "#eef6d8", 420);

    // 远景：被雾洗淡的树墙（高低错落，不能是一排圆球）
    for (let i = 0; i < 17; i++) {
      const x = -30 + i * 62 + rand() * 30;
      const s = 0.62 + rand() * 0.75;
      const cy = 306 - s * 26 + rand() * 40;
      const col = mix(C.greenGloom, "#f7f0de", 0.42 + rand() * 0.3);
      ink.shape(ctx, ink.capsulePts([x, 392], [x + (rand() - 0.5) * 14, cy + 20], 9 * s, 7 * s, 3),
        { rand, fill: mix(C.brownDark, "#f7f0de", 0.4), line: null, stroke: false, fillAlpha: 0.6, blur: 2.4 });
      ink.shape(ctx, blobPts(x, cy, 44 * s, 36 * s, rand, 20, 0.09),
        { rand, fill: col, line: C.inkSoft, width: 1.2, jitter: 1.1, detail: 5, fillAlpha: 0.5, blur: 2.6 });
      if (i % 3 === 0) {
        ink.shape(ctx, blobPts(x + 26 * s, cy - 20 * s, 30 * s, 24 * s, rand, 20, 0.09),
          { rand, fill: col, line: null, stroke: false, fillAlpha: 0.5, blur: 2.8 });
      }
    }
    // 中景：粗细不一的树干 + 分块的树冠（打斗区中间稀一点）
    for (let i = 0; i < 9; i++) {
      const edge = i < 3 || i > 5;
      const x = -10 + i * 120 + rand() * 34;
      const s = edge ? 1.0 + rand() * 0.35 : 0.68 + rand() * 0.22;
      const base = 416 + rand() * 26;
      const lean = (rand() - 0.5) * 22;
      const trunkTop = base - (150 + rand() * 90) * s + (edge ? 0 : 34);
      const dark = i % 3 === 0 ? mix(C.greenGloom, "#233a26", 0.5) : C.greenGloom;
      const light = mix(dark, C.hill, 0.5);
      // 根脚
      ink.shape(ctx, [[x - 20 * s, base + 4], [x - 5 * s, base - 28 * s], [x + 8 * s, base - 26 * s], [x + 24 * s, base + 4]],
        { rand, fill: C.brownDark, line: C.ink, width: 2, jitter: 1.4, fillAlpha: 0.92 });
      // 树干（两段，带弯）
      const mid = [x + lean * 0.4, base - (trunkTop - base) * 0.05 - 60 * s];
      ink.shape(ctx, ink.capsulePts([x, base - 20 * s], mid, 18 * s, 13 * s, 4),
        { rand, fill: C.brownDark, line: C.ink, width: 2.2, jitter: 1.4, fillAlpha: 0.94 });
      ink.shape(ctx, ink.capsulePts(mid, [x + lean, trunkTop], 13 * s, 8 * s, 4),
        { rand, fill: mix(C.brown, C.brownDark, 0.4), line: C.ink, width: 2, jitter: 1.2, fillAlpha: 0.94 });
      // 树冠：3~4 团，越靠边越沉
      const cx = x + lean, cy = trunkTop - 30 * s;
      const blobs = [[-30 * s, 6 * s, 40 * s], [8 * s, -14 * s, 46 * s], [40 * s, 8 * s, 36 * s], [-4 * s, 22 * s, 34 * s]];
      blobs.forEach((b, k) => {
        ink.shape(ctx, blobPts(cx + b[0], cy + b[1], b[2], b[2] * 0.72, rand, 22, 0.12),
          { rand, fill: k % 2 ? dark : light, line: C.ink, width: 2.4, jitter: 1.2, detail: 5, fillAlpha: 0.86 });
      });
    }
    // 树下灌木，把中景压实
    for (let i = 0; i < 8; i++) {
      const x = 30 + i * 130 + rand() * 40;
      const s = 0.7 + rand() * 0.7;
      ink.shape(ctx, blobPts(x, 430 - rand() * 18, 46 * s, 26 * s, rand, 20, 0.15),
        { rand, fill: mix(C.greenGloom, "#2f4a2c", 0.45 + rand() * 0.3), line: C.ink, width: 2, jitter: 1.1, detail: 5, fillAlpha: 0.8 });
    }
    // 顶部压下来的树冠：锯齿状的洞（森林要"闷"，但要有天光漏下来）
    const jag = (x) => Math.max(34, 48 + Math.sin(x * 0.0123) * 34 + Math.sin(x * 0.031 + 1.7) * 20 + (rand() - 0.5) * 14);
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(-30, -20);
    ctx.lineTo(990, -20);
    for (let x = 990; x >= -30; x -= 26) ctx.lineTo(x, jag(x));
    ctx.closePath();
    ctx.globalCompositeOperation = "multiply";
    ctx.globalAlpha = 0.95;
    ctx.fillStyle = "#2f4a2c";
    ctx.fill();
    ctx.restore();
    // 树冠边缘再补几团叶子，破掉那条硬边
    for (let i = 0; i < 15; i++) {
      const x = -10 + i * 68 + rand() * 26;
      ink.shape(ctx, blobPts(x, jag(x) + (rand() - 0.5) * 10, 42 + rand() * 20, 26 + rand() * 12, rand, 20, 0.12),
        { rand, fill: i % 3 ? "#2f4a2c" : "#3c5c37", line: C.ink, width: 2.2, jitter: 1.2, detail: 5, fillAlpha: 0.9, blur: 1.6 });
    }

    // 斜射的光柱（太阳在右上，光往左下打）
    ctx.save();
    ctx.globalAlpha = 0.3;
    ctx.fillStyle = "#fffbe8";
    for (let i = 0; i < 5; i++) {
      const x = 130 + i * 190 + rand() * 40;
      ctx.beginPath();
      ctx.moveTo(x + 34, 76);
      ctx.lineTo(x + 88, 62);
      ctx.lineTo(x + 30, GROUND + 6);
      ctx.lineTo(x - 34, GROUND + 6);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
    // 光斑落在中景上
    for (let i = 0; i < 22; i++) {
      const x = 40 + rand() * (W - 80);
      const y = 300 + rand() * 150;
      ctx.save();
      ctx.globalAlpha = 0.14 + rand() * 0.16;
      ctx.fillStyle = "#fffbe8";
      ctx.beginPath();
      ctx.ellipse(x, y, 16 + rand() * 26, 5 + rand() * 8, -0.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // 地面
    ground(ctx, rand, {
      surf: mix(C.hillDark, "#f7f0de", 0.2), soil: "#7d6a4a", band: C.greenGloom,
      tuft: "#3f6b3c", tuftN: 30, tuftH: 13, stone: "#8d8574", stoneN: 4, hatchAlpha: 0.24,
    });

    // 中景两端的蘑菇 + 倒木
    const shroom = (x, y, s, capColor) => {
      ink.shape(ctx, ink.capsulePts([x, y], [x, y - 15 * s], 6 * s, 5 * s, 3),
        { rand, fill: C.cream, line: C.ink, width: 1.8, jitter: 0.8 });
      ink.shape(ctx, ink.ellipsePts(x, y - 15 * s, 13 * s, 8 * s, 11),
        { rand, fill: capColor, line: C.ink, width: 2, jitter: 1.2 });
      for (let i = 0; i < 3; i++) {
        ink.shape(ctx, ink.ellipsePts(x - 6 * s + i * 6 * s, y - 16 * s, 2.2 * s, 1.6 * s, 7),
          { rand, fill: "#f7f0de", line: null, stroke: false, fillAlpha: 0.9, soft: false });
      }
    };
    shroom(78, 442, 1.15, C.red);
    shroom(112, 448, 0.7, "#c98b3a");
    shroom(884, 444, 1.05, C.red);
    ink.shape(ctx, ink.capsulePts([210, 452], [300, 440], 13, 11, 4),
      { rand, fill: C.brownDark, line: C.ink, width: 2.2, jitter: 1.2 });
    ink.shape(ctx, ink.capsulePts([700, 444], [790, 452], 12, 13, 4),
      { rand, fill: C.brownDark, line: C.ink, width: 2.2, jitter: 1.2 });

    // 萤火（只放在两端，中间打斗区不放）
    for (let i = 0; i < 30; i++) {
      const x = rand() < 0.5 ? 14 + rand() * 150 : W - 14 - rand() * 150;
      const y = 140 + rand() * 300;
      ctx.save();
      ctx.globalCompositeOperation = "multiply";
      ctx.globalAlpha = 0.5 + rand() * 0.35;
      ctx.fillStyle = "#e8f27a";
      ctx.beginPath();
      ctx.arc(x, y, 1.6 + rand() * 1.8, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
    // 前景高蕨叶
    for (let i = 0; i < 4; i++) {
      const x = 26 + i * 13;
      ink.shape(ctx, [[x, GROUND + 8], [x - 12 - i * 4, GROUND - 26 - i * 4], [x - 4, GROUND - 6]],
        { rand, fill: "#2f4a2c", line: C.ink, width: 1.8, jitter: 1.2, fillAlpha: 0.9 });
    }
    paperGrain(ctx, rand, 320, 0.05);
    ctx.restore(); // handWobble
  }

  /* ============================================================
     3. 格鲁德沙漠
     ============================================================ */
  function paintDesert(ctx, rand) {
    handWobble(ctx, rand);
    paper(ctx, rand, "#f6dfa6");
    skyGrad(ctx, rand, "#8ec2e0", "#f6e6bd", 470);

    // 烈日 + 光晕
    ctx.save();
    ctx.fillStyle = "#fbe9a8";
    ctx.globalAlpha = 0.85;
    ctx.beginPath();
    ctx.arc(770, 96, 44, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 0.55;
    ctx.fillStyle = "#f7d97a";
    ctx.beginPath();
    ctx.arc(770, 96, 30, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    ink.stroke(ctx, ink.ellipsePts(770, 96, 46, 46, 22), { rand, closed: true, width: 2, color: C.gold, alpha: 0.75, jitter: 1.4 });
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2 + 0.2;
      ink.stroke(ctx, [[770 + Math.cos(a) * 56, 96 + Math.sin(a) * 56], [770 + Math.cos(a) * (72 + rand() * 14), 96 + Math.sin(a) * (72 + rand() * 14)]],
        { rand, width: 1.6, color: C.gold, alpha: 0.55, passes: 1, detail: 1 });
    }

    // 远景：金字塔 + 遗迹
    ink.shape(ctx, [[636, 372], [716, 258], [796, 372]],
      { rand, fill: mix(C.dune, "#c9a25e", 0.6), line: C.ink, width: 2.4, jitter: 2, fillAlpha: 0.8 });
    ink.stroke(ctx, [[716, 258], [716, 372]], { rand, width: 1.6, color: C.inkSoft, alpha: 0.5, passes: 1, detail: 2 });
    ink.hatch(ctx, [[716, 264], [792, 370], [732, 370]], { rand, angle: -Math.PI / 4, gap: 7, alpha: 0.16, color: C.brownDark });
    // 断柱遗迹（右边）
    for (let i = 0; i < 4; i++) {
      const x = 810 + i * 34;
      const hh = 62 - i * 9;
      ink.shape(ctx, ink.rectPts(x, 372 - hh, 17, hh, 3),
        { rand, fill: mix(C.stone, "#d8bd8a", 0.5), line: C.ink, width: 2.2, jitter: 1.6, fillAlpha: 0.9 });
      ink.shape(ctx, [[x - 4, 372 - hh], [x + 21, 372 - hh - 3], [x + 20, 372 - hh + 5], [x - 3, 372 - hh + 4]],
        { rand, fill: mix(C.stone, "#d8bd8a", 0.3), line: C.ink, width: 1.8, jitter: 1 });
    }
    // 左边的方尖碑
    ink.shape(ctx, [[126, 372], [140, 268], [156, 372]],
      { rand, fill: mix(C.stone, "#d8bd8a", 0.45), line: C.ink, width: 2.2, jitter: 1.8, fillAlpha: 0.88 });
    ink.hatch(ctx, [[128, 370], [142, 272], [154, 370]], { rand, angle: Math.PI / 4, gap: 8, alpha: 0.18, color: C.brownDark });

    // 中景沙丘（三层，越远越淡）
    ink.shape(ctx, [[-30, 392], [180, 356], [380, 396], [560, 358], [780, 394], [990, 356], [990, 452], [-30, 452]],
      { rand, fill: mix(C.dune, "#ffffff", 0.4), line: C.ink, width: 2, jitter: 2.2, fillAlpha: 0.55, blur: 2.4 });
    ink.shape(ctx, [[-30, 412], [200, 380], [420, 418], [660, 384], [880, 416], [990, 392], [990, 452], [-30, 452]],
      { rand, fill: mix(C.dune, "#ffffff", 0.16), line: C.ink, width: 2.2, jitter: 2, fillAlpha: 0.7, blur: 2 });

    // 中景两端的仙人掌
    const cactus = (x, base, s) => {
      ink.shape(ctx, ink.capsulePts([x, base], [x, base - 62 * s], 20 * s, 17 * s, 4),
        { rand, fill: "#6f9163", line: C.ink, width: 2.4, jitter: 1.6, fillAlpha: 0.92 });
      ink.shape(ctx, ink.capsulePts([x - 2 * s, base - 34 * s], [x - 26 * s, base - 34 * s], 11 * s, 10 * s, 3),
        { rand, fill: "#6f9163", line: C.ink, width: 2.2, jitter: 1.2, fillAlpha: 0.92 });
      ink.shape(ctx, ink.capsulePts([x - 26 * s, base - 34 * s], [x - 26 * s, base - 56 * s], 10 * s, 9 * s, 3),
        { rand, fill: "#7ba06d", line: C.ink, width: 2.2, jitter: 1.2, fillAlpha: 0.92 });
      ink.shape(ctx, ink.capsulePts([x + 2 * s, base - 46 * s], [x + 20 * s, base - 46 * s], 10 * s, 9 * s, 3),
        { rand, fill: "#7ba06d", line: C.ink, width: 2.2, jitter: 1.2, fillAlpha: 0.92 });
      for (let i = 0; i < 5; i++) {
        ink.stroke(ctx, [[x - 6 * s, base - (10 + i * 12) * s], [x - 6 * s, base - (14 + i * 12) * s]],
          { rand, width: 1.2, color: C.inkSoft, alpha: 0.5, passes: 1, detail: 1 });
      }
    };
    cactus(74, 448, 1.1);
    cactus(902, 452, 1.3);

    // 地面
    ground(ctx, rand, {
      surf: mix(C.dune, "#ffffff", 0.25), soil: "#d9bd85", band: C.dune,
      tuft: "#b99b5e", tuftN: 16, tuftH: 8, stone: "#c9ab7a", stoneN: 5, hatchAlpha: 0.16,
    });
    // 沙纹
    for (let i = 0; i < 9; i++) {
      const y = GROUND + 12 + i * 9;
      ink.stroke(ctx, [[30 + rand() * 60, y], [W - 40 - rand() * 70, y + (rand() - 0.5) * 6]],
        { rand, width: 1.4, color: C.brown, alpha: 0.28, passes: 1, detail: 3 });
    }
    // 前景两端的风滚草
    for (let i = 0; i < 2; i++) {
      const x = i ? 916 : 46, y = GROUND + 18;
      ink.shape(ctx, ink.ellipsePts(x, y, 15, 13, 12), { rand, fill: "#c2a165", line: C.ink, width: 1.6, jitter: 2, fillAlpha: 0.7 });
      ink.hatch(ctx, ink.ellipsePts(x, y, 15, 13, 12), { rand, angle: 0.6, gap: 4, alpha: 0.28, color: C.brownDark });
    }
    paperGrain(ctx, rand, 260, 0.04);
    ctx.restore(); // handWobble
  }

  /* ============================================================
     4. 死亡之山
     ============================================================ */
  function paintVolcano(ctx, rand) {
    handWobble(ctx, rand);
    paper(ctx, rand, "#c97a63");
    skyGrad(ctx, rand, "#4a2a2c", "#b8634c", 440);

    // 天空里的热雾
    ctx.save();
    ctx.globalCompositeOperation = "multiply";
    ctx.globalAlpha = 0.28;
    ctx.fillStyle = "#8c3a2c";
    if (ctx.filter !== undefined) ctx.filter = "blur(10px)";
    for (let i = 0; i < 5; i++) {
      ctx.beginPath();
      ctx.ellipse(90 + i * 210 + rand() * 60, 120 + rand() * 150, 150, 44, (rand() - 0.5) * 0.4, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.filter = "none";
    ctx.restore();

    // 远处两道山脊
    ridge(ctx, rand, 300, 88, mix("#5a3038", "#c97a63", 0.4), 0.5, 120);
    ridge(ctx, rand, 350, 62, "#4a2a30", 0.72, 96);

    // 火山锥
    ink.shape(ctx, [[300, 356], [430, 150], [470, 158], [560, 210], [610, 356]],
      { rand, fill: "#42303a", line: C.ink, width: 2.6, jitter: 2.2, fillAlpha: 0.95 });
    ink.shape(ctx, [[430, 152], [452, 130], [474, 156], [462, 162], [440, 160]],
      { rand, fill: "#2b2028", line: C.ink, width: 2, jitter: 1.4, fillAlpha: 0.95 });
    // 锥体上的岩浆纹
    for (let i = 0; i < 4; i++) {
      const x0 = 432 + i * 12;
      ink.stroke(ctx, [[x0, 172], [x0 - 14 - i * 6, 236 + i * 18], [x0 - 30 - i * 8, 330 + i * 6]],
        { rand, width: 2.6, color: "#e2622f", alpha: 0.8, passes: 1, detail: 3 });
    }
    // 喷发的烟柱 + 火山灰云
    ctx.save();
    ctx.globalCompositeOperation = "multiply";
    ctx.globalAlpha = 0.5;
    ctx.fillStyle = "#5b4a4a";
    if (ctx.filter !== undefined) ctx.filter = "blur(8px)";
    for (let i = 0; i < 14; i++) {
      const t = i / 13;
      ctx.beginPath();
      ctx.ellipse(452 + Math.sin(i * 1.7) * (26 + t * 60), 132 - t * 150, 30 + t * 54, 22 + t * 40, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.filter = "none";
    ctx.restore();
    for (let i = 0; i < 13; i++) {
      // 灰云：大小深浅错开 + 相互重叠，别是一排勾线气泡
      const s = 0.36 + rand() * 0.72;
      cloud(ctx, rand, 50 + i * 74 + rand() * 52, 44 + rand() * 76, s,
        i % 3 === 0 ? "#5a4444" : "#6b5252", C.inkSoft, 0.3 + rand() * 0.24, 0.35, 2.4);
    }

    // 两侧岩壁（把打斗区让出来）
    rock(ctx, rand, 66, GROUND + 6, 92, 130, "#3b2c33");
    rock(ctx, rand, 6, GROUND + 10, 74, 96, "#33262c");
    rock(ctx, rand, 890, GROUND + 6, 96, 150, "#3b2c33");
    rock(ctx, rand, 952, GROUND + 10, 78, 104, "#33262c");
    // 岩壁上的裂口红热
    for (let i = 0; i < 3; i++) {
      const x = 30 + i * 34;
      ink.stroke(ctx, [[x, 360 + i * 26], [x + 26, 392 + i * 22], [x + 12, 434]], { rand, width: 2, color: "#d9542a", alpha: 0.7, passes: 1, detail: 2 });
      ink.stroke(ctx, [[940 - i * 32, 350 + i * 28], [910 - i * 30, 398 + i * 20], [926 - i * 30, 440]], { rand, width: 2, color: "#d9542a", alpha: 0.7, passes: 1, detail: 2 });
    }

    // 地面：黑岩 + 裂缝里的岩浆
    ground(ctx, rand, {
      surf: "#5a3a34", soil: "#3a2b2b", band: "#5a3230", tuft: "#4a3230",
      tuftN: 10, tuftH: 9, stone: "#4d3a3a", stoneN: 7, hatchAlpha: 0.34, hatchColor: "#2b1f22", speck: "#e2622f",
    });
    // 地面裂缝发光
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    ctx.globalAlpha = 0.5;
    ctx.strokeStyle = "#e2622f";
    ctx.lineWidth = 3.4;
    ctx.lineCap = "round";
    for (let i = 0; i < 3; i++) {
      const y = GROUND + 22 + i * 26;
      ctx.beginPath();
      ctx.moveTo(24 + i * 40, y);
      for (let x = 24; x < 300; x += 40) ctx.lineTo(x, y + (rand() - 0.5) * 12);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(W - 24 - i * 40, y);
      for (let x = W - 24; x > W - 300; x -= 40) ctx.lineTo(x, y + (rand() - 0.5) * 12);
      ctx.stroke();
    }
    ctx.restore();
    // 地面上的岩浆斑
    for (let i = 0; i < 4; i++) {
      const x = 60 + i * 26, y = GROUND + 40 + rand() * 40;
      ink.shape(ctx, ink.ellipsePts(x, y, 22 + rand() * 10, 8 + rand() * 4, 11),
        { rand, fill: "#e8722f", line: "#a83a1c", width: 1.6, jitter: 1.4, fillAlpha: 0.85, multiply: false });
    }
    // 飘落的火山灰
    for (let i = 0; i < 60; i++) {
      const x = rand() * W;
      const y = 40 + rand() * (GROUND - 60);
      ctx.save();
      ctx.globalAlpha = 0.25 + rand() * 0.5;
      ctx.fillStyle = i % 5 === 0 ? "#e2823f" : "#6b5252";
      ctx.beginPath();
      ctx.arc(x, y, 1 + rand() * 2.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
    paperGrain(ctx, rand, 300, 0.055);
    ctx.restore(); // handWobble
  }

  /* ============================================================
     5. 赫布拉雪山
     ============================================================ */
  function paintSnow(ctx, rand) {
    handWobble(ctx, rand);
    paper(ctx, rand, "#cfe0ef");
    skyGrad(ctx, rand, "#9db8d2", "#e8f0f6", 470);

    // 冷色的太阳/月亮
    ctx.save();
    ctx.globalAlpha = 0.5;
    ctx.fillStyle = "#f4f8fb";
    ctx.beginPath();
    ctx.arc(180, 92, 38, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    ink.stroke(ctx, ink.ellipsePts(180, 92, 40, 40, 20), { rand, closed: true, width: 1.8, color: "#8fa6bd", alpha: 0.5 });

    // 远山雪顶（三层）
    ink.shape(ctx, [[-30, 318], [104, 208], [196, 288], [286, 162], [378, 262], [470, 214], [576, 300], [668, 186], [764, 282], [854, 226], [930, 292], [990, 262], [990, 424], [-30, 424]],
      { rand, fill: "#b9c8d8", line: C.ink, width: 2.2, jitter: 2.4, fillAlpha: 0.5, blur: 2.6 });
    // 雪顶
    const cap = (x, y, w) => {
      ink.shape(ctx, [[x - w, y + w * 0.62], [x, y], [x + w, y + w * 0.6], [x + w * 0.4, y + w * 0.42], [x, y + w * 0.66], [x - w * 0.45, y + w * 0.36]],
        { rand, fill: "#ffffff", line: C.inkSoft, width: 1.8, jitter: 1.4, fillAlpha: 0.92 });
    };
    cap(286, 162, 36);
    cap(668, 186, 32);
    cap(854, 226, 28);
    cap(104, 208, 26);
    // 中景雪坡
    ink.shape(ctx, [[-30, 384], [200, 352], [420, 388], [640, 350], [860, 384], [990, 356], [990, 452], [-30, 452]],
      { rand, fill: "#e2ebf3", line: C.ink, width: 2.2, jitter: 2, fillAlpha: 0.75, blur: 2 });
    // 雪坡上的排线（背光面）
    ink.hatch(ctx, [[-30, 380], [420, 384], [420, 452], [-30, 452]], { rand, angle: -Math.PI / 4, gap: 12, alpha: 0.12, color: "#6f8aa5" });

    // 松树（远、中景）
    for (let i = 0; i < 5; i++) {
      pine(ctx, rand, 60 + i * 46 + rand() * 20, 400, 0.8 + rand() * 0.3, mix(C.greenGloom, "#7f9ab0", 0.5), "#8fa8b8");
    }
    pine(ctx, rand, 78, 446, 1.5, "#4e6b57", "#5f7a67");
    pine(ctx, rand, 878, 450, 1.7, "#4e6b57", "#5f7a67");
    pine(ctx, rand, 132, 442, 1.0, "#56735d", "#68816d");
    pine(ctx, rand, 828, 444, 1.1, "#56735d", "#68816d");
    // 雪压枝
    for (let i = 0; i < 3; i++) {
      ink.shape(ctx, ink.ellipsePts(78 - 14 + i * 16, 396 + i * 20, 14, 5, 9), { rand, fill: "#ffffff", line: null, stroke: false, fillAlpha: 0.8, blur: 1.4 });
      ink.shape(ctx, ink.ellipsePts(878 - 16 + i * 18, 398 + i * 22, 15, 5, 9), { rand, fill: "#ffffff", line: null, stroke: false, fillAlpha: 0.8, blur: 1.4 });
    }

    // 地面
    ground(ctx, rand, {
      surf: "#f2f7fb", soil: "#c6d4e1", band: "#dbe7f0", tuft: "#a8bccd",
      tuftN: 14, tuftH: 8, stone: "#b3c2d0", stoneN: 4, hatchAlpha: 0.13, hatchColor: "#6f8aa5", speck: "#8fa6bd",
    });
    // 积雪的雪堆
    for (let i = 0; i < 5; i++) {
      const x = 120 + i * 180 + rand() * 60;
      ink.shape(ctx, ink.ellipsePts(x, GROUND + 4 + rand() * 8, 40 + rand() * 26, 12 + rand() * 6, 12),
        { rand, fill: "#ffffff", line: C.inkSoft, width: 1.6, jitter: 1.8, fillAlpha: 0.6, blur: 2 });
    }
    // 飘雪
    for (let i = 0; i < 110; i++) {
      const x = rand() * W, y = rand() * (GROUND + 30);
      ctx.save();
      ctx.globalAlpha = 0.35 + rand() * 0.55;
      ctx.fillStyle = "#ffffff";
      ctx.beginPath();
      ctx.arc(x, y, 1 + rand() * 2.1, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
    // 前景两端的小雪堆
    ink.shape(ctx, ink.ellipsePts(40, GROUND + 30, 70, 34, 13), { rand, fill: "#ffffff", line: C.inkSoft, width: 1.8, jitter: 2, fillAlpha: 0.75, blur: 2 });
    ink.shape(ctx, ink.ellipsePts(930, GROUND + 34, 76, 36, 13), { rand, fill: "#ffffff", line: C.inkSoft, width: 1.8, jitter: 2, fillAlpha: 0.75, blur: 2 });
    paperGrain(ctx, rand, 280, 0.04);
    ctx.restore(); // handWobble
  }

  /* ============================================================
     6. 海利亚湖
     ============================================================ */
  function paintLake(ctx, rand) {
    handWobble(ctx, rand);
    paper(ctx, rand, "#a9d5e8");
    skyGrad(ctx, rand, "#a4cbe8", "#e9f2ea", 420);

    cloud(ctx, rand, 200, 76, 0.9, "#ffffff", C.inkSoft, 0.6);
    cloud(ctx, rand, 640, 108, 0.7, "#ffffff", C.inkSoft, 0.5);
    cloud(ctx, rand, 880, 66, 0.55, "#ffffff", C.inkSoft, 0.45);

    // 远景：山 + 树线
    ink.shape(ctx, [[-30, 302], [122, 224], [236, 292], [348, 206], [452, 286], [566, 238], [692, 302], [812, 218], [900, 288], [990, 250], [990, 400], [-30, 400]],
      { rand, fill: mix(C.mountain, "#9fc7dd", 0.45), line: C.ink, width: 2, jitter: 2.2, fillAlpha: 0.45, blur: 2.4 });
    ink.shape(ctx, [[-30, 344], [180, 330], [400, 346], [640, 328], [860, 344], [990, 334], [990, 452], [-30, 452]],
      { rand, fill: mix(C.hillDark, "#9fc7dd", 0.3), line: C.ink, width: 2.2, jitter: 2, fillAlpha: 0.5, blur: 2 });
    for (let i = 0; i < 6; i++) {
      broadleaf(ctx, rand, 60 + i * 170 + rand() * 40, 330 + rand() * 10, 0.72, mix(C.hillDark, "#8fb9d0", 0.25), C.hillDark);
    }

    // 水面（地面线就是岸线）
    const water = [[-30, GROUND], [200, GROUND - 2], [440, GROUND + 1], [700, GROUND - 2], [990, GROUND], [990, H + 20], [-30, H + 20]];
    ink.shape(ctx, water, { rand, fill: "#6ba5c4", line: C.ink, width: 3, jitter: 1.6, fillAlpha: 0.6 });
    // 水的深浅：越近越深
    ctx.save();
    const wg = ctx.createLinearGradient(0, GROUND, 0, H);
    wg.addColorStop(0, "rgba(255,255,255,0.28)");
    wg.addColorStop(0.45, "rgba(70,130,170,0.22)");
    wg.addColorStop(1, "rgba(30,70,110,0.4)");
    ctx.globalCompositeOperation = "multiply";
    ctx.fillStyle = wg;
    ctx.fillRect(-10, GROUND, W + 20, H - GROUND + 10);
    ctx.restore();
    // 倒影：山的影子在水里，横向拉长
    ctx.save();
    ctx.globalAlpha = 0.22;
    ctx.globalCompositeOperation = "multiply";
    ctx.fillStyle = mix(C.mountain, "#8fbcd6", 0.3);
    ctx.beginPath();
    ctx.moveTo(-30, GROUND);
    for (let x = -30; x <= W + 30; x += 60) ctx.lineTo(x, GROUND + 10 + Math.sin(x * 0.02) * 6);
    ctx.lineTo(W + 30, H + 10);
    ctx.lineTo(-30, H + 10);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
    ink.shape(ctx, [[-30, GROUND + 26], [140, GROUND + 16], [320, GROUND + 30], [520, GROUND + 14], [720, GROUND + 28], [900, GROUND + 18], [990, GROUND + 30], [990, GROUND + 4], [-30, GROUND + 4]],
      { rand, fill: "#4f86a8", line: null, stroke: false, fillAlpha: 0.28, blur: 3 });
    // 水波纹
    for (let i = 0; i < 26; i++) {
      const y = GROUND + 6 + i * 3.4;
      const x = 20 + rand() * (W - 200);
      const len = 30 + rand() * 90;
      ink.stroke(ctx, [[x, y], [x + len * 0.5, y + (rand() - 0.5) * 3], [x + len, y]],
        { rand, width: 1.3, color: i % 4 === 0 ? "#eaf4f8" : "#3f7292", alpha: i % 4 === 0 ? 0.5 : 0.3, passes: 1, detail: 2 });
    }

    // 木栈桥（从右岸伸进水里）
    const py = GROUND - 4;
    for (let i = 0; i < 7; i++) {
      const x = 700 + i * 42;
      ink.shape(ctx, ink.rectPts(x, py, 34, 9, 2), { rand, fill: i % 2 ? C.brown : C.brownDark, line: C.ink, width: 2, jitter: 1.2 });
    }
    ink.shape(ctx, ink.capsulePts([698, py + 8], [980, py + 6], 7, 7, 3), { rand, fill: C.brownDark, line: C.ink, width: 1.8, jitter: 1 });
    for (let i = 0; i < 3; i++) {
      const x = 712 + i * 130;
      ink.shape(ctx, ink.capsulePts([x, py + 14], [x, GROUND + 30], 8, 7, 3), { rand, fill: C.brownDark, line: C.ink, width: 2, jitter: 1 });
    }
    // 栈桥的倒影
    ctx.save();
    ctx.globalAlpha = 0.2;
    ctx.globalCompositeOperation = "multiply";
    ctx.fillStyle = C.brownDark;
    ctx.fillRect(700, GROUND + 4, 280, 14);
    ctx.restore();
    // 栏杆
    for (let i = 0; i < 4; i++) {
      const x = 706 + i * 90;
      ink.shape(ctx, ink.capsulePts([x, py], [x, py - 40], 6, 5, 3), { rand, fill: C.brown, line: C.ink, width: 1.8, jitter: 1 });
    }
    ink.shape(ctx, ink.capsulePts([704, py - 40], [980, py - 40], 5, 5, 3), { rand, fill: C.brown, line: C.ink, width: 1.8, jitter: 1 });

    // 左岸：芦苇
    const reed = (x, y, s) => {
      for (let i = 0; i < 3; i++) {
        const dx = (i - 1) * 7 * s;
        ink.stroke(ctx, [[x + dx, y], [x + dx + 3, y - 40 * s]], { rand, width: 2, color: "#5f7a52", passes: 1, detail: 2 });
        ink.shape(ctx, ink.ellipsePts(x + dx + 3, y - 44 * s, 3.4 * s, 8 * s, 8),
          { rand, fill: "#8a6b3f", line: C.ink, width: 1.4, jitter: 0.8 });
      }
    };
    for (let i = 0; i < 5; i++) reed(36 + i * 24, GROUND + 18 + i * 3, 0.9 + (i % 3) * 0.16);
    for (let i = 0; i < 3; i++) reed(590 + i * 22, GROUND + 12, 0.7);
    // 莲叶
    for (let i = 0; i < 7; i++) {
      const x = 120 + rand() * 400, y = GROUND + 26 + rand() * 46;
      ink.shape(ctx, ink.ellipsePts(x, y, 20 + rand() * 9, 9 + rand() * 4, 12),
        { rand, fill: "#5f8f5c", line: C.ink, width: 2, jitter: 1.4, fillAlpha: 0.92 });
      ink.stroke(ctx, [[x, y], [x + 12, y - 3]], { rand, width: 1.2, color: C.inkSoft, alpha: 0.5, passes: 1, detail: 1 });
    }
    // 前景：水边的石头和草
    rock(ctx, rand, 34, GROUND + 66, 54, 26, "#9aa6a2");
    rock(ctx, rand, 926, GROUND + 74, 60, 30, "#9aa6a2");
    rig.tuft(ctx, { x: 24, y: GROUND + 52, n: 4, h: 20, rand, color: "#4f7a4c" });
    rig.tuft(ctx, { x: 940, y: GROUND + 58, n: 4, h: 22, rand, color: "#4f7a4c" });
    paperGrain(ctx, rand, 260, 0.045);
    ctx.restore(); // handWobble
  }

  /* ============================================================
     7. 时之神殿遗迹
     ============================================================ */
  function paintRuins(ctx, rand) {
    handWobble(ctx, rand);
    paper(ctx, rand, "#e2c48f");
    skyGrad(ctx, rand, "#d9ad74", "#f7edd2", 470);

    // 落日（低、大、暖）——给整张遗迹一个黄昏调
    ctx.save();
    ctx.globalCompositeOperation = "multiply";
    ctx.globalAlpha = 0.26;
    ctx.fillStyle = "#e8a95e";
    if (ctx.filter !== undefined) ctx.filter = "blur(11px)";
    ctx.beginPath(); ctx.ellipse(250, 336, 210, 116, 0, 0, Math.PI * 2); ctx.fill();
    ctx.filter = "none";
    ctx.restore();
    cloud(ctx, rand, 130, 78, 0.72, "#fbf1dc", C.inkSoft, 0.42);
    cloud(ctx, rand, 762, 62, 0.6, "#fbf1dc", C.inkSoft, 0.36);
    cloud(ctx, rand, 470, 122, 0.42, "#fbf1dc", C.inkSoft, 0.26);

    // 远景：树线（暖褐绿，比中景淡）
    ridge(ctx, rand, 344, 52, mix(C.greenGloom, "#c9a97a", 0.55), 0.5, 106);
    for (let i = 0; i < 9; i++) {
      broadleaf(ctx, rand, 14 + i * 122 + rand() * 40, 348 + rand() * 14, 0.62,
        mix(C.greenGloom, "#b99a6a", 0.42), mix(C.greenGloom, "#d8bd8a", 0.34));
    }

    const FAR_STONE = "#c9b28a";
    const NEAR_STONE = "#e8d9b4";
    const NEAR_DARK = "#bda97f";

    /* ---- 中景：神殿（神殿整体抬到 y=250 以上，给打斗区留空） ---- */
    // 台基
    ink.shape(ctx, [[548, 354], [922, 348], [922, 372], [548, 378]],
      { rand, fill: NEAR_DARK, line: C.ink, width: 2.4, jitter: 1.6, fillAlpha: 0.85 });
    // 后殿山墙
    ink.shape(ctx, [[560, 352], [560, 228], [650, 184], [742, 216], [834, 178], [916, 222], [916, 352]],
      { rand, fill: FAR_STONE, line: C.ink, width: 2.6, jitter: 2.2, fillAlpha: 0.7, blur: 2.2 });
    // 墙面横缝
    for (let r = 0; r < 7; r++) {
      const y = 180 + r * 26;
      ink.stroke(ctx, [[560, y + (r % 2) * 3], [736, y - 10 + (r % 2) * 6], [914, y + 2]],
        { rand, width: 1.5, color: C.inkSoft, alpha: 0.38, passes: 1, detail: 3 });
      for (let c = 0; c < 10; c++) {
        ink.stroke(ctx, [[572 + c * 34 + (r % 2) * 16, y - 12], [572 + c * 34 + (r % 2) * 16, y + 16]],
          { rand, width: 1.2, color: C.inkSoft, alpha: 0.28, passes: 1, detail: 2 });
      }
    }
    // 断掉的屋脊
    ink.shape(ctx, [[646, 164], [706, 138], [768, 158], [828, 132], [886, 164], [918, 208], [888, 182], [828, 154], [764, 180], [706, 162], [648, 184]],
      { rand, fill: "#b9a077", line: C.ink, width: 2.2, jitter: 2, fillAlpha: 0.88 });

    // 正门：拱形门洞，门槛留在 y=360（不压打斗区）
    const AX = 704, AW = 100, AY = 352, ATOP = 208;
    const arch = [];
    arch.push([AX - AW / 2, AY]);
    arch.push([AX - AW / 2, ATOP]);
    for (let k = 0; k <= 12; k++) {
      const a = Math.PI + (k / 12) * Math.PI;
      arch.push([AX + Math.cos(a) * (AW / 2), ATOP + Math.sin(a) * (AW / 2) * 0.62]);
    }
    arch.push([AX + AW / 2, AY]);
    ink.shape(ctx, arch, { rand, fill: NEAR_STONE, line: C.ink, width: 2.4, jitter: 1.6, fillAlpha: 0.94 });
    // 门洞里的黑
    const hole = [];
    hole.push([AX - AW / 2 + 15, AY]);
    hole.push([AX - AW / 2 + 15, ATOP + 6]);
    for (let k = 0; k <= 12; k++) {
      const a = Math.PI + (k / 12) * Math.PI;
      hole.push([AX + Math.cos(a) * (AW / 2 - 15), ATOP + 6 + Math.sin(a) * (AW / 2 - 15) * 0.62]);
    }
    hole.push([AX + AW / 2 - 15, AY]);
    ink.shape(ctx, hole, { rand, fill: "#6b5a48", line: null, stroke: false, fillAlpha: 0.48, blur: 3 });
    // 拱心石 + 三角楣
    ink.shape(ctx, [[AX - 13, ATOP + 4], [AX, ATOP - 12], [AX + 13, ATOP + 4], [AX + 8, ATOP + 14], [AX - 8, ATOP + 14]],
      { rand, fill: "#efe3c6", line: C.ink, width: 2, jitter: 1.2 });
    ink.shape(ctx, [[600, 194], [704, 134], [808, 194], [794, 204], [704, 152], [614, 204]],
      { rand, fill: "#e6d8b6", line: C.ink, width: 2.2, jitter: 1.8, fillAlpha: 0.92 });
    ink.hatch(ctx, [[610, 194], [704, 140], [798, 194]], { rand, angle: Math.PI / 4, gap: 11, alpha: 0.14, color: C.brownDark });
    // 门廊柱（站在台基上，柱脚 y=356）
    stoneCol(ctx, rand, 618, 356, 30, 176, 42, NEAR_STONE, false);
    stoneCol(ctx, rand, 790, 356, 30, 186, 42, NEAR_STONE, false);

    /* ---- 两侧的断柱群（都在中景高度，不落地到打斗区） ---- */
    stoneCol(ctx, rand, 70, 330, 34, 132, 0, NEAR_STONE, true);
    stoneCol(ctx, rand, 126, 340, 30, 88, 0, NEAR_STONE, true);
    stoneCol(ctx, rand, 180, 348, 26, 52, 0, NEAR_DARK, true);
    stoneCol(ctx, rand, 268, 396, 30, 46, 0, NEAR_DARK, true);
    stoneCol(ctx, rand, 880, 396, 30, 52, 0, NEAR_DARK, true);
    stoneCol(ctx, rand, 838, 342, 26, 78, 0, NEAR_DARK, true);
    // 一排残存的柱基
    for (let i = 0; i < 4; i++) {
      const x = 320 + i * 62;
      ink.shape(ctx, ink.rectPts(x - 21, 396, 42, 20, 3),
        { rand, fill: NEAR_DARK, line: C.ink, width: 2, jitter: 1.4, fillAlpha: 0.9 });
      ink.shape(ctx, ink.ellipsePts(x, 396, 21, 6, 10),
        { rand, fill: "#cbb894", line: C.ink, width: 1.6, jitter: 1.2, fillAlpha: 0.9 });
    }

    /* ---- 藤蔓：从残墙上垂下来 ---- */
    const vine = (x, y0, y1, n, spread) => {
      for (let i = 0; i < n; i++) {
        const xx = x + i * (spread || 11);
        const pts = [];
        for (let y = y0; y < y1; y += 20) pts.push([xx + Math.sin(y * 0.07 + i * 1.3) * 9, y]);
        ink.stroke(ctx, pts, { rand, width: 2.2, color: "#55704a", alpha: 0.92, passes: 1, detail: 3 });
        for (let k = 0; k < pts.length; k += 2) {
          const p = pts[k];
          ink.shape(ctx, ink.ellipsePts(p[0] + (k % 4 ? 9 : -9), p[1] + 3, 8, 5, 8),
            { rand, fill: k % 3 ? "#55704a" : "#3f5a3c", line: C.ink, width: 1.3, jitter: 1 });
        }
      }
    };
    vine(614, 192, 344, 2, 13);
    vine(792, 198, 350, 2, 14);
    vine(560, 224, 300, 1, 10);
    vine(880, 216, 318, 2, 12);

    /* ---- 地面：石板 + 碎石 + 青苔（上缘严格压在 y=452） ---- */
    ink.shape(ctx, [[-30, GROUND], [180, GROUND - 3], [420, GROUND + 2], [660, GROUND - 3], [880, GROUND + 1], [990, GROUND - 2], [990, H + 20], [-30, H + 20]],
      { rand, fill: "#e2d5b4", line: C.ink, width: 3, jitter: 1.4, fillAlpha: 0.6 });
    ink.shape(ctx, [[-30, GROUND], [180, GROUND - 3], [420, GROUND + 2], [660, GROUND - 3], [880, GROUND + 1], [990, GROUND - 2], [990, GROUND + 76], [-30, GROUND + 76]],
      { rand, fill: "#efe4c8", line: null, stroke: false, fillAlpha: 0.6, blur: 2.4 });
    ink.shape(ctx, [[-30, GROUND + 76], [200, GROUND + 68], [460, GROUND + 80], [720, GROUND + 70], [990, GROUND + 78], [990, H + 20], [-30, H + 20]],
      { rand, fill: "#bcae8c", line: null, stroke: false, fillAlpha: 0.5, blur: 3 });
    // 石板缝
    ctx.save();
    ctx.globalAlpha = 0.34;
    ctx.strokeStyle = C.inkSoft;
    ctx.lineWidth = 1.5;
    for (let r = 0; r < 4; r++) {
      const y = GROUND + 18 + r * 20;
      ctx.beginPath();
      ctx.moveTo(-20, y);
      for (let x = -20; x < W + 20; x += 58) ctx.lineTo(x, y + (rand() - 0.5) * 5);
      ctx.stroke();
      for (let x = -20 + (r % 2) * 29; x < W + 20; x += 58) {
        ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + (rand() - 0.5) * 4, y + 20); ctx.stroke();
      }
    }
    ctx.restore();
    // 散落的石块（只在两端）
    for (let i = 0; i < 12; i++) {
      const x = i % 2 ? 20 + rand() * 300 : 660 + rand() * 290;
      const y = GROUND + 8 + rand() * 62;
      rock(ctx, rand, x, y, 9 + rand() * 15, 7 + rand() * 11, i % 3 ? "#cbb894" : "#ded2b6");
    }
    // 地面上的小碎石
    for (let i = 0; i < 34; i++) {
      const x = 20 + rand() * (W - 40);
      const y = GROUND + 6 + rand() * 74;
      ink.shape(ctx, ink.ellipsePts(x, y, 2 + rand() * 4, 1.5 + rand() * 2.5, 7),
        { rand, fill: "#b8a480", line: C.inkSoft, width: 1, jitter: 1, fillAlpha: 0.8 });
    }
    // 青苔斑
    for (let i = 0; i < 9; i++) {
      const x = 40 + rand() * (W - 80);
      const y = GROUND + 12 + rand() * 66;
      ink.shape(ctx, ink.ellipsePts(x, y, 16 + rand() * 22, 5 + rand() * 6, 11),
        { rand, fill: "#6f8a5a", line: null, stroke: false, fillAlpha: 0.26, blur: 3 });
    }
    // 倾倒的柱身：躺在地面两端，不进中间
    ink.shape(ctx, ink.capsulePts([96, 470], [214, 448], 26, 22, 5),
      { rand, fill: NEAR_STONE, line: C.ink, width: 2.4, jitter: 1.6, fillAlpha: 0.94 });
    ink.stroke(ctx, [[110, 462], [204, 444]], { rand, width: 1.6, color: C.inkSoft, alpha: 0.45, passes: 1, detail: 2 });
    ink.shape(ctx, ink.capsulePts([840, 480], [944, 456], 24, 20, 5),
      { rand, fill: NEAR_DARK, line: C.ink, width: 2.4, jitter: 1.6, fillAlpha: 0.94 });
    // 前景两端：半截断柱压边
    ink.shape(ctx, ink.rectPts(-10, GROUND - 104, 46, 104, 4),
      { rand, fill: NEAR_DARK, line: C.ink, width: 2.6, jitter: 1.8, fillAlpha: 0.96 });
    ink.shape(ctx, ink.rectPts(928, GROUND - 86, 48, 88, 4),
      { rand, fill: NEAR_DARK, line: C.ink, width: 2.6, jitter: 1.8, fillAlpha: 0.96 });
    rig.tuft(ctx, { x: 18, y: GROUND + 22, n: 5, h: 15, rand, color: "#55704a" });
    rig.tuft(ctx, { x: 946, y: GROUND + 26, n: 5, h: 16, rand, color: "#55704a" });
    speckle(ctx, rand, 170, 0, GROUND + 6, W, H, C.brownDark, 0.05);
    paperGrain(ctx, rand, 300, 0.05);
    ctx.restore(); // handWobble
  }

  /* ============================================================
     8. 迷失森林
     ============================================================ */
  function paintLostwoods(ctx, rand) {
    handWobble(ctx, rand);
    paper(ctx, rand, "#9db6a4");
    skyGrad(ctx, rand, "#8aa39a", "#cfe0cd", 440);

    // 雾：几层横向的淡色带
    ctx.save();
    ctx.globalAlpha = 0.55;
    ctx.fillStyle = "#d7e2d8";
    if (ctx.filter !== undefined) ctx.filter = "blur(10px)";
    for (let i = 0; i < 6; i++) {
      ctx.beginPath();
      ctx.ellipse(120 + i * 190, 330 + (i % 3) * 34, 190, 30 + (i % 2) * 12, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.filter = "none";
    ctx.restore();

    // 远处的树影：粗细、歪斜、深浅都不一样，越远越淡（不能是一排栅栏）
    for (let i = 0; i < 15; i++) {
      const x = -30 + i * 70 + rand() * 34;
      const s = 0.7 + rand() * 0.75;
      const top = GROUND - (150 + rand() * 210) * s;
      const wTop = 5 + rand() * 9;
      const wBot = 13 + rand() * 22;
      const bend = (rand() - 0.5) * 46;
      const far = 0.58 + rand() * 0.3;
      const col = mix("#3f5340", "#d7e2d8", far);
      // 树干（画成上细下粗的歪多边形，比胶囊更像树）
      ink.shape(ctx, [
        [x - wBot / 2, GROUND + 12], [x + wBot / 2, GROUND + 10],
        [x + bend + wTop / 2, top], [x + bend - wTop / 2, top - 4],
      ], { rand, fill: col, line: null, stroke: false, fillAlpha: 0.6 + rand() * 0.25, blur: 2.4 });
      // 上部的枝杈
      if (i % 2 === 0) {
        ink.shape(ctx, ink.capsulePts([x + bend, top + 40 * s], [x + bend + (rand() < 0.5 ? -70 : 70) * s, top + 6 * s], 7 * s, 2, 3),
          { rand, fill: col, line: null, stroke: false, fillAlpha: 0.45, blur: 2.6 });
      }
    }
    // 中景地面的雾（压在树腰上，让中间那层"陷进去"）
    ctx.save();
    ctx.globalAlpha = 0.62;
    ctx.globalCompositeOperation = "multiply";
    ctx.fillStyle = "#d7e2d8";
    if (ctx.filter !== undefined) ctx.filter = "blur(9px)";
    for (let i = 0; i < 5; i++) {
      ctx.beginPath();
      ctx.ellipse(-40 + i * 250, 356 + (i % 2) * 26, 180, 34, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.filter = "none";
    ctx.restore();
    // 中景树：带尖角/歪斜的枯枝
    const spooky = (x, base, s, dark) => {
      ink.shape(ctx, ink.capsulePts([x, base], [x + 8 * s, base - 210 * s], 26 * s, 15 * s, 4),
        { rand, fill: dark, line: C.ink, width: 2.4, jitter: 1.8, fillAlpha: 0.95 });
      // 侧枝
      ink.shape(ctx, ink.capsulePts([x + 4 * s, base - 130 * s], [x - 54 * s, base - 186 * s], 9 * s, 3 * s, 3),
        { rand, fill: dark, line: C.ink, width: 2, jitter: 1.2 });
      ink.shape(ctx, ink.capsulePts([x + 6 * s, base - 96 * s], [x + 62 * s, base - 150 * s], 9 * s, 3 * s, 3),
        { rand, fill: dark, line: C.ink, width: 2, jitter: 1.2 });
      ink.shape(ctx, ink.capsulePts([x + 8 * s, base - 176 * s], [x - 30 * s, base - 232 * s], 6 * s, 2 * s, 3),
        { rand, fill: dark, line: C.ink, width: 1.8, jitter: 1 });
      // 树根的抓地
      ink.shape(ctx, [[x - 26 * s, base + 2], [x - 6 * s, base - 26 * s], [x + 6 * s, base - 24 * s], [x + 30 * s, base + 2]],
        { rand, fill: dark, line: C.ink, width: 2, jitter: 1.4, fillAlpha: 0.9 });
    };
    spooky(66, GROUND + 4, 1.15, "#2f3f34");
    spooky(214, GROUND + 4, 0.8, mix("#2f3f34", "#9db6a4", 0.35));
    spooky(892, GROUND + 6, 1.2, "#2f3f34");
    spooky(762, GROUND + 4, 0.85, mix("#2f3f34", "#9db6a4", 0.3));
    // 顶部垂下来的树冠
    ink.shape(ctx, [[-30, -20], [990, -20], [990, 92], [900, 130], [800, 78], [700, 132], [596, 74], [500, 136], [400, 80], [300, 130], [200, 76], [100, 128], [-30, 88]],
      { rand, fill: "#26332b", line: C.ink, width: 2.4, jitter: 2.6, fillAlpha: 0.92, blur: 2.4 });

    // 中景地面
    ink.shape(ctx, [[-30, GROUND - 26], [220, GROUND - 40], [460, GROUND - 24], [700, GROUND - 38], [990, GROUND - 22], [990, GROUND + 6], [-30, GROUND + 6]],
      { rand, fill: mix(C.greenGloom, "#d7e2d8", 0.35), line: null, stroke: false, fillAlpha: 0.5, blur: 3 });

    // 发光的种子（错落悬浮）
    const seeds = [[120, 250], [256, 316], [402, 214], [560, 300], [700, 246], [836, 322], [60, 372], [908, 220], [470, 388], [770, 400]];
    seeds.forEach((p, i) => {
      const x = p[0] + (rand() - 0.5) * 14;
      const y = p[1] + (rand() - 0.5) * 14;
      const r = 6 + (i % 3) * 2;
      ctx.save();
      ctx.globalCompositeOperation = "multiply";
      ctx.globalAlpha = 0.4;
      ctx.fillStyle = "#b9e08a";
      if (ctx.filter !== undefined) ctx.filter = "blur(6px)";
      ctx.beginPath(); ctx.arc(x, y, r * 3.4, 0, Math.PI * 2); ctx.fill();
      ctx.filter = "none";
      ctx.globalAlpha = 0.95;
      ctx.fillStyle = "#e9f7c4";
      ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
      ink.stroke(ctx, ink.ellipsePts(x, y, r + 1.4, r + 1.4, 10), { rand, closed: true, width: 1.4, color: C.ink, alpha: 0.7 });
    });
    // 鬼火一样的雾光
    ctx.save();
    ctx.globalCompositeOperation = "multiply";
    ctx.globalAlpha = 0.2;
    ctx.fillStyle = "#7fd6e0";
    if (ctx.filter !== undefined) ctx.filter = "blur(12px)";
    ctx.beginPath(); ctx.ellipse(300, 400, 220, 60, 0, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.ellipse(700, 410, 200, 54, 0, 0, Math.PI * 2); ctx.fill();
    ctx.filter = "none";
    ctx.restore();

    // 地面
    ground(ctx, rand, {
      surf: mix("#4d6b4a", "#d7e2d8", 0.28), soil: "#5a4e3f", band: "#3f5340",
      tuft: "#4d6b4a", tuftN: 22, tuftH: 12, stone: "#6b6a5e", stoneN: 4,
      hatchAlpha: 0.3, hatchColor: "#2b1f22", speck: "#a8c79a",
    });
    // 树根爬进前景
    for (let i = 0; i < 4; i++) {
      const x = i % 2 ? 900 + i * 24 : 40 + i * 22;
      ink.shape(ctx, ink.capsulePts([x, GROUND + 4], [x + (i % 2 ? -60 : 60), GROUND + 56], 13, 4, 4),
        { rand, fill: "#2f3f34", line: C.ink, width: 2.2, jitter: 1.4, fillAlpha: 0.92 });
    }
    // 雾再压一层在前景
    ctx.save();
    ctx.globalAlpha = 0.22;
    ctx.fillStyle = "#d7e2d8";
    if (ctx.filter !== undefined) ctx.filter = "blur(12px)";
    ctx.beginPath(); ctx.ellipse(480, GROUND + 60, 560, 46, 0, 0, Math.PI * 2); ctx.fill();
    ctx.filter = "none";
    ctx.restore();
    paperGrain(ctx, rand, 300, 0.05);
    ctx.restore(); // handWobble
  }

  /* ============================================================
     9. 天空浮岛
     ============================================================ */
  function paintSky(ctx, rand) {
    handWobble(ctx, rand);
    paper(ctx, rand, "#bfe0f5");
    skyGrad(ctx, rand, "#7db8e8", "#dff0fb", 452);

    // 云海：厚厚一层棉花
    for (let i = 0; i < 14; i++) {
      const x = -40 + i * 76 + rand() * 40;
      const y = 360 + rand() * 70;
      ink.shape(ctx, blobPts(x, y, 70 + rand() * 50, 34 + rand() * 20, rand, 24, 0.1),
        { rand, fill: "#ffffff", line: null, stroke: false, fillAlpha: 0.72, blur: 3.4 });
    }
    // 俯视：云缝里露出的地面（远、淡、带雾）
    ctx.save();
    ctx.globalCompositeOperation = "multiply";
    ctx.globalAlpha = 0.62;
    ctx.beginPath();
    ctx.moveTo(-30, 400);
    ctx.lineTo(160, 378); ctx.lineTo(340, 404); ctx.lineTo(540, 376); ctx.lineTo(740, 402); ctx.lineTo(990, 374);
    ctx.lineTo(990, 476); ctx.lineTo(-30, 476);
    ctx.closePath();
    ctx.fillStyle = "#8fb884";
    ctx.fill();
    ctx.restore();
    // 地面上的田垄、河流、林斑
    ctx.save();
    ctx.globalAlpha = 0.45;
    ctx.globalCompositeOperation = "multiply";
    ctx.strokeStyle = "#6f9a6a";
    ctx.lineWidth = 2.2;
    for (let i = 0; i < 14; i++) {
      ctx.beginPath();
      ctx.moveTo(20 + i * 76, 414 + (i % 3) * 6);
      ctx.lineTo(-10 + i * 76, 474);
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.moveTo(330, 382);
    ctx.quadraticCurveTo(424, 424, 372, 476);
    ctx.strokeStyle = "#6fa8c8";
    ctx.lineWidth = 8;
    ctx.stroke();
    ctx.fillStyle = "#4f7a4c";
    for (let i = 0; i < 9; i++) {
      ctx.beginPath();
      ctx.ellipse(60 + rand() * 880, 424 + rand() * 44, 26 + rand() * 20, 9 + rand() * 6, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
    // 地面上的雾（把远景推远）
    hazeBand(ctx, 396, 452, "rgba(226,240,250,0.9)", 0.75);

    // 高空的小云
    cloud(ctx, rand, 180, 80, 0.8, "#ffffff", C.inkSoft, 0.55);
    cloud(ctx, rand, 560, 62, 0.62, "#ffffff", C.inkSoft, 0.45);
    cloud(ctx, rand, 856, 104, 0.72, "#ffffff", C.inkSoft, 0.5);

    // 云海边缘（在浮岛后面）
    ink.shape(ctx, [[-30, 452], [140, 424], [320, 452], [520, 420], [720, 452], [900, 424], [990, 450], [990, H + 20], [-30, H + 20]],
      { rand, fill: "#cfe6f5", line: C.ink, width: 2.4, jitter: 2, fillAlpha: 0.5, blur: 3 });
    ink.shape(ctx, [[-30, 452], [220, 436], [460, 454], [700, 434], [990, 452], [990, H + 20], [-30, H + 20]],
      { rand, fill: "#e7f3fb", line: null, stroke: false, fillAlpha: 0.75, blur: 2.4 });

    // 浮岛：左右各一座大岛（中间空出来），岛底是倒锥的岩块
    const island = (cx, cy, w, h, tree) => {
      const under = [
        [cx - w, cy], [cx + w, cy],
        [cx + w * 0.62, cy + h * 0.36], [cx + w * 0.42, cy + h * 0.62],
        [cx + w * 0.1, cy + h], [cx - w * 0.18, cy + h * 0.72],
        [cx - w * 0.5, cy + h * 0.5], [cx - w * 0.78, cy + h * 0.3],
      ];
      ink.shape(ctx, under, { rand, fill: "#9c8a68", line: C.ink, width: 2.6, jitter: 2.2, fillAlpha: 0.96 });
      // 岩层：几道横向的层理
      for (let i = 0; i < 3; i++) {
        const t = 0.24 + i * 0.24;
        ink.stroke(ctx, [
          [cx - w * (1 - t * 0.7), cy + h * t * 0.6],
          [cx - w * 0.2, cy + h * (t + 0.06)],
          [cx + w * (1 - t * 0.75), cy + h * t * 0.66],
        ], { rand, width: 1.6, color: C.brownDark, alpha: 0.45, passes: 1, detail: 3 });
      }
      // 背光面排线
      ink.hatch(ctx, [
        [cx - w * 0.18, cy + h * 0.72], [cx + w * 0.1, cy + h], [cx + w * 0.42, cy + h * 0.62],
        [cx + w * 0.62, cy + h * 0.36], [cx + w * 0.2, cy + h * 0.4],
      ], { rand, angle: -Math.PI / 4, gap: 8, alpha: 0.22, color: C.brownDark });
      // 底面草皮
      ink.shape(ctx, blobPts(cx, cy, w, w * 0.3, rand, 26, 0.06),
        { rand, fill: "#7cab6f", line: C.ink, width: 2.6, jitter: 1.8, fillAlpha: 0.96 });
      ink.shape(ctx, ink.ellipsePts(cx, cy - 2, w * 0.94, w * 0.24, 16),
        { rand, fill: "#8fbc7c", line: null, stroke: false, fillAlpha: 0.7, blur: 2 });
      // 岛上的树
      if (tree) {
        broadleaf(ctx, rand, cx - w * 0.4, cy - w * 0.12, 0.6 + w / 300, "#4e7a4a", "#5f8f5c");
        broadleaf(ctx, rand, cx + w * 0.34, cy - w * 0.08, 0.48 + w / 340, "#4e7a4a", "#5f8f5c");
      }
      // 垂下来的藤和根
      for (let i = 0; i < 6; i++) {
        const x = cx - w * 0.82 + i * (w * 0.33);
        const yEnd = cy + h * (0.3 + rand() * 0.45);
        ink.stroke(ctx, [[x, cy + 6], [x + (rand() - 0.5) * 16, yEnd]],
          { rand, width: 1.8, color: "#4e7a4a", alpha: 0.85, passes: 1, detail: 2 });
        if (i % 2) {
          ink.stroke(ctx, [[x + 2, yEnd - 14], [x + (rand() - 0.5) * 20, yEnd]],
            { rand, width: 1.4, color: "#8a7a5c", alpha: 0.8, passes: 1, detail: 2 });
        }
      }
    };
    island(126, 282, 124, 132, true);
    island(870, 268, 136, 152, true);
    island(300, 174, 56, 64, false);
    island(688, 158, 48, 56, false);

    // 飘落的小碎石
    for (let i = 0; i < 12; i++) {
      const x = rand() * W, y = 240 + rand() * 200;
      rock(ctx, rand, x, y, 4 + rand() * 6, 4 + rand() * 6, "#9a8b6d");
    }
    // 风：几道弧线
    ctx.save();
    ctx.globalAlpha = 0.3;
    ctx.strokeStyle = "#ffffff";
    ctx.lineWidth = 2;
    ctx.lineCap = "round";
    for (let i = 0; i < 6; i++) {
      const y = 120 + i * 52;
      ctx.beginPath();
      ctx.moveTo(20 + rand() * 80, y);
      ctx.bezierCurveTo(240, y - 16, 420, y + 16, W - 20 - rand() * 60, y - 4);
      ctx.stroke();
    }
    ctx.restore();

    // 前景地面（浮岛上的草地平台，只留两端）
    ink.shape(ctx, [[-30, GROUND], [220, GROUND - 4], [420, GROUND + 2], [560, GROUND - 3], [760, GROUND + 2], [990, GROUND - 2], [990, H + 20], [-30, H + 20]],
      { rand, fill: "#8fbc7c", line: C.ink, width: 3, jitter: 1.6, fillAlpha: 0.6 });
    ink.shape(ctx, [[-30, GROUND], [220, GROUND - 4], [420, GROUND + 2], [560, GROUND - 3], [760, GROUND + 2], [990, GROUND - 2], [990, GROUND + 24], [-30, GROUND + 24]],
      { rand, fill: "#a6cf92", line: null, stroke: false, fillAlpha: 0.5, blur: 2 });
    ink.hatch(ctx, [[-30, GROUND + 6], [990, GROUND + 6], [990, H + 20], [-30, H + 20]],
      { rand, angle: -Math.PI / 4, gap: 12, alpha: 0.14, color: "#5d8a58" });
    for (let i = 0; i < 16; i++) {
      const x = 18 + i * 60 + rand() * 24;
      if (x > 110 && x < 850) continue;
      rig.tuft(ctx, { x, y: GROUND + 4, n: 3, h: 12 + rand() * 8, rand, color: "#4e7a4a" });
    }
    // 两边岛缘垂下的草
    for (let i = 0; i < 6; i++) {
      const x = 14 + i * 16;
      ink.stroke(ctx, [[x, GROUND], [x + 6, GROUND + 34 + rand() * 16]], { rand, width: 1.8, color: "#4e7a4a", passes: 1, detail: 2 });
      ink.stroke(ctx, [[W - 14 - i * 16, GROUND], [W - 20 - i * 16, GROUND + 36 + rand() * 16]], { rand, width: 1.8, color: "#4e7a4a", passes: 1, detail: 2 });
    }
    speckle(ctx, rand, 90, 0, 0, W, GROUND - 40, "#ffffff", 0.09);
    paperGrain(ctx, rand, 220, 0.04);
    ctx.restore(); // handWobble
  }

  /* ============================================================
     10. 海拉鲁城堡
     ============================================================ */
  function paintCastle(ctx, rand) {
    handWobble(ctx, rand);
    paper(ctx, rand, "#c98a5e");
    skyGrad(ctx, rand, "#3f4266", "#efb072", 460);
    hazeBand(ctx, 300, 452, "rgba(196,120,96,0.55)", 0.6);

    // 黄昏的残阳（低、大、被云挡了一半）
    ctx.save();
    ctx.globalAlpha = 0.5;
    ctx.fillStyle = "#f7d99a";
    ctx.beginPath();
    ctx.arc(170, 332, 104, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 0.85;
    ctx.fillStyle = "#f2c274";
    ctx.beginPath();
    ctx.arc(170, 332, 58, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // 阴云：横向拉长的云条
    ctx.save();
    ctx.globalAlpha = 0.5;
    ctx.globalCompositeOperation = "multiply";
    ctx.fillStyle = "#5c5a72";
    if (ctx.filter !== undefined) ctx.filter = "blur(5px)";
    for (let i = 0; i < 7; i++) {
      const y = 54 + i * 40;
      ctx.beginPath();
      ctx.ellipse(120 + i * 130 + rand() * 90, y, 130 + rand() * 90, 18 + rand() * 12, (rand() - 0.5) * 0.2, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.filter = "none";
    ctx.restore();
    for (let i = 0; i < 3; i++) cloud(ctx, rand, 120 + i * 340, 96 + (i % 2) * 42, 0.7, "#6b6480", C.inkSoft, 0.36);

    // 远山剪影
    ridge(ctx, rand, 340, 70, "#4a4258", 0.8, 108);
    ridge(ctx, rand, 384, 42, "#3b3648", 0.85, 92);

    // 城堡主体（右半边，剪影感强）
    const BLK = "#3b3648";
    const tower = (x, base, w, hh, roof) => {
      ink.shape(ctx, ink.rectPts(x - w / 2, base - hh, w, hh, 2),
        { rand, fill: BLK, line: C.ink, width: 2.2, jitter: 1.6, fillAlpha: 0.96 });
      // 城垛
      const n = Math.max(3, Math.round(w / 11));
      for (let i = 0; i < n; i++) {
        const bx = x - w / 2 + (i + 0.15) * (w / n);
        ink.shape(ctx, ink.rectPts(bx, base - hh - 13, (w / n) * 0.7, 14, 1),
          { rand, fill: BLK, line: C.ink, width: 1.6, jitter: 1 });
      }
      if (roof) {
        ink.shape(ctx, [[x - w * 0.78, base - hh - 12], [x, base - hh - 62], [x + w * 0.78, base - hh - 12]],
          { rand, fill: "#7a3f47", line: C.ink, width: 2.2, jitter: 1.6, fillAlpha: 0.96 });
        ink.stroke(ctx, [[x, base - hh - 62], [x, base - hh - 84]], { rand, width: 2, color: C.ink, passes: 1, detail: 2 });
        ink.shape(ctx, [[x + 2, base - hh - 84], [x + 26, base - hh - 78], [x + 2, base - hh - 70]],
          { rand, fill: "#b4503f", line: C.ink, width: 1.6, jitter: 1 });
      }
      // 窗户：暖色小灯
      for (let r = 0; r < Math.floor(hh / 44); r++) {
        for (let c = 0; c < Math.max(1, Math.floor(w / 26)); c++) {
          const wx = x - w / 2 + 14 + c * 26;
          const wy = base - hh + 22 + r * 44;
          ink.shape(ctx, ink.rectPts(wx, wy, 8, 12, 3),
            { rand, fill: (r + c) % 3 === 0 ? "#f2c274" : "#2b2733", line: C.ink, width: 1.2, jitter: 0.6, multiply: false, soft: false });
        }
      }
    };
    // 城墙
    ink.shape(ctx, [[420, GROUND], [420, 356], [990, 356], [990, GROUND]],
      { rand, fill: BLK, line: C.ink, width: 2.4, jitter: 1.8, fillAlpha: 0.95 });
    for (let i = 0; i < 22; i++) {
      const bx = 424 + i * 26;
      ink.shape(ctx, ink.rectPts(bx, 342, 17, 16, 1), { rand, fill: BLK, line: C.ink, width: 1.6, jitter: 1 });
    }
    // 主楼（中间最高）+ 中央塔尖
    tower(650, 356, 104, 240, true);
    ink.shape(ctx, [[608, 116], [650, 34], [692, 116]], { rand, fill: "#7a3f47", line: C.ink, width: 2.4, jitter: 1.6, fillAlpha: 0.96 });
    ink.shape(ctx, [[650, 34], [650, 4]], { rand, fill: "#3b3648", line: C.ink, width: 2, jitter: 1 });
    ink.shape(ctx, [[652, 6], [684, 15], [652, 27]], { rand, fill: "#d9a441", line: C.ink, width: 1.8, jitter: 1 });
    // 两侧塔楼（高低错开，别一排齐）
    tower(506, 356, 58, 156, true);
    tower(806, 356, 70, 186, true);
    tower(922, 356, 54, 132, true);
    // 墙体的受光边（黄昏从左边来）
    ink.stroke(ctx, [[566, 356], [566, 452]], { rand, width: 2, color: "#8a7f96", alpha: 0.5, passes: 1, detail: 2 });
    ink.stroke(ctx, [[610, 120], [610, 356]], { rand, width: 1.8, color: "#8a7f96", alpha: 0.4, passes: 1, detail: 2 });

    // 左侧的城墙延伸（压住左边）
    ink.shape(ctx, [[-30, GROUND], [-30, 384], [140, 384], [140, GROUND]], { rand, fill: "#443f52", line: C.ink, width: 2.4, jitter: 1.8, fillAlpha: 0.95 });
    for (let i = 0; i < 8; i++) {
      ink.shape(ctx, ink.rectPts(-26 + i * 23, 370, 15, 16, 1), { rand, fill: "#443f52", line: C.ink, width: 1.6, jitter: 1 });
    }
    tower(36, 384, 56, 122, true);

    // 护城河（在城墙前面，但不挡打斗区中间 → 只留两侧）
    const moat = [[-30, 424], [220, 414], [430, 426], [560, 416], [760, 426], [990, 414], [990, 452], [-30, 452]];
    ink.shape(ctx, moat, { rand, fill: "#3f5a72", line: C.ink, width: 2.4, jitter: 1.8, fillAlpha: 0.62 });
    ctx.save();
    ctx.globalAlpha = 0.45;
    ctx.globalCompositeOperation = "multiply";
    ctx.fillStyle = "#6b6480";
    ctx.fillRect(-30, 424, W + 60, 28);
    ctx.restore();
    for (let i = 0; i < 18; i++) {
      const y = 428 + (i % 6) * 4;
      const x = 20 + rand() * (W - 160);
      ink.stroke(ctx, [[x, y], [x + 40 + rand() * 60, y + (rand() - 0.5) * 3]],
        { rand, width: 1.3, color: "#e8c98a", alpha: 0.3, passes: 1, detail: 2 });
    }
    // 吊桥
    ink.shape(ctx, ink.rectPts(430, 420, 130, 12, 2), { rand, fill: C.brownDark, line: C.ink, width: 2, jitter: 1.2 });
    for (let i = 0; i < 6; i++) {
      ink.stroke(ctx, [[436 + i * 22, 420], [436 + i * 22, 432]], { rand, width: 1.4, color: C.ink, alpha: 0.6, passes: 1, detail: 1 });
    }

    // 地面：石板 + 阴影
    ink.shape(ctx, [[-30, GROUND], [180, GROUND - 3], [420, GROUND + 2], [660, GROUND - 3], [880, GROUND + 1], [990, GROUND - 2], [990, H + 20], [-30, H + 20]],
      { rand, fill: "#8a7a6a", line: C.ink, width: 3, jitter: 1.4, fillAlpha: 0.6 });
    ink.shape(ctx, [[-30, GROUND], [180, GROUND - 3], [420, GROUND + 2], [660, GROUND - 3], [880, GROUND + 1], [990, GROUND - 2], [990, GROUND + 30], [-30, GROUND + 30]],
      { rand, fill: "#a08d78", line: null, stroke: false, fillAlpha: 0.5, blur: 2.4 });
    ink.hatch(ctx, [[-30, GROUND + 6], [990, GROUND + 6], [990, H + 20], [-30, H + 20]],
      { rand, angle: -Math.PI / 4, gap: 10, alpha: 0.26, color: "#2b2733" });
    for (let i = 0; i < 12; i++) {
      const x = 20 + i * 80 + rand() * 30;
      if (x > 130 && x < 830) continue;
      rig.tuft(ctx, { x, y: GROUND + 4, n: 3, h: 10 + rand() * 7, rand, color: "#5c6b4a" });
    }
    rock(ctx, rand, 44, GROUND + 40, 40, 20, "#7d7368");
    rock(ctx, rand, 924, GROUND + 46, 44, 22, "#7d7368");
    // 决战气氛：地面上的火星
    for (let i = 0; i < 22; i++) {
      const x = rand() * W, y = 200 + rand() * 300;
      ctx.save();
      ctx.globalCompositeOperation = "multiply";
      ctx.globalAlpha = 0.3 + rand() * 0.4;
      ctx.fillStyle = "#f2c274";
      ctx.beginPath(); ctx.arc(x, y, 1 + rand() * 1.8, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
    }
    speckle(ctx, rand, 120, 0, 0, W, GROUND - 30, "#3b3648", 0.05);
    paperGrain(ctx, rand, 280, 0.05);
    ctx.restore(); // handWobble
  }

  /* ============================================================
     注册
     ============================================================ */
  const PAINTERS = {
    plains: paintPlains,
    forest: paintForest,
    desert: paintDesert,
    volcano: paintVolcano,
    snow: paintSnow,
    lake: paintLake,
    ruins: paintRuins,
    lostwoods: paintLostwoods,
    sky: paintSky,
    castle: paintCastle,
  };

  /** 把某个地貌画到 ctx 上（ctx 已经缩放到 960x540 逻辑坐标） */
  function paint(ctx, id, seed) {
    const rand = ink.rng((seed || 1) + id.length * 7919);
    (PAINTERS[id] || PAINTERS.plains)(ctx, rand);
  }

  /** 给 UI 用的地貌元信息 */
  const META = {
    plains: { name: "海拉鲁草原", sky: "#a9c8ec", accent: "#7cab6f" },
    forest: { name: "科吉里森林", sky: "#cfe8bb", accent: "#3c5c37" },
    desert: { name: "格鲁德沙漠", sky: "#f6e6bd", accent: "#e6d3a8" },
    volcano: { name: "死亡之山", sky: "#b8634c", accent: "#e2622f" },
    snow: { name: "赫布拉雪山", sky: "#9db8d2", accent: "#dbe7f0" },
    lake: { name: "海利亚湖", sky: "#a4cbe8", accent: "#6ba5c4" },
    ruins: { name: "时之神殿遗迹", sky: "#d9ad74", accent: "#ded2b6" },
    lostwoods: { name: "迷失森林", sky: "#8aa39a", accent: "#2f3f34" },
    sky: { name: "天空浮岛", sky: "#7db8e8", accent: "#8fbc7c" },
    castle: { name: "海拉鲁城堡", sky: "#3f4266", accent: "#3b3648" },
  };

  SKETCH.backgrounds = { paint, META, PAINTERS, W, H, GROUND };
})();
