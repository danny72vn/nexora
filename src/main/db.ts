// Local-first storage: SQLite (node:sqlite, built into Electron's Node) with WAL,
// versioned migrations, integrity check, rolling backups and restore.
import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import { dataDir, sub, log, now } from './core';

let db: DatabaseSync;
export const DB_FILE = () => path.join(dataDir(), 'nexora.db');

const MIGRATIONS: string[] = [
  // v1 — initial schema
  `
  CREATE TABLE accounts (
    id TEXT PRIMARY KEY, provider TEXT NOT NULL, label TEXT NOT NULL, grp TEXT NOT NULL DEFAULT 'personal',
    color TEXT, avatar TEXT, config_dir TEXT, is_default INTEGER NOT NULL DEFAULT 0, is_system INTEGER NOT NULL DEFAULT 0,
    email TEXT, plan TEXT, auth_state TEXT NOT NULL DEFAULT 'unknown', auth_checked_at INTEGER,
    adapter TEXT, website TEXT, manage_url TEXT, notes TEXT, sort INTEGER NOT NULL DEFAULT 0,
    created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL
  );
  CREATE TABLE projects (
    id TEXT PRIMARY KEY, name TEXT NOT NULL, path TEXT, color TEXT, pinned INTEGER NOT NULL DEFAULT 0,
    account_scope TEXT, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL
  );
  CREATE TABLE conversations (
    id TEXT PRIMARY KEY, provider TEXT NOT NULL, account_id TEXT NOT NULL, source TEXT NOT NULL,
    session_id TEXT, title TEXT, title_auto INTEGER NOT NULL DEFAULT 1, preview TEXT, cwd TEXT, project_id TEXT,
    model TEXT, effort TEXT, permission_mode TEXT, pinned INTEGER NOT NULL DEFAULT 0, archived INTEGER NOT NULL DEFAULT 0,
    saved INTEGER NOT NULL DEFAULT 0, state TEXT NOT NULL DEFAULT 'idle', native_path TEXT, full_indexed INTEGER NOT NULL DEFAULT 0,
    created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL
  );
  CREATE UNIQUE INDEX conv_native ON conversations(provider, account_id, session_id) WHERE session_id IS NOT NULL;
  CREATE INDEX conv_updated ON conversations(updated_at DESC);
  CREATE TABLE messages (
    id TEXT NOT NULL, conversation_id TEXT NOT NULL, seq INTEGER NOT NULL, role TEXT NOT NULL, kind TEXT NOT NULL,
    text TEXT, data TEXT, ts INTEGER NOT NULL, PRIMARY KEY (conversation_id, id)
  );
  CREATE INDEX msg_seq ON messages(conversation_id, seq);
  CREATE VIRTUAL TABLE search USING fts5(conversation_id UNINDEXED, msg_id UNINDEXED, title, body, tokenize = 'unicode61 remove_diacritics 2');
  CREATE TABLE usage_snapshots (
    id INTEGER PRIMARY KEY AUTOINCREMENT, account_id TEXT NOT NULL, metric TEXT NOT NULL,
    used_percent REAL, used REAL, total REAL, unit TEXT, resets_at INTEGER, source TEXT NOT NULL, raw TEXT, fetched_at INTEGER NOT NULL
  );
  CREATE INDEX usage_acc ON usage_snapshots(account_id, metric, fetched_at DESC);
  CREATE TABLE manual_usage (
    account_id TEXT PRIMARY KEY, plan TEXT, credits_left REAL, credits_total REAL, unit TEXT, resets_at INTEGER,
    renews_at INTEGER, cost TEXT, note TEXT, updated_at INTEGER NOT NULL
  );
  CREATE TABLE artifacts (
    id TEXT PRIMARY KEY, path TEXT NOT NULL UNIQUE, name TEXT NOT NULL, kind TEXT NOT NULL, size INTEGER, mtime INTEGER,
    conversation_id TEXT, project_id TEXT, origin TEXT, versions TEXT, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL
  );
  CREATE TABLE notifications (
    id TEXT PRIMARY KEY, type TEXT NOT NULL, title TEXT NOT NULL, body TEXT, ref TEXT, read INTEGER NOT NULL DEFAULT 0, ts INTEGER NOT NULL
  );
  CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
  CREATE TABLE secrets (key TEXT PRIMARY KEY, blob BLOB NOT NULL, updated_at INTEGER NOT NULL);
  `,
  // v2 — token usage read from session logs, and the user's own payment records
  `
  CREATE TABLE token_files (file TEXT PRIMARY KEY, mtime INTEGER NOT NULL, size INTEGER NOT NULL);
  CREATE TABLE token_daily (
    file TEXT NOT NULL, account_id TEXT NOT NULL, provider TEXT NOT NULL, day TEXT NOT NULL, model TEXT NOT NULL DEFAULT '',
    input INTEGER NOT NULL DEFAULT 0, output INTEGER NOT NULL DEFAULT 0, cache_read INTEGER NOT NULL DEFAULT 0, cache_write INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (file, day, model)
  );
  CREATE INDEX token_day ON token_daily(day);
  CREATE TABLE payments (
    id TEXT PRIMARY KEY, account_id TEXT, label TEXT NOT NULL, amount REAL NOT NULL, currency TEXT NOT NULL DEFAULT 'USD',
    date INTEGER NOT NULL, monthly INTEGER NOT NULL DEFAULT 0, end_date INTEGER, note TEXT, created_at INTEGER NOT NULL
  );
  `,
  // v3 — 1-hour cache writes are priced differently; rescan session logs to fill the new column
  `
  ALTER TABLE token_daily ADD COLUMN cache_write_1h INTEGER NOT NULL DEFAULT 0;
  DELETE FROM token_daily; DELETE FROM token_files;
  `,
];

export function openDb() {
  const file = DB_FILE();
  db = new DatabaseSync(file);
  db.exec('PRAGMA journal_mode=WAL; PRAGMA synchronous=NORMAL; PRAGMA foreign_keys=ON; PRAGMA busy_timeout=4000;');
  fs.chmodSync(file, 0o600);
  const ok = integrityCheck();
  if (!ok) log('error', 'database integrity check failed');
  migrate();
  return { ok };
}

function migrate() {
  const v = (db.prepare('PRAGMA user_version').get() as any).user_version as number;
  if (v < MIGRATIONS.length && v > 0) backupNow('pre-migration');
  for (let i = v; i < MIGRATIONS.length; i++) {
    db.exec('BEGIN');
    try { db.exec(MIGRATIONS[i]); db.exec(`PRAGMA user_version=${i + 1}`); db.exec('COMMIT'); log('info', `migrated db to v${i + 1}`); }
    catch (e) { db.exec('ROLLBACK'); throw e; }
  }
}

export function integrityCheck(): boolean {
  try { const r = db.prepare('PRAGMA quick_check').get() as any; return r && Object.values(r)[0] === 'ok'; } catch { return false; }
}

export const q = {
  all: <T = any>(sql: string, ...p: any[]) => db.prepare(sql).all(...p) as T[],
  get: <T = any>(sql: string, ...p: any[]) => db.prepare(sql).get(...p) as T | undefined,
  run: (sql: string, ...p: any[]) => db.prepare(sql).run(...p),
  tx<T>(fn: () => T): T { db.exec('BEGIN'); try { const r = fn(); db.exec('COMMIT'); return r; } catch (e) { db.exec('ROLLBACK'); throw e; } },
};

// ---- settings (UI state, panel sizes, preferences) ----
export function getSetting<T>(key: string, def: T): T {
  const r = q.get<{ value: string }>('SELECT value FROM settings WHERE key=?', key);
  if (!r) return def;
  try { return JSON.parse(r.value) as T; } catch { return def; }
}
export function setSetting(key: string, value: unknown) {
  q.run('INSERT INTO settings(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value', key, JSON.stringify(value));
}

// ---- backup / restore ----
export function backupNow(reason = 'manual'): string {
  const dir = sub('backups');
  const file = path.join(dir, `nexora-${new Date().toISOString().replace(/[:.]/g, '-')}-${reason}.db`);
  db.exec(`VACUUM INTO '${file.replace(/'/g, "''")}'`);
  fs.chmodSync(file, 0o600);
  pruneBackups();
  log('info', 'backup written', file);
  return file;
}
// Rotating backups only: keep the newest few of each automatic kind; manual / named backups are never pruned here.
const BACKUP_KEEP: Record<string, number> = { auto: 3, 'pre-migration': 2, 'pre-restore': 2 };
function pruneBackups() {
  const dir = sub('backups');
  const files = fs.readdirSync(dir).filter(f => /^nexora-.*\.db$/.test(f)).sort();
  for (const [kind, keep] of Object.entries(BACKUP_KEEP)) {
    const list = files.filter(f => f.endsWith(`-${kind}.db`));
    for (const f of list.slice(0, Math.max(0, list.length - keep))) fs.rmSync(path.join(dir, f), { force: true });
  }
}
export function listBackups() {
  const dir = sub('backups');
  return fs.readdirSync(dir).filter(f => f.endsWith('.db')).sort().reverse()
    .map(f => { const st = fs.statSync(path.join(dir, f)); return { file: path.join(dir, f), name: f, size: st.size, mtime: st.mtimeMs }; });
}
export function autoBackupIfDue() {
  const last = getSetting<number>('lastAutoBackup', 0);
  if (now() - last > 24 * 3600_000) { backupNow('auto'); setSetting('lastAutoBackup', now()); }
}
/** Restore replaces the live DB with a backup. The current DB is backed up first. */
export function restoreBackup(file: string) {
  const check = new DatabaseSync(file, { readOnly: true });
  const r = check.prepare('PRAGMA quick_check').get() as any; check.close();
  if (Object.values(r)[0] !== 'ok') throw new Error('Bản backup bị lỗi, không khôi phục.');
  backupNow('pre-restore');
  db.close();
  for (const ext of ['-wal', '-shm']) fs.rmSync(DB_FILE() + ext, { force: true });
  fs.copyFileSync(file, DB_FILE());
  openDb();
}
export function closeDb() { try { db.exec('PRAGMA wal_checkpoint(TRUNCATE)'); db.close(); } catch { /* ignore */ } }
