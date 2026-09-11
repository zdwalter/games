/* ============================================================
   实体系统：玩家、怪物、投掷物、掉落物、粒子
   物理、受击判定、击退、无敌帧都在这里
   ============================================================ */
(function () {
  "use strict";
  const SKETCH = (window.SKETCH = window.SKETCH || {});
  const ink = SKETCH.ink;
  const C = ink.PALETTE;

  const GRAVITY = 2100;
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const rnd = (a, b) => a + Math.random() * (b - a);

  function overlaps(a, b) {
    return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
  }

  /* ============================================================
     基类
     ============================================================ */
  class Entity {
    constructor() {
      this.x = 0; this.y = 0;          // y = 脚底
      this.vx = 0; this.vy = 0;
      this.w = 30; this.h = 60;
      this.face = 1;
      this.grounded = true;
      this.dead = false;
      this.remove = false;
      this.animT = 0;
      this.flash = 0;
      this.hitstop = 0;
    }
    get box() {
      return { x: this.x - this.w / 2, y: this.y - this.h, w: this.w, h: this.h };
    }
    get cx() { return this.x; }
    get cy() { return this.y - this.h / 2; }
    physics(dt, world) {
      this.vy += GRAVITY * dt;
      this.x += this.vx * dt;
      this.y += this.vy * dt;
      if (this.y >= world.groundY) {
        if (!this.grounded) this.onLand && this.onLand(world);
        this.y = world.groundY;
        this.vy = 0;
        this.grounded = true;
      } else {
        this.grounded = false;
      }
      this.x = clamp(this.x, world.left + this.w / 2, world.right - this.w / 2);
      if (this.flash > 0) this.flash -= dt;
    }
    /** 播放精灵动画。animName 可以是字符串，也可以是 {name, idx} */
    drawSprite(ctx, atlas, animTable, animName, hold) {
      let forced = -1;
      let explicit = null;
      if (animName && typeof animName === "object") {
        forced = animName.idx;
        explicit = animName.spr || null;   // 直接指定帧名（Boss 的每个招式有自己的姿势）
        animName = animName.name;
      }
      // 招式专属帧：跳过 animTable，直接取这一张
      if (explicit && atlas && atlas[explicit]) {
        const sp0 = atlas[explicit];
        const sx = sp0.frames[ink.boilFrame % sp0.frames.length];
        ctx.save();
        ctx.translate(Math.round(this.x), Math.round(this.y));
        ctx.scale(this.face, 1);
        if (this.flash > 0) ctx.filter = "saturate(.2) brightness(1.9)";
        ctx.drawImage(sx.canvas, -sx.w / 2, -sx.h, sx.w, sx.h);
        ctx.restore();
        return;
      }
      const anim = animTable[animName] || animTable.idle;
      if (!anim || !atlas) return;
      const frames = anim.frames;
      const idx = forced >= 0
        ? Math.min(frames.length - 1, forced)
        : (hold ? 0 : Math.floor(this.animT / (anim.ms / 1000)) % frames.length);
      const spr = atlas[frames[idx]] || atlas[frames[0]];
      if (!spr) return;
      const s = spr.frames[ink.boilFrame % spr.frames.length];
      ctx.save();
      ctx.translate(Math.round(this.x), Math.round(this.y));
      ctx.scale(this.face, 1);
      if (this.flash > 0) ctx.filter = "saturate(.2) brightness(1.9)";
      ctx.drawImage(s.canvas, -s.w / 2, -s.h, s.w, s.h);
      ctx.restore();
    }
  }

  /* ============================================================
     玩家：林克
     ============================================================ */
  const COMBO = [
    { windup: 0.085, active: 0.085, recover: 0.15, damage: 12, knock: 170, reach: 54, yTop: -74, yBot: -26, anim: "attack", sfx: "sword" },
    { windup: 0.075, active: 0.085, recover: 0.15, damage: 14, knock: 195, reach: 58, yTop: -76, yBot: -22, anim: "attack2", sfx: "sword" },
    { windup: 0.11, active: 0.11, recover: 0.24, damage: 24, knock: 330, reach: 62, yTop: -84, yBot: -12, anim: "attack3", sfx: "sword" },
  ];

  class Player extends Entity {
    constructor() {
      super();
      this.w = 30; this.h = 104;
      this.maxHp = 100; this.hp = 100;
      this.speed = 215; this.jumpV = -640;
      this.state = "idle";
      this.st = 0;            // 当前状态计时
      this.combo = 0;         // 连招段数
      this.comboWindow = 0;
      this.attackDone = false;
      this.invuln = 0;
      this.blocking = false;
      this.item = null;
      this.score = 0;
      this.comboCount = 0;
      this.comboTimer = 0;
    }

    input(intent, world) {
      // 攻击中/受伤中不能自由移动，但可以在收招期接下一段
      const atk = this.state === "attack";
      const hurt = this.state === "hurt";

      if (this.state === "dead") return;

      // 接招
      if (atk && this.comboWindow > 0 && intent.attack && this.combo < 3) {
        this.startAttack(this.combo, world);
        return;
      }

      this.blocking = !atk && !hurt && intent.block && this.grounded;

      const canMove = !atk && !hurt && !this.blocking;
      let mv = 0;
      if (canMove) {
        if (intent.left) mv -= 1;
        if (intent.right) mv += 1;
      }
      if (this.blocking) mv *= 0.25;
      // 攻击中不要覆盖 startAttack 给的前冲速度，否则挥剑是原地不动的
      if (!atk) this.vx = mv * this.speed;

      if (mv !== 0) this.face = mv > 0 ? 1 : -1;

      if (canMove && intent.jump && this.grounded) {
        this.vy = this.jumpV;
        this.grounded = false;
        this.state = "jump";
        this.st = 0;
        SKETCH.audio && SKETCH.audio.jump();
      }

      if (!atk && !hurt && intent.attack) this.startAttack(0, world);

      if (intent.use && this.item) this.useItem(world);
    }

    startAttack(seg, world) {
      const a = COMBO[seg];
      this.state = "attack";
      this.st = 0;
      this.combo = seg + 1;
      this.attackDone = false;
      this.comboWindow = 0;
      this.blocking = false;
      this.curAtk = a;
      this.hitIds = new Set();
      if (SKETCH.audio) SKETCH.audio.sword();
      // 前冲一点点，手感更实
      this.vx = this.face * (seg === 2 ? 190 : 130);
      void world;
    }

    useItem(world) {
      const it = this.item;
      if (!it) return;
      const used = SKETCH.items.use(it, this, world);
      if (used) {
        this.item = null;
        SKETCH.audio && SKETCH.audio.throwItem();
      }
    }

    hurt(dmg, fromX, world) {
      if (this.invuln > 0 || this.state === "dead") return false;
      if (this.blocking && Math.sign(fromX - this.x) === this.face) {
        // 正面格挡
        dmg *= 0.18;
        this.vx = -this.face * 90;
        SKETCH.audio && SKETCH.audio.hitShield();
        world.spawnParticles(this.x + this.face * 22, this.y - 62, 5, "#d9a441");
      } else {
        this.face = fromX > this.x ? 1 : -1;
        this.state = "hurt";
        this.st = 0;
        this.invuln = 0.9;
        this.vx = (this.x < fromX ? -1 : 1) * 170;
        this.vy = -220;
        SKETCH.audio && SKETCH.audio.hurt();
        world.shake(9, 0.25);
        world.hitstop = 0.07;
      }
      this.hp -= dmg;
      if (this.hp <= 0) {
        this.hp = 0;
        this.state = "dead";
        this.st = 0;
        this.vx = 0;
      }
      return true;
    }

    update(dt, world) {
      this.animT += dt;
      this.st += dt;
      if (this.invuln > 0) this.invuln -= dt;
      if (this.comboTimer > 0) {
        this.comboTimer -= dt;
        if (this.comboTimer <= 0) this.comboCount = 0;
      }

      if (this.state === "attack") {
        const a = this.curAtk;
        const total = a.windup + a.active + a.recover;
        // 命中窗口
        if (this.st >= a.windup && this.st < a.windup + a.active) {
          const hb = {
            x: this.face > 0 ? this.x + 8 : this.x - 8 - a.reach,
            y: this.y + a.yTop,
            w: a.reach,
            h: a.yBot - a.yTop,
          };
          world.playerHitbox = hb;
          world.enemies.forEach((e) => {
            if (e.dead || this.hitIds.has(e.id)) return;
            if (overlaps(hb, e.box)) {
              this.hitIds.add(e.id);
              e.hurt(a.damage, this.x, world, a.knock);
              this.comboCount++;
              this.comboTimer = 1.6;
              SKETCH.audio && SKETCH.audio.comboUp(this.comboCount);
            }
          });
        }
        if (this.st >= total) {
          this.state = "idle"; this.st = 0; this.combo = 0;
        } else if (this.st >= a.windup + a.active) {
          this.comboWindow = total - this.st; // 收招期可接招
        }
        // 攻击时摩擦力
        this.vx *= 1 - Math.min(1, dt * 6);
      } else if (this.state === "hurt") {
        this.vx *= 1 - Math.min(1, dt * 3);
        if (this.st > 0.42) { this.state = "idle"; this.st = 0; }
      } else if (this.state === "dead") {
        this.vx *= 1 - Math.min(1, dt * 4);
        if (this.st > 1.4) this.remove = true;
      }

      this.physics(dt, world);
      if (this.y < world.groundY && this.state !== "attack" && this.state !== "hurt") {
        if (this.state !== "jump" && this.state !== "fall") { this.state = "jump"; this.st = 0; }
      }
      if (this.state === "jump" && this.vy > 0) this.state = "fall";
    }

    animName() {
      if (this.state === "dead") return "dead";
      if (this.state === "hurt") return "hurt";
      if (this.state === "attack") {
        const a = this.curAtk;
        // 起手帧 → 命中帧
        return this.st < a.windup + a.active * 0.5
          ? (a.anim === "attack" ? "attack" : a.anim)
          : (a.anim === "attack" ? "attack" : a.anim) + "b";
      }
      if (this.blocking) return "block";
      if (!this.grounded) return this.vy < 0 ? "jump" : "fall";
      if (Math.abs(this.vx) > 12) return "run";
      return "idle";
    }

    draw(ctx) {
      // 无敌帧闪烁
      const flick = this.invuln > 0 && Math.floor(this.invuln * 20) % 2 === 0;
      if (flick) ctx.globalAlpha = 0.45;
      this.drawSprite(ctx, SKETCH.link.atlas, SKETCH.link.anim, this.animName(), false);
      ctx.globalAlpha = 1;
    }
  }

  /* ============================================================
     怪物：行为由 monsters.js 的 DEFS[id].ai 描述驱动
     ============================================================ */
  let nextId = 1;

  class Enemy extends Entity {
    constructor(defId, x, y, world) {
      super();
      const defs = (SKETCH.monsters && SKETCH.monsters.DEFS) || {};
      const d = defs[defId] || FALLBACK[defId] || FALLBACK.bokoblin;
      this.def = d;
      this.id = nextId++;
      this.kind = defId;
      this.w = Math.max(24, d.bodyH * 0.42);
      this.h = d.bodyH;
      this.hp = d.hp; this.maxHp = d.hp;
      this.speed = d.speed;
      this.x = x; this.y = y;
      // ⚠️ 怪物表里的 windup/active/recover/cooldown 是**毫秒**，
      // 引擎内部一律用秒。这里统一换算，>20 的当作毫秒。
      const raw = Object.assign({}, d.ai);
      const toSec = (v, dflt) => {
        const n = v == null ? dflt : v;
        return n > 20 ? n / 1000 : n;
      };
      this.ai = {
        type: raw.type || "melee",
        // 竞技场里怪物必须主动来找玩家，视野给足
        sightRange: Math.max(raw.sightRange || 420, 1400),
        attackRange: raw.attackRange == null ? 48 : raw.attackRange,
        windup: toSec(raw.windup, 0.38),
        active: toSec(raw.active, 0.15),
        recover: toSec(raw.recover, 0.5),
        cooldown: toSec(raw.cooldown, 0.9),
        damage: raw.damage == null ? 8 : raw.damage,
        knock: raw.knock == null ? 140 : raw.knock,
      };
      this.state = "idle"; this.st = 0;
      this.cd = rnd(0.3, 1.0);
      this.animT = 0; this.flash = 0;
      this.hitIds = new Set();
      this.homeY = y;
      this.bob = Math.random() * Math.PI * 2;
      this.face = -1;
      this.spawnT = 0.45;   // 出场浮现时间
      this.shieldFront = this.ai.type === "shielded";
      void world;
    }

    hurt(dmg, fromX, world, knock) {
      if (this.dead) return;
      // 骷髅兵正面举盾减伤
      if (this.shieldFront && this.state !== "attack" && Math.sign(fromX - this.x) === this.face) {
        dmg *= 0.25;
        SKETCH.audio && SKETCH.audio.hitShield();
        world.spawnParticles(this.x + this.face * 18, this.y - this.h * 0.6, 4, "#cfc7bb");
      } else {
        SKETCH.audio && SKETCH.audio.enemyHurt();
        world.spawnParticles(this.x, this.y - this.h * 0.6, 5, "#b4503f");
      }
      this.hp -= dmg;
      this.flash = 0.12;
      this.state = "hurt"; this.st = 0;
      this.vx = (this.x < fromX ? -1 : 1) * (knock || 140) * 0.6;
      this.vy = -130;
      world.hitstop = Math.max(world.hitstop, dmg > 18 ? 0.075 : 0.045);
      if (this.hp <= 0) {
        this.dead = true;
        this.state = "dead"; this.st = 0;
        this.vx = (this.x < fromX ? -1 : 1) * 150;
        this.vy = -260;
        SKETCH.audio && SKETCH.audio.enemyDie();
        world.onEnemyKilled(this);
      }
    }

    update(dt, world) {
      this.animT += dt;
      this.st += dt;
      if (this.flash > 0) this.flash -= dt;
      if (this.spawnT > 0) this.spawnT -= dt;
      if (this.cd > 0) this.cd -= dt;

      const p = world.player;
      const dx = p.x - this.x;
      const dist = Math.abs(dx);
      const toward = Math.sign(dx) || 1;

      if (this.spawnT > 0) {
        this.vx *= 0.8;
        this.physics(dt, world);
        return;
      }

      if (this.state === "dead") {
        this.vx *= 1 - Math.min(1, dt * 2.5);
        this.vy += GRAVITY * dt;
        this.x += this.vx * dt; this.y += this.vy * dt;
        if (this.st > 0.9) this.remove = true;
        return;
      }

      if (this.state === "hurt") {
        this.vx *= 1 - Math.min(1, dt * 4);
        if (this.st > 0.28) { this.state = "idle"; this.st = 0; }
        this.physics(dt, world);
        return;
      }

      if (this.state === "attack") {
        const a = this.ai;
        this.vx *= 1 - Math.min(1, dt * 5);
        if (this.st >= a.windup && this.st < a.windup + a.active) {
          world.enemyAttack(this, a);
        }
        if (this.st >= a.windup + a.active + a.recover) {
          this.state = "idle"; this.st = 0; this.cd = a.cooldown;
        }
        this.physics(dt, world);
        return;
      }

      // ---- 各类型行为 ----
      const ai = this.ai;
      const canSee = dist < ai.sightRange && world.playerAlive();

      if (ai.type === "flyer") {
        this.face = toward;
        const targetY = this.homeY - 74 + Math.sin(this.animT * 2.2 + this.bob) * 12;
        this.y += (targetY - this.y) * Math.min(1, dt * 3);
        // 波浪逼近
        if (canSee) {
          this.x += toward * this.speed * dt;
          this.y += Math.sin(this.animT * 5) * 34 * dt;
        } else {
          this.x += Math.sin(this.animT * 1.4) * 26 * dt;
        }
        if (canSee && dist < ai.attackRange && this.cd <= 0) this.startAttack();
        this.x = clamp(this.x, world.left + this.w, world.right - this.w);
        return;
      }

      if (ai.type === "hopper") {
        this.face = toward;
        if (this.grounded) {
          this.vx *= 1 - Math.min(1, dt * 9);
          if (canSee && this.cd <= 0) {
            this.vy = -430;
            this.vx = toward * this.speed * 1.5;
            this.grounded = false;
            this.cd = rnd(0.9, 1.4);
          }
        }
        if (canSee && dist < ai.attackRange && this.cd <= 0) this.startAttack();
        this.physics(dt, world);
        return;
      }

      // melee / ranged / shielded
      this.face = toward;
      if (canSee) {
        if (ai.type === "ranged") {
          const want = 230;
          if (dist > want + 40) this.vx = toward * this.speed;
          else if (dist < want - 60) this.vx = -toward * this.speed * 0.9;
          else this.vx *= 1 - Math.min(1, dt * 6);
          if (this.cd <= 0 && dist < 360) this.startAttack();
        } else {
          if (dist > ai.attackRange) this.vx = toward * this.speed;
          else this.vx *= 1 - Math.min(1, dt * 8);
          if (dist < ai.attackRange && this.cd <= 0) this.startAttack();
        }
      } else {
        this.vx *= 1 - Math.min(1, dt * 3);
      }
      this.physics(dt, world);
    }

    startAttack() {
      this.state = "attack";
      this.st = 0;
      this.hitIds.clear();
      const a = this.ai;
      if (a.type === "melee" || a.type === "shielded") this.vx = this.face * 120;
    }

    animName() {
      const tab = this.def.anim || {};
      if (this.dead) return "dead";
      if (this.state === "hurt") return "hurt";
      if (this.state === "attack") {
        // 攻击动画只有一条，用时间比例把「起手 → 命中 → 收招」摊到各帧上
        const anim = tab.attack;
        const a = this.ai;
        const total = Math.max(0.001, a.windup + a.active + a.recover);
        const k = Math.min(1, this.st / total);
        const n = anim && anim.frames ? anim.frames.length : 1;
        return { name: "attack", idx: Math.min(n - 1, Math.floor(k * n)) };
      }
      if (this.ai.type === "flyer") return "fly" in tab ? "fly" : "walk";
      if (this.ai.type === "hopper" && !this.grounded) return "hop" in tab ? "hop" : "walk";
      if (Math.abs(this.vx) > 16) return "walk" in tab ? "walk" : "idle";
      return "idle";
    }

    draw(ctx) {
      const atlas = SKETCH.monsters && SKETCH.monsters.atlas;
      const a = atlas && atlas[this.kind];
      // 出场：从纸里浮出来
      if (this.spawnT > 0) {
        ctx.save();
        ctx.globalAlpha = 1 - this.spawnT / 0.45;
        ctx.translate(0, this.spawnT * 26);
      }
      this.drawSprite(ctx, a, this.def.anim || {}, this.animName(), false);
      if (this.spawnT > 0) ctx.restore();

      // 血条
      if (!this.dead && this.hp < this.maxHp) {
        const bw = Math.max(26, this.w + 10);
        const bx = this.x - bw / 2;
        const by = this.y - this.h - 14;
        ctx.save();
        ctx.globalAlpha = 0.9;
        ink.shape(ctx, ink.rectPts(bx, by, bw, 5, 2), { rand: Math.random, fill: "#efe3c6", line: C.ink, width: 1.3, jitter: 0.4, soft: false });
        const fw = (bw - 2) * clamp(this.hp / this.maxHp, 0, 1);
        if (fw > 1) {
          ink.shape(ctx, ink.rectPts(bx + 1, by + 1, fw, 3, 1), { rand: Math.random, fill: "#b4503f", line: "#b4503f", width: 0, jitter: 0.3, soft: false });
        }
        ctx.restore();
      }
    }
  }

  /* ============================================================
     投掷物 / 掉落物 / 粒子
     ============================================================ */
  class Projectile extends Entity {
    constructor(o) {
      super();
      Object.assign(this, {
        w: 14, h: 14, life: 3, damage: 8, knock: 120, owner: "enemy",
        gravity: 0, spin: 0, kind: "rock", pierce: false,
      }, o);
      this.startX = this.x;
      this.startY = this.y;
    }
    update(dt, world) {
      this.life -= dt;
      if (this.life <= 0) this.remove = true;
      this.vy += this.gravity * dt;
      this.x += this.vx * dt;
      this.y += this.vy * dt;
      this.animT += dt;
      if (this.hitGround && this.y >= world.groundY) { this.onGround && this.onGround(world); this.remove = true; }
      if (this.x < world.left - 40 || this.x > world.right + 40) { this.onGround && this.onGround(world); this.remove = true; }

      const b = { x: this.x - this.w / 2, y: this.y - this.h, w: this.w, h: this.h };
      if (this.owner === "player") {
        world.enemies.forEach((e) => {
          if (e.dead || this.hitIds.has(e.id)) return;
          if (overlaps(b, e.box)) {
            this.hitIds.add(e.id);
            e.hurt(this.damage, this.x, world, this.knock);
            if (!this.pierce) this.remove = true;
          }
        });
      } else {
        if (world.playerAlive() && overlaps(b, world.player.box)) {
          world.player.hurt(this.damage, this.x, world);
          this.remove = true;
        }
      }
    }
    draw(ctx) {
      ctx.save();
      if (this.boomerang) {
        ctx.translate(this.x, this.y - 8);
        ctx.rotate(this.animT * 18);
        ink.shape(ctx, [[-9, -9], [9, -9], [5, 0], [9, 9], [-9, 9], [-5, 0]], {
          rand: ink.rng(7), fill: C.brown, line: C.ink, width: 2, jitter: 1,
        });
      } else {
        ctx.translate(this.x, this.y - 8);
        if (this.kind === "arrow") {
          ink.stroke(ctx, [[-14, 0], [10, 0]], { rand: ink.rng(3), width: 2.2, detail: 2 });
          ink.shape(ctx, [[10, -4], [18, 0], [10, 4]], { rand: ink.rng(4), fill: C.stoneDark, line: C.ink, width: 1.6, jitter: 0.6 });
        } else {
          const r = this.radius || 8;
          // Boss 的弹幕带一层光晕，看得清才好躲
          if (this.glow) {
            ctx.save();
            ctx.globalAlpha = 0.42;
            ctx.fillStyle = this.glow;
            ctx.beginPath();
            ctx.arc(0, 0, r * 1.85, 0, Math.PI * 2);
            ctx.fill();
            ctx.restore();
          }
          ink.shape(ctx, ink.ellipsePts(0, 0, r, r, 10), {
            rand: ink.rng(5), fill: this.color || C.stone, line: C.ink, width: 2, jitter: 1,
          });
          ink.shape(ctx, ink.ellipsePts(-r * 0.3, -r * 0.3, r * 0.3, r * 0.3, 7), {
            rand: ink.rng(6), fill: "#f7f0de", line: "#f7f0de", width: 0, jitter: 0.4, soft: false, fillAlpha: 0.5,
          });
        }
      }
      ctx.restore();
    }
  }

  class Pickup extends Entity {
    constructor(x, y, type) {
      super();
      this.x = x; this.y = y;
      this.w = 26; this.h = 26;
      this.type = type;
      this.vy = -260;
      this.vx = rnd(-70, 70);
      this.age = 0;
      this.gravity = 1;
    }
    update(dt, world) {
      this.age += dt;
      this.vy += GRAVITY * dt;
      this.x += this.vx * dt;
      this.y += this.vy * dt;
      if (this.y > world.groundY) { this.y = world.groundY; this.vy *= -0.42; this.vx *= 0.6; if (Math.abs(this.vy) < 40) this.vy = 0; }
      this.x = clamp(this.x, world.left + 16, world.right - 16);
      if (this.age > 22) this.remove = true;
      if (world.playerAlive() && overlaps(this.box, world.player.box) && this.age > 0.35) {
        world.player.item = this.type;
        this.remove = true;
        SKETCH.audio && SKETCH.audio.pickup();
        world.spawnParticles(this.x, this.y - 12, 8, C.gold);
      }
    }
    draw(ctx) {
      const bobY = Math.sin(this.age * 4) * 3;
      ctx.save();
      ctx.translate(this.x, this.y - 16 + bobY);
      if (this.age > 18 && Math.floor(this.age * 8) % 2 === 0) ctx.globalAlpha = 0.4;
      SKETCH.items.drawIcon(ctx, this.type, 0, 0, 1);
      ctx.restore();
    }
  }

  class Particle {
    constructor(x, y, vx, vy, color, size, life) {
      this.x = x; this.y = y; this.vx = vx; this.vy = vy;
      this.color = color; this.size = size; this.life = life; this.max = life;
    }
    update(dt) {
      this.vy += 1400 * dt;
      this.x += this.vx * dt;
      this.y += this.vy * dt;
      this.life -= dt;
    }
    draw(ctx) {
      const t = this.life / this.max;
      ctx.save();
      ctx.globalAlpha = Math.max(0, t) * 0.9;
      ctx.fillStyle = this.color;
      ctx.beginPath();
      ctx.ellipse(this.x, this.y, this.size * t, this.size * t * 0.8, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  /** 挥剑残影 */
  class Slash {
    constructor(x, y, face, radius, life) {
      this.x = x; this.y = y; this.face = face;
      this.r = radius; this.life = life; this.max = life;
    }
    update(dt) { this.life -= dt; }
    draw(ctx) {
      const t = 1 - this.life / this.max;
      ctx.save();
      ctx.translate(this.x, this.y);
      ctx.scale(this.face, 1);
      ctx.globalAlpha = (1 - t) * 0.75;
      const a0 = -1.15 + t * 1.5;
      ctx.beginPath();
      ctx.arc(0, 0, this.r, a0 - 0.85, a0 + 0.5);
      ctx.strokeStyle = "#f7f0de";
      ctx.lineWidth = 9 * (1 - t) + 3;
      ctx.lineCap = "round";
      ctx.stroke();
      ctx.strokeStyle = C.ink;
      ctx.lineWidth = 1.6;
      ctx.stroke();
      ctx.restore();
    }
  }

  /* ============================================================
     后备定义（monsters.js 还没加载时也能跑）
     ============================================================ */
  const FALLBACK = {
    bokoblin: {
      name: "波克布林", w: 130, h: 130, bodyH: 76, hp: 28, speed: 58, score: 100,
      anim: { idle: { frames: ["idle"], ms: 400 }, walk: { frames: ["walk"], ms: 200 }, attack: { frames: ["attack"], ms: 200 }, hurt: { frames: ["hurt"], ms: 999 }, dead: { frames: ["dead"], ms: 999 } },
      ai: { type: "melee", attackRange: 48, windup: 0.36, active: 0.15, recover: 0.5, damage: 8, knock: 150, cooldown: 0.9 },
    },
    octorok: {
      name: "章鱼怪", w: 130, h: 130, bodyH: 62, hp: 34, speed: 40, score: 120,
      anim: { idle: { frames: ["idle"], ms: 400 }, walk: { frames: ["walk"], ms: 220 }, attack: { frames: ["attack"], ms: 200 }, hurt: { frames: ["hurt"], ms: 999 }, dead: { frames: ["dead"], ms: 999 } },
      ai: { type: "ranged", attackRange: 240, windup: 0.5, active: 0.15, recover: 0.6, damage: 9, knock: 130, cooldown: 1.6 },
    },
    keese: {
      name: "蝙蝠", w: 110, h: 110, bodyH: 40, hp: 16, speed: 130, score: 80,
      anim: { idle: { frames: ["idle"], ms: 300 }, fly: { frames: ["walk"], ms: 150 }, walk: { frames: ["walk"], ms: 150 }, attack: { frames: ["attack"], ms: 180 }, hurt: { frames: ["hurt"], ms: 999 }, dead: { frames: ["dead"], ms: 999 } },
      ai: { type: "flyer", attackRange: 46, windup: 0.2, active: 0.2, recover: 0.4, damage: 6, knock: 120, cooldown: 1.1 },
    },
    chuchu: {
      name: "丘丘", w: 120, h: 120, bodyH: 54, hp: 46, speed: 52, score: 110,
      anim: { idle: { frames: ["idle"], ms: 420 }, walk: { frames: ["walk"], ms: 220 }, hop: { frames: ["walk"], ms: 200 }, attack: { frames: ["attack"], ms: 220 }, hurt: { frames: ["hurt"], ms: 999 }, dead: { frames: ["dead"], ms: 999 } },
      ai: { type: "hopper", attackRange: 44, windup: 0.3, active: 0.16, recover: 0.45, damage: 10, knock: 160, cooldown: 1.2 },
    },
    stalfos: {
      name: "骷髅兵", w: 140, h: 150, bodyH: 92, hp: 80, speed: 34, score: 220,
      anim: { idle: { frames: ["idle"], ms: 460 }, walk: { frames: ["walk"], ms: 260 }, attack: { frames: ["attack"], ms: 240 }, hurt: { frames: ["hurt"], ms: 999 }, dead: { frames: ["dead"], ms: 999 } },
      ai: { type: "shielded", attackRange: 56, windup: 0.5, active: 0.18, recover: 0.7, damage: 15, knock: 260, cooldown: 1.4 },
    },
  };

  SKETCH.entities = { Entity, Player, Enemy, Projectile, Pickup, Particle, Slash, overlaps, FALLBACK, clamp, rnd, GRAVITY };
})();
