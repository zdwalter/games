/* ============================================================
   道具：图鉴里的那几样，在战斗里真的能用
   炸弹 / 弓箭 / 回旋镖 / 红药水 / 时之笛 / 卢比
   ============================================================ */
(function () {
  "use strict";
  const SKETCH = (window.SKETCH = window.SKETCH || {});
  const ink = SKETCH.ink;
  const C = ink.PALETTE;
  const { shape, stroke, ellipsePts, capsulePts } = ink;

  const DEFS = {
    bomb: { name: "炸弹", latin: "Bomb", tint: "#8a5f3f", hint: "K 投掷 · 1.2 秒后炸" },
    bow: { name: "弓箭", latin: "Bow", tint: "#8a5f3f", hint: "K 射出 · 三连箭" },
    boomerang: { name: "回旋镖", latin: "Boomerang", tint: "#8a5f3f", hint: "K 投掷 · 会飞回来" },
    potion: { name: "红药水", latin: "Potion", tint: "#b4503f", hint: "K 饮用 · 回血 45" },
    ocarina: { name: "时之笛", latin: "Ocarina", tint: "#4a7aa6", hint: "K 吹奏 · 时间变慢" },
    rupee: { name: "卢比", latin: "Rupee", tint: "#4a7aa6", hint: "K 收起 · 加分" },
  };

  const DROPS = ["bomb", "bow", "boomerang", "potion", "ocarina", "rupee"];

  /** 掉落权重：血量低时更容易掉药水 */
  function rollDrop(player) {
    const low = player.hp / player.maxHp < 0.45;
    const w = { potion: low ? 34 : 14, bomb: 20, bow: 16, boomerang: 16, ocarina: 10, rupee: 24 };
    let total = 0;
    for (const k in w) total += w[k];
    let r = Math.random() * total;
    for (const k in w) {
      r -= w[k];
      if (r <= 0) return k;
    }
    return "rupee";
  }

  /* ============================================================
     图标（手绘小图，和站内图鉴一个笔法）
     ============================================================ */
  function drawIcon(ctx, type, x, y, s) {
    s = s || 1;
    const rand = ink.rng(type.length * 7919 + 13 + ink.boilFrame * 3571);
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(s, s);
    switch (type) {
      case "bomb": {
        shape(ctx, ellipsePts(0, 2, 11, 11, 12), { rand, fill: "#5b5148", line: C.ink, width: 2.2, jitter: 0.9 });
        stroke(ctx, [[3, -8], [8, -14], [12, -11]], { rand, width: 2.2, detail: 2 });
        shape(ctx, [[10, -16], [15, -18], [14, -12]], { rand, fill: C.gold, line: C.ink, width: 1.4, jitter: 0.5 });
        shape(ctx, ellipsePts(-4, -2, 3.2, 2.4, 8), { rand, fill: "#efe3c6", line: "#efe3c6", width: 0, jitter: 0.4, soft: false, fillAlpha: 0.7 });
        break;
      }
      case "bow": {
        stroke(ctx, [[-8, -14], [-13, -4], [-13, 4], [-8, 14]], { rand, width: 3, detail: 3 });
        stroke(ctx, [[-8, -14], [2, 0], [-8, 14]], { rand, width: 1.4, detail: 2, color: "#574e45" });
        stroke(ctx, [[-14, 0], [12, 0]], { rand, width: 1.8, detail: 2 });
        shape(ctx, [[12, -3.5], [18, 0], [12, 3.5]], { rand, fill: C.stoneDark, line: C.ink, width: 1.4, jitter: 0.5 });
        break;
      }
      case "boomerang": {
        shape(ctx, [[-11, 9], [-13, 2], [-3, -10], [2, -12], [6, -8], [-3, 1], [-5, 8], [-8, 11]], {
          rand, fill: C.brown, line: C.ink, width: 2.2, jitter: 1,
        });
        stroke(ctx, [[-2, -6], [-1, 2]], { rand, width: 1.4, detail: 1, alpha: 0.6 });
        break;
      }
      case "potion": {
        shape(ctx, [[-4, -12], [4, -12], [4, -5], [9, 3], [9, 9], [5, 13], [-5, 13], [-9, 9], [-9, 3], [-4, -5]], {
          rand, fill: "#efe3c6", line: C.ink, width: 2.2, jitter: 1,
        });
        shape(ctx, [[-8, 2], [8, 2], [9, 8], [5, 12], [-5, 12], [-9, 8]], { rand, fill: C.red, line: C.red, width: 1.6, jitter: 0.8 });
        shape(ctx, [[-4, -14], [4, -14], [4, -11], [-4, -11]], { rand, fill: C.brown, line: C.ink, width: 1.6, jitter: 0.5 });
        break;
      }
      case "ocarina": {
        shape(ctx, ellipsePts(0, 1, 12, 8, 12), { rand, fill: "#5b7fa3", line: C.ink, width: 2.2, jitter: 0.9 });
        shape(ctx, [[10, -2], [18, -6], [18, -1], [10, 3]], { rand, fill: "#5b7fa3", line: C.ink, width: 1.8, jitter: 0.6 });
        [[-5, 0], [0, -3], [4, 1], [0, 4]].forEach((p) => {
          shape(ctx, ellipsePts(p[0], p[1], 2, 1.6, 7), { rand, fill: C.ink, line: C.ink, width: 1, jitter: 0.3, soft: false });
        });
        break;
      }
      default: {
        // 卢比
        shape(ctx, [[0, -14], [9, -7], [9, 7], [0, 14], [-9, 7], [-9, -7]], {
          rand, fill: "#4f8a5b", line: C.ink, width: 2.2, jitter: 1,
        });
        stroke(ctx, [[-3, -9], [-3, 9]], { rand, width: 1.3, detail: 1, alpha: 0.55 });
        stroke(ctx, [[-7, -5], [7, 4]], { rand, width: 1.2, detail: 1, alpha: 0.4 });
        break;
      }
    }
    ctx.restore();
  }

  /* ============================================================
     使用效果
     ============================================================ */
  function use(type, player, world) {
    const Ex = SKETCH.entities;
    switch (type) {
      case "potion": {
        player.hp = Math.min(player.maxHp, player.hp + 45);
        world.spawnParticles(player.x, player.y - 60, 14, C.red);
        SKETCH.audio && SKETCH.audio.potion();
        world.toast("红药水 · 回复 45");
        return true;
      }
      case "rupee": {
        player.score += 80;
        world.spawnParticles(player.x, player.y - 60, 12, "#4f8a5b");
        SKETCH.audio && SKETCH.audio.pickup();
        world.toast("卢比 · +80 分");
        return true;
      }
      case "ocarina": {
        world.slowTime(3.6);
        SKETCH.audio && SKETCH.audio.ocarina();
        world.toast("时之笛 · 时间变慢");
        return true;
      }
      case "bow": {
        for (let i = 0; i < 3; i++) {
          const p = new Ex.Projectile({
            x: player.x + player.face * 20, y: player.y - 62 - i * 6,
            vx: player.face * 620, vy: i === 0 ? 0 : -30 + i * 26,
            gravity: 120, life: 1.6, damage: 11, knock: 90,
            owner: "player", kind: "arrow", hitGround: true, w: 20, h: 8,
          });
          p.hitIds = new Set();
          world.projectiles.push(p);
        }
        SKETCH.audio && SKETCH.audio.arrow();
        return true;
      }
      case "bomb": {
        const b = new Ex.Projectile({
          x: player.x + player.face * 16, y: player.y - 40,
          vx: player.face * 300, vy: -360, gravity: 1500, life: 1.2,
          owner: "player", kind: "bomb", hitGround: false, w: 22, h: 22,
        });
        const drawBomb = b.draw.bind(b);
        b.draw = function (ctx) {
          const t = Math.max(0, b.life);
          if (t < 0.5 && Math.floor(t * 12) % 2 === 0) ctx.globalAlpha = 0.45;
          drawBomb(ctx);
          ctx.globalAlpha = 1;
          // 引信火花
          ctx.save();
          ctx.fillStyle = C.gold;
          ctx.beginPath();
          ctx.arc(b.x + 10, b.y - 24, 3.4, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        };
        const origUpdate = b.update.bind(b);
        b.update = function (dt, w) {
          const before = b.life;
          origUpdate(dt, w);
          // 落地就停住
          if (b.y > w.groundY) { b.y = w.groundY; b.vy = 0; b.vx *= 0.82; }
          if (before > 0 && b.life <= 0) {
            w.explode(b.x, b.y - 10, 78, 42);
            b.remove = true;
          }
        };
        b.hitIds = new Set();
        world.projectiles.push(b);
        SKETCH.audio && SKETCH.audio.bombFuse();
        return true;
      }
      case "boomerang": {
        const p = new Ex.Projectile({
          x: player.x + player.face * 16, y: player.y - 62,
          vx: player.face * 470, vy: -60, gravity: 0, life: 2.4,
          owner: "player", kind: "boom", pierce: true, boomerang: true, w: 20, h: 20,
        });
        p.hitIds = new Set();
        p.stage = "out";
        p.spin = 0;
        const origUpdate = p.update.bind(p);
        p.update = function (dt, w) {
          const px = w.player.x, py = w.player.y - 62;
          if (p.stage === "out") {
            p.vx *= 1 - dt * 1.5;
            if (Math.abs(p.x - player.x) > 300 || p.life < 1.5) p.stage = "back";
          } else {
            const d = Math.hypot(px - p.x, py - (p.y - 8));
            const a = Math.atan2(py - (p.y - 8), px - p.x);
            const sp = 620;
            p.vx = Math.cos(a) * sp;
            p.vy = Math.sin(a) * sp;
            if (d < 26) { p.remove = true; return; }
          }
          origUpdate(dt, w);
          p.hitIds.clear();  // 回旋镖可以多次命中
        };
        world.projectiles.push(p);
        SKETCH.audio && SKETCH.audio.boomerang();
        return true;
      }
      default:
        return false;
    }
  }

  SKETCH.items = { DEFS, DROPS, rollDrop, drawIcon, use };
})();
