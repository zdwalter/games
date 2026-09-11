/* ============================================================
   林克 · 侧面骨骼与动作帧
   朝向 +x（向右），要朝左时整体镜像即可
   ============================================================ */
(function () {
  "use strict";
  const SKETCH = (window.SKETCH = window.SKETCH || {});
  const ink = SKETCH.ink;
  const rig = SKETCH.rig;
  const C = ink.PALETTE;
  const { rng, joint, capsulePts, shape, stroke, hatch, ellipsePts } = ink;

  // 身体基准高度（脚底为 0）
  const M = { hip: -44, shoulder: -84, neck: -89, headY: -103, headRx: 12, headRy: 13 };

  const DEFAULT = {
    bob: 0,
    crouch: 0,
    lean: 0,
    headTilt: 0,
    rotate: 0,          // 整体旋转（倒地用）
    armB: [0.2, 0.45],
    armF: [-0.15, -0.4],
    legB: [0.1, 0.0],
    legF: [-0.1, 0.0],
    swordA: 1.0,
    shield: "back",     // back | front | none
    eye: "open",
    capTail: -1.25,     // 帽尾角度（0=向下，负=向后）
  };

  const POSES = {
    idle: {},

    idle2: { bob: -1.5, armB: [0.24, 0.5], armF: [-0.12, -0.34], legB: [0.12, -0.02], legF: [-0.12, 0.02] },

    run1: { bob: -2, lean: 3, legB: [0.62, 0.1], legF: [-0.52, -0.1], armB: [-0.55, -0.2], armF: [0.62, 0.95], swordA: 0.7 },
    run2: { bob: 1, lean: 3, legB: [0.2, -0.5], legF: [-0.1, 0.5], armB: [-0.1, 0.2], armF: [0.1, 0.4], swordA: 1.1 },
    run3: { bob: -2, lean: 3, legB: [-0.52, -0.1], legF: [0.62, 0.1], armB: [0.62, 0.95], armF: [-0.55, -0.2], swordA: 0.7 },
    run4: { bob: 1, lean: 3, legB: [-0.1, 0.5], legF: [0.2, -0.5], armB: [0.1, 0.4], armF: [-0.1, 0.2], swordA: 1.1 },

    jump: { bob: 0, crouch: -2, legB: [0.85, -0.35], legF: [0.55, -0.15], armB: [-0.9, -1.3], armF: [-0.7, -1.1], swordA: -1.6 },
    fall: { bob: 0, legB: [0.35, -0.15], legF: [-0.35, 0.15], armB: [-1.1, -1.6], armF: [0.9, 1.3], swordA: 0.4 },

    // 三连砍：起手 → 横扫 → 上撩 → 劈下
    atk1: { lean: 3, crouch: 2, armB: [-0.7, -1.2], armF: [-1.0, -1.75], swordA: -2.35, legB: [0.3, 0.05], legF: [-0.3, -0.05] },
    atk1b: { lean: 6, crouch: 2, armB: [-0.3, -0.6], armF: [0.9, 1.35], swordA: 1.62, legB: [0.42, 0.06], legF: [-0.42, -0.06] },
    atk2: { lean: 2, crouch: 3, armB: [0.9, 1.4], armF: [1.15, 1.5], swordA: 1.5, legB: [0.36, 0.05], legF: [-0.36, -0.05] },
    atk2b: { lean: -2, crouch: 3, armB: [0.4, 0.8], armF: [-0.5, -1.1], swordA: -1.9, legB: [0.36, 0.05], legF: [-0.36, -0.05] },
    atk3: { lean: 4, crouch: 4, armB: [-0.8, -1.3], armF: [-1.15, -1.9], swordA: -2.5, legB: [0.4, 0.05], legF: [-0.4, -0.05] },
    atk3b: { lean: 8, crouch: 6, armB: [0.5, 0.9], armF: [1.0, 1.5], swordA: 1.05, legB: [0.55, 0.08], legF: [-0.55, -0.08] },

    block: { lean: -3, crouch: 5, armB: [0.5, 0.85], armF: [1.0, 1.35], swordA: -1.2, shield: "front", legB: [0.34, 0.05], legF: [-0.34, -0.05] },
    hurt: { lean: -7, crouch: 2, headTilt: -0.2, armB: [-1.0, -1.5], armF: [-1.2, -1.7], swordA: -1.4, legB: [-0.3, 0.1], legF: [0.36, -0.1], eye: "closed" },
    dead: { rotate: -1.35, crouch: 10, armB: [-1.2, -1.7], armF: [1.2, 1.7], swordA: 0.2, legB: [0.4, 0.2], legF: [-0.4, -0.2], eye: "closed" },
  };

  /* ---------- 画一只林克 ---------- */
  function drawLink(ctx, pose, seed) {
    const P = Object.assign({}, DEFAULT, pose);
    const rand = rng(seed);
    const bob = P.bob;
    const hipY = M.hip + bob + P.crouch;
    const shY = M.shoulder + bob + P.crouch;
    const neckY = M.neck + bob + P.crouch;
    const headY = M.headY + bob + P.crouch;
    const lean = P.lean;

    if (P.rotate) {
      ctx.save();
      ctx.translate(-6, 0);
      ctx.rotate(P.rotate);
      ctx.translate(6, 6);
    }

    const hipX = 0;
    const shX = lean * 0.55;

    // ---- 帽尾（在身后飘） ----
    const capBack = [shX - 8, headY - 4];
    const tailMid = joint(capBack[0], capBack[1], P.capTail, 26);
    const tailEnd = joint(tailMid[0], tailMid[1], P.capTail + 0.35, 20);
    const tailPts = capsulePts(capBack, tailMid, 13, 10, 4).concat(capsulePts(tailMid, tailEnd, 10, 2, 5).slice(1));
    shape(ctx, tailPts, { rand, fill: C.tunic, line: C.ink, width: 2.2, jitter: 1.2 });

    // ---- 盾（背在背后） ----
    if (P.shield === "back") {
      const sp = rig.shield(ctx, { x: shX - 13, y: shY + 12, w: 26, h: 34, fill: C.blue, rand });
      hatch(ctx, sp, { rand, angle: -Math.PI / 4, gap: 5, alpha: 0.22 });
      stroke(ctx, [[sp[1][0] - 1, sp[1][1] + 3], [sp[3][0], sp[3][1] - 3]], { rand, width: 1.8, color: C.red, passes: 1 });
    }

    // ---- 后臂 + 后腿 ----
    rig.limb(ctx, {
      x: shX - 2, y: shY + 2, a1: P.armB[0], l1: 19, a2: P.armB[1], l2: 18,
      w1: 11, w2: 9, w3: 8, fill: C.tunicDark, line: C.ink, rand,
    });
    rig.limb(ctx, {
      x: hipX - 3, y: hipY, a1: P.legB[0], l1: 23, a2: P.legB[1], l2: 22,
      w1: 13, w2: 10, w3: 9, fill: C.tunicDark, line: C.ink, rand,
    });
    // 后脚靴
    const bFoot = joint(joint(hipX - 3, hipY, P.legB[0], 23)[0], joint(hipX - 3, hipY, P.legB[0], 23)[1], P.legB[1], 22);
    shape(ctx, capsulePts([bFoot[0] - 4, bFoot[1] - 4], [bFoot[0] + 7, bFoot[1] - 1], 11, 10, 4), {
      rand, fill: C.brownDark, line: C.ink, width: 2.1, jitter: 0.8,
    });

    // ---- 躯干（束腰外衣） ----
    rig.torso(ctx, {
      x: shX * 0.5, yTop: shY, yBottom: hipY + 6,
      wTop: 24, wBottom: 34, lean: lean, fill: C.tunic, line: C.ink, rand, lw: 2.7,
    });
    // 腰带
    const beltPts = rig.torsoShape || null;
    shape(ctx, [
      [shX * 0.5 - 15, hipY - 8], [shX * 0.5 + 15, hipY - 9],
      [shX * 0.5 + 15, hipY + 2], [shX * 0.5 - 15, hipY + 3],
    ], { rand, fill: C.brown, line: C.ink, width: 2.1, jitter: 0.8 });
    shape(ctx, [
      [shX * 0.5 + 2, hipY - 8], [shX * 0.5 + 10, hipY - 8],
      [shX * 0.5 + 10, hipY + 2], [shX * 0.5 + 2, hipY + 2],
    ], { rand, fill: C.gold, line: C.ink, width: 1.6, jitter: 0.5 });
    // 衣褶
    stroke(ctx, [[shX * 0.5 - 8, shY + 12], [shX * 0.5 - 11, hipY - 4]], { rand, width: 1.5, color: C.ink, alpha: 0.3, passes: 1 });
    stroke(ctx, [[shX * 0.5 + 8, shY + 14], [shX * 0.5 + 12, hipY - 6]], { rand, width: 1.5, color: C.ink, alpha: 0.3, passes: 1 });

    // ---- 前腿 + 靴 ----
    const fk = joint(hipX + 3, hipY, P.legF[0], 23);
    const ff = joint(fk[0], fk[1], P.legF[1], 22);
    rig.limb(ctx, {
      x: hipX + 3, y: hipY, a1: P.legF[0], l1: 23, a2: P.legF[1], l2: 22,
      w1: 14, w2: 11, w3: 9, fill: C.cream, line: C.ink, rand,
    });
    shape(ctx, capsulePts([ff[0] - 5, ff[1] - 4], [ff[0] + 8, ff[1] - 1], 12, 11, 4), {
      rand, fill: C.brown, line: C.ink, width: 2.2, jitter: 0.9,
    });
    stroke(ctx, [[ff[0] - 3, ff[1] - 5], [ff[0] + 6, ff[1] - 4]], { rand, width: 1.6, color: C.ink, alpha: 0.5, passes: 1 });

    // ---- 头 ----
    const headCX = shX + (P.headTilt ? 0 : 0) + 1;
    const headCY = headY;
    // 耳（朝后上方）
    rig.ear(ctx, { x: headCX - 9, y: headCY - 1, len: 15, dir: -1, fill: C.skin, line: C.ink, rand });
    // 脸
    rig.head(ctx, { x: headCX, y: headCY, rx: M.headRx, ry: M.headRy, fill: C.skin, line: C.ink, rand });
    // 刘海
    shape(ctx, [
      [headCX - 11, headCY - 4], [headCX - 7, headCY - 12],
      [headCX + 2, headCY - 14], [headCX + 10, headCY - 9],
      [headCX + 11, headCY - 3], [headCX + 5, headCY - 8],
      [headCX - 1, headCY - 6], [headCX - 6, headCY - 9],
    ], { rand, fill: C.hair, line: C.ink, width: 1.9, jitter: 0.8 });
    // 眼睛（侧面只露一只）
    rig.eye(ctx, {
      x: headCX + 5, y: headCY + 1, w: 7, h: 8,
      closed: P.eye === "closed", color: C.ink, rand,
    });
    // 鼻尖一笔
    stroke(ctx, [[headCX + 11, headCY + 2], [headCX + 12.5, headCY + 5]], { rand, width: 1.8, passes: 1, detail: 1 });
    // 帽子
    rig.cap(ctx, {
      x: headCX - 1, y: headCY - 10, rx: 14, ry: 10, fill: C.tunic, line: C.ink, rand,
      tail: { a: P.capTail, len: 0 }, tailW: 12,
    });

    // ---- 前臂 + 剑 / 前盾 ----
    const fh = rig.limb(ctx, {
      x: shX + 3, y: shY + 3, a1: P.armF[0], l1: 19, a2: P.armF[1], l2: 18,
      w1: 12, w2: 10, w3: 8, fill: C.tunic, line: C.ink, rand,
    });
    // 手
    shape(ctx, ellipsePts(fh.end[0], fh.end[1], 5, 5, 8), { rand, fill: C.skin, line: C.ink, width: 1.8, jitter: 0.6 });

    if (P.shield === "front") {
      const sp = rig.shield(ctx, { x: fh.end[0] + 12, y: fh.end[1] - 6, w: 30, h: 40, fill: C.blue, rand });
      shape(ctx, ellipsePts(fh.end[0] + 12, fh.end[1] - 6, 7, 9, 10), { rand, fill: C.red, line: C.red, width: 1.6, jitter: 0.6 });
      void sp;
    } else {
      rig.sword(ctx, {
        x: fh.end[0] + 2, y: fh.end[1] - 1, a: P.swordA,
        bladeLen: 46, gripLen: 9, rand,
      });
    }

    if (P.rotate) ctx.restore();
    void beltPts;
  }

  /* ---------- 预渲染所有姿势 ---------- */
  const VARIANTS = 3;
  let atlas = null;

  function build() {
    atlas = {};
    let seed = 1;
    for (const name in POSES) {
      const pose = POSES[name];
      // ⚠️ 必须把 boilFrame 混进种子，否则三个 "抖动变体" 会画得一模一样，
      // 手绘动画那种线条重抖的效果就完全不存在了。
      atlas[name] = ink.makeBoiled(170, 150, (c) => drawLink(c, pose, seed + ink.boilFrame * 7919), VARIANTS);
      seed += 977;
    }
    return atlas;
  }

  SKETCH.link = {
    METRICS: M,
    POSES,
    draw: drawLink,
    build,
    get atlas() { return atlas; },
    anim: {
      // 每个动作的帧序列与每帧时长(ms)
      idle: { frames: ["idle", "idle2"], ms: 520 },
      run: { frames: ["run1", "run2", "run3", "run4"], ms: 90 },
      jump: { frames: ["jump"], ms: 999 },
      fall: { frames: ["fall"], ms: 999 },
      attack: { frames: ["atk1", "atk1b"], ms: 95 },   // 起手 → 命中
      attack2: { frames: ["atk2", "atk2b"], ms: 95 },
      attack3: { frames: ["atk3", "atk3b"], ms: 110 },
      block: { frames: ["block"], ms: 999 },
      hurt: { frames: ["hurt"], ms: 999 },
      dead: { frames: ["dead"], ms: 999 },
    },
  };
})();
