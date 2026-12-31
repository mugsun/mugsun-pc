function validPoint(value: unknown): value is [number, number] {
  return (
    Array.isArray(value) &&
    value.length >= 2 &&
    Number.isFinite(value[0]) &&
    Number.isFinite(value[1]) &&
    Math.abs(value[0]) <= 180 &&
    Math.abs(value[1]) <= 90
  )
}

const digits = (precision: number, fallback: number) =>
  Number.isFinite(precision) ? Math.min(12, Math.max(0, Math.trunc(precision))) : fallback

export function formatWgs84(value: unknown, precision = 6): string {
  if (!validPoint(value)) return ''
  const places = digits(precision, 6)
  const decimal = (n: number) => {
    const text = n.toFixed(places)
    return Number(text) === 0 ? (0).toFixed(places) : text
  }
  return decimal(value[0]) + ', ' + decimal(value[1])
}

export function formatDms(value: unknown, precision = 2): string {
  if (!validPoint(value)) return ''
  const places = Math.min(8, digits(precision, 2))
  const unit = 10 ** places
  function component(n: number, positive: string, negative: string) {
    const ticks = Math.round(Math.abs(n) * 3600 * unit)
    const degrees = Math.floor(ticks / (3600 * unit))
    const minutes = Math.floor(ticks / (60 * unit)) % 60
    const seconds = ((ticks % (60 * unit)) / unit).toFixed(places)
    return `${degrees}°${String(minutes).padStart(2, '0')}′${seconds.padStart(places ? places + 3 : 2, '0')}″${n < 0 ? negative : positive}`
  }
  return component(value[0], 'E', 'W') + ', ' + component(value[1], 'N', 'S')
}

export function coordinateClipboardText(value: unknown, precision = 6): string {
  return formatWgs84(value, precision)
}

// 卡片只允许复制实际存储的中心点，解析失败时不能回退到默认地图中心。
export function sceneCenterText(raw?: string | null): string {
  if (!raw) return ''
  try {
    const scene = JSON.parse(raw) as {
      viewMode?: string
      view2d?: { center?: unknown }
      view3d?: { lon?: unknown; lat?: unknown }
    }
    return coordinateClipboardText(
      scene.viewMode === '3d' ? [scene.view3d?.lon, scene.view3d?.lat] : scene.view2d?.center
    )
  } catch {
    return ''
  }
}
