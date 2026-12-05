import { Abuse } from '@aomex/abuse';
import { cache } from '@/services/cache.service';

/**
 * HTTP / WebSocket 共用滥用计数与 IP 封禁。
 * 业务侧可调用 `abuse.ipAbuse` / `abuse.blockIP`；挂 `abuse.web()` / `abuse.socket()`。
 */
export const abuse = new Abuse({
  store: cache,
  strategies: [
    {
      strategy: 'honeypot',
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
      statusCodes: [401, 403, 404],
      limit: 50,
      window: '20 minutes',
      blockFor: '1 day',
    },
    {
      strategy: 'socket-events',
      events: [/^(?:admin|debug|internal|system|exec|eval)(?:\.|$)/i],
      limit: 1,
      window: '1 hour',
      blockFor: '1 week',
    },
  ],
});
