import { Abuse } from '@aomex/abuse';
import { cache } from '@/services/cache.service';

/**
 * HTTP 默认挂载；有 WebSocket 时再挂 `abuse.socket()`，共用封禁态。
 * 业务侧可调用 `abuse.ipAbuse` / `abuse.userAbuse` / `abuse.blockIP`。
 */
export const abuse = new Abuse({
  store: cache,
  strategies: [
    {
      strategy: 'http-honeypot',
      paths: [
        // 文档 / API 探测（swagger/redoc 加边界，避免误伤 `/swagger-${secret}`）
        /^\/(?:src|api-docs|graphql|graphiql|openapi\.json|swagger(?:-ui)?(?=\/|$|\.|\?)|redoc(?=\/|$|\.|\?))/i,
        // PHP / CMS / 管理后台
        /^\/(?:admin|wp-|wordpress|phpmyadmin|adminer|phpinfo|cgi-bin|[^/]+\.php)/i,
        // 敏感文件 / 版本库 / 配置泄露
        '/.*/**',
        /^\/(?:id_rsa|web\.config|composer\.json|package\.json|docker-compose)/i,
        // Java / 运维面板
        /^\/(?:actuator|jolokia|heapdump|nacos|solr|jenkins|jmx-console|server-status|server-info)/i,
        // 路由器 / 框架调试
        /^\/(?:boaform|hnap1|vendor\/phpunit|_ignition|telescope)/i,
        // 假静态资源 / 源码泄露探测
        /^\/(?:asset|static|theme|image|css|img|dump)(?:\/|$)/i,
      ],
      limit: 1,
      window: '1 hour',
      blockFor: '1 week',
    },

    {
      strategy: 'http-error',
      statusCodes: [400, 401, 403, 404, 413, 429],
      limit: 50,
      window: '20 minutes',
      blockFor: '1 day',
    },

    // rule 校验失败（422）单独计数，阈值更松，避免误伤正常表单试错
    {
      strategy: 'http-error',
      statusCodes: [422],
      limit: 200,
      window: '20 minutes',
      blockFor: '1 day',
    },

    // WebSocket 事件蜜罐（仅 abuse.socket() 生效）
    // {
    //   strategy: 'socket-events',
    //   events: [/^(?:admin|debug|internal|system|exec|eval)(?:\.|$)/i],
    //   limit: 1,
    //   window: '1 hour',
    //   blockFor: '1 week',
    // },

    // 业务上报 IP 滥用：abuse.ipAbuse(ip, reason)
    // {
    //   strategy: 'ip-abuse',
    //   reason: 'reason1',
    //   limit: 20,
    //   window: '1 hour',
    //   blockFor: '1 day',
    // },

    // {
    //   strategy: 'ip-abuse',
    //   reason: 'reason2',
    //   limit: 20,
    //   window: '1 hour',
    //   blockFor: '1 day',
    // },

    // 业务上报用户滥用：abuse.userAbuse(id, reason)；启用时须配置 onBanUser 写库封号
    // {
    //   strategy: 'user-abuse',
    //   reason: 'reason1',
    //   limit: 10,
    //   window: '1 hour',
    //   banFor: '1 day',
    // },

    // {
    //   strategy: 'user-abuse',
    //   reason: 'reason2',
    //   limit: 10,
    //   window: '1 hour',
    //   banFor: '1 day',
    // },
  ],
});
