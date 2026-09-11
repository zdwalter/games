/* ============================================================
   纸上对决 · 手绘渲染引擎
   把站点里 SVG 的那套笔法（抖线 + 重描 + 水彩 + 排线）搬到 canvas 上。
   游戏里的角色都是「骨骼 + 姿势」程序化画出来的，不是位图精灵。
   ============================================================ */
(function () {
  "use strict";

  const SKETCH = (window.SKETCH = window.SKETCH || {});

  /* ---------- 可复现的随机数 ---------- */
  function rng(seed) {
    let t = (seed >>> 0) || 1;
    return function () {
      t += 0x6d2b79f5;
      let r = Math.imul(t ^ (t >>> 15), 1 | t);
      r ^= r + Math.imul(r ^ (r >>> 7), 61 | r);
      return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
    };
  }

  /* ---------- 颜色 ---------- */
  const INK = "#241f1a";
  const PALETTE = {
    paper: "#f7f0de",
    ink: INK,
    inkSoft: "#574e45",
    skin: "#eec6a2",
    hair: "#e2c06a",
    tunic: "#6d9f68",
    tunicDark: "#55815a",
    brown: "#8a5f3f",
    brownDark: "#6f4a30",
    blue: "#4a7aa6",
    red: "#b4503f",
    cream: "#efe3c6",
    gold: "#d9a441",
    violet: "#7a5b96",
    stone: "#ded2b6",
    stoneDark: "#c2b393",
    hill: "#7cab6f",
    hillDark: "#5d8a58",
    mountain: "#9b8fa0",
    smoke: "#cfc7bb",
    dune: "#e6d3a8",
    greenGloom: "#5f7a52",
  };

  /* ============================================================
     几何小工具
     ============================================================ */

  // 从 (x,y) 出发，沿角度 a 前进 len。a=0 表示向下，正方向转向 +x
  function joint(x, y, a, len) {
    return [x + Math.sin(a) * len, y + Math.cos(a) * len];
  }

  // 胶囊形（带圆头）的多边形，用来画四肢和兵器
  function capsulePts(p0, p1, w0, w1, capSegs) {
    capSegs = capSegs || 5;
    const dx = p1[0] - p0[0];
    const dy = p1[1] - p0[1];
    const len = Math.hypot(dx, dy) || 1;
    const ux = dx / len, uy = dy / len;
    const nx = -uy, ny = ux;
    const pts = [];
    // 起点圆头
    const a0 = Math.atan2(ny, nx);
    for (let i = 0; i <= capSegs; i++) {
      const a = a0 + Math.PI * (i / capSegs);
      pts.push([p0[0] + Math.cos(a) * (w0 / 2), p0[1] + Math.sin(a) * (w0 / 2)]);
    }
    // 终点圆头
    const a1 = a0 - Math.PI;
    for (let i = 0; i <= capSegs; i++) {
      const a = a1 + Math.PI * (i / capSegs);
      pts.push([p1[0] + Math.cos(a) * (w1 / 2), p1[1] + Math.sin(a) * (w1 / 2)]);
    }
    return pts;
  }

  function ellipsePts(cx, cy, rx, ry, segs) {
    segs = segs || 18;
    const pts = [];
    for (let i = 0; i < segs; i++) {
      const a = (i / segs) * Math.PI * 2;
      pts.push([cx + Math.cos(a) * rx, cy + Math.sin(a) * ry]);
    }
    return pts;
  }

  function rectPts(x, y, w, h, r) {
    r = r || 0;
    if (!r) return [[x, y], [x + w, y], [x + w, y + h], [x, y + h]];
    return [
      [x + r, y], [x + w - r, y], [x + w, y + r], [x + w, y + h - r],
      [x + w - r, y + h], [x + r, y + h], [x, y + h - r], [x, y + r],
    ];
  }

  // 沿多边形采样，用于给填充加抖动
  function jitterPts(pts, rand, amount, closed) {
    return pts.map((p) => [p[0] + (rand() - 0.5) * amount, p[1] + (rand() - 0.5) * amount]);
  }

  // 把折线细分一下，抖起来才顺滑
  function subdivide(pts, steps, closed) {
    if (steps <= 1) return pts.slice();
    const out = [];
    const n = pts.length;
    const last = closed ? n : n - 1;
    for (let i = 0; i < last; i++) {
      const a = pts[i];
      const b = pts[(i + 1) % n];
      for (let s = 0; s < steps; s++) {
        const t = s / steps;
        out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
      }
    }
    if (!closed) out.push(pts[n - 1]);
    return out;
  }

  /* ============================================================
     笔触
     ============================================================ */

  /**
   * 墨线：抖动的折线，默认描两遍（主笔 + 淡一点的复描）
   */
  function stroke(ctx, pts, o) {
    o = o || {};
    const rand = o.rand || Math.random;
    const closed = !!o.closed;
    const width = o.width == null ? 2.4 : o.width;
    const color = o.color || INK;
    const jitter = o.jitter == null ? 1.1 : o.jitter;
    const passes = o.passes == null ? 2 : o.passes;
    const alpha = o.alpha == null ? 1 : o.alpha;
    const detail = o.detail == null ? 3 : o.detail;

    const base = subdivide(pts, detail, closed);
    ctx.lineCap = "round";
    ctx.lineJoin = "round";

    for (let p = 0; p < passes; p++) {
      const amp = jitter * (p === 0 ? 1 : 1.5);
      const off = p === 0 ? 0 : (rand() - 0.5) * width * 0.9;
      ctx.beginPath();
      for (let i = 0; i < base.length; i++) {
        const x = base[i][0] + (rand() - 0.5) * amp + off;
        const y = base[i][1] + (rand() - 0.5) * amp + off;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      if (closed) ctx.closePath();
      ctx.globalAlpha = alpha * (p === 0 ? 1 : 0.42);
      ctx.strokeStyle = color;
      ctx.lineWidth = p === 0 ? width : width * 0.62;
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }

  /**
   * 铺色 + 上墨：先用水彩方式填，再描边。
   * soft=true 时用模糊模拟水彩在纸上渗开。
   */
  function shape(ctx, pts, o) {
    o = o || {};
    const rand = o.rand || Math.random;
    const closed = o.closed !== false;
    if (o.fill) {
      const inset = o.inset == null ? 1.2 : o.inset;
      const cx = pts.reduce((s, p) => s + p[0], 0) / pts.length;
      const cy = pts.reduce((s, p) => s + p[1], 0) / pts.length;
      const fp = jitterPts(
        pts.map((p) => [p[0] + (cx - p[0]) * 0.012 * inset, p[1] + (cy - p[1]) * 0.012 * inset]),
        rand,
        o.wobble == null ? 2.2 : o.wobble,
        closed
      );
      ctx.save();
      if (o.soft !== false) ctx.filter = `blur(${o.blur == null ? 1.4 : o.blur}px)`;
      if (o.multiply !== false) ctx.globalCompositeOperation = "multiply";
      ctx.globalAlpha = o.fillAlpha == null ? 0.92 : o.fillAlpha;
      ctx.fillStyle = o.fill;
      ctx.beginPath();
      fp.forEach((p, i) => (i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1])));
      if (closed) ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
    if (o.stroke !== false) {
      stroke(ctx, pts, {
        rand: o.rand,
        closed,
        width: o.width,
        color: o.line || o.color || INK,
        jitter: o.jitter,
        passes: o.passes,
        alpha: o.lineAlpha,
        detail: o.detail,
      });
    }
  }

  /** 铅笔排线：用 45° 或 -45° 的斜线做阴影 */
  function hatch(ctx, pts, o) {
    o = o || {};
    const rand = o.rand || Math.random;
    const angle = o.angle == null ? Math.PI / 4 : o.angle;
    const gap = o.gap || 6;
    const color = o.color || "#574e45";
    const alpha = o.alpha == null ? 0.5 : o.alpha;

    const xs = pts.map((p) => p[0]);
    const ys = pts.map((p) => p[1]);
    const minX = Math.min(...xs), maxX = Math.max(...xs);
    const minY = Math.min(...ys), maxY = Math.max(...ys);
    const cx = (minX + maxX) / 2, cy = (minY + maxY) / 2;
    const diag = Math.hypot(maxX - minX, maxY - minY);
    const dirX = Math.cos(angle), dirY = Math.sin(angle);
    const nX = -dirY, nY = dirX;

    ctx.save();
    ctx.beginPath();
    pts.forEach((p, i) => (i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1])));
    ctx.closePath();
    ctx.clip();
    ctx.strokeStyle = color;
    ctx.globalAlpha = alpha;
    ctx.lineWidth = o.lineWidth || 1.1;
    ctx.lineCap = "round";
    const count = Math.ceil(diag / gap);
    for (let i = -count; i <= count; i++) {
      const ox = cx + nX * i * gap;
      const oy = cy + nY * i * gap;
      const wob = (rand() - 0.5) * 1.5;
      ctx.beginPath();
      ctx.moveTo(ox - dirX * diag + wob, oy - dirY * diag + wob);
      ctx.lineTo(ox + dirX * diag - wob, oy + dirY * diag - wob);
      ctx.stroke();
    }
    ctx.restore();
    ctx.globalAlpha = 1;
  }

  /* ============================================================
     动画 boil：手绘动画每 1/8 秒重抖一次线，画面就"活"了
     ============================================================ */
  let boilFrame = 0;
  let boilClock = 0;
  const BOIL_MS = 125;

  function tickBoil(dt) {
    boilClock += dt;
    if (boilClock >= BOIL_MS) {
      boilClock -= BOIL_MS;
      boilFrame = (boilFrame + 1) % 4;
    }
  }

  function boilSeed(id, extra) {
    return (Math.imul(id | 0, 2654435761) ^ Math.imul(boilFrame + 1, 40503) ^ ((extra | 0) * 2246822519)) >>> 0;
  }

  /* ============================================================
     离屏缓存：每个姿势 × 每个 boil 帧预渲染一次，之后直接 blit
     ============================================================ */
  function makeSprite(w, h, drawFn) {
    const cv = document.createElement("canvas");
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    cv.width = Math.ceil(w * dpr);
    cv.height = Math.ceil(h * dpr);
    const c = cv.getContext("2d");
    c.scale(dpr, dpr);
    c.translate(w / 2, h); // 原点放在脚底中心
    drawFn(c);
    return { canvas: cv, w, h, dpr };
  }

  /** 带 boil 变体的精灵：{frames:[sprite,...], w, h} */
  function makeBoiled(w, h, drawFn, variants) {
    variants = variants || 3;
    const frames = [];
    for (let v = 0; v < variants; v++) {
      boilFrame = v; // 让每一版抖动不同
      frames.push(makeSprite(w, h, drawFn));
    }
    boilFrame = 0;
    return { frames, w, h };
  }

  SKETCH.ink = {
    rng, joint, capsulePts, ellipsePts, rectPts, jitterPts, subdivide,
    stroke, shape, hatch,
    tickBoil, boilSeed, makeSprite, makeBoiled,
    get boilFrame() { return boilFrame; },
    set boilFrame(v) { boilFrame = v; },
    INK, PALETTE,
  };
})();
