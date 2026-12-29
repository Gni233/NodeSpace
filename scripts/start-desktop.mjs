import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import electron from 'electron';
import { createServer } from 'vite';

const project = fileURLToPath(new URL('../', import.meta.url));
const server = await createServer({ root: project, server: { host: '127.0.0.1', strictPort: false } });

try {
  await server.listen();
  const address = server.httpServer?.address();
  if (!address || typeof address === 'string') throw new Error('没有获取到 NodeSpace 的开发服务端口。');
  const child = spawn(electron, [project, ...process.argv.slice(2)], {
    cwd: project,
    env: { ...process.env, NODE_ENV: 'development', NODESPACE_VITE_PORT: String(address.port) },
    stdio: 'inherit',
  });
  process.exitCode = await new Promise((resolve, reject) => {
    child.once('error', reject);
    child.once('exit', code => resolve(code ?? 1));
  });
} finally {
  await server.close();
}
