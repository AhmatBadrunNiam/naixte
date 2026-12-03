#!/usr/bin/env node
/**
 * Indexes all 562 offline Lucide stroke icons from src/lib/assets/icon-pack.ts
 * into naixte.asset_catalog (idempotent batch upsert) so AI MCP can search
 * icons semantically via naixte_catalog_search in <10ms.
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
  for (const line of fs.readFileSync(envPath, 'utf8').split(/\r?\n/)) {
    const trimmed = line.trim()
    if (!trimmed || trimmed.startsWith('#')) continue
    const idx = trimmed.indexOf('=')
    if (idx <= 0) continue
    const k = trimmed.slice(0, idx).trim()
    const v = trimmed.slice(idx + 1).trim().replace(/^['"]|['"]$/g, '')
    if (!process.env[k]) process.env[k] = v
  }
}

function toSessionUrl(rawUrl) {
  const u = new URL(rawUrl)
  if (u.hostname.endsWith('.pooler.supabase.com') && u.port === '6543') u.port = '5432'
  u.searchParams.delete('pgbouncer')
  u.searchParams.delete('connection_limit')
  if (!['localhost', '127.0.0.1', '::1'].includes(u.hostname)) u.searchParams.set('sslmode', 'no-verify')
  return u.toString()
}

function parseIconPack() {
  const src = fs.readFileSync(path.join(rootDir, 'src/lib/assets/icon-pack.ts'), 'utf8')
  const icons = []
  const re = /\{\s*id:\s*"([^"]+)",\s*name:\s*"([^"]+)",\s*tags:\s*\[([^\]]*)\],\s*d:\s*"([^"]+)"\s*\}/g
  let m
  while ((m = re.exec(src))) {
    const id = m[1]
    const name = m[2]
    const tags = m[3]
      .split(',')
      .map((s) => s.trim().replace(/^"|"$/g, '').toLowerCase())
      .filter(Boolean)
    const d = m[4]
    icons.push({ id, name, tags: [...new Set(['icon', ...tags, id])], d })
  }
  return icons
}

async function main() {
  loadEnvLocal()
  const rawUrl = process.env.DATABASE_URL
  if (!rawUrl) throw new Error('DATABASE_URL missing')

  const icons = parseIconPack()
  if (icons.length === 0) throw new Error('No icons parsed from src/lib/assets/icon-pack.ts')

  const client = new Client({ connectionString: toSessionUrl(rawUrl) })
  await client.connect()
  try {
    // Batch upsert in chunks of 100 for fast execution over Supabase pooler
    const chunkSize = 100
    for (let i = 0; i < icons.length; i += chunkSize) {
      const chunk = icons.slice(i, i + chunkSize)
      const values = []
      const params = []
      chunk.forEach((ic, idx) => {
        const base = idx * 6
        values.push(`($${base + 1}, NULL, 'icon', $${base + 2}, $${base + 3}::text[], $${base + 4}, $${base + 5}::jsonb)`)
        // Wait — 5 params per row!
        params.push(`icon-${ic.id}`, ic.name, ic.tags, `icon:${ic.id}`, JSON.stringify({ iconId: ic.id, pathData: ic.d }))
      })
      // Fix param placeholders (5 per row)
      const fixedValues = chunk.map((_, idx) => {
        const b = idx * 5
        return `($${b + 1}, NULL, 'icon', $${b + 2}, $${b + 3}::text[], $${b + 4}, $${b + 5}::jsonb)`
      })
      await client.query(
        `INSERT INTO naixte.asset_catalog (id, owner_id, asset_type, title, tags, source_ref, metadata)
         VALUES ${fixedValues.join(', ')}
         ON CONFLICT (id) DO UPDATE SET
           title = EXCLUDED.title,
           tags = EXCLUDED.tags,
           source_ref = EXCLUDED.source_ref,
           metadata = EXCLUDED.metadata`,
        params
      )
    }

    const res = await client.query(
      `SELECT asset_type, COUNT(*)::int AS cnt FROM naixte.asset_catalog GROUP BY asset_type ORDER BY asset_type`
    )
    console.log(`[naixte:icons] indexed ${icons.length} vector icons. Catalog totals:`)
    for (const row of res.rows) console.log(`  - ${row.asset_type}: ${row.cnt}`)
  } finally {
    await client.end()
  }
}

main().catch((err) => {
  console.error('[naixte:icons] failed:', err)
  process.exit(1)
})
