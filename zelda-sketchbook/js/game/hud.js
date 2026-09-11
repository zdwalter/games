/* ============================================================
   HUD：心、波次、分数、道具槽、连击、飘字
   全部手绘，画在 canvas 上，跟着画面一起缩放
   ============================================================ */
(function () {
  "use strict";
  const SKETCH = (window.SKETCH = window.SKETCH || {});
  const ink = SKETCH.ink;
  const C = ink.PALETTE;

  /* 手绘爱心 */
  function heartPts(cx, cy, s) {
    const pts = [];
    const n = 22;
    for (let i = 0; i < n; i++) {
      const t = (i / n) * Math.PI * 2;
      const x = 16 * Math.pow(Math.sin(t), 3);
      const y = -(13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t));
      pts.push([cx + (x * s) / 16, cy + (y * s) / 16]);
    }
    return pts;
  }

  function heart(ctx, x, y, s, fill, rand) {
    const pts = heartPts(x, y, s);
    ink.shape(ctx, pts, {
      rand, fill: fill || "#b4503f", line: C.ink,
      width: 2.2, jitter: 0.9, soft: false, multiply: false,
    });
  }

  function panel(ctx, x, y, w, h, rand, alpha) {
    ink.shape(ctx, ink.rectPts(x, y, w, h, 8), {
      rand, fill: "#f7f0de", line: C.ink, width: 2.4, jitter: 1.2,
      fillAlpha: alpha == null ? 0.82 : alpha, multiply: false,
    });
  }

  /** 关卡横幅 / Boss 血条 / 过关提示 */
  function drawLevelUI(ctx, world, t, W) {
    const rand = ink.rng(8080);
    const S = SKETCH.world.STATE;

    /* ---- 关卡开场横幅 ---- */
    if (world.state === S.INTRO) {
      const k = Math.min(1, world.stateT / 0.45);
      const out = world.stateT > 1.7 ? Math.max(0, 1 - (world.stateT - 1.7) / 0.3) : 1;
      ctx.save();
      ctx.globalAlpha = k * out;
      ctx.textAlign = "center";
      ctx.fillStyle = C.ink;
      ctx.font = '700 44px "Ma Shan Zheng", "PingFang SC", serif';
      ctx.fillText("第 " + world.level.id + " 关", W / 2, 214);
      ctx.font = '700 38px "Ma Shan Zheng", "PingFang SC", serif';
      ctx.fillText(world.level.name, W / 2, 262);
      ctx.font = '600 15px "Gaegu", "PingFang SC", sans-serif';
      ctx.fillStyle = C.inkSoft;
      ctx.fillText(world.level.en, W / 2, 288);
      ctx.restore();
    }

    /* ---- Boss 出场警告 ---- */
    if (world.state === S.BOSSWARN) {
      const blink = Math.sin(world.stateT * 12) > 0 ? 1 : 0.45;
      ctx.save();
      ctx.globalAlpha = blink;
      ctx.textAlign = "center";
      ctx.fillStyle = C.red;
      ctx.font = '700 40px "Ma Shan Zheng", "PingFang SC", serif';
      ctx.fillText(world.level.bossName || "BOSS", W / 2, 250);
      ctx.font = '600 15px "Gaegu", "PingFang SC", sans-serif';
      ctx.fillStyle = C.inkSoft;
      ctx.fillText("来了", W / 2, 278);
      ctx.restore();
    }

    /* ---- 过关 ---- */
    if (world.state === S.LEVELCLEAR) {
      const k = Math.min(1, world.stateT / 0.4);
      ctx.save();
      ctx.globalAlpha = k;
      ctx.textAlign = "center";
      ctx.fillStyle = C.ink;
      ctx.font = '700 42px "Ma Shan Zheng", "PingFang SC", serif';
      ctx.fillText("第 " + world.level.id + " 关 通过", W / 2, 236);
      ctx.font = '600 16px "Gaegu", "PingFang SC", sans-serif';
      ctx.fillStyle = C.inkSoft;
      if (world.levelIndex + 1 < world.levelCount) {
        ctx.fillText("下一关 · " + SKETCH.levels.get(world.levelIndex + 1).name, W / 2, 266);
      } else {
        ctx.fillText("全部十关都打完了", W / 2, 266);
      }
      ctx.restore();
    }

    /* ---- Boss 血条 ---- */
    const boss = world.boss;
    if (boss && !boss.dead) {
      const bw = 560, bx = (W - bw) / 2, by = 74;
      panel(ctx, bx - 8, by - 20, bw + 16, 44, rand, 0.82);
      ctx.save();
      ctx.textAlign = "left";
      ctx.fillStyle = C.ink;
      ctx.font = '600 14px "Gaegu", "PingFang SC", sans-serif';
      ctx.fillText(boss.def.name || "BOSS", bx + 2, by - 5);
      ctx.textAlign = "right";
      ctx.fillStyle = C.inkFaint || "#8a7e70";
      ctx.fillText(Math.ceil(boss.hp) + " / " + boss.maxHp, bx + bw - 2, by - 5);
      ctx.restore();
      // 底槽
      ink.shape(ctx, ink.rectPts(bx, by, bw, 13, 5), {
        rand, fill: "#efe3c6", line: C.ink, width: 2, jitter: 0.8, multiply: false, fillAlpha: 0.9,
      });
      const fw = (bw - 4) * Math.max(0, boss.hp / boss.maxHp);
      if (fw > 2) {
        ink.shape(ctx, ink.rectPts(bx + 2, by + 2, fw, 9, 4), {
          rand, fill: boss.barColor || C.red, line: boss.barColor || C.red,
          width: 0, jitter: 0.7, multiply: false, fillAlpha: 0.95,
        });
      }
      ink.hatch(ctx, ink.rectPts(bx + 2, by + 2, fw, 9, 4), {
        rand, angle: -Math.PI / 4, gap: 7, alpha: 0.18,
      });
    }
  }

  function draw(ctx, world, t, brain) {
    const rand = ink.rng(4242);
    const W = world.W;

    /* ---- 左上：心 ---- */
    const hp = world.player ? world.player.hp : 0;
    const maxHp = world.player ? world.player.maxHp : 100;
    const hearts = Math.ceil(maxHp / 20);
    // 上限涨到 235 后有 12 颗心，间距和大小都要跟着收，否则会顶到右边的分数面板
    const hgap = hearts > 10 ? 21 : hearts > 8 ? 23 : 26;
    const hsize = hearts > 10 ? 10 : 12;
    panel(ctx, 16, 14, 24 + hearts * hgap, 40, rand, 0.72);
    for (let i = 0; i < hearts; i++) {
      const v = Math.max(0, Math.min(20, hp - i * 20));
      const x = 16 + hgap * 0.92 + i * hgap, y = 34;
      heart(ctx, x, y, hsize, v >= 20 ? "#b4503f" : v > 0 ? "#c98a80" : "#ded2b6", ink.rng(i * 31 + 7));
      if (v > 0 && v < 20) {
        // 半颗：用纸色斜切一下
        ctx.save();
        ctx.globalAlpha = 0.55;
        ctx.fillStyle = "#f7f0de";
        ctx.beginPath();
        ctx.moveTo(x, y - hsize);
        ctx.lineTo(x + hsize, y + hsize);
        ctx.lineTo(x - hsize, y + hsize);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }
    }

    /* ---- 右上：关卡 / 波次 / 分数 ---- */
    panel(ctx, W - 268, 14, 252, 40, rand, 0.72);
    ctx.save();
    ctx.fillStyle = C.ink;
    ctx.font = '600 15px "Gaegu", "PingFang SC", sans-serif';
    ctx.textAlign = "left";
    const lv = world.level || { id: 1 };
    ctx.fillText("第 " + lv.id + " 关", W - 254, 40);
    // 波次圆点：小怪波用空/实心点，Boss 波用三角
    const total = world.totalWaves;
    for (let i = 0; i < total; i++) {
      const cx = W - 178 + i * 15;
      const done = i < world.waveIndex || (i < world.waveIndex + 1 && world.state === "waveclear");
      const isBoss = i === total - 1;
      const cur = i === Math.min(world.waveIndex, total - 1);
      ctx.save();
      ctx.globalAlpha = cur ? 1 : done ? 0.75 : 0.35;
      ctx.fillStyle = isBoss ? C.red : done ? C.ink : "#f7f0de";
      if (isBoss) {
        ctx.beginPath();
        ctx.moveTo(cx, 27);
        ctx.lineTo(cx + 6, 38);
        ctx.lineTo(cx - 6, 38);
        ctx.closePath();
        ctx.fill();
      } else {
        ctx.beginPath();
        ctx.arc(cx, 32, 4.6, 0, Math.PI * 2);
        ctx.fill();
        if (!done) { ctx.strokeStyle = C.ink; ctx.lineWidth = 1.6; ctx.stroke(); }
      }
      ctx.restore();
    }
    ctx.textAlign = "right";
    ctx.fillStyle = C.ink;
    ctx.font = '600 17px "Gaegu", "PingFang SC", sans-serif';
    ctx.fillText(String(world.score).padStart(5, "0"), W - 26, 41);
    ctx.restore();

    /* ---- 左下：道具槽 ---- */
    const p = world.player;
    if (p) {
      panel(ctx, 16, 462, 214, 62, rand, 0.72);
      if (p.item) {
        const def = SKETCH.items.DEFS[p.item];
        SKETCH.items.drawIcon(ctx, p.item, 46, 493, 1.05);
        ctx.save();
        ctx.fillStyle = C.ink;
        ctx.font = '600 16px "Gaegu", "PingFang SC", sans-serif';
        ctx.fillText(def.name, 76, 490);
        ctx.fillStyle = "#8a7e70";
        ctx.font = '11px "Gaegu", "PingFang SC", sans-serif';
        ctx.fillText(def.hint, 76, 508);
        ctx.restore();
      } else {
        ctx.save();
        ctx.fillStyle = "#8a7e70";
        ctx.font = '11px "Gaegu", "PingFang SC", sans-serif';
        ctx.fillText("道具槽", 30, 486);
        ctx.font = '13px "Gaegu", "PingFang SC", sans-serif';
        ctx.fillStyle = C.inkSoft;
        ctx.fillText("打怪会掉落", 30, 508);
        ctx.restore();
      }
    }

    /* ---- AI 接管标记 ---- */
    if (brain) {
      const label = "AI 接管中 · " + (brain.profile ? brain.profile.label : "");
      ctx.save();
      ctx.font = '600 14px "Gaegu", "PingFang SC", sans-serif';
      const tw = ctx.measureText(label).width;
      panel(ctx, 16, 62, tw + 26, 30, ink.rng(777), 0.8);
      ctx.fillStyle = "#b3812a";
      ctx.textAlign = "left";
      ctx.fillText(label, 28, 82);
      ctx.restore();
    }

    /* ---- 连击 ---- */
    if (world.combo > 1 && world.comboT > 0) {
      const k = Math.min(1, world.comboT / 0.5);
      ctx.save();
      ctx.globalAlpha = k;
      ctx.textAlign = "center";
      ctx.fillStyle = C.red;
      ctx.font = '700 34px "Gaegu", "PingFang SC", sans-serif';
      ctx.fillText(world.combo + " 连击", W / 2, 92);
      ctx.restore();
    }

    /* ---- 慢动作提示 ---- */
    if (world.slowT > 0) {
      ctx.save();
      ctx.globalAlpha = 0.7 + Math.sin(t * 8) * 0.2;
      ctx.textAlign = "center";
      ctx.fillStyle = C.blue;
      ctx.font = '600 16px "Gaegu", "PingFang SC", sans-serif';
      ctx.fillText("♪ 时间变慢中…", W / 2, 126);
      ctx.restore();
    }

    /* ---- 飘字 ---- */
    world.toasts.forEach((tt, i) => {
      const a = Math.min(1, tt.t * 1.6);
      ctx.save();
      ctx.globalAlpha = a;
      ctx.textAlign = "center";
      ctx.fillStyle = C.ink;
      ctx.font = '600 22px "Gaegu", "PingFang SC", sans-serif';
      ctx.fillText(tt.text, W / 2, 176 + i * 30);
      ctx.restore();
    });

    /* ---- 波次间隙 ---- */
    if (world.state === "waveclear") {
      const isLast = world.waveIndex + 1 >= world.waveCount;
      ctx.save();
      ctx.globalAlpha = Math.min(1, world.stateT * 2) * 0.9;
      ctx.textAlign = "center";
      ctx.fillStyle = C.ink;
      ctx.font = '700 30px "Gaegu", "PingFang SC", sans-serif';
      ctx.fillText("这一波清完了", W / 2, 250);
      ctx.font = '600 17px "Gaegu", "PingFang SC", sans-serif';
      ctx.fillStyle = isLast ? C.red : C.inkSoft;
      ctx.fillText(isLast ? "Boss 要来了" : "喘口气，下一波马上来", W / 2, 280);
      ctx.restore();
    }

    drawLevelUI(ctx, world, t, W);
  }

  SKETCH.hud = { draw, heart, drawLevelUI };
})();
