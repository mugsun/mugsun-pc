/** Preserve server properties and geometry. Rendering may drop or rename fields. */
export interface SpatialFeature {
  id?: string | number
  type?: string
  properties?: object | null
  geometry?: { type?: string; coordinates?: unknown; geometries?: unknown } | null
}

export function spatialFeatures(result: unknown): SpatialFeature[] {
  const rows: unknown = Array.isArray(result)
    ? result
    : result && typeof result === 'object' && 'features' in result
      ? result.features
      : undefined
  if (!Array.isArray(rows)) return []
  return rows.filter(
    (row): row is SpatialFeature => !!row && typeof row === 'object' && 'geometry' in row
  )
}

export function countGeometryTypes(features: readonly SpatialFeature[]): Record<string, number> {
  const counts = new Map<string, number>()
  for (const feature of features) {
    const type = feature.geometry?.type || '—'
    counts.set(type, (counts.get(type) ?? 0) + 1)
  }
  return Object.fromEntries(counts)
}

export function escapeCsvCell(value: unknown): string {
  let text = value == null ? '' : typeof value === 'object' ? JSON.stringify(value) : String(value)
  // Guard headers too. Some spreadsheet readers trim spaces or a BOM before evaluating.
  if (/^[\s\uFEFF]*[=+\-@\t\r\n]/.test(text)) text = "'" + text
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text
}

export function toSpatialCsv(features: readonly SpatialFeature[]): string {
  const keys = [...new Set(features.flatMap((f) => Object.keys(f.properties ?? {})))]
  const row = (values: unknown[]) => values.map(escapeCsvCell).join(',')
  const header = row(['id', 'geometryType', 'geometry', ...keys])
  const lines = features.map((feature) => {
    const props = (feature.properties ?? {}) as Record<string, unknown>
    return row([
      feature.id,
      feature.geometry?.type,
      feature.geometry,
      ...keys.map((key) => (Object.hasOwn(props, key) ? props[key] : ''))
    ])
  })
  return [header, ...lines].join('\r\n') + '\r\n'
}

export function toSpatialGeoJson(features: readonly SpatialFeature[]): string {
  return JSON.stringify(
    {
      type: 'FeatureCollection',
      features: features.map((feature) => ({
        ...feature,
        type: 'Feature',
        properties: feature.properties ?? null,
        geometry: feature.geometry ?? null
      }))
    },
    null,
    2
  )
}
