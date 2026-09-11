/**
 * 组装要部署的整站
 *
 *   node portal/build.mjs
 *
 * 产出 dsh/deploy/：
 *   index.html          门户首页（列出所有游戏）
 *   portal.css / fonts/ 门户自己的样式与字体子集
 *   assets/             封面图
 *   zelda/              塞尔达那一款（手绘本 + 游戏）
 *
 * 加新游戏：把它的目录塞进 GAMES 数组即可。
 */
import { cp, mkdir, rm, writeFile, readdir, stat } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, "..");
const OUT = join(ROOT, "deploy");

/** 每个游戏：源目录 → 部署目录名 + 需要部署的条目（开发用的不传） */
const GAMES = [
  {
    from: join(ROOT, "zelda-sketchbook"),
    to: "zelda",
    keep: ["index.html", "game.html", "css", "js", "fonts"],
  },
  {
    from: join(ROOT, "gilded-age"),
    to: "gilded-age",
    keep: ["index.html", "data.js", "game.js", "assets"],
  },
];

const DOMAIN = "game.sopher.cool";

async function sizeOf(dir) {
  let total = 0;
  for (const e of await readdir(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    total += e.isDirectory() ? await sizeOf(p) : (await stat(p)).size;
  }
  return total;
}

async function build() {
  await rm(OUT, { recursive: true, force: true });
  await mkdir(OUT, { recursive: true });

  // 门户本身
  await cp(join(HERE, "index.html"), join(OUT, "index.html"));
  await cp(join(HERE, "portal.css"), join(OUT, "portal.css"));
  await cp(join(HERE, "fonts"), join(OUT, "fonts"), { recursive: true });
  await cp(join(HERE, "assets"), join(OUT, "assets"), { recursive: true });
  console.log("✓ 门户首页");

  // 各游戏
  for (const g of GAMES) {
    const dest = join(OUT, g.to);
    await mkdir(dest, { recursive: true });
    for (const name of g.keep) {
      const src = join(g.from, name);
      try {
        await stat(src);
      } catch {
        console.warn(`  ⚠️  ${g.to}/${name} 不存在，跳过`);
        continue;
      }
      await cp(src, join(dest, name), { recursive: true });
    }
    console.log(`✓ ${g.to}/`);
  }

  // GitHub Pages 之类的静态托管认这个文件
  await writeFile(join(OUT, "CNAME"), DOMAIN + "\n");

  const bytes = await sizeOf(OUT);
  console.log(`\n→ deploy/ 共 ${(bytes / 1024 / 1024).toFixed(1)} MB`);
  console.log(`  域名文件 CNAME → ${DOMAIN}`);
}

build().catch((e) => {
  console.error("组装失败：", e.message);
  process.exit(1);
});
