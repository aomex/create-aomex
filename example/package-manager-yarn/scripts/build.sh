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
yarn project-tools esbuild-minify build tsconfig.json
yarn project-tools fix-source-map build
rm -rf src
mv build/src .
yarn install --production --frozen-lockfile
yarn project-tools delete-files
