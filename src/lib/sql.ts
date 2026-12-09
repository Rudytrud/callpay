/** Minimal SQL surface shared by node-postgres (production) and PGlite (tests). */
export interface Sql {
  query<T = Record<string, unknown>>(text: string, params?: unknown[]): Promise<{ rows: T[] }>;
  tx<T>(fn: (sql: Sql) => Promise<T>): Promise<T>;
}
