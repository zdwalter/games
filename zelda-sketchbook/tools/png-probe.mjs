/**
 * 把 PNG 截图「读」成文字：亮度 ASCII 预览 + 分区取样。
 * 用途：当无法直接看图时，仍然能检查版式、留白、墨色浓淡和配色。
 *
 * 用法：
 *   node tools/png-probe.mjs shots/toc.png [列数] [行数]
 *   node tools/png-probe.mjs shots/toc.png 100 40 --region 200,300,400,200
 *
 * 只支持 8 位非隔行的 PNG（Chrome 截图就是这种）。
 */
import { readFileSync } from "node:fs";
import { inflateSync } from "node:zlib";

const RAMP = "@%#*+=-:. "; // 暗 → 亮

function decodePNG(buf) {
  if (buf.readUInt32BE(0) !== 0x89504e47) throw new Error("不是 PNG 文件");
  let pos = 8;
  let width = 0, height = 0, bitDepth = 0, colorType = 0, interlace = 0;
  const idat = [];

  while (pos < buf.length) {
    const len = buf.readUInt32BE(pos);
    const type = buf.toString("ascii", pos + 4, pos + 8);
    const data = buf.subarray(pos + 8, pos + 8 + len);
    if (type === "IHDR") {
      width = data.readUInt32BE(0);
      height = data.readUInt32BE(4);
      bitDepth = data[8];
      colorType = data[9];
      interlace = data[12];
    } else if (type === "IDAT") {
      idat.push(data);
    } else if (type === "IEND") break;
    pos += 12 + len;
  }

  if (bitDepth !== 8) throw new Error(`只支持 8 位色深，当前 ${bitDepth}`);
  if (interlace !== 0) throw new Error("不支持隔行 PNG");
  const channels = { 0: 1, 2: 3, 4: 2, 6: 4 }[colorType];
  if (!channels) throw new Error(`不支持的 colorType ${colorType}`);

  const raw = inflateSync(Buffer.concat(idat));
  const bpp = channels;
  const stride = width * bpp;
  const out = Buffer.alloc(height * stride);

  const paeth = (a, b, c) => {
    const p = a + b - c;
    const pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c);
    return pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
  };

  let rp = 0;
  for (let y = 0; y < height; y++) {
    const filter = raw[rp++];
    const row = y * stride;
    const prev = row - stride;
    for (let x = 0; x < stride; x++) {
      const v = raw[rp + x];
      const a = x >= bpp ? out[row + x - bpp] : 0;
      const b = y > 0 ? out[prev + x] : 0;
      const c = x >= bpp && y > 0 ? out[prev + x - bpp] : 0;
      let val;
      switch (filter) {
        case 0: val = v; break;
        case 1: val = v + a; break;
        case 2: val = v + b; break;
        case 3: val = v + ((a + b) >> 1); break;
        case 4: val = v + paeth(a, b, c); break;
        default: throw new Error(`未知的行过滤器 ${filter}`);
      }
      out[row + x] = val & 0xff;
    }
    rp += stride;
  }

  return { width, height, channels, data: out };
}

const lum = (r, g, b) => 0.299 * r + 0.587 * g + 0.114 * b;

function main() {
  const file = process.argv[2];
  if (!file) {
    console.error("用法： node tools/png-probe.mjs <png> [列数] [行数] [--region x,y,w,h]");
    process.exit(1);
  }
  const cols = Number(process.argv[3] || 100);
  const rows = Number(process.argv[4] || 40);

  const img = decodePNG(readFileSync(file));
  const { width, height, channels, data } = img;
  const at = (x, y) => {
    const i = (y * width + x) * channels;
    return [data[i], data[i + 1] ?? data[i], data[i + 2] ?? data[i]];
  };

  console.log(`# ${file}`);
  console.log(`尺寸: ${width} × ${height}  通道: ${channels}`);

  // 整图亮度分布
  let sum = 0, dark = 0, min = 255, max = 0;
  const hist = new Array(8).fill(0);
  for (let y = 0; y < height; y += 2) {
    for (let x = 0; x < width; x += 2) {
      const [r, g, b] = at(x, y);
      const L = lum(r, g, b);
      sum += L; if (L < 128) dark++;
      min = Math.min(min, L); max = Math.max(max, L);
      hist[Math.min(7, Math.floor(L / 32))]++;
    }
  }
  const n = Math.ceil(height / 2) * Math.ceil(width / 2);
  console.log(`平均亮度: ${(sum / n).toFixed(1)}  最暗 ${min.toFixed(0)}  最亮 ${max.toFixed(0)}  暗像素占比 ${((dark / n) * 100).toFixed(1)}%`);
  console.log(`亮度直方图(16一档): ${hist.map((v) => ((v / n) * 100).toFixed(0).padStart(3) + "%").join(" ")}`);

  // 指定区域取样
  const ri = process.argv.indexOf("--region");
  if (ri > -1 && process.argv[ri + 1]) {
    const [rx, ry, rw, rh] = process.argv[ri + 1].split(",").map(Number);
    let r = 0, g = 0, b = 0, cnt = 0;
    for (let y = ry; y < Math.min(ry + rh, height); y++) {
      for (let x = rx; x < Math.min(rx + rw, width); x++) {
        const c = at(x, y); r += c[0]; g += c[1]; b += c[2]; cnt++;
      }
    }
    console.log(`区域(${rx},${ry},${rw},${rh}) 平均RGB: rgb(${Math.round(r / cnt)}, ${Math.round(g / cnt)}, ${Math.round(b / cnt)})`);
  }

  // 亮度 ASCII 预览
  // 默认用「格内最暗像素」而不是平均值：细墨线、小字在缩略图里不会被纸色冲淡
  const modeArg = process.argv.includes("--avg") ? "avg" : "min";
  const grid = [];
  for (let ry = 0; ry < rows; ry++) {
    const line = [];
    const y0 = Math.floor((ry * height) / rows);
    const y1 = Math.max(y0 + 1, Math.floor(((ry + 1) * height) / rows));
    for (let rx = 0; rx < cols; rx++) {
      const x0 = Math.floor((rx * width) / cols);
      const x1 = Math.max(x0 + 1, Math.floor(((rx + 1) * width) / cols));
      let best = 255, total = 0, cnt = 0;
      for (let y = y0; y < y1; y++) {
        for (let x = x0; x < x1; x++) {
          const [r, g, b] = at(x, y);
          const L = lum(r, g, b);
          if (L < best) best = L;
          total += L; cnt++;
        }
      }
      line.push(modeArg === "min" ? best : total / cnt);
    }
    grid.push(line);
  }

  // 自动色阶：把 [p2, p98] 拉满，避免整页浅色时层次全挤在一起
  const flat = grid.flat().slice().sort((a, b) => a - b);
  const lo = flat[Math.floor(flat.length * 0.02)];
  const hi = flat[Math.floor(flat.length * 0.98)];
  const span = Math.max(1, hi - lo);

  console.log(`\n预览模式: ${modeArg === "min" ? "格内最暗" : "格内平均"}   色阶: ${lo.toFixed(0)}–${hi.toFixed(0)}`);
  console.log("─".repeat(cols));
  console.log(
    grid
      .map((line) =>
        line
          .map((L) => {
            const t = Math.min(1, Math.max(0, (L - lo) / span));
            return RAMP[Math.min(RAMP.length - 1, Math.floor(t * (RAMP.length - 1)))];
          })
          .join("")
      )
      .join("\n")
  );
  console.log("─".repeat(cols) + "  （@ 最暗 → 空格最亮）");

  // 可选：配色图。把每格的平均色归类成一个字符，这样即使看不到图，
  // 也能判断「衣服是绿的 / 三角力量是金的 / 背景是纸色」这类问题。
  if (process.argv.includes("--color")) {
    const rgbGrid = [];
    for (let ry = 0; ry < rows; ry++) {
      const line = [];
      const y0 = Math.floor((ry * height) / rows);
      const y1 = Math.max(y0 + 1, Math.floor(((ry + 1) * height) / rows));
      for (let rx = 0; rx < cols; rx++) {
        const x0 = Math.floor((rx * width) / cols);
        const x1 = Math.max(x0 + 1, Math.floor(((rx + 1) * width) / cols));
        let r = 0, g = 0, b = 0, cnt = 0;
        for (let y = y0; y < y1; y++) {
          for (let x = x0; x < x1; x++) {
            const c = at(x, y); r += c[0]; g += c[1]; b += c[2]; cnt++;
          }
        }
        line.push([r / cnt, g / cnt, b / cnt]);
      }
      rgbGrid.push(line);
    }

    const classify = ([r, g, b]) => {
      const mx = Math.max(r, g, b), mn = Math.min(r, g, b);
      const l = (mx + mn) / 2 / 255;
      const sat = mx === 0 ? 0 : (mx - mn) / mx;
      if (l > 0.82 && sat < 0.22) return " ";       // 纸
      if (l < 0.22) return "#";                      // 墨 / 暗部
      if (sat < 0.16) return l > 0.5 ? "-" : "=";    // 灰
      let h;
      const d = mx - mn;
      if (mx === r) h = ((g - b) / d + 6) % 6;
      else if (mx === g) h = (b - r) / d + 2;
      else h = (r - g) / d + 4;
      h *= 60;
      if (h < 20 || h >= 330) return "R";  // 红
      if (h < 48) return "Y";              // 金 / 橙
      if (h < 75) return "L";              // 黄绿
      if (h < 160) return "G";             // 绿
      if (h < 200) return "C";             // 青
      if (h < 255) return "B";             // 蓝
      if (h < 290) return "V";             // 紫
      return "P";                          // 粉 / 品红
    };

    const tally = {};
    const colorMap = rgbGrid.map((line) =>
      line
        .map((c) => {
          const ch = classify(c);
          tally[ch] = (tally[ch] || 0) + 1;
          return ch;
        })
        .join("")
    );

    console.log("\n配色图（R红 Y金橙 L黄绿 G绿 C青 B蓝 V紫 P粉 #墨 =灰- -浅灰 空=纸）");
    console.log("─".repeat(cols));
    console.log(colorMap.join("\n"));
    console.log("─".repeat(cols));

    const total = cols * rows;
    const top = Object.entries(tally)
      .sort((a, b) => b[1] - a[1])
      .map(([k, v]) => `${k === " " ? "纸" : k}=${((v / total) * 100).toFixed(0)}%`)
      .join("  ");
    console.log("配色占比: " + top);
  }
}

main();
