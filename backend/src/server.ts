import type { AddressInfo } from 'node:net';
import { config } from './config.ts';
import { closePool } from './db.ts';
import { createApp } from './app.ts';
import { logger, safeErr } from './lib/logger.ts';

const host = '127.0.0.1';
const server = createApp().listen(config.port, host, () => {
  logger.info({ host, port: (server.address() as AddressInfo).port }, 'server started');
});

server.on('error', (err) => {
  logger.fatal({ err: safeErr(err) }, 'server failed to start');
  process.exit(1);
});

function shutdown(): void {
  server.close(() => {
    closePool()
      .catch(() => {})
      .finally(() => {
        logger.info('server stopped');
        process.exit(0);
      });
  });
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
