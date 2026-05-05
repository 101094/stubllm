import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { matchFixture, type Fixture, type FixtureFile } from './fixtures.ts';

export interface StubServerOptions {
  fixtures: FixtureFile;
  delayMs?: number;
}

export interface RunningStubServer {
  url: string;
  close: () => Promise<void>;
}

const MAX_BODY = 64 * 1024;

function sendJson(res: ServerResponse, status: number, body: unknown): void {
  const text = JSON.stringify(body);
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'content-length': Buffer.byteLength(text),
  });
  res.end(text);
}

function readBody(req: IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks: Buffer[] = [];
    req.on('data', (chunk: Buffer) => {
      size += chunk.length;
      if (size > MAX_BODY) {
        reject(new Error('body_too_large'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

function sleep(ms: number): Promise<void> {
  if (ms <= 0) return Promise.resolve();
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function responseBody(fixture: Fixture): Record<string, unknown> {
  return {
    id: fixture.id,
    text: fixture.response.text,
    matched: true,
  };
}

export function createStubServer(options: StubServerOptions) {
  const delayMs = Math.max(0, Math.floor(options.delayMs ?? 0));
  return createServer(async (req, res) => {
    const method = req.method ?? 'GET';
    const url = new URL(req.url ?? '/', 'http://stub.local');
    if (method === 'GET' && url.pathname === '/health') {
      sendJson(res, 200, { ok: true });
      return;
    }
    if (method !== 'POST' || url.pathname !== '/v1/complete') {
      sendJson(res, 404, { error: 'not_found' });
      return;
    }
    let payload: unknown;
    try {
      payload = JSON.parse(await readBody(req));
    } catch {
      sendJson(res, 400, { error: 'bad_json' });
      return;
    }
    if (
      typeof payload !== 'object' ||
      payload === null ||
      typeof (payload as { prompt?: unknown }).prompt !== 'string'
    ) {
      sendJson(res, 400, { error: 'prompt_required' });
      return;
    }
    const prompt = (payload as { prompt: string }).prompt;
    await sleep(delayMs);
    const fixture = matchFixture(options.fixtures.fixtures, prompt);
    if (fixture === undefined) {
      sendJson(res, 404, { error: 'no_fixture' });
      return;
    }
    sendJson(res, 200, responseBody(fixture));
  });
}

export async function startStubServer(
  options: StubServerOptions & { host?: string; port?: number },
): Promise<RunningStubServer> {
  const server = createStubServer(options);
  const host = options.host ?? '127.0.0.1';
  const port = options.port ?? 8787;
  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, host, () => {
      server.off('error', reject);
      resolve();
    });
  });
  const address = server.address() as AddressInfo;
  return {
    url: `http://${host}:${address.port}`,
    close: () =>
      new Promise<void>((resolve, reject) => {
        server.close((error) => (error ? reject(error) : resolve()));
      }),
  };
}
