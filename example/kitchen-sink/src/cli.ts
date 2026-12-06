import { commanders, ConsoleApp } from '@aomex/console';
import { crons } from '@aomex/cron';
import { cache } from '@/services/cache.service';
import { openapi } from '@aomex/openapi-generator';
import { app as webApp } from '@/web';
import { logger } from '@/services/logger.service';

process.on('uncaughtException', (err) => {
  logger.fatal(err);
});

const app = new ConsoleApp({
  logger,
  language: 'zh-CN',
  mount: [
    crons({
      commanders: './src/commanders',
      // 随机高位端口，降低与本机服务冲突、被扫到的概率
      port: 23456,
      store: cache,
    }),
    openapi({ routers: './src/routers', app: webApp, docs: { openapi: '3.2.1' } }),
    commanders('./src/commanders'),
  ],
});

const code = await app.run();
// ... 如果有其他业务，请在 app.exit() 之前执行
await app.exit(code);

declare module '@aomex/console' {
  namespace ConsoleApp {
    type T = ConsoleApp.Infer<typeof app>;
    interface Props extends T {}
  }
}
