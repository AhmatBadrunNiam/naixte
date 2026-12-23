import crypto from 'node:crypto'
import type { NextRequest } from 'next/server'
import { authenticateApiKey } from '@/lib/auth/api-key'
import { rateLimit } from '@/lib/ai/provider'
import { db } from '@/lib/db'
import { buildNaixteOperatorSkill } from './skill-doc'
import { buildNaixteTools, getActiveWorksheetForAuth, NAIXTE_MCP_VERSION, type NaixteMcpAuth } from './tools'

const SUPPORTED_VERSIONS = ['2025-03-26', '2024-11-05', '2025-06-18']
const DEFAULT_VERSION = '2025-03-26'

interface JsonRpcRequest {
  jsonrpc?: '2.0'
  id?: string | number | null
  method?: string
  params?: Record<string, unknown>
}

interface JsonRpcResponse {
  jsonrpc: '2.0'
  id: string | number | null
  result?: unknown
  error?: { code: number; message: string; data?: unknown }
}

function tokenMatches(expected: string, provided: string): boolean {
  if (!expected || !provided) return false
  const a = Buffer.from(expected)
  const b = Buffer.from(provided)
  if (a.length !== b.length) {
    crypto.timingSafeEqual(a, Buffer.alloc(a.length))
    return false
  }
  return crypto.timingSafeEqual(a, b)
}

function operatorToken(): string {
  return process.env.NAIXTE_MCP_TOKEN || ''
}

export function naixteMcpConfigured(): boolean {
  return Boolean(operatorToken())
}

export function naixteMcpRateLimit(req: NextRequest): boolean {
  return rateLimit('naixte-mcp', req, 120, 60).ok
}

const MAX_MCP_BODY_BYTES = 12_000_000

class BodyTooLargeError extends Error {
  constructor(limit: number) {
    super(`Request body exceeds ${Math.round(limit / 1_000_000)} MB limit`)
  }
}

async function readBodyCapped(req: NextRequest, limit: number): Promise<{ raw: string; bytes: number }> {
  const cl = Number(req.headers.get('content-length'))
  if (Number.isFinite(cl) && cl > limit) throw new BodyTooLargeError(limit)
  if (!req.body) return { raw: '', bytes: 0 }
  const reader = req.body.getReader()
  const chunks: Uint8Array[] = []
  let total = 0
  try {
    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      if (!value) continue
      total += value.byteLength
      if (total > limit) {
        await reader.cancel().catch(() => {})
        throw new BodyTooLargeError(limit)
      }
      chunks.push(value)
    }
  } finally {
    reader.releaseLock()
  }
  const merged = Buffer.concat(chunks)
  return { raw: merged.toString('utf8'), bytes: total }
}

/** DNS-rebinding guard for cross-origin browser requests. */
function originGuard(req: NextRequest): JsonRpcResponse | null {
  const origin = req.headers.get('origin')
  if (!origin) return null
  try {
    const originHost = new URL(origin).host
    const rawHost = req.headers.get('x-forwarded-host') ?? req.headers.get('host') ?? ''
    const host = rawHost.split(',')[0].trim()
    if (originHost && host && originHost !== host) {
      return {
        jsonrpc: '2.0',
        id: null,
        error: { code: -32600, message: 'Cross-origin requests are not accepted by the NAIXTE MCP endpoint.' },
      }
    }
    return null
  } catch {
    return {
      jsonrpc: '2.0',
      id: null,
      error: { code: -32600, message: 'Invalid Origin header.' },
    }
  }
}

async function resolveAuth(
  req: NextRequest
): Promise<{ ok: true; auth: NaixteMcpAuth } | { ok: false; status: number; body: JsonRpcResponse }> {
  const guard = originGuard(req)
  if (guard) return { ok: false, status: 403, body: guard }

  const header = req.headers.get('authorization') ?? ''
  const bearerMatch = /^Bearer\s+(.+)$/i.exec(header.trim())
  const bearer = bearerMatch ? bearerMatch[1].trim() : ''
  const expected = operatorToken()

  if (expected && tokenMatches(expected, bearer)) {
    return { ok: true, auth: { kind: 'operator', userId: null } }
  }

  if (bearer.startsWith('cvx_')) {
    const res = await authenticateApiKey(req, db)
    if (!res) {
      return {
        ok: false,
        status: 401,
        body: { jsonrpc: '2.0', id: null, error: { code: -32001, message: 'Unauthorized: missing API key' } },
      }
    }
    if (!res.ok) {
      return {
        ok: false,
        status: res.status,
        body: { jsonrpc: '2.0', id: null, error: { code: -32001, message: res.message } },
      }
    }
    if (!res.user.scopes.includes('mcp')) {
      return {
        ok: false,
        status: 403,
        body: {
          jsonrpc: '2.0',
          id: null,
          error: { code: -32001, message: 'API key lacks the "mcp" scope. Create a key with "mcp" scope in the MCP Connector panel.' },
        },
      }
    }
    return { ok: true, auth: { kind: 'user', userId: res.user.id, username: res.user.username } }
  }

  if (!expected && !bearer) {
    return {
      ok: false,
      status: 401,
      body: {
        jsonrpc: '2.0',
        id: null,
        error: {
          code: -32001,
          message: 'Unauthorized: NAIXTE MCP requires NAIXTE_MCP_TOKEN or a personal cvx_ API key with "mcp" scope.',
        },
      },
    }
  }

  return {
    ok: false,
    status: 401,
    body: { jsonrpc: '2.0', id: null, error: { code: -32001, message: 'Unauthorized: invalid Bearer token' } },
  }
}

function requestEndpointUrl(req: NextRequest): string {
  const rawProto = (req.headers.get('x-forwarded-proto') || 'http').split(',')[0].trim().toLowerCase()
  const proto = rawProto === 'https' ? 'https' : 'http'
  const rawHost = (req.headers.get('x-forwarded-host') || req.headers.get('host') || 'localhost:3000').split(',')[0].trim()
  const host = /^[a-zA-Z0-9.:-]+$/.test(rawHost) ? rawHost : 'localhost:3000'
  return `${proto}://${host}/api/naixte/mcp`
}

export async function handleNaixteMcpRequest(req: NextRequest): Promise<{ status: number; body?: JsonRpcResponse }> {
  const authRes = await resolveAuth(req)
  if (!authRes.ok) {
    return { status: authRes.status, body: authRes.body }
  }

  const MEDIA_TOOLS = new Set([
    'naixte_upload_media',
    'naixte_image_process',
    'naixte_image_edit',
    'naixte_import_pdf',
  ])

  let payload: JsonRpcRequest
  let rawBytes = 0
  try {
    const { raw, bytes } = await readBodyCapped(req, MAX_MCP_BODY_BYTES)
    rawBytes = bytes
    payload = JSON.parse(raw) as JsonRpcRequest
  } catch (err) {
    if (err instanceof BodyTooLargeError) {
      return {
        status: 413,
        body: {
          jsonrpc: '2.0',
          id: null,
          error: {
            code: -32002,
            message: err.message,
          },
        },
      }
    }
    return {
      status: 400,
      body: { jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error: invalid JSON' } },
    }
  }

  const toolName =
    payload && payload.method === 'tools/call' && typeof payload.params?.name === 'string'
      ? payload.params.name
      : ''
  if (!MEDIA_TOOLS.has(toolName) && rawBytes > 2_000_000) {
    return {
      status: 413,
      body: {
        jsonrpc: '2.0',
        id: payload?.id ?? null,
        error: {
          code: -32002,
          message: 'Request body exceeds 2 MB limit',
        },
      },
    }
  }

  if (!payload || typeof payload !== 'object' || payload.jsonrpc !== '2.0' || typeof payload.method !== 'string') {
    return {
      status: 400,
      body: { jsonrpc: '2.0', id: payload?.id ?? null, error: { code: -32600, message: 'Invalid JSON-RPC 2.0 request' } },
    }
  }

  const id = payload.id ?? null
  const isNotification = payload.id === undefined
  const endpointUrl = requestEndpointUrl(req)

  if (payload.method === 'notifications/initialized' || payload.method.startsWith('notifications/')) {
    return { status: 202 }
  }

  if (payload.method === 'initialize') {
    const requested = typeof payload.params?.protocolVersion === 'string' ? payload.params.protocolVersion : DEFAULT_VERSION
    const protocolVersion = SUPPORTED_VERSIONS.includes(requested) ? requested : DEFAULT_VERSION
    return {
      status: 200,
      body: {
        jsonrpc: '2.0',
        id,
        result: {
          protocolVersion,
          capabilities: {
            tools: { listChanged: false },
            resources: { subscribe: false, listChanged: false },
            prompts: { listChanged: false },
          },
          serverInfo: {
            name: 'naixte-ppt-mcp',
            version: NAIXTE_MCP_VERSION,
          },
          instructions:
            'NAIXTE Live PPT & Design MCP v2. Read resource naixte://skill/operator for full operating instructions. Call naixte_get_active_worksheet to inspect the user open browser canvas, naixte_catalog_search to find templates/brands/assets, and naixte_build_deck_batch (optionally with target_design_id for live canvas overwrite) or naixte_patch_slides to update slides live.',
        },
      },
    }
  }

  if (payload.method === 'ping') {
    return { status: 200, body: { jsonrpc: '2.0', id, result: {} } }
  }

  // ── MCP Resources (Built-in Skill + Live Active Worksheet Context) ──
  if (payload.method === 'resources/list') {
    return {
      status: 200,
      body: {
        jsonrpc: '2.0',
        id,
        result: {
          resources: [
            {
              uri: 'naixte://skill/operator',
              name: 'NAIXTE PPT Operator Skill (SKILL.md)',
              description: 'Complete operating rules, token-saving patterns, layout specs, and formatting standards for NAIXTE.',
              mimeType: 'text/markdown',
            },
            {
              uri: 'naixte://workspace/active',
              name: 'Active Browser Worksheet Context',
              description: 'Live JSON pointer to the deck currently open in the user browser canvas.',
              mimeType: 'application/json',
            },
          ],
        },
      },
    }
  }

  if (payload.method === 'resources/read') {
    const uri = typeof payload.params?.uri === 'string' ? payload.params.uri : ''
    if (uri === 'naixte://skill/operator') {
      return {
        status: 200,
        body: {
          jsonrpc: '2.0',
          id,
          result: {
            contents: [
              {
                uri,
                mimeType: 'text/markdown',
                text: buildNaixteOperatorSkill(endpointUrl),
              },
            ],
          },
        },
      }
    }
    if (uri === 'naixte://workspace/active') {
      const active = await getActiveWorksheetForAuth(authRes.auth)
      return {
        status: 200,
        body: {
          jsonrpc: '2.0',
          id,
          result: {
            contents: [
              {
                uri,
                mimeType: 'application/json',
                text: JSON.stringify(
                  active
                    ? {
                        active: true,
                        design_id: active.design_id,
                        title: active.design_title,
                        slide_count: active.slide_count,
                        updated_at: active.updated_at,
                      }
                    : { active: false }
                ),
              },
            ],
          },
        },
      }
    }
    return {
      status: 200,
      body: { jsonrpc: '2.0', id, error: { code: -32602, message: `Unknown resource URI: ${uri}` } },
    }
  }

  // ── MCP Prompts (1-click operational workflows inside AI Harnesses) ──
  if (payload.method === 'prompts/list') {
    return {
      status: 200,
      body: {
        jsonrpc: '2.0',
        id,
        result: {
          prompts: [
            {
              name: 'naixte_create_ppt',
              description: 'Create a complete executive PPT directly on NAIXTE live canvas from a topic or brief.',
              arguments: [
                { name: 'topic', description: 'Presentation topic or business brief', required: true },
                { name: 'brand_id', description: 'Optional brand ID (e.g. naixte-executive-dark)', required: false },
              ],
            },
            {
              name: 'naixte_edit_active_worksheet',
              description: 'Inspect and edit the PPT currently open on the user browser canvas in real time.',
              arguments: [{ name: 'instruction', description: 'Requested edits to apply', required: true }],
            },
          ],
        },
      },
    }
  }

  if (payload.method === 'prompts/get') {
    const name = typeof payload.params?.name === 'string' ? payload.params.name : ''
    const pArgs = (payload.params?.arguments as Record<string, string>) ?? {}
    if (name === 'naixte_create_ppt') {
      return {
        status: 200,
        body: {
          jsonrpc: '2.0',
          id,
          result: {
            description: 'Build an executive PPT deck directly on NAIXTE',
            messages: [
              {
                role: 'user',
                content: {
                  type: 'text',
                  text: `Follow NAIXTE PPT Operator rules:\n1) Call naixte_get_active_worksheet to see if the user has an open worksheet to fill, and naixte_catalog_search to pick the right brand & templates.\n2) Call naixte_build_deck_batch once to generate a clean, spacious deck for: "${pArgs.topic || 'Executive Presentation'}"${pArgs.brand_id ? ` using brand "${pArgs.brand_id}"` : ''}.\n3) Keep Rupiah units explicit (.000 / JT / M / T) and report the live canvas URL + rollback version ID.`,
                },
              },
            ],
          },
        },
      }
    }
    if (name === 'naixte_edit_active_worksheet') {
      return {
        status: 200,
        body: {
          jsonrpc: '2.0',
          id,
          result: {
            description: 'Edit the currently open NAIXTE worksheet live',
            messages: [
              {
                role: 'user',
                content: {
                  type: 'text',
                  text: `1) Call naixte_get_active_worksheet to get the active design_id and slide outline.\n2) Apply the user instruction via naixte_patch_slides (or naixte_build_deck_batch with target_design_id for full redesign): "${pArgs.instruction || ''}".\n3) Report what changed and share the rollback_version_id.`,
                },
              },
            ],
          },
        },
      }
    }
    return {
      status: 200,
      body: { jsonrpc: '2.0', id, error: { code: -32602, message: `Unknown prompt: ${name}` } },
    }
  }

  const tools = buildNaixteTools()

  if (payload.method === 'tools/list') {
    return {
      status: 200,
      body: {
        jsonrpc: '2.0',
        id,
        result: {
          tools: tools.map((t) => ({
            name: t.name,
            description: t.description,
            inputSchema: t.inputSchema,
          })),
        },
      },
    }
  }

  if (payload.method === 'tools/call') {
    const name = typeof payload.params?.name === 'string' ? payload.params.name : ''
    const tool = tools.find((t) => t.name === name)
    if (!tool) {
      return {
        status: 200,
        body: { jsonrpc: '2.0', id, error: { code: -32601, message: `Unknown tool: ${name}` } },
      }
    }
    const rawArgs = payload.params?.arguments
    if (rawArgs !== undefined && (typeof rawArgs !== 'object' || rawArgs === null || Array.isArray(rawArgs))) {
      return {
        status: 200,
        body: { jsonrpc: '2.0', id, error: { code: -32602, message: 'Invalid params: arguments must be a JSON object' } },
      }
    }
    const args = (rawArgs as Record<string, unknown>) ?? {}
    try {
      const result = await tool.handler(args, authRes.auth)
      if (isNotification) return { status: 202 }
      return { status: 200, body: { jsonrpc: '2.0', id, result } }
    } catch (err) {
      console.error(`[naixte-mcp] tool ${name} failed`, err)
      return {
        status: 200,
        body: {
          jsonrpc: '2.0',
          id,
          result: {
            isError: true,
            content: [{ type: 'text', text: err instanceof Error ? err.message : 'Internal tool error' }],
          },
        },
      }
    }
  }

  return {
    status: 200,
    body: { jsonrpc: '2.0', id, error: { code: -32601, message: `Method not found: ${payload.method}` } },
  }
}
