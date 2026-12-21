#!/usr/bin/env sh

set -ex

# 国内环境请打开镜像注释
# npm config set registry https://registry.npmmirror.com
npm ci
npm exec -- tsc
npm exec -- tsc-alias --resolve-full-paths
npm exec -- project-tools esbuild-minify build tsconfig.json
npm exec -- project-tools fix-source-map build
rm -rf src
mv build/src .
npm prune --omit=dev
npm exec -- project-tools delete-files
