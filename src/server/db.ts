// Database abstraction shared by the Node server (pg or PGlite on disk) and the
// static demo build (PGlite in IndexedDB). All queries are parameterised.
export interface Queryable {
  query<T = any>(sql: string, params?: unknown[]): Promise<{ rows: T[] }>;
}

export interface DB extends Queryable {
  exec(sql: string): Promise<void>;
  transaction<T>(fn: (tx: Queryable) => Promise<T>): Promise<T>;
  kind: "postgres" | "pglite";
}

/** Wrap a PGlite instance (works in Node and the browser). */
export function wrapPGlite(pg: any): DB {
  return {
    kind: "pglite",
    query: (sql, params) => pg.query(sql, params ?? []),
    exec: async (sql) => { await pg.exec(sql); },
    transaction: (fn) => pg.transaction((tx: any) => fn({ query: (s: string, p?: unknown[]) => tx.query(s, p ?? []) })),
  };
}

/** Type parsers so pg & PGlite return identical JS values. */
export const PG_PARSERS: Record<number, (v: string) => unknown> = {
  20: (v) => Number(v), // int8
  1700: (v) => Number(v), // numeric
  1082: (v) => v, // date -> 'YYYY-MM-DD'
};

export async function one<T = any>(db: Queryable, sql: string, params: unknown[] = []): Promise<T | undefined> {
  const r = await db.query<T>(sql, params);
  return r.rows[0];
}
export async function many<T = any>(db: Queryable, sql: string, params: unknown[] = []): Promise<T[]> {
  return (await db.query<T>(sql, params)).rows;
}
