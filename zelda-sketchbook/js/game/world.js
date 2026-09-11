/* ============================================================
   世界：关卡、波次、战斗结算
   流程：关卡开场 → 3 波小怪 → Boss → 过关（或阵亡）
   ============================================================ */
(function () {
  "use strict";
  const SKETCH = (window.SKETCH = window.SKETCH || {});
  const ink = SKETCH.ink;
  const C = ink.PALETTE;
  const Ex = SKETCH.entities;
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

  const STATE = {
    TITLE: "title",
    INTRO: "levelintro",     // 关卡名横幅
    PLAYING: "playing",
    WAVECLEAR: "waveclear",
    BOSSWARN: "bosswarn",    // Boss 出场
    LEVELCLEAR: "levelclear",
    GAMEOVER: "gameover",
    VICTORY: "victory",
  };

  class World {
    constructor() {
      this.W = 960;
      this.H = 540;
      this.groundY = 452;
      this.left = 48;
      this.right = 912;

      this.player = null;
      this.enemies = [];
      this.projectiles = [];
      this.pickups = [];
      this.particles = [];
      this.slashes = [];

      this.hitstop = 0;
      this.shakeT = 0;
      this.shakeAmp = 0;
      this.slowT = 0;
      this.timeScale = 1;

      this.levelIndex = 0;
      this.level = null;
      this.waveIndex = 0;      // 0..2 小怪波；>=3 表示 Boss 波
      this.spawnQueue = [];
      this.spawnT = 0;
      this.spawnGap = 1;
      this.boss = null;
      this.bossSpawned = false;

      this.state = STATE.TITLE;
      this.stateT = 0;
      this.score = 0;
      this.combo = 0;
      this.toasts = [];
      this.playerHitbox = null;

      this.bgKey = null;
      this.bg = null;
      this.level = SKETCH.levels ? SKETCH.levels.get(0) : null;
    }

    /* ---------------- 关卡流程 ---------------- */
    reset(levelIndex) {
      this.player = new Ex.Player();
      this.player.x = 300;
      this.player.y = this.groundY;
      this.enemies = [];
      this.projectiles = [];
      this.pickups = [];
      this.particles = [];
      this.slashes = [];
      this.score = 0;
      this.combo = 0;
      this.toasts = [];
      this.slowT = 0;
      this.boss = null;
      this.bossSpawned = false;
      this.levelIndex = levelIndex || 0;
      this.level = SKETCH.levels.get(this.levelIndex);
      // 体力上限随关卡成长（第 1 关 100 → 第 10 关 235）
      this.player.maxHp = this.level.hpMax || 100;
      this.player.hp = this.player.maxHp;
      this.waveIndex = 0;
      this.spawnQueue = [];
      this.buildBackground(this.level.bg);
      this.state = STATE.INTRO;
      this.stateT = 0;
      this.toast("第 " + this.level.id + " 关 · " + this.level.name, 2400);
    }

    get levelCount() { return SKETCH.levels.count; }
    get waveCount() { return this.level ? this.level.waves.length : 0; }
    get isBossWave() { return this.level && this.waveIndex >= this.level.waves.length; }
    get totalWaves() { return this.level ? this.level.waves.length + 1 : 5; }

    startWave(i) {
      this.waveIndex = i;
      if (i >= this.level.waves.length) {
        this.state = STATE.BOSSWARN;
        this.stateT = 0;
        this.toast("⚠ " + (this.level.bossName || "BOSS"), 2600);
        SKETCH.audio && SKETCH.audio.waveStart();
        return;
      }
      const w = this.level.waves[i];
      this.spawnQueue = w.list.slice();
      this.spawnGap = w.gap;
      this.spawnT = 0.3;
      this.toast("第 " + (i + 1) + " 波 · " + w.label);
      SKETCH.audio && SKETCH.audio.waveStart();
      this.state = STATE.PLAYING;
      this.stateT = 0;
    }

    spawnBoss() {
      const B = SKETCH.Boss || Ex.Boss;
      if (!B) return;
      this.boss = new B(this.level.boss, this);
      this.bossSpawned = true;
      this.enemies.push(this.boss);
      this.spawnParticles(this.boss.x, this.groundY - 60, 26, C.violet);
      this.shake(14, 0.5);
      this.state = STATE.PLAYING;
      this.stateT = 0;
    }

    nextLevel() {
      if (this.levelIndex + 1 >= this.levelCount) {
        this.state = STATE.VICTORY;
        this.stateT = 0;
        SKETCH.audio && SKETCH.audio.victory();
        return;
      }
      const keepScore = this.score;
      const prevHp = this.player.hp;
      const prevMax = this.player.maxHp || 100;
      this.reset(this.levelIndex + 1);
      this.score = keepScore;
      // ⚠️ 要拿"新关卡"的上限来算：reset() 已经换过 maxHp 了。
      // 残血比例带过去，再补给到至少九成，顺便把上限提升亮出来。
      const newMax = this.player.maxHp;
      const ratio = prevMax > 0 ? prevHp / prevMax : 1;
      this.player.hp = Math.min(newMax, Math.max(newMax * ratio + 30, newMax * 0.92));
      this.toast("体力上限提升到 " + newMax + " · 回复 " + Math.round(this.player.hp), 2600);
    }

    playerAlive() { return this.player && this.player.state !== "dead"; }

    toast(text, ms) {
      this.toasts.push({ text, t: (ms || 2000) / 1000 });
      if (this.toasts.length > 3) this.toasts.shift();
    }

    shake(amp, t) {
      this.shakeAmp = Math.max(this.shakeAmp, amp);
      this.shakeT = Math.max(this.shakeT, t);
    }

    slowTime(sec) { this.slowT = Math.max(this.slowT, sec); }

    /* ---------------- 战斗 ---------------- */
    spawnParticles(x, y, n, color) {
      for (let i = 0; i < n; i++) {
        const a = Math.random() * Math.PI * 2;
        const sp = 60 + Math.random() * 260;
        this.particles.push(new Ex.Particle(
          x, y, Math.cos(a) * sp, Math.sin(a) * sp - 90,
          color, 2.5 + Math.random() * 3.5, 0.35 + Math.random() * 0.45
        ));
      }
    }

    explode(x, y, radius, damage) {
      this.spawnParticles(x, y, 26, "#d9a441");
      this.spawnParticles(x, y, 16, "#b4503f");
      this.shake(16, 0.4);
      this.hitstop = Math.max(this.hitstop, 0.06);
      SKETCH.audio && SKETCH.audio.explosion();
      this.enemies.forEach((e) => {
        if (e.dead) return;
        const d = Math.hypot(e.cx - x, e.cy - y);
        if (d < radius) e.hurt(damage * (1 - (d / radius) * 0.45), x, this, 260);
      });
    }

    enemyAttack(e, ai) {
      if (ai.type === "ranged") {
        if (e.hitIds.has("shot")) return;
        e.hitIds.add("shot");
        const dir = Math.sign(this.player.x - e.x) || 1;
        const dx = this.player.x - e.x;
        const dy = (this.player.y - 50) - (e.y - e.h * 0.7);
        const t = Math.max(0.45, Math.abs(dx) / 380);
        const p = new Ex.Projectile({
          x: e.x + dir * 18, y: e.y - e.h * 0.72,
          vx: dx / t, vy: dy / t - 0.5 * 900 * t,
          gravity: 900, life: 3, damage: ai.damage, knock: ai.knock,
          owner: "enemy", kind: "rock", hitGround: true, w: 16, h: 16,
        });
        p.hitIds = new Set();
        this.projectiles.push(p);
        return;
      }
      if (e.hitIds.has("p")) return;
      const reach = ai.type === "shielded" ? 54 : 44;
      const hb = {
        x: e.face > 0 ? e.x + 4 : e.x - 4 - reach,
        y: e.y - e.h - 4, w: reach, h: e.h * 0.9,
      };
      if (Ex.overlaps(hb, this.player.box)) {
        e.hitIds.add("p");
        this.player.hurt(ai.damage, e.x, this);
        this.slashes.push(new Ex.Slash(e.x + e.face * 20, e.y - e.h * 0.6, e.face, 30, 0.16));
      }
    }

    onEnemyKilled(e) {
      const def = e.def;
      const pts = (def.score || 100) * (1 + (this.combo > 0 ? Math.min(this.combo, 10) * 0.05 : 0));
      this.score += Math.round(pts);
      this.combo++;
      this.comboT = 2.2;
      this.spawnParticles(e.x, e.y - e.h * 0.5, 12, C.ink);
      const chance = e.kind === "stalfos" ? 0.95 : 0.45;
      if (Math.random() < chance) {
        this.pickups.push(new Ex.Pickup(e.x, e.y - 30, SKETCH.items.rollDrop(this.player)));
      }
    }

    onBossKilled(boss) {
      this.score += boss.score || 1000;
      this.spawnParticles(boss.x, boss.y - boss.h * 0.5, 40, C.gold);
      this.spawnParticles(boss.x, boss.y - boss.h * 0.5, 24, C.red);
      this.shake(20, 0.8);
      this.hitstop = 0.12;
      // Boss 必掉两件道具，其中一件是药水
      this.pickups.push(new Ex.Pickup(boss.x - 34, boss.y - 40, "potion"));
      this.pickups.push(new Ex.Pickup(boss.x + 34, boss.y - 40, SKETCH.items.rollDrop(this.player)));
      this.state = STATE.LEVELCLEAR;
      this.stateT = 0;
      if (SKETCH.levels) SKETCH.levels.markCleared(this.level.id, this.score);
    }

    /* ---------------- 更新 ---------------- */
    update(dt, intent) {
      if (this.slowT > 0) { this.slowT -= dt; this.timeScale = 0.38; }
      else this.timeScale = 1;
      let sdt = dt * this.timeScale;

      if (this.hitstop > 0) { this.hitstop -= dt; sdt *= 0.06; }
      if (this.shakeT > 0) { this.shakeT -= dt; if (this.shakeT <= 0) this.shakeAmp = 0; }
      if (this.comboT > 0) { this.comboT -= dt; if (this.comboT <= 0) this.combo = 0; }

      this.toasts.forEach((t) => (t.t -= dt));
      this.toasts = this.toasts.filter((t) => t.t > 0);

      const live = [STATE.PLAYING, STATE.WAVECLEAR, STATE.BOSSWARN, STATE.LEVELCLEAR];
      if (live.indexOf(this.state) >= 0) {
        this.playerHitbox = null;
        if (this.player && !this.player.remove) this.player.input(intent, this);
        if (this.player) this.player.update(sdt, this);

        this.enemies.forEach((e) => e.update(sdt, this));
        this.separateEnemies();
        this.projectiles.forEach((p) => p.update(sdt, this));
        this.pickups.forEach((p) => p.update(sdt, this));
        this.particles.forEach((p) => p.update(sdt));
        this.slashes.forEach((s) => s.update(sdt));

        this.enemies = this.enemies.filter((e) => !e.remove);
        if (this.boss && this.boss.remove) this.boss = null;
        this.projectiles = this.projectiles.filter((p) => !p.remove);
        this.pickups = this.pickups.filter((p) => !p.remove);
        this.particles = this.particles.filter((p) => p.life > 0);
        this.slashes = this.slashes.filter((s) => s.life > 0);
      }

      this.stateT += dt;

      switch (this.state) {
        case STATE.INTRO:
          if (this.stateT > 2.0) { this.stateT = 0; this.startWave(0); }
          break;

        case STATE.BOSSWARN:
          if (this.stateT > 2.0) { this.stateT = 0; this.spawnBoss(); }
          break;

        case STATE.PLAYING: {
          if (!this.playerAlive()) {
            this.state = STATE.GAMEOVER;
            this.stateT = 0;
            SKETCH.audio && SKETCH.audio.gameOver();
            break;
          }
          const alive = this.enemies.filter((e) => !e.dead).length;
          if (this.isBossWave) {
            // Boss 死了由 onBossKilled 切状态，这里不用管
          } else if (this.spawnQueue.length) {
            this.spawnT -= dt;
            if (this.spawnT <= 0 && alive < 6) {
              const kind = this.spawnQueue.shift();
              const fromLeft = Math.random() < 0.5;
              const x = fromLeft ? this.left + 40 : this.right - 40;
              const e = new Ex.Enemy(kind, x, this.groundY, this);
              e.face = fromLeft ? 1 : -1;
              this.enemies.push(e);
              this.spawnParticles(x, this.groundY - 20, 10, C.smoke);
              this.spawnT = this.spawnGap;
            }
          } else if (alive === 0) {
            this.state = STATE.WAVECLEAR;
            this.stateT = 0;
          }
          break;
        }

        case STATE.WAVECLEAR:
          if (this.stateT > 1.6) { this.stateT = 0; this.startWave(this.waveIndex + 1); }
          break;

        case STATE.LEVELCLEAR:
          if (this.stateT > 2.6) { this.stateT = 0; this.nextLevel(); }
          break;

        default:
          break;
      }
    }

    /** 怪物之间互相挤开，不然会叠成一坨（Boss 和飞行怪不参与） */
    separateEnemies() {
      const list = this.enemies.filter(
        (e) => !e.dead && e.spawnT <= 0 && e.ai && e.ai.type !== "flyer" && !e.isBoss
      );
      for (let i = 0; i < list.length; i++) {
        for (let j = i + 1; j < list.length; j++) {
          const a = list[i], b = list[j];
          const min = (a.w + b.w) * 0.6;
          const d = b.x - a.x;
          const ad = Math.abs(d);
          if (ad < min && ad > 0.01) {
            const push = (min - ad) * 0.5;
            const sg = Math.sign(d) || 1;
            a.x -= sg * push * 0.5;
            b.x += sg * push * 0.5;
          }
        }
      }
      list.forEach((e) => { e.x = clamp(e.x, this.left + e.w / 2, this.right - e.w / 2); });
    }

    /* ---------------- 背景 ---------------- */
    buildBackground(key) {
      key = key || "plains";
      if (this.bg && this.bgKey === key) return;
      const cv = document.createElement("canvas");
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      cv.width = this.W * dpr;
      cv.height = this.H * dpr;
      const c = cv.getContext("2d");
      c.scale(dpr, dpr);

      if (SKETCH.backgrounds && SKETCH.backgrounds.paint) {
        SKETCH.backgrounds.paint(c, key, 1);
      } else {
        c.fillStyle = "#f7f0de";
        c.fillRect(0, 0, this.W, this.H);
        const rand = ink.rng(7);
        ink.shape(c, [[-40, this.groundY], [1000, this.groundY], [1000, 540], [-40, 540]],
          { rand, fill: C.dune, line: C.ink, width: 3, jitter: 1.6 });
      }
      this.bg = { canvas: cv, dpr };
      this.bgKey = key;
    }

    /* ---------------- 渲染 ---------------- */
    draw(ctx) {
      if (!this.bg) this.buildBackground(this.level ? this.level.bg : "plains");

      ctx.save();
      if (this.shakeT > 0) {
        const k = this.shakeT * 3;
        ctx.translate((Math.random() - 0.5) * this.shakeAmp * k, (Math.random() - 0.5) * this.shakeAmp * k);
      }

      ctx.drawImage(this.bg.canvas, 0, 0, this.bg.canvas.width, this.bg.canvas.height, 0, 0, this.W, this.H);

      if (this.slowT > 0) {
        ctx.save();
        ctx.globalAlpha = 0.16;
        ctx.fillStyle = "#4a7aa6";
        ctx.fillRect(0, 0, this.W, this.H);
        ctx.restore();
      }

      const drawables = [];
      this.pickups.forEach((p) => drawables.push(p));
      this.enemies.forEach((e) => drawables.push(e));
      if (this.player) drawables.push(this.player);
      drawables.sort((a, b) => (a.y - b.y) || (a === this.player ? 1 : -1));
      drawables.forEach((d) => {
        d.draw(ctx);
        ctx.globalAlpha = 1;
      });

      this.projectiles.forEach((p) => p.draw(ctx));
      this.particles.forEach((p) => p.draw(ctx));
      this.slashes.forEach((s) => s.draw(ctx));

      ctx.restore();
    }
  }

  SKETCH.world = { World, STATE };
})();
