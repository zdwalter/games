/**
 * 字体子集构建脚本
 * 扫描 index.html 里真正用到的字符，向 Google Fonts 只请求这些字形，
 * 下载到 fonts/ 并生成本地 fonts.css —— 页面离线也能用上手写字体。
 *
 * 用法： node tools/build-fonts.mjs
 */
import { readFile, writeFile, mkdir, readdir, stat } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");

/* 用法：
     node tools/build-fonts.mjs                                    # 默认：手绘本 + 游戏页
     node tools/build-fonts.mjs ../portal/index.html,../portal/portal.css ../portal/fonts
   第二个参数是逗号分隔的源文件/目录（相对本目录，目录会展开成里面的 .html/.js），
   第三个是字体输出目录。
   ⚠️ 默认必须包含 game.html 和 js/game/ —— 否则关卡名、Boss 名这些
      只出现在游戏里的字会掉回系统字体，页面上字体不统一。 */
const DEFAULT_SRC = "index.html,game.html,js/main.js,js/game";
const SRC_FILES = (process.argv[2] || DEFAULT_SRC).split(",").map((x) => x.trim());
const OUT_DIR = process.argv[3] || "fonts";
const UA =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0 Safari/537.36";

const FAMILIES = [
  { name: "Ma Shan Zheng", css: "Ma+Shan+Zheng", file: "mashanzheng" },
  { name: "ZCOOL KuaiLe", css: "ZCOOL+KuaiLe", file: "zcoolkuaile" },
  { name: "Gaegu", css: "Gaegu:wght@400", file: "gaegu-400", weight: "400" },
  { name: "Gaegu", css: "Gaegu:wght@700", file: "gaegu-700", weight: "700" },
];

/** 收集页面里出现的所有字符（含 JS 里的字符串） */
/** 目录展开成里面的 .html/.js，方便一次扫一整个游戏目录 */
async function expandSources(list) {
  const out = [];
  for (const p of list) {
    const full = resolve(ROOT, p);
    try {
      const st = await stat(full);
      if (st.isDirectory()) {
        for (const e of await readdir(full, { withFileTypes: true })) {
          if (e.isFile() && /\.(js|mjs|html)$/.test(e.name)) out.push(full + "/" + e.name);
        }
      } else {
        out.push(full);
      }
    } catch {
      /* 不存在就跳过 */
    }
  }
  return out;
}

async function collectChars() {
  const files = await expandSources(SRC_FILES);
  const set = new Set();
  for (const f of files) {
    let text = "";
    try {
      text = await readFile(f, "utf8");
    } catch {
      continue;
    }
    for (const ch of text) {
      const code = ch.codePointAt(0);
      // 跳过控制字符与代理对残留
      if (code < 32) continue;
      if (ch === "\n" || ch === "\t" || ch === "\r") continue;
      set.add(ch);
    }
  }
  // 常用备份字符，避免小改动后缺字
  for (const ch of "0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ .,:;!?·—…“”‘’（）《》%+-×÷/|\\") set.add(ch);
  return [...set].join("");
}

async function fetchText(url) {
  const res = await fetch(url, { headers: { "User-Agent": UA } });
  if (!res.ok) throw new Error(`${res.status} ${url}`);
  return res.text();
}

/** 把码点压缩成 unicode-range 字符串，例如 "U+4e00-4e05, U+4e10" */
function toUnicodeRange(chars) {
  const cps = [...new Set([...chars].map((c) => c.codePointAt(0)))].sort((a, b) => a - b);
  const parts = [];
  let start = cps[0], prev = cps[0];
  for (let i = 1; i <= cps.length; i++) {
    const cp = cps[i];
    if (cp === prev + 1) { prev = cp; continue; }
    parts.push(start === prev ? `U+${start.toString(16)}` : `U+${start.toString(16)}-${prev.toString(16)}`);
    start = prev = cp;
  }
  return parts.join(", ");
}

/**
 * ⚠️ 关键经验：用字少的时候，Google Fonts 会返回「一个只含这些字」的单个字体文件；
 * 但用字一多（实测 800 字以上就会）它会改成返回几十个 unicode-range 分片，
 * 每片都是完整的标准分片，加起来好几 MB —— 子集化就白做了。
 * 所以这里把字符切成小批，每批单独请求，每批都能拿到那个「只含这批字」的小文件。
 */
async function fetchOneBatch(fam, batch, index) {
  const url = `https://fonts.googleapis.com/css2?family=${fam.css}&text=${encodeURIComponent(batch)}&display=swap`;
  const css = await fetchText(url);
  const faces = [...css.matchAll(/@font-face\s*\{([^}]*)\}/g)].map((m) => m[1]);

  const out = [];
  if (faces.length === 1) {
    // 理想情况：单片，且只含这批字
    const u = faces[0].match(/url\((https:\/\/[^)]+)\)/);
    if (u) {
      return [{ url: u[1], range: toUnicodeRange(batch), part: index }];
    }
    return out;
  }

  // 兜底：批还是太大，退化成多分片，就用它自带的范围
  let sub = 0;
  for (const face of faces) {
    const u = face.match(/url\((https:\/\/[^)]+)\)/);
    const range = (face.match(/unicode-range:\s*([^;]+);/) || [])[1];
    if (u) out.push({ url: u[1], range: range && range.trim(), part: `${index}-${sub++}` });
  }
  return out;
}

async function build() {
  await mkdir(resolve(ROOT, OUT_DIR), { recursive: true });
  const chars = [...(await collectChars())];
  console.log(`字符数：${chars.length}`);

  const BATCH = 240;
  const batches = [];
  for (let i = 0; i < chars.length; i += BATCH) batches.push(chars.slice(i, i + BATCH).join(""));

  const blocks = [];
  const covered = new Set();
  let totalBytes = 0;

  for (const fam of FAMILIES) {
    let part = 0;
    for (const batch of batches) {
      const files = await fetchOneBatch(fam, batch, part);
      for (const f of files) {
        const bin = await fetch(f.url, { headers: { "User-Agent": UA } });
        if (!bin.ok) {
          console.warn(`⚠️  ${fam.name} 有一批下载失败 (${bin.status})`);
          continue;
        }
        const buf = Buffer.from(await bin.arrayBuffer());
        const name = `${fam.file}-p${String(f.part).padStart(2, "0")}.woff2`;
        await writeFile(resolve(ROOT, OUT_DIR, name), buf);
        totalBytes += buf.length;

        blocks.push(
          `@font-face {\n` +
            `  font-family: "${fam.name}";\n` +
            `  font-style: normal;\n` +
            `  font-weight: ${fam.weight || 400};\n` +
            `  font-display: swap;\n` +
            `  src: url("${name}") format("woff2");\n` +
            (f.range ? `  unicode-range: ${f.range};\n` : "") +
            `}`
        );
        if (f.range) for (const c of batch) covered.add(c);
      }
      part++;
    }
    console.log(`✓ ${fam.name} → ${part} 批`);
  }

  const out =
    `/* 由 tools/build-fonts.mjs 自动生成 —— 请勿手改 */\n` +
    `/* 仅包含页面实际用到的字形，可离线使用 */\n\n` +
    blocks.join("\n\n") +
    "\n";
  await writeFile(resolve(ROOT, OUT_DIR, "fonts.css"), out);

  // 自检：页面里用到的字，是不是都被某个 @font-face 的 unicode-range 覆盖了
  const missing = chars.filter((c) => c.trim() && !covered.has(c));
  console.log(`✓ ${OUT_DIR}/fonts.css（${blocks.length} 条 @font-face，共 ${(totalBytes / 1024).toFixed(0)} KB）`);
  if (missing.length) {
    console.warn(`⚠️  有 ${missing.length} 个字符没有对应字体，会回落成系统字体：${missing.slice(0, 40).join("")}`);
  } else {
    console.log("✓ 覆盖自检通过：页面用到的字符全部有对应字形");
  }
}

build().catch((err) => {
  console.error("构建失败：", err.message);
  process.exit(1);
});
