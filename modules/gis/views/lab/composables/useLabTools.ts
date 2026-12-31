import { onScopeDispose, ref, watch, type Ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { ElMessage } from 'element-plus'
import { fetchGisAnalyze, fetchGisLayerIngestText } from '../../../api'
import type { LabMapBag } from '@/gis/labBoot'
import { collectionToSketch } from '@/gis/olOverlay'
import { parseRasterSpec } from '@/gis/raster'
import { useRuntimePalette } from '@/utils/ui/runtimePalette'

/** 空间运算示例暴露的算子：缓冲另有独立示例，这里不重复 */
const OPS_DEMO = [
  'intersects',
  'contains',
  'union',
  'difference',
  'convexHull',
  'centroid',
  'simplify',
  'bbox',
  'area',
  'length',
  'distance'
] as const

export function useLabTools(
  getMap: () => LabMapBag | undefined,
  title: () => string,
  payload: Ref<unknown>,
  lines: Ref<string[]>
) {
  const { t } = useI18n()
  const palette = useRuntimePalette()
  let opsSeq = 0
  let ingestSeq = 0
  let rawCollection: unknown
  const opsOp = ref<(typeof OPS_DEMO)[number]>('intersects')
  const opsText = ref('')
  const rasterOn = ref(true)
  const rasterOpacity = ref(90)
  const ingestSamples = ref<{ format: string; label: string; text: string }[]>([])
  const ingestFormat = ref('wkt')
  const ingestRaw = ref('')
  const ingestText = ref('')
  const ingesting = ref(false)
  let rasterSpecRaw: unknown

  function invalidateIngest() {
    ingestSeq++
    ingesting.value = false
    ingestText.value = ''
  }
  watch(ingestRaw, invalidateIngest, { flush: 'sync' })

  function resetTools() {
    opsSeq++
    opsText.value = ''
    rawCollection = rasterSpecRaw = undefined
    ingestSamples.value = []
    ingestRaw.value = ''
    invalidateIngest()
  }

  onScopeDispose(resetTools)

  function loadRaster(data: unknown) {
    rasterSpecRaw = data
    rasterOn.value = true
    const opacity = Number((data as { opacity?: number })?.opacity)
    rasterOpacity.value = Number.isFinite(opacity) ? Math.round(opacity * 100) : 90
    applyRaster()
  }
  function loadSamples(data: unknown) {
    const rows = (data as { samples?: { format: string; label: string; text: string }[] })?.samples
    ingestSamples.value = Array.isArray(rows)
      ? rows.filter((row) => typeof row?.format === 'string' && typeof row.text === 'string')
      : []
    ingestFormat.value = ingestSamples.value[0]?.format || 'wkt'
    pickSample()
  }
  function loadOps(data: unknown) {
    rawCollection = data
    return runOps()
  }
  const opLabel = (op: string): string =>
    t(`pages.gis.op${op.charAt(0).toUpperCase()}${op.slice(1)}`)

  /** 示例的两个围栏：role=source 当运算对象，role=other 当第二个几何 */
  const roleFeature = (role: string): unknown => {
    const feats = (rawCollection as { features?: unknown[] })?.features ?? []
    if (!Array.isArray(feats)) return
    const hit = feats.find(
      (f) => (f as { properties?: { role?: string } })?.properties?.role === role
    )
    return hit ? { type: 'FeatureCollection', features: [hit] } : undefined
  }

  const runOps = async (): Promise<void> => {
    const bag = getMap()
    if (!bag) {
      return
    }
    const currentOpsSeq = ++opsSeq
    const source = roleFeature('source')
    const other = roleFeature('other')
    if (!source || !other) {
      opsText.value = t('pages.gis.labOpsNoMetrics')
      return
    }
    lines.value = []
    bag.overlays.remove('lab-ops')
    opsText.value = ''
    let analyzed: Awaited<ReturnType<typeof fetchGisAnalyze>>
    try {
      analyzed = await fetchGisAnalyze({
        op: opsOp.value,
        payload: source,
        other,
        tolerance: 0.002
      })
    } catch {
      if (currentOpsSeq !== opsSeq) {
        return
      }
      opsText.value = t('pages.gis.labOpsNoMetrics')
      return
    }
    if (currentOpsSeq !== opsSeq) return
    if (!analyzed) {
      opsText.value = t('pages.gis.labOpsNoMetrics')
      return
    }
    payload.value = analyzed
    const m = analyzed.metrics || {}
    const parts: string[] = []
    if (typeof m.areaSqMeters === 'number' && m.areaSqMeters > 0) {
      parts.push(t('pages.gis.metricsArea', { n: Math.round(m.areaSqMeters) }))
    }
    if (typeof m.lengthMeters === 'number' && m.lengthMeters > 0) {
      parts.push(t('pages.gis.metricsLength', { n: Math.round(m.lengthMeters) }))
    }
    if (typeof m.distanceMeters === 'number') {
      parts.push(t('pages.gis.metricsDistance', { n: Math.round(m.distanceMeters) }))
    }
    if (m.intersects != null) {
      parts.push(`${t('pages.gis.opIntersects')}: ${m.intersects}`)
    }
    if (m.contains != null) {
      parts.push(`${t('pages.gis.opContains')}: ${m.contains}`)
    }
    const got = analyzed.collection?.count
    if (!parts.length && typeof got === 'number') {
      parts.push(t('pages.gis.metricsCount', { n: got }, got))
    }
    lines.value = parts
    opsText.value = parts.join(' · ') || t('pages.gis.labOpsNoMetrics')
    const result = collectionToSketch(analyzed.collection)
    if (result.length) {
      bag.overlays.set('lab-ops', result, bag.provider, {
        name: opLabel(opsOp.value),
        kind: 'vector',
        color: palette.value.buffer
      })
      bag.overlays.fit('lab-ops')
    } else {
      bag.overlays.remove('lab-ops')
      bag.overlays.fit('lab')
    }
    bag.map.updateSize()
  }

  /** 栅格叠加：{provider} 换成当前生效的供应商，地址仍走同源代理，密钥不落浏览器 */
  const applyRaster = (): void => {
    const bag = getMap()
    if (!bag) {
      return
    }
    const rec = (rasterSpecRaw || {}) as { url?: string }
    const spec = parseRasterSpec({
      ...(rasterSpecRaw as object),
      url: String(rec.url || '').replace('{provider}', bag.provider)
    })
    if (!spec) {
      ElMessage.error(t('pages.gis.labRasterBad'))
      return
    }
    bag.overlays.setRaster('lab-raster', spec, {
      name: title(),
      kind: spec.type === 'WMS' ? 'wms' : 'xyz',
      visible: rasterOn.value,
      opacity: rasterOpacity.value / 100
    })
  }

  const pickSample = (): void => {
    invalidateIngest()
    const hit = ingestSamples.value.find((row) => row.format === ingestFormat.value)
    ingestRaw.value = hit?.text || ''
    ingestText.value = ''
  }

  const runIngest = async (): Promise<void> => {
    const bag = getMap()
    if (!bag) {
      return
    }
    if (!ingestRaw.value.trim()) {
      ElMessage.warning(t('pages.gis.labIngestEmpty'))
      return
    }
    const seq = ++ingestSeq
    ingesting.value = true
    try {
      const parsed = await fetchGisLayerIngestText(ingestRaw.value)
      if (seq !== ingestSeq) {
        return
      }
      payload.value = parsed
      const feats = collectionToSketch(parsed)
      bag.overlays.set('lab-ingest', feats, bag.provider, {
        name: title(),
        kind: 'vector',
        color: palette.value.primary
      })
      bag.overlays.fit('lab-ingest')
      bag.map.updateSize()
      ingestText.value = t(
        'pages.gis.metricsCount',
        { n: parsed.count ?? feats.length },
        parsed.count ?? feats.length
      )
    } catch {
      if (seq !== ingestSeq) {
        return
      }
      ingestText.value = t('pages.gis.labIngestFailed')
    } finally {
      if (seq === ingestSeq) {
        ingesting.value = false
      }
    }
  }

  return {
    OPS_DEMO,
    opsOp,
    opsText,
    opLabel,
    runOps,
    rasterOn,
    rasterOpacity,
    applyRaster,
    ingestFormat,
    ingestRaw,
    ingestSamples,
    ingestText,
    ingesting,
    pickSample,
    runIngest,
    resetTools,
    loadRaster,
    loadSamples,
    loadOps
  }
}
