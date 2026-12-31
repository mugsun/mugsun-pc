import type { Component } from 'vue'
import ElementPlus, { ElMessage } from 'element-plus'
import { createI18n } from 'vue-i18n'
import { sceneCenterText } from '../../../modules/gis/views/workspace/composables/coordinateFormat'
import { readFileSync } from 'node:fs'
import { createApp, defineComponent, h, KeepAlive, nextTick, ref } from 'vue'
import { describe, expect, it, vi } from 'vitest'
import type OlMap from 'ol/Map'
import { attachOlPlayback } from '@/gis/olPlayback'
import en from '@/locales/langs/en.json'
import zh from '@/locales/langs/zh.json'
import {
  buildTrajectory,
  formatCoordinates,
  formatDuration,
  haversineKilometers,
  haversineMeters,
  interpolateAtProgress,
  interpolateAtTime
} from '../../../modules/gis/views/lab/trajectoryMath'
import {
  playbackRates,
  useTrajectoryPlayer
} from '../../../modules/gis/views/lab/composables/useTrajectoryPlayer'
import {
  inspectGeoJson,
  needsGeoJsonInspection,
  MAX_GEOJSON_VERTICES
} from '../../../modules/gis/views/layer/geojsonInspect'
import { validateProviderUrl } from '../../../modules/gis/views/provider/providerUrlValidate'
import {
  createAnalyzeSnapshot,
  isAnalyzeSnapshotStale,
  serializeAnalyzeGeoJson
} from '../../../modules/gis/views/analyze/analyzeSnapshot'
import {
  formatDms,
  formatWgs84,
  coordinateClipboardText
} from '../../../modules/gis/views/workspace/composables/coordinateFormat'

const samples = [
  { lon: 0, lat: 0, t: 0 },
  { lon: 1, lat: 0, t: 10 },
  { lon: 1, lat: 1, t: 30 }
]
const point = { type: 'Point', coordinates: [10, 5] }
const feature = { type: 'Feature', properties: { name: 'demo-1' }, geometry: point }

describe('trajectory math', () => {
  it('uses geodesic distances and time-weighted interpolation', () => {
    const track = buildTrajectory(samples)
    expect(haversineMeters([0, 0], [0, 0])).toBe(0)
    expect(haversineKilometers([0, 0], [1, 0])).toBeCloseTo(111.195, 3)
    expect(track.cumulativeMeters[0]).toBe(0)
    expect(track.totalMeters).toBeCloseTo(222390, 0)
    expect(interpolateAtTime(track, 5)).toMatchObject({
      coordinates: [0.5, 0],
      heading: 90,
      remaining: 25
    })
    const middle = interpolateAtProgress(track, 0.5)
    expect(middle?.coordinates).toEqual([1, 0.25])
    expect(middle?.heading).toBe(0)
    expect(middle?.speedMps).toBeCloseTo(track.cumulativeMeters[1] / 20)
    expect(middle?.meters).toBeCloseTo(track.totalMeters * 0.625)
    expect(interpolateAtProgress(track, 2)?.speedMps).toBe(0)
    expect(interpolateAtTime(track, -1)?.meters).toBe(0)
  })

  it('handles the antimeridian, missing samples, repeated timestamps and a timed hold', () => {
    const track = buildTrajectory(
      [{ lon: -179, lat: 0, t: 5 }, samples[0], { lon: 179, lat: 0, t: 0 }],
      8
    )
    expect(track.samples).toHaveLength(2)
    expect(interpolateAtTime(track, 2.5)?.coordinates[0]).toBe(180)
    expect(interpolateAtTime(track, 7)).toMatchObject({
      speedMps: 0,
      remaining: 1,
      coordinates: [-179, 0]
    })
    expect(interpolateAtTime(buildTrajectory([samples[0]]), 1)?.speedMps).toBe(0)
    expect(interpolateAtTime(buildTrajectory([]), 0)).toBeNull()
    expect(formatDuration(3661.9)).toBe('01:01:01')
    expect(formatDuration(-10)).toBe('00:00')
    expect(formatCoordinates([1, -2])).toBe('1.000000, -2.000000')
  })
})

describe('trajectory player', () => {
  it('uses a single OL animation loop, scrubs both ways and disposes on replacement, deactivation and unmount', async () => {
    const frames = new Map<number, FrameRequestCallback>()
    let id = 0
    vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => {
      frames.set(++id, callback)
      return id
    })
    vi.stubGlobal('cancelAnimationFrame', (key: number) => frames.delete(key))
    const tick = (time: number) => {
      const queue = [...frames.values()]
      frames.clear()
      queue.forEach((cb) => cb(time))
    }
    const removeLayer = vi.fn()
    const map = {
      addLayer: vi.fn(),
      removeLayer,
      getView: () => ({ fit: vi.fn() })
    } as unknown as OlMap
    const center = vi.fn()
    const cancelCamera = vi.fn()
    const active = ref(true)
    let player!: ReturnType<typeof useTrajectoryPlayer>
    const child = defineComponent({
      setup() {
        player = useTrajectoryPlayer()
        return () => h('div')
      }
    })
    const app = createApp({
      render: () => h(KeepAlive, null, { default: () => (active.value ? h(child) : null) })
    })
    const load = () =>
      player.load(samples, 30, {
        attach: (points, durationSec, onTick) =>
          attachOlPlayback(map, points, 'xyz', { durationSec, onTick }),
        center,
        cancelCamera
      })
    try {
      app.mount(document.createElement('div'))
      load()
      expect(playbackRates).toEqual([0.5, 1, 2, 4, 8])
      player.speed.value = 2
      player.play()
      player.play()
      expect(frames.size).toBe(1)
      tick(100)
      tick(1100)
      expect(player.telemetry.value?.elapsed).toBe(2)
      expect(center).not.toHaveBeenCalled()
      player.followCamera.value = true
      player.progress.value = 50
      expect(center).toHaveBeenLastCalledWith([1, 0.25])
      player.progress.value = 10
      expect(player.telemetry.value?.elapsed).toBe(3)
      player.pause()
      expect(frames.size).toBe(0)
      for (const rate of playbackRates) {
        player.reset()
        player.speed.value = rate
        player.play()
        tick(100)
        tick(1100)
        player.pause()
        expect(player.telemetry.value?.elapsed).toBe(rate)
        expect(frames.size).toBe(0)
      }
      player.seek(Number.NaN)
      expect(player.telemetry.value?.elapsed).toBe(8)
      player.play()
      player.seek(1)
      expect(player.playing.value).toBe(false)
      expect(frames.size).toBe(0)
      player.play()
      expect(player.progress.value).toBe(0)
      player.reset()
      expect(player.playing.value).toBe(false)
      player.play()
      load()
      expect(removeLayer).toHaveBeenCalledTimes(1)
      expect(frames.size).toBe(0)
      expect(player.speed.value).toBe(1)
      player.play()
      active.value = false
      await nextTick()
      expect(removeLayer).toHaveBeenCalledTimes(2)
      expect(player.telemetry.value).toBeNull()
      expect(frames.size).toBe(0)
      active.value = true
      await nextTick()
      const noop = { attach: vi.fn(), center: vi.fn(), cancelCamera: vi.fn() }
      player.load([], 0, noop)
      player.play()
      expect(noop.attach).not.toHaveBeenCalled()
      expect(frames.size).toBe(0)
      load()
      player.play()
    } finally {
      app.unmount()
      vi.unstubAllGlobals()
    }
    expect(removeLayer).toHaveBeenCalledTimes(3)
    expect(cancelCamera).toHaveBeenCalledTimes(3)
    expect(frames.size).toBe(0)
  })
})

describe('GeoJSON preflight', () => {
  it('counts features and nested geometry types, reports CRS and computes bounds', () => {
    const other = {
      type: 'Feature',
      geometry: {
        type: 'GeometryCollection',
        geometries: [
          {
            type: 'LineString',
            coordinates: [
              [0, -2],
              [3, 4]
            ]
          },
          { type: 'MultiPoint', coordinates: [[-1, 8]] }
        ]
      }
    }
    const report = inspectGeoJson(
      JSON.stringify({ type: 'FeatureCollection', crs: {}, features: [feature, other] })
    )
    expect(report).toMatchObject({
      valid: true,
      featureCount: 2,
      bbox: [-1, -2, 10, 8],
      warnings: ['crs'],
      geometryTypes: { Point: 1, LineString: 1, MultiPoint: 1, GeometryCollection: 1 }
    })
    const ring = [
      [0, 0],
      [0, 1],
      [1, 0],
      [0, 0]
    ]
    expect(inspectGeoJson({ type: 'MultiPolygon', coordinates: [[ring]] }).valid).toBe(true)
    expect(inspectGeoJson({ type: 'MultiLineString', coordinates: [ring] }).valid).toBe(true)
    expect(inspectGeoJson(feature).featureCount).toBe(1)
  })

  it.each([
    ['{', 'json'],
    [[], 'structure'],
    [{ type: 'Circle' }, 'structure'],
    [{ type: 'Point', coordinates: [Infinity, 2] }, 'coordinates'],
    [{ type: 'Point', coordinates: [0, 91] }, 'range'],
    [{ type: 'Point', coordinates: [-181, 0] }, 'range'],
    [{ type: 'LineString', coordinates: [[0, 0]] }, 'structure'],
    [
      {
        type: 'Polygon',
        coordinates: [
          [
            [0, 0],
            [1, 0],
            [1, 1],
            [0, 1]
          ]
        ]
      },
      'ring'
    ],
    [{ type: 'FeatureCollection', features: [] }, 'empty']
  ])('rejects malformed input %j', (input, code) => {
    const report = inspectGeoJson(input)
    expect(report.valid).toBe(false)
    expect(report.data).toBeUndefined()
    expect(report.errors).toContain(code)
  })

  it('blocks oversized files and preserves raw text formats', () => {
    const data = {
      type: 'FeatureCollection',
      features: Array.from({ length: 5000 }, () => feature)
    }
    const limit = 10 * 1024 * 1024
    expect(inspectGeoJson(data, limit).errors).toEqual([])
    data.features.push(feature)
    expect(inspectGeoJson(data, limit + 1)).toMatchObject({
      valid: false,
      errors: ['largeFile'],
      warnings: ['manyFeatures']
    })
    for (const text of ['POINT (0 1)', 'lon,lat\n0,1', '<kml/>', '<gpx/>']) {
      expect(needsGeoJsonInspection(text)).toBe(false)
    }
    expect(needsGeoJsonInspection(' {"type": "Point",')).toBe(true)
  })

  it('stops vertex traversal at the hard limit and accepts small valid data', () => {
    const coordinates = Array.from({ length: MAX_GEOJSON_VERTICES + 1 }, (_, index) => [
      index % 180,
      1
    ])
    const atLimit = { type: 'LineString', coordinates: coordinates.slice(1) }
    expect(inspectGeoJson(atLimit).valid).toBe(true)
    const next = vi.fn(() => 'Point')
    const report = inspectGeoJson({
      type: 'GeometryCollection',
      geometries: [
        atLimit,
        { type: 'Point', coordinates: coordinates[0] },
        {
          get type() {
            return next()
          }
        }
      ]
    })
    expect(next).not.toHaveBeenCalled()
    expect(report.valid).toBe(false)
    expect(report.errors).toContain('vertices')
    expect(inspectGeoJson({ type: 'Point', coordinates: [1, 2] })).toMatchObject({
      valid: true,
      errors: []
    })
  })
})

describe('XYZ templates', () => {
  it('preserves defaults, inverted Y and subdomains', () => {
    expect(validateProviderUrl('').valid).toBe(true)
    expect(validateProviderUrl('https://tile.example.com/{z}/{x}/{y}.png').valid).toBe(true)
    const url = 'https://{s}.example.com/{z}/{x}/{-y}.png'
    expect(validateProviderUrl(url, 'a,b')).toMatchObject({ valid: true, warnings: [] })
    expect(validateProviderUrl(url).warnings).toContain('missingSubdomains')
  })
  it('distinguishes mixed content from malformed or incomplete URLs', () => {
    expect(
      validateProviderUrl('http://tile.example.com/{z}/{x}/{y}.png', '', 'https:')
    ).toMatchObject({
      valid: true,
      warnings: ['mixedContent']
    })
    expect(validateProviderUrl('ftp://tile.example.com/{x}').errors).toEqual([
      'protocol',
      'placeholders'
    ])
    expect(validateProviderUrl('https://tile.example.com/ {x}').errors).toContain('whitespace')
    expect(validateProviderUrl('https://tile.example.com/{x}').missing).toEqual([
      '{z}',
      '{y} / {-y}'
    ])
  })
})

describe('analysis snapshot and download content', () => {
  it('compares every scalar against the immutable request, including changes while waiting', () => {
    const form = {
      op: 'buffer',
      sourceId: 'layer-1',
      otherId: '',
      payload: '',
      tolerance: 0.1,
      distance: 10
    }
    const snapshot = createAnalyzeSnapshot(form)
    expect(Object.isFrozen(snapshot)).toBe(true)
    expect(isAnalyzeSnapshotStale(snapshot, form)).toBe(false)
    for (const key of Object.keys(form)) {
      expect(isAnalyzeSnapshotStale(snapshot, { ...form, [key]: 'changed' })).toBe(true)
    }
    form.op = 'union'
    expect(snapshot.op).toBe('buffer')
    expect(isAnalyzeSnapshotStale(snapshot, form)).toBe(true)
    form.op = 'buffer'
    expect(isAnalyzeSnapshotStale(snapshot, form)).toBe(false)
  })
  it('normalizes features, collections, geometries and scalar metrics', () => {
    const collection = { type: 'FeatureCollection', features: [feature] }
    for (const data of [feature, collection, { collection }, JSON.stringify(collection)]) {
      expect(JSON.parse(serializeAnalyzeGeoJson(data))).toEqual(collection)
    }
    expect(JSON.parse(serializeAnalyzeGeoJson(point)).features[0].geometry).toEqual(point)
    expect(JSON.parse(serializeAnalyzeGeoJson({ metrics: { count: 3 } })).features[0]).toEqual({
      type: 'Feature',
      geometry: null,
      properties: { count: 3 }
    })
    expect(() => serializeAnalyzeGeoJson({ type: 'Circle' })).toThrow()
  })
})

describe('workspace and localization contracts', () => {
  it('writes only bounded numeric coordinates and carries seconds into degrees', () => {
    expect(formatWgs84([-0.0000001, 1.5])).toBe('0.000000, 1.500000')
    expect(coordinateClipboardText([-1.125, 2], 3)).toBe('-1.125, 2.000')
    expect(formatDms([-1.5, 89.99999999])).toBe('1°30′00.00″W, 90°00′00.00″N')
    for (const value of [[181, 1], [0, 91], ['1', 0], [0, NaN], null]) {
      expect(coordinateClipboardText(value)).toBe('')
    }
  })
  it('retains the optional track import boundary', () => {
    const code = readFileSync(
      'modules/gis/views/workspace/composables/useWorkspaceTools.ts',
      'utf8'
    )
    expect(code).toMatch(
      /loadTrackApi\s*=\s*enableTrack\s*\?[\s\S]*?import\.meta\.glob[\s\S]*?: undefined/
    )
    expect(code).not.toMatch(/from\s*['"][^'"]*(?:modules\/track\/|@\/api\/track)/)
  })
  it('matches translated keys and placeholders without CJK in English', () => {
    function signature(value: unknown): unknown {
      if (typeof value === 'string') return value.match(/\{\w+\}/g)?.sort() ?? []
      return Object.fromEntries(
        Object.entries(value as Record<string, unknown>).map(([k, v]) => [k, signature(v)])
      )
    }
    expect(signature(en.c5GisDeep)).toEqual(signature(zh.c5GisDeep))
    expect(JSON.stringify(en.c5GisDeep)).not.toMatch(/[\u3400-\u9fff]/)
  })
})

describe('preflight and export boundaries', () => {
  it('does not interpret broken JSON as delimited text or accept missing coordinate components', () => {
    for (const raw of ['"type":"Point","coordinates":[1,2]', '{"type":"Point",', '[1,2]']) {
      expect(needsGeoJsonInspection(raw)).toBe(true)
      expect(inspectGeoJson(raw).valid).toBe(false)
    }
    for (const coords of [[0, NaN], [0, -Infinity], [0, 1, NaN], new Array(2)]) {
      expect(inspectGeoJson({ type: 'Point', coordinates: coords })).toMatchObject({
        valid: false,
        errors: ['coordinates'],
        bbox: null
      })
    }
    const nested = {
      type: 'GeometryCollection',
      geometries: [
        {
          type: 'MultiPoint',
          coordinates: [
            [180, -90],
            [-180, 90]
          ],
          crs: {}
        },
        { type: 'GeometryCollection', geometries: [point] }
      ]
    }
    expect(inspectGeoJson(nested)).toMatchObject({
      valid: true,
      warnings: ['crs'],
      bbox: [-180, -90, 180, 90],
      geometryTypes: { GeometryCollection: 2, MultiPoint: 1, Point: 1 }
    })
    let deep: unknown = point
    for (let depth = 0; depth < 35; depth++)
      deep = { type: 'GeometryCollection', geometries: [deep] }
    expect(inspectGeoJson(deep).errors).toContain('depth')
  })

  it('counts UTF-8 bytes in pasted content even without file metadata', () => {
    const text = JSON.stringify({ ...point, description: 'é'.repeat(5 * 1024 * 1024) })
    expect(inspectGeoJson(text).errors).toContain('largeFile')
  })

  it('handles outer whitespace, fragments, invalid hosts and native subdomain ranges', () => {
    expect(
      validateProviderUrl('  http://{s}.example.com/{z}/{x}/{-y}  ', 'a,b', 'https:')
    ).toMatchObject({
      valid: true,
      warnings: ['trim', 'mixedContent']
    })
    expect(validateProviderUrl('https://{a-c}.example.com/{z}/{x}/{y}').valid).toBe(true)
    expect(validateProviderUrl('https://tile.example.com/{z}/{x}#{y}').valid).toBe(false)
    expect(validateProviderUrl('https://tile.example.com/{z}/{x}/{y}', 'a').warnings).toContain(
      'unusedSubdomains'
    )
    for (const bad of [
      'https:///',
      'https://tile..example.com/',
      'https://tile.example.com:90000/'
    ]) {
      expect(validateProviderUrl(bad + '{z}/{x}/{y}').errors).toContain('address')
    }
  })

  it('preserves feature IDs, rejects invalid nested features and drops stale input metadata', () => {
    const source = { ...feature, id: 'demo-1', bbox: [0, 0, 0, 0] }
    const draft = { collection: { type: 'FeatureCollection', features: [source] } }
    const value = JSON.parse(serializeAnalyzeGeoJson(draft))
    expect(value).toEqual({ type: 'FeatureCollection', features: [{ ...feature, id: 'demo-1' }] })
    expect(source.bbox).toHaveLength(4)
    expect(() => serializeAnalyzeGeoJson({ ...feature, geometry: feature })).toThrow()
    expect(() => serializeAnalyzeGeoJson({ ...point, coordinates: [181, 0] })).toThrow()
  })

  it('never substitutes default coordinates for missing or damaged scene data', () => {
    for (const text of ['{', '{}', 'null', '{"viewMode":"3d","view3d":{}}']) {
      expect(sceneCenterText(text)).toBe('')
    }
    expect(sceneCenterText('{"viewMode":"3d","view3d":{"lon":180,"lat":-90}}')).toBe(
      '180.000000, -90.000000'
    )
    expect(sceneCenterText('{"view2d":{"center":[0,0]}}')).toBe('0.000000, 0.000000')
    expect(formatWgs84([0, 1], Infinity)).toBe('0.000000, 1.000000')
    expect(formatWgs84([3.7, 0], -1)).toBe('4, 0')
  })
})

const api = vi.hoisted(() => ({
  fetchGisStatus: vi.fn(async () => ({ providers: [] })),
  fetchGisLayerPage: vi.fn(async () => ({ records: [] })),
  fetchGisLayerList: vi.fn(async () => []),
  fetchGisLayerDetail: vi.fn(),
  fetchSaveGisLayer: vi.fn(),
  fetchGisAnalyze: vi.fn(),
  fetchGisLayerIngestText: vi.fn(),
  fetchRemoveGisLayer: vi.fn(),
  ingestAny: vi.fn()
}))
const overlays = vi.hoisted(() => ({
  clear: vi.fn(),
  set: vi.fn(),
  fit: vi.fn(),
  setVisible: vi.fn(),
  setOpacity: vi.fn()
}))

vi.mock('../../../modules/gis/api', () => api)
vi.mock('@/gis/labBoot', () => ({
  bootLabMap: async () => ({
    overlays,
    provider: 'xyz',
    map: { updateSize: vi.fn() },
    destroy: vi.fn()
  })
}))
vi.mock('@/gis/paintLayer', () => ({ paintLayerOnMap: vi.fn() }))
vi.mock('@/gis/olOverlay', () => ({ collectionToSketch: () => [] }))
vi.mock('@/gis/preferProvider', () => ({ rememberedOrFirst: () => 'xyz' }))
vi.mock('@/store/modules/setting', () => ({ useSettingStore: () => ({ isDark: false }) }))
vi.mock('@/utils/http/error', () => ({ HttpError: class extends Error {} }))
vi.mock('vue-router', () => ({ useRouter: () => ({ push: vi.fn() }), onBeforeRouteLeave: vi.fn() }))
vi.mock('../../../modules/gis/components/GisBasemapEmpty.vue', () => ({ default: () => null }))
vi.mock('../../../modules/gis/components/GisTileErrorHint.vue', () => ({ default: () => null }))
vi.mock('../../../modules/gis/components/GisCoach.vue', () => ({ default: () => null }))
vi.mock('@/components/core/others/art-empty-state/index.vue', () => ({ default: () => null }))

function mountPage<T>(page: Component) {
  const host = document.createElement('div')
  document.body.append(host)
  const app = createApp(page)
  app.use(createI18n({ legacy: false, locale: 'en', messages: { en, zh } }))
  app.use(ElementPlus)
  app.component('ArtSvgIcon', () => null)
  app.directive('perm', () => {})
  const vm = app.mount(host)
  const state = (vm.$ as unknown as { setupState: T }).setupState
  return {
    state,
    host,
    close() {
      app.unmount()
      host.remove()
      ElMessage.closeAll()
      vi.restoreAllMocks()
      vi.unstubAllGlobals()
    }
  }
}

describe('GIS page interactions', () => {
  it('blocks preview and save for invalid files or text and ignores obsolete preview responses', async () => {
    const page = mountPage<{
      form: { name: string; payload: string }
      openCreate(): void
      onFile(event: Event): Promise<void>
      previewIngest(): Promise<void>
      save(): Promise<void>
      preview(layer: { id: string; dataJson?: string }): Promise<void>
      previewVisible: boolean
      opacity: number
    }>((await import('../../../modules/gis/views/layer/index.vue')).default)
    const vm = page.state
    try {
      await vi.waitFor(() => expect(api.fetchGisLayerPage).toHaveBeenCalled())
      vm.openCreate()
      await vm.save()
      await nextTick()
      expect(document.body.textContent).toContain(en.pages.gis.layerNameRequired)
      vm.form.name = 'layer-1'
      vm.form.payload = '{"type":"Point","coordinates":[0,91]}'
      await vm.previewIngest()
      await vm.save()
      expect(document.body.textContent).toContain(en.c5GisDeep.layer.range)
      const text = vi.fn(async () => JSON.stringify(point))
      const large = {
        name: 'v1.geojson',
        size: 10 * 1024 * 1024 + 1,
        type: 'application/json',
        text
      }
      await vm.onFile({ target: { files: [large] } } as unknown as Event)
      await vm.save()
      await vm.previewIngest()
      expect(text).not.toHaveBeenCalled()
      expect(document.body.textContent).toContain(en.c5GisDeep.layer.largeFile)
      const file = {
        name: 'demo-1.geojson',
        type: 'application/json',
        size: 8,
        text: async () => 'lon,lat'
      }
      await vm.onFile({ target: { files: [file] } } as unknown as Event)
      await vm.save()
      await vm.previewIngest()
      expect(api.ingestAny).not.toHaveBeenCalled()
      expect(api.fetchGisLayerIngestText).not.toHaveBeenCalled()
      expect(api.fetchSaveGisLayer).not.toHaveBeenCalled()

      let finish!: (row: unknown) => void
      api.fetchGisLayerDetail.mockReturnValueOnce(
        new Promise((resolve) => {
          finish = resolve
        })
      )
      const pending = vm.preview({ id: 'layer-1' })
      vm.opacity = 25
      await nextTick()
      expect(overlays.setOpacity).not.toHaveBeenCalled()
      await vm.preview({ id: 'layer-2', dataJson: JSON.stringify(feature) })
      vm.previewVisible = false
      vm.opacity = 0
      await nextTick()
      finish({ id: 'layer-1', dataJson: JSON.stringify(point) })
      await pending
      expect(overlays.setVisible).toHaveBeenLastCalledWith('ov-layer-2', false)
      expect(overlays.setOpacity).toHaveBeenLastCalledWith('ov-layer-2', 0)
      vm.form.payload = JSON.stringify(feature)
      await vm.save()
      expect(api.fetchSaveGisLayer).toHaveBeenCalledWith(
        expect.objectContaining({ payload: feature })
      )
    } finally {
      page.close()
    }
  })

  it('binds the submitted snapshot across all operations, reruns stale results and releases downloads', async () => {
    const page = mountPage<{
      op: string
      ops: string[]
      sourceId: string
      otherId: string
      distance: number
      run(): Promise<void>
      save(): Promise<void>
      reset(): void
      exportResult(): void
      completed?: { snapshot: { op: string; distance: number } }
      stale: boolean
    }>((await import('../../../modules/gis/views/analyze/index.vue')).default)
    const vm = page.state
    const result = { collection: { type: 'FeatureCollection', features: [feature] } }
    try {
      await vi.waitFor(() => expect(api.fetchGisLayerList).toHaveBeenCalled())
      await vm.run()
      await nextTick()
      await vi.waitFor(() => expect(page.host.textContent).toContain(en.pages.gis.analyzeEmpty))
      vm.sourceId = 'layer-1'
      vm.otherId = 'layer-2'
      api.fetchGisAnalyze.mockResolvedValue(result)
      for (const op of vm.ops) {
        vm.op = op
        await vm.run()
        expect(Object.isFrozen(vm.completed?.snapshot)).toBe(true)
        expect(vm.completed?.snapshot.op).toBe(op)
        expect(vm.stale).toBe(false)
      }
      vm.op = 'buffer'
      const pending = vm.run()
      vm.distance = 1000
      await pending
      await nextTick()
      expect(vm.completed?.snapshot.distance).toBe(500)
      expect(vm.stale).toBe(true)
      expect(page.host.textContent).toContain(en.c5GisDeep.analyze.stale)
      api.fetchSaveGisLayer.mockClear()
      await vm.save()
      expect(api.fetchSaveGisLayer).not.toHaveBeenCalled()
      page.host
        .querySelector<HTMLButtonElement>('.gis-analyze-result [data-gate-action="query"]')!
        .click()
      await vi.waitFor(() => expect(vm.stale).toBe(false))
      expect(vm.completed?.snapshot.distance).toBe(1000)

      const revoke = vi.fn()
      const create = vi.fn(() => 'blob:demo-1')
      vi.stubGlobal(
        'URL',
        class extends URL {
          static createObjectURL = create
          static revokeObjectURL = revoke
        }
      )
      const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
      page.host.querySelector<HTMLButtonElement>('[data-gate-action="export"]')!.click()
      expect(click).toHaveBeenCalledOnce()
      expect(create).toHaveBeenCalledWith(
        expect.objectContaining({ type: 'application/geo+json;charset=utf-8' })
      )
      expect(document.querySelector('a[download]')).toBeNull()
      await vi.waitFor(() => expect(revoke).toHaveBeenCalledWith('blob:demo-1'))
      click.mockImplementationOnce(() => {
        throw new Error('demo-1')
      })
      vm.exportResult()
      await vi.waitFor(() => expect(revoke).toHaveBeenCalledTimes(2))
      const late = vm.run()
      vm.reset()
      await late
      expect(vm.completed).toBeUndefined()
    } finally {
      page.close()
    }
  })
})
