'use client'

import { memo, useEffect, useRef, useState } from 'react'
import dynamic from 'next/dynamic'

const PreviewStage = dynamic(() => import('@/components/editor/canvas/preview-stage'), { ssr: false })

interface DesignPreviewProps {
  page: import('@/lib/types').PageData
  width: number
  height: number
  /** Disable animation loop for static thumbnail strips */
  animated?: boolean
  /** Mount Konva Stage only when near viewport (cuts 40-slide memory by ~80%) */
  lazy?: boolean
}

/**
 * Client-safe thumbnail renderer for a design page.
 * Parent must provide a sized box (e.g. `aspect-[4/5]`).
 */
export const DesignPreview = memo(function DesignPreview({
  page,
  width,
  height,
  animated = true,
  lazy = false,
}: DesignPreviewProps) {
  const hostRef = useRef<HTMLDivElement>(null)
  const [inView, setInView] = useState(() => !lazy || typeof IntersectionObserver === 'undefined')

  useEffect(() => {
    if (!lazy || typeof IntersectionObserver === 'undefined') {
      setInView(true)
      return
    }
    const node = hostRef.current
    if (!node) return
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setInView(true)
          io.disconnect()
        }
      },
      { rootMargin: '160px' }
    )
    io.observe(node)
    return () => io.disconnect()
  }, [lazy])

  const bgColor = page.background.type === 'solid' ? page.background.color : '#FFFFFF'

  if (!lazy) {
    return <PreviewStage page={page} designWidth={width} designHeight={height} animated={animated} silent={!animated} />
  }

  return (
    <div ref={hostRef} className="w-full h-full" style={{ backgroundColor: bgColor }}>
      {inView ? (
        <PreviewStage page={page} designWidth={width} designHeight={height} animated={animated} silent={!animated} />
      ) : null}
    </div>
  )
})