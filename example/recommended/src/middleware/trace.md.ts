import { asyncTrace, traceMiddleware } from '@aomex/async-trace';
import type { WebContext } from '@aomex/web';
import { logger } from '@/services/logger.service';

export const httpSlowTrace = traceMiddleware('HTTP总时长', async (record, ctx: WebContext) => {
  if (record.duration > 1_000) {
    const { request } = ctx;
    const stack = asyncTrace.toStack([record]);
    logger.warn(`${request.method} ${request.pathname}${request.search}\n\n${stack}`);
  }
});
