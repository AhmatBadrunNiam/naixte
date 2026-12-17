import { PrismaPg } from '@prisma/adapter-pg'
import { PrismaClient } from '@/generated/prisma/client'
import { applyDatabaseUrlDefaults, driverConnectionString } from '@/lib/db-url'

// v0.8: Supabase-ready connection — see src/lib/db-url.ts. Patches the URL
// before the first client is constructed (sslmode / pgbouncer flags).
// (Still applied: `prisma migrate` / `db push` read this env var.)
applyDatabaseUrlDefaults()

// v0.9.3: rust-free Prisma client. The queryCompiler client has no native
// engine binary — it runs on Node, Bun AND Cloudflare Workers (workerd),
// and talks to Postgres through the real `pg` driver (node:net/node:tls
// sockets under workerd's nodejs_compat). One client, every runtime.
//
// Pool sizing: one connection per process/isolate. Serverless platforms
// spawn many isolates; the Supabase transaction pooler multiplexes them
// onto few real Postgres backends, and staying at max=1 per isolate keeps
// us far inside pooler client limits.

const globalForPrisma = globalThis as unknown as {
  prisma: PrismaClient | undefined
}

function resolvePoolMax(): number {
  const fromEnv = Number(process.env.DATABASE_POOL_MAX)
  if (Number.isFinite(fromEnv) && fromEnv >= 1 && fromEnv <= 20) return Math.floor(fromEnv)
  const isServerless = Boolean(process.env.VERCEL || process.env.CLOUDFLARE || process.env.AWS_LAMBDA_FUNCTION_NAME || process.env.NETLIFY)
  return isServerless ? 1 : 5
}

function createDb(): PrismaClient {
  const adapter = new PrismaPg({
    connectionString: driverConnectionString(process.env.DATABASE_URL),
    max: resolvePoolMax(),
    // ── v0.10.1 pool hardening (production incident 2026-10-29) ──
    // Keep connection waits bounded so dead sockets never wedge the server.
    // On long-lived Node processes (local dev / self-hosted), max=5 prevents
    // single-socket head-of-line blocking across parallel auth/designs/folders/SSE
    // requests; serverless runtimes keep max=1 per isolate.
    connectionTimeoutMillis: 10_000, // pool-wait cap → error, never hang
    idleTimeoutMillis: 30_000, // drop idle conns before the pooler does it dirty
    keepAlive: true,
    keepAliveInitialDelayMillis: 10_000,
  })
  return new PrismaClient({
    adapter,
    log:
      process.env.NAIXTE_DB_LOG_QUERIES === '1'
        ? ['query', 'error', 'warn']
        : process.env.NODE_ENV === 'production'
          ? ['error']
          : ['error', 'warn'],
  })
}

export const db = globalForPrisma.prisma ?? createDb()

if (process.env.NODE_ENV !== 'production') globalForPrisma.prisma = db
