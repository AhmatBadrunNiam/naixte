import { NextRequest, NextResponse } from 'next/server'
import { withLogging } from '@/lib/observability'
import { handleNaixteMcpRequest, naixteMcpConfigured, naixteMcpRateLimit } from '@/naixte/mcp/server'
import { buildNaixteTools } from '@/naixte/mcp/tools'

export const runtime = 'nodejs'
export const maxDuration = 60

async function __naixte_post(req: NextRequest) {
  if (!naixteMcpRateLimit(req)) {
    return NextResponse.json(
      { jsonrpc: '2.0', id: null, error: { code: -32000, message: 'Rate limit reached — max 120 requests/minute.' } },
      { status: 429 }
    )
  }
  const outcome = await handleNaixteMcpRequest(req)
  if (outcome.status === 202) {
    return new NextResponse(null, { status: 202 })
  }
  return NextResponse.json(outcome.body, { status: outcome.status })
}

async function __naixte_method_not_allowed() {
  return NextResponse.json(
    { jsonrpc: '2.0', id: null, error: { code: -32000, message: 'NAIXTE MCP is stateless Streamable HTTP — use POST.' } },
    { status: 405, headers: { Allow: 'POST, OPTIONS' } }
  )
}

async function __naixte_options() {
  return NextResponse.json(
    {
      mcp: naixteMcpConfigured() ? 'enabled' : 'user-tokens',
      transport: 'streamable-http',
      endpoint: '/api/naixte/mcp',
      tools: buildNaixteTools().length,
      resources: 2,
      prompts: 2,
    },
    { status: 200, headers: { Allow: 'POST, OPTIONS' } }
  )
}

export const POST = withLogging('POST /api/naixte/mcp', __naixte_post)
export const GET = withLogging('GET /api/naixte/mcp', __naixte_method_not_allowed)
export const PUT = withLogging('PUT /api/naixte/mcp', __naixte_method_not_allowed)
export const DELETE = withLogging('DELETE /api/naixte/mcp', __naixte_method_not_allowed)
export const OPTIONS = withLogging('OPTIONS /api/naixte/mcp', __naixte_options)
