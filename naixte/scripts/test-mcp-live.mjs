#!/usr/bin/env node
/**
 * NAIXTE Live E2E Smoke Test
 * Tests: /api/health, MCP initialize, tools/list (9), resources/list & read (SKILL.md + active),
 * prompts/list & get, catalog_search, batch build, live target_design_id overwrite, outline, rollback, cleanup.
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const rootDir = path.resolve(__dirname, '../..')

const envText = fs.readFileSync(path.join(rootDir, '.env'), 'utf8')
const tokenMatch = envText.match(/^NAIXTE_MCP_TOKEN=(.+)$/m)
if (!tokenMatch) throw new Error('NAIXTE_MCP_TOKEN not found in .env')
const token = tokenMatch[1].trim()
const base = process.env.BASE_URL || 'http://localhost:3000'

async function rpc(method, params, id) {
  const res = await fetch(`${base}/api/naixte/mcp`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({ jsonrpc: '2.0', id, method, params }),
  })
  return { status: res.status, json: await res.json() }
}

async function main() {
  const healthRes = await fetch(`${base}/api/health`)
  const health = await healthRes.json()
  console.log('1. /api/health:', JSON.stringify({ status: healthRes.status, ok: health.ok, templates: health.templates }))
  if (!health.ok) throw new Error('Health check failed')

  const init = await rpc('initialize', { protocolVersion: '2025-03-26' }, 1)
  console.log('2. MCP initialize:', init.status, JSON.stringify(init.json.result?.capabilities))

  const list = await rpc('tools/list', {}, 2)
  const toolNames = list.json.result?.tools?.map((t) => t.name) ?? []
  console.log('3. MCP tools/list:', toolNames.length, 'tools ->', toolNames.join(', '))
  if (toolNames.length !== 15) throw new Error(`Expected 15 tools, got ${toolNames.length}`)

  const resList = await rpc('resources/list', {}, 3)
  const resUris = resList.json.result?.resources?.map((r) => r.uri) ?? []
  console.log('4. MCP resources/list:', resUris.join(', '))

  const skillRead = await rpc('resources/read', { uri: 'naixte://skill/operator' }, 4)
  const skillText = skillRead.json.result?.contents?.[0]?.text ?? ''
  console.log('5. MCP resources/read(skill):', skillText.length, 'chars')
  if (!skillText.includes('naixte-ppt-operator')) throw new Error('Skill resource missing expected header')

  const promptsList = await rpc('prompts/list', {}, 5)
  console.log('6. MCP prompts/list:', promptsList.json.result?.prompts?.map((p) => p.name).join(', '))

  const activeWs = await rpc('tools/call', { name: 'naixte_get_active_worksheet', arguments: {} }, 6)
  console.log('7. naixte_get_active_worksheet:', activeWs.json.result?.content?.[0]?.text?.slice(0, 140))

  const build = await rpc(
    'tools/call',
    {
      name: 'naixte_build_deck_batch',
      arguments: {
        title: '[Smoke Test] Live Worksheet Deck',
        brand_id: 'naixte-executive-dark',
        slides: [
          { template_code: 'PPT-COVER-01', kicker: 'LIVE TEST', title: 'Versi 1 Cover', subtitle: 'Initial', meta: '2026' },
          { template_code: 'PPT-KPI-01', title: 'KPI V1', kpis: [{ label: 'Omzet', value: 'Rp 10 M', delta: '+10%' }] },
        ],
      },
    },
    7
  )
  const buildData = JSON.parse(build.json.result.content[0].text)
  console.log('8. Created deck:', buildData.design_id, 'mode:', buildData.mode)

  // Live overwrite on same worksheet (target_design_id)
  const liveUpdate = await rpc(
    'tools/call',
    {
      name: 'naixte_build_deck_batch',
      arguments: {
        target_design_id: buildData.design_id,
        title: '[Smoke Test] Live Worksheet Deck V2',
        brand_id: 'naixte-boardroom-light',
        slides: [
          { template_code: 'PPT-COVER-01', kicker: 'LIVE V2', title: 'Versi 2 Updated Live', subtitle: 'Live SSE sync', meta: '2026' },
        ],
      },
    },
    8
  )
  const liveData = JSON.parse(liveUpdate.json.result.content[0].text)
  console.log('9. Live worksheet overwrite:', JSON.stringify({ mode: liveData.mode, slides: liveData.slides, rollback: liveData.rollback_version_id }))
  if (liveData.mode !== 'live_worksheet_updated') throw new Error('Expected live_worksheet_updated mode')

  // Rollback live back to V1
  const rb = await rpc(
    'tools/call',
    { name: 'naixte_rollback_deck', arguments: { design_id: buildData.design_id, version_id: liveData.rollback_version_id } },
    9
  )
  console.log('10. Rollback live:', rb.json.result.content[0].text)

  // Test naixte_retheme_deck + naixte_reflow_slide
  const rt = await rpc(
    'tools/call',
    { name: 'naixte_retheme_deck', arguments: { design_id: buildData.design_id, brand_id: 'presenton-momentum' } },
    12
  )
  const rtData = JSON.parse(rt.json.result.content[0].text)
  console.log('10b. naixte_retheme_deck:', JSON.stringify(rtData))
  if (!rtData.ok || rtData.brand_id !== 'presenton-momentum') throw new Error('naixte_retheme_deck failed')

  const rf = await rpc(
    'tools/call',
    { name: 'naixte_reflow_slide', arguments: { design_id: buildData.design_id, slide: 2, target_layout: 'waterfall_bridge' } },
    13
  )
  const rfData = JSON.parse(rf.json.result.content[0].text)
  console.log('10c. naixte_reflow_slide(waterfall_bridge):', JSON.stringify(rfData))
  if (!rfData.ok || rfData.target_layout !== 'waterfall_bridge') throw new Error('naixte_reflow_slide failed')

  // Test Brand Guard + Deck Approval workflow
  const bg = await rpc(
    'tools/call',
    { name: 'naixte_brand_guard', arguments: { design_id: buildData.design_id, brand_id: 'presenton-momentum', set_lock: true } },
    14
  )
  const bgData = JSON.parse(bg.json.result.content[0].text)
  console.log('10d. naixte_brand_guard:', JSON.stringify({ ok: bgData.ok, score: bgData.audit?.score, locked: bgData.brand_locked }))
  if (!bgData.ok || !bgData.brand_locked) throw new Error('naixte_brand_guard failed')

  const ap = await rpc(
    'tools/call',
    { name: 'naixte_deck_approval', arguments: { design_id: buildData.design_id, status: 'approved', note: 'BOD OK' } },
    15
  )
  const apData = JSON.parse(ap.json.result.content[0].text)
  console.log('10e. naixte_deck_approval:', JSON.stringify(apData))
  if (!apData.ok || apData.approval_status !== 'approved') throw new Error('naixte_deck_approval failed')

  // Clean up test design
  await fetch(`${base}/api/designs/${buildData.design_id}?permanent=1`, { method: 'DELETE' })
  console.log('11. Cleaned up batch test:', buildData.design_id)

  // Test naixte_save_asset + naixte_compose_freeform with background pattern
  const saveAsset = await rpc(
    'tools/call',
    {
      name: 'naixte_save_asset',
      arguments: {
        title: '[Smoke Test] Badge Icon',
        asset_type: 'icon',
        tags: ['smoke-test', 'badge'],
        svg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><circle cx="50" cy="50" r="45" fill="#FCD95B"/></svg>',
      },
    },
    10
  )
  const assetData = JSON.parse(saveAsset.json.result.content[0].text)
  console.log('12. naixte_save_asset:', JSON.stringify(assetData))
  if (!assetData.ok || !assetData.asset_id) throw new Error('naixte_save_asset failed')

  const freeform = await rpc(
    'tools/call',
    {
      name: 'naixte_compose_freeform',
      arguments: {
        title: '[Smoke Test] Freeform Poster',
        width: 1080,
        height: 1440,
        background: '#FAF9F6',
        pattern: { kind: 'grid', color: '#E5E7EB', spacing: 120 },
        elements: [
          { type: 'star', x: 560, y: 740, width: 320, height: 320, fill: '#312C0E', numPoints: 16, innerRatio: 0.84 },
          { type: 'text', x: 100, y: 120, width: 880, height: 140, text: 'Promo Test', fontSize: 96, bold: true, fill: '#4A2C16', align: 'center' },
          { type: 'image', x: 340, y: 400, width: 400, height: 400, asset_id: assetData.asset_id },
        ],
      },
    },
    11
  )
  const freeData = JSON.parse(freeform.json.result.content[0].text)
  console.log('13. naixte_compose_freeform:', JSON.stringify(freeData))
  if (!freeData.ok || !freeData.design_id) throw new Error('naixte_compose_freeform failed')

  await fetch(`${base}/api/designs/${freeData.design_id}?permanent=1`, { method: 'DELETE' })
  console.log('14. Cleaned up freeform test:', freeData.design_id)
}

main().catch((err) => {
  console.error('SMOKE TEST FAILED:', err)
  process.exit(1)
})
