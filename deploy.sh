#!/usr/bin/env bash
# 一键部署到 game.sopher.cool
#   ./deploy.sh
#
# 做三件事：重新生成字体子集 → 组装 deploy/ → rsync 到服务器并修权限
set -euo pipefail

ROOT="$(cd "$(dirname "$0")" && pwd)"
NODE="${NODE:-/Users/dw.zheng/.workbuddy/binaries/node/versions/22.22.2-2/bin/node}"
HOST="root@game.sopher.cool"
WEBROOT="/var/www/game.sopher.cool"

echo "▸ 重建字体子集"
(cd "$ROOT/zelda-sketchbook" && "$NODE" tools/build-fonts.mjs >/dev/null)
(cd "$ROOT/zelda-sketchbook" && "$NODE" tools/build-fonts.mjs \
  "../portal/index.html,../portal/portal.css" "../portal/fonts" >/dev/null)

echo "▸ 组装 deploy/"
"$NODE" "$ROOT/portal/build.mjs"

echo "▸ 上传到 $HOST:$WEBROOT"
rsync -avz --delete --exclude '.DS_Store' "$ROOT/deploy/" "$HOST:$WEBROOT/" | tail -2

echo "▸ 修正权限"
ssh -o BatchMode=yes "$HOST" "
  chown -R www-data:www-data $WEBROOT
  find $WEBROOT -type d -exec chmod 755 {} \;
  find $WEBROOT -type f -exec chmod 644 {} \;
" 2>/dev/null

echo "✓ 完成 → https://game.sopher.cool/"
