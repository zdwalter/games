# 游戏铺 · Sopher's Games

自己写着玩的网页游戏，打开就能玩，不用装任何东西。

**线上：<https://game.sopher.cool/>**

这个仓库同时是**源码**和**可部署的整站**——两处都是纯静态、零依赖、零构建步骤，克隆下来直接打开 `index.html` 就能跑。

## 目录

```
.
├── portal/              门户首页（游戏列表都写在 portal/index.html 里）
│   ├── index.html
│   ├── portal.css       和游戏同一套纸墨配色
│   ├── fonts/           门户自己的字体子集
│   ├── assets/          封面图
│   └── build.mjs        组装脚本
├── zelda-sketchbook/    游戏一：海拉鲁手绘本 + 纸上对决
├── gilded-age/          游戏二：镀金时代（工业大亨桌游）
├── deploy.sh            一键部署
└── .gitignore
```

## 两款游戏

### 海拉鲁手绘本 · 纸上对决

一本用手绘笔触「画」出来的塞尔达同人绘本，外加一个用它的人物和道具做成的横版格斗。

- **十大关**，每关一套地貌（草原 / 森林 / 沙漠 / 火山 / 雪山 / 湖泊 / 遗迹 / 迷失森林 / 天空浮岛 / 城堡）
- **十只专属 Boss**：波克布林王、莱尼尔、莫尔德拉基、熔岩章鱼、冰霜蝠王、湖之蛇、岩石巨人、骷髅王、守护者、加侬
- **体力上限随关卡成长**：100 → 235
- 八件道具真的能用（炸弹、弓箭、回旋镖、红药水、时之笛……）
- **内置 AI 代打**：按 `I` 让 AI 接管，屏幕上会浮出手绘气泡显示它此刻在想什么
- 全部画面都是代码画的：绘本是手写 SVG，游戏角色是 canvas 上的骨骼动画，音频是 WebAudio 实时合成——**没有任何图片或音频素材文件**

进入方式：`zelda-sketchbook/game.html`（游戏）· `zelda-sketchbook/index.html`（绘本）

### 镀金时代 · 工业大亨

一张报纸质感的桌子，2–4 位实业家从 1900 年杀到 1950 年。买地建厂、抵押贷款、扛过大萧条和两次战争。

进入方式：`gilded-age/index.html`

## 本地预览

```bash
node zelda-sketchbook/tools/serve.mjs 8090
# → http://127.0.0.1:8090/
```

## 部署

```bash
./deploy.sh
```

三步：重建字体子集 → 组装 `deploy/` → rsync 到服务器并修权限。

服务器 `root@game.sopher.cool`，站点根目录 `/var/www/game.sopher.cool`，nginx + certbot 自动续期。

## 加一款新游戏

1. 把游戏目录放到仓库根下，比如 `mygame/`
2. 在 `portal/build.mjs` 的 `GAMES` 里加一行：

   ```js
   { from: join(ROOT, "mygame"), to: "mygame", keep: ["index.html", "game.js", "assets"] }
   ```

3. 在 `portal/index.html` 里加一张卡片
4. `./deploy.sh`

## 关于字体

中文手写体（Ma Shan Zheng / ZCOOL KuaiLe / Gaegu）都是**自托管的子集**，只打包页面实际用到的字形（约 1400 字，785 KB），所以断网也能正常显示。

改完文案后要重新生成子集，否则新字会回落到系统字体：

```bash
cd zelda-sketchbook && node tools/build-fonts.mjs
```

脚本默认扫描 `index.html`、`game.html`、`js/main.js` 和整个 `js/game/` —— **加新页面时记得把路径也加进去**。

## 声明

都是同人练习作品，与任天堂及其他版权方无关，不含任何游戏素材。
