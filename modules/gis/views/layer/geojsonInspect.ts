type Issue =
  | 'json'
  | 'structure'
  | 'empty'
  | 'coordinates'
  | 'range'
  | 'ring'
  | 'depth'
  | 'largeFile'
  | 'vertices'
type Notice = 'crs' | 'manyFeatures'
type Bounds = [number, number, number, number]

export const MAX_GEOJSON_BYTES = 10 * 1024 * 1024
export const MAX_GEOJSON_VERTICES = 200_000

export interface GeoJsonReport {
  valid: boolean
  featureCount: number
  geometryTypes: Record<string, number>
  bbox: Bounds | null
  errors: Issue[]
  warnings: Notice[]
  data?: unknown
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === 'object' && !Array.isArray(value)

export function inspectGeoJson(input: unknown, byteLength?: number): GeoJsonReport {
  const errors = new Set<Issue>()
  const warnings = new Set<Notice>()
  const geometryTypes: Record<string, number> = {}
  let featureCount = 0
  let bbox: Bounds | null = null
  let data = input
  let vertexCount = 0
  let aborted = false
  const largeFile =
    (byteLength ?? 0) > MAX_GEOJSON_BYTES ||
    (typeof input === 'string' &&
      (input.length > MAX_GEOJSON_BYTES ||
        (input.length > MAX_GEOJSON_BYTES / 3 &&
          new TextEncoder().encode(input).byteLength > MAX_GEOJSON_BYTES)))

  function position(coords: unknown) {
    if (aborted) return
    if (!Array.isArray(coords) || coords.length < 2) {
      errors.add('coordinates')
      return
    }
    vertexCount++
    if (vertexCount > MAX_GEOJSON_VERTICES) {
      errors.add('vertices')
      aborted = true
      return
    }
    for (const component of coords) {
      if (!Number.isFinite(component)) {
        errors.add('coordinates')
        return
      }
    }
    const [x, y] = coords
    if (Math.abs(x) > 180 || Math.abs(y) > 90) {
      errors.add('range')
      return
    }
    if (!bbox) bbox = [x, y, x, y]
    else {
      bbox[0] = Math.min(bbox[0], x)
      bbox[1] = Math.min(bbox[1], y)
      bbox[2] = Math.max(bbox[2], x)
      bbox[3] = Math.max(bbox[3], y)
    }
  }

  function group(items: unknown, each: (item: unknown) => void, min = 1) {
    if (aborted) return
    if (!Array.isArray(items) || items.length < min) {
      errors.add('structure')
      return
    }
    for (const item of items) {
      each(item)
      if (aborted) return
    }
  }

  function line(coords: unknown) {
    group(coords, position, 2)
  }

  function polygon(rings: unknown) {
    if (aborted) return
    group(rings, (ring) => {
      if (aborted) return
      if (!Array.isArray(ring) || ring.length < 4) {
        errors.add('ring')
        return
      }
      const first: unknown = ring[0]
      const last: unknown = ring.at(-1)
      if (
        !Array.isArray(first) ||
        !Array.isArray(last) ||
        first.length !== last.length ||
        first.some((value, i) => value !== last[i])
      )
        errors.add('ring')
      group(ring, position)
    })
  }

  function geometry(value: unknown, depth = 0): void {
    if (aborted) return
    if (depth > 32) {
      errors.add('depth')
      return
    }
    if (!isRecord(value)) {
      errors.add('structure')
      return
    }
    if ('crs' in value) warnings.add('crs')
    const coords = value.coordinates
    switch (value.type) {
      case 'Point':
        position(coords)
        break
      case 'MultiPoint':
        group(coords, position)
        break
      case 'LineString':
        line(coords)
        break
      case 'MultiLineString':
        group(coords, line)
        break
      case 'Polygon':
        polygon(coords)
        break
      case 'MultiPolygon':
        group(coords, polygon)
        break
      case 'GeometryCollection':
        group(value.geometries, (item) => geometry(item, depth + 1))
        break
      default:
        errors.add('structure')
        return
    }
    geometryTypes[value.type] = (geometryTypes[value.type] ?? 0) + 1
  }

  function feature(value: unknown) {
    if (aborted) return
    if (
      !isRecord(value) ||
      value.type !== 'Feature' ||
      (value.properties != null && !isRecord(value.properties))
    ) {
      errors.add('structure')
      return
    }
    if ('crs' in value) warnings.add('crs')
    geometry(value.geometry)
  }

  if (largeFile && typeof input === 'string') errors.add('largeFile')
  else if (typeof input === 'string') {
    try {
      data = JSON.parse(input.trim())
    } catch {
      errors.add('json')
    }
  }
  if (!errors.size) {
    if (!isRecord(data)) errors.add('structure')
    else if (data.type === 'FeatureCollection') {
      if ('crs' in data) warnings.add('crs')
      if (!Array.isArray(data.features)) errors.add('structure')
      else {
        featureCount = data.features.length
        if (!featureCount) errors.add('empty')
        if (featureCount > 5000) warnings.add('manyFeatures')
        for (const item of data.features) {
          feature(item)
          if (aborted) break
        }
      }
    } else {
      featureCount = 1
      if (data.type === 'Feature') feature(data)
      else geometry(data)
    }
  }

  if (largeFile) errors.add('largeFile')
  return {
    valid: !errors.size,
    featureCount,
    geometryTypes,
    bbox,
    errors: [...errors],
    warnings: [...warnings],
    data: errors.size ? undefined : data
  }
}

// 仅让明确的原文格式走既有解析接口，损坏的 JSON 不能回落到原文通道。
export function needsGeoJsonInspection(raw: string): boolean {
  const text = raw.trim()
  if (!text) return false
  if (
    text.startsWith('{') ||
    text.startsWith('[') ||
    /^"(?:type|coordinates|features|geometry)"\s*:/.test(text)
  )
    return true
  if (
    /^(?:<|(?:SRID=\d+;\s*)?(?:MULTI)?(?:POINT|LINESTRING|POLYGON|GEOMETRYCOLLECTION)\b)/i.test(
      text
    )
  )
    return false
  if (/^[^\r\n]*[{}]/.test(text)) return true
  return !/^[^\r\n]*[,;\t]/.test(text)
}
