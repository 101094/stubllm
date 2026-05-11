import { parseArgs } from 'node:util';
import { resolve } from 'node:path';
import { FixtureError, loadFixtureFile } from './fixtures.ts';
import { startStubServer } from './server.ts';

const HELP = `stubllm --port 8787 --fixtures fixtures.json

Options:
  --port <n>       port to bind (default: 8787, 0 for ephemeral)
  --host <addr>    interface to bind (default: 127.0.0.1)
  --fixtures <p>   fixture JSON path (default: fixtures.json)
  --delay <ms>     fixed reply delay (default: 0)
  --help           show this help`;

interface CliValues {
  port?: string;
  host?: string;
  fixtures?: string;
  delay?: string;
  help?: boolean;
}

function positiveInt(value: string | undefined, fallback: number, name: string): number {
  if (value === undefined) return fallback;
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed < 0) {
    throw new FixtureError(`${name} must be a non-negative integer`);
  }
  return parsed;
}

async function main(): Promise<number> {
  let values: CliValues;
  try {
    const parsed = parseArgs({
      options: {
        port: { type: 'string', default: '8787' },
        host: { type: 'string', default: '127.0.0.1' },
        fixtures: { type: 'string', default: 'fixtures.json' },
        delay: { type: 'string', default: '0' },
        help: { type: 'boolean', default: false },
      },
      allowPositionals: false,
    });
    values = parsed.values;
  } catch (error) {
    const message = error instanceof Error ? error.message : 'invalid arguments';
    console.error(`stubllm: ${message}`);
    return 2;
  }
  if (values.help) {
    console.log(HELP);
    return 0;
  }
  try {
    const port = positiveInt(values.port, 8787, 'port');
    const delayMs = positiveInt(values.delay, 0, 'delay');
    const fixtureFile = loadFixtureFile(resolve(values.fixtures ?? 'fixtures.json'));
    const running = await startStubServer({
      fixtures: fixtureFile,
      delayMs,
      host: values.host ?? '127.0.0.1',
      port,
    });
    console.log(`stubllm listening on ${running.url} (${fixtureFile.fixtures.length} fixtures)`);
    await new Promise<void>((resolveStop) => {
      const stop = () => resolveStop();
      process.once('SIGINT', stop);
      process.once('SIGTERM', stop);
    });
    await running.close();
    return 0;
  } catch (error) {
    const message = error instanceof Error ? error.message : 'startup failed';
    console.error(`stubllm: ${message}`);
    return error instanceof FixtureError ? 2 : 1;
  }
}

const code = await main();
process.exitCode = code;
