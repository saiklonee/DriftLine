import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { fileURLToPath } from 'node:url';
import { setTimeout as wait } from 'node:timers/promises';

// Starts the API as its own program, the way it runs live. Only then can it be killed
// without a chance to clean up.

const apiFolder = fileURLToPath(new URL('../..', import.meta.url));

export async function startApi(port: number, env: Record<string, string> = {}) {
  const program = spawn(process.execPath, ['--import', 'tsx', 'src/index.ts'], {
    cwd: apiFolder,
    env: { ...process.env, ...env, PORT: String(port) },
    stdio: ['ignore', 'ignore', 'inherit'],
  });
  const address = `http://127.0.0.1:${port}`;
  for (let tries = 0; ; tries += 1) {
    if (program.exitCode !== null) throw new Error('The API stopped while it was starting.');
    const isReady = await fetch(`${address}/api/health`).then(
      (response) => response.ok,
      () => false,
    );
    if (isReady) break;
    if (tries === 200) throw new Error('The API did not start.');
    await wait(100);
  }
  return {
    address,
    /** Like pulling the plug: it cannot finish or save anything any more. */
    async crash() {
      program.kill('SIGKILL');
      if (program.exitCode === null && program.signalCode === null) await once(program, 'exit');
    },
  };
}
