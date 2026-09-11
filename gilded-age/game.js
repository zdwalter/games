/* =========================================================================
 * 时代大亨 1900-1950 · 引擎 + 界面逻辑 (v2)
 * 依赖 data.js。纯前端热座游戏，无任何外部依赖。
 * ========================================================================= */
'use strict';

/* ---------------- 常量 ---------------- */
const START_CASH = 7000;             // 初始资金
const GO_PAY = 300;                  // 经过 GO
const EMPIRE_FEE = 100;              // 帝国大厦观光费
const DEPRESSION_CYCLE = 10;         // 第 10 轮触发大萧条
const WAR_DOUBLES = 5;               // 累计 5 次双数触发参战
const LEVEL_MULT = [1, 2, 3, 4, 5, 6];           // 0..5 级：租金倍率 = 等级+1
const LEVEL_NAME = ['原始工厂', '扩建车间', '自动化车间', '现代化产线', '工业帝国', '托拉斯王朝'];
const UPGRADE_RATE = 0.5;                        // 每级升级费 = 购买价 × 50%
const MORTGAGE_RATE = 0.5;
const REDEEM_INTEREST = 0.1;
const SELL_RATE = 0.7;                           // 出售给银行 = 购买价 70%
const AUCTION_START = 100;           // 拍卖起拍价
const AUCTION_STEP = 50;             // 拍卖加价
const TAX_INCOME = 700, TAX_INCOME_PCT = 0.10, TAX_WAR = 500;   // 所得税 / 战争税格
const WAR_LEVY = 1000;               // 参战全球战争税
const RAIL_IDS = [6, 17, 28];        // 三家铁路公司格
const CENTRAL_RAIL_ID = 16;          // 纽约中央铁路（深色组）
const HOOVER_ID = 36, TVA_ID = 19, ATT_ID = 15, ROCKCENTER_ID = 35, EMPIRE_ID = 38;

/* ---------------- 全局状态 ---------------- */
const G = {
  players: [], cur: 0, cycle: 1, over: false,
  dice: [1, 1], doubled: false, extraRoll: false, rollCount: 0,
  depression: { active: false, startCycle: 99 },
  war: { active: false, doubles: 0 },
  oppDeck: [], fatDeck: [],
  order: [], orderPtr: 0,
  ownedBy: {}, lvl: {}, mort: {},
  usedUpgrade: false, busy: false,
  exempt: {},             // 大亨事件豁免（按玩家索引）
  panel: {},              // 资产面板展开状态（按玩家索引）
  diceAnim: '',
  logs: [],               // 编年史（数组持久化，重绘不丢）
  pendingRoles: null,     // 开场翻牌抽到的角色
  seatOrder: null,        // 掷骰定序结果（玩家索引顺序）
  playerCount: 2, playerNames: ['亨利', '摩根']
};

const COLOR = ['#e8c86a', '#b8c4d8', '#c98a4b', '#b05548', '#5aa08e', '#8f6fc0'];

/* ---------------- 小工具 ---------------- */
const $ = id => document.getElementById(id);
const fmt = n => '$' + Math.floor(Math.max(0, n)).toLocaleString('en-US');
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const rng = n => Math.floor(Math.random() * n);
function sleep(ms) { return new Promise(r => setTimeout(r, ms)); } // 可被测试桩替换
const P = i => G.players[i];
const alivePlayers = () => G.players.filter(x => x && !x.dead);
const ownerOf = sid => (G.ownedBy[sid] === undefined ? -1 : G.ownedBy[sid]);
const countOwned = pi => Object.values(G.ownedBy).filter(o => o === pi).length;
const me = () => G.cur;

function log(msg, cls) {
  G.logs.unshift({ msg, cls: cls || '' });
  if (G.logs.length > 240) G.logs.pop();
  const box = $('logBox');
  if (box) box.innerHTML = logHTML();
}
function logHTML() {
  return G.logs.map(l => `<div class="logline ${l.cls}">${l.msg}</div>`).join('');
}

/* ============================ 弹窗 ============================ */
let modalResolve = null;
function openModal(html) { const m = $('modalRoot'); m.innerHTML = html; m.classList.add('show'); }
function closeModal() { const m = $('modalRoot'); m.classList.remove('show'); modalResolve = null; }
function dlg(title, body, buttons, opts) {
  return new Promise(res => {
    modalResolve = res;
    const btnHtml = buttons.map((b, i) =>
      `<button class="btn ${b.cls || 'btn-silver'}" data-i="${i}" ${b.disabled ? 'disabled' : ''}>${b.label}</button>`).join('');
    // opts.photo：该弹窗对应的历史照片，作为低透明度背景铺在报纸弹窗上
    // opts.tone：gold（机遇卡） / fat（命运卡） / prop（工厂·产业）
    const photo = opts && opts.photo;
    const tone = 'tone-' + ((opts && opts.tone) || 'gold');
    const photoHTML = photo ? `<div class="photo-bg" style="background-image:url('${photo}')"></div>` : '';
    const photoVar = photo ? ` style="--photo:url('${photo}')"` : '';
    openModal(`<div class="paper-modal ${opts && opts.big ? 'modal-big' : ''}${photo ? ' has-photo ' + tone : ''}"${photoVar}>
      ${photoHTML}
      <div class="mhead">${title}</div>
      <div class="mbody">${body}</div>
      <div class="mfoot">${btnHtml}</div></div>`);
    $('modalRoot').querySelectorAll('.mfoot button').forEach((b, i) => {
      b.onclick = () => { const r = modalResolve; if (r) { closeModal(); r(buttons[i].key); } };
    });
  });
}
/* ---------------- 音效（WebAudio 合成） ---------------- */
const AudioFX = {
  ctx: null,
  init() { if (!this.ctx) { try { this.ctx = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) {} } },
  tone(freq, type, dur, vol, start) {
    if (!this.ctx) return;
    const t0 = this.ctx.currentTime + (start || 0);
    const osc = this.ctx.createOscillator(), g = this.ctx.createGain();
    osc.type = type; osc.frequency.setValueAtTime(freq, t0);
    g.gain.setValueAtTime(vol || 0.06, t0);
    g.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
    osc.connect(g); g.connect(this.ctx.destination);
    osc.start(t0); osc.stop(t0 + dur);
  },
  playCash(isGain) {
    this.init(); if (!this.ctx) return;
    if (this.ctx.state === 'suspended') this.ctx.resume();
    if (isGain) { this.tone(1200, 'sine', 0.1, 0.06, 0); this.tone(1800, 'sine', 0.35, 0.05, 0.09); }
    else { this.tone(160, 'sawtooth', 0.25, 0.06, 0); this.tone(110, 'sawtooth', 0.32, 0.05, 0.2); }
  },
  playDice() {
    this.init(); if (!this.ctx) return;
    if (this.ctx.state === 'suspended') this.ctx.resume();
    for (let i = 0; i < 5; i++) this.tone(500 + Math.random() * 500, 'square', 0.05, 0.03, i * 0.07);
  }
};

/* ---------------- 浮动数字 ---------------- */
function floatText(text, color) {
  const layer = $('floatLayer');
  if (!layer) return;
  const d = document.createElement('div');
  d.className = 'float-txt';
  d.textContent = text;
  d.style.color = color || 'var(--green)';
  d.style.left = (window.innerWidth / 2 - 40 + Math.random() * 80) + 'px';
  d.style.top = (window.innerHeight * 0.46) + 'px';
  layer.appendChild(d);
  setTimeout(() => d.remove(), 2300);
}
function floatMoney(amount) {
  if (!amount) return;
  floatText((amount > 0 ? '+' : '−') + '$' + Math.abs(Math.round(amount)).toLocaleString('en-US'),
    amount > 0 ? 'var(--green)' : 'var(--red)');
}

/** 现金变动统一入口：记账 + 浮字 + 音效 */
function cashFlow(p, amount, reason, silent) {
  if (!p || !amount) return;
  p.cash += amount;
  if (!p.ledger) p.ledger = [];
  p.ledger.unshift({ n: reason, v: amount });
  if (p.ledger.length > 40) p.ledger.pop();
  if (!silent) { floatMoney(amount); AudioFX.playCash(amount > 0); }
}

function showToast(title, msg) {
  const t = $('toast');
  t.innerHTML = `<b>${title}</b><div>${msg}</div>`;
  t.classList.add('show');
  clearTimeout(showToast._t);
  showToast._t = setTimeout(() => t.classList.remove('show'), 4500);
}

/* ============================ 开局 ============================ */
function shuffle(a) { for (let i = a.length - 1; i > 0; i--) { const j = rng(i + 1); [a[i], a[j]] = [a[j], a[i]]; } return a; }

function newGame() {
  G.players = [];
  for (let i = 0; i < G.playerCount; i++) {
    G.players.push({
      name: (G.playerNames[i] || '').trim() || '玩家 ' + (i + 1), color: COLOR[i],
      cash: START_CASH, jail: false, jailTurns: 0, dead: false, pos: 0, ledger: []
    });
  }
  const deck = G.pendingRoles && G.pendingRoles.length ? G.pendingRoles.slice() : shuffle(ROLES.slice());
  for (let i = 0; i < G.players.length; i++) G.players[i].role = deck[i];
  if (!G.pendingRoles) G.pendingRoles = deck;
  // 掷骰定序：按座位顺序重排
  if (G.seatOrder && G.seatOrder.length === G.players.length) {
    G.players = G.seatOrder.map(i => G.players[i]);
  }
  G.ownedBy = {}; G.lvl = {}; G.mort = {};
  G.depression = { active: false, startCycle: 99 };
  G.war = { active: false, doubles: 0 };
  G.cycle = 1; G.over = false; G.usedUpgrade = false;
  G.extraRoll = false; G.doubled = false; G.rollCount = 0; G.dice = [1, 1];
  G.order = G.players.map((_, i) => i); G.orderPtr = 0; G.cur = 0;
  G.oppDeck = shuffle(OPP.map(c => ({ ...c })));
  G.fatDeck = shuffle(FAT.map(c => ({ ...c })));
  G.exempt = {}; G.panel = {}; G.diceAnim = '';
  G.logs = []; const _lb = $('logBox'); if (_lb) _lb.innerHTML = '';
  log(`<b>━━ 新时代开启 · 1900 ━━</b> ${G.playerCount} 位实业家入局，每人启动资金 ${fmt(START_CASH)}`, 'sys');
  log(`开局提示：掷骰 → 移动 → 执行落地格 → 双数可再掷。`, 'sys');
  for (const p of G.players) {
    log(`<span style="color:${p.color}">■ ${esc(p.name)}</span> 抽取角色 <b>${esc(p.role.name)}</b>：${esc(p.role.desc)}`);
  }
  renderAll();
  beginTurn();
}

function beginTurn() {
  if (G.over) return;
  const p = P(G.cur);
  if (!p || p.dead) { nextTurn(); return; }
  G.usedUpgrade = false;
  G.extraRoll = false;
  G.rollCount = 0;
  G.doubled = false;
  G.diceAnim = '';
  turnStartIncome(p);
  renderAll();
}

/* ---------------- 狱中服刑 ---------------- */
const JAIL_TURNS = 3;      // 服刑回合数：坐满 3 个自己的回合即刑满释放
const JAIL_FINE = 150;     // 保释金：缴钱可提前出狱
/** 服刑一个回合：狱中无事可做，由玩家点「继续服刑」结束本回合 */
function serveJailTurn() {
  const p = P(G.cur);
  if (!p || !p.jail || G.over || G.busy) return;
  p.jailTurns = (p.jailTurns || 0) + 1;
  log(`<span style="color:${p.color}">■ ${esc(p.name)}</span> 狱中不能进行任何操作，本回合跳过（服刑 ${p.jailTurns}/${JAIL_TURNS} 回合）。`, 'warn');
  if (p.jailTurns >= JAIL_TURNS) {
    p.jail = false; p.jailTurns = 0; p.pos = 10;   // 刑满释放，停在探访监狱格
    log(`<span style="color:${p.color}">■ ${esc(p.name)}</span> 服刑满 ${JAIL_TURNS} 回合，<b>刑满释放</b>，下一回合恢复行动。`, 'gain');
    showToast('⛓ 刑满释放', `${esc(p.name)} 已坐满 ${JAIL_TURNS} 回合，下一回合起恢复行动。`);
    renderAll();
  }
  settleTurn();
}

/** 狱中封禁检查：狱中不得进行任何经营操作（扩建/抵押/赎回/出售/观光费） */
function jailBlocked(pi) {
  const p = P(pi === undefined ? G.cur : pi);
  if (p && p.jail) {
    log(`⛓ <span style="color:${p.color}">■ ${esc(p.name)}</span> 正在服刑中，本回合无法进行任何经营操作。`, 'warn');
    showToast('⛓ 服刑中', '服刑期间不能扩建、抵押、赎回、出售或收取观光费 —— 坐满 3 回合或缴纳保释金才能出狱。');
    return true;
  }
  return false;
}

function nextTurn() {
  if (G.over) return;
  let guard = G.players.length * 3;
  do { G.orderPtr = (G.orderPtr + 1) % G.order.length; } while (guard-- > 0 && P(G.order[G.orderPtr]).dead);
  if (P(G.order[G.orderPtr]).dead) { G.over = true; endGame(null); return; } // 仅剩一人已被判定
  G.cur = G.order[G.orderPtr];
  if (G.orderPtr === 0) {
    G.cycle++;
    log(`—— 第 <b>${G.cycle}</b> 轮 ——`, 'sys');
    maybeDepression();
  }
  beginTurn();
}

/** 回合结算完毕后的自动流转 */
function settleTurn() {
  G.busy = false;
  G.extraRoll = false;
  renderAll();
  if (G.over) return;
  setTimeout(() => { if (!G.busy && !G.over && !aliveOne()) nextTurn(); }, 1100);
}

function aliveOne() { return alivePlayers().length <= 1; }

/* ---------------- 回合开始被动收入 ---------------- */
function turnStartIncome(p) {
  const i = G.players.indexOf(p);
  const inc = autoIncome(i);
  if (!inc.lines.length) return;
  cashFlow(p, inc.total, '回合产业收入');
  const meta = playerMeta(i);
  log(`<span style="color:${p.color}">■ ${esc(p.name)}</span> ⭐Lv${meta.lv} 回合收入：${inc.lines.map(l => `${l.label} +$${l.amt}`).join('；')} 合计 <b>+${fmt(inc.total)}</b>`, 'gain');
}

/* ============================ 掷骰 / 移动 ============================ */
function canRoll() {
  const p = P(G.cur);
  // 服刑期间不能掷骰子，本回合只能点「继续服刑」跳过（或缴保释金提前出狱）
  return !G.over && !G.busy && !p.dead && !p.jail &&
    (G.rollCount === 0 || (G.doubled && G.extraRoll));
}

async function rollDice() {
  if (!canRoll()) return;
  G.busy = true;
  const p = P(G.cur);
  const d1 = 1 + rng(6), d2 = 1 + rng(6);
  const wasDouble = d1 === d2;
  G.doubled = wasDouble;
  G.rollCount++; G.extraRoll = false;
  // 骰子跳跃滚动动画：跳动约 0.42s（仅刷新点数，保持动画连贯）后落地定格
  G.diceAnim = 'rolling';
  renderActions();
  const animMs = (typeof G.diceAnimMs === 'number') ? G.diceAnimMs : 420;
  const until = Date.now() + animMs;
  while (Date.now() < until) {
    G.dice = [1 + rng(6), 1 + rng(6)];
    updateDiceVisuals();
    await sleep(70);
  }
  G.dice = [d1, d2];
  G.diceAnim = 'landed';
  renderAll();
  await sleep(animMs ? 250 : 0);
  G.diceAnim = '';

  if (wasDouble && !p.jail) {
    G.war.doubles++;
    if (G.war.doubles === WAR_DOUBLES) await triggerWar();
  }

  if (G.rollCount >= 3 && wasDouble) {
    log(`<span style="color:${p.color}">■ ${esc(p.name)}</span> 连续三次双数，警车开道入狱！`, 'bad');
    gotoJail(p);
    settleTurn();
    return;
  }
  await moveSteps(p, d1 + d2);
  if (p.dead || G.over) { settleTurn(); return; }
  if (wasDouble) {
    log(`双数！<span style="color:${p.color}">■ ${esc(p.name)}</span> 获得再掷机会。`, 'gain');
    G.extraRoll = true;
    G.busy = false;
    renderAll();
  } else {
    settleTurn();
  }
}

/** 缴纳保释金提前出狱：出狱后若本回合还能掷骰就正常掷，否则直接结束回合 */
async function bailAndRoll() {
  const p = P(G.cur);
  if (!p || !p.jail || G.busy || G.over) return;
  if (p.cash < JAIL_FINE) {
    log(`现金不足，保释需 ${fmt(JAIL_FINE)}。`, 'bad');
    showToast('💸 现金不足', `保释金需要 ${fmt(JAIL_FINE)}，当前现金 ${fmt(p.cash)}。`);
    return;
  }
  G.busy = true;
  cashFlow(p, -JAIL_FINE, '监狱保释');
  p.jail = false; p.jailTurns = 0;
  log(`<span style="color:${p.color}">■ ${esc(p.name)}</span> 缴纳保释金 ${fmt(JAIL_FINE)}，提前出狱。`, 'gain');
  G.busy = false;
  if (canRoll()) {
    renderAll();
    await rollDice();
  } else {
    settleTurn();
  }
}

async function moveSteps(p, n) {
  const i = G.players.indexOf(p);
  for (let s = 0; s < n; s++) {
    p.pos = (p.pos + 1) % 40;
    if (p.pos === 0) { cashFlow(p, GO_PAY, '经过 GO · 年度分红'); log(`<span style="color:${p.color}">■ ${esc(p.name)}</span> 经过 GO，领取 ${fmt(GO_PAY)}。`, 'gain'); }
    if (G.over) return;
  }
  log(`<span style="color:${p.color}">■ ${esc(p.name)}</span> 掷出 ${G.dice[0]}+${G.dice[1]}，前进 ${n} 格 → <b>${SQ[p.pos].name}</b>`);
  renderAll();
  await sleep(60);
  await onLand(p);
}

async function onLand(p) {
  const s = SQ[p.pos];
  switch (s.type) {
    case 'go': case 'park': case 'visit': log('无事发生，稍作休息。'); break;
    case 'gojail': gotoJail(p); break;
    case 'tax': await payTax(p, s); break;
    case 'chance': await drawCard(p, 'opp'); break;
    case 'fate': await drawCard(p, 'fat'); break;
    case 'prop': case 'rail': await landProperty(p, s); break;
  }
  renderAll();
}

function gotoJail(p) {
  p.jail = true; p.jailTurns = 0; p.pos = 10;
  log(`<span style="color:${p.color}">■ ${esc(p.name)}</span> 入狱！需服刑 <b>${JAIL_TURNS} 回合</b>，期间不能进行任何操作。`, 'bad');
}

/* ============================ 税收 ============================ */
async function payTax(p, s) {
  const i = G.players.indexOf(p);
  let amt, note = '';
  if (s.id === 14) {
    amt = Math.min(TAX_INCOME, Math.floor(p.cash * TAX_INCOME_PCT));
    note = `（${fmt(TAX_INCOME)} 或现金 10%，取低）`;
  } else {
    amt = TAX_WAR;
    if (p.role && p.role.key === 'mars') { amt = Math.ceil(amt / 2); note += '马歇尔减半；'; }
    if (ownerOf(ATT_ID) === i) { amt = Math.ceil(amt * 0.8); note += 'AT&T 减免 20%；'; }
  }
  log(`<span style="color:${p.color}">■ ${esc(p.name)}</span> 停在「${s.name}」${note}实缴 ${fmt(amt)}`, 'warn');
  await payOrBankrupt(i, null, amt, '税负');
}

/* ============================ 事件卡 ============================ */
async function drawCard(p, kind) {
  const deckKey = kind === 'opp' ? 'oppDeck' : 'fatDeck';
  if (G[deckKey].length === 0) G[deckKey] = shuffle((kind === 'opp' ? OPP : FAT).map(c => ({ ...c })));
  const c = G[deckKey].pop();
  const isGain = c.kind === 'gain';
  const i = G.players.indexOf(p);
  let amt = c.amt;
  let extraNote = '';
  if (G.war.active && c.tag === 'warok') {
    if (isGain) { amt *= 2; extraNote = '<div class="cmemo">⚔ 战争状态 · 军需合同类收益翻倍</div>'; }
    else extraNote = '<div class="cmemo">⚔ 战争状态 · 时局艰难</div>';
  }
  if (!isGain) {
    const meta = playerMeta(i);
    if (meta.lv >= 5 && !G.exempt[i]) {
      // 👑 大亨特权：本局唯一一次事件豁免
      G.exempt[i] = true;
      amt = 0;
      extraNote += '<div class="cmemo">👑 大亨·事件豁免（本局唯一一次，已生效）</div>';
    } else {
      if (p.role && p.role.key === 'fdr') { amt = Math.ceil(amt * 0.7); extraNote += '<div class="cmemo">🕊 罗斯福：灾难损失减免 30%</div>'; }
      if (ownerOf(ATT_ID) === i) { amt = Math.ceil(amt * 0.8); extraNote += '<div class="cmemo">☎ AT&T：事件罚款减免 20%</div>'; }
    }
  }
  // —— 机遇卡产业条件：拥有对应产业 → 全额；否则收益减半 ——
  let condHit = true;
  if (isGain && c.cond) {
    const haveIds = c.cond.need.filter(id => ownerOf(id) === i);
    condHit = haveIds.length > 0;
    const fullAmt = amt;
    if (condHit) {
      extraNote += `<div class="cmemo hit">🎯 产业条件「${esc(c.cond.name)}」已满足（${haveIds.map(id => esc(sq(id).name)).join('、')}）→ 全额收益 ${fmt(fullAmt)}</div>`;
    } else {
      amt = Math.max(1, Math.ceil(amt * 0.5));
      extraNote += `<div class="cmemo miss">🎯 该机遇需要「${esc(c.cond.name)}」——名下没有相关产业，订单从手边溜走（原 ${fmt(fullAmt)} → 实收减半）</div>`;
    }
  }
  const sym = isGain ? '✦' : '☠';
  const amountCls = (!isGain && amt === 0) ? 'ok' : (isGain ? 'gain' : 'bad');
  // 该卡对应的 1900–1950 历史影像（公共领域），作为弹窗淡背景
  const pic = (typeof eventPhoto === 'function') ? eventPhoto(kind, c.n) : null;
  const photoNote = pic
    ? `<div class="photo-note">📷 历史影像：${esc(pic.note || '')}　·　公共领域馆藏</div>`
    : '';
  await dlg(
    `<span class="${isGain ? 't-gold' : 't-silver'}">${sym} ${kind === 'opp' ? '机遇卡' : '命运卡'} #${c.n} · ${c.year}</span>`,
    `<div class="cardArt ${isGain ? 'card-gold' : 'card-silver'}">
       <div class="cardBig">${sym}</div>
       <div class="cname">${esc(c.name)}</div>
       <div class="cdesc">${esc(c.desc)}</div>${extraNote}
       <div class="camt ${amountCls}">${isGain ? '+' : amt === 0 ? '✕ 豁免' : '−'}${amt === 0 && !isGain ? '' : fmt(amt)}</div>
       ${photoNote}
     </div>`,
    [{ key: 'ok', label: isGain ? '收下' : '承受', cls: 'btn-gold' }],
    { photo: pic && pic.img, tone: isGain ? 'gold' : 'fat' });
  if (isGain) {
    cashFlow(p, amt, `机遇·${c.name}`);
    log(`<span style="color:${p.color}">■ ${esc(p.name)}</span> ✦ 机遇「${c.name}」(${c.year}) +${fmt(amt)}${condHit ? '' : '（缺少产业条件，收益减半）'}`, 'gain');
  } else if (amt > 0) {
    log(`<span style="color:${p.color}">■ ${esc(p.name)}</span> ☠ 命运「${c.name}」(${c.year}) −${fmt(amt)}`, 'bad');
    await payOrBankrupt(i, null, amt, `命运卡·${c.name}`);
  } else {
    log(`<span style="color:${p.color}">■ ${esc(p.name)}</span> ☠ 命运「${c.name}」(${c.year}) —— 👑 大亨豁免，分文不扣！`, 'gain');
  }
  if (c.tag === 'newdeal' && G.depression.active) {
    G.depression.active = false;
    log('🏛 罗斯福新政出台！大萧条结束，租金恢复，银行恢复放贷。', 'sys');
  }
}

/* ============================ 地产 / 铁路 ============================ */
async function landProperty(p, s) {
  const i = G.players.indexOf(p);
  const o = ownerOf(s.id);
  if (o === i) { log('自己的地产，无需支付。'); return; }
  if (o >= 0) {
    if (G.mort[s.id]) { log('该地产抵押中，免收租金。'); return; }
    const r = rentFor(s, o);
    log(`<span style="color:${p.color}">■ ${esc(p.name)}</span> 向 <span style="color:${P(o).color}">■ ${esc(P(o).name)}</span> 支付「${s.name}」租金 ${fmt(r)}`);
    await payOrBankrupt(i, o, r, `租金·${s.name}`);
    return;
  }
  await offerPurchase(s, i);
  return;
}

function priceFor(p, s) {
  let pr = s.price;
  if (p.role && p.role.key === 'ford' && (s.tags.includes('auto') || s.group === 'yl')) pr = Math.ceil(pr * 0.8);
  if (p.role && p.role.key === 'edis' && s.tags.includes('tech')) pr = Math.ceil(pr * 0.85);
  return pr;
}

/* 资产拍卖（简化）：原地块挂牌，玩家可选择「收购」或放弃；
 * 放弃则银行收回，该地块保持无主，之后仍可被任何玩家购入。 */
async function offerPurchase(s, buyerIdx) {
  const p = P(buyerIdx);
  const price = priceFor(p, s);
  const canAfford = p.cash >= price;
  const pic = factoryPhoto(s.id);
  const k = await dlg(
    `<span class="t-gold">资产拍卖 · ${esc(s.name)}</span>`,
    `<div class="propBig group-chip"><b>${esc(s.name)}</b>
       <div style="font-size:11px;letter-spacing:2px;color:#7d6e66;margin-top:3px;">${esc(s.sub)}${s.year ? ' · ' + s.year : ''}</div></div>
     <div class="pdesc">${esc(s.desc)}</div>
     <div class="priceTag">挂牌价 ${fmt(price)}</div>
     <div class="pmeta">基础租金 ${s.type === 'rail' ? '150/300/600' : fmt(s.rent)} · 你的现金 ${fmt(p.cash)}</div>
     ${photoNoteHTML(pic)}`,
    canAfford
      ? [{ key: 'buy', label: `💰 收购 ${fmt(price)}`, cls: 'btn-gold' }, { key: 'no', label: '放弃', cls: 'btn-ghost' }]
      : [{ key: 'no', label: `现金不足（需 ${Math.max(0, price - p.cash) === 0 ? '' : fmt(price - p.cash)}）· 放弃`, cls: 'btn-ghost' }],
    { photo: pic && pic.img, tone: 'prop' });
  if (k === 'buy' && canAfford) {
    cashFlow(p, -price, `收购 ${s.name}`);
    G.ownedBy[s.id] = buyerIdx;
    log(`<span style="color:${p.color}">■ ${esc(p.name)}</span> 以 ${fmt(price)} 收购「${s.name}」。`, 'gain');
  } else {
    log(`<span style="color:${p.color}">■ ${esc(p.name)}</span> 放弃「${s.name}」，银行收回待售。`, 'warn');
  }
}

/* ---------------- 租金 ---------------- */
function ownedRailCount(pi) { return RAIL_IDS.filter(id => ownerOf(id) === pi).length; }

function rentFor(s, pi, lvNext) {
  const p = P(pi);
  const lv = lvNext !== undefined ? lvNext : (G.lvl[s.id] || 0);
  let base, mult;
  if (s.type === 'rail') {
    const n = ownedRailCount(pi);
    base = 150 * Math.pow(2, n - 1);                 // 1/2/3 条 → 150/300/600
    if (ownerOf(CENTRAL_RAIL_ID) === pi) base *= 2;  // 纽约中央铁路加成
  } else {
    base = s.rent;
  }
  mult = LEVEL_MULT[lv];
  // 同色全套升满 3 级 → ×2
  if (s.group && GROUP_MEMBERS[s.group] && GROUP_MEMBERS[s.group].every(id => ownerOf(id) === pi && (G.lvl[id] || 0) >= LEVEL_MAX)) mult *= 2;
  if (G.depression.active) mult *= 0.5;
  if (ownerOf(HOOVER_ID) === pi) mult *= 1.15;                                  // 胡佛水坝
  if (ownerOf(TVA_ID) === pi && s.tags.includes('industrial')) mult *= 1.10;   // TVA
  if (p.role) {
    if (p.role.key === 'rocky' && s.tags.includes('oil')) mult *= 1.2;
    if (p.role.key === 'clara' && s.tags.includes('ent')) mult *= 1.15;
    if (p.role.key === 'mars' && s.tags.includes('military')) mult *= 1.2;
  }
  if (playerMeta(pi).lv >= 5) mult *= 1.2;                                     // 👑 大亨：全部租金 +20%
  // 用 round 规避二进制浮点误差（如 115 存成 114.999…）
  return Math.max(1, Math.round(base * mult));
}

/* ---------------- 升级 / 抵押 ---------------- */
function upgradeCost(s, curLv) {
  if (curLv >= LEVEL_MAX) return Infinity;
  return Math.ceil(s.price * UPGRADE_RATE);
}
/* 实际升级费用：叠加 卡内基-25% / 工厂主9折 / 持有标准石油-10% */
function effectiveUpgradeCost(pi, s, curLv) {
  let c = upgradeCost(s, curLv);
  if (!isFinite(c)) return c;
  const p = P(pi);
  if (p.role && p.role.key === 'carn') c = Math.ceil(c * 0.75);
  const meta = playerMeta(pi);
  if (meta.lv >= 3) c = Math.ceil(c * 0.9);
  if (ownerOf(23) === pi) c = Math.ceil(c * 0.9);   // 标准石油：燃料成本
  return c;
}

/* ---------------- 玩家等级 / 联动 / 现金流 ---------------- */
function countFullOwned(pi) {
  return Object.keys(G.lvl).filter(s => G.ownedBy[s] === pi && (G.lvl[s] || 0) >= LEVEL_MAX).length;
}
function activeCombos(pi) {
  return COMBOS.filter(c => c.ids.every(id => ownerOf(id) === pi));
}
function playerMeta(pi) {
  const owned = countOwned(pi);
  const full = countFullOwned(pi);
  const combos = activeCombos(pi).length;
  const worth = netWorth(P(pi));
  let lv = 1;
  if (owned >= 2) lv = 2;
  if (owned >= 4 && worth >= 7000) lv = 3;   // 总资产门槛随初始资金提高
  if (owned >= 6 && full >= 1) lv = 4;
  if (owned >= 8 && full >= 3 && combos >= 1) lv = 5;
  return { lv, owned, full, combos, def: LEVEL_DEFS[lv - 1], next: lv < 5 ? LEVEL_DEFS[lv] : null };
}
function investedIn(pi, sid) {
  const s = sq(sid);
  const lv = G.lvl[sid] || 0;
  return Math.ceil(s.price * UPGRADE_RATE * lv);
}
function estValue(pi, sid) { return sq(sid).price + investedIn(pi, sid); }

/** 每回合自动收入拆解（角色/称号/等级特权/联动） */
function autoIncome(pi) {
  const lines = [];
  const p = P(pi);
  if (p.role && p.role.key === 'rocky') lines.push({ label: '🛢 洛克菲勒财团分红', amt: 150 });
  if (p.role && p.role.key === 'rockyjr' && countOwned(pi) >= 3) lines.push({ label: '🕊 慈善声誉收入', amt: 200 });
  if (ownerOf(ROCKCENTER_ID) === pi) lines.push({ label: '🏙 洛克菲勒中心楼宇', amt: 150 });
  if ([25, 26, 31].every(s => ownerOf(s) === pi)) lines.push({ label: '✈ 航空工业巨头称号', amt: 300 });
  const meta = playerMeta(pi);
  if (meta.lv >= 2) lines.push({ label: `${meta.def.icon} ${LEVEL_DEFS[1].name}管理补贴`, amt: 60 });
  if (meta.lv >= 4) lines.push({ label: `${meta.def.icon} ${LEVEL_DEFS[3].name}红利`, amt: 150 });
  for (const c of activeCombos(pi)) lines.push({ label: `${c.icon} ${c.name}联动`, amt: c.amt });
  return { lines: lines.filter(x => x.amt > 0), total: lines.reduce((a, x) => a + x.amt, 0) };
}

/** 现金流明细（面板展示用，不派发现金） */
function incomeBreakdown(pi) {
  const ownIds = Object.keys(G.ownedBy).filter(s => G.ownedBy[s] === pi).map(Number);
  const rent = ownIds.reduce((a, sid) => a + (G.mort[sid] ? 0 : rentFor(sq(sid), pi)), 0);
  const auto = autoIncome(pi);
  return { rent, combos: auto.lines.filter(l => l.label.includes('联动')), auto, eraNote: G.depression.active || G.war.active };
}
async function doUpgrade(sid) {
  const s = sq(sid);
  const i = G.cur;
  const p = P(i);
  if (ownerOf(sid) !== i || G.mort[sid] || G.over) return;
  if (jailBlocked(i)) return;
  if (G.usedUpgrade) { log('本回合已扩建过一次。', 'warn'); return; }
  const lv = G.lvl[sid] || 0;
  if (lv >= LEVEL_MAX) return;
  const cost = effectiveUpgradeCost(i, s, lv);
  if (!isFinite(cost) || p.cash < cost) { log(`现金不足，扩建「${s.name}」需 ${fmt(cost)}。`, 'bad'); return; }
  const curR = rentFor(s, i), nxtR = rentFor(s, i, lv + 1);
  const disc = [];
  if (p.role && p.role.key === 'carn') disc.push('卡内基 −25%');
  if (playerMeta(i).lv >= 3) disc.push('工厂主 −10%');
  if (ownerOf(23) === i) disc.push('标准石油燃料 −10%');
  const discNote = disc.length ? `<div class="cmemo">折扣生效：${disc.join('、')}</div>` : '';
  const k = await dlg(`<span class="t-gold">🏭 扩建 · ${esc(s.name)}</span>`,
    `<div class="pmeta">${esc(s.sub)} · ${s.year} · 等级 <b>${lv}/${LEVEL_MAX}</b> ${LEVEL_NAME[lv]}</div>
     <div class="pmid">投资 ${fmt(cost)} → <b>${LEVEL_NAME[lv + 1]}（Lv${lv + 1}）</b></div>
     <div class="pcols"><div>当前租金 ${fmt(curR)}</div><div>升级后租金 <b>${fmt(nxtR)}</b></div></div>
     ${discNote}`,
    [{ key: 'yes', label: '投资扩建', cls: 'btn-gold' }, { key: 'no', label: '取消', cls: 'btn-ghost' }]);
  if (k === 'yes') {
    cashFlow(p, -cost, `扩建 ${s.name}`);
    G.lvl[sid] = lv + 1;
    G.usedUpgrade = true;
    log(`🏭 <span style="color:${p.color}">■ ${esc(p.name)}</span> 扩建「${s.name}」→ <b>${LEVEL_NAME[lv + 1]}</b>，支出 ${fmt(cost)}。`, 'gain');
    renderAll();
  }
}

/** 出售地产给银行（购买价 70%） */
async function sellProperty(sid) {
  const s = sq(sid);
  const i = G.cur;
  const p = P(i);
  if (ownerOf(sid) !== i || G.mort[sid] || G.over) return;
  if (jailBlocked(i)) return;
  const val = Math.floor(s.price * SELL_RATE);
  const k = await dlg(`<span class="t-gold">🏚 出售 · ${esc(s.name)}</span>`,
    `<div class="pmeta">将「${s.name}」出售给银行，回收 ${fmt(val)}（购买价的 70%）</div>
     <div class="cmemo">出售后该地块将回归无主状态</div>`,
    [{ key: 'yes', label: `出售得 ${fmt(val)}`, cls: 'btn-gold' }, { key: 'no', label: '取消', cls: 'btn-ghost' }]);
  if (k === 'yes') {
    cashFlow(p, val, `出售 ${s.name}`);
    delete G.ownedBy[sid]; delete G.lvl[sid]; delete G.mort[sid];
    log(`🏚 <span style="color:${p.color}">■ ${esc(p.name)}</span> 出售「${s.name}」回收 ${fmt(val)}。`, 'warn');
    renderAll();
  }
}

function mortgageAllowed() {
  return !(G.depression.active && G.cycle <= G.depression.startCycle + 2);
}
async function doMortgage(sid) {
  const s = sq(sid), p = P(G.cur);
  if (ownerOf(sid) !== G.cur || G.mort[sid] || G.over) return;
  if (jailBlocked()) return;
  if (!mortgageAllowed()) { log('大萧条期间银行暂停放贷（2 轮）。', 'warn'); return; }
  const val = Math.floor(s.price * MORTGAGE_RATE);
  cashFlow(p, val, `抵押 ${s.name}`); G.mort[sid] = true;
  log(`🏦 <span style="color:${p.color}">■ ${esc(p.name)}</span> 抵押「${s.name}」获得 ${fmt(val)}。`, 'warn');
  renderAll();
}
async function doRedeem(sid) {
  const s = sq(sid), p = P(G.cur);
  if (ownerOf(sid) !== G.cur || !G.mort[sid] || G.over) return;
  if (jailBlocked()) return;
  const val = Math.ceil(s.price * MORTGAGE_RATE * (1 + REDEEM_INTEREST));
  if (p.cash < val) { log(`现金不足，赎回「${s.name}」需 ${fmt(val)}。`, 'bad'); return; }
  cashFlow(p, -val, `赎回 ${s.name}`); G.mort[sid] = false;
  log(`🏦 <span style="color:${p.color}">■ ${esc(p.name)}</span> 赎回「${s.name}」，花费 ${fmt(val)}。`, 'gain');
  renderAll();
}

/* ============================ 史诗事件 ============================ */
function maybeDepression() {
  if (G.cycle === DEPRESSION_CYCLE && !G.depression.active) {
    G.depression.active = true; G.depression.startCycle = G.cycle;
    log('📉 <b>1929 大萧条降临！</b>', 'bad');
    log('全体玩家现金 −30%；租金减半直至抽到「罗斯福新政」；银行暂停放贷 2 轮。', 'bad');
    for (const pl of alivePlayers()) {
      const cut = Math.floor(pl.cash * 0.3);
      cashFlow(pl, -Math.min(cut, pl.cash), '大萧条缩水', true);
      pl.cash = Math.max(0, pl.cash);
      log(`<span style="color:${pl.color}">■ ${esc(pl.name)}</span> 资产缩水 −${fmt(cut)}`, 'bad');
    }
    showToast('📉 1929 大萧条', '全体现金 −30% · 租金减半 · 银行停贷 2 轮');
  }
}

async function triggerWar() {
  G.war.active = true;
  log('⚔ <b>美国参战（1941）！</b>', 'bad');
  log(`累计双数 5 次触发：全体缴纳 ${fmt(WAR_LEVY)} 战争税；「军需合同」类机遇收益翻倍。`, 'bad');
  showToast('⚔ 美国参战 1941', `全体缴纳 ${fmt(WAR_LEVY)} 战争税 · 军需收益翻倍`);
  for (const pl of [...alivePlayers()]) {
    if (pl.dead || G.over) continue;
    const i = G.players.indexOf(pl);
    let amt = WAR_LEVY;
    if (pl.role && pl.role.key === 'mars') amt = Math.ceil(amt / 2);
    if (ownerOf(ATT_ID) === i) amt = Math.ceil(amt * 0.8);
    await payOrBankrupt(i, null, amt, '战争税');
  }
}

/* ============================ 收付款 / 破产 ============================ */
/** 让 payer 支付 amt 给 creditor（null 表示银行/事件）；
 *  现金不足时自动抵押地产；仍不足则宣告破产并转移资产。 */
async function payOrBankrupt(pi, creditor, amt, why) {
  const p = P(pi);
  if (p.dead || G.over || amt <= 0) return;
  if (p.cash >= amt) {
    cashFlow(p, -amt, why);
    if (creditor !== null) cashFlow(P(creditor), amt, `${why}（收入）`, true);
    renderAll();
    return;
  }
  // 不足：先清空现金，差额靠抵押
  let due = amt - p.cash;
  if (creditor !== null) cashFlow(P(creditor), p.cash, `${why}（部分）`, true);
  floatMoney(-p.cash);
  log(`<span style="color:${p.color}">■ ${esc(p.name)}</span> 现金耗尽，尚欠 ${fmt(due)}（${why}），被迫抵押地产…`, 'warn');
  p.cash = 0;
  let guard = 60;
  while (due > 0 && guard-- > 0) {
    if (!mortgageAllowed()) break;
    const cand = Object.keys(G.ownedBy).filter(s => G.ownedBy[s] === pi && !G.mort[s]);
    if (!cand.length) break;
    const sid = Number(cand[0]);
    const val = Math.floor(sq(sid).price * MORTGAGE_RATE);
    G.mort[sid] = true;
    cashFlow(p, val, `应急抵押 ${sq(sid).name}`);
    log(`🏦 应急抵押「${sq(sid).name}」获得 ${fmt(val)}`, 'warn');
    const pay = Math.min(p.cash, due);
    cashFlow(p, -pay, `${why}（抵押清偿）`, true);
    if (creditor !== null) cashFlow(P(creditor), pay, `${why}（收入）`, true);
    due -= pay;
  }
  if (due > 0) { declareBankrupt(pi, creditor, why); return; }
  if (p.cash > 0 && creditor === null) { /* 多余现金留给玩家 */ }
  log(`<span style="color:${p.color}">■ ${esc(p.name)}</span> 债务清偿完毕。`, 'sys');
  renderAll();
}

function declareBankrupt(pi, creditor, why) {
  const p = P(pi);
  log(`💀 <span style="color:${p.color}">■ ${esc(p.name)}</span> 宣告破产！（因：${why}）`, 'bad');
  const props = Object.keys(G.ownedBy).filter(s => G.ownedBy[s] === pi);
  if (creditor !== null && !P(creditor).dead) {
    for (const s of props) {
      G.ownedBy[s] = creditor;
      log(`💼 债主接管「${sq(Number(s)).name}」`);
    }
    cashFlow(P(creditor), p.cash, '破产接管现金', true);
  } else {
    for (const s of props) { delete G.ownedBy[s]; delete G.lvl[s]; delete G.mort[s]; }
    log('🏛 破产资产由银行没收。');
  }
  p.cash = 0; p.dead = true;
  const alive = alivePlayers();
  if (alive.length <= 1) { G.over = true; endGame(alive[0] || null); }
  renderAll();
}

/* ---------------- 帝国大厦观光费 ---------------- */
async function empireTour() {
  const i = G.cur, p = P(i);
  if (G.over || ownerOf(EMPIRE_ID) !== i) return;
  if (jailBlocked(i)) return;
  const ts = G.players.map((_, j) => j).filter(j => j !== i && !P(j).dead && P(j).cash > 0);
  if (!ts.length) { log('没有可收费的对象。', 'warn'); return; }
  const k = await dlg(`<span class="t-gold">🗽 帝国大厦观光费</span>`,
    `<div class="pmeta">向哪一位玩家收取 ${fmt(EMPIRE_FEE)} 观光费？</div>`,
    ts.map(j => ({ key: String(j), label: `向 ${esc(P(j).name)} 收取 ${fmt(EMPIRE_FEE)}`, cls: 'btn-silver' })).concat([{ key: 'x', label: '取消', cls: 'btn-ghost' }]));
  if (k !== 'x') { await payOrBankrupt(Number(k), i, EMPIRE_FEE, '帝国大厦观光费'); renderAll(); }
}

/* ============================ 结算 ============================ */
function netWorth(pl) {
  let w = pl.cash;
  for (const sid of Object.keys(G.ownedBy)) {
    if (G.ownedBy[sid] === G.players.indexOf(pl)) {
      const s = sq(Number(sid));
      const lv = G.lvl[sid] || 0;
      w += s.price + (G.mort[sid] ? 0 : Math.floor(s.price * lv * 0.5));
    }
  }
  return Math.floor(w);
}

function endGame(winner) {
  G.over = true; G.busy = false;
  const rank = alivePlayers().length > 1
    ? alivePlayers().sort((a, b) => netWorth(b) - netWorth(a))
    : [winner];
  const medals = ['🏆', '🥈', '🥉'];
  const rows = rank.map((pl, i) => `
    <div class="rankRow"><span class="rankPos">${medals[i] || (i + 1) + '.'}</span>
      <span style="color:${pl.color}"><b>■ ${esc(pl.name)}</b></span>
      <span class="muted">${esc(pl.role.name)}</span>
      <span class="t-gold">${fmt(netWorth(pl))}</span></div>`).join('');
  if (winner) log(`🏆 <b>${esc(winner.name)}</b> 成为最后的工业大亨！总资产 ${fmt(netWorth(winner))}`, 'sys');
  dlg(`<span class="t-gold">${winner ? '🏆 时代大亨诞生' : '🏁 对局结束'}</span>`,
    `<div class="winnerArt"><div style="font-size:44px">${winner ? '🏆' : '🏁'}</div>
     <div class="cname">${winner ? esc(winner.name) : '无人幸存'}</div>
     <div class="pmeta">${winner ? `「${esc(winner.role.name)}」 ${esc(winner.role.quote)}` : '所有实业家均告破产'}</div>
     ${winner ? `<div class="camt gain">总资产 ${fmt(netWorth(winner))}</div>` : ''}
     <div class="cmemo">历时 ${G.cycle} 轮 · ${G.war.active ? '经历战争 · ' : ''}${G.depression.active || G.cycle >= 10 ? '经历大萧条 · ' : ''}见证美国半个世纪的兴衰</div></div>
     <div class="rankList">${rows}</div>`,
    [{ key: 'again', label: '再开一局', cls: 'btn-gold' }], { big: true });
}

/* ============================ 渲染 ============================ */
function renderAll() { renderBoard(); renderActions(); renderPlayers(); }

/* 骰子点数 → 3x3 九宫格 */
const PIP_MAP = { 1: [4], 2: [2, 6], 3: [0, 4, 8], 4: [0, 2, 6, 8], 5: [0, 2, 4, 6, 8], 6: [0, 2, 3, 5, 6, 8] };
function diePips(v) {
  const on = new Set(PIP_MAP[v] || []);
  let h = '';
  for (let i = 0; i < 9; i++) h += `<span class="pip ${on.has(i) ? 'on' : ''}"></span>`;
  return h;
}
/* 滚动期间：只更新点数，不重建 DOM，保证跳动动画连贯 */
function updateDiceVisuals() {
  const s = document.getElementById('diceSum');
  if (s) s.textContent = `${G.dice[0]} + ${G.dice[1]} = ${G.dice[0] + G.dice[1]}${G.doubled ? ' · 双数!' : ''}`;
  const b = document.getElementById('diceBtn');
  if (b) b.classList.toggle('double', G.doubled);
}

function gridPos(idx) {
  if (idx >= 0 && idx <= 10) return { row: 11, col: 11 - idx };   // 底边（右下 GO → 左下监狱）
  if (idx >= 11 && idx <= 20) return { row: 21 - idx, col: 1 };   // 左边（自下而上）
  if (idx >= 21 && idx <= 30) return { row: 1, col: idx - 19 };   // 顶边（自左向右）
  return { row: idx - 29, col: 11 };                              // 右边（自上而下）
}

const SEAT_LETTER = ['A', 'B', 'C', 'D', 'E', 'F'];
function renderBoard() {
  const bd = $('board');
  const alive = alivePlayers();
  let html = '';
  for (let i = 0; i < 40; i++) {
    const gp = gridPos(i);
    const oo = ownerOf(i);
    html += `<div class="tile${oo >= 0 ? ' owned' : ''}" data-idx="${i}"
      style="grid-row:${gp.row};grid-column:${gp.col}${oo >= 0 ? `;--oc:${P(oo).color}` : ''}">${tileInner(SQ[i])}</div>`;
  }
  bd.innerHTML = html;
  syncBoardSize();
  const cur = P(G.cur);
  alive.forEach((pl, k) => {
    const tile = bd.querySelector(`[data-idx="${pl.pos}"]`);
    if (!tile) return;
    const tok = document.createElement('div');
    tok.className = 'token' + (pl.jail ? ' jailed' : '');
    tok.style.background = pl.color;
    tok.style.left = (18 + (k % 3) * 32) + '%';
    tok.style.top = (k < 3 ? 36 : 74) + '%';
    tok.textContent = SEAT_LETTER[G.players.indexOf(pl)] || '·';
    if (pl === cur) tok.style.outline = '2px solid #fff';
    tile.appendChild(tok);
  });
}

function tileInner(s) {
  const o = ownerOf(s.id);
  const lv = G.lvl[s.id] || 0;
  const gCss = s.group ? GROUPS[s.group].css : '';
  const mort = G.mort[s.id];
  const edge = o >= 0 ? `<div class="owned-edge" style="background:${P(o).color}"></div>` : '';
  let core = '';
  if (s.type === 'prop' || s.type === 'rail') {
    const nm = esc(s.name) + (s.type === 'rail' ? ' <span style="color:#9fc3d8">⛤</span>' : '');
    core = `
      <div class="bandTop ${gCss}"></div>
      <div class="tlName">${nm}${lv ? `<span class="pips">${'🏠'.repeat(lv)}</span>` : ''}</div>
      <div class="tlMeta">$${s.price}</div>`;
  } else {
    const big = { go: 'GO', chance: '✦', fate: '☠', tax: '税', gojail: '⛓', visit: '🚶', park: '⛱' }[s.type];
    const cls = s.type === 'chance' ? 'bigGold' : s.type === 'fate' ? 'bigSkull' : s.type === 'go' ? 'bigGo' : '';
    const nm = s.type === 'go' ? esc(s.sub) : esc(s.name);
    core = `<div class="tlBig ${cls}">${big}</div><div class="tlName">${nm}</div>`;
  }
  const deadMark = mort ? `<div class="mortMark">抵</div>` : '';
  return `${edge}${core}${deadMark}<div class="tIdx">${s.id}</div>`;
}

/* ---- 中央操作区 ---- */
const ROLE_ICON = { ford: '🚗', rocky: '🛢️', carn: '⚒️', fdr: '🏛️', edis: '💡', clara: '🎬', mars: '🎖️', rockyjr: '🕊️' };

/** 弹窗底部的历史影像图注（事件卡与工厂共用） */
function photoNoteHTML(pic) {
  if (!pic) return '';
  return `<div class="photo-note">📷 历史影像：${esc(pic.note || '')}　·　公共领域馆藏</div>`;
}

/* ======================= 资产账簿（玩家面板 · 可折叠） ======================= */
function togglePanel() {
  if (!G.players.length) return;
  const i = G.cur;
  G.panel[i] = !G.panel[i];
  renderActions();
}

/** 单块地产卡片 */
function propCardHTML(i, sid) {
  const s = sq(sid);
  const lv = G.lvl[sid] || 0;
  const mort = !!G.mort[sid];
  const maxed = lv >= LEVEL_MAX;
  const cost = (!mort && !maxed) ? effectiveUpgradeCost(i, s, lv) : 0;
  const rent = mort ? 0 : rentFor(s, i);
  const bandCls = s.group ? GROUPS[s.group].css : (s.type === 'rail' ? 'g-rr' : 'g-dk');
  const onCombos = COMBOS.filter(c => c.ids.includes(sid) && c.ids.every(id => ownerOf(id) === i));
  const mortVal = Math.floor(s.price * MORTGAGE_RATE);
  const redeVal = Math.ceil(s.price * MORTGAGE_RATE * (1 + REDEEM_INTEREST));
  const jailed = !!P(i).jail;                 // 狱中禁止一切经营操作
  const btn = [];
  if (!mort && !maxed) btn.push(`<button class="btn mini" ${(jailed || P(i).cash < cost || G.usedUpgrade) ? 'disabled' : ''} onclick="doUpgrade(${sid})" title="${jailed ? '狱中无法操作' : ''}">🏭 升级 ${fmt(cost)}</button>`);
  if (!mort) {
    btn.push(`<button class="btn mini" ${(jailed || !mortgageAllowed()) ? 'disabled' : ''} onclick="doMortgage(${sid})" title="${jailed ? '狱中无法操作' : ''}">🏦 抵押 +${fmt(mortVal)}</button>`);
    btn.push(`<button class="btn mini" ${jailed ? 'disabled' : ''} onclick="sellProperty(${sid})" title="${jailed ? '狱中无法操作' : ''}">🏚 出售</button>`);
  } else {
    btn.push(`<button class="btn mini" ${(jailed || P(i).cash < redeVal) ? 'disabled' : ''} onclick="doRedeem(${sid})" title="${jailed ? '狱中无法操作' : ''}">↩ 赎回 ${fmt(redeVal)}</button>`);
  }
  const specials = groupSetNote(i, s);
  return `<div class="pfCard${mort ? ' mort' : ''}" onclick="openPropDetail(${sid})" title="点击查看完整详情">
    <div class="pfCHead">
      <span class="bandChip ${bandCls}"></span>
      <b>${esc(s.name)}</b>
      <span class="pfCity">${esc(s.sub)}</span>
      <span class="pfOpen">🔍</span>
    </div>
    <div class="pfRow">
      <span class="pfLvTxt">Lv ${lv}/${LEVEL_MAX}</span>
      <span class="bar5"><i style="width:${Math.round(lv / LEVEL_MAX * 100)}%"></i></span>
      ${maxed ? '<span class="pfLvTxt gold">✅满级</span>' : ''}
    </div>
    <div class="pfStats">
      <span>购 <b>${fmt(s.price)}</b></span>
      <span>估值 <b>${fmt(estValue(i, sid))}</b></span>
      <span class="pfRent">租金 <b>${fmt(rent)}</b>${lv && !mort ? ` ×${lv + 1}` : ''}</span>
      ${mort ? '<span class="neg">已抵押</span>' : (maxed ? '' : `<span>升级 <b>${fmt(cost)}</b></span>`)}
    </div>
    ${onCombos.length ? `<div class="pfComboRow">${onCombos.map(c => `<span class="pfCombo on">${c.icon} ${c.name}联动</span>`).join('')}</div>` : ''}
    ${specials ? `<div class="pfComboRow">${specials}</div>` : ''}
    <div class="pfActs" onclick="event.stopPropagation()">${btn.join('')}</div>
  </div>`;
}

/** 特殊加成 / 同色成套提示 */
function groupSetNote(i, s) {
  if (!s.group || !GROUP_MEMBERS[s.group]) return '';
  const ids = GROUP_MEMBERS[s.group];
  if (ids.length < 2) return '';
  const have = ids.filter(id => ownerOf(id) === i).length;
  const all = have === ids.length;
  const maxed = all && ids.every(id => (G.lvl[id] || 0) >= LEVEL_MAX);
  if (maxed) return `<span class="pfCombo on">⚡ ${GROUPS[s.group].cn}全套满级 · 租金×2</span>`;
  if (all) return `<span class="pfCombo on">${GROUPS[s.group].cn}已集齐 ${have}/${ids.length}</span>`;
  return `<span class="pfCombo">${GROUPS[s.group].cn} ${have}/${ids.length}</span>`;
}

/** 产业联动清单 */
function comboListHTML(i) {
  return `<div class="cfList">${COMBOS.map(c => {
    const have = c.ids.filter(id => ownerOf(id) === i);
    const on = have.length === c.ids.length;
    const miss = c.ids.filter(id => ownerOf(id) !== i).map(id => sq(id).name).join('、');
    return `<div class="cfRow ${on ? 'ok' : ''}">
      <span class="cfIcon">${c.icon}</span>
      <span class="cfName"><b>${c.name}</b><span class="tiny muted">${c.desc} · ${have.length}/${c.ids.length}${on ? '　已激活' : '　缺：' + esc(miss)}</span></span>
      <span class="cfAmt ${on ? 'pos' : 'muted'}">${on ? '+$' + c.amt + ' / 轮' : '未达成'}</span>
    </div>`;
  }).join('')}</div>`;
}

/** 等级与特权 */
function levelListHTML(meta) {
  return `<div class="cfList">${LEVEL_DEFS.map(d => {
    const got = meta.lv >= d.lv;
    return `<div class="cfRow ${got ? 'ok' : ''}">
      <span class="cfIcon">${got ? '✅' : '⬜'}</span>
      <span class="cfName"><b>${d.icon} Lv${d.lv} ${d.name}</b><span class="tiny muted">解锁：${d.need}　·　特权：${d.desc}</span></span>
      <span class="cfAmt ${got ? 'pos' : 'muted'}">${got ? '已解锁' : '未解锁'}${d.lv === 5 && got && G.exempt ? '' : ''}</span>
    </div>`;
  }).join('')}</div>`;
}

/** 现金流明细 */
function cashflowListHTML(i) {
  const inc = incomeBreakdown(i);
  const meta = playerMeta(i);
  const rows = [{ icon: '🏠', name: '地产租金收入', sub: '他人停驻你的地块时收取', amt: inc.rent }];
  inc.auto.lines.forEach(l => rows.push({ icon: '⭐', name: l.label, sub: '每轮固定入账', amt: l.amt }));
  const notes = [];
  if (meta.lv >= 5) notes.push('👑 大亨特权：全部租金 +20%（已计入）· 命运事件豁免 1 次/局');
  if (G.depression.active) notes.push('📉 大萧条：全部租金减半（已计入）· 银行暂停放贷');
  if (G.war.active) notes.push('⚔ 战争年代：军需类机遇收益 ×2');
  const total = rows.reduce((a, r) => a + r.amt, 0);
  return `<div class="cfList">
    ${rows.map(r => `<div class="cfRow ${r.amt > 0 ? 'ok' : ''}">
      <span class="cfIcon">${r.icon}</span>
      <span class="cfName"><b>${esc(r.name)}</b><span class="tiny muted">${r.sub}</span></span>
      <span class="cfAmt ${r.amt > 0 ? 'pos' : 'muted'}">+$${r.amt.toLocaleString('en-US')}</span>
    </div>`).join('')}
    <div class="cfRow grand">
      <span class="cfIcon">💵</span>
      <span class="cfName"><b>每轮常驻收入合计</b><span class="tiny muted">不含他人路过缴纳的租金波动</span></span>
      <span class="cfAmt gold">$${total.toLocaleString('en-US')}</span>
    </div>
    ${notes.map(n => `<div class="cfRow"><span class="cfIcon">•</span><span class="cfName tiny muted">${n}</span><span class="cfAmt"></span></div>`).join('')}
  </div>`;
}

/** 玩家资产面板（折叠条 / 展开详情） */
function playerPanelHTML() {
  if (!G.players.length) return '';
  const i = G.cur;
  const p = P(i);
  const meta = playerMeta(i);
  const open = !!G.panel[i];
  const ownIds = Object.keys(G.ownedBy).filter(s => G.ownedBy[s] === i).map(Number)
    .sort((a, b) => sq(a).price - sq(b).price);
  const mortCount = ownIds.filter(s => G.mort[s]).length;
  const inc = incomeBreakdown(i);

  const head = `
    <div class="pfHead" style="--oc:${p.color}" onclick="togglePanel()">
      <span class="pfHat">${ROLE_ICON[p.role.key] || '🎩'}</span>
      <div class="pfWho">
        <div class="pfName">${esc(p.name)} <span class="muted tiny">${meta.def.icon} Lv${meta.lv} ${meta.def.name}</span></div>
        <span class="pfSkill">角色技能：${esc(p.role.desc)}</span>
      </div>
      <div class="pfStat">
        <b>${fmt(p.cash)}</b>
        <div class="pfSub">🏠 ${ownIds.length} 处${mortCount ? ` · 抵押 ${mortCount}` : ''}　⭐ ${meta.lv} 级　资产 ${fmt(netWorth(p))}</div>
      </div>
      <button class="pfToggle">${open ? '▲ 收起' : '▶ 展开资产详情'}</button>
    </div>`;

  if (!open) return `<div class="pfWrap collapsed">${head}</div>`;

  const body = `
    <div class="pfBody">
      ${p.jail ? `<div class="jailNotice">⛓ <b>正在服刑（第 ${Math.min((p.jailTurns || 0) + 1, JAIL_TURNS)}/${JAIL_TURNS} 回合）</b> —— 无法进行任何经营操作（扩建 / 抵押 / 赎回 / 出售）。
        坐满 ${JAIL_TURNS} 回合自动刑满释放，或缴纳 ${fmt(JAIL_FINE)} 保释金提前出狱。</div>` : ''}
      <div class="pfSecTitle">📦 地 产 清 单 <span class="muted tiny">（${ownIds.length} 处 · 按价格升序 · 点击卡片查看详情）</span></div>
      ${ownIds.length
        ? `<div class="pfGrid">${ownIds.map(sid => propCardHTML(i, sid)).join('')}</div>`
        : `<div class="emptyState"><div class="esIcon">🏭</div><b>名下暂无产业</b>
             <div class="small muted">掷骰 → 停在<b>无主地产</b>即可按挂牌价收购<br>或落在机遇格碰碰运气</div></div>`}

      <div class="pfSecTitle">📊 产 业 联 动 <span class="muted tiny">（触发即每轮自动入账）</span></div>
      ${comboListHTML(i)}

      <div class="pfSecTitle">⭐ 等 级 与 特 权 <span class="muted tiny">（当前 ${meta.def.icon} Lv${meta.lv} ${meta.def.name}${meta.next ? ' · 下一级：' + meta.next.need : ' · 已至顶阶'}）</span></div>
      ${levelListHTML(meta)}

      <div class="pfSecTitle">💵 现 金 流 明 细 <span class="muted tiny">（每轮）</span></div>
      ${cashflowListHTML(i)}
    </div>`;

  return `<div class="pfWrap">${head}${body}</div>`;
}

/** 地产详情弹窗 */
async function openPropDetail(sid) {
  const s = sq(sid);
  const i = G.cur;
  const p = P(i);
  const mine = ownerOf(sid) === i;
  const owner = ownerOf(sid);
  const lv = G.lvl[sid] || 0;
  const mort = !!G.mort[sid];
  const maxed = lv >= LEVEL_MAX;
  const unowned = owner < 0;
  const rent = unowned ? s.rent : (mort ? 0 : rentFor(s, owner));
  const nextRent = (!unowned && !mort && !maxed) ? rentFor(s, owner, lv + 1) : 0;
  const cost = (!unowned && !mort && !maxed) ? effectiveUpgradeCost(i, s, lv) : 0;

  const combos = COMBOS.filter(c => c.ids.includes(sid));
  const comboLines = combos.map(c => {
    const on = c.ids.every(id => ownerOf(id) === i);
    const others = c.ids.filter(id => id !== sid).map(id => sq(id).name).join('、');
    return `<li>${on ? '✅' : '⬜'} ${c.icon} <b>${c.name}</b> 联动：与「${esc(others)}」同时持有 → 每轮 +$${c.amt}${on ? '（已激活）' : ''}</li>`;
  }).join('');
  const setNote = groupSetNote(i, s);
  const special = SPECIAL_NOTES[s.id];

  const btns = [];
  if (mine && !G.over && !p.jail) {
    if (!mort && !maxed) btns.push({ key: 'up', label: `🏭 升级至 Lv${lv + 1} · ${fmt(cost)}`, cls: 'btn-gold' });
    if (!mort) btns.push({ key: 'mort', label: `🏦 抵押 · +${fmt(Math.floor(s.price * MORTGAGE_RATE))}`, cls: '' });
    else btns.push({ key: 'rede', label: `↩ 赎回 · ${fmt(Math.ceil(s.price * MORTGAGE_RATE * 1.1))}`, cls: '' });
    if (!mort) btns.push({ key: 'sell', label: `🏚 出售 · ${fmt(Math.floor(s.price * SELL_RATE))}`, cls: '' });
  }
  btns.push({ key: 'close', label: '关闭', cls: 'btn-ghost' });

  const pic = factoryPhoto(sid);
  const k = await dlg(
    `<span class="t-gold">${esc(s.name)}</span>`,
    `<div class="propBig group-chip"><b>${esc(s.name)}</b>
       <div style="font-size:11px;letter-spacing:2px;color:#7d6e66;margin-top:3px;">${esc(s.sub)} · ${s.year} · ${owner >= 0 ? '持有者 ' + esc(P(owner).name) : '无主'}</div></div>
     ${(mine && p.jail && owner === i) ? `<div class="jailNotice">⛓ 你正在服刑（${p.jailTurns || 0}/${JAIL_TURNS} 回合）—— 本回合无法对该地产进行任何操作（升级 / 抵押 / 赎回 / 出售）。</div>` : ''}
     <div class="pcols">
       <div>等级 <b>${lv} / ${LEVEL_MAX}</b></div>
       <div>购买价 <b>${fmt(s.price)}</b></div>
       <div>当前估值 <b>${fmt(s.price + Math.ceil(s.price * UPGRADE_RATE * lv))}</b></div>
       <div>基础租金 <b>${fmt(s.rent)}</b></div>
       <div>${unowned ? '挂牌收购价' : '当前实收'} <b class="${unowned || rent ? 'pos' : 'neg'}">${unowned ? fmt(priceFor(p, s)) : (mort ? '已抵押（0）' : fmt(rent) + (lv ? ` ×${lv + 1}` : ''))}</b></div>
       ${(!unowned && !mort && !maxed) ? `<div>下次升级 <b>${fmt(cost)}</b> → 租金 <b>${fmt(nextRent)}</b></div>` : ''}
     </div>
     <div style="margin-top:8px;font-size:12px;">
       <div><b>📌 加成与联动</b></div>
       <ul style="margin:4px 0 0 18px;line-height:1.7;">${comboLines}${special ? `<li>⭐ ${esc(special)}</li>` : ''}</ul>
       ${setNote ? `<div class="cmemo hit">${setNote}</div>` : ''}
       <div style="margin-top:8px;"><b>📜 时代背景</b></div>
       <div class="pdesc" style="text-align:left;">${esc(s.desc)}</div>
     </div>
     ${photoNoteHTML(pic)}`,
    btns, { photo: pic && pic.img, tone: 'prop' });

  if (k === 'up') await doUpgrade(sid);
  else if (k === 'mort') await doMortgage(sid);
  else if (k === 'rede') await doRedeem(sid);
  else if (k === 'sell') await sellProperty(sid);
}

/* 特殊地块的加成说明（详情弹窗用） */
const SPECIAL_NOTES = {};
(function buildSpecialNotes() {
  SPECIAL_NOTES[ATT_ID] = '持有者的事件罚款减免 20%。';
  SPECIAL_NOTES[HOOVER_ID] = '持有者名下所有地产租金 +15%。';
  SPECIAL_NOTES[TVA_ID] = '持有者名下所有工业类地产租金 +10%。';
  SPECIAL_NOTES[ROCKCENTER_ID] = `持有者每轮额外收入 ${'$'}150。`;
  SPECIAL_NOTES[EMPIRE_ID] = `每轮可向任一玩家收取 ${'$'}100 观光费。`;
  SPECIAL_NOTES[CENTRAL_RAIL_ID] = '持有者名下所有铁路租金 ×2。';
})();


function renderActions() {
  const box = $('interior');
  if (!G.players.length || P(G.cur).dead) { box.innerHTML = ''; return; }
  const p = P(G.cur);
  const i = G.cur;

  const year = 1900 + (G.cycle - 1);
  const eraName = G.war.active ? '战争年代' : (G.depression.active ? '大萧条' : (year >= 1920 ? '咆哮的二十年代' : '镀金时代'));
  const eraCls = G.war.active ? 'war' : (G.depression.active ? 'dep' : '');

  const tags = [];
  if (p.jail) tags.push(`<span class="l-tag jail">⛓ 服刑 ${Math.min((p.jailTurns || 0) + 1, JAIL_TURNS)}/${JAIL_TURNS}</span>`);
  if (G.doubled && G.extraRoll) tags.push('<span class="l-tag">双数 · 再掷</span>');
  if (G.usedUpgrade) tags.push('<span class="l-tag">本回合已扩建</span>');
  const hint = G.busy ? '结算中…'
    : p.jail
      ? `⛓ 服刑中（第 ${Math.min((p.jailTurns || 0) + 1, JAIL_TURNS)}/${JAIL_TURNS} 回合）—— 本回合无事可做，点「继续服刑」结束；坐满 ${JAIL_TURNS} 回合自动出狱，或缴 ${fmt(JAIL_FINE)} 保释`
      : (G.extraRoll ? '双数奖励，可再掷一次' : (G.rollCount > 0 ? '结算中…' : '点击骰子开始行动'));

  const empireBtn = (ownerOf(EMPIRE_ID) === i && !p.jail)
    ? `<button class="btn" onclick="empireTour()">🗽 观光费 ${fmt(EMPIRE_FEE)}</button>` : '';
  // 狱中禁止一切操作，唯一例外：缴纳保释金提前出狱（否则坐满 3 回合自动释放）
  const jailBtns = p.jail ? `
    <button class="btn" onclick="bailAndRoll()" ${(G.busy || p.cash < JAIL_FINE) ? 'disabled' : ''}
      title="${p.cash < JAIL_FINE ? `现金不足（需 ${fmt(JAIL_FINE)}）` : `支付 ${fmt(JAIL_FINE)} 立即出狱并正常掷骰`}">🔓 保释出狱 ${fmt(JAIL_FINE)}</button>
    <button class="btn btn-ghost" onclick="serveJailTurn()" ${G.busy ? 'disabled' : ''}
      title="狱中无操作，跳过本回合继续服刑">▶ 继续服刑（跳过本回合）</button>` : '';

  const done = p.jailTurns || 0;
  const jailBanner = p.jail ? `
    <div class="jailBanner">
      <span class="jbIcon">⛓</span>
      <span class="jbTxt"><b>服刑中 · 本回合不能进行任何操作</b>　
        不能掷骰子、不能扩建 / 抵押 / 赎回 / 出售 / 收观光费 —— 本回合没有可做的事，点右侧 <b>「继续服刑」</b> 结束本回合。<br>
        服刑进度 <b>${Math.min(done + 1, JAIL_TURNS)} / ${JAIL_TURNS}</b> 回合，坐满即自动刑满释放（还需 ${Math.max(0, JAIL_TURNS - done - 1)} 回合）。
        想提前出来：<b>缴纳保释金 ${fmt(JAIL_FINE)}</b>。</span>
    </div>` : '';

  box.innerHTML = `
    ${jailBanner}
    <div class="dash-header">
      <div class="year-display">
        <span id="yearNum">${year}</span>
        <span class="era-badge ${eraCls}">${eraName} · 第 ${G.cycle} 轮</span>
      </div>
      <div class="dash-btns">
        ${tags.join('')}
        <button class="btn" onclick="togglePanel()">🏛 资产账簿</button>
      </div>
    </div>

    <div class="ledger-container" id="playerCol"></div>

    <div class="controls">
      <div id="turn-msg">
        <div class="t-label">CURRENT TURN / 当前回合</div>
        <div class="t-name-cn" style="color:${p.color}">${esc(p.name)}</div>
        <div class="t-name-en">${ROLE_ICON[p.role.key] || ''} ${esc(p.role.name)} · ${esc(p.role.desc)}</div>
        <div class="t-hint">${hint}</div>
      </div>
      <div style="display:flex;flex-direction:column;align-items:center;gap:2px;">
        <span id="diceSum">${G.rollCount ? `${G.dice[0]} + ${G.dice[1]} = ${G.dice[0] + G.dice[1]}` : '—'}</span>
        <button id="diceBtn" class="${G.doubled ? 'double' : ''}" ${canRoll() ? '' : 'disabled'} onclick="rollDice()"
          title="${p.jail ? '狱中不能掷骰子' : '掷骰子'}">🎲</button>
      </div>
      <div class="ctrl-btns">
        ${jailBtns}
        ${empireBtn}
      </div>
    </div>

    ${playerPanelHTML()}

    <div id="logBox">${logHTML()}</div>`;

  renderPlayers();
}

/* ---- 侧栏玩家榜 ---- */
function renderPlayers() {
  const wrap = $('playerCol');
  if (!wrap) return;
  wrap.innerHTML = G.players.map((pl, i) => {
    const cur = i === G.cur;
    const meta = playerMeta(i);
    const tags = [];
    if (pl.jail) tags.push(`<span class="l-tag jail">⛓ 服刑 ${Math.min((pl.jailTurns || 0) + 1, JAIL_TURNS)}/${JAIL_TURNS}</span>`);
    tags.push(`<span class="l-tag lv">⭐${meta.lv} ${meta.def.name}</span>`);
    if (countFullOwned(i)) tags.push(`<span class="l-tag">🏭 ${countFullOwned(i)} 满级</span>`);
    const rows = (pl.ledger || []).slice(0, 18).map(l =>
      `<div class="log-item"><span>${esc(l.n)}</span><span class="${l.v >= 0 ? 'pos' : 'neg'}">${l.v > 0 ? '+' : ''}${l.v}</span></div>`).join('');
    return `<div class="ledger-col${cur ? ' active' : ''}${pl.dead ? ' dead' : ''}" style="border-top-color:${pl.color}">
      <div class="l-head">
        <div class="l-name" style="color:${pl.color}">${SEAT_LETTER[i] || ''} · ${esc(pl.name)}</div>
        <div class="l-role">${ROLE_ICON[pl.role.key] || ''} ${esc(pl.role.name)}</div>
        <div class="l-cash${pl.cash < 0 ? ' negative' : ''}">$${Math.round(pl.cash).toLocaleString('en-US')}</div>
        <div class="l-tags">${tags.join('')}</div>
        <div class="l-role">地产 ${countOwned(i)} · 资产 ${fmt(netWorth(pl))}</div>
      </div>
      <div class="l-list">${rows || '<div class="log-item"><span>尚无流水</span></div>'}</div>
    </div>`;
  }).join('');
}

/* ============================ 开场：设置 → 翻牌 → 定序 ============================ */
function renderSetup() {
  let html = '';
  for (let i = 0; i < G.playerCount; i++) {
    html += `<div class="setupRow">
      <span class="plDot" style="background:${COLOR[i]}"></span>
      <input class="nameInput" id="pn${i}" maxlength="8" value="${esc(G.playerNames[i] || '')}" placeholder="玩家 ${i + 1}">
    </div>`;
  }
  $('setupBody').innerHTML = html;
  $('cnt').textContent = G.playerCount;
}
function decP() { G.playerCount = Math.max(2, G.playerCount - 1); G.playerNames.length = G.playerCount; renderSetup(); }
function incP() { G.playerCount = Math.min(6, G.playerCount + 1); G.playerNames.push(''); renderSetup(); }

let _revealCount = 0, _revealed = 0;

/** 阶段二：翻开角色卡 */
function toRevealPhase() {
  const names = [];
  for (let i = 0; i < G.playerCount; i++) {
    const el = $('pn' + i);
    names.push((el ? el.value : '').trim());
  }
  G.playerNames = names;
  const deck = shuffle(ROLES.slice());
  G.pendingRoles = deck.slice(0, G.playerCount);
  G.seatOrder = null;
  _revealed = 0; _revealCount = G.playerCount;

  const row = $('cardReveal');
  row.innerHTML = G.pendingRoles.map((r, i) => {
    const c = COLOR[i];
    return `<div class="role-card" data-i="${i}" style="--rc:${c}">
      <div class="card-face card-front">?</div>
      <div class="card-face card-back" style="border-color:${c}">
        <div>
          <div class="c-role">${esc(G.playerNames[i] || '玩家 ' + (i + 1))} · 时代角色</div>
          <div class="c-name" style="color:${c}">${ROLE_ICON[r.key] || ''} ${esc(r.name)}</div>
          <div class="c-monologue">「${esc(r.quote.replace(/[「」]/g, ''))}」<br><br>${esc(r.desc)}</div>
        </div>
        <div class="c-cash">起始 $${START_CASH.toLocaleString('en-US')}</div>
      </div></div>`;
  }).join('');
  row.querySelectorAll('.role-card').forEach(el => {
    el.onclick = () => {
      if (el.classList.contains('flipped')) return;
      el.classList.add('flipped');
      AudioFX.init(); AudioFX.tone(400 + Math.random() * 300, 'sine', 0.12, 0.05);
      _revealed++;
      if (_revealed >= _revealCount) {
        $('revealFoot').innerHTML = '<button class="btn btn-gold big" onclick="toOrderPhase()">掷骰定序 →</button>';
      } else {
        $('revealFoot').innerHTML = `<span class="muted">已翻开 ${_revealed}/${_revealCount} 张…</span>`;
      }
    };
  });
  $('revealFoot').innerHTML = `<span class="muted">点击卡牌，翻开你的时代角色（${_revealed}/${_revealCount}）</span>`;
  $('phaseSetup').style.display = 'none';
  $('phaseReveal').style.display = 'block';
}

/** 阶段三：掷骰定序 */
function toOrderPhase() {
  $('phaseReveal').style.display = 'none';
  $('phaseOrder').style.display = 'block';
  $('orderArea').innerHTML = G.pendingRoles.map((r, i) =>
    `<div class="order-slot"><div class="order-dice" style="color:${COLOR[i]};border-color:${COLOR[i]}">-</div>
      <div style="font-size:10px;font-weight:bold;color:${COLOR[i]}">${esc(G.playerNames[i] || '玩家 ' + (i + 1))}</div></div>`).join('');
}

async function runOrderRoll() {
  const slots = [...document.querySelectorAll('#orderArea .order-dice')];
  AudioFX.init();
  for (let k = 0; k < 12; k++) {
    slots.forEach(s => { s.textContent = 1 + Math.floor(Math.random() * 6); });
    AudioFX.tone(700 + Math.random() * 300, 'square', 0.04, 0.02);
    await sleep(70);
  }
  const rolls = G.pendingRoles.map(() => 1 + Math.floor(Math.random() * 6) + Math.random());
  const order = rolls.map((v, i) => ({ i, v })).sort((a, b) => b.v - a.v).map(x => x.i);
  G.seatOrder = order;
  slots.forEach((s, i) => { s.textContent = 1 + Math.floor(rolls[i]); s.style.background = '#fff'; s.style.fontWeight = '900'; });
  log(`掷骰定序：${order.map((pIdx, n) => `${n + 1}.${esc(G.playerNames[pIdx] || '玩家')}`).join('　')}`, 'sys');
  $('orderFoot').innerHTML = '<button class="btn btn-red big" onclick="startGame()">迈入 1900 年</button>';
}

function startGame() {
  $('setupModal').classList.remove('show');
  newGame();
  AudioFX.playCash(true);
}

function showRules() { $('rulesModal').classList.add('show'); }
function closeRules() { $('rulesModal').classList.remove('show'); }
function askRestart() {
  dlg('重新开局？', '<div class="pmeta">当前对局进度将全部清空。</div>',
    [{ key: 'yes', label: '重新开局', cls: 'btn-gold' }, { key: 'no', label: '继续游戏', cls: 'btn-ghost' }])
    .then(r => {
      if (r !== 'yes') return;
      G.over = true; G.logs = [];
      $('board').innerHTML = ''; $('interior').innerHTML = '';
      $('phaseSetup').style.display = 'block';
      $('phaseReveal').style.display = 'none';
      $('phaseOrder').style.display = 'none';
      $('setupModal').classList.add('show');
      renderSetup();
    });
}

function sq(sid) { return SQ[sid]; }

/* ============================ 启动 ============================ */
/* ---------------- 跨浏览器兜底：棋盘等比尺寸 ----------------
 * 现代浏览器（含 Safari 15+）用 CSS aspect-ratio 即可；
 * 旧版 Safari（<15）不支持 aspect-ratio，会退化成高度塌陷，
 * 这里在缺失时用 JS 显式同步「高度 = 宽度」，并跟随窗口尺寸。 */
function syncBoardSize() {
  const bd = document.getElementById('board');
  if (!bd) return;
  const arOK = window.CSS && CSS.supports && CSS.supports('aspect-ratio', '1 / 1');
  if (arOK) { bd.style.height = ''; return; }
  // 用 offsetWidth（含边框，即 border-box 宽度）—— clientWidth 不含边框，会少 28px 导致棋盘不方
  const w = bd.offsetWidth;
  if (w) bd.style.height = w + 'px';
}

window.addEventListener('DOMContentLoaded', () => {
  syncBoardSize();
  window.addEventListener('resize', syncBoardSize);
  renderSetup();
  log('欢迎来到 <b>镀金时代 · 1900–1950</b> —— 工业大亨的黄金年代。', 'sys');
  log('点击「时代手册」查看完整规则与设计裁定。', 'sys');

  // 点击棋盘上的工厂 / 铁路 → 打开地产详情（无主则显示挂牌信息）
  const bd = $('board');
  if (bd) bd.addEventListener('click', e => {
    if (!G.players.length || G.over) return;
    const t = e.target.closest ? e.target.closest('.tile') : null;
    if (!t || !t.dataset) return;
    const idx = Number(t.dataset.idx);
    const s = sq(idx);
    if (!s || (s.type !== 'prop' && s.type !== 'rail')) return;
    openPropDetail(idx);
  });
});
