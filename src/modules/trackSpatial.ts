/** Track 和 GIS 共享的空间数据契约，不依赖任何可选模块。 */
export interface TrackSpatialCell {
  lon: number
  lat: number
  count?: number
  weight?: number
}

export interface TrackSpatialPoint {
  lon: number
  lat: number
  eventName?: string
  ts?: number
  urlPath?: string
  eventId?: string
  sessionId?: string
  distinctId?: string
  /** 字符串 ID 必须保留原始精度，兼容旧数字载荷。 */
  userId?: string | number | null
  converted?: boolean
}

export interface TrackSpatialViewport {
  /** minLon,minLat,maxLon,maxLat（EPSG:4326） */
  bbox: string
  zoom: number
}

export interface SpatialMapProps {
  mode: 'agg' | 'points'
  cells?: TrackSpatialCell[]
  points?: TrackSpatialPoint[]
  truncated?: boolean
}

export interface SpatialMapEvents {
  'update:viewport': [TrackSpatialViewport]
  'select-point': [TrackSpatialPoint]
}

export interface HeatMapProps {
  points: Pick<TrackSpatialPoint, 'lon' | 'lat' | 'eventName' | 'ts' | 'urlPath'>[]
}

export function isFiniteLonLat(lon: unknown, lat: unknown): boolean {
  return Number.isFinite(lon) && Number.isFinite(lat)
}

/** 丢掉非法坐标；cells 空数组原样返回 */
export function filterValidCells(cells: TrackSpatialCell[] | undefined | null): TrackSpatialCell[] {
  if (!cells?.length) {
    return []
  }
  return cells.filter((c) => isFiniteLonLat(c.lon, c.lat))
}

export function filterValidPoints(
  points: TrackSpatialPoint[] | undefined | null
): TrackSpatialPoint[] {
  if (!points?.length) {
    return []
  }
  return points.filter((p) => isFiniteLonLat(p.lon, p.lat))
}
