import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import ts from 'typescript'
import { createApp, defineComponent, h, nextTick, ref } from 'vue'
import { parse } from 'vue/compiler-sfc'
import { createI18n } from 'vue-i18n'
import { afterEach, describe, expect, it, vi } from 'vitest'
import en from '@/locales/langs/en.json'
import zh from '@/locales/langs/zh.json'
import {
  calculateGeodesicArea,
  calculateGeodesicLength,
  calculateSegmentBearing,
  createVertexHistory,
  formatGeodesicArea,
  formatGeodesicDistance,
  measureSketchGeometry,
  toSketchGeoJson,
  toSketchWkt
} from '@/gis/sketchMeasure'
import {
  getGisThemePalette,
  resolveGisThemeColor,
  subscribeGisThemeChange,
  withGisColorAlpha
} from '@/gis/gisThemeColors'
import {
  countGeometryTypes,
  escapeCsvCell,
  spatialFeatures,
  toSpatialCsv,
  toSpatialGeoJson
} from '@/gis/spatialExport'
import { filterLayers, nextLayerVisibility } from '@/gis/layerVisibility'
import { normalizeTilesetOptions } from '@/gis/tilesetOptions'
import {
  applyTilesetAppearance,
  flyToCesiumTileset,
  type CesiumMod,
  type CesiumTileset,
  type CesiumViewer
} from '@/gis/cesiumMap'
import {
  featuresFromImportJson,
  newSketchId,
  parseSceneJson,
  type GisSketchFeature
} from '@/gis/types'
import type { OlSketchHandle } from '@/gis/olSketch'
import type { OlOverlayHandle } from '@/gis/olOverlay'
import {
  useWorkspaceMap,
  type WorkspaceMap
} from '../../../modules/gis/views/workspace/composables/useWorkspaceMap'
import { useSketchHistory } from '../../../modules/gis/views/workspace/composables/useSketchHistory'
import { useSpatialQuery } from '../../../modules/gis/views/workspace/composables/useSpatialQuery'

const api = vi.hoisted(() => ({
  fetchGisSpatialRadius: vi.fn(),
  fetchGisSpatialNearest: vi.fn(),
  fetchGisSpatialBbox: vi.fn(),
  fetchGisAnalyze: vi.fn()
}))
vi.mock('../../../modules/gis/api', () => api)
vi.mock('@/store/modules/user', () => ({ useUserStore: () => ({}) }))
vi.mock('@/gis/authTile', () => ({}))

const cleanups: Array<() => void> = []
afterEach(() => {
  while (cleanups.length) cleanups.pop()?.()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  vi.clearAllMocks()
})

function withWorkspace<T>(setup: (map: WorkspaceMap) => T): T {
  let result!: T
  const app = createApp(
    defineComponent({
      setup() {
        result = setup(useWorkspaceMap())
        return () => h('div')
      }
    })
  )
  app.use(createI18n({ legacy: false, locale: 'en', messages: { en } }))
  app.mount(document.createElement('div'))
  cleanups.push(() => app.unmount())
  return result
}

const point = { type: 'Point', coordinates: [1, 2] }
const line = {
  type: 'LineString',
  coordinates: [
    [0, 0],
    [1, 0]
  ]
}
const ring: [number, number][] = [
  [0, 0],
  [1, 0],
  [0, 1],
  [0, 0]
]
const polygon = { type: 'Polygon', coordinates: [ring] }
const collection = { type: 'GeometryCollection', geometries: [point, line] }
const feature: GisSketchFeature = {
  type: 'Feature',
  id: 's1',
  geometry: point,
  properties: { name: 'v1', kind: 'point', visible: true }
}

describe('geodesic measurements', () => {
  it('handles zero, one and coincident vertices', () => {
    expect(calculateGeodesicLength([])).toBe(0)
    expect(calculateGeodesicLength([[0, 0]])).toBe(0)
    expect(
      calculateGeodesicLength([
        [2, 3],
        [2, 3]
      ])
    ).toBe(0)
  })

  it('measures a degree at the equator and adds successive segments', () => {
    expect(
      calculateGeodesicLength([
        [0, 0],
        [1, 0]
      ])
    ).toBeCloseTo(111195.08023, 4)
    expect(
      calculateGeodesicLength([
        [0, 0],
        [1, 0],
        [1, 1]
      ])
    ).toBeCloseTo(222390.16047, 4)
    expect(
      calculateGeodesicLength([
        [179, 0],
        [-179, 0]
      ])
    ).toBeCloseTo(222390.16047, 4)
  })

  it('skips invalid segments without bridging a gap in the track', () => {
    expect(
      calculateGeodesicLength([
        [0, 0],
        [NaN, 0],
        [2, 0],
        [3, 0]
      ])
    ).toBeCloseTo(111195.08, 2)
    expect(
      calculateGeodesicLength([
        [1, 91],
        [1, 0],
        [Infinity, 1]
      ])
    ).toBe(0)
  })

  it('changes units exactly at a kilometer', () => {
    expect(formatGeodesicDistance(0)).toBe('0 m')
    expect(formatGeodesicDistance(999.5)).toBe('999.5 m')
    expect(formatGeodesicDistance(1000)).toBe('1.00 km')
    expect(formatGeodesicDistance(1250)).toBe('1.25 km')
    expect(formatGeodesicDistance(NaN)).toBe('0 m')
  })

  it('rejects degenerate rings and invalid latitudes', () => {
    expect(calculateGeodesicArea([])).toBe(0)
    expect(
      calculateGeodesicArea([
        [1, 2],
        [2, 3]
      ])
    ).toBe(0)
    expect(
      calculateGeodesicArea([
        [0, 0],
        [1, 0],
        [0, 91]
      ])
    ).toBe(0)
  })

  it('computes the exact area of one octant of a sphere', () => {
    const octant: [number, number][] = [
      [0, 0],
      [90, 0],
      [0, 90]
    ]
    const expected = (Math.PI * 6371008.8 ** 2) / 2
    expect(calculateGeodesicArea(octant) / expected).toBeCloseTo(1, 12)
    expect(calculateGeodesicArea([...octant].reverse()) / expected).toBeCloseTo(1, 12)
  })

  it('measures a hectare-scale parcel independent of closure and winding', () => {
    const parcel: [number, number][] = [
      [0, 0],
      [0.001, 0],
      [0.001, 0.001],
      [0, 0.001]
    ]
    const area = calculateGeodesicArea(parcel)
    expect(area).toBeCloseTo(12364.35, 2)
    expect(calculateGeodesicArea([...parcel, parcel[0]])).toBeCloseTo(area, 6)
    expect(calculateGeodesicArea([...parcel].reverse())).toBeCloseTo(area, 6)
    expect(formatGeodesicArea(area)).toBe('1.24 ha')
  })

  it('formats square meters, hectares and square kilometers at their boundaries', () => {
    expect(formatGeodesicArea(-1)).toBe('0 m²')
    expect(formatGeodesicArea(9999)).toBe('9999 m²')
    expect(formatGeodesicArea(10000)).toBe('1.00 ha')
    expect(formatGeodesicArea(1000000)).toBe('1.00 km²')
  })

  it.each([
    [0, 1, 0, 'N'],
    [1, 1, 45, 'NE'],
    [1, 0, 90, 'E'],
    [1, -1, 135, 'SE'],
    [0, -1, 180, 'S'],
    [-1, -1, 225, 'SW'],
    [-1, 0, 270, 'W'],
    [-1, 1, 315, 'NW']
  ] as const)('computes a bearing from the origin to (%s, %s)', (x, y, degrees, compass) => {
    const result = calculateSegmentBearing([0, 0], [x, y])
    expect(result.compass).toBe(compass)
    expect(result.degrees).toBeCloseTo(degrees, 2)
    expect(result.degrees).toBeGreaterThanOrEqual(0)
    expect(result.degrees).toBeLessThan(360)
  })

  it('subtracts holes and excludes the automatic closing segment from the last bearing', () => {
    const hole: [number, number][] = [
      [0.1, 0.1],
      [0.2, 0.1],
      [0.1, 0.2],
      [0.1, 0.1]
    ]
    const metrics = measureSketchGeometry({ type: 'Polygon', coordinates: [ring, hole] })
    expect(metrics.area).toBeCloseTo(calculateGeodesicArea(ring) - calculateGeodesicArea(hole), 3)
    expect(metrics.bearing?.compass).toBe('NW')
    expect(metrics.length).toBeGreaterThan(calculateGeodesicLength(ring))
    expect(measureSketchGeometry(collection).length).toBeCloseTo(111195.08, 2)
  })
})

describe('GeoJSON and WKT', () => {
  it.each([
    [point, 'POINT (1 2)'],
    [line, 'LINESTRING (0 0, 1 0)'],
    [polygon, 'POLYGON ((0 0, 1 0, 0 1, 0 0))'],
    [{ type: 'MultiPoint', coordinates: line.coordinates }, 'MULTIPOINT ((0 0), (1 0))'],
    [{ type: 'MultiLineString', coordinates: [line.coordinates] }, 'MULTILINESTRING ((0 0, 1 0))'],
    [
      { type: 'MultiPolygon', coordinates: [polygon.coordinates] },
      'MULTIPOLYGON (((0 0, 1 0, 0 1, 0 0)))'
    ],
    [collection, 'GEOMETRYCOLLECTION (POINT (1 2), LINESTRING (0 0, 1 0))']
  ] as const)('serializes %j', (geometry, wkt) => {
    expect(JSON.parse(toSketchGeoJson(geometry))).toEqual(geometry)
    expect(toSketchWkt(geometry)).toBe(wkt)
  })

  it('closes open polygons once without mutating the source', () => {
    const open = ring.slice(0, -1)
    expect(toSketchWkt({ type: 'Polygon', coordinates: [open] })).toBe(toSketchWkt(polygon))
    expect(open).toHaveLength(3)
    expect(toSketchWkt([])).toBe('GEOMETRYCOLLECTION EMPTY')
    expect(() => toSketchWkt({ type: 'Point', coordinates: [1, NaN] })).toThrow(TypeError)
  })

  it('keeps attributes and nested geometries when importing the exported document', () => {
    const rows = [feature, { ...feature, id: 's2', geometry: line }]
    expect(JSON.parse(toSketchGeoJson(rows))).toEqual({ type: 'FeatureCollection', features: rows })
    expect(toSketchWkt(rows)).toBe(toSketchWkt(collection))
    const imported = featuresFromImportJson(collection)
    expect(imported[0].geometry.geometries).toEqual(collection.geometries)
    expect(toSketchWkt(imported)).toBe(toSketchWkt(collection))
  })
})

describe('vertex and workspace history', () => {
  it('assigns distinct IDs for vertices created in the same millisecond', () => {
    vi.spyOn(Date, 'now').mockReturnValue(1)
    const ids = [newSketchId(), newSketchId(), newSketchId()]
    expect(new Set(ids).size).toBe(3)
    expect(ids[0]).toMatch(/^s-1-[a-z0-9]+$/)
  })

  it('moves between the two stacks and discards a redo branch on push', () => {
    const stack = createVertexHistory<string>()
    expect(stack.size()).toBe(0)
    expect(stack.undo()).toBeUndefined()
    expect(stack.redo()).toBeUndefined()
    stack.push('v1')
    stack.push('v2')
    expect(stack.current()).toEqual(['v1', 'v2'])
    expect(stack.canUndo()).toBe(true)
    expect(stack.undo()).toBe('v2')
    expect(stack.canRedo()).toBe(true)
    expect(stack.redo()).toBe('v2')
    expect(stack.canRedo()).toBe(false)
    stack.undo()
    stack.push('v3')
    expect(stack.current()).toEqual(['v1', 'v3'])
    expect(stack.redo()).toBeUndefined()
    expect(stack.size()).toBe(2)
  })

  it('copies the reset input and clears both stacks', () => {
    const stack = createVertexHistory<string>()
    const seed = ['v1']
    stack.reset(seed)
    seed.push('v2')
    expect(stack.current()).toEqual(['v1'])
    stack.undo()
    stack.reset(['v3'])
    expect(stack.canRedo()).toBe(false)
    expect(stack.current()).toEqual(['v3'])
    stack.clear()
    expect(stack.size()).toBe(0)
    expect(stack.canUndo()).toBe(false)
    expect(stack.canRedo()).toBe(false)
  })

  it('routes keyboard edits to the live sketch and preserves committed feature history', () => {
    const undoVertex = vi.fn()
    const redoVertex = vi.fn()
    const refresh = vi.fn(async () => {})
    let rows = [feature]
    const { map, history } = withWorkspace((map) => {
      map.runtime.olMap = {} as NonNullable<typeof map.runtime.olMap>
      map.runtime.sketch = {
        undoVertex,
        redoVertex,
        exportFeatures: () => rows,
        importFeatures: (next: GisSketchFeature[]) => {
          rows = next
        },
        selectedId: () => undefined,
        selectById: vi.fn()
      } as unknown as OlSketchHandle
      return { map, history: useSketchHistory(map, refresh, () => true) }
    })
    history.syncSketchState()
    expect(history.canUndo.value).toBe(true)
    map.sketchDraft.value = { geometry: line, size: 1, canUndo: true, canRedo: false }
    const event = new KeyboardEvent('keydown', { key: 'z', ctrlKey: true, cancelable: true })
    history.onSketchKey(event)
    expect(event.defaultPrevented).toBe(true)
    expect(undoVertex).toHaveBeenCalledOnce()
    map.sketchDraft.value = { geometry: line, size: 0, canUndo: false, canRedo: true }
    expect(history.canUndo.value).toBe(false)
    expect(history.canRedo.value).toBe(true)
    history.onSketchKey(new KeyboardEvent('keydown', { key: 'z', metaKey: true, shiftKey: true }))
    expect(redoVertex).toHaveBeenCalledOnce()
    expect(map.featureRows.value).toEqual([feature])
    expect(refresh).toHaveBeenCalledOnce()
    map.sketchDraft.value = undefined
    history.stepHistory('undo')
    expect(map.featureRows.value).toEqual([])
    history.stepHistory('redo')
    expect(map.featureRows.value).toEqual([feature])
    history.resetHistory()
    expect(history.canUndo.value).toBe(false)
  })
})

describe('GIS theme colors', () => {
  function rootStyle() {
    const root = document.documentElement
    const initial = ['style', 'class', 'data-theme'].map(
      (key) => [key, root.getAttribute(key)] as const
    )
    cleanups.push(() => {
      for (const [key, value] of initial) {
        if (value == null) root.removeAttribute(key)
        else root.setAttribute(key, value)
      }
    })
    root.classList.remove('dark')
    root.removeAttribute('data-theme')
    return root
  }

  it('converts CSS token values to concrete RGB channels without leaking CSS syntax', () => {
    const root = rootStyle()
    root.style.setProperty('--el-color-primary', '#' + '123')
    root.style.setProperty('--el-color-danger', 'rgb(4 5 6 / 50%)')
    root.style.setProperty('--el-bg-color', 'rgb(7, 8, 9)')
    expect(resolveGisThemeColor('primary')).toBe('rgb(17, 34, 51)')
    expect(resolveGisThemeColor('--el-color-primary', 0.25)).toBe('rgba(17, 34, 51, 0.25)')
    expect(resolveGisThemeColor('danger')).toBe('rgba(4, 5, 6, 0.5)')
    expect(getGisThemePalette().backdrop).toBe('rgb(7, 8, 9)')
    expect(JSON.stringify(getGisThemePalette())).not.toContain('#')
  })

  it('uses distinct day and night defaults when variables are missing', () => {
    const root = rootStyle()
    const empty = document.createElement('div').style
    vi.spyOn(globalThis, 'getComputedStyle').mockReturnValue(empty)
    const day = getGisThemePalette()
    expect(day.dark).toBe(false)
    expect(day.primary).toMatch(/^rgb\(\d+, \d+, \d+\)$/)
    expect(resolveGisThemeColor('v1', 0.5)).toMatch(/^rgba\(.+, 0\.5\)$/)
    root.setAttribute('data-theme', 'dark')
    const night = getGisThemePalette()
    expect(night.dark).toBe(true)
    expect(night.background).not.toBe(day.background)
    expect(night.sketch).toBe(night.primary)
    expect(night.gradient).toEqual([night.primary, night.success, night.warning, night.danger])
  })

  it('notifies both subscribers on dark mode and disconnects after the last unsubscribe', async () => {
    const root = rootStyle()
    const disconnect = vi.spyOn(MutationObserver.prototype, 'disconnect')
    const first = vi.fn()
    const second = vi.fn()
    const offA = subscribeGisThemeChange(first)
    const offB = subscribeGisThemeChange(second)
    cleanups.push(offA, offB)
    root.classList.add('dark')
    await nextTick()
    expect(first).toHaveBeenCalledWith(expect.objectContaining({ dark: true }))
    expect(second).toHaveBeenCalledOnce()
    offA()
    expect(disconnect).not.toHaveBeenCalled()
    root.classList.remove('dark')
    await nextTick()
    expect(first).toHaveBeenCalledOnce()
    expect(second).toHaveBeenCalledTimes(2)
    offB()
    expect(disconnect).toHaveBeenCalledOnce()
    root.classList.add('dark')
    await nextTick()
    expect(second).toHaveBeenCalledTimes(2)
  })

  it('clamps alpha and preserves valid channels, including percentages', () => {
    expect(withGisColorAlpha('rgb(1, 2, 3)', -2)).toBe('rgba(1, 2, 3, 0)')
    expect(withGisColorAlpha('rgba(1, 2, 3, 0.2)', 2)).toBe('rgba(1, 2, 3, 1)')
    expect(withGisColorAlpha('rgb(100% 0% 0%)', 0.5)).toBe('rgba(255, 0, 0, 0.5)')
    expect(withGisColorAlpha('v1', NaN)).toMatch(/^rgba\(\d+, \d+, \d+, 1\)$/)
    expect(withGisColorAlpha('#' + '12345678', 0)).toBe('rgba(18, 52, 86, 0)')
  })
})

describe('spatial query and export', () => {
  it.each(['=', '+', '-', '@', '\t', '\r'])(
    'neutralizes leading %j before RFC escaping',
    (prefix) => {
      const cell = prefix + 'v1'
      expect(escapeCsvCell(cell)).toBe(prefix === '\r' ? '"\'\rv1"' : "'" + cell)
    }
  )

  it('escapes commas, quotes and CRLF, including unsafe property names', () => {
    expect(escapeCsvCell('v1,v2')).toBe('"v1,v2"')
    expect(escapeCsvCell('v"1')).toBe('"v""1"')
    expect(escapeCsvCell('v1\r\nv2')).toBe('"v1\r\nv2"')
    expect(escapeCsvCell(' =v1')).toBe("' =v1")
    expect(escapeCsvCell(null)).toBe('')
    const csv = toSpatialCsv([
      { id: 'r1', geometry: null, properties: { '=v1': '+v1' } },
      { id: 'r2', geometry: null, properties: { v2: 'v"2' } }
    ])
    expect(csv).toBe('id,geometryType,geometry,\'=v1,v2\r\nr1,,,\'+v1,\r\nr2,,,,"v""2"\r\n')
  })

  it('preserves GeoJSON attributes and summarizes geometry types', () => {
    const rows = [feature, { ...feature, id: 's2', geometry: line }]
    const features = spatialFeatures({ features: [null, ...rows] })
    expect(features).toEqual(rows)
    expect(countGeometryTypes(features)).toEqual({ Point: 1, LineString: 1 })
    expect(JSON.parse(toSpatialGeoJson(features))).toEqual({
      type: 'FeatureCollection',
      features: rows
    })
    expect(spatialFeatures(null)).toEqual([])
  })

  it('keeps the submitted radius and discards responses for an older layer', async () => {
    const set = vi.fn()
    const remove = vi.fn()
    const query = withWorkspace((map) => {
      map.runtime.overlays = { set, remove, fit: vi.fn() } as unknown as OlOverlayHandle
      return useSpatialQuery(map, { catalogLayers: ref([]), syncOverlayRows: vi.fn() })
    })
    const result = { features: [feature], count: 1, engine: 'v1' }
    api.fetchGisSpatialRadius.mockResolvedValue(result)
    query.queryLayerId.value = 's1'
    query.queryMeters.value = 500
    const pending = query.runQueryRadius()
    query.queryMeters.value = 1000
    await pending
    expect(api.fetchGisSpatialRadius).toHaveBeenCalledWith(
      expect.objectContaining({ layerId: 's1', meters: 500 })
    )
    expect(query.resultSummary.value).toMatchObject({
      mode: 'dwithin',
      meters: 500,
      count: 1,
      types: { Point: 1 }
    })
    expect(query.resultSummary.value?.features).toEqual([feature])
    const stale = query.runQueryRadius()
    query.queryLayerId.value = 's2'
    await stale
    expect(remove).toHaveBeenCalledOnce()
    expect(set).toHaveBeenCalledOnce()
    expect(query.queryBusy.value).toBe(false)
    expect(query.resultSummary.value).toBeUndefined()
  })
})

describe('3D Tiles controls', () => {
  it('normalizes opacity, absolute height offset and wireframe options', () => {
    expect(normalizeTilesetOptions()).toEqual({ heightOffset: 0, opacity: 1, wireframe: false })
    expect(normalizeTilesetOptions({ heightOffset: -3, opacity: -1, wireframe: true })).toEqual({
      heightOffset: -3,
      opacity: 0,
      wireframe: true
    })
    expect(normalizeTilesetOptions({ opacity: 2 }, 3)).toEqual({
      heightOffset: 3,
      opacity: 1,
      wireframe: false
    })
    expect(normalizeTilesetOptions({ heightOffset: Infinity, opacity: NaN })).toEqual(
      normalizeTilesetOptions()
    )
  })

  it('persists zero opacity and negative heights in a scene', () => {
    const row = {
      id: 'r1',
      name: 'v1',
      layerId: '1',
      kind: '3dtiles',
      heightOffset: -5,
      opacity: 0,
      wireframe: true
    }
    const spec = parseSceneJson(JSON.stringify({ overlayLayers: [row] }))
    expect(spec.overlayLayers?.[0]).toMatchObject(row)
  })

  it('applies absolute translation and style changes while keeping the same primitive', () => {
    const clone = vi.fn(() => 'v1')
    class Vector {
      constructor(
        public x: number,
        public y: number,
        public z: number
      ) {}
    }
    class Style {
      constructor(public value: { color: string }) {}
    }
    const engine = {
      Matrix4: { IDENTITY: { clone }, fromTranslation: (v: Vector) => v.z },
      Cartographic: { fromCartesian: () => undefined },
      Cartesian3: Vector,
      Cesium3DTileStyle: Style
    } as unknown as CesiumMod
    const target = { boundingSphere: { radius: 2 } } as unknown as CesiumTileset
    applyTilesetAppearance(engine, target, { heightOffset: -2, opacity: 0.5, wireframe: true })
    expect(target.modelMatrix).toBe(-2)
    expect(target.debugWireframe).toBe(true)
    expect(target.style).toMatchObject({ value: { color: "color('white', 0.5)" } })
    applyTilesetAppearance(engine, target, normalizeTilesetOptions())
    expect(target.modelMatrix).toBe('v1')
    expect(target.debugWireframe).toBe(false)
    expect(target.style).toMatchObject({ value: { color: "color('white', 1)" } })
  })

  it('flies to the bounding sphere with a radius-scaled range or the default view', async () => {
    vi.stubGlobal('requestAnimationFrame', undefined)
    const flyTo = vi.fn(async () => true)
    const viewer = {
      isDestroyed: () => false,
      scene: { requestRender: vi.fn() },
      flyTo
    } as unknown as CesiumViewer
    class Offset {
      constructor(
        public heading: number,
        public pitch: number,
        public range: number
      ) {}
    }
    const engine = {
      HeadingPitchRange: Offset,
      Math: { toRadians: (n: number) => (n * Math.PI) / 180 }
    } as unknown as CesiumMod
    const target = { boundingSphere: { radius: 4 } } as unknown as CesiumTileset
    flyToCesiumTileset(engine, viewer, target)
    await nextTick()
    expect(flyTo).toHaveBeenCalledWith(target, {
      duration: 1.2,
      offset: expect.objectContaining({ range: 12 })
    })
    const empty = { boundingSphere: { radius: 0 } } as unknown as CesiumTileset
    flyToCesiumTileset(engine, viewer, empty)
    await nextTick()
    expect(flyTo).toHaveBeenLastCalledWith(empty, { duration: 1.2 })
  })
})

describe('layer visibility', () => {
  const rows = [
    { id: 'r1', name: 'v1', kind: 's1', visible: false },
    { id: 'r2', name: 'v2', kind: 's2', visible: true },
    { id: 'r3', name: 'v3', kind: 's2', visible: true }
  ]

  it('filters both name and kind ignoring case and outer whitespace', () => {
    expect(filterLayers(rows, ' V1 ')).toEqual([rows[0]])
    expect(filterLayers(rows, 'S2')).toEqual(rows.slice(1))
    expect(filterLayers(rows, '')).toEqual(rows)
    expect(filterLayers(rows, 'v4')).toEqual([])
  })

  it('toggles all without mutating the original list', () => {
    expect([...nextLayerVisibility(rows, { all: true }).visibility.values()]).toEqual([
      true,
      true,
      true
    ])
    expect([...nextLayerVisibility(rows, { all: false }).visibility.values()]).toEqual([
      false,
      false,
      false
    ])
    expect(rows.map((row) => row.visible)).toEqual([false, true, true])
  })

  it('restores the initial snapshot after switching solo targets twice', () => {
    const first = nextLayerVisibility(rows, { solo: 'r1' })
    expect([...first.visibility.values()]).toEqual([true, false, false])
    const active = rows.map((row) => ({ ...row, visible: first.visibility.get(row.id)! }))
    const next = nextLayerVisibility(active, { solo: 'r3' }, first.solo)
    expect([...next.visibility.values()]).toEqual([false, false, true])
    const current = rows.map((row) => ({ ...row, visible: next.visibility.get(row.id)! }))
    const restored = nextLayerVisibility(current, { solo: 'r3' }, next.solo)
    expect([...restored.visibility.values()]).toEqual([false, true, true])
    expect(restored.solo).toBeUndefined()
    const manual = nextLayerVisibility(current, { id: 'r1', visible: true }, next.solo)
    expect([...manual.visibility.values()]).toEqual([true, true, true])
    expect(manual.solo).toBeUndefined()
  })
})

function readOwned(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name)
    if (entry.isDirectory()) return readOwned(path)
    return entry.isFile() ? [path] : []
  })
}

function containsAnyKeyword(code: string): boolean {
  const file = ts.createSourceFile('v1.ts', code, ts.ScriptTarget.Latest, false, ts.ScriptKind.TS)
  function visit(node: ts.Node): boolean {
    return node.kind === ts.SyntaxKind.AnyKeyword || !!ts.forEachChild(node, visitChild)
  }
  function visitChild(node: ts.Node): true | undefined {
    return visit(node) || undefined
  }
  return visit(file)
}

function leafKeys(obj: object, prefix = ''): string[] {
  return Object.entries(obj)
    .flatMap(([key, value]) =>
      typeof value === 'string' ? [prefix + key] : leafKeys(value, prefix + key + '.')
    )
    .sort()
}

describe('GIS source invariants', () => {
  it('keeps all owned source free of literal colors, unsafe markup, random IDs and explicit any types', () => {
    const files = ['lib', 'components', 'views/workspace'].flatMap((dir) =>
      readOwned('modules/gis/' + dir)
    )
    const errors: string[] = []
    for (const path of files) {
      const source = readFileSync(path, 'utf8')
      if (/#(?:[\da-f]{8}|[\da-f]{6}|[\da-f]{3,4})\b/i.test(source)) errors.push(path + ': color')
      if (/v-html\b|Math\s*\.\s*random\s*\(/.test(source)) errors.push(path + ': markup or ID')
      if (path.endsWith('.ts') && containsAnyKeyword(source)) errors.push(path + ': type')
      if (!path.endsWith('.vue')) continue
      const { descriptor, errors: issues } = parse(source, { filename: path })
      if (issues.length) errors.push(path + ': parse')
      for (const script of [descriptor.script, descriptor.scriptSetup]) {
        if (script && containsAnyKeyword(script.content)) errors.push(path + ': script type')
      }
      const template = descriptor.template?.content ?? ''
      for (const [, expr] of template.matchAll(/\s(?:[:@][\w.:-]+|v-[\w.:-]+)="([^"]+)"/g)) {
        if (containsAnyKeyword('const v = (' + expr + ')')) errors.push(path + ': directive type')
      }
      if (/<(?:svg|el-?icon|iconify-?icon)\b/i.test(template)) errors.push(path + ': icon')
      for (const [, attrs, body] of template.matchAll(
        /<(?:button|ElButton)\b((?:[^>"]|"[^"]*")*)>([\s\S]*?)<\/(?:button|ElButton)>/g
      )) {
        if (/\s:?icon=/.test(attrs) || /[×✓]/.test(body)) errors.push(path + ': button icon')
        if (!body.includes('{{') && !body.includes('<ArtSvgIcon'))
          errors.push(path + ': icon-only button')
      }
    }
    expect(files.length).toBeGreaterThan(0)
    expect(errors).toEqual([])
  })

  it('keeps all new messages in parity and English free of Han characters', () => {
    expect(leafKeys(zh.c6Gis3d)).toEqual(leafKeys(en.c6Gis3d))
    expect(leafKeys(en.c6Gis3d)).not.toHaveLength(0)
    expect(JSON.stringify(en.c6Gis3d)).not.toMatch(/\p{Script=Han}/u)
  })
})
