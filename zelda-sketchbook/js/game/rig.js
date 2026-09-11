/* ============================================================
   骨骼绘制小工具：肢体、躯干、头、兵器
   角色 = 一堆关节角度的组合，姿势就是一组数字
   ============================================================ */
(function () {
  "use strict";
  const SKETCH = (window.SKETCH = window.SKETCH || {});
  const ink = SKETCH.ink;
  const { joint, capsulePts, shape, stroke, hatch, ellipsePts, rng } = ink;

  /**
   * 两段肢体（大腿+小腿 / 上臂+前臂）
   * a1/a2 是绝对角度（0 = 向下，正 = 转向 +x）
   */
  function limb(ctx, o) {
    const rand = o.rand;
    const knee = joint(o.x, o.y, o.a1, o.l1);
    const end = joint(knee[0], knee[1], o.a2, o.l2);
    const w1 = o.w1, w2 = o.w2, w3 = o.w3;
    shape(ctx, capsulePts([o.x, o.y], knee, w1, w2), {
      rand, fill: o.fill, line: o.line, width: o.lw == null ? 2.1 : o.lw, jitter: 0.8,
    });
    shape(ctx, capsulePts(knee, end, w2, w3), {
      rand, fill: o.fill, line: o.line, width: o.lw == null ? 2.1 : o.lw, jitter: 0.8,
    });
    // 关节处补一笔，手绘感
    if (o.jointDot !== false) {
      stroke(ctx, ellipsePts(knee[0], knee[1], w2 * 0.34, w2 * 0.34, 8), {
        rand, closed: true, width: 1.6, color: o.line || ink.INK, alpha: 0.55,
      });
    }
    return { mid: knee, end };
  }

  /** 躯干：一个上窄下宽的梯形 */
  function torso(ctx, o) {
    const rand = o.rand;
    const halfB = o.wBottom / 2, halfT = o.wTop / 2;
    const b = o.lean || 0; // 前倾
    const pts = [
      [o.x - halfT + b * 0.4, o.yTop],
      [o.x + halfT + b * 0.4, o.yTop],
      [o.x + halfB, o.yBottom],
      [o.x - halfB, o.yBottom],
    ];
    shape(ctx, pts, { rand, fill: o.fill, line: o.line, width: o.lw == null ? 2.6 : o.lw, jitter: 1.1 });
    return pts;
  }

  /** 椭圆头 */
  function head(ctx, o) {
    const rand = o.rand;
    const pts = ellipsePts(o.x, o.y, o.rx, o.ry, 16);
    shape(ctx, pts, { rand, fill: o.fill, line: o.line, width: o.lw == null ? 2.6 : o.lw, jitter: 1.0 });
    return pts;
  }

  /** 剑：从握把点沿角度画出去 */
  function sword(ctx, o) {
    const rand = o.rand;
    const grip = [o.x, o.y];
    const guardC = joint(grip[0], grip[1], o.a, o.gripLen == null ? 9 : o.gripLen);
    const tip = joint(guardC[0], guardC[1], o.a, o.bladeLen == null ? 46 : o.bladeLen);
    // 握把
    shape(ctx, capsulePts(grip, guardC, 5.5, 5, 3), { rand, fill: o.gripFill || "#7a5b96", width: 1.8 });
    // 护手（垂直于剑身）
    const pa = o.a + Math.PI / 2;
    const g1 = joint(guardC[0], guardC[1], pa, 9);
    const g2 = joint(guardC[0], guardC[1], pa + Math.PI, 9);
    shape(ctx, capsulePts(g1, g2, 4, 4, 3), { rand, fill: o.guardFill || "#d9a441", width: 1.8 });
    // 剑刃
    shape(ctx, capsulePts(guardC, tip, 8.5, 1.5, 6), { rand, fill: o.bladeFill || "#f2ecdc", width: 2.2 });
    return { tip, grip, guardC };
  }

  /** 盾：一块圆角梯形 */
  function shield(ctx, o) {
    const rand = o.rand;
    const w = o.w / 2, h = o.h;
    const pts = [
      [o.x - w, o.y - h * 0.5],
      [o.x + w, o.y - h * 0.44],
      [o.x + w * 0.62, o.y + h * 0.34],
      [o.x, o.y + h * 0.62],
      [o.x - w * 0.62, o.y + h * 0.34],
    ];
    shape(ctx, pts, { rand, fill: o.fill || "#4a7aa6", line: o.line, width: 2.4, jitter: 1.0 });
    return pts;
  }

  /** 帽子：一顶软帽 + 向后飘的帽尾 */
  function cap(ctx, o) {
    const rand = o.rand;
    const { x, y, rx, ry, tail } = o;
    const pts = [
      [x - rx, y + ry * 0.3],
      [x - rx * 0.7, y - ry * 0.75],
      [x, y - ry],
      [x + rx * 0.6, y - ry * 0.8],
      [x + rx, y + ry * 0.2],
      [x + rx * 0.3, y + ry * 0.55],
      [x - rx * 0.4, y + ry * 0.55],
    ];
    shape(ctx, pts, { rand, fill: o.fill || "#6d9f68", line: o.line, width: 2.4, jitter: 1.1 });
    if (tail) {
      // tail: {a, len, w} 从帽子后缘甩出去
      const root = [x - rx * 0.75, y - ry * 0.1];
      const mid = joint(root[0], root[1], tail.a, tail.len * 0.55);
      const end = joint(mid[0], mid[1], tail.a2 == null ? tail.a : tail.a2, tail.len * 0.5);
      const tp = capsulePts(root, mid, o.tailW || 15, (o.tailW || 15) * 0.8, 4)
        .concat(capsulePts(mid, end, (o.tailW || 15) * 0.8, 2, 5).slice(1));
      shape(ctx, tp, { rand, fill: o.fill || "#6d9f68", line: o.line, width: 2.2, jitter: 1.0 });
    }
  }

  /** 尖耳朵 */
  function ear(ctx, o) {
    const rand = o.rand;
    const pts = [
      [o.x, o.y - 5],
      [o.x + o.dir * o.len * 0.55, o.y - o.len * 0.62],
      [o.x + o.dir * o.len, o.y - o.len * 0.95],
      [o.x + o.dir * o.len * 0.5, o.y - o.len * 0.1],
    ];
    shape(ctx, pts, { rand, fill: o.fill, line: o.line, width: 2.0, jitter: 0.7 });
  }

  /** 眼睛（侧面：一只眼 + 一点高光） */
  function eye(ctx, o) {
    const rand = o.rand;
    if (o.closed) {
      stroke(ctx, [[o.x - 4, o.y], [o.x, o.y + 1.6], [o.x + 4, o.y - 0.6]], {
        rand, width: 2.2, color: o.color || ink.INK, passes: 1, detail: 2,
      });
      return;
    }
    const pts = [
      [o.x - o.w / 2, o.y],
      [o.x - o.w * 0.2, o.y - o.h / 2],
      [o.x + o.w * 0.32, o.y - o.h * 0.28],
      [o.x + o.w / 2, o.y + o.h * 0.08],
      [o.x + o.w * 0.1, o.y + o.h / 2],
      [o.x - o.w * 0.35, o.y + o.h * 0.32],
    ];
    shape(ctx, pts, { rand, fill: o.color || ink.INK, line: o.color || ink.INK, width: 1.6, jitter: 0.5, soft: false });
    if (o.glint !== false) {
      ctx.save();
      ctx.fillStyle = "#f7f0de";
      ctx.beginPath();
      ctx.arc(o.x + o.w * 0.1, o.y - o.h * 0.16, Math.max(1.2, o.w * 0.09), 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  /** 一小丛草 / 地面碎笔触 */
  function tuft(ctx, o) {
    const rand = o.rand;
    const n = o.n || 3;
    for (let i = 0; i < n; i++) {
      const x = o.x + (i - (n - 1) / 2) * 5 + (rand() - 0.5) * 2;
      const h = (o.h || 10) * (0.7 + rand() * 0.6);
      stroke(ctx, [[x, o.y], [x + (rand() - 0.5) * 6, o.y - h]], {
        rand, width: 1.8, color: o.color || "#5d8a58", passes: 1, detail: 1,
      });
    }
  }

  SKETCH.rig = { limb, torso, head, sword, shield, cap, ear, eye, tuft };
})();
