/* ============================================================
   Boss 运行时
   外观与招式数据来自 bosses.js，这里负责：
   选招 → 起手/命中/收招 → 冷却，以及 10 种招式的实际执行
   Boss 有霸体：会掉血，但不会被击退，否则会被玩家锁死
   ============================================================ */
(function () {
  "use strict";
  const SKETCH = (window.SKETCH = window.SKETCH || {});
  const Ex = SKETCH.entities;
  const ink = SKETCH.ink;
  const C = ink.PALETTE;
  const clamp = Ex.clamp;
  const GRAVITY = Ex.GRAVITY;

  /* 不同弹丸的颜色与大小 */
  const SHOT = {
    rock: { color: "#9b8fa0", r: 9, glow: null },
    fire: { color: "#d9683a", r: 11, glow: "#f0b25a" },
    ice: { color: "#8fc0d8", r: 10, glow: "#d8eef7" },
    magic: { color: "#7a5b96", r: 12, glow: "#c9a6e0" },
    arrow: { color: "#8a5f3f", r: 7, glow: null },
  };

  let bossSeq = 1;

  /* ------------------------------------------------------------
     精灵按需构建：10 个 Boss 一次全建要画 300 张图，启动会卡十几秒。
     改成"打到哪关才画哪只"，其余的在空闲时慢慢预热。
     ------------------------------------------------------------ */
  const atlasCache = {};
  let warmQueue = null;

  function hashId(id) {
    let h = 2166136261;
    for (let i = 0; i < id.length; i++) { h ^= id.charCodeAt(i); h = Math.imul(h, 16777619); }
    return h >>> 0;
  }

  function buildOne(id) {
    const B = SKETCH.bosses;
    if (!B || !B.DEFS || !B.DEFS[id]) return null;
    // 如果他们自己已经建好了，直接借用
    if (B.atlas && B.atlas[id]) return B.atlas[id];
    const d = B.DEFS[id];
    if (!d.poses || !d.draw) return null;
    const a = {};
    let seed = 9001 + (hashId(id) % 4096);
    for (const name in d.poses) {
      a[name] = ink.makeBoiled(d.w, d.h, (c) => d.draw(c, d.poses[name], seed + ink.boilFrame * 7919), 3);
      seed += 977;
    }
    atlasCache[id] = a;
    return a;
  }

  function atlasFor(id) {
    return atlasCache[id] || buildOne(id);
  }

  /** 空闲时把剩下的 Boss 逐个预热，别和当前这局抢时间 */
  function warmUp() {
    const B = SKETCH.bosses;
    if (!B || !B.DEFS) return;
    if (!warmQueue) warmQueue = Object.keys(B.DEFS);
    const step = () => {
      if (!warmQueue.length) return;
      const id = warmQueue.shift();
      try { atlasFor(id); } catch (e) { /* 单只失败不影响别的 */ }
      if (warmQueue.length && window.requestIdleCallback) {
        window.requestIdleCallback(step, { timeout: 2000 });
      } else if (warmQueue.length) {
        window.setTimeout(step, 400);
      }
    };
    if (window.requestIdleCallback) window.requestIdleCallback(step, { timeout: 3000 });
    else window.setTimeout(step, 800);
  }

  class Boss extends Ex.Entity {
    constructor(defId, world) {
      super();
      const defs = (SKETCH.bosses && SKETCH.bosses.DEFS) || {};
      const d = defs[defId] || FALLBACK_BOSS;
      this.def = d;
      this.kind = defId;
      this.id = "boss" + bossSeq++;
      this.isBoss = true;

      this.h = d.bodyH;
      this.w = d.bodyW || Math.round(d.bodyH * 0.78);
      // 血量也按关卡缩放：第 1 关 0.58×，第 10 关 1.0×。
      // 原样上的话第 3 关就要砍 430 血，前期节奏拖太长。
      const lvI = (world && world.levelIndex) || 0;
      const hpScale = 0.58 + lvI * 0.0467;
      this.maxHp = Math.round(d.hp * hpScale);
      this.hp = this.maxHp;
      this.speed = d.speed || 40;
      this.score = d.score || 1000;
      this.contactDamage = d.contactDamage || 10;
      this.moves = (d.moves || []).slice();
      this.barColor = d.barColor || C.red;
      this.face = -1;

      this.x = world.right - 160;
      this.y = world.groundY;
      this.state = "intro";
      this.st = 0;
      this.stateT = 0;
      this.animT = 0;
      this.flash = 0;
      this.cd = 1.0;
      this.move = null;
      this.moveT = 0;
      this.movePhase = "";
      this.moveHit = new Set();
      this.hitIds = new Set();
      this.shotsFired = 0;
      this.burrowed = false;
      this.blinkDone = false;
      this.beam = null;
      this.introT = 1.1;
      this.deadT = 0;

      // 按关卡缩放伤害：第 1 关 0.5×，第 10 关 1.0×。
      // 测出来的问题：原样打，第 1 关 Boss 14 秒能把满血玩家打死，前期根本过不去。
      const lvIdx = (world && world.levelIndex) || 0;
      this.dmgScale = 0.45 + lvIdx * 0.045;   // 第10关约 0.86×
    }

    get phase() {
      return this.hp / this.maxHp <= 0.5 ? 2 : 1;
    }

    /* ---------------- 受击：有霸体 ---------------- */
    hurt(dmg, fromX, world, knock) {
      if (this.dead || this.state === "intro") return;
      this.hp -= dmg;
      this.flash = 0.1;
      SKETCH.audio && SKETCH.audio.enemyHurt();
      world.spawnParticles(this.x + (fromX < this.x ? 12 : -12), this.y - this.h * 0.6, 5, "#b4503f");
      world.hitstop = Math.max(world.hitstop, 0.04);
      void knock;
      if (this.hp <= 0) {
        this.hp = 0;
        this.dead = true;
        this.state = "dead";
        this.st = 0;
        this.vx = 0;
        this.beam = null;
        SKETCH.audio && SKETCH.audio.enemyDie();
        world.shake(16, 0.6);
        world.onBossKilled(this);
      }
    }

    /* ---------------- 选招 ---------------- */
    pickMove(dist) {
      const pool = this.moves.filter((m) => {
        if ((m.phase || 1) > this.phase) return false;
        if (m.rangeMin != null && dist < m.rangeMin) return false;
        if (m.rangeMax != null && dist > m.rangeMax) return false;
        return true;
      });
      if (!pool.length) {
        // 没有适配距离的招，兜底用第一个
        return this.moves[0] || null;
      }
      let total = 0;
      for (const m of pool) total += m.weight || 1;
      let r = Math.random() * total;
      for (const m of pool) {
        r -= m.weight || 1;
        if (r <= 0) return m;
      }
      return pool[0];
    }

    startMove(m) {
      this.move = m;
      this.moveT = 0;
      this.movePhase = "windup";
      this.moveHit.clear();
      this.shotsFired = 0;
      this.blinkDone = false;
      this.beam = null;
      SKETCH.audio && SKETCH.audio.waveStart();
      const t = this.moveWindup(m);
      // 砸地和冲刺在起手就把位移准备好
      if (m.kind === "slam") this.vy = -560;
      if (m.kind === "burrow") {
        this.burrowed = true;
        this.burrowTarget = this.world ? this.world.player.x : this.x;
      }
      void t;
    }

    moveWindup(m) { return m.windup || 0.5; }

    endMove() {
      this.cd = this.move.cooldown || 1.5;
      this.move = null;
      this.movePhase = "";
      this.state = "idle";
      this.st = 0;
      this.burrowed = false;
    }

    /* ---------------- 主循环 ---------------- */
    update(dt, world) {
      this.world = world;
      this.animT += dt;
      this.st += dt;
      if (this.flash > 0) this.flash -= dt;
      if (this.cd > 0) this.cd -= dt;

      /* --- 出场 --- */
      if (this.state === "intro") {
        this.introT -= dt;
        if (this.introT <= 0) { this.state = "idle"; this.st = 0; this.cd = 0.5; }
        this.physics(dt, world);
        return;
      }

      /* --- 死亡 --- */
      if (this.state === "dead") {
        this.deadT += dt;
        this.vx *= 1 - Math.min(1, dt * 3);
        this.x += this.vx * dt;
        if (this.deadT > 1.6) this.remove = true;
        return;
      }

      const p = world.player;
      const dx = p.x - this.x;
      const dist = Math.abs(dx);

      /* --- 招式执行 --- */
      if (this.state === "move" && this.move) {
        const m = this.move;
        const t = this.moveT;
        this.moveT += dt;

        // 砸地在起手时腾空
        if (m.kind === "slam" && t < this.moveWindup(m)) {
          this.vx *= 1 - Math.min(1, dt * 4);
        }
        // 冲刺在命中阶段给速度
        if (m.kind === "charge" && this.movePhase === "active") {
          this.vx = this.face * (m.chargeSpeed || 520);
        }
        // 钻地：潜行到玩家脚下
        if (m.kind === "burrow") {
          this.vx = 0;
          this.y = world.groundY;
          if (this.movePhase === "windup") {
            const tx = world.player.x + (world.player.x < this.x ? 40 : -40);
            this.x += clamp(tx - this.x, -420 * dt, 420 * dt);
          }
        }

        const wu = this.moveWindup(m);
        const ac = m.active || 0.2;
        const rc = m.recover || 0.5;
        const total = wu + ac + rc;

        if (t < wu) {
          this.movePhase = "windup";
          this.telegraph(m, world);
        } else if (t < wu + ac) {
          if (this.movePhase !== "active") {
            this.movePhase = "active";
            this.onActiveStart(m, world);
          }
          this.execActive(m, dt, world);
        } else if (t < total) {
          this.movePhase = "recover";
        } else {
          this.endMove();
        }

        // 招式期间不追人，但要面向玩家
        this.face = dx > 0 ? 1 : -1;
        if (m.kind !== "charge" && m.kind !== "burrow") this.vx *= 1 - Math.min(1, dt * 6);
        if (m.kind !== "burrow") this.physics(dt, world);
        else { this.y = world.groundY; this.x = clamp(this.x, world.left + 40, world.right - 40); }

        if (this.beam) {
          this.beam.t += dt;
          if (this.beam.t > this.beam.life) this.beam = null;
        }
        return;
      }

      /* --- 待机：靠近并选招 --- */
      this.face = dx > 0 ? 1 : -1;
      this.burrowed = false;

      if (!p || p.state === "dead") {
        this.vx *= 1 - Math.min(1, dt * 3);
        this.physics(dt, world);
        return;
      }

      if (this.cd <= 0 && dist < 720) {
        const m = this.pickMove(dist);
        if (m) {
          this.state = "move";
          this.moveT = 0;
          this.startMove(m);
          return;
        }
      }

      // 太远就走过去，太近就慢慢压
      const want = 150;
      if (dist > want + 30) this.vx = this.face * this.speed;
      else if (dist < want - 50) this.vx = -this.face * this.speed * 0.6;
      else this.vx *= 1 - Math.min(1, dt * 5);
      this.physics(dt, world);

      // 身体接触伤害。
      // ⚠️ 原来用 dist < (this.w + p.w)/2 判定，360 宽的 Boss 等于"离它 195px 就算撞上"，
      // 后期关卡有一半的伤害是这么来的，玩家会觉得莫名其妙掉血。
      // 改成真的身体重叠（取体宽的 62% 当躯干核心）。
      const core = {
        x: this.x - this.w * 0.31, y: this.y - this.h,
        w: this.w * 0.62, h: this.h,
      };
      if (Ex.overlaps(core, p.box)) {
        if (!this._touchCd || this._touchCd <= 0) {
          p.hurt(this.contactDamage * this.dmgScale, this.x, world);
          this._touchCd = 0.8;
        }
      }
      if (this._touchCd > 0) this._touchCd -= dt;
    }

    /* ---------------- 命中瞬间的初始化 ---------------- */
    onActiveStart(m, world) {
      const p = world.player;
      switch (m.kind) {
        case "spread":
          this.fireSpread(m, world);
          break;
        case "aimed":
          this.fireAimed(m, world, 0);
          break;
        case "rain":
          this.fireRain(m, world);
          break;
        case "summon":
          this.doSummon(m, world);
          break;
        case "blink": {
          const side = p.x > world.left + 120 ? -1 : 1;
          const nx = clamp(p.x + side * (m.blinkDist || 90), world.left + 60, world.right - 60);
          world.spawnParticles(this.x, this.y - this.h * 0.5, 14, C.violet);
          this.x = nx;
          this.y = world.groundY;
          world.spawnParticles(this.x, this.y - this.h * 0.5, 14, C.violet);
          this.moveHit.clear();
          break;
        }
        case "burrow":
          this.burrowed = false;
          world.spawnParticles(this.x, world.groundY, 24, C.dune);
          world.shake(12, 0.3);
          this.slamDamage(m, world, 150);
          break;
        case "laser":
          this.beam = { t: 0, life: 1.1, y: this.y - this.h * 0.62, sweep: m.sweep || 0 };
          SKETCH.audio && SKETCH.audio.explosion();
          break;
        default:
          break;
      }
    }

    /* ---------------- 各种招式的判定 ---------------- */
    execActive(m, dt, world) {
      const p = world.player;
      switch (m.kind) {
        case "slash": {
          if (this.moveHit.has("p")) break;
          const reach = m.reach || 150;
          const hb = {
            x: this.face > 0 ? this.x + this.w * 0.2 : this.x - this.w * 0.2 - reach,
            y: this.y - this.h, w: reach, h: this.h,
          };
          if (p.state !== "dead" && Ex.overlaps(hb, p.box)) {
            this.moveHit.add("p");
            p.hurt(m.damage * this.dmgScale, this.x, world);
            world.shake(9, 0.25);
          }
          break;
        }
        case "slam": {
          if (this.grounded && !this.moveHit.has("land")) {
            this.moveHit.add("land");
            this.slamDamage(m, world, m.shockRadius || 200);
            world.shake(18, 0.45);
            SKETCH.audio && SKETCH.audio.explosion();
            world.spawnParticles(this.x, world.groundY, 26, C.dune);
          }
          break;
        }
        case "charge": {
          if (p.state !== "dead" && Ex.overlaps(this.box, p.box)) {
            if (!this.moveHit.has("p")) {
              p.hurt(m.damage * this.dmgScale, this.x, world);
              this.moveHit.add("p");
            }
          }
          if (this.x <= world.left + 60 || this.x >= world.right - 60) {
            this.vx = 0;
            world.shake(10, 0.25);
          }
          break;
        }
        case "aimed": {
          // 分几发，间隔打出去
          const want = Math.min(m.count || 1, Math.floor(this.moveT / (m.interval || 0.2)) + 1);
          while (this.shotsFired < want) {
            this.fireAimed(m, world, this.shotsFired);
            this.shotsFired++;
          }
          break;
        }
        case "laser": {
          if (this.beam && p.state !== "dead") {
            const by = this.beam.y;
            const y0 = by - 16, y1 = by + 16;
            if (p.box.y < y1 && p.box.y + p.box.h > y0) {
              if (!this.moveHit.has("p")) {
                p.hurt(m.damage * this.dmgScale, this.x, world);
                this.moveHit.add("p");
              }
            }
          }
          break;
        }
        default:
          break;
      }
    }

    slamDamage(m, world, radius) {
      const p = world.player;
      if (p.state !== "dead" && Math.abs(p.x - this.x) < radius && p.y > world.groundY - 120) {
        p.hurt(m.damage * this.dmgScale, this.x, world);
      }
      world.spawnParticles(this.x, world.groundY - 10, 20, C.dune);
    }

    /* ---------------- 弹幕 ---------------- */
    spawnShot(x, y, vx, vy, m, gravity) {
      const sp = SHOT[m.projectile] || SHOT.rock;
      const pr = new Ex.Projectile({
        x, y, vx, vy,
        gravity: gravity == null ? (m.gravity == null ? 0 : m.gravity) : gravity,
        life: m.life || 4,
        damage: m.damage || 10,
        knock: m.knock || 140,
        owner: "enemy",
        kind: "shot",
        color: sp.color,
        radius: sp.r,
        glow: sp.glow,
        hitGround: !!m.groundHit,
        w: sp.r * 2, h: sp.r * 2,
      });
      pr.hitIds = new Set();
      this.world.projectiles.push(pr);
      return pr;
    }

    fireSpread(m, world) {
      const n = m.count || 5;
      const spread = (m.spreadAngle || 0.9);
      const sp = m.speed || 260;
      const y = this.y - this.h * 0.62;
      for (let i = 0; i < n; i++) {
        const t = n === 1 ? 0 : (i / (n - 1)) - 0.5;
        const a = t * spread;
        this.spawnShot(
          this.x + this.face * 30, y,
          Math.cos(a) * sp * this.face, Math.sin(a) * sp,
          m, m.gravity == null ? 260 : m.gravity
        );
      }
      SKETCH.audio && SKETCH.audio.arrow();
      void world;
    }

    fireAimed(m, world, idx) {
      const p = world.player;
      const from = { x: this.x + this.face * 30, y: this.y - this.h * 0.62 };
      const sp = m.speed || 340;
      const jitter = (idx - ((m.count || 1) - 1) / 2) * (m.spread || 0);
      const dx = p.x - from.x;
      const dy = (p.y - 52) - from.y;
      const base = Math.atan2(dy, dx) + jitter;
      this.spawnShot(from.x, from.y, Math.cos(base) * sp, Math.sin(base) * sp, m, 0);
      SKETCH.audio && SKETCH.audio.arrow();
    }

    fireRain(m, world) {
      const n = m.count || 4;
      for (let i = 0; i < n; i++) {
        const x = world.left + 60 + Math.random() * (world.right - world.left - 120);
        const pr = this.spawnShot(x, world.groundY - 520 - i * 40, 0, 160, m, 620);
        pr.hitGround = true;
      }
      SKETCH.audio && SKETCH.audio.throwItem();
    }

    doSummon(m, world) {
      const list = m.spawn || ["keese"];
      list.forEach((id, i) => {
        const e = new Ex.Enemy(id, this.x + (i - (list.length - 1) / 2) * 70, world.groundY, world);
        e.face = this.face;
        e.spawnT = 0.5;
        world.enemies.push(e);
        world.spawnParticles(e.x, world.groundY - 30, 10, C.violet);
      });
      SKETCH.audio && SKETCH.audio.ocarina();
    }

    /* ---------------- 起手预警（玩家能不能躲开全靠它） ---------------- */
    telegraph(m, world) {
      const k = this.moveT / Math.max(0.01, this.moveWindup(m));
      this.warn = { kind: m.kind, k, m };
      void world;
    }

    drawTelegraph(ctx, world) {
      if (!this.warn || !this.move) return;
      const { kind, k } = this.warn;
      const a = 0.25 + k * 0.5;
      ctx.save();
      ctx.globalAlpha = a;
      ctx.strokeStyle = "#b4503f";
      ctx.lineWidth = 3;
      ctx.setLineDash([9, 7]);
      const gy = world.groundY;

      if (kind === "charge") {
        const dir = this.face;
        const x0 = this.x + dir * this.w * 0.5;
        const x1 = dir > 0 ? world.right : world.left;
        ctx.beginPath();
        ctx.moveTo(x0, gy - 6);
        ctx.lineTo(x1, gy - 6);
        ctx.stroke();
      } else if (kind === "slam" || kind === "burrow") {
        const r = (this.move.shockRadius || 200);
        ctx.beginPath();
        ctx.moveTo(this.x - r, gy - 4);
        ctx.lineTo(this.x + r, gy - 4);
        ctx.stroke();
        ctx.globalAlpha = a * 0.5;
        ctx.beginPath();
        ctx.ellipse(this.x, gy - 4, r, 16, 0, 0, Math.PI * 2);
        ctx.stroke();
      } else if (kind === "slash") {
        const reach = this.move.reach || 150;
        ctx.beginPath();
        ctx.moveTo(this.x, gy - this.h - 8);
        ctx.lineTo(this.x + this.face * (this.w * 0.2 + reach), gy - this.h - 8);
        ctx.lineTo(this.x + this.face * (this.w * 0.2 + reach), gy);
        ctx.stroke();
      } else if (kind === "laser") {
        ctx.globalAlpha = a * 0.8;
        ctx.beginPath();
        ctx.moveTo(this.x, this.y - this.h * 0.62);
        ctx.lineTo(this.x + this.face * 900, this.y - this.h * 0.62);
        ctx.stroke();
      }
      ctx.restore();
    }

    /* ---------------- 渲染 ---------------- */
    animName() {
      const tab = this.def.anim || {};
      if (this.dead) return "dead";
      if (this.state === "intro") return tab.idle ? "idle" : "idle";
      if (this.state === "move") {
        const m = this.move;
        const wu = this.moveWindup(m) + (m.active || 0.2) + (m.recover || 0.5);
        const k = clamp(this.moveT / Math.max(0.01, wu), 0, 1);
        // 每个招式自带姿势（巨棒横扫 sweep1/2、喷火 fire1/2、钻地 dive/erupt…）。
        // 以前写死用 anim.attack，等于把 bosses.js 里专为招式画的帧全丢了。
        const fl = m && m.frames && m.frames.length ? m.frames : (tab.attack ? tab.attack.frames : ["idle"]);
        const n = fl.length;
        const idx = Math.min(n - 1, Math.floor(k * n));
        return { name: "attack", idx, spr: fl[idx] };
      }
      if (Math.abs(this.vx) > 14) return tab.walk ? "walk" : "idle";
      return "idle";
    }

    draw(ctx) {
      const a = atlasFor(this.kind);

      this.drawTelegraph(ctx, this.world || { groundY: this.y });

      // 光束
      if (this.beam) {
        const by = this.beam.y;
        const dir = this.face;
        const len = 940;
        ctx.save();
        ctx.globalAlpha = 0.55 + Math.sin(this.beam.t * 40) * 0.2;
        ctx.fillStyle = "#c9a6e0";
        ctx.fillRect(this.x, by - 13, dir * len, 26);
        ctx.globalAlpha = 0.95;
        ctx.fillStyle = "#f7f0de";
        ctx.fillRect(this.x, by - 4, dir * len, 8);
        ctx.restore();
      }

      if (!this.burrowed) {
        if (this.state === "intro") {
          ctx.save();
          ctx.globalAlpha = clamp(1 - this.introT / 1.1, 0, 1);
          ctx.translate(0, this.introT * 30);
        }
        this.drawSprite(ctx, a, this.def.anim || {}, this.animName(), false);
        if (this.state === "intro") ctx.restore();
      } else {
        // 钻地：只露一撮土
        ctx.save();
        ctx.globalAlpha = 0.75;
        const pts = ink.ellipsePts(this.x, this.y - 4, 34, 11, 12);
        ink.shape(ctx, pts, { rand: ink.rng(3), fill: C.dune, line: C.ink, width: 2, jitter: 1.4 });
        ctx.restore();
      }
    }
  }

  /* 兜底 Boss（bosses.js 没加载时也能跑） */
  const FALLBACK_BOSS = {
    name: "???", w: 240, h: 220, bodyH: 140, hp: 300, speed: 40, score: 1000,
    contactDamage: 10, barColor: "#b4503f",
    moves: [{ id: "slash", kind: "slash", rangeMin: 0, rangeMax: 160, windup: 0.5, active: 0.2, recover: 0.6, cooldown: 1.4, damage: 14, knock: 240, weight: 1 }],
    anim: { idle: { frames: ["idle"], ms: 400 }, walk: { frames: ["walk"], ms: 200 }, attack: { frames: ["attack"], ms: 200 }, hurt: { frames: ["hurt"], ms: 999 }, dead: { frames: ["dead"], ms: 999 } },
  };

  SKETCH.Boss = Boss;
  SKETCH.BOSS_SHOT = SHOT;
  SKETCH.bossAtlas = { atlasFor, buildOne, warmUp, get cache() { return atlasCache; } };
})();
