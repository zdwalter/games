/* ============================================================
   纸上对决 · 音效引擎（纯代码合成，零素材文件）

   所有声音都由振荡器 / 噪声缓冲 + 滤波器 + 包络实时合成，
   没有一个外部音频文件。

   信号图：
     音效 ─→ sfxBus ─┐
     音乐 ─→ musicGain┼─→ master(0.35) ─→ compressor ─→ destination
     混响送 ─→ revSend┘

   约束：
     · 没有 AudioContext / 没有 init() 时全部静默返回，绝不抛异常
     · 每个音都有 attack(≥3ms) 与 release，增益不瞬跳 → 不会有咔嗒
     · 每个发声节点都在 onended + 时间戳兜底里 disconnect，连打不泄漏
   ============================================================ */
(function () {
  "use strict";

  const SKETCH = (window.SKETCH = window.SKETCH || {});

  /* ---------- 电平常量 ---------- */
  const MASTER_LEVEL = 0.35; // 总输出（克制）
  const SFX_LEVEL = 0.9; // 音效总线
  const MUSIC_LEVEL = 0.17; // 音乐总线（明显低于音效，不能盖过音效）
  const EPS = 0.0001; // 指数斜坡终点，不能是 0
  const MIN_ATK = 0.003; // 最小 attack 3ms，防咔嗒
  const MAX_VOICES = 36; // 单次触发允许的振荡器数上限
  const REG_SWEEP_MS = 4000; // 兜底回收周期
  const REG_CAP = 4000; // 极端情况的硬上限（连打 200 次也不会碰到，真实游戏更不可能）
  const STALL_GRACE = 20; // context 卡死时，这么久之后放弃等它

  /* ---------- 运行时状态 ---------- */
  let ctx = null;
  let master = null;
  let comp = null;
  let sfxBus = null;
  let musicGain = null;
  let revSend = null;
  let noiseBuf = null;
  let muted = false;
  let voicesInCall = 0;

  /* 发声节点登记表：onended 为主，时钟/墙钟兜底，双保险不泄漏 */
  const reg = new Set();
  let statCreated = 0;
  let statReclaimed = 0;
  let statEvicted = 0;

  function track(node, endTime) {
    const rec = { node: node, end: endTime, born: wallNow(), dead: false };
    reg.add(rec);
    statCreated++;
    try {
      node.onended = function () {
        kill(rec);
      };
    } catch (e) {
      /* 环境不支持 onended → 交给 sweep */
    }
    return rec;
  }

  function wallNow() {
    return typeof performance !== "undefined" && performance.now
      ? performance.now() / 1000
      : Date.now() / 1000;
  }

  function kill(rec) {
    if (!rec || rec.dead) return;
    rec.dead = true;
    reg.delete(rec);
    try {
      rec.node.disconnect();
    } catch (e) {}
  }

  /* 回收策略（三层，任何一层命中都安全）：
     1. 音频时钟越过预定结束点 → 正常回收
     2. context 被挂起 / 卡死、音频时钟不前进时，用墙钟兜底，
        但必须等足够久（STALL_GRACE），否则会把还挂在队列里的音符掐掉
     3. 极端堆积时按创建顺序硬淘汰，保证内存有界 */
  function sweep() {
    if (!reg.size || !ctx) return;
    const audioNow = ctx.currentTime;
    const wall = wallNow();
    const stalled = ctx.state !== "running";
    const dead = [];
    reg.forEach(function (rec) {
      if (rec.dead) return;
      if (rec.end <= audioNow) dead.push(rec);
      else if (stalled && wall - rec.born > STALL_GRACE) dead.push(rec);
    });
    for (let i = 0; i < dead.length; i++) {
      statReclaimed++;
      kill(dead[i]);
    }
    // 硬上限，保证连打到天荒地老也不会无限增长
    if (reg.size > REG_CAP) {
      let over = reg.size - REG_CAP;
      reg.forEach(function (rec) {
        if (over-- > 0) {
          statEvicted++;
          kill(rec);
        }
      });
    }
  }

  /* ---------- 小工具 ---------- */
  function rnd(a, b) {
    return a + Math.random() * (b - a);
  }

  function clamp(v, a, b) {
    v = +v;
    if (!isFinite(v)) v = a;
    return v < a ? a : v > b ? b : v;
  }

  function now() {
    return ctx ? ctx.currentTime : 0;
  }

  function t0() {
    return ctx.currentTime + 0.004; // 留一点调度余量
  }

  function freqOf(midi) {
    return 440 * Math.pow(2, (midi - 69) / 12);
  }

  function noteHz(str) {
    const m = /^([A-Ga-g])([b#]?)(-?\d)$/.exec(str || "");
    if (!m) return 0;
    const base = { c: 0, d: 2, e: 4, f: 5, g: 7, a: 9, b: 11 }[
      m[1].toLowerCase()
    ];
    const semi = base + (m[2] === "#" ? 1 : m[2] === "b" ? -1 : 0);
    return 440 * Math.pow(2, (12 * (parseInt(m[3], 10) + 1) + semi - 69) / 12);
  }

  /* ---------- 节点工厂 ---------- */
  function makeNoise(seconds) {
    const len = Math.max(1, Math.floor(ctx.sampleRate * seconds));
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = buf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) {
      const w = Math.random() * 2 - 1;
      last = 0.7 * last + 0.3 * w; // 轻微低通，白噪不那么扎耳
      d[i] = last * 0.92;
    }
    return buf;
  }

  function noiseSrc(when, dur, loop) {
    const s = ctx.createBufferSource();
    s.buffer = noiseBuf;
    s.loop = !!loop;
    s.playbackRate.value = rnd(0.94, 1.06);
    if (loop) s.start(when, rnd(0, 0.3));
    else {
      s.start(when, rnd(0, 0.3));
      s.stop(when + dur + 0.01);
    }
    return s;
  }

  function osc(type, hz, when) {
    const o = ctx.createOscillator();
    o.type = type || "sine";
    if (hz > 0) o.frequency.setValueAtTime(Math.max(0.02, hz), when);
    return o;
  }

  function filter(type, hz, q, when) {
    const f = ctx.createBiquadFilter();
    f.type = type;
    f.frequency.setValueAtTime(Math.max(20, hz), when);
    f.Q.setValueAtTime(Math.max(0.0001, q == null ? 1 : q), when);
    return f;
  }

  /* 包络：从 EPS 线性 attack 到峰值，再平滑指数衰减回 EPS。
     两端都不瞬跳，所以不会有咔嗒声。 */
  function shape(gain, when, atk, dur, peak, floor, reverse) {
    const p = Math.max(EPS, peak);
    const fl = Math.max(EPS, floor == null ? EPS : floor);
    const a = Math.max(MIN_ATK, atk);
    const d = Math.max(a + 0.01, dur);
    gain.gain.cancelScheduledValues(when);
    gain.gain.setValueAtTime(fl, when);
    if (reverse) gain.gain.exponentialRampToValueAtTime(p, when + a);
    else gain.gain.linearRampToValueAtTime(p, when + a);
    gain.gain.exponentialRampToValueAtTime(fl, when + a + d);
    return gain;
  }

  function envGain(when, atk, dur, peak, floor, reverse) {
    return shape(ctx.createGain(), when, atk, dur, peak, floor, reverse);
  }

  function connectAll(head, parts, dest) {
    let node = head;
    for (let i = 0; i < parts.length; i++) {
      node.connect(parts[i]);
      node = parts[i];
    }
    node.connect(dest);
  }

  /* 一次性发声体：osc → [filter] → 增益包络 → dest */
  function voice(o, when, atk, dur, peak, filterNode, dest) {
    if (voicesInCall > MAX_VOICES) {
      try {
        o.disconnect();
      } catch (e) {}
      return null;
    }
    voicesInCall++;
    const g = envGain(when, atk, dur, peak, EPS);
    let head = o;
    if (filterNode) {
      o.connect(filterNode);
      head = filterNode;
    }
    head.connect(g);
    g.connect(dest || sfxBus);
    const end = when + Math.max(MIN_ATK, atk) + Math.max(dur, atk) + 0.04;
    o.start(when);
    o.stop(end);
    track(o, end + 0.05);
    track(g, end + 0.05);
    if (filterNode) track(filterNode, end + 0.05);
    return g;
  }

  /* 音高滑音（可往返，用于回旋镖的多普勒感） */
  function glide(o, when, dur, from, to, roundTrip) {
    const p = o.frequency;
    const a = Math.max(20, from);
    const b = Math.max(20, to);
    p.cancelScheduledValues(when);
    p.setValueAtTime(a, when);
    if (roundTrip) {
      p.exponentialRampToValueAtTime(b, when + dur * 0.5);
      p.exponentialRampToValueAtTime(a, when + dur);
    } else {
      p.exponentialRampToValueAtTime(b, when + dur);
    }
  }

  /* 噪声爆破：带通/高通噪声 + 扫频 + 包络 */
  function burst(when, dur, peak, type, from, to, q, dest) {
    const s = noiseSrc(when, dur);
    const f = filter(type, from, q, when);
    if (to && Math.abs(to - from) > 1) {
      f.frequency.exponentialRampToValueAtTime(Math.max(30, to), when + dur);
    }
    const g = envGain(when, Math.min(0.012, dur * 0.3), dur, peak, EPS, true);
    s.connect(f);
    f.connect(g);
    g.connect(dest || sfxBus);
    const end = when + dur + 0.06;
    track(s, end);
    track(f, end);
    track(g, end);
    return g;
  }

  /* 共享混响送音（短延迟反馈网，给笛声/拾取一点空间感） */
  function reverb(g, amount) {
    if (!revSend) return;
    try {
      const send = ctx.createGain();
      send.gain.value = amount;
      g.connect(send);
      send.connect(revSend);
      window.setTimeout(function () {
        try {
          send.disconnect();
        } catch (e) {}
      }, 4000);
    } catch (e) {}
  }

  /* ============================================================
     音效定义
     ============================================================ */

  const FX = {
    /* 挥剑破空：短促白噪扫频 */
    sword: function () {
      const w = t0();
      burst(w, 0.15, 0.5, "bandpass", 3800, 900, 1.6);
      burst(w + 0.012, 0.085, 0.2, "highpass", 2000, 1300, 0.9);
    },

    /* 刀砍中肉身：闷响 + 短噪声 */
    hit: function () {
      const w = t0();
      const o = osc("sine", 195, w);
      glide(o, w, 0.11, 195, 60);
      voice(o, w, 0.004, 0.13, 0.6);
      burst(w, 0.055, 0.32, "bandpass", 1100, 340, 1.0);
    },

    /* 砍在盾牌上：金属脆响（非谐分音 + 高频噪声） */
    hitShield: function () {
      const w = t0();
      [1840, 2610, 3480].forEach(function (f, i) {
        const o = osc("triangle", f, w);
        glide(o, w, 0.3 - i * 0.05, f, f * 0.96);
        voice(o, w, 0.003, 0.32 - i * 0.06, 0.28 / (i + 1));
      });
      burst(w, 0.16, 0.36, "highpass", 3400, 2600, 0.8);
    },

    /* 起跳：上滑音 */
    jump: function () {
      const w = t0();
      const o = osc("triangle", 200, w);
      glide(o, w, 0.19, 200, 680);
      voice(o, w, 0.005, 0.2, 0.4);
      burst(w, 0.07, 0.11, "highpass", 900, 1700, 0.7);
    },

    /* 落地：短闷响 */
    land: function () {
      const w = t0();
      const o = osc("sine", 150, w);
      glide(o, w, 0.13, 150, 52);
      voice(o, w, 0.004, 0.15, 0.52);
      burst(w, 0.05, 0.18, "lowpass", 620, 300, 0.9);
    },

    /* 玩家受伤：下滑音 + 噪声 */
    hurt: function () {
      const w = t0();
      const o = osc("sawtooth", 430, w);
      glide(o, w, 0.3, 430, 138);
      const f = filter("lowpass", 1500, 4, w);
      f.frequency.exponentialRampToValueAtTime(420, w + 0.3);
      voice(o, w, 0.006, 0.32, 0.32, f);
      burst(w + 0.01, 0.16, 0.22, "bandpass", 1300, 420, 1.0);
    },

    /* 怪物受伤：更低更糙 */
    enemyHurt: function () {
      const w = t0();
      const o = osc("square", 255, w);
      glide(o, w, 0.22, 255, 96);
      const f = filter("lowpass", 1100, 5, w);
      f.frequency.exponentialRampToValueAtTime(320, w + 0.22);
      voice(o, w, 0.005, 0.24, 0.24, f);
      burst(w, 0.11, 0.24, "bandpass", 800, 260, 1.2);
    },

    /* 怪物死亡：下滑 + 碎裂噪声 */
    enemyDie: function () {
      const w = t0();
      const o = osc("sawtooth", 330, w);
      glide(o, w, 0.6, 330, 46);
      const f = filter("lowpass", 1400, 3, w);
      f.frequency.exponentialRampToValueAtTime(260, w + 0.6);
      voice(o, w, 0.008, 0.62, 0.3, f);
      const o2 = osc("triangle", 92, w + 0.02);
      glide(o2, w + 0.02, 0.5, 92, 40);
      voice(o2, w + 0.02, 0.01, 0.52, 0.28);
      burst(w + 0.06, 0.42, 0.28, "bandpass", 2200, 500, 1.4);
      burst(w + 0.18, 0.3, 0.14, "highpass", 2600, 1400, 0.9);
    },

    /* 扔出道具：短促风声 */
    throwItem: function () {
      const w = t0();
      burst(w, 0.15, 0.3, "bandpass", 700, 2400, 1.1);
      const o = osc("triangle", 300, w);
      glide(o, w, 0.15, 300, 780);
      voice(o, w, 0.006, 0.16, 0.15);
    },

    /* 爆炸：低频冲击 + 长噪声尾巴 */
    explosion: function () {
      const w = t0();
      const o = osc("sine", 155, w);
      glide(o, w, 0.7, 155, 28);
      voice(o, w, 0.004, 0.75, 0.95);
      const o2 = osc("sawtooth", 84, w + 0.01);
      glide(o2, w + 0.01, 0.5, 84, 30);
      voice(o2, w + 0.01, 0.006, 0.55, 0.28, filter("lowpass", 500, 2, w));
      burst(w, 0.1, 0.55, "bandpass", 2600, 800, 0.9);
      burst(w + 0.02, 1.1, 0.46, "lowpass", 1500, 220, 0.8);
      burst(w + 0.3, 1.0, 0.22, "lowpass", 600, 120, 0.7);
    },

    /* 射箭：短高音破空 */
    arrow: function () {
      const w = t0();
      burst(w, 0.18, 0.28, "bandpass", 1500, 3400, 1.7);
      const o = osc("triangle", 900, w);
      glide(o, w, 0.14, 900, 1550);
      voice(o, w, 0.004, 0.15, 0.13);
    },

    /* 回旋镖：带多普勒感的旋转音 */
    boomerang: function () {
      const w = t0();
      const dur = 0.75;
      let dest = sfxBus;
      if (ctx.createStereoPanner) {
        const p = ctx.createStereoPanner();
        p.pan.setValueAtTime(-0.85, w);
        p.pan.linearRampToValueAtTime(0.85, w + dur * 0.5);
        p.pan.linearRampToValueAtTime(-0.45, w + dur);
        p.connect(sfxBus);
        track(p, w + dur + 0.1);
        dest = p;
      }
      const f = filter("bandpass", 800, 4, w);
      f.frequency.setValueAtTime(700, w);
      f.frequency.linearRampToValueAtTime(1600, w + dur * 0.5);
      f.frequency.linearRampToValueAtTime(760, w + dur);
      const o = osc("sawtooth", 480, w);
      glide(o, w, dur, 470, 780, true); // 音高往返 → 多普勒
      const g = envGain(w, 0.02, dur, 0.22, EPS, true);
      o.connect(f);
      f.connect(g);
      g.connect(dest);
      const end = w + dur + 0.05;
      o.start(w);
      o.stop(end);
      track(o, end + 0.05);
      track(f, end + 0.05);
      track(g, end + 0.05);
      // 一点旋转的空气声
      const s = noiseSrc(w, dur);
      const nf = filter("bandpass", 2200, 1.2, w);
      const ng = envGain(w, 0.05, dur, 0.08, EPS, true);
      s.connect(nf);
      nf.connect(ng);
      ng.connect(dest);
      track(s, end + 0.05);
      track(nf, end + 0.05);
      track(ng, end + 0.05);
    },

    /* 喝药水：上扬的咕嘟声 */
    potion: function () {
      const w = t0();
      for (let i = 0; i < 6; i++) {
        const t = w + i * 0.075;
        const hz = 300 * Math.pow(1.16, i) * rnd(0.97, 1.05);
        const o = osc("sine", hz, t);
        glide(o, t, 0.07, hz * 0.82, hz * 1.35);
        voice(o, t, 0.004, 0.085, 0.18);
        if (i % 2 === 0) burst(t, 0.045, 0.09, "bandpass", 1500 + i * 220, 900, 3);
      }
      burst(w + 0.5, 0.16, 0.11, "bandpass", 2600, 4200, 1.2);
    },

    /* 拾取物品：清脆三音上行 */
    pickup: function () {
      const w = t0();
      [76, 81, 88].forEach(function (m, i) {
        const t = w + i * 0.075;
        const g = voice(osc("triangle", freqOf(m), t), t, 0.004, 0.2, 0.24);
        voice(osc("sine", freqOf(m + 12), t), t, 0.004, 0.16, 0.1);
        if (g) reverb(g, 0.16);
      });
    },

    /* 时之笛：悠长笛音 + 混响感 */
    ocarina: function () {
      const w = t0();
      const dur = 1.25;
      [0, 0.16].forEach(function (off, k) {
        const root = k === 0 ? freqOf(74) : freqOf(81); // D5 / A5
        const t = w + off;
        if (voicesInCall > MAX_VOICES) return;
        voicesInCall++;
        const lp = filter("lowpass", 2400, 1.2, t);
        const g = envGain(t, 0.07, dur, 0.24, EPS, true);
        const a = osc("sine", root, t);
        const b = osc("triangle", root * 2.002, t);
        const vib = osc("sine", 5.2, t);
        const vg = ctx.createGain();
        vg.gain.value = root * 0.006; // 吹奏颤音
        vib.connect(vg);
        vg.connect(a.frequency);
        vg.connect(b.frequency);
        const bg = ctx.createGain();
        bg.gain.value = 0.04; // 气息噪声
        const br = noiseSrc(t, dur);
        br.connect(bg);
        bg.connect(g);
        a.connect(lp);
        b.connect(lp);
        lp.connect(g);
        g.connect(sfxBus);
        const end = t + dur + 0.05;
        [a, b, vib, br].forEach(function (o) {
          o.start(t);
          o.stop(end);
          track(o, end + 0.05);
        });
        [lp, g, vg, bg].forEach(function (n) {
          track(n, end + 0.05);
        });
        reverb(g, 0.28);
      });
    },

    /* 新一波开始：号角式 */
    waveStart: function () {
      const w = t0();
      [62, 69].forEach(function (m, i) {
        const t = w + i * 0.12;
        const dur = i === 0 ? 0.22 : 0.5;
        if (voicesInCall > MAX_VOICES) return;
        voicesInCall++;
        const lp = filter("lowpass", 700, 1.4, t);
        lp.frequency.exponentialRampToValueAtTime(i === 0 ? 2200 : 3000, t + 0.12);
        const g = envGain(t, 0.02, dur, 0.28, EPS, true);
        const o1 = osc("sawtooth", freqOf(m), t);
        const o2 = osc("sawtooth", freqOf(m) * 1.005, t);
        const o3 = osc("square", freqOf(m + 12), t);
        o1.connect(lp);
        o2.connect(lp);
        o3.connect(lp);
        lp.connect(g);
        g.connect(sfxBus);
        const end = t + dur + 0.05;
        [o1, o2, o3].forEach(function (o) {
          o.start(t);
          o.stop(end);
          track(o, end + 0.05);
        });
        track(lp, end + 0.05);
        track(g, end + 0.05);
      });
      burst(w + 0.12, 0.4, 0.09, "bandpass", 1800, 2600, 0.8);
    },

    /* 通关：上行琶音 */
    victory: function () {
      const w = t0();
      const seq = [74, 77, 79, 81, 84, 86, 89, 93];
      seq.forEach(function (m, i) {
        const t = w + i * 0.105;
        const dur = i === seq.length - 1 ? 0.9 : 0.34;
        const g = voice(osc("triangle", freqOf(m), t), t, 0.006, dur, 0.24);
        voice(osc("sine", freqOf(m + 12), t), t, 0.006, dur * 0.7, 0.1);
        if (g) reverb(g, 0.18);
      });
    },

    /* 失败：下行的、有点悲伤的短句 */
    gameOver: function () {
      const w = t0();
      let t = w;
      [
        [69, 0.34],
        [65, 0.34],
        [62, 0.34],
        [57, 1.25],
      ].forEach(function (n) {
        const m = n[0];
        const dur = n[1];
        const lp = filter("lowpass", 1500, 1.1, t);
        const g = envGain(t, 0.03, dur, 0.22, EPS, true);
        const o1 = osc("triangle", freqOf(m), t);
        const o2 = osc("sine", freqOf(m - 12), t);
        o1.connect(lp);
        o2.connect(lp);
        lp.connect(g);
        g.connect(sfxBus);
        const end = t + dur + 0.04;
        [o1, o2].forEach(function (o) {
          o.start(t);
          o.stop(end);
          track(o, end + 0.05);
        });
        track(lp, end + 0.05);
        track(g, end + 0.05);
        reverb(g, 0.2);
        t += dur * 0.78;
      });
    },

    /* 界面点击 */
    uiClick: function () {
      const w = t0();
      const o = osc("sine", 1500, w);
      glide(o, w, 0.02, 1500, 980);
      voice(o, w, 0.003, 0.045, 0.18);
      burst(w, 0.02, 0.09, "highpass", 3000, 2400, 0.7);
    },
  };

  /* 连击数提升：音高随 n 升高 */
  function comboUp(n) {
    const i = clamp(n, 1, 40) - 1;
    const m = 76 + Math.min(24, i * 2); // E5 起步，最多升两个八度
    const w = t0();
    const g = voice(osc("triangle", freqOf(m), w), w, 0.004, 0.17, 0.22);
    voice(osc("sine", freqOf(m + 7), w), w, 0.004, 0.12, 0.09);
    if (g) reverb(g, 0.12);
  }

  /* 炸弹引信：持续嘶嘶声，返回可 stop 的对象 */
  function makeFuse() {
    const api = { stopped: false, stop: function () {}, disconnect: function () {} };
    if (!ctx) return api;

    const w = t0();
    const s = noiseSrc(w, 0, true);
    const hp = filter("highpass", 1600, 0.7, w);
    const bp = filter("bandpass", 3600, 1.1, w);
    const g = ctx.createGain();
    g.gain.setValueAtTime(EPS, w);
    g.gain.linearRampToValueAtTime(0.2, w + 0.06);
    // 火花抖动
    const lfo = osc("square", 13, w);
    const lg = ctx.createGain();
    lg.gain.value = 0.06;
    lfo.connect(lg);
    lg.connect(g.gain);
    s.connect(hp);
    hp.connect(bp);
    bp.connect(g);
    g.connect(sfxBus);
    lfo.start(w);

    let cleaned = false;
    function clean() {
      if (cleaned) return;
      cleaned = true;
      try {
        const t = ctx.currentTime;
        g.gain.cancelScheduledValues(t);
        g.gain.setValueAtTime(Math.max(EPS, g.gain.value), t);
        g.gain.exponentialRampToValueAtTime(EPS, t + 0.08);
      } catch (e) {}
      window.setTimeout(function () {
        try {
          s.stop();
        } catch (e) {}
        try {
          lfo.stop();
        } catch (e) {}
        [s, hp, bp, g, lfo, lg].forEach(function (node) {
          try {
            node.disconnect();
          } catch (e) {}
        });
      }, 160);
    }

    api.stop = function () {
      api.stopped = true;
      clean();
    };
    api.disconnect = function () {
      api.stopped = true;
      clean();
    };
    // 登记一个远期时间戳，万一没人 stop 也不会永久占着
    track(s, w + 30);
    track(lfo, w + 30);
    track(g, w + 30);
    return api;
  }

  /* ============================================================
     背景音乐
     D 小调五声音阶（D F G A C）
     和弦圈：Dm - Bb - F - C  （每个 4 小节）
     16 小节结构：A(melA 1-8) → B(melB 9-16)，高强度换成 melC
     每小节 8 个八分格
     ============================================================ */

  const MUSIC = {
    bpmBase: 96,
    bpmTop: 122,

    melA: [
      "A4-A4-C5-", "G4---F4-", "F4-F4-A4-", "G4---A4-",
      "A4-C5-D5-", "C5---A4-", "G4-F4-G4-", "F4------",
    ],
    melB: [
      "A4-A4-C5-", "G4---F4-", "F4-F4-A4-", "G4---A4-",
      "D5-D5-C5-", "A4---F4-", "G4-F4-A4-", "D4------",
    ],
    melC: [
      "A4-C5-D5-C5-A4-", "C5-D5-C5-A4-G4-", "F4-G4-A4-C5-A4-", "G4-A4-G4-F4-G4-",
      "D5-C5-A4-C5-D5-F5", "C5-A4-G4-F4-G4-", "A4-C5-G4-F4-G4-", "D4-F4-G4-A4-D5-",
    ],
    bassA: [
      "D2------", "D2------", "A2------", "A2------",
      "Bb1-----", "Bb1-----", "F2------", "F2------",
      "D2------", "D2------", "A2------", "A2------",
      "Bb1-----", "C2------", "D2------", "D2------",
    ],
    bassB: [
      "D2-D2-A2-D2-", "D2-D2-A2-D2-", "A2-A2-E2-A2-", "A2-A2-E2-A2-",
      "Bb1-Bb1-F2-Bb1", "Bb1-Bb1-F2-Bb1", "F2-F2-C2-F2-", "F2-F2-C2-F2-",
      "D2-D2-A2-D2-", "D2-D2-A2-D2-", "A2-A2-E2-A2-", "A2-A2-E2-A2-",
      "Bb1-Bb1-F2-Bb1", "C2-C2-G2-C2-", "D2-D2-A2-C3-", "D2-D2-A2-D2-",
    ],
    percA: [
      "K---k---", "--------", "K---k---", "S-------",
      "K---k---", "--------", "K---k---", "S-------",
      "K---k---", "--------", "K---k---", "S-------",
      "K---k---", "--------", "K---K---", "S-------",
    ],
    percB: [
      "K-h-h-h-", "h-h-h-h-", "K-h-h-h-", "h-h-h-h-",
      "K-h-h-h-", "h-h-h-h-", "K-h-h-h-", "h-h-h-h-",
      "K-h-h-h-", "h-h-h-h-", "K-h-h-h-", "h-h-h-h-",
      "K-h-h-h-", "h-h-h-h-", "K-K-K-h-", "S-S-S-S-",
    ],
  };

  /* 谱面字符串 → 每格一个标记。
     一个音名可能是 2~3 个字符（"A4" / "Bb1"），所以这里做标记化：
     八分格数组的第 i 项要么是 "A4"，要么是 "-"（休止 / 延音）。 */
  function patSrc(name, bar) {
    return MUSIC[name][bar % 16] || "";
  }

  const patCache = {};
  function pat(name, bar) {
    const key = name + bar;
    if (!patCache[key]) {
      const src = patSrc(name, bar);
      const arr = new Array(8);
      let col = 0;
      for (let i = 0; i < src.length && col < 8; i++) {
        const c = src[i];
        if (c === "-") {
          arr[col++] = "-";
        } else if (/[A-Ga-g]/.test(c)) {
          let tok = c;
          if (/[b#]/.test(src[i + 1] || "")) tok += src[++i];
          if (/\d/.test(src[i + 1] || "")) tok += src[++i];
          arr[col++] = tok;
        }
        /* 其它字符忽略 */
      }
      for (let i = 0; i < 8; i++) if (arr[i] === undefined) arr[i] = "-";
      patCache[key] = arr;
    }
    return patCache[key];
  }

  const music = {
    playing: false,
    intensity: 0.5,
    target: 0.5,
    phase: 0, // 八分格计数
    nextTime: 0,
    timer: 0,
    bus: null,
    busCtx: null, // bus 所属的 context，用于换 context 后重建
    lookahead: 0.3, // 调度预读窗口（秒）；离线渲染验收会临时调大
  };

  function musicBus() {
    if (!musicGain) return null;
    // bus 必须和当前 ctx 同属一个图：换 context 后必须重建，
    // 否则 connect() 会抛 "belonging to a different audio context"。
    if (!music.bus || music.busCtx !== ctx) {
      try {
        if (music.bus) music.bus.disconnect();
      } catch (e) {}
      music.bus = ctx.createGain();
      music.bus.gain.value = 1;
      music.bus.connect(musicGain);
      music.busCtx = ctx;
    }
    return music.bus;
  }

  function melVoice(bus, t, hz, dur, k, spark) {
    if (!hz || voicesInCall > MAX_VOICES) return;
    voicesInCall++;
    const lp = filter("lowpass", 1100 + k * 2600, 1.1, t);
    const g = envGain(t, 0.018, dur, (spark ? 0.15 : 0.28) * (0.75 + k * 0.35), EPS, true);
    const o1 = osc("triangle", hz, t);
    const o2 = osc("sine", hz * 2, t);
    const o2g = ctx.createGain();
    o2g.gain.value = 0.2 + k * 0.2;
    const vib = osc("sine", 4.6, t);
    const vg = ctx.createGain();
    vg.gain.value = hz * 0.004;
    vib.connect(vg);
    vg.connect(o1.frequency);
    o1.connect(lp);
    o2.connect(o2g);
    o2g.connect(lp);
    lp.connect(g);
    g.connect(bus);
    const end = t + dur + 0.05;
    [o1, o2, vib].forEach(function (o) {
      o.start(t);
      o.stop(end);
      track(o, end + 0.05);
    });
    [lp, g, o2g, vg].forEach(function (n) {
      track(n, end + 0.05);
    });
  }

  function bassVoice(bus, t, hz, dur, k) {
    if (!hz || voicesInCall > MAX_VOICES) return;
    voicesInCall++;
    const lp = filter("lowpass", 300 + k * 420, 1.0, t);
    lp.frequency.linearRampToValueAtTime(190, t + dur * 0.8);
    const g = envGain(t, 0.012, dur, 0.4, EPS, true);
    const o1 = osc("triangle", hz, t);
    const o2 = osc("sine", hz * 0.5, t);
    o1.connect(lp);
    o2.connect(lp);
    lp.connect(g);
    g.connect(bus);
    const end = t + dur + 0.05;
    [o1, o2].forEach(function (o) {
      o.start(t);
      o.stop(end);
      track(o, end + 0.05);
    });
    [lp, g].forEach(function (n) {
      track(n, end + 0.05);
    });
  }

  function kick(bus, t, k) {
    const o = osc("sine", 120, t);
    o.frequency.exponentialRampToValueAtTime(46, t + 0.1);
    const g = envGain(t, 0.004, 0.16, 0.46, EPS, true);
    o.connect(g);
    g.connect(bus);
    o.start(t);
    o.stop(t + 0.2);
    track(o, t + 0.22);
    track(g, t + 0.22);
    if (k > 0.6) {
      const o2 = osc("triangle", 158, t);
      const g2 = envGain(t, 0.003, 0.06, 0.1, EPS, true);
      o2.connect(g2);
      g2.connect(bus);
      o2.start(t);
      o2.stop(t + 0.08);
      track(o2, t + 0.1);
      track(g2, t + 0.1);
    }
  }

  function hat(bus, t, level, k, bright) {
    const s = noiseSrc(t, 0.055);
    const hp = filter("highpass", (4200 + k * 3200) * (bright || 1), 0.8, t);
    const g = envGain(t, 0.003, 0.055, level, EPS, true);
    s.connect(hp);
    hp.connect(g);
    g.connect(bus);
    track(s, t + 0.1);
    track(hp, t + 0.1);
    track(g, t + 0.1);
  }

  function snare(bus, t, k) {
    const s = noiseSrc(t, 0.15);
    const bp = filter("bandpass", 1900, 0.9, t);
    const g = envGain(t, 0.004, 0.14, 0.1 + k * 0.06, EPS, true);
    s.connect(bp);
    bp.connect(g);
    g.connect(bus);
    const o = osc("triangle", 205, t);
    const og = envGain(t, 0.004, 0.08, 0.06, EPS, true);
    o.connect(og);
    og.connect(bus);
    o.start(t);
    o.stop(t + 0.1);
    track(s, t + 0.2);
    track(bp, t + 0.2);
    track(g, t + 0.2);
    track(o, t + 0.2);
    track(og, t + 0.2);
  }

  function scheduleMusic() {
    if (!music.playing || !ctx) return;
    const bus = musicBus();
    if (!bus) return;

    // 每个调度回合重置一次发声预算：否则预算会被逐回合累加耗尽，
    // 音乐会在几十个音之后永久静音。
    voicesInCall = 0;

    const bpm = MUSIC.bpmBase + music.target * (MUSIC.bpmTop - MUSIC.bpmBase);
    const stepDur = 60 / bpm / 2; // 八分音符
    const horizon = ctx.currentTime + music.lookahead;
    let guard = 0;

    // 强度平滑逼近目标（听感上是渐变而不是跳变）
    music.intensity += (music.target - music.intensity) * 0.08;
    const k = music.intensity;

    while (music.nextTime < horizon && guard++ < 48) {
      const bar = Math.floor(music.phase / 8) % 16;
      const idx = music.phase % 8;
      const t = music.nextTime;

      /* ---- 主旋律 ---- */
      const melName = bar < 8 ? "melA" : k > 0.6 ? "melC" : "melB";
      const mArr = pat(melName, bar);
      const mCh = mArr[idx];
      if (/[A-Ga-g]/.test(mCh)) {
        const hz = noteHz(mCh);
        const next = mArr[idx + 1];
        const dur = /[A-Ga-g]/.test(next) ? stepDur * 0.9 : stepDur * 2.3;
        melVoice(bus, t, hz, dur, k);
        // 高强度加高八度点缀
        if (k > 0.8 && idx === 3) melVoice(bus, t, hz * 2, stepDur * 1.6, k, true);
      }

      /* ---- 贝斯 ---- */
      const bArr = pat(k < 0.45 ? "bassA" : "bassB", bar);
      const bCh = bArr[idx];
      if (/[A-Ga-g]/.test(bCh)) {
        const next = bArr[idx + 1];
        const dur = /[A-Ga-g]/.test(next) ? stepDur * 0.9 : stepDur * 2.3;
        bassVoice(bus, t, noteHz(bCh), dur, k);
      }

      /* ---- 打击 ---- */
      const pA = pat("percA", bar);
      if (pA[idx] === "K") kick(bus, t, k);
      if (pA[idx] === "k") kick(bus, t, k * 0.5);
      if (pA[idx] === "S") snare(bus, t, k);
      if (k >= 0.35) {
        const pB = pat("percB", bar);
        if (pB[idx] === "h") hat(bus, t, 0.05 * (0.7 + k * 0.5), k);
        if (pB[idx] === "S" && pA[idx] !== "S") snare(bus, t, k * 0.8);
      }
      if (k >= 0.7) hat(bus, t + stepDur * 0.5, 0.035, k, 1.5); // 十六分沙锤

      music.phase++;
      music.nextTime += stepDur;
    }
  }

  /* ============================================================
     对外接口
     ============================================================ */

  function buildGraph(dest) {
    master = ctx.createGain();
    master.gain.setValueAtTime(muted ? EPS : MASTER_LEVEL, ctx.currentTime);

    comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14;
    comp.knee.value = 24;
    comp.ratio.value = 8;
    comp.attack.value = 0.004;
    comp.release.value = 0.22;

    sfxBus = ctx.createGain();
    sfxBus.gain.value = SFX_LEVEL;

    musicGain = ctx.createGain();
    musicGain.gain.value = EPS;

    revSend = ctx.createGain();
    revSend.gain.value = 0.3;
    const d1 = ctx.createDelay(0.5);
    d1.delayTime.value = 0.11;
    const fb = ctx.createGain();
    fb.gain.value = 0.32;
    const damp = ctx.createBiquadFilter();
    damp.type = "lowpass";
    damp.frequency.value = 2400;
    revSend.connect(d1);
    d1.connect(damp);
    damp.connect(fb);
    fb.connect(d1);
    d1.connect(master);

    sfxBus.connect(master);
    musicGain.connect(master);
    master.connect(comp);
    comp.connect(dest || ctx.destination);
    return { master: master, comp: comp, sfxBus: sfxBus, musicGain: musicGain };
  }

  function attachContext(c, dest) {
    reg.forEach(function (r) {
      r.dead = true;
    });
    reg.clear();
    ctx = c;
    noiseBuf = makeNoise(2);
    buildGraph(dest);
    // 换 context 后：bus 必须重建；正在播的音乐要把调度器搬到新图上。
    // 注意不能沿用旧的 nextTime —— 那是旧时钟上的时间点。
    music.bus = null;
    music.busCtx = null;
    if (music.timer) {
      window.clearInterval(music.timer);
      music.timer = 0;
    }
    if (music.playing) {
      music.phase = 0;
      music.nextTime = c.currentTime + 0.08;
      music.timer = window.setInterval(function () {
        try {
          scheduleMusic();
        } catch (e) {}
      }, 60);
    }
  }

  function guard(fn) {
    return function () {
      if (!ctx) return undefined;
      voicesInCall = 0;
      sweep();
      try {
        return fn.apply(null, arguments);
      } catch (e) {
        return undefined; // 音效绝不把异常抛给上层
      }
    };
  }

  function noop() {
    return undefined;
  }

  const audio = {
    /* 首次用户交互时调用；可反复调用 */
    init: function () {
      try {
        if (ctx) {
          audio.resume();
          return;
        }
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return;
        let c = null;
        try {
          c = new AC();
        } catch (e) {
          return; // 没有音频输出 → 全部静默降级
        }
        if (!c || typeof c.createGain !== "function") return;
        attachContext(c);
        try {
          if (c.state === "suspended" && c.resume) {
            const p = c.resume();
            if (p && p.catch) p.catch(noop);
          }
        } catch (e) {}
      } catch (e) {}
    },

    resume: function () {
      try {
        if (ctx && ctx.state === "suspended" && ctx.resume) {
          const p = ctx.resume();
          if (p && p.catch) p.catch(noop);
        }
      } catch (e) {}
    },

    get ready() {
      return !!ctx;
    },

    get context() {
      return ctx;
    },

    muted: false,

    setMuted: function (v) {
      try {
        muted = !!v;
        audio.muted = muted;
        if (!ctx || !master) return;
        const t = ctx.currentTime;
        master.gain.cancelScheduledValues(t);
        master.gain.setValueAtTime(Math.max(EPS, master.gain.value), t);
        master.gain.exponentialRampToValueAtTime(muted ? EPS : MASTER_LEVEL, t + 0.06);
      } catch (e) {}
    },

    /* ---- 音效：触发即忘记，不返回值，绝不抛出 ---- */
    sword: guard(FX.sword),
    hit: guard(FX.hit),
    hitShield: guard(FX.hitShield),
    jump: guard(FX.jump),
    land: guard(FX.land),
    hurt: guard(FX.hurt),
    enemyHurt: guard(FX.enemyHurt),
    enemyDie: guard(FX.enemyDie),
    throwItem: guard(FX.throwItem),
    explosion: guard(FX.explosion),
    arrow: guard(FX.arrow),
    boomerang: guard(FX.boomerang),
    potion: guard(FX.potion),
    pickup: guard(FX.pickup),
    ocarina: guard(FX.ocarina),
    waveStart: guard(FX.waveStart),
    victory: guard(FX.victory),
    gameOver: guard(FX.gameOver),
    uiClick: guard(FX.uiClick),
    comboUp: guard(comboUp),

    /* 炸弹引信：返回可 stop 的对象 */
    bombFuse: function () {
      if (!ctx) return { stop: noop, disconnect: noop, stopped: true };
      voicesInCall = 0;
      try {
        sweep();
        return makeFuse();
      } catch (e) {
        return { stop: noop, disconnect: noop, stopped: true };
      }
    },

    /* ---- 背景音乐 ---- */
    music: {
      start: function () {
        try {
          if (!ctx || music.playing) return;
          const bus = musicBus();
          if (!bus) return;
          music.playing = true;
          music.phase = 0;
          music.nextTime = ctx.currentTime + 0.08;
          music.intensity = music.target;
          const t = ctx.currentTime;
          musicGain.gain.cancelScheduledValues(t);
          musicGain.gain.setValueAtTime(Math.max(EPS, musicGain.gain.value), t);
          musicGain.gain.linearRampToValueAtTime(MUSIC_LEVEL, t + 0.8);
          music.timer = window.setInterval(function () {
            try {
              scheduleMusic();
            } catch (e) {
              /* 调度器不能因为单次异常停摆 */
            }
          }, 60);
          scheduleMusic();
        } catch (e) {}
      },

      stop: function () {
        try {
          if (!music.playing) return;
          music.playing = false;
          if (music.timer) {
            window.clearInterval(music.timer);
            music.timer = 0;
          }
          if (!ctx || !musicGain) return;
          const t = ctx.currentTime;
          musicGain.gain.cancelScheduledValues(t);
          musicGain.gain.setValueAtTime(Math.max(EPS, musicGain.gain.value), t);
          musicGain.gain.linearRampToValueAtTime(EPS, t + 0.35);
        } catch (e) {}
      },

      setIntensity: function (v) {
        try {
          const n = clamp(v, 0, 1);
          music.target = n;
          if (!music.playing) music.intensity = n; // 未播放时立即生效
        } catch (e) {}
      },

      /* 只读快照，方便调试 / 验收 */
      get current() {
        return music.target;
      },
    },

    /* ---- 测试 / 验收探针（_audio.html 用，不属于游戏逻辑） ---- */
    _probe: {
      _render: null,

      /* 换一个 AudioContext（OfflineAudioContext 用），可选指定输出端 */
      attach: function (c, dest) {
        try {
          attachContext(c, dest);
          return true;
        } catch (e) {
          return false;
        }
      },

      /* 触发一个音效，渲染出来，返回峰值 → 证明真的出声了 */      render: function (fn, seconds) {
        try {
          if (!ctx) return Promise.resolve({ peak: 0, ok: false, error: "no-ctx" });
          const sr = ctx.sampleRate;
          const buf = ctx.createBuffer(2, Math.max(256, Math.ceil(sr * (seconds || 0.6))), sr);
          const flip = ctx.createBufferSource();
          flip.buffer = buf;
          flip.connect(sfxBus);
          flip.start(0);
          fn();
          const done = ctx.startRendering();
          if (!done || !done.then) return Promise.resolve({ peak: 0, ok: false, error: "no-render" });
          return done.then(
            function (rendered) {
              let peak = 0;
              let sum = 0;
              let n = 0;
              for (let c = 0; c < rendered.numberOfChannels; c++) {
                const d = rendered.getChannelData(c);
                for (let i = 0; i < d.length; i++) {
                  const a = d[i] < 0 ? -d[i] : d[i];
                  if (a > peak) peak = a;
                  sum += a;
                  n++;
                }
              }
              return { peak: +peak.toFixed(6), mean: +(sum / Math.max(1, n)).toFixed(6), ok: peak > 1e-4 };
            },
            function (e) {
              return { peak: 0, ok: false, error: String(e) };
            }
          );
        } catch (e) {
          return Promise.resolve({ peak: 0, ok: false, error: String(e) });
        }
      },

      sweep: function () {
        try {
          sweep();
        } catch (e) {}
      },

      /* 离线渲染用完后必须切回在线 context。
         否则还挂着一个「已经渲染完」的离线图，试听按钮会没反应。 */
      detach: function () {
        try {
          const AC = window.AudioContext || window.webkitAudioContext;
          if (!AC) return false;
          const c = new AC();
          attachContext(c, null);
          try {
            if (c.state === "suspended" && c.resume) {
              const p = c.resume();
              if (p && p.catch) p.catch(function () {});
            }
          } catch (e) {}
          return true;
        } catch (e) {
          return false;
        }
      },

      /* 离线渲染时 setInterval 不会推进，调度器只跑第一窗。
         临时加大预读窗口，就能在离线渲染里验证完整编配。 */
      setLookahead: function (sec) {
        music.lookahead = clamp(sec, 0.05, 20);
      },

      /* 节点账本：active 不随时间无限增长 = 不泄漏 */
      stats: function () {
        const t = now();
        let expired = 0;
        reg.forEach(function (r) {
          if (r.end <= t) expired++;
        });
        return {
          ready: !!ctx,
          ctxState: ctx ? ctx.state : "-",
          stalled: !!ctx && ctx.state !== "running",
          sampleRate: ctx ? ctx.sampleRate : 0,
          activeNodes: reg.size,
          expiredHeld: expired,
          createdTotal: statCreated,
          reclaimed: statReclaimed,
          evicted: statEvicted,
          muted: muted,
          musicPlaying: !!music.playing,
          musicTarget: music.target,
          musicSmoothed: +music.intensity.toFixed(3),
          bpm: Math.round(MUSIC.bpmBase + music.target * (MUSIC.bpmTop - MUSIC.bpmBase)),
        };
      },
    },
  };

  // 兜底回收：个别环境 onended 不触发，用时间戳清理，保证连打不泄漏
  try {
    window.setInterval(function () {
      try {
        sweep();
      } catch (e) {}
    }, REG_SWEEP_MS);
  } catch (e) {}

  SKETCH.audio = audio;
})();
