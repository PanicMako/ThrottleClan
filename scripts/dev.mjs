// Dev runner: Vite dev server for the UI + Electron pointed at it.
import { spawn } from 'node:child_process';
import { createServer } from 'vite';
import { execSync } from 'node:child_process';

execSync('node scripts/build-node.mjs', { stdio: 'inherit' });
const server = await createServer();
await server.listen();
const url = `http://localhost:${server.config.server.port}`;
console.log(`[dev] renderer at ${url}`);

const electronBin = (await import('electron')).default;
const child = spawn(electronBin, ['.'], { stdio: 'inherit', env: { ...process.env, VITE_DEV_SERVER_URL: url } });
child.on('exit', async (code) => { await server.close(); process.exit(code ?? 0); });
