/** WGS84 longitude, latitude in degrees. Calculations use the IUGG mean Earth radius. */
type Position = readonly [number, number]
const R = 6371008.8
const rad = Math.PI / 180
const directions = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'] as const
export type CompassDirection = (typeof directions)[number]

function valid(point: Position): boolean {
  return Number.isFinite(point[0]) && Number.isFinite(point[1]) && Math.abs(point[1]) <= 90
}

export function calculateGeodesicLength(coords: readonly Position[]): number {
  let length = 0
  for (let i = 1; i < coords.length; i++) {
    const a = coords[i - 1]
    const b = coords[i]
    if (!valid(a) || !valid(b)) continue
    const dLat = (b[1] - a[1]) * rad
    const dLon = (b[0] - a[0]) * rad
    const h =
      Math.sin(dLat / 2) ** 2 +
      Math.cos(a[1] * rad) * Math.cos(b[1] * rad) * Math.sin(dLon / 2) ** 2
    length += 2 * R * Math.asin(Math.sqrt(Math.min(1, Math.max(0, h))))
  }
  return length
}

type Vector = [number, number, number]
function unit([lon, lat]: Position): Vector {
  const cos = Math.cos(lat * rad)
  return [cos * Math.cos(lon * rad), cos * Math.sin(lon * rad), Math.sin(lat * rad)]
}

function dot(a: Vector, b: Vector): number {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
}

// Signed solid angles of a triangle fan. Use edge differences for small survey plots.
// The closing edge is implicit. Reversing the ring only changes its sign.
export function calculateGeodesicArea(ring: readonly Position[]): number {
  if (ring.length < 3 || !ring.every(valid)) return 0
  const a = unit(ring[0])
  let b = unit(ring[1])
  let excess = 0
  for (let i = 2; i < ring.length; i++) {
    const c = unit(ring[i])
    const x = b[0] - a[0]
    const y = b[1] - a[1]
    const z = b[2] - a[2]
    const u = c[0] - a[0]
    const v = c[1] - a[1]
    const w = c[2] - a[2]
    const det = a[0] * (y * w - z * v) + a[1] * (z * u - x * w) + a[2] * (x * v - y * u)
    excess += 2 * Math.atan2(det, 1 + dot(a, b) + dot(b, c) + dot(c, a))
    b = c
  }
  const sphere = 4 * Math.PI
  const angle = Math.abs(excess) % sphere
  return Math.min(angle, sphere - angle) * R * R
}

const nonNegative = (n: number) => (Number.isFinite(n) && n > 0 ? n : 0)

export function formatGeodesicDistance(meters: number): string {
  const m = nonNegative(meters)
  return m < 1000 ? `${Number(m.toFixed(2))} m` : `${(m / 1000).toFixed(2)} km`
}

export function formatGeodesicArea(sqMeters: number): string {
  const a = nonNegative(sqMeters)
  if (a < 10000) return `${Number(a.toFixed(2))} m²`
  if (a < 1000000) return `${(a / 10000).toFixed(2)} ha`
  return `${(a / 1000000).toFixed(2)} km²`
}

export function calculateSegmentBearing(
  from: Position,
  to: Position
): { degrees: number; compass: CompassDirection } {
  if (!valid(from) || !valid(to) || (from[0] === to[0] && from[1] === to[1])) {
    return { degrees: 0, compass: 'N' }
  }
  const a = from[1] * rad
  const b = to[1] * rad
  const dl = (to[0] - from[0]) * rad
  const y = Math.sin(dl) * Math.cos(b)
  const x = Math.cos(a) * Math.sin(b) - Math.sin(a) * Math.cos(b) * Math.cos(dl)
  const degrees = (Math.atan2(y, x) / rad + 360) % 360
  return { degrees, compass: directions[Math.floor((degrees + 22.5) / 45) % 8] }
}

/** The cursor preview is never pushed here. A new vertex forks the redo branch. */
export function createVertexHistory<T>() {
  let vertices: T[] = []
  const future: T[] = []
  function reset(initial: readonly T[] = []) {
    vertices = initial.slice()
    future.length = 0
  }
  return {
    push(vertex: T) {
      vertices.push(vertex)
      future.length = 0
    },
    undo() {
      if (!vertices.length) return
      const vertex = vertices.pop()!
      future.push(vertex)
      return vertex
    },
    redo() {
      if (!future.length) return
      const vertex = future.pop()!
      vertices.push(vertex)
      return vertex
    },
    reset,
    clear: () => reset(),
    canUndo: () => vertices.length > 0,
    canRedo: () => future.length > 0,
    current: (): readonly T[] => vertices.slice(),
    size: () => vertices.length
  }
}

export interface SketchDraft {
  metrics?: SketchMetrics
  geometry: { type: string; coordinates: unknown }
  size: number
  canUndo: boolean
  canRedo: boolean
}

function positions(raw: unknown): Position[] {
  if (!Array.isArray(raw)) return []
  return raw.filter((p): p is Position => Array.isArray(p) && p.length >= 2 && valid([p[0], p[1]]))
}

interface SketchMetrics {
  length: number
  area: number
  bearing?: ReturnType<typeof calculateSegmentBearing>
}

export function measureSketchGeometry(geometry?: GeometryInput): SketchMetrics {
  let length = 0
  let area = 0
  let bearing: ReturnType<typeof calculateSegmentBearing> | undefined
  const line = (raw: unknown, ring = false) => {
    const points = positions(raw)
    const first = points[0]
    const last = points.at(-1)
    if (!last || points.length < 2) return
    if (ring && first[0] === last[0] && first[1] === last[1]) points.pop()
    length += calculateGeodesicLength(ring ? [...points, first] : points)
    for (let i = points.length - 1; i > 0; i--) {
      const a = points[i - 1]
      const b = points[i]
      if (a[0] !== b[0] || a[1] !== b[1]) {
        bearing = calculateSegmentBearing(a, b)
        break
      }
    }
  }
  const polygon = (raw: unknown) => {
    if (!Array.isArray(raw)) return
    let total = 0
    raw.forEach((path, i) => {
      total += (i ? -1 : 1) * calculateGeodesicArea(positions(path))
      line(path, true)
    })
    area += Math.max(0, total)
  }
  if (geometry?.type === 'GeometryCollection') {
    for (const child of geometry.geometries ?? []) {
      const part = measureSketchGeometry(child)
      length += part.length
      area += part.area
      if (part.bearing) bearing = part.bearing
    }
  }
  const coords = geometry?.coordinates
  if (geometry?.type === 'LineString') line(coords)
  if (geometry?.type === 'Polygon') polygon(coords)
  if (geometry?.type === 'MultiLineString' && Array.isArray(coords)) coords.forEach((p) => line(p))
  if (geometry?.type === 'MultiPolygon' && Array.isArray(coords)) coords.forEach(polygon)
  return { length, area, bearing }
}

interface GeometryInput {
  type: string
  coordinates?: unknown
  geometries?: readonly GeometryInput[]
}
interface FeatureInput {
  type: 'Feature'
  geometry: GeometryInput | null
  properties?: unknown
  id?: string | number
}
type SketchInput =
  GeometryInput | FeatureInput | { type: 'FeatureCollection'; features: readonly FeatureInput[] }
type SketchData = SketchInput | readonly (FeatureInput | GeometryInput)[]

function asGeoJson(data: SketchData): SketchInput {
  if (!Array.isArray(data)) return data as SketchInput
  return {
    type: 'FeatureCollection',
    features: data.map((item: FeatureInput | GeometryInput): FeatureInput =>
      'geometry' in item ? item : { type: 'Feature', geometry: item, properties: {} }
    )
  }
}

export function toSketchGeoJson(data: SketchData): string {
  return JSON.stringify(asGeoJson(data), null, 2)
}

function list(value: unknown): unknown[] {
  if (!Array.isArray(value)) throw new TypeError('Invalid coordinates')
  return value
}

function point(value: unknown): string {
  const p = list(value)
  if (p.length < 2 || !p.every(Number.isFinite)) throw new TypeError('Invalid position')
  return p.join(' ')
}

function group(items: string[]): string {
  return `(${items.join(', ')})`
}

function lineString(value: unknown): string {
  return group(list(value).map(point))
}

function polygonText(value: unknown): string {
  return group(
    list(value).map((ring) => {
      const points = list(ring).map(point)
      if (points.length && points[0] !== points.at(-1)) points.push(points[0])
      return group(points)
    })
  )
}

export function toSketchWkt(data: SketchData): string {
  const item = asGeoJson(data)
  if ('geometry' in item)
    return item.geometry ? toSketchWkt(item.geometry) : 'GEOMETRYCOLLECTION EMPTY'
  if ('features' in item) {
    if (item.features.length === 1) return toSketchWkt(item.features[0])
    return toSketchWkt({
      type: 'GeometryCollection',
      geometries: item.features.flatMap((f) => (f.geometry ? [f.geometry] : []))
    })
  }
  const type = item.type.toUpperCase()
  if (type === 'GEOMETRYCOLLECTION') {
    const parts = item.geometries?.map(toSketchWkt) ?? []
    return parts.length ? `${type} ${group(parts)}` : `${type} EMPTY`
  }
  const coords = list(item.coordinates)
  if (!coords.length) return `${type} EMPTY`
  switch (type) {
    case 'POINT':
      return `POINT (${point(coords)})`
    case 'LINESTRING':
      return `LINESTRING ${lineString(coords)}`
    case 'POLYGON':
      return `POLYGON ${polygonText(coords)}`
    case 'MULTIPOINT':
      return `MULTIPOINT ${group(coords.map((p) => group([point(p)])))}`
    case 'MULTILINESTRING':
      return `MULTILINESTRING ${group(coords.map(lineString))}`
    case 'MULTIPOLYGON':
      return `MULTIPOLYGON ${group(coords.map(polygonText))}`
    default:
      throw new TypeError('Unsupported geometry')
  }
}
