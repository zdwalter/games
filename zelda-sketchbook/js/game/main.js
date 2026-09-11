/* ============================================================
   主循环、输入、状态机
   ============================================================ */
(function () {
  "use strict";
  const SKETCH = (window.SKETCH = window.SKETCH || {});

  const cv = document.getElementById("stage");
  const ctx = cv.getContext("2d");
  const world = new SKETCH.world.World();
  const overlay = document.getElementById("overlay");
  const ovTitle = document.getElementById("ovTitle");
  const ovSub = document.getElementById("ovSub");
  const ovStats = document.getElementById("ovStats");
  const ovBtn = document.getElementById("ovBtn");
  const ovBtn2 = document.getElementById("ovBtn2");
  const hint = document.getElementById("hint");

  let last = performance.now();
  let clock = 0;
  let paused = false;
  let started = false;
  let frozen = false;   // 冻结更新但继续渲染，用于逐帧验收
  let brain = null;     // AI 接管时的"大脑"
  let aiProfile = "normal";
  let pendingLevel = 0; // 下次开始时从第几关起

  /* ---------- 画布自适应 ---------- */
  function fit() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    cv.width = Math.round(world.W * dpr);
    cv.height = Math.round(world.H * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.imageSmoothingEnabled = true;
  }
  window.addEventListener("resize", fit);

  /* ---------- 输入 ---------- */
  const held = Object.create(null);
  const pressed = Object.create(null);

  const KEYMAP = {
    ArrowLeft: "left", KeyA: "left",
    ArrowRight: "right", KeyD: "right",
    ArrowUp: "jump", KeyW: "jump", Space: "jump",
    KeyJ: "attack", KeyZ: "attack",
    KeyK: "use", KeyX: "use",
    KeyL: "block", KeyC: "block", ShiftLeft: "block", ShiftRight: "block",
  };

  function setKey(code, down, e) {
    const a = KEYMAP[code];
    if (a) {
      if (down && !held[a]) pressed[a] = true;
      held[a] = down;
      if (e) e.preventDefault();
      return true;
    }
    return false;
  }

  window.addEventListener("keydown", (e) => {
    SKETCH.audio && SKETCH.audio.init();
    if (e.repeat) { setKey(e.code, true, e); return; }
    if (setKey(e.code, true, e)) return;
    if (e.code === "Escape" || e.code === "KeyP") {
      if (started && world.state !== "gameover" && world.state !== "victory") togglePause();
      e.preventDefault();
    }
    if (e.code === "KeyI") {
      if (!e.repeat) toggleAI();
      e.preventDefault();
      return;
    }
    if (e.code === "Enter") {
      if (!started || world.state === "gameover" || world.state === "victory") begin();
    }
  });
  window.addEventListener("keyup", (e) => setKey(e.code, false, e));
  window.addEventListener("blur", () => {
    for (const k in held) held[k] = false;
  });

  /* ---------- 触屏按钮 ---------- */
  document.querySelectorAll("[data-key]").forEach((el) => {
    const a = el.dataset.key;
    const on = (e) => { e.preventDefault(); SKETCH.audio && SKETCH.audio.init(); if (!held[a]) pressed[a] = true; held[a] = true; el.classList.add("on"); };
    const off = (e) => { e.preventDefault(); held[a] = false; el.classList.remove("on"); };
    el.addEventListener("touchstart", on, { passive: false });
    el.addEventListener("touchend", off, { passive: false });
    el.addEventListener("touchcancel", off, { passive: false });
    el.addEventListener("mousedown", on);
    el.addEventListener("mouseup", off);
    el.addEventListener("mouseleave", off);
  });

  /* ---------- 状态 ---------- */
  /* ---------- 关卡选择 ---------- */
  function renderLevelGrid(interactive) {
    const grid = document.getElementById("levelGrid");
    if (!grid) return;
    const prog = SKETCH.levels.loadProgress();
    grid.innerHTML = "";
    grid.classList.toggle("show", !!interactive);
    if (!interactive) return;
    SKETCH.levels.LIST.forEach((lv, i) => {
      const locked = lv.id > prog.unlocked;
      const best = prog.cleared[lv.id];
      const b = document.createElement("button");
      b.type = "button";
      b.className = "lv" + (locked ? " lv--locked" : "") + (best ? " lv--done" : "");
      b.disabled = locked;
      b.innerHTML =
        '<span class="lv-n">' + lv.id + '</span>' +
        '<span class="lv-name">' + (locked ? "？？？" : lv.name) + '</span>' +
        '<span class="lv-boss">' + (locked ? "" : lv.bossName) + '</span>' +
        '<span class="lv-hp">' + (locked ? "" : "♥ " + (lv.hpMax || 100)) + '</span>' +
        (best ? '<span class="lv-best">' + best + '</span>' : "");
      if (!locked) {
        b.addEventListener("click", () => {
          SKETCH.audio && SKETCH.audio.uiClick();
          begin(i);
        });
      }
      grid.appendChild(b);
    });
  }

  function showOverlay(kind) {
    overlay.classList.add("show");
    overlay.dataset.kind = kind;
    const prog = SKETCH.levels.loadProgress();
    const lv = world.level || SKETCH.levels.get(0);
    renderLevelGrid(kind === "title" || kind === "victory" || kind === "gameover");

    if (kind === "title") {
      ovTitle.textContent = "纸上对决";
      ovSub.textContent = "十关 · 每关一个 Boss · 点关卡直接进";
      ovStats.innerHTML = "";
      ovBtn.textContent = "从第 " + prog.unlocked + " 关开始";
      ovBtn2.style.display = prog.unlocked > 1 ? "" : "none";
      ovBtn2.textContent = "从头开始";
      pendingLevel = Math.min(prog.unlocked - 1, SKETCH.levels.count - 1);
    } else if (kind === "gameover") {
      ovTitle.textContent = "剑掉了";
      ovSub.textContent = "第 " + lv.id + " 关 · " + lv.name + " —— 倒在这里了";
      ovStats.innerHTML = statsHtml();
      ovBtn.textContent = "重打这一关";
      ovBtn2.style.display = "";
      ovBtn2.textContent = "回到手绘本";
    } else if (kind === "victory") {
      const total = Object.keys(prog.cleared).length;
      ovTitle.textContent = "十关通关";
      ovSub.textContent = total >= SKETCH.levels.count ? "连最后一关都打完了，本子可以合上了" : "这一次走到了最后";
      ovStats.innerHTML = statsHtml();
      ovBtn.textContent = "选关重打";
      ovBtn2.style.display = "";
      ovBtn2.textContent = "回到手绘本";
    } else if (kind === "pause") {
      ovTitle.textContent = "歇一会儿";
      ovSub.textContent = "第 " + lv.id + " 关 · " + lv.name;
      ovStats.innerHTML = "";
      ovBtn.textContent = "继续";
      ovBtn2.style.display = "";
      ovBtn2.textContent = "重打这一关";
    }
  }

  function statsHtml() {
    const p = world.player;
    return (
      '<div class="ov-row"><b>' + world.score + '</b><span>总分</span></div>' +
      '<div class="ov-row"><b>' + (world.level ? world.level.id : 1) + '/' + SKETCH.levels.count + '</b><span>打到第几关</span></div>' +
      '<div class="ov-row"><b>' + (p ? Math.round(p.hp) : 0) + '</b><span>剩余体力</span></div>'
    );
  }

  function hideOverlay() { overlay.classList.remove("show"); }

  function begin(levelIndex) {
    SKETCH.audio && SKETCH.audio.init();
    SKETCH.audio && SKETCH.audio.resume();
    world.reset(levelIndex == null ? pendingLevel : levelIndex);
    started = true;
    paused = false;
    hideOverlay();
    hint.classList.add("fade");
    if (brain) brain.reset();
    if (SKETCH.audio && SKETCH.audio.music) SKETCH.audio.music.start();
    setMusicIntensity(0);
  }

  function togglePause() {
    paused = !paused;
    if (paused) {
      showOverlay("pause");
      if (SKETCH.audio && SKETCH.audio.music) SKETCH.audio.music.stop();
    } else {
      hideOverlay();
      if (SKETCH.audio && SKETCH.audio.music) SKETCH.audio.music.start();
    }
  }

  let lastMusicIntensity = -1;
  function setMusicIntensity(v) {
    if (!SKETCH.audio || !SKETCH.audio.music) return;
    const q = Math.round(v * 5) / 5;          // 量化，别每帧都改配器
    if (q === lastMusicIntensity) return;
    lastMusicIntensity = q;
    SKETCH.audio.music.setIntensity(q);
  }

  /* ---------- AI 接管 ---------- */
  const aiBtn = document.getElementById("aiBtn");
  const aiLevelBtn = document.getElementById("aiLevel");

  function syncAI() {
    if (aiBtn) {
      aiBtn.textContent = brain ? "🤖 AI 接管中" : "🤖 让 AI 打";
      aiBtn.setAttribute("aria-pressed", String(!!brain));
      aiBtn.classList.toggle("on", !!brain);
    }
    if (aiLevelBtn) {
      aiLevelBtn.textContent = SKETCH.ai.PROFILES[aiProfile].label;
      aiLevelBtn.title = SKETCH.ai.PROFILES[aiProfile].desc;
    }
  }

  function toggleAI(on) {
    const want = on === undefined ? !brain : !!on;
    if (want) {
      if (!started) begin();
      brain = new SKETCH.ai.Brain(world, aiProfile);
      SKETCH.audio && SKETCH.audio.uiClick();
      hint.classList.add("fade");
    } else {
      brain = null;
    }
    syncAI();
  }

  if (aiBtn) aiBtn.addEventListener("click", () => toggleAI());
  if (aiLevelBtn) {
    aiLevelBtn.addEventListener("click", () => {
      const keys = Object.keys(SKETCH.ai.PROFILES);
      aiProfile = keys[(keys.indexOf(aiProfile) + 1) % keys.length];
      if (brain) brain.setProfile(aiProfile);
      SKETCH.audio && SKETCH.audio.uiClick();
      syncAI();
    });
  }

  const muteBtn = document.getElementById("mute");
  let muted = false;
  function syncMute() {
    if (!muteBtn) return;
    muteBtn.textContent = muted ? "🔇 静音中" : "🔊 声音开";
    muteBtn.setAttribute("aria-pressed", String(muted));
  }
  if (muteBtn) {
    muteBtn.addEventListener("click", () => {
      muted = !muted;
      SKETCH.audio && SKETCH.audio.init();
      SKETCH.audio && SKETCH.audio.setMuted(muted);
      syncMute();
    });
    syncMute();
  }

  ovBtn.addEventListener("click", () => {
    SKETCH.audio && SKETCH.audio.uiClick();
    const k = overlay.dataset.kind;
    if (k === "pause") { paused = false; hideOverlay(); }
    else if (k === "gameover") { begin(world.levelIndex); }
    else if (k === "victory") { showOverlay("title"); }
    else begin(pendingLevel);
  });
  ovBtn2.addEventListener("click", () => {
    SKETCH.audio && SKETCH.audio.uiClick();
    const k = overlay.dataset.kind;
    if (k === "pause") { begin(world.levelIndex); }
    else if (k === "title") { begin(0); }
    else window.location.href = "index.html";
  });

  /* ---------- 主循环 ---------- */
  function frame(now) {
    const dtRaw = (now - last) / 1000;
    last = now;
    const dt = Math.min(dtRaw, 1 / 30);
    clock += dt;

    SKETCH.ink.tickBoil(dt);

    if (started && !paused && !frozen) {
      try {
      let intent;
      if (brain) {
        intent = brain.think(dt);
      } else {
        intent = {
          left: !!held.left, right: !!held.right,
          jump: !!pressed.jump, attack: !!pressed.attack,
          block: !!held.block, use: !!pressed.use,
        };
      }
      world.update(dt, intent);

      if (world.state === "gameover" && !overlay.classList.contains("show")) {
        showOverlay("gameover");
        if (SKETCH.audio && SKETCH.audio.music) SKETCH.audio.music.stop();
      }
      if (world.state === "victory" && !overlay.classList.contains("show")) {
        showOverlay("victory");
        if (SKETCH.audio && SKETCH.audio.music) SKETCH.audio.music.stop();
      }

      // 音乐强度跟着场面走
      const alive = world.enemies.filter((e) => !e.dead).length;
      const lowHp = world.player ? 1 - world.player.hp / world.player.maxHp : 0;
      setMusicIntensity(Math.min(1, alive / 5 * 0.6 + lowHp * 0.6));
      } catch (err) {
        // 单帧出错不能让整个循环停掉（否则画面直接全黑）
        if (!window.__gameErrShown) {
          window.__gameErrShown = true;
          console.error("游戏循环出错：", err);
        }
      }
    }

    for (const k in pressed) delete pressed[k];

    try {
      ctx.clearRect(0, 0, world.W, world.H);
      world.draw(ctx);
      if (started) {
        SKETCH.hud.draw(ctx, world, clock, brain);
        if (brain) SKETCH.ai.drawThought(ctx, brain, world);
      }
    } catch (err) {
      if (!window.__drawErrShown) { window.__drawErrShown = true; console.error("渲染出错：", err); }
    }

    requestAnimationFrame(frame);
  }

  /* ---------- 启动 ---------- */
  fit();
  SKETCH.link.build();
  if (SKETCH.monsters && SKETCH.monsters.build) SKETCH.monsters.build();
  // 注意：不要在这里 SKETCH.bosses.build()，10 只 Boss 全建会卡住启动十几秒。
  // 改成打到哪关画哪只（boss.js 里按需构建），其余在空闲时预热。
  world.buildBackground();
  showOverlay("title");
  syncAI();
  if (SKETCH.bossAtlas && SKETCH.bossAtlas.warmUp) setTimeout(() => SKETCH.bossAtlas.warmUp(), 1200);
  requestAnimationFrame(frame);

  /* ---------- 测试用钩子 ---------- */
  window.__game = {
    world,
    begin,
    get started() { return started; },
    spawn(kind, x) {
      const e = new SKETCH.entities.Enemy(kind, x == null ? 640 : x, world.groundY, world);
      world.enemies.push(e);
      return e;
    },
    clearEnemies() { world.enemies.length = 0; },
    setHp(v) { if (world.player) world.player.hp = v; },
    give(type) { if (world.player) world.player.item = type; },
    useItem() { if (world.player) world.player.useItem(world); },
    freeze(v) { frozen = !!v; },
    ai(on, level) {
      if (level) aiProfile = level;
      toggleAI(on);
      return brain ? { level: aiProfile, goal: brain.goal } : null;
    },
    get brain() { return brain; },
    aiPlan(n, dt) {
      // 让 AI 接管并快进若干帧，方便自动化验收
      if (!brain) toggleAI(true);
      const out = [];
      for (let i = 0; i < (n || 60); i++) {
        const it = brain.think(dt || 1 / 60);
        world.update(dt || 1 / 60, it);
        if (i % 30 === 0) out.push(brain.goal);
      }
      return out;
    },
    get frozen() { return frozen; },
    step(n, dt) {
      // 手动推进若干帧，方便逐帧验收
      const intent = { left: !!held.left, right: !!held.right, jump: false, attack: false, block: !!held.block, use: false };
      for (let i = 0; i < (n || 1); i++) world.update(dt || 1 / 60, intent);
    },
    press(a) { pressed[a] = true; held[a] = true; },
    release(a) { held[a] = false; },
    skipTo(waveIndex) { world.startWave(waveIndex); },
    level(i) { return SKETCH.levels.get(i); },
    startLevel(i) { begin(i); },
    spawnBoss(i) { world.reset(i); world.state = "playing"; world.spawnBoss(); return world.boss; },
    winLevel() {
      if (world.boss) world.boss.hurt(99999, world.player.x, world);
      return world.state;
    },
    unlockAll() { SKETCH.levels.saveProgress({ unlocked: 10, cleared: {} }); },
    face(v) { if (world.player) world.player.face = v; },
    setX(v) { if (world.player) world.player.x = v; },
  };
})();
