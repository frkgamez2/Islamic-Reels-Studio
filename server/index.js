// Entry point: API + web UI. Run the worker separately (npm run worker) or with WORKER_INLINE=1.
import { buildApp } from './app.js';
import { config } from './lib/config.js';
import { hasOwner, getSetupCode } from './lib/auth.js';

const app = await buildApp();
await app.listen({ port: config.port, host: process.env.HOST || '0.0.0.0' });
if (!hasOwner()) app.log.warn(`No owner account yet. Open the app and use this one-time setup code: ${getSetupCode()}`);
if (process.env.WORKER_INLINE === '1') {
  const { startWorker } = await import('../worker/loop.js');
  startWorker({ log: app.log });
}
