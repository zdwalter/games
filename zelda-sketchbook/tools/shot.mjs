/**
 * 截图工具（基于 Chrome DevTools Protocol，无需额外依赖）
 * 用法：
 *   node tools/shot.mjs full            整页长图 → img/shot-full.png
 *   node tools/shot.mjs sections        每个 <section> 一张 → img/shot-01.png ...
 *   node tools/shot.mjs one <选择器> [名称]   只拍某个元素
 *
 * 拍之前会强制触发所有出场动画，保证和用户滚动到底看到的一样。
 */
import { spawn } from "node:child_process";
import { writeFile, mkdir } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const CHROME = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const PORT = 9333;
const WIDTH = Number(process.env.SHOT_W || 1440);
const HEIGHT = Number(process.env.SHOT_H || 900);
const SCALE = Number(process.env.SHOT_SCALE || 1);
const PAGE = process.env.SHOT_URL || "index.html";

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/* ---------- 极简 CDP 客户端 ---------- */
class CDP {
  constructor(url) {
    this.ws = new WebSocket(url);
    this.id = 0;
    this.pending = new Map();
    this.handlers = new Map();
    this.ws.addEventListener("message", (ev) => {
      const msg = JSON.parse(ev.data);
      if (msg.id && this.pending.has(msg.id)) {
        const { resolve: res, reject } = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        msg.error ? reject(new Error(JSON.stringify(msg.error))) : res(msg.result);
      } else if (msg.method) {
        (this.handlers.get(msg.method) || []).forEach((h) => h(msg.params));
      }
    });
  }
  ready() {
    return new Promise((res, rej) => {
      this.ws.addEventListener("open", res, { once: true });
      this.ws.addEventListener("error", () => rej(new Error("CDP 连接失败")), { once: true });
    });
  }
  send(method, params = {}) {
    const id = ++this.id;
    return new Promise((res, rej) => {
      this.pending.set(id, { resolve: res, reject: rej });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }
  once(method) {
    return new Promise((res) => {
      const h = (p) => {
        const arr = this.handlers.get(method) || [];
        this.handlers.set(method, arr.filter((x) => x !== h));
        res(p);
      };
      this.handlers.set(method, [...(this.handlers.get(method) || []), h]);
    });
  }
  close() { try { this.ws.close(); } catch {} }
}

async function getJSON(path) {
  for (let i = 0; i < 60; i++) {
    try {
      const r = await fetch(`http://127.0.0.1:${PORT}${path}`);
      if (r.ok) return await r.json();
    } catch {}
    await sleep(250);
  }
  throw new Error("Chrome 调试端口没起来");
}

/* 强制展示所有内容（等价于用户滚到底） */
const FORCE_REVEAL = `
  document.querySelectorAll('[data-reveal]').forEach(e => e.classList.add('is-in'));
  document.querySelectorAll('.draw-ready').forEach(e => e.classList.add('draw-go'));
  document.querySelectorAll('.wash-ready').forEach(e => e.classList.add('wash-go'));
  document.querySelectorAll('.ln--ghost').forEach(e => e.style.opacity = '');
  document.querySelectorAll('.fairy').forEach(e => e.style.animation = 'none');
  document.querySelectorAll('.pin text').forEach(e => e.style.opacity = '');
  true;
`;

async function main() {
  // 兜底超时：Chrome 偶尔会在退出时挂住
  const guard = setTimeout(() => { console.error("截图超时"); process.exit(1); }, 200000);
  guard.unref?.();
  const mode = process.argv[2] || "sections";
  const arg1 = process.argv[3];
  const arg2 = process.argv[4];

  // 注意：这台机器上 Chrome 需要关掉 GPU 沙箱 + 把 profile 放在工作区内，
  // 否则会因为写不了 ~/Library 而直接退出。
  const userDir = resolve(ROOT, ".chrome-profile");
  const chrome = spawn(CHROME, [
    "--headless=new",
    "--no-sandbox",
    "--disable-gpu-sandbox",
    "--in-process-gpu",
    "--disable-gpu",
    "--hide-scrollbars",
    "--no-first-run",
    "--no-default-browser-check",
    "--disable-extensions",
    "--disable-crash-reporter",
    "--disable-breakpad",
    "--mute-audio",
    "--remote-allow-origins=*",
    `--remote-debugging-port=${PORT}`,
    `--user-data-dir=${userDir}`,
    `--window-size=${WIDTH},${HEIGHT}`,
    "about:blank",
  ], { stdio: "ignore" });

  let cdp;
  try {
    console.error("[shot] chrome 已就绪");
    const version = await getJSON("/json/version");
    cdp = new CDP(version.webSocketDebuggerUrl);
    await cdp.ready();

    const { targetId } = await cdp.send("Target.createTarget", { url: "about:blank" });
    const list = await getJSON("/json/list");
    const page = list.find((t) => t.id === targetId);
    const p = new CDP(page.webSocketDebuggerUrl);
    await p.ready();
    console.error("[shot] 已连接页面");

    const collected = [];
    p.handlers.set("Runtime.exceptionThrown", [(e) => collected.push("EXCEPTION: " + (e.exceptionDetails?.text || "") + " " + (e.exceptionDetails?.exception?.description || ""))]);
    p.handlers.set("Runtime.consoleAPICalled", [(e) => collected.push("console." + e.type + ": " + (e.args || []).map((a) => a.value ?? a.description ?? "").join(" "))]);
    await p.send("Page.enable");
    await p.send("Runtime.enable");
    await p.send("Emulation.setDeviceMetricsOverride", {
      width: WIDTH, height: HEIGHT, deviceScaleFactor: SCALE, mobile: false,
    });

    const loaded = p.once("Page.loadEventFired");
    await p.send("Page.navigate", { url: /^https?:/.test(PAGE) ? PAGE : `file://${ROOT}/${PAGE}` });
    await loaded;
    console.error("[shot] 页面加载完成");
    await sleep(1200);
    await p.send("Runtime.evaluate", { expression: FORCE_REVEAL });
    // SHOT_PRE：截图前先跑一段 JS（比如打开提灯模式、点开某个交互）
    if (process.env.SHOT_PRE) {
      await p.send("Runtime.evaluate", { expression: process.env.SHOT_PRE, awaitPromise: true });
      await sleep(Number(process.env.SHOT_PRE_WAIT || 600));
    }
    await sleep(2600); // 等描边动画画完
    console.error("[shot] 动画已就绪");

    await mkdir(resolve(ROOT, "shots"), { recursive: true });

    const shot = async (clip, out) => {
      const { data } = await p.send("Page.captureScreenshot", {
        format: "png",
        captureBeyondViewport: true,
        clip: { x: 0, y: 0, width: WIDTH, height: HEIGHT, scale: SCALE, ...clip },
      });
      await writeFile(out, Buffer.from(data, "base64"));
      console.error("[shot] 写入完成");
      console.log(`→ ${out.replace(ROOT + "/", "")}`);
    };

    const metrics = await p.send("Page.getLayoutMetrics");
    const full = metrics.cssContentSize || metrics.contentSize;

    if (mode === "errors") {
      await sleep(2500);
      console.log(collected.length ? collected.join("\n") : "（没有报错）");
    } else if (mode === "eval") {
      // awaitPromise：允许表达式返回 Promise（比如 await document.fonts.load(...)）
      const { result } = await p.send("Runtime.evaluate", {
        expression: arg1,
        returnByValue: true,
        awaitPromise: true,
      });
      console.log(JSON.stringify(result.value ?? result.description, null, 2));
    } else if (mode === "full") {
      await shot({ x: 0, y: 0, width: full.width, height: Math.min(full.height, 30000) },
        resolve(ROOT, "shots/shot-full.png"));
    } else if (mode === "sections") {
      const { result } = await p.send("Runtime.evaluate", {
        expression: `JSON.stringify([...document.querySelectorAll('section, header.hero, footer')].map((el,i)=>{const r=el.getBoundingClientRect();return {i, top:r.top+scrollY, h:r.height, id: el.id || el.className.split(' ')[0]};}))`,
        returnByValue: true,
      });
      const rects = JSON.parse(result.value);
      let n = 0;
      for (const r of rects) {
        if (r.h < 40) continue;
        n++;
        const name = `shots/shot-${String(n).padStart(2, "0")}-${r.id}.png`;
        await shot({ x: 0, y: Math.round(r.top), width: WIDTH, height: Math.min(Math.round(r.h), 6000) }, resolve(ROOT, name));
      }
      console.log(`${n} 张分节截图`);
    } else if (mode === "click") {
      await p.send("Runtime.evaluate", {
        expression: `(()=>{const el=document.querySelector(${JSON.stringify(arg1)});if(!el)return 'null';el.click();return 'ok';})()`,
        returnByValue: true,
      });
      await sleep(Number(arg2) || 900);
      const { data } = await p.send("Page.captureScreenshot", { format: "png" });
      const out = resolve(ROOT, `shots/${process.argv[5] || "shot-click"}.png`);
      await writeFile(out, Buffer.from(data, "base64"));
      console.log(`→ ${out.replace(ROOT + "/", "")}`);
    } else if (mode === "hover") {
      // 模拟鼠标悬停到某个元素上，再截图，用来验收 hover 交互
      const { result } = await p.send("Runtime.evaluate", {
        expression: `(()=>{const el=document.querySelector(${JSON.stringify(arg1)});if(!el)return 'null';const r=el.getBoundingClientRect();return JSON.stringify({x:r.left+r.width/2,y:r.top+r.height/2,w:r.width,h:r.height,top:r.top});})()`,
        returnByValue: true,
      });
      if (result.value === "null") throw new Error(`找不到元素：${arg1}`);
      const r = JSON.parse(result.value);
      // 注意：html 上有 scroll-behavior:smooth，必须显式 instant，否则截图会拍到滚动中途
      await p.send("Runtime.evaluate", {
        expression: `window.scrollTo({top: Math.max(0, ${r.top} - 220), left: 0, behavior: 'instant'})`,
      });
      await sleep(1200);
      const { result: r2 } = await p.send("Runtime.evaluate", {
        expression: `(()=>{const el=document.querySelector(${JSON.stringify(arg1)});const b=el.getBoundingClientRect();return JSON.stringify({x:b.left+b.width/2,y:b.top+b.height/2});})()`,
        returnByValue: true,
      });
      const pt = JSON.parse(r2.value);
      await p.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: pt.x, y: pt.y, buttons: 0 });
      await sleep(1400);
      const { data } = await p.send("Page.captureScreenshot", { format: "png" });
      const out = resolve(ROOT, `shots/${arg2 || "shot-hover"}.png`);
      await writeFile(out, Buffer.from(data, "base64"));
      console.log(`→ ${out.replace(ROOT + "/", "")}`);
    } else if (mode === "at") {
      const y = Number(arg1 || 0);
      await p.send("Runtime.evaluate", { expression: `window.scrollTo(0, ${y})` });
      await sleep(900);
      const { data } = await p.send("Page.captureScreenshot", { format: "png" });
      const out = resolve(ROOT, `shots/${arg2 || "shot-at"}.png`);
      await writeFile(out, Buffer.from(data, "base64"));
      console.log(`→ ${out.replace(ROOT + "/", "")}`);
    } else if (mode === "one") {
      const { result } = await p.send("Runtime.evaluate", {
        expression: `(()=>{const el=document.querySelector(${JSON.stringify(arg1)});if(!el)return 'null';const r=el.getBoundingClientRect();return JSON.stringify({x:r.left+scrollX,y:r.top+scrollY,w:r.width,h:r.height});})()`,
        returnByValue: true,
      });
      if (result.value === "null") throw new Error(`找不到元素：${arg1}`);
      const r = JSON.parse(result.value);
      const pad = 12;
      await shot(
        { x: Math.max(0, r.x - pad), y: Math.max(0, r.y - pad), width: r.w + pad * 2, height: r.h + pad * 2 },
        resolve(ROOT, `shots/${arg2 || "shot-one"}.png`)
      );
    }

    p.close();
  } finally {
    cdp && cdp.close();
    chrome.kill("SIGKILL");
  }
}

main().catch((e) => { console.error("截图失败：", e.message); process.exit(1); });
