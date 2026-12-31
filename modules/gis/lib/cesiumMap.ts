import { getGisThemePalette, withGisColorAlpha } from './gisThemeColors'
import type { TilesetOptions } from './tilesetOptions'
import type { GisProviderCode, GisSketchFeature, GisStyleCode, GisView3d } from './types'
import { layersForStyle, tileUrl } from './types'
import { fromDisplayLonLat, mapGisGeometry, toDisplayLonLat } from './coord'
import { useUserStore } from '@/store/modules/user'
import { attributionOf } from './attribution'
import { tileHealthFor, watchCesiumImagery } from './tileHealth'

type CesiumMod = typeof import('cesium')
type CesiumViewer = InstanceType<CesiumMod['Viewer']>

const released = new WeakSet<CesiumViewer>()
const imageryVersion = new WeakMap<CesiumViewer, number>()
const renderPumpState = new WeakMap<CesiumViewer, { rafId: number; remaining: number }>()

/**
 * requestRenderMode 下主动推进数帧渲染，确保切入三维、切换底图或移动相机后
 * Cesium 四叉树持续细化并把新到达的瓦片绘出，瓦片就绪后自动停泵节省 GPU。
 */
export function scheduleCesiumRender(viewer: CesiumViewer, maxFrames = 180): void {
  if (released.has(viewer) || viewer.isDestroyed()) return
  viewer.scene.requestRender()
  if (
    released.has(viewer) ||
    !Number.isFinite(maxFrames) ||
    maxFrames <= 0 ||
    typeof requestAnimationFrame !== 'function'
  ) {
    return
  }
  const existing = renderPumpState.get(viewer)
  if (existing) {
    existing.remaining = Math.max(existing.remaining, maxFrames)
    return
  }
  const state = { rafId: 0, remaining: maxFrames }
  renderPumpState.set(viewer, state)
  let settledFrames = 0
  const tick = () => {
    if (renderPumpState.get(viewer) !== state) return
    if (viewer.isDestroyed()) {
      renderPumpState.delete(viewer)
      return
    }
    viewer.scene.requestRender()
    if (renderPumpState.get(viewer) !== state) return
    state.remaining -= 1
    if (viewer.scene.globe?.tilesLoaded) {
      settledFrames += 1
    } else {
      settledFrames = 0
    }
    if (state.remaining <= 0 || settledFrames >= 2) {
      renderPumpState.delete(viewer)
      return
    }
    state.rafId = requestAnimationFrame(tick)
  }
  state.rafId = requestAnimationFrame(tick)
}

export async function loadCesium(): Promise<CesiumMod> {
  const base = import.meta.env.BASE_URL.endsWith('/')
    ? import.meta.env.BASE_URL
    : `${import.meta.env.BASE_URL}/`
  ;(globalThis as unknown as { CESIUM_BASE_URL?: string }).CESIUM_BASE_URL = `${base}cesiumStatic/`
  const Cesium = await import('cesium')
  await import('cesium/Build/Cesium/Widgets/widgets.css')
  Cesium.Ion.defaultAccessToken = ''
  return Cesium
}

const stopProgress = new WeakMap<CesiumViewer, () => void>()

export function releaseCesiumResources(viewer: CesiumViewer): void {
  if (released.has(viewer)) return
  released.add(viewer)
  imageryVersion.delete(viewer)
  const state = renderPumpState.get(viewer)
  if (state) cancelAnimationFrame(state.rafId)
  renderPumpState.delete(viewer)
  stopProgress.get(viewer)?.()
  stopProgress.delete(viewer)
  if (!viewer.isDestroyed()) {
    tileHealthFor(viewer.container).setRetry(undefined)
    viewer.container.querySelector('.gis-cesium-credit')?.remove()
    viewer.camera.cancelFlight()
  }
  const debug = globalThis as typeof globalThis & { __cesiumViewer?: CesiumViewer }
  if (debug.__cesiumViewer === viewer) delete debug.__cesiumViewer
}

export function createCesiumViewer(container: HTMLElement, Cesium: CesiumMod): CesiumViewer {
  // 底图版权归属：Cesium 自带的 credit 显示依赖其 lightbox，这里用自己的角标，纯文本显示
  const credit = document.createElement('div')
  credit.className = 'gis-cesium-credit'
  credit.style.cssText =
    'position:absolute;right:4px;bottom:2px;z-index:2;font-size:11px;line-height:16px;' +
    'padding:0 4px;background:var(--el-bg-color);color:var(--el-text-color-primary);white-space:nowrap;'
  const viewer = new Cesium.Viewer(container, {
    animation: false,
    timeline: false,
    geocoder: false,
    homeButton: false,
    sceneModePicker: false,
    baseLayerPicker: false,
    navigationHelpButton: false,
    fullscreenButton: false,
    infoBox: false,
    selectionIndicator: false,
    creditContainer: document.createElement('div'),
    baseLayer: false,
    terrain: undefined,
    requestRenderMode: true,
    maximumRenderTimeChange: Infinity
  })
  container.appendChild(credit)
  const stop = viewer.scene.globe?.tileLoadProgressEvent.addEventListener((queueLen: number) => {
    if (released.has(viewer) || viewer.isDestroyed()) return
    if (queueLen > 0) {
      scheduleCesiumRender(viewer, 120)
    } else {
      viewer.scene.requestRender()
    }
  })
  if (stop) stopProgress.set(viewer, stop)
  if (import.meta.env.DEV) {
    // 三维问题只能靠相机与切片状态定位，开发态挂个句柄给调试和 e2e 用
    ;(globalThis as unknown as { __cesiumViewer?: CesiumViewer }).__cesiumViewer = viewer
  }
  return viewer
}

export function applyCesiumBasemap(
  Cesium: CesiumMod,
  viewer: CesiumViewer,
  provider: GisProviderCode,
  style: GisStyleCode
): void {
  const version = (imageryVersion.get(viewer) ?? 0) + 1
  imageryVersion.set(viewer, version)
  const current = () => imageryVersion.get(viewer) === version && !viewer.isDestroyed()
  viewer.imageryLayers.removeAll()
  const health = tileHealthFor(viewer.container)
  health.reset()
  health.setRetry(() => applyCesiumBasemap(Cesium, viewer, provider, style))
  const token = useUserStore().accessToken
  const text = attributionOf(provider)
  for (const layer of layersForStyle(style, provider)) {
    const url = new Cesium.Resource({
      url: tileUrl(provider, layer, '{z}', '{x}', '{y}'),
      headers: token ? { Authorization: token } : {}
    })
    const imagery = new Cesium.UrlTemplateImageryProvider({
      url,
      tilingScheme: new Cesium.WebMercatorTilingScheme(),
      maximumLevel: 18
    })
    watchCesiumImagery(imagery, health, current)
    const trackedReq = imagery.requestImage.bind(imagery)
    const triggerRender = () => {
      if (current()) {
        viewer.scene.requestRender()
      }
    }
    imagery.requestImage = (...args: Parameters<typeof trackedReq>) => {
      const res = trackedReq(...args)
      if (res && typeof (res as Promise<unknown>).then === 'function') {
        void (res as Promise<unknown>).then(triggerRender, triggerRender)
      }
      return res
    }
    viewer.imageryLayers.addImageryProvider(imagery)
  }
  const corner = viewer.container.querySelector<HTMLElement>('.gis-cesium-credit')
  if (corner) {
    corner.textContent = text
    corner.style.display = text ? '' : 'none'
  }
  scheduleCesiumRender(viewer, 240)
}

export function flyCesiumTo(
  Cesium: CesiumMod,
  viewer: CesiumViewer,
  view: GisView3d,
  provider: GisProviderCode
): void {
  const [lon, lat] = toDisplayLonLat([view.lon, view.lat], provider)
  const target = Cesium.Cartesian3.fromDegrees(lon, lat, 0)
  const heading = Cesium.Math.toRadians(view.heading ?? 0)
  const pitch = Cesium.Math.toRadians(view.pitch ?? -55)
  const range = Math.max(800, Number(view.height) || 18000)
  viewer.camera.lookAt(target, new Cesium.HeadingPitchRange(heading, pitch, range))
  viewer.camera.lookAtTransform(Cesium.Matrix4.IDENTITY)
  scheduleCesiumRender(viewer, 240)
}

export function readCesiumView(
  Cesium: CesiumMod,
  viewer: CesiumViewer,
  provider: GisProviderCode
): GisView3d {
  const canvas = viewer.scene.canvas
  const centerRay =
    canvas.clientWidth > 0 && canvas.clientHeight > 0
      ? viewer.camera.getPickRay(
          new Cesium.Cartesian2(canvas.clientWidth / 2, canvas.clientHeight / 2)
        )
      : undefined
  const hit = centerRay ? viewer.scene.globe?.pick(centerRay, viewer.scene) : undefined
  const carto = hit ? Cesium.Cartographic.fromCartesian(hit) : viewer.camera.positionCartographic
  const display: [number, number] = [
    Cesium.Math.toDegrees(carto.longitude),
    Cesium.Math.toDegrees(carto.latitude)
  ]
  const [lon, lat] = fromDisplayLonLat(display, provider)
  const range = hit
    ? Cesium.Cartesian3.distance(viewer.camera.position, hit)
    : viewer.camera.positionCartographic.height
  return {
    lon: Number(lon.toFixed(6)),
    lat: Number(lat.toFixed(6)),
    height: Math.round(range),
    heading: Number(Cesium.Math.toDegrees(viewer.camera.heading).toFixed(2)),
    pitch: Number(Cesium.Math.toDegrees(viewer.camera.pitch).toFixed(2))
  }
}

export async function syncCesiumSketch(
  Cesium: CesiumMod,
  viewer: CesiumViewer,
  features: GisSketchFeature[],
  provider: GisProviderCode,
  previous?: InstanceType<CesiumMod['DataSource']>,
  current: () => boolean = () => true
): Promise<InstanceType<CesiumMod['DataSource']> | undefined> {
  const owns = () => current() && !viewer.isDestroyed()
  if (!owns()) return
  const visible = features.filter((f) => f.properties.visible !== false && f.geometry)
  if (!visible.length) {
    if (previous) viewer.dataSources.remove(previous, true)
    if (!viewer.isDestroyed()) {
      viewer.scene.requestRender()
    }
    return undefined
  }
  const display = visible.map((feat) => ({
    ...feat,
    geometry: mapGisGeometry(feat.geometry, (ll) => toDisplayLonLat(ll, provider))
  }))
  const theme = getGisThemePalette()
  const ds = await Cesium.GeoJsonDataSource.load(
    { type: 'FeatureCollection', features: display },
    {
      clampToGround: true,
      stroke: Cesium.Color.fromCssColorString(theme.sketch),
      strokeWidth: 3,
      fill: Cesium.Color.fromCssColorString(withGisColorAlpha(theme.sketch, 0.28))
    }
  )
  if (!owns()) return
  for (const entity of ds.entities.values) {
    if (entity.billboard) {
      entity.billboard = undefined
      entity.point = new Cesium.PointGraphics({
        pixelSize: 10,
        color: Cesium.Color.fromCssColorString(theme.sketch),
        outlineColor: Cesium.Color.fromCssColorString(theme.background),
        outlineWidth: 2
      })
    }
  }
  await viewer.dataSources.add(ds)
  if (!owns()) {
    if (!viewer.isDestroyed()) viewer.dataSources.remove(ds, true)
    return
  }
  if (previous) viewer.dataSources.remove(previous, true)
  viewer.scene.requestRender()
  return ds
}

type CesiumTileset = InstanceType<CesiumMod['Cesium3DTileset']>

/** 面要素挤出白模时的兜底楼高（米），属性里没有高度信息时用它 */
const EXTRUDE_FALLBACK_M = 30

/**
 * 把面要素挤成白模。高度依次取属性 height / 楼层数 ×3.4 / 兜底值，
 * 关掉时清空 extrudedHeight 回落成贴地面片。
 */
export function setCesiumExtrude(
  Cesium: CesiumMod,
  dataSource: InstanceType<CesiumMod['DataSource']> | undefined,
  enabled: boolean
): number {
  if (!dataSource) {
    return 0
  }
  const now = Cesium.JulianDate.now()
  let count = 0
  for (const entity of dataSource.entities.values) {
    if (!entity.polygon) {
      continue
    }
    if (!enabled) {
      entity.polygon.extrudedHeight = undefined
      continue
    }
    const props = (entity.properties?.getValue(now) ?? {}) as Record<string, unknown>
    const height = Number(props.height ?? NaN)
    const floors = Number(props.floors ?? NaN)
    const meters =
      Number.isFinite(height) && height > 0
        ? height
        : Number.isFinite(floors) && floors > 0
          ? floors * 3.4
          : EXTRUDE_FALLBACK_M
    entity.polygon.extrudedHeight = new Cesium.ConstantProperty(meters)
    count += 1
  }
  return count
}

/** 点选三维模型得到的属性行，用于 HUD 展示 */
export interface TilesetPick {
  properties: Array<{ key: string; value: string }>
}

/**
 * 加载 3D Tiles 切片。仅同源后端鉴权路径（以单斜杠 "/" 开头且非 "//"）附带 Authorization，
 * 严禁把登录令牌外泄给任意第三方 3D Tiles 域名。
 */
export async function loadCesiumTileset(
  Cesium: CesiumMod,
  viewer: CesiumViewer,
  spec: { url: string; maximumScreenSpaceError: number; heightOffset: number },
  current: () => boolean = () => true
): Promise<CesiumTileset | undefined> {
  if (!current() || viewer.isDestroyed()) return
  const sameOriginPath = spec.url.startsWith('/') && !spec.url.startsWith('//')
  const token = sameOriginPath ? useUserStore().accessToken : ''
  const resource = new Cesium.Resource({
    url: spec.url,
    headers: token ? { Authorization: token } : {}
  })
  const options = {
    maximumScreenSpaceError: spec.maximumScreenSpaceError,
    enableDebugWireframe: true
  }
  const tileset = await Cesium.Cesium3DTileset.fromUrl(resource, options)
  let attached = false
  try {
    if (!current() || viewer.isDestroyed()) return
    applyTilesetHeightOffset(Cesium, tileset, spec.heightOffset)
    viewer.scene.primitives.add(tileset)
    attached = true
    return tileset
  } finally {
    if (!attached && !tileset.isDestroyed()) tileset.destroy()
  }
}

/** 切片贴地高度不准时整体抬降 */
export function applyTilesetHeightOffset(
  Cesium: CesiumMod,
  tileset: CesiumTileset,
  offset: number
): void {
  if (!offset) {
    tileset.modelMatrix = Cesium.Matrix4.IDENTITY.clone()
    return
  }
  const center = Cesium.Cartographic.fromCartesian(tileset.boundingSphere.center)
  if (!center) {
    tileset.modelMatrix = Cesium.Matrix4.fromTranslation(new Cesium.Cartesian3(0, 0, offset))
    return
  }
  const surface = Cesium.Cartesian3.fromRadians(center.longitude, center.latitude, 0)
  const target = Cesium.Cartesian3.fromRadians(center.longitude, center.latitude, offset)
  const translation = Cesium.Cartesian3.subtract(target, surface, new Cesium.Cartesian3())
  tileset.modelMatrix = Cesium.Matrix4.fromTranslation(translation)
}

const appearances = new WeakMap<CesiumTileset, TilesetOptions>()

/** Apply absolute offsets and a neutral alpha multiplier without reloading tile content. */
export function applyTilesetAppearance(
  Cesium: CesiumMod,
  tileset: CesiumTileset,
  options: TilesetOptions
): void {
  const previous = appearances.get(tileset)
  if (previous?.heightOffset !== options.heightOffset) {
    applyTilesetHeightOffset(Cesium, tileset, options.heightOffset)
  }
  if (previous?.wireframe !== options.wireframe) tileset.debugWireframe = options.wireframe
  if ((previous?.opacity ?? 1) !== options.opacity) {
    tileset.style = new Cesium.Cesium3DTileStyle({
      color: `color('white', ${options.opacity})`
    })
  }
  appearances.set(tileset, { ...options })
}

export function removeCesiumTileset(viewer: CesiumViewer, tileset: CesiumTileset): void {
  viewer.scene.primitives.remove(tileset)
}

/**
 * 相机飞到切片包围球，避免用户切到三维后对着空地找模型。
 * 默认 flyTo 会贴到包围球边上（近到只看得见一面墙），这里按半径退开并压一个俯角。
 */
export function flyToCesiumTileset(
  Cesium: CesiumMod,
  viewer: CesiumViewer,
  tileset: CesiumTileset
): void {
  const radius = tileset.boundingSphere?.radius || 0
  const offset = radius
    ? new Cesium.HeadingPitchRange(
        Cesium.Math.toRadians(20),
        Cesium.Math.toRadians(-35),
        radius * 3
      )
    : undefined
  scheduleCesiumRender(viewer, 90)
  void viewer.flyTo(tileset, offset ? { duration: 1.2, offset } : { duration: 1.2 }).then(
    () => scheduleCesiumRender(viewer, 45),
    () => {
      /* viewer 关闭时飞行可能被取消 */
    }
  )
}

/**
 * 地形开关。Cesium 默认是平椭球，真高程要接 quantized-mesh 服务，
 * 地址由后端 `/gis/status` 的 `terrainUrl` 下发（sys_param `gis.terrain.url`）；
 * 没配地址时前端应把开关置灰，这里也直接回落平地形。
 */
export async function setCesiumTerrain(
  Cesium: CesiumMod,
  viewer: CesiumViewer,
  enabled: boolean,
  terrainUrl?: string,
  current: () => boolean = () => true
): Promise<boolean> {
  if (!current() || viewer.isDestroyed()) return false
  if (!enabled || !terrainUrl) {
    viewer.scene.terrainProvider = new Cesium.EllipsoidTerrainProvider()
    viewer.scene.globe.depthTestAgainstTerrain = false
    scheduleCesiumRender(viewer, 45)
    return false
  }
  const token = useUserStore().accessToken
  const resource = new Cesium.Resource({
    url: terrainUrl,
    headers: terrainUrl.startsWith('/') && token ? { Authorization: token } : {}
  })
  const provider = await Cesium.CesiumTerrainProvider.fromUrl(resource, {
    requestVertexNormals: true
  })
  if (!current() || viewer.isDestroyed()) return false
  viewer.scene.terrainProvider = provider
  // 深度测试跟着地形开，否则贴地要素会从山体里透出来
  viewer.scene.globe.depthTestAgainstTerrain = true
  scheduleCesiumRender(viewer, 60)
  return true
}

/**
 * 读取点选到的三维要素属性。b3dm 的 Batch Table 属性通过 Cesium3DTileFeature 暴露。
 */
export function readTilesetPick(Cesium: CesiumMod, picked: unknown): TilesetPick | undefined {
  if (!(picked instanceof Cesium.Cesium3DTileFeature)) {
    return undefined
  }
  const properties = picked
    .getPropertyIds()
    .map((key) => ({ key, value: String(picked.getProperty(key) ?? '') }))
    .filter((row) => row.value !== '')
  return properties.length ? { properties } : undefined
}

export type { CesiumMod, CesiumTileset, CesiumViewer }
