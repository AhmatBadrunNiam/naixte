import { db } from '@/lib/db'

export interface NaixteQueryResult<T> {
  rows: T[]
}

/**
 * Runs parameterized SQL against the isolated `naixte` schema through
 * the app's existing Prisma pg-adapter connection pool (max=1, Supabase-safe,
 * Cloudflare Workers / Vercel / Netlify / Node portable).
 */
export async function naixteQuery<T extends Record<string, unknown> = Record<string, unknown>>(
  sql: string,
  params: unknown[] = []
): Promise<NaixteQueryResult<T>> {
  const rows = (await db.$queryRawUnsafe(sql, ...params)) as T[]
  return { rows: Array.isArray(rows) ? rows : [] }
}
