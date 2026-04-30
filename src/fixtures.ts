import { readFileSync } from 'node:fs';

export interface FixtureMatch {
  prompt?: string;
  contains?: string;
}

export interface FixtureResponse {
  text: string;
  [key: string]: unknown;
}

export interface Fixture {
  id: string;
  match: FixtureMatch;
  response: FixtureResponse;
}

export interface FixtureFile {
  fixtures: Fixture[];
}

export class FixtureError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'FixtureError';
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function validateFixtureFile(raw: unknown): FixtureFile {
  if (!isRecord(raw) || !Array.isArray(raw.fixtures)) {
    throw new FixtureError('fixture file must contain a fixtures array');
  }
  const ids = new Set<string>();
  const fixtures: Fixture[] = raw.fixtures.map((item, index) => {
    if (!isRecord(item)) {
      throw new FixtureError(`fixture ${index} must be an object`);
    }
    const id = item.id;
    if (typeof id !== 'string' || id.trim() === '') {
      throw new FixtureError(`fixture ${index} needs a non-empty id`);
    }
    if (ids.has(id)) {
      throw new FixtureError(`duplicate fixture id: ${id}`);
    }
    ids.add(id);
    const match = item.match;
    if (!isRecord(match)) {
      throw new FixtureError(`fixture ${id} needs a match object`);
    }
    const prompt = match.prompt;
    const contains = match.contains;
    if (prompt !== undefined && typeof prompt !== 'string') {
      throw new FixtureError(`fixture ${id} match.prompt must be a string`);
    }
    if (contains !== undefined && typeof contains !== 'string') {
      throw new FixtureError(`fixture ${id} match.contains must be a string`);
    }
    if (prompt === undefined && contains === undefined) {
      throw new FixtureError(`fixture ${id} needs match.prompt or match.contains`);
    }
    const response = item.response;
    if (!isRecord(response) || typeof response.text !== 'string') {
      throw new FixtureError(`fixture ${id} response.text must be a string`);
    }
    return {
      id,
      match: {
        ...(prompt === undefined ? {} : { prompt }),
        ...(contains === undefined ? {} : { contains }),
      },
      response: response as FixtureResponse,
    };
  });
  return { fixtures };
}

export function loadFixtureFile(path: string): FixtureFile {
  let text: string;
  try {
    text = readFileSync(path, 'utf8');
  } catch (error) {
    const reason = error instanceof Error ? error.message : 'read failed';
    throw new FixtureError(`cannot read fixtures: ${reason}`);
  }
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new FixtureError('fixtures file is not valid JSON');
  }
  return validateFixtureFile(raw);
}

export function matchFixture(fixtures: Fixture[], prompt: string): Fixture | undefined {
  const needle = prompt.trim();
  for (const fixture of fixtures) {
    if (fixture.match.prompt !== undefined && fixture.match.prompt.trim() === needle) {
      return fixture;
    }
    if (fixture.match.contains !== undefined && needle.includes(fixture.match.contains)) {
      return fixture;
    }
  }
  return undefined;
}
