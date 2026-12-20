#!/usr/bin/env sh

set -ex

# 国内环境请打开镜像注释
# npm config set registry https://registry.npmmirror.com
# export COREPACK_NPM_REGISTRY=https://registry.npmmirror.com

npm install -g corepack # node@25 开始不再内置 corepack
corepack enable # package.json => packageManager
yarn install --frozen-lockfile
yarn tsc
yarn tsc-alias --resolve-full-paths
node ./scripts/build-minify.mjs
node ./scripts/build-fix-source-map.mjs
rm -rf src
mv build/src .
yarn install --production --frozen-lockfile
rm -rf node_modules/@types
find ./node_modules -name "*.map" -type f -delete
find ./node_modules -name "*.d.ts" -type f -delete
