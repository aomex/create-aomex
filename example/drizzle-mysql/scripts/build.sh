#!/usr/bin/env sh

set -ex

# 国内环境请打开镜像注释
# npm config set registry https://registry.npmmirror.com
# export COREPACK_NPM_REGISTRY=https://registry.npmmirror.com

npm install -g corepack # node@25 开始不再内置 corepack
corepack enable # package.json => packageManager
pnpm install --no-prod --frozen-lockfile --no-runtime
pnpm tsc
pnpm tsc-alias --resolve-full-paths
pnpm project-tools esbuild-minify build tsconfig.json
pnpm project-tools fix-source-map build
rm -rf src
mv build/src .
pnpm install --prod --no-runtime
pnpm project-tools delete-files
