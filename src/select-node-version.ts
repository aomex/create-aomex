import { MIN_NODE_VERSION } from './pinned-versions';

const MIN_NODE = MIN_NODE_VERSION.split('.').map(Number) as [
  number,
  number,
  number,
];

/**
 * Node 主版本 → TypeScript `target` / `lib`（对齐 TypeScript Wiki / @tsconfig/node*）。
 * @see https://github.com/microsoft/TypeScript/wiki/Node-Target-Mapping
 */
export const esVersionForNodeMajor = (major: number): string => {
  if (major >= 26) return 'es2025';
  if (major >= 24) return 'es2024';
  if (major >= 20) return 'es2023';
  if (major >= 18) return 'es2022';
  if (major >= 16) return 'es2021';
  return 'es2020';
};

const isAtLeastMinNode = (versions: [number, number, number]): boolean => {
  for (let i = 0; i < 3; i++) {
    const a = versions[i]!;
    const b = MIN_NODE[i]!;
    if (a > b) return true;
    if (a < b) return false;
  }
  return true;
};

export const selectNodeVersion = async (
  argv: Record<string, any>,
): Promise<string> => {
  let nodeVersion: string | undefined =
    typeof argv['node'] === 'string' ? argv['node'] : undefined;

  if (!nodeVersion) {
    const nodes = await promise;
    const latest = nodes[0];
    if (!latest) {
      throw new Error(
        `未找到可用的 Node.js LTS 版本（需 >= ${MIN_NODE_VERSION}）`,
      );
    }
    nodeVersion = latest.version;
  }

  return nodeVersion.replace(/^v/, '');
};

const fetchNodes = async () => {
  const response = await fetch(
    'https://nodejs.org/download/release/index.json',
  );
  if (!response.ok) {
    throw new Error(`无法获取 Node.js 版本列表：HTTP ${response.status}`);
  }
  const nodes = (await response.json()) as {
    version: string;
    lts: boolean | string;
    date: string;
  }[];

  return nodes
    .map((item) => ({
      ...item,
      versions: item.version.slice(1).split('.').map(Number) as [
        number,
        number,
        number,
      ],
    }))
    .filter((item) => {
      if (!item.lts) return false;
      // 生成项目依赖 @aomex/*，要求 Node >= MIN_NODE_VERSION
      return isAtLeastMinNode(item.versions);
    });
};

const promise = fetchNodes();
