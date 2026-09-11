# 游戏铺 · game.sopher.cool

一个静态的门户首页，把做过的网页游戏摆在一起。目前上架 2 款。

线上：**https://game.sopher.cool/**

## 结构

```
dsh/
├── portal/                  ← 门户源文件
│   ├── index.html             首页（游戏卡片都写在这里）
│   ├── portal.css             样式（和手绘本同一套纸墨配色）
│   ├── fonts/                 门户自己的字体子集
│   └── assets/                封面图
├── zelda-sketchbook/        ← 游戏一：海拉鲁手绘本 + 纸上对决
├── gilded-age/              ← 游戏二：镀金时代（工业大亨桌游）
├── deploy/                  ← 组装产物，rsync 这个目录
│   ├── index.html             门户
│   ├── portal.css  fonts/  assets/
│   ├── CNAME
│   ├── zelda/                 游戏一
│   └── gilded-age/            游戏二
└── deploy.sh                ← 一键部署
```

## 部署

```bash
./deploy.sh
```

三步：重建字体子集 → 组装 `deploy/` → rsync 到服务器并修权限。

服务器：`root@game.sopher.cool`，网站根目录 `/var/www/game.sopher.cool`，
nginx 配置在 `/etc/nginx/sites-available/game.sopher.cool`（HTTP 跳 HTTPS），
证书由 certbot 自动续期（`certbot.timer`）。

## 加一款新游戏

1. 把游戏目录放到 `dsh/` 下，比如 `dsh/mygame/`
2. 在 `portal/build.mjs` 的 `GAMES` 里加一行：

   ```js
   const GAMES = [
     { from: join(ROOT, "zelda-sketchbook"), to: "zelda",
       keep: ["index.html", "game.html", "css", "js", "fonts"] },
     { from: join(ROOT, "mygame"), to: "mygame",
       keep: ["index.html", "data.js", "game.js", "assets"] },
   ];
   ```

   `keep` 是这个游戏**实际要部署**的条目（每个游戏结构不同，所以是各自的清单），
   开发用的源码、截图、工具目录都不用传。

3. 在 `portal/index.html` 里照抄一张卡片：

   ```html
   <article class="game">
     <a class="cover" href="mygame/index.html">
       <img src="assets/mygame-cover.jpg" alt="..." loading="lazy">
       <span class="badge badge--live">可玩</span>
       <span class="cover-hint">▶ 直接开玩</span>
     </a>
     <div class="body">
       <div class="head">
         <h2>游戏名 <span class="sub">副标题</span></h2>
         <p class="latin">English Name</p>
       </div>
       <p class="desc">一两句介绍。</p>
       <ul class="tags"><li>标签</li></ul>
       <div class="acts"><a class="btn btn--primary" href="mygame/index.html">开始 →</a></div>
     </div>
   </article>
   ```

4. 顺手把页头的「在架 N 款」改成新数字
5. `./deploy.sh`

## 本地预览

```bash
cd dsh/zelda-sketchbook
node tools/serve.mjs 8091 ../deploy     # 按线上一样的结构跑
# → http://127.0.0.1:8091/
```

## 注意

- 封面图放 `portal/assets/`，建议压到 200KB 以内（用 `sips -Z 900 -s format jpeg`）
- 门户的文字如果加了新字，`deploy.sh` 会重建字体子集，不用手动管
- 服务器上文件属主必须是 `www-data`，否则 nginx 读不了（`deploy.sh` 里已经处理）
