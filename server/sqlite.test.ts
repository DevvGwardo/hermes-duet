import { afterEach, expect, test } from 'bun:test';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Database } from './sqlite';

const dirs: string[] = [];
afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

test('a commit failure restores transaction nesting state', () => {
  const dir = mkdtempSync(join(tmpdir(), 'duet-sqlite-tx-'));
  dirs.push(dir);
  const db = new Database(join(dir, 'test.db'));
  try {
    db.exec('CREATE TABLE probe(id INTEGER)');
    const raw = (db as unknown as { raw: { exec(sql: string): void } }).raw;
    const original = raw.exec.bind(raw);
    raw.exec = (sql: string) => {
      if (sql === 'COMMIT') throw new Error('simulated commit failure');
      original(sql);
    };
    expect(() => db.transaction(() => db.exec('INSERT INTO probe VALUES (1)'))()).toThrow('simulated commit failure');
    expect((db as unknown as { txDepth: number }).txDepth).toBe(0);
  } finally {
    db.close();
  }
});
