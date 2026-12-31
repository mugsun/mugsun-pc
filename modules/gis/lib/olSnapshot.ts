import type OlMap from 'ol/Map'

/** 把当前视口所有 canvas 合成 PNG，供下载或剪贴板。 */
export function snapshotOlMap(map: OlMap, signal?: AbortSignal): Promise<string> {
  return new Promise((resolve, reject) => {
    function cancel() {
      map.un('rendercomplete', capture)
      reject(new DOMException('Aborted', 'AbortError'))
    }
    function capture() {
      signal?.removeEventListener('abort', cancel)
      try {
        // 审计 96：鹰眼控件（.ol-overviewmap）内嵌一张小地图 canvas，合成时会叠到左上角
        // ——只画视口主画布，控件画布不进导出图。
        const canvases = Array.from(map.getViewport()?.querySelectorAll('canvas') ?? []).filter(
          (item) => !item.closest('.ol-overviewmap')
        )
        if (!canvases.length) {
          reject(new Error('empty'))
          return
        }
        const first = canvases[0]
        if (!first) {
          reject(new Error('empty'))
          return
        }
        const out = document.createElement('canvas')
        out.width = first.width
        out.height = first.height
        const ctx = out.getContext('2d')
        if (!ctx) {
          reject(new Error('empty'))
          return
        }
        canvases.forEach((item) => {
          const opacity = Number.parseFloat(getComputedStyle(item).opacity || '1')
          ctx.globalAlpha = Number.isFinite(opacity) ? opacity : 1
          ctx.drawImage(item, 0, 0)
        })
        resolve(out.toDataURL('image/png'))
      } catch (err) {
        reject(err)
      }
    }
    if (signal?.aborted) {
      cancel()
      return
    }
    signal?.addEventListener('abort', cancel, { once: true })
    map.once('rendercomplete', capture)
    try {
      map.renderSync()
    } catch (error) {
      signal?.removeEventListener('abort', cancel)
      map.un('rendercomplete', capture)
      reject(error)
    }
  })
}

export function downloadGisText(text: string, name: string, type: string): void {
  const url = URL.createObjectURL(new Blob([text], { type: `${type};charset=utf-8` }))
  try {
    downloadDataUrl(url, name)
  } finally {
    URL.revokeObjectURL(url)
  }
}

export function downloadDataUrl(dataUrl: string, name: string): void {
  const link = document.createElement('a')
  link.href = dataUrl
  link.download = name
  link.click()
}
