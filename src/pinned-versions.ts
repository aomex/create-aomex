/**
 * 脚手架本仓库钉死的依赖版本（与根 package.json#devDependencies 对齐）。
 * 快照测试从此读取，避免与 package.json 双份漂移。
 * 真实 `create-aomex` 运行时仍 resolve npm / Docker official-images latest；
 * 发版前请先升根 package.json 再 `pnpm install`；Docker 镜像钉版见下方 DOCKER_IMAGE_TAGS。
 */
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const pkg = require('../package.json') as {
  engines?: { node?: string };
  devDependencies: Record<string, string>;
};

const stripRange = (v: string): string => v.replace(/^[\^~]/, '');

/** 与 package.json engines.node 下限对齐，如 ">=26.13.0" → "26.13.0" */
export const MIN_NODE_VERSION =
  pkg.engines?.node?.match(/(\d+\.\d+\.\d+)/)?.[1] ?? '26.13.0';

/** 整系 @aomex/* 共用版本（取 @aomex/common） */
export const AOMEX_VERSION = stripRange(
  pkg.devDependencies['@aomex/common'] ?? '',
);

/** prisma / @prisma/* 共用版本 */
export const PRISMA_VERSION = stripRange(
  pkg.devDependencies['prisma'] ?? pkg.devDependencies['@prisma/client'] ?? '',
);

/** drizzle-orm 钉版（peer 要求 >=0.45 <1） */
export const DRIZZLE_ORM_VERSION = stripRange(
  pkg.devDependencies['drizzle-orm'] ?? '',
);

/** drizzle-kit 钉版 */
export const DRIZZLE_KIT_VERSION = stripRange(
  pkg.devDependencies['drizzle-kit'] ?? '',
);

/** 快照 / 类型检查用到的 @aomex-contrib/* */
export const AOMEX_CONTRIB_VERSIONS: Record<string, string> =
  Object.fromEntries(
    Object.entries(pkg.devDependencies)
      .filter(([name]) => name.startsWith('@aomex-contrib/'))
      .map(([name, ver]) => [name, stripRange(ver)]),
  );

/**
 * 本地 docker-compose 依赖镜像 tag（不含仓库名）。
 * 快照钉死；真实 create 经 resolveDockerImageTags 拉 official-images 最新。
 * 升版后需清各 example 下 volumes 或接受用户侧清 volume（跨 minor 常不兼容）。
 */
export const DOCKER_IMAGE_TAGS = {
  /** MySQL 取 LTS 线（非 innovation latest）；一律 major.minor */
  mysql: '9.7',
  redis: '8.12',
  postgres: '19.0',
  mongo: '9.0',
} as const;

export type DockerImageTags = {
  -readonly [K in keyof typeof DOCKER_IMAGE_TAGS]: string;
};

if (!AOMEX_VERSION) {
  throw new Error('package.json 缺少 @aomex/common，无法解析 AOMEX_VERSION');
}
if (!PRISMA_VERSION) {
  throw new Error('package.json 缺少 prisma，无法解析 PRISMA_VERSION');
}
if (!DRIZZLE_ORM_VERSION) {
  throw new Error(
    'package.json 缺少 drizzle-orm，无法解析 DRIZZLE_ORM_VERSION',
  );
}
if (!DRIZZLE_KIT_VERSION) {
  throw new Error(
    'package.json 缺少 drizzle-kit，无法解析 DRIZZLE_KIT_VERSION',
  );
}
