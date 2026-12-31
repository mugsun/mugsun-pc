import { inspectGeoJson } from '../layer/geojsonInspect'

// 输入只保存标量和原始文本，快照不持有表单对象或图层对象的引用。
export interface AnalyzeInput {
  op: string
  sourceId: string
  otherId: string
  distance: number
  tolerance: number
  payload: string
}

export function createAnalyzeSnapshot(input: AnalyzeInput): Readonly<AnalyzeInput> {
  return Object.freeze({ ...input })
}

export function isAnalyzeSnapshotStale(
  snapshot: Readonly<AnalyzeInput> | null | undefined,
  current: AnalyzeInput
): boolean {
  return (
    !!snapshot &&
    (Object.keys(snapshot) as (keyof AnalyzeInput)[]).some(
      (key) => !Object.is(snapshot[key], current[key])
    )
  )
}

const record = (item: unknown): item is Record<string, unknown> =>
  !!item && typeof item === 'object' && !Array.isArray(item)

function asFeature(item: unknown): Record<string, unknown> {
  if (!record(item)) throw new TypeError('Invalid feature')
  const feature: Record<string, unknown> =
    item.type === 'Feature' ? item : { type: 'Feature', geometry: item }
  const properties = feature.properties ?? {}
  const geometry = feature.geometry
  if (!record(properties)) throw new TypeError('Invalid properties')
  if (
    geometry !== null &&
    (!record(geometry) ||
      geometry.type === 'Feature' ||
      geometry.type === 'FeatureCollection' ||
      !inspectGeoJson(geometry).valid)
  ) {
    throw new TypeError('Invalid geometry')
  }
  const id = feature.id
  return {
    type: 'Feature',
    properties,
    geometry,
    ...(typeof id === 'string' || (typeof id === 'number' && Number.isFinite(id)) ? { id } : {})
  }
}

export function serializeAnalyzeGeoJson(result: unknown): string {
  const metrics = record(result) && record(result.metrics) ? result.metrics : undefined
  const source = record(result) && 'collection' in result ? result.collection : result
  const data: unknown = typeof source === 'string' ? JSON.parse(source) : source
  let items: unknown[]
  if (Array.isArray(data)) items = data
  else if (
    record(data) &&
    Array.isArray(data.features) &&
    (data.type === 'FeatureCollection' || !data.type)
  )
    items = data.features
  else if (data == null || (data === result && metrics && record(data) && !data.type)) items = []
  else items = [data]
  const features = items.map(asFeature)
  // 面积、长度和空间谓词可能仅返回统计指标。
  if (!features.length && metrics)
    features.push({ type: 'Feature', geometry: null, properties: metrics })
  return JSON.stringify(
    { type: 'FeatureCollection', features, ...(metrics && { metrics }) },
    null,
    2
  )
}
