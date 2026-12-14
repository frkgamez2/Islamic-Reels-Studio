// Standalone worker process: npm run worker
import { startWorker } from './loop.js';

const log = { info: (o, m) => console.log(new Date().toISOString(), m ?? '', JSON.stringify(o)), error: (o, m) => console.error(new Date().toISOString(), m ?? '', o) };
console.log('Islamic Reels Studio worker started');
const stop = startWorker({ log });
for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => { stop(); setTimeout(() => process.exit(0), 200); });
