import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const backendDir = fileURLToPath(new URL('../../', import.meta.url));

export type ServerEnv = Record<string, string | undefined>;

function buildEnv(env: ServerEnv): NodeJS.ProcessEnv {
  const merged: Record<string, string | undefined> = { ...process.env, ...env };
  for (const key of Object.keys(merged)) {
    if (merged[key] === undefined) delete merged[key];
  }
  return merged as NodeJS.ProcessEnv;
}

export async function startServer(env: ServerEnv = {}): Promise<{
  port: number;
  host: string;
  lines: string[];
  stop(): Promise<void>;
}> {
  const child = spawn(process.execPath, ['src/server.ts'], {
    cwd: backendDir,
    env: buildEnv({ PORT: '0', LOG_LEVEL: 'info', ...env }),
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  const lines: string[] = [];
  let buffer = '';
  let stderr = '';
  child.stderr.on('data', (c: Buffer) => (stderr += c.toString()));
  const exited = new Promise<void>((resolve) => child.once('exit', () => resolve()));

  const started = new Promise<{ port: number; host: string }>((resolve, reject) => {
    const timer = setTimeout(() => {
      child.kill();
      reject(new Error(`server started 줄이 10초 안에 없음. stderr: ${stderr}`));
    }, 10_000);
    child.once('exit', (code) => {
      clearTimeout(timer);
      reject(new Error(`서버가 먼저 종료됨(code ${code}). stderr: ${stderr}`));
    });
    child.stdout.on('data', (chunk: Buffer) => {
      buffer += chunk.toString();
      let idx: number;
      while ((idx = buffer.indexOf('\n')) >= 0) {
        const line = buffer.slice(0, idx).replace(/\r$/, '');
        buffer = buffer.slice(idx + 1);
        if (!line) continue;
        lines.push(line);
        try {
          const parsed = JSON.parse(line) as { msg?: string; host?: string; port?: number };
          if (parsed.msg === 'server started') {
            clearTimeout(timer);
            resolve({ port: Number(parsed.port), host: String(parsed.host) });
          }
        } catch {
          // JSON이 아닌 줄은 lines에만 남긴다
        }
      }
    });
  });

  const { port, host } = await started;
  return {
    port,
    host,
    lines,
    async stop() {
      child.kill();
      await exited;
    },
  };
}

export function runServerExpectExit(env: ServerEnv): {
  status: number | null;
  stderr: string;
  stdout: string;
} {
  const r = spawnSync(process.execPath, ['src/server.ts'], {
    cwd: backendDir,
    env: buildEnv({ PORT: '0', LOG_LEVEL: 'info', ...env }),
    timeout: 10_000,
    encoding: 'utf8',
  });
  return { status: r.status, stderr: r.stderr ?? '', stdout: r.stdout ?? '' };
}
