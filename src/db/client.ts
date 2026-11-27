import { drizzle, type ExpoSQLiteDatabase } from 'drizzle-orm/expo-sqlite';
import {
  openDatabaseAsync,
  openDatabaseSync,
  type SQLiteDatabase,
} from 'expo-sqlite';
import { Platform } from 'react-native';

import * as schema from './schema';

export type OpenSmsDatabase = ExpoSQLiteDatabase<typeof schema>;

const DB_NAME = 'spend_analytics.db';
const DB_OPTIONS = { enableChangeListener: true };

let _expoDb: SQLiteDatabase | null = null;
let _db: OpenSmsDatabase | null = null;
let _initPromise: Promise<OpenSmsDatabase> | null = null;

function applyPragmasSync(sqlite: SQLiteDatabase): void {
  try {
    sqlite.execSync('PRAGMA journal_mode = WAL;');
    sqlite.execSync('PRAGMA foreign_keys = ON;');
  } catch {
    // Some fallback drivers ignore pragma statements safely.
  }
}

// On native platforms, open synchronously at startup.
// On Web, openDatabaseSync throws until the wa-sqlite web worker finishes loading,
// so Web awaits openDatabaseAsync() inside initDatabase().
if (Platform.OS !== 'web') {
  _expoDb = openDatabaseSync(DB_NAME, DB_OPTIONS);
  applyPragmasSync(_expoDb);
  _db = drizzle(_expoDb, { schema });
}

export async function initDatabase(): Promise<OpenSmsDatabase> {
  if (_db) {
    return _db;
  }
  if (_initPromise) {
    return _initPromise;
  }

  _initPromise = (async () => {
    const sqlite = await openDatabaseAsync(DB_NAME, DB_OPTIONS);
    try {
      await sqlite.execAsync('PRAGMA foreign_keys = ON;');
    } catch {
      // Safe fallback if browser worker ignores pragma.
    }
    _expoDb = sqlite;
    _db = drizzle(sqlite, { schema });
    return _db;
  })();

  try {
    return await _initPromise;
  } catch (err) {
    _initPromise = null;
    throw err;
  }
}

export function getDb(): OpenSmsDatabase {
  if (!_db) {
    if (Platform.OS !== 'web') {
      _expoDb = openDatabaseSync(DB_NAME, DB_OPTIONS);
      applyPragmasSync(_expoDb);
      _db = drizzle(_expoDb, { schema });
      return _db;
    }
    throw new Error('SQLite database not initialized yet. Await initDatabase() first.');
  }
  return _db;
}

export const db: OpenSmsDatabase = new Proxy({} as OpenSmsDatabase, {
  get(_target, prop) {
    const instance = getDb();
    const value = Reflect.get(instance, prop, instance);
    return typeof value === 'function' ? value.bind(instance) : value;
  },
});
