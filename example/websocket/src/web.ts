import { configs } from '@/configs';
import { routers, WebApp } from '@aomex/web';
// import { envelope } from '@aomex/web';
import { globalErrorRewrite } from '@/middleware/format-error.md';
import { httpAccessLog } from '@/middleware/access-log.md';
import { responseTime } from '@aomex/response-time';
import { cors } from '@aomex/cors';
import { rateLimit } from '@aomex/rate-limit';
import { RateLimitRedisStore } from '@aomex/rate-limit-redis-store';
import { etag } from '@aomex/etag';
import { slowTrace } from '@/middleware/slow-trace.md';
import { helmet } from '@aomex/helmet';
import { abuse } from '@/middleware/abuse.md';
import { ws } from '@/ws';
import { asyncapiDocs } from '@/middleware/asyncapi.md';
import { logger } from '@/services/logger.service';
import { services } from '@/services';

process.on('uncaughtException', (err) => {
  logger.fatal(err);
});

export const app = new WebApp({
  services,
  logger,
  // 按 Accept-Language 自动切换语言时，改用：
  // language: { mode: 'dynamic', header: 'accept-language', fallback: 'zh-CN' },
  language: { mode: 'fixed', language: 'zh-CN' },
  proxyIP: { mode: 'detect' },
  // 如果要把所有请求都封装成固定格式并调整状态码为200，请解开下面的注释
  // envelope: {
  //   content: {
  //     success: envelope.success,
  //     statusCode: envelope.statusCode,
  //     data: envelope.payload,
  //   },
  // },
  mount: [
    httpAccessLog.skip(configs.environment === 'production'),
    abuse.web(),
    responseTime(),
    cors({
      // 前端请求需携带 Cookies 时解开
      // credentials: true,
      // 开启 credentials 后必须限制 origin（禁止 *）；仅此不能防 CSRF
      // Cookie 会话（如 Session 鉴权）请再挂载 @aomex/csrf 做双提交校验
      // origin: [
      //   'https://www.example.com',
      //   'https://admin.example.com',
      // ],
    }),
    rateLimit({
      store: new RateLimitRedisStore(configs.redis),
    }),
    // 优先用 nginx gzip / brotli；确需 Node 层再解开并：pnpm add @aomex/compress
    // compress(),
    etag(),
    globalErrorRewrite,
    slowTrace,
    asyncapiDocs.skip(configs.environment === 'production'),
    helmet(),
    routers('./src/routers'),
  ],
});

const server = app.http({
  // 对应 nginx upstream.keepalive_timeout=60s
  // 注意 nginx upstream.keepalive=N 必须主动配置，否则无法复用连接
  keepAliveTimeout: 61_000,
  headersTimeout: 65_000,
});
// 须在 listen 之前 attach；只在本 HTTP 入口调用一次
ws.attach(app, server);
server.listen(configs.http_port, () => {
  console.log(`HTTP server is listening, visit http://localhost:${configs.http_port}`);
  console.log(`WebSocket endpoint: ws://localhost:${configs.http_port}/ws`);
});

declare module '@aomex/web' {
  namespace WebApp {
    type T = WebApp.Infer<typeof app>;
    interface Props extends T {}
  }
}
