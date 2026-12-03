import { describe, expect, it } from 'vitest'
import { parsePptxToNaixte } from './pptx-importer'

/** Build a minimal Stored-method ZIP archive in memory for testing */
function buildStoredZip(files: Record<string, string>): Buffer {
  const localParts: Buffer[] = []
  const centralParts: Buffer[] = []
  let offset = 0

  for (const [name, content] of Object.entries(files)) {
    const nameBuf = Buffer.from(name, 'utf8')
    const dataBuf = Buffer.from(content, 'utf8')

    const local = Buffer.alloc(30)
    local.writeUInt32LE(0x04034b50, 0)
    local.writeUInt16LE(20, 4)
    local.writeUInt16LE(0, 8) // stored
    local.writeUInt32LE(dataBuf.length, 18)
    local.writeUInt32LE(dataBuf.length, 22)
    local.writeUInt16LE(nameBuf.length, 26)
    localParts.push(local, nameBuf, dataBuf)

    const central = Buffer.alloc(46)
    central.writeUInt32LE(0x02014b50, 0)
    central.writeUInt16LE(20, 4)
    central.writeUInt16LE(20, 6)
    central.writeUInt16LE(0, 10)
    central.writeUInt32LE(dataBuf.length, 20)
    central.writeUInt32LE(dataBuf.length, 24)
    central.writeUInt16LE(nameBuf.length, 28)
    central.writeUInt32LE(offset, 42)
    centralParts.push(central, nameBuf)

    offset += local.length + nameBuf.length + dataBuf.length
  }

  const cdBuf = Buffer.concat(centralParts)
  const eocd = Buffer.alloc(22)
  eocd.writeUInt32LE(0x06054b50, 0)
  eocd.writeUInt16LE(Object.keys(files).length, 8)
  eocd.writeUInt16LE(Object.keys(files).length, 10)
  eocd.writeUInt32LE(cdBuf.length, 12)
  eocd.writeUInt32LE(offset, 16)

  return Buffer.concat([...localParts, cdBuf, eocd])
}

describe('NAIXTE OOXML PPTX importer', () => {
  it('extracts slide dimensions, background, shape, text, and detected slots from a .pptx buffer', () => {
    const pptx = buildStoredZip({
      'ppt/presentation.xml': `<p:presentation><p:sldSz cx="12192000" cy="6858000"/></p:presentation>`,
      'ppt/slides/slide1.xml': `
        <p:sld>
          <p:cSld>
            <p:bg><p:bgPr><a:solidFill><a:srgbClr val="0F172A"/></a:solidFill></p:bgPr></p:bg>
            <p:spTree>
              <p:sp>
                <p:spPr>
                  <a:xfrm><a:off x="914400" y="914400"/><a:ext cx="6000000" cy="1200000"/></a:xfrm>
                  <a:prstGeom prst="roundRect"/>
                  <a:solidFill><a:srgbClr val="1E293B"/></a:solidFill>
                </p:spPr>
                <p:txBody>
                  <a:p>
                    <a:pPr algn="ctr"/>
                    <a:r><a:rPr sz="4400" b="1"><a:solidFill><a:srgbClr val="FFFFFF"/></a:solidFill></a:rPr><a:t>Laporan Q4</a:t></a:r>
                  </a:p>
                </p:txBody>
              </p:sp>
            </p:spTree>
          </p:cSld>
        </p:sld>
      `,
    })

    const res = parsePptxToNaixte(pptx)
    expect(res.width).toBe(1920)
    expect(res.height).toBe(1080)
    expect(res.summary.slides).toBe(1)
    expect(res.summary.shapes).toBe(1)
    expect(res.summary.texts).toBe(1)
    expect(res.detectedSlots[0]?.key).toBe('title')
    expect(res.pages[0].background).toEqual({ type: 'solid', color: '#0F172A' })
  })
})
