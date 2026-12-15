import { configs } from '@/configs';
import { routers, WebApp } from '@aomex/web';
// import { envelope } from '@aomex/web';
import { globalErrorRewrite } from '@/middleware/format-error.md';
import { httpAccessLog } from '@/middleware/access-log.md';
import { responseTime } from '@aomex/response-time';
import { cors } from '@aomex/cors';
import { etag } from '@aomex/etag';
import { httpSlowTrace } from '@/middleware/trace.md';
import { helmet } from '@aomex/helmet';
import { abuse } from '@/middleware/abuse.md';
import { docs } from '@/middleware/docs.md';
import { logger } from '@/services/logger.service';

process.on('uncaughtException', (err) => {
  logger.fatal(err);
});

export const app = new WebApp({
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
      origin: ['*.example.com'],
      allowLocalhost: configs.environment === 'development',
      // 前端请求需携带 Cookies 时解开
      // credentials: true,
      // 开启 credentials 后必须限制 origin（禁止 *）；仅此不能防 CSRF
      // Cookie 会话（如 Session 鉴权）请再挂载 @aomex/csrf 做双提交校验
    }),
    // 优先用 nginx limit_req / limit_conn；确需 Node 层再解开并：pnpm add @aomex/rate-limit
    // rateLimit({ store: cache }),
    // 优先用 nginx gzip / brotli；确需 Node 层再解开并：pnpm add @aomex/compress
    // compress(),
    etag(),
    globalErrorRewrite,
    httpSlowTrace,
    docs.skip(configs.environment === 'production'),
    helmet(),
    routers('./src/routers'),
  ],
});

app
  .http({
    // 对应 nginx upstream.keepalive_timeout=60s
    // 注意 nginx upstream.keepalive=N 必须主动配置，否则无法复用连接
    keepAliveTimeout: 61_000,
    headersTimeout: 65_000,
  })
  .listen(configs.http_port, () => {
    console.log(`HTTP server is listening, visit http://localhost:${configs.http_port}`);
  });

declare module '@aomex/web' {
  namespace WebApp {
    type T = WebApp.Infer<typeof app>;
    interface Props extends T {}
  }
}
