#!/usr/bin/env node
/**
 * NAIXTE Catalog & Schema Sync (upstream-safe)
 *
 * Applies naixte/migrations/*.sql against DATABASE_URL (using pg driver directly)
 * so schema `naixte` stays cleanly isolated from upstream Prisma `public` migrations.
 * Safe to run repeatedly after `git merge upstream/main` + `npm run db:setup`.
 */

import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { Client } from 'pg'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const rootDir = path.resolve(__dirname, '../..')

function loadEnvLocal() {
  const envPath = path.join(rootDir, '.env')
  if (!fs.existsSync(envPath)) return
  const lines = fs.readFileSync(envPath, 'utf8').split(/\r?\n/)
  for (const line of lines) {
    const trimmed = line.trim()
    if (!trimmed || trimmed.startsWith('#')) continue
    const idx = trimmed.indexOf('=')
    if (idx <= 0) continue
    const key = trimmed.slice(0, idx).trim()
    const val = trimmed.slice(idx + 1).trim().replace(/^['"]|['"]$/g, '')
    if (!process.env[key]) process.env[key] = val
  }
}

function toSessionUrl(rawUrl) {
  const u = new URL(rawUrl)
  if (u.hostname.endsWith('.pooler.supabase.com') && u.port === '6543') {
    u.port = '5432'
  }
  u.searchParams.delete('pgbouncer')
  u.searchParams.delete('connection_limit')
  if (!['localhost', '127.0.0.1', '::1'].includes(u.hostname)) {
    u.searchParams.set('sslmode', 'no-verify')
  }
  return u.toString()
}

async function main() {
  loadEnvLocal()
  const rawUrl = process.env.DATABASE_URL
  if (!rawUrl) {
    console.error('ERROR: DATABASE_URL is not set in environment or .env')
    process.exit(1)
  }

  const client = new Client({ connectionString: toSessionUrl(rawUrl) })
  await client.connect()
  try {
    const migrationsDir = path.join(rootDir, 'naixte', 'migrations')
    const files = fs
      .readdirSync(migrationsDir)
      .filter((f) => f.endsWith('.sql'))
      .sort()

    for (const file of files) {
      const sql = fs.readFileSync(path.join(migrationsDir, file), 'utf8')
      console.log(`[naixte:sync] applying ${file} ...`)
      await client.query(sql)
    }

    const res = await client.query(`
      SELECT 'brand_profiles' AS tbl, COUNT(*)::int AS cnt FROM naixte.brand_profiles
      UNION ALL SELECT 'slide_templates', COUNT(*)::int FROM naixte.slide_templates
      UNION ALL SELECT 'asset_catalog', COUNT(*)::int FROM naixte.asset_catalog
      UNION ALL SELECT 'deck_index', COUNT(*)::int FROM naixte.deck_index
      UNION ALL SELECT 'public.Template', COUNT(*)::int FROM public."Template";
    `)
    console.log('[naixte:sync] verified counts:')
    for (const row of res.rows) {
      console.log(`  - ${row.tbl}: ${row.cnt}`)
    }
  } finally {
    await client.end()
  }
}

main().catch((err) => {
  console.error('[naixte:sync] failed:', err)
  process.exit(1)
})
