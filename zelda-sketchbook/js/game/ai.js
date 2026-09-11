/* ============================================================
   自动战斗 AI
   不是"看到怪就冲上去砍"，而是每一帧做一次取舍：
   先活下来，再谈输出。

   感知 → 威胁评估 → 按优先级选动作 → 输出和键盘一样的 intent
   ============================================================ */
(function () {
  "use strict";
  const SKETCH = (window.SKETCH = window.SKETCH || {});
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

  /* ---------- 难度档位 ---------- */
  // caution 越大越会"打完就撤"（这游戏里站着换血是亏的，撤一步能少挨很多）
  const PROFILES = {
    relaxed: { react: 0.32, aggression: 0.50, caution: 0.30, retreat: 0.00, label: "悠闲", desc: "反应慢半拍，站着换血" },
    normal: { react: 0.16, aggression: 0.78, caution: 0.60, retreat: 0.26, label: "普通", desc: "会走位、会喝药、打完撤一步" },
    sharp: { react: 0.07, aggression: 0.92, caution: 0.90, retreat: 0.34, label: "凌厉", desc: "打完就撤、优先补刀残血、躲得干净" },
  };

  // 玩家能力（跟着 entities.js 里的 COMBO 走）
  const REACH = 56;        // 剑能够到的距离（从身体中心算）
  const BODY = 15;         // 玩家半宽
  const SAFE_GAP = 30;     // 贴太近会互相卡住

  class Brain {
    constructor(world, profileKey) {
      this.world = world;
      this.setProfile(profileKey || "normal");
      this.reset();
    }

    setProfile(key) {
      this.profile = PROFILES[key] || PROFILES.normal;
      this.profileKey = PROFILES[key] ? key : "normal";
    }

    reset() {
      this.decideT = 0;
      this.goal = "idle";
      this.detail = "";
      this.intent = { left: false, right: false, jump: false, attack: false, block: false, use: false };
      this.pulse = { jump: 0, attack: 0, use: 0 };
      this.stuckT = 0;
      this.lastX = 0;
      this.recentHits = 0;
      this.dodgeCd = 0;
      this.attackCd = 0;
      this.retreatT = 0;
      this.targetId = null;
      this.facing = 1;
    }

    /* ============================================================
       感知
       ============================================================ */
    sense() {
      const w = this.world;
      const p = w.player;
      const s = {
        p,
        hp: p.hp / p.maxHp,
        x: p.x,
        y: p.y,
        grounded: p.grounded,
        item: p.item,
        enemies: [],
        incoming: [],     // 会打到我的飞行物
        nearest: null,
        nearestD: Infinity,
        crowd: 0,         // 近身怪数量
        wallL: p.x - w.left,
        wallR: w.right - p.x,
        attacking: null,  // 正在起手要打我的怪
      };

      // 怪物
      for (const e of w.enemies) {
        if (e.dead || e.spawnT > 0) continue;
        const d = e.x - p.x;
        const ad = Math.abs(d);
        // Boss 用的是 moves 而不是 ai，威胁判断要单独走一条
        let threat = false, windupLeft = 999;
        if (e.isBoss) {
          const m = e.move;
          const winding = e.state === "move" && e.movePhase === "windup";
          if (winding && m) {
            const reachB = m.rangeMax != null ? m.rangeMax : 260;
            threat = ad < reachB + e.w * 0.5;
            windupLeft = Math.max(0, (m.windup || 0.5) - e.moveT);
          }
        } else {
          threat = e.state === "attack" && ad < REACH + 34 + e.w;
          windupLeft = e.state === "attack" ? Math.max(0, e.ai.windup - e.st) : 999;
        }
        // gap = 两个身体之间的空隙。大体型 Boss 用中心距离判断会永远够不着
        const gap = Math.max(0, ad - (p.w + e.w) / 2);
        const info = {
          e, d, ad, gap,
          hp: e.hp,
          dir: Math.sign(d) || 1,
          isBoss: !!e.isBoss,
          threat,
          windupLeft,
          airborne: e.y < w.groundY - 12,
        };
        s.enemies.push(info);
        if (ad < s.nearestD) { s.nearestD = ad; s.nearest = info; }
        if (ad < 110 && !e.isBoss) s.crowd++;
        if (info.threat && (!s.attacking || info.windupLeft < s.attacking.windupLeft)) s.attacking = info;
      }

      // 飞行物：分两种，横着飞来的和从天上砸下来的，要分开算
      for (const pr of w.projectiles) {
        if (pr.owner !== "enemy") continue;
        const px = pr.x, py0 = pr.y - 8;
        const vx = pr.vx, vy = pr.vy, g = pr.gravity || 0;

        // ① 垂直落下的（rain 类招式）：解它落到玩家高度的时间
        if (Math.abs(vy) > Math.abs(vx) * 1.2 && py0 < p.y - 40) {
          const dy0 = p.y - 46 - py0;
          let t = 0.5;
          if (g > 1) {
            // dy0 = vy*t + 0.5g t^2
            const disc = vy * vy + 2 * g * dy0;
            t = disc > 0 ? (-vy + Math.sqrt(disc)) / g : 0.5;
          } else if (vy > 1) {
            t = dy0 / vy;
          }
          if (t > 0 && t < 1.1) {
            const xAt = px + vx * t;
            const off = Math.abs(xAt - p.x);
            s.incoming.push({ pr, t, py: p.y - 46, dy: 0, vertical: true, off, willHit: off < 44 });
          }
          continue;
        }

        // ② 横着飞来的
        const dx = p.x - px;
        const sameDir = (dx < 0 && vx < 0) || (dx > 0 && vx > 0);
        if (!sameDir) continue;
        const t = Math.abs(dx) / Math.max(1, Math.abs(vx));
        if (t > 0.75) continue;
        const py = py0 + vy * t + 0.5 * g * t * t;
        const dy = (p.y - 52) - py;
        s.incoming.push({ pr, t, py, willHit: Math.abs(dy) < 46, dy, vertical: false });
      }
      s.incoming.sort((a, b) => a.t - b.t);
      s.rock = s.incoming.find((i) => i.willHit && i.t < 0.55) || null;
      s.rain = s.incoming.find((i) => i.vertical && i.t < 0.7) || null;

      return s;
    }

    /* ============================================================
       决策
       ============================================================ */
    decide(s) {
      const P = this.profile;
      const p = s.p;
      const I = this.intent;
      I.left = I.right = I.jump = I.attack = I.block = I.use = false;
      this.detail = "";

      const reach = REACH + P.aggression * 10;
      const toward = (d) => { I[d > 0 ? "right" : "left"] = true; };

      /* --- 0. 天降弹幕：横向走开，绝不能跳（跳上去正好接住） --- */
      if (s.rain && this.dodgeCd <= 0) {
        this.goal = "躲开头顶的";
        toward(s.rain.pr.x > p.x ? -1 : 1);
        this.dodgeCd = 0.22;
        return;
      }

      /* --- 1. 躲飞行物：能跳就跳，跳不了就挡，再不行让开 --- */
      if (s.rock && this.dodgeCd <= 0) {
        const i = s.rock;
        if (i.py > p.y - 26 && s.grounded) {
          this.goal = "跳过石头";
          this.pulse.jump = 2;
          this.dodgeCd = 0.4;
          return;
        }
        if (i.t < 0.24) {
          this.goal = "举盾挡飞行物";
          I.block = true;
          this.dodgeCd = 0.28;
          return;
        }
        this.goal = "走位躲开";
        toward(i.pr.x > p.x ? -1 : 1);
        this.dodgeCd = 0.22;
        return;
      }

      /* --- 2. 血少了先喝药 --- */
      if (s.hp < 0.42 && s.item === "potion") {
        this.goal = "喝药";
        this.pulse.use = 1;
        return;
      }

      /* --- 3. 被围住就交控制道具 --- */
      const swarmed = s.crowd >= 3 || (s.crowd >= 2 && s.hp < 0.4);
      if (swarmed && s.item === "ocarina") {
        this.goal = "吹笛拖时间";
        this.pulse.use = 1;
        return;
      }
      if (s.item === "bomb" && s.crowd >= 2 && s.nearestD > 74 && s.nearestD < 230) {
        this.goal = "往人堆里扔炸弹";
        this.pulse.use = 1;
        return;
      }

      /* --- 4. 真正危险时才防守：
             同时有两个以上的怪在起手，或者残血面对起手 --- */
      const imminent = s.enemies.filter(
        (t) => t.threat && t.windupLeft < 0.14 && t.ad < 84
      );
      const bossThreat = imminent.find((t) => t.isBoss);
      if (
        (imminent.length >= 2 || (imminent.length >= 1 && s.hp < 0.3) || (bossThreat && P.caution > 0.5)) &&
        P.caution > 0.4
      ) {
        const a = bossThreat || imminent[0];
        this.goal = "举盾扛住";
        I.block = true;
        toward(a.dir);      // 必须朝着攻击者才挡得住
        return;
      }

      /* --- 4.5 刚砍完：人堆里就撤一步再上 --- */
      if (this.retreatT > 0 && s.nearest && s.nearest.ad < 120) {
        this.goal = "打完撤一步";
        toward(-s.nearest.dir);
        return;
      }

      /* --- 4.8 贴着 Boss 站着会一直吃接触伤害，稍微拉开点 --- */
      if (s.nearest && s.nearest.isBoss && s.nearest.gap < 6 && s.grounded && this.attackCd > 0) {
        this.goal = "绕开 Boss 的身体";
        toward(-s.nearest.dir);
        return;
      }

      /* --- 5. 够得着就砍。判定用"边缘间距"而不是中心距离，
             否则体型大的 Boss 要站进它身体里才算够得着。
             同时按住方向 —— 朝向是在这一帧、进 startAttack 之前决定的，
             不同时给方向就会砍反 --- */
      if (s.nearest && s.nearest.gap < reach - 10 && this.attackCd <= 0) {
        const t = s.nearest;
        this.goal = "挥剑";
        toward(t.dir);
        this.pulse.attack = 1;
        this.attackCd = 0.04;
        // 人堆里砍完就准备撤
        if (s.crowd >= 2) this.retreatT = P.retreat;
        return;
      }
      // 稍微超出一点也挥一刀，靠前冲补距离
      if (s.nearest && s.nearest.gap < reach + 14 && this.attackCd <= 0 && Math.abs(s.nearest.e.y - p.y) < 30) {
        this.goal = "挥剑";
        toward(s.nearest.dir);
        this.pulse.attack = 1;
        this.attackCd = 0.05;
        return;
      }

      /* --- 6. 远程道具：趁还够不着先消耗 --- */
      if (s.item && s.nearestD > 95) {
        const it = s.item;
        if (it === "bow" && s.nearestD > 130 && s.nearestD < 430) {
          this.goal = "放箭";
          this.pulse.use = 1;
          return;
        }
        if (it === "boomerang" && s.nearestD > 110 && s.nearestD < 390) {
          this.goal = "扔回旋镖";
          this.pulse.use = 1;
          return;
        }
      }
      if (s.item === "rupee") {
        this.goal = "收下卢比";
        this.pulse.use = 1;
        return;
      }

      /* --- 7. 逼近最近的目标（挑血最少的优先打） --- */
      if (s.nearest) {
        let best = s.nearest;
        for (const t of s.enemies) {
          if (t.ad < 190 && t.hp < best.hp * 1.15) best = t;
        }
        this.goal = best.airborne ? "打空中的" : "逼近";
        toward(best.dir);
        // 空中目标跳一下够得着
        if (best.airborne && best.ad < 120 && s.grounded && best.e.y < p.y - 46) {
          this.pulse.jump = 1;
        }
        return;
      }

      /* --- 8. 没怪了：回场地中间 --- */
      const mid = (this.world.left + this.world.right) / 2;
      if (Math.abs(p.x - mid) > 40) {
        this.goal = "回中场";
        toward(p.x < mid ? 1 : -1);
      } else {
        this.goal = "待机";
      }
    }

    /* ============================================================
       输出：和键盘一样的一帧 intent
       ============================================================ */
    think(dt) {
      const w = this.world;
      const I = this.intent;

      // 换关了就把计时器清干净，免得上一关的节奏带到下一关
      if (w.levelIndex !== this._lastLevel) {
        this._lastLevel = w.levelIndex;
        this.dodgeCd = this.attackCd = this.retreatT = this.decideT = 0;
        this.pulse.jump = this.pulse.attack = this.pulse.use = 0;
      }

      // 计时器
      this.dodgeCd = Math.max(0, this.dodgeCd - dt);
      this.attackCd = Math.max(0, this.attackCd - dt);
      this.retreatT = Math.max(0, this.retreatT - dt);

      // 边沿触发的动作要在一帧内消耗掉
      I.jump = this.pulse.jump > 0;
      I.attack = this.pulse.attack > 0;
      I.use = this.pulse.use > 0;
      this.pulse.jump = Math.max(0, this.pulse.jump - 1);
      this.pulse.attack = Math.max(0, this.pulse.attack - 1);
      this.pulse.use = Math.max(0, this.pulse.use - 1);

      if (!w.player || w.player.state === "dead") return I;

      // 反应延迟：每隔 react 秒才重新决策一次
      this.decideT -= dt;
      const s = this.sense();

      // 紧急情况（有东西马上砸到）直接插队，不然看着像发呆
      const urgent = s.rock && s.rock.t < 0.22;
      if (this.decideT <= 0 || urgent) {
        this.decideT = this.profile.react;
        // 清掉上一帧的持续输入，重新决策
        I.left = I.right = I.block = false;
        this.decide(s);
      }

      // 防卡死：想往前走但位置没动，就跳一下
      if ((I.left || I.right) && w.player.grounded) {
        if (Math.abs(w.player.x - this.lastX) < 0.6) {
          this.stuckT += dt;
          if (this.stuckT > 0.5) { this.pulse.jump = 1; I.jump = true; this.stuckT = 0; }
        } else {
          this.stuckT = 0;
        }
      }
      this.lastX = w.player.x;

      return I;
    }
  }

  /* ============================================================
     把 AI 在想什么画出来（手绘对话气泡）
     ============================================================ */
  const GOAL_TAG = {
    "挥剑": "attack", "逼近": "move", "打空中的": "move", "回中场": "move",
    "举盾吃这一下": "guard", "举盾挡飞行物": "guard", "后撤拉开": "guard",
    "跳过石头": "dodge", "走位躲开": "dodge", "拉开一点再砍": "move",
    "喝药": "item", "吹笛拖时间": "item", "往人堆里扔炸弹": "item",
    "放箭": "item", "扔回旋镖": "item", "收下卢比": "item",
    "待机": "idle",
  };
  const TAG_COLOR = {
    attack: "#b4503f", guard: "#4a7aa6", dodge: "#7a5b96",
    item: "#d9a441", move: "#5d8a58", idle: "#8a7e70",
  };

  function drawThought(ctx, brain, world) {
    const p = world.player;
    if (!brain || !p || p.state === "dead") return;
    const text = brain.goal;
    if (!text || text === "待机") return;

    const tag = GOAL_TAG[text] || "idle";
    const col = TAG_COLOR[tag] || "#8a7e70";

    ctx.save();
    ctx.font = '600 14px "Gaegu", "PingFang SC", sans-serif';
    const tw = ctx.measureText(text).width;
    const bw = tw + 22, bh = 26;
    const bx = p.x - bw / 2;
    const by = p.y - 148;

    // 气泡
    const pts = [
      [bx + 7, by], [bx + bw - 7, by - 1.5], [bx + bw, by + 7], [bx + bw - 1, by + bh - 6],
      [bx + bw - 8, by + bh], [bx + 8, by + bh + 1], [bx, by + bh - 7], [bx + 1, by + 7],
    ];
    SKETCH.ink.shape(ctx, pts, {
      rand: SKETCH.ink.rng(99), fill: "#f7f0de", line: SKETCH.ink.PALETTE.ink,
      width: 2.2, jitter: 1.2, fillAlpha: 0.94, multiply: false,
    });
    // 小尾巴指向林克
    SKETCH.ink.stroke(ctx, [[p.x - 6, by + bh], [p.x - 1, by + bh + 9], [p.x + 5, by + bh]], {
      rand: SKETCH.ink.rng(98), width: 2, detail: 2,
    });

    ctx.fillStyle = col;
    ctx.textAlign = "center";
    ctx.fillText(text, p.x, by + 18);
    ctx.restore();
  }

  SKETCH.ai = { Brain, PROFILES, drawThought, GOAL_TAG };
})();
