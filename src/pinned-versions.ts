/**
 * 脚手架本仓库钉死的依赖版本（与根 package.json#devDependencies 对齐）。
 * 快照测试从此读取，避免与 package.json 双份漂移。
 * 真实 `create-aomex` 运行时仍 resolve npm latest；发版前请先升根 package.json 再 `pnpm install`。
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

/** 快照 / 类型检查用到的 @aomex-contrib/* */
export const AOMEX_CONTRIB_VERSIONS: Record<string, string> =
  Object.fromEntries(
    Object.entries(pkg.devDependencies)
      .filter(([name]) => name.startsWith('@aomex-contrib/'))
      .map(([name, ver]) => [name, stripRange(ver)]),
  );

if (!AOMEX_VERSION) {
  throw new Error('package.json 缺少 @aomex/common，无法解析 AOMEX_VERSION');
}
if (!PRISMA_VERSION) {
  throw new Error('package.json 缺少 prisma，无法解析 PRISMA_VERSION');
}
