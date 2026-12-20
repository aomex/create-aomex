#!/usr/bin/env sh

set -ex

# 国内环境请打开镜像注释
# npm config set registry https://registry.npmmirror.com
npm ci
npm exec -- tsc
npm exec -- tsc-alias --resolve-full-paths
node ./scripts/build-minify.mjs
node ./scripts/build-fix-source-map.mjs
rm -rf src
mv build/src .
npm prune --omit=dev
rm -rf node_modules/@types
find ./node_modules -name "*.map" -type f -delete
find ./node_modules -name "*.d.ts" -type f -delete
