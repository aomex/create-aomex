export const apps = [
  {
    name: 'api',
    script: 'src/web.js',
    instances: 'max',
    exec_mode: 'cluster',
    // 由 Dockerfile CMD pm2-runtime 加载；勿与 clusterListen / 容器多副本叠用
    node_args: '--config-file=node.config.json --env-file-if-exists=.env',
  },
];
