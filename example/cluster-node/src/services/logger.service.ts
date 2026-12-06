import { Logger, ConsoleTransport, FileTransport } from '@aomex/logger';

export const logger = new Logger({
  cleanStack: true,
  transports: [
    {
      transport: new ConsoleTransport(),
      level: 'debug',
    },
    {
      transport: new FileTransport(),
      level: 'error',
    },
  ],
});
