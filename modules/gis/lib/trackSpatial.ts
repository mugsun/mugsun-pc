import type { TrackSpatialCell, TrackSpatialPoint } from '@/modules/trackSpatial'

export * from '@/modules/trackSpatial'

/** weight ?? count ?? 1；非正数 / NaN 回落 1 */
export function cellWeight(cell: Pick<TrackSpatialCell, 'weight' | 'count'>): number {
  const raw = cell.weight ?? cell.count ?? 1
  return Number.isFinite(raw) && raw > 0 ? Number(raw) : 1
}

/**
 * OpenLayers Heatmap 会把 weight 夹到 [0,1]，聚合格用相对最大值归一化。
 * maxRaw≤0 时返回 1（单点兜底）。
 */
export function normalizeHeatWeight(raw: number, maxRaw: number): number {
  if (!(maxRaw > 0) || !Number.isFinite(raw)) {
    return 1
  }
  const n = raw / maxRaw
  if (!Number.isFinite(n) || n <= 0) {
    return 0
  }
  return n > 1 ? 1 : n
}

export function maxCellWeight(cells: TrackSpatialCell[]): number {
  let max = 0
  for (const c of cells) {
    const w = cellWeight(c)
    if (w > max) {
      max = w
    }
  }
  return max
}

export function pointHasReplay(point: Pick<TrackSpatialPoint, 'sessionId'>): boolean {
  return Boolean(point.sessionId && String(point.sessionId).trim())
}

export function pointHasUser(point: Pick<TrackSpatialPoint, 'distinctId' | 'userId'>): boolean {
  if (point.distinctId && String(point.distinctId).trim()) {
    return true
  }
  return typeof point.userId === 'string'
    ? point.userId.trim().length > 0
    : Number.isFinite(point.userId)
}

/** 既不能回放也不能跳用户时点样式偏灰（纯视觉） */
export function pointDimmed(point: TrackSpatialPoint): boolean {
  return !pointHasReplay(point) && !pointHasUser(point)
}

export function formatBbox(minLon: number, minLat: number, maxLon: number, maxLat: number): string {
  return `${minLon},${minLat},${maxLon},${maxLat}`
}
