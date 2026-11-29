/**
 * Weekly database backup into KV (outside GitHub): every table as JSON,
 * gzip-compressed. Left out: login sessions/tokens and file contents
 * (photos/receipts – too large; they stay in D1 with Time Travel).
 * Each backup lives 35 days, so the last five weeks are kept.
 */
import type { Env } from '../env';

const SKIP_TABLES = new Set(['sessions', 'd1_migrations', '_cf_KV', 'sqlite_sequence']);
const SKIP_TABLE_PATTERN = /token|session|^_cf_/i;
/** BLOB columns that are not copied. */
const BLOB_COLUMNS: Record<string, string[]> = { photos: ['data'], documents: ['data'] };
const TTL_SECONDS = 35 * 24 * 3600;

export async function dumpDatabase(db: D1Database): Promise<Record<string, unknown[]>> {
  const { results } = await db.prepare(`SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name`).all<{ name: string }>();
  const out: Record<string, unknown[]> = {};
  for (const { name } of results) {
    if (SKIP_TABLES.has(name) || SKIP_TABLE_PATTERN.test(name) || !/^[A-Za-z0-9_]+$/.test(name)) continue;
    const skip = BLOB_COLUMNS[name];
    let cols = '*';
    if (skip) {
      const info = await db.prepare(`PRAGMA table_info(${name})`).all<{ name: string }>();
      cols = info.results.map((c) => c.name).filter((c) => !skip.includes(c)).join(', ');
    }
    out[name] = (await db.prepare(`SELECT ${cols} FROM ${name}`).all()).results;
  }
  return out;
}

async function gzip(text: string): Promise<ArrayBuffer> {
  const stream = new Blob([text]).stream().pipeThrough(new CompressionStream('gzip'));
  return new Response(stream).arrayBuffer();
}

export async function runBackup(env: Env, now = new Date()): Promise<{ key: string; bytes: number; tables: number } | null> {
  if (!env.BACKUPS) return null;
  const tables = await dumpDatabase(env.DB);
  const body = await gzip(JSON.stringify({ createdAt: now.toISOString(), tables }));
  const key = `backup/${now.toISOString().slice(0, 10)}.json.gz`;
  await env.BACKUPS.put(key, body, { expirationTtl: TTL_SECONDS, metadata: { tables: Object.keys(tables).length, bytes: body.byteLength } });
  return { key, bytes: body.byteLength, tables: Object.keys(tables).length };
}
