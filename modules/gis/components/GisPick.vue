<template>
  <div class="gis-pick">
    <div class="gis-pick-map-wrap">
      <div ref="host" class="gis-pick-map" data-testid="gis-pick-map"></div>
      <GisTileErrorHint :host="host" />
    </div>
    <div class="gis-pick-bar">
      <span class="gis-pick-addr" :title="label">{{ label }}</span>
      <ElButton
        data-gate-action="delete"
        v-if="picked"
        link
        type="danger"
        :disabled="disabled"
        @click="clear"
      >
        {{ $t('pages.gis.pickClear') }}
      </ElButton>
    </div>
  </div>
</template>

<script setup lang="ts">
  import { useActiveMap } from '@/gis/mapLifetime'
  import GisTileErrorHint from './GisTileErrorHint.vue'
  import { computed, ref, watch } from 'vue'
  import { useI18n } from 'vue-i18n'
  // 设计器 / 填报弹窗里单独使用时也要带上 OpenLayers 控件样式（否则缩放按钮、署名退化成纯文本）
  import 'ol/ol.css'
  import type { EventsKey } from 'ol/events'
  import { unByKey } from 'ol/Observable'
  import type Map from 'ol/Map'
  import { fetchGisReverse, fetchGisStatus, type GisProviderStatus } from '@/api/gis'
  import { rememberedOrFirst } from '@/gis/preferProvider'
  import { applyOlBasemap, disposeOlMap, createOlMap, pointerWgs84, setOlView } from '@/gis/olMap'
  import { attachOlOverlays, type OlOverlayHandle } from '@/gis/olOverlay'
  import { geoPointsToSketch } from '@/gis/trackHeat'
  import { DEFAULT_SCENE, type GisProviderCode } from '@/gis/types'

  export interface GisPickValue {
    lon: number
    lat: number
    address?: string
  }

  const props = defineProps<{
    modelValue?: GisPickValue | string | null
    value?: GisPickValue | string | null
    disabled?: boolean
  }>()

  const emit = defineEmits<{
    (e: 'update:modelValue', value: GisPickValue | null): void
    (e: 'change', value: GisPickValue | null): void
  }>()

  defineOptions({ name: 'GisPick', inheritAttrs: false })

  const { t } = useI18n()
  const host = ref<HTMLElement>()
  let map: Map | undefined
  let clickKey: EventsKey | undefined
  let pickSeq = 0
  let overlays: OlOverlayHandle | undefined
  let provider: GisProviderCode = DEFAULT_SCENE.baseMap.provider

  const inner = ref<GisPickValue | null>(null)

  const picked = computed(() => inner.value != null)
  const label = computed(() => {
    const v = inner.value
    if (!v) {
      return t('pages.gis.pickEmpty')
    }
    if (v.address) {
      return v.address
    }
    return `${v.lon.toFixed(4)}, ${v.lat.toFixed(4)}`
  })

  function parse(raw: unknown): GisPickValue | null {
    if (raw == null || raw === '') {
      return null
    }
    let obj: unknown = raw
    if (typeof raw === 'string') {
      try {
        obj = JSON.parse(raw)
      } catch {
        return null
      }
    }
    if (!obj || typeof obj !== 'object') {
      return null
    }
    const rec = obj as Record<string, unknown>
    const lon = Number(rec.lon ?? rec.lng ?? rec.longitude)
    const lat = Number(rec.lat ?? rec.latitude)
    if (!Number.isFinite(lon) || !Number.isFinite(lat)) {
      return null
    }
    return {
      lon,
      lat,
      address: rec.address ? String(rec.address) : undefined
    }
  }

  function emitValue(next: GisPickValue | null): void {
    inner.value = next
    emit('update:modelValue', next)
    emit('change', next)
    paint()
  }

  function paint(): void {
    if (!overlays) {
      return
    }
    const v = inner.value
    overlays.clear()
    if (!v) {
      return
    }
    overlays.set('pick', geoPointsToSketch([{ lon: v.lon, lat: v.lat }]), provider, {
      name: v.address || `${v.lon.toFixed(4)}, ${v.lat.toFixed(4)}`,
      kind: 'vector',
      themeToken: 'primary'
    })
  }

  function firstProvider(rows: GisProviderStatus[]): GisProviderCode {
    return rememberedOrFirst(rows)
  }

  const boot = async (current: () => boolean): Promise<void> => {
    if (!host.value) {
      return
    }
    try {
      // 静默探测：失败时下面退回默认底图，不弹 toast
      const status = await fetchGisStatus({ silent: true })
      if (!current()) return
      provider = firstProvider(status.providers || [])
    } catch {
      if (!current()) return
      provider = DEFAULT_SCENE.baseMap.provider
    }
    if (!host.value) return
    const center: [number, number] = inner.value
      ? [inner.value.lon, inner.value.lat]
      : DEFAULT_SCENE.view2d.center
    map = createOlMap(host.value, { center, zoom: inner.value ? 14 : 11 }, provider)
    applyOlBasemap(map, provider, 'img_label')
    overlays = attachOlOverlays(map)
    clickKey = map.on('singleclick', (evt) => {
      if (props.disabled || !map) {
        return
      }
      const wgs = pointerWgs84(map, evt.pixel, provider)
      if (!wgs) {
        return
      }
      void onPick(wgs[0], wgs[1])
    })
    paint()
  }

  const onPick = async (lon: number, lat: number): Promise<void> => {
    const seq = ++pickSeq
    const next: GisPickValue = { lon, lat }
    try {
      const rev = await fetchGisReverse(lon, lat, provider)
      if (rev?.address) {
        next.address = rev.address
      }
    } catch {
      // 无 Key / 逆地理失败仍保留坐标
    }
    if (seq !== pickSeq || !map || props.disabled) return
    setOlView(map, { center: [lon, lat], zoom: map?.getView().getZoom() ?? 14 }, provider)
    emitValue(next)
  }

  const clear = (): void => {
    ++pickSeq
    emitValue(null)
  }

  watch(
    () => props.modelValue ?? props.value,
    (raw) => {
      ++pickSeq
      const parsed = parse(raw)
      inner.value = parsed
      paint()
    },
    { immediate: true }
  )

  useActiveMap(boot, () => {
    ++pickSeq
    if (clickKey) unByKey(clickKey)
    clickKey = undefined
    overlays?.destroy()
    overlays = undefined
    if (map) disposeOlMap(map)
    map = undefined
  })
</script>

<style scoped>
  .gis-pick {
    width: 100%;
  }

  .gis-pick-map-wrap {
    position: relative;
  }

  .gis-pick-map {
    width: 100%;
    height: 240px;
    overflow: hidden;
    border: 1px solid var(--el-border-color);
    border-radius: 8px;
  }

  .gis-pick-bar {
    display: flex;
    gap: 8px;
    align-items: center;
    justify-content: space-between;
    margin-top: 8px;
  }

  .gis-pick-addr {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    font-size: 12px;
    color: var(--el-text-color-regular);
    white-space: nowrap;
  }
</style>
