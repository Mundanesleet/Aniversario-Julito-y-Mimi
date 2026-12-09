import "server-only";
import { mkdirSync } from "node:fs";
import { neon } from "@neondatabase/serverless";
import type { Db, Statement } from "./repo.ts";
import { SCHEMA } from "./schema.ts";

async function connectNeon(url: string): Promise<Db> {
  const sql = neon(url);
  return {
    query: async <T>(text: string, params: unknown[] = []) => (await sql.query(text, params)) as T[],
    transaction: async (statements: Statement[]) => {
      await sql.transaction(statements.map((s) => sql.query(s.text, s.params ?? [])));
    },
  };
}

async function connectLocal(): Promise<Db> {
  const { PGlite } = await import("@electric-sql/pglite");
  mkdirSync(".data", { recursive: true });
  const pg = new PGlite(".data/pglite");
  await pg.waitReady;
  return {
    query: async <T>(text: string, params: unknown[] = []) => (await pg.query<T>(text, params)).rows,
    transaction: async (statements: Statement[]) => {
      await pg.transaction(async (tx) => {
        for (const s of statements) await tx.query(s.text, s.params ?? []);
      });
    },
  };
}

async function connect(): Promise<Db> {
  const url = process.env.DATABASE_URL;
  if (!url && process.env.VERCEL) throw new Error("Falta configurar DATABASE_URL.");
  const db = url ? await connectNeon(url) : await connectLocal();
  for (const statement of SCHEMA) await db.query(statement);
  return db;
}

// Una sola conexión por proceso (la base local no admite dos a la vez).
const cache = globalThis as unknown as { db?: Promise<Db>; schema?: string };
const schemaVersion = SCHEMA.join(";");

export function getDb(): Promise<Db> {
  // Si el esquema cambió con el servidor ya abierto, se aplican las sentencias nuevas
  // (todas son "IF NOT EXISTS", así que repetirlas no altera nada).
  if (cache.db && cache.schema !== schemaVersion) {
    cache.db = cache.db.then(async (db) => {
      for (const statement of SCHEMA) await db.query(statement);
      return db;
    });
  }
  cache.schema = schemaVersion;
  cache.db ??= connect().catch((error) => {
    cache.db = undefined;
    throw error;
  });
  return cache.db;
}
