import request from '@/utils/http'
import { HttpError, showError } from '@/utils/http/error'
import { ApiStatus } from '@/utils/http/status'
import { rememberAttributions } from './lib/attribution'

export type GisId = string | number

export interface GisProviderStatus {
  provider: string
  configured: boolean
  enabled: boolean
  id?: number
  /** 底图版权归属文本（纯文本），地图右下角显示 */
  attribution?: string
  /** 自定义瓦片的最大缩放级别 */
  maxZoom?: number | null
}

export interface GisXyzTemplate {
  url: string
  subdomains: string[]
  attribution: string
  maxZoom: number
  code?: string
}

export interface GisXyzConfig {
  available: boolean
  allowedHosts: string[]
  usingDefault: boolean
  current: GisXyzTemplate | null
  presets: GisXyzTemplate[]
}

export interface GisProviderTestResult {
  ok: boolean
  status?: number
  bytes?: number
  millis?: number
  message?: string
}

export interface GisStatus {
  enabled: boolean
  providers: GisProviderStatus[]
  /** quantized-mesh 地形服务地址，空串表示未配置，三维地形开关应置灰 */
  terrainUrl?: string
  /** 随包发布的内置三维切片 code */
  tilesets?: string[]
}

export interface GisProviderRow {
  id?: number
  provider: string
  enabled?: number
  extraJson?: string
  remark?: string
}

export interface GisScene {
  id?: GisId
  name: string
  sceneJson?: string
  status?: number
  remark?: string
}

/** GIS 模块未启用时的空状态（与 enabled:false 的响应等价） */
function gisDisabledStatus(): GisStatus {
  return { enabled: false, providers: [], terrainUrl: '', tilesets: [] }
}

/** HTTP 404，或 HTTP 200 + 信封 code 404 */
function isNotFound(err: unknown): boolean {
  return (
    err instanceof HttpError &&
    (err.code === ApiStatus.notFound || err.bizCode === ApiStatus.notFound)
  )
}

/**
 * silent：静默探测，失败不弹 toast（由调用方展示页内错误态）
 *
 * 防御性容错：后端关闭 GIS 时 /system/gis/status 返回 200 + enabled:false；
 * 万一拿到 404（旧后端、网关或路由缺失），也按「模块未启用」兜底处理，
 * 不弹错，页面显示已有的「模块未开启」空态。
 * 其余错误保持原行为：非 silent 弹 toast；401 由拦截器登出；取消不提示。
 */
let inflightStatus: Promise<GisStatus> | null = null

export function fetchGisStatus(opts: { silent?: boolean } = {}) {
  const req =
    inflightStatus ??
    (inflightStatus = request
      .get<GisStatus>({
        url: '/api/system/gis/status',
        // 先统一静默，404 之外的错误下面按 silent 自行提示
        showErrorMessage: false
      })
      .catch((err: unknown): GisStatus => {
        if (isNotFound(err)) {
          return gisDisabledStatus()
        }
        throw err
      })
      .then((status) => {
        rememberAttributions(status?.providers)
        return status
      })
      .finally(() => {
        inflightStatus = null
      }))

  return req.catch((err: unknown): never => {
    if (
      !opts.silent &&
      err instanceof HttpError &&
      !err.canceled &&
      err.code !== ApiStatus.unauthorized
    ) {
      showError(err, true)
    }
    throw err
  })
}

/** 自定义瓦片：当前配置、预设与部署白名单 */
export function fetchGisXyzConfig() {
  return request.get<GisXyzConfig>({ url: '/api/system/gis/provider/xyz' })
}

/** 测试取一张瓦片（可带未保存的草稿 extraJson） */
export function fetchTestGisProvider(data: Record<string, unknown>) {
  return request.post<GisProviderTestResult>({ url: '/api/system/gis/provider/test', data })
}

export function fetchGisProviderList() {
  return request.get<GisProviderRow[]>({ url: '/api/system/gis/provider/list' })
}

export function fetchSaveGisProvider(data: Record<string, unknown>) {
  return request.post<void>({
    url: '/api/system/gis/provider/submit',
    data,
    showSuccessMessage: true
  })
}

export function fetchRemoveGisProvider(ids: number[]) {
  return request.post<void>({
    url: '/api/system/gis/provider/remove',
    data: ids,
    showSuccessMessage: true
  })
}

export function fetchGisScenePage(params: Record<string, unknown>) {
  return request.get<{ records: GisScene[]; totalRow: number; total?: number }>({
    url: '/api/system/gis/scene/page',
    params
  })
}

export function fetchGisSceneDetail(id: GisId) {
  return request.get<GisScene>({ url: `/api/system/gis/scene/detail/${id}` })
}

export function fetchSaveGisScene(data: GisScene) {
  return request.post<GisScene>({
    url: '/api/system/gis/scene/submit',
    data,
    showSuccessMessage: true
  })
}

export function fetchRemoveGisScene(ids: GisId[]) {
  return request.post<void>({
    url: '/api/system/gis/scene/remove',
    data: ids,
    showSuccessMessage: true
  })
}

export interface GisPoi {
  name: string
  address?: string
  lon: number
  lat: number
  kind?: string
}

export interface GisReverse {
  lon: number
  lat: number
  address?: string
  province?: string
  city?: string
  county?: string
  poi?: string
}

export function fetchGisSearch(params: {
  q: string
  lon?: number
  lat?: number
  provider: string
}) {
  return request.get<GisPoi[]>({ url: '/api/system/gis/search', params })
}

export function fetchGisReverse(lon: number, lat: number, provider: string) {
  return request.get<GisReverse>({ url: '/api/system/gis/reverse', params: { lon, lat, provider } })
}

export interface GisLayerRow {
  id?: GisId
  name: string
  kind?: string
  crs?: string
  dataJson?: string
  styleJson?: string
  featureCount?: number
  bbox?: string
  status?: number
  remark?: string
  /** 最近更新时间（基类字段），用作瓦片缓存版本 */
  updateTime?: string
  /** 入库时被自动修复的几何说明，仅 submit 响应带回，不落库 */
  warnings?: string[]
}

export function fetchGisLayerPage(params: Record<string, unknown>) {
  return request.get<{ records: GisLayerRow[]; totalRow: number }>({
    url: '/api/system/gis/layer/page',
    params
  })
}

export function fetchGisLayerList() {
  return request.get<GisLayerRow[]>({ url: '/api/system/gis/layer/list' })
}

export function fetchGisLayerDetail(id: GisId) {
  return request.get<GisLayerRow>({ url: `/api/system/gis/layer/detail/${id}` })
}

export interface GisIngestResult {
  count: number
  features: unknown[]
  crs: string
}

export function fetchGisLayerIngest(payload: unknown) {
  return request.post<GisIngestResult>({
    url: '/api/system/gis/layer/ingest',
    data: payload
  })
}

/**
 * 原文入站：KML / GPX 等带标签的格式必须以 text/plain 发。
 * 走 JSON body 的话，后端全局 XSS 反序列化器会按富文本把标签剥掉，解析不出任何要素。
 */
export function fetchGisLayerIngestText(raw: string) {
  return request.post<GisIngestResult>({
    url: '/api/system/gis/layer/ingest',
    data: raw,
    headers: { 'Content-Type': 'text/plain;charset=UTF-8' }
  })
}

/** 非 JSON 原文（WKT / CSV / KML / GPX）走原文通道，GeoJSON 仍走 JSON */
export function ingestAny(payload: unknown) {
  if (typeof payload === 'string') {
    return fetchGisLayerIngestText(payload)
  }
  return fetchGisLayerIngest(payload)
}

export function fetchSaveGisLayer(data: Record<string, unknown>) {
  return request.post<GisLayerRow>({
    url: '/api/system/gis/layer/submit',
    data,
    showSuccessMessage: true
  })
}

export function fetchRemoveGisLayer(ids: GisId[]) {
  return request.post<void>({
    url: '/api/system/gis/layer/remove',
    data: ids,
    showSuccessMessage: true
  })
}

export interface GisAnalyzeResult {
  op: string
  crs?: string
  metrics?: Record<string, number | boolean | string>
  collection?: { count?: number; features?: unknown[]; bbox?: number[] }
  /** 图层查询 Java 回落路径跳过的极区 / 跨 180° 要素数 */
  skipped?: number
}

export function fetchGisAnalyze(data: Record<string, unknown>) {
  return request.post<GisAnalyzeResult>({ url: '/api/system/gis/geo/analyze', data })
}

export interface GisDemoMeta {
  code: string
  title: string
  summary?: string
  kind?: string
  count?: number
  group?: string
  ui?: string
}

export function fetchGisDemoList() {
  return request.get<GisDemoMeta[]>({ url: '/api/system/gis/demo/list' })
}

export function fetchGisDemo(code: string) {
  return request.get<{ count?: number; features?: unknown[] }>({
    url: `/api/system/gis/demo/${code}`
  })
}

/** 空间查询结果：GeoJSON FeatureCollection + 执行引擎与是否被截断 */
export interface GisSpatialResult {
  type: string
  features: unknown[]
  count: number
  /** postgis 表示下沉数据库执行，java 表示回落内存执行 */
  engine: 'postgis' | 'java'
  truncated: boolean
  /** Java 回落路径跳过的极区 / 跨 180° 要素数（PostGIS 路径不带） */
  skipped?: number
}

export interface GisSpatialStatus {
  postgis: boolean
  mvt: boolean
  limitMax: number
}

export function fetchGisSpatialStatus() {
  return request.get<GisSpatialStatus>({ url: '/api/system/gis/spatial/status' })
}

export function fetchGisSpatialBbox(params: {
  layerId: GisId
  minLon: number
  minLat: number
  maxLon: number
  maxLat: number
  limit?: number
  engine?: 'java'
}) {
  return request.get<GisSpatialResult>({ url: '/api/system/gis/spatial/bbox', params })
}

export function fetchGisSpatialRadius(params: {
  layerId: GisId
  lon: number
  lat: number
  meters: number
  limit?: number
  engine?: 'java'
}) {
  return request.get<GisSpatialResult>({ url: '/api/system/gis/spatial/radius', params })
}

export function fetchGisSpatialNearest(params: {
  layerId: GisId
  lon: number
  lat: number
  limit?: number
  engine?: 'java'
}) {
  return request.get<GisSpatialResult>({ url: '/api/system/gis/spatial/nearest', params })
}

export function fetchGisSpatialIntersects(data: {
  layerId: GisId
  geometry: unknown
  limit?: number
  engine?: 'java'
}) {
  return request.post<GisSpatialResult>({ url: '/api/system/gis/spatial/intersects', data })
}

export function fetchGisSpatialContains(data: {
  layerId: GisId
  geometry: unknown
  limit?: number
  engine?: 'java'
}) {
  return request.post<GisSpatialResult>({ url: '/api/system/gis/spatial/contains', data })
}

export function fetchGisSpatialBuffer(data: {
  layerId: GisId
  distance: number
  limit?: number
  engine?: 'java'
}) {
  return request.post<GisSpatialResult>({ url: '/api/system/gis/spatial/buffer', data })
}

/**
 * 矢量瓦片模板地址（交给 OpenLayers 拼 z/x/y）。
 * layerId 保持字符串：雪花 ID 有 18 位，转成 number 会丢精度。
 */
export function gisMvtUrlTemplate(layerId: GisId, version?: string): string {
  const base = `/api/system/gis/spatial/mvt/${layerId}/{z}/{x}/{y}`
  // 图层更新后 URL 版本变化，绕开后端 5 分钟 Cache-Control 的旧瓦片（审计 52）
  return version ? `${base}?v=${encodeURIComponent(version)}` : base
}
