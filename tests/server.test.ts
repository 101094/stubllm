import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { loadFixtureFile, matchFixture, validateFixtureFile } from '../src/fixtures.ts';
import { startStubServer } from '../src/server.ts';

const fixtureData = {
  fixtures: [
    { id: 'exact', match: { prompt: 'backup plan' }, response: { text: 'Use VACUUM INTO.' } },
    { id: 'contains', match: { contains: 'restore' }, response: { text: 'Copy the backup first.' } },
  ],
};

test('validateFixtureFile accepts exact and contains matches', () => {
  const parsed = validateFixtureFile(fixtureData);
  assert.equal(parsed.fixtures.length, 2);
  assert.equal(matchFixture(parsed.fixtures, 'backup plan')?.id, 'exact');
  assert.equal(matchFixture(parsed.fixtures, 'how to restore sqlite')?.id, 'contains');
  assert.equal(matchFixture(parsed.fixtures, 'unrelated'), undefined);
});

test('validateFixtureFile rejects duplicate ids', () => {
  assert.throws(
    () =>
      validateFixtureFile({
        fixtures: [
          { id: 'same', match: { prompt: 'a' }, response: { text: 'a' } },
          { id: 'same', match: { prompt: 'b' }, response: { text: 'b' } },
        ],
      }),
    /duplicate fixture id/,
  );
});

test('validateFixtureFile rejects blank ids and missing match', () => {
  assert.throws(
    () => validateFixtureFile({ fixtures: [{ id: '  ', match: { prompt: 'a' }, response: { text: 'a' } }] }),
    /needs a non-empty id/,
  );
  assert.throws(
    () => validateFixtureFile({ fixtures: [{ id: 'no-match', response: { text: 'a' } }] }),
    /needs a match object/,
  );
});

test('loadFixtureFile reads JSON from disk', () => {
  const dir = mkdtempSync(join(tmpdir(), 'stubllm-'));
  const path = join(dir, 'fixtures.json');
  writeFileSync(path, JSON.stringify(fixtureData), 'utf8');
  try {
    const parsed = loadFixtureFile(path);
    assert.equal(parsed.fixtures[0].id, 'exact');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('server returns matched fixture over HTTP', async () => {
  const running = await startStubServer({
    fixtures: validateFixtureFile(fixtureData),
    port: 0,
  });
  try {
    const health = await fetch(`${running.url}/health`);
    assert.equal(health.status, 200);
    assert.deepEqual(await health.json(), { ok: true });

    const response = await fetch(`${running.url}/v1/complete`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ prompt: 'backup plan' }),
    });
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), {
      id: 'exact',
      text: 'Use VACUUM INTO.',
      matched: true,
    });
  } finally {
    await running.close();
  }
});

test('server reports missing fixture and bad JSON', async () => {
  const running = await startStubServer({
    fixtures: validateFixtureFile(fixtureData),
    port: 0,
  });
  try {
    const missing = await fetch(`${running.url}/v1/complete`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ prompt: 'unknown' }),
    });
    assert.equal(missing.status, 404);
    assert.deepEqual(await missing.json(), { error: 'no_fixture' });

    const bad = await fetch(`${running.url}/v1/complete`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: '{',
    });
    assert.equal(bad.status, 400);
    assert.deepEqual(await bad.json(), { error: 'bad_json' });
  } finally {
    await running.close();
  }
});
