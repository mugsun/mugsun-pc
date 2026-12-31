<!-- 场景列表：全幅地图预览 + 左侧 HUD 目录。 -->
<template>
  <div class="gis-shell art-full-height">
    <div class="gis-map-shell gis-map-shell--panel">
      <GisBasemapEmpty />
      <GisTileErrorHint :host="mapHost" />
      <div ref="mapHost" class="gis-map"></div>
      <ElButton
        data-gate-ignore="shell"
        size="small"
        class="gis-mobile-toggle"
        @click="panelOpen = !panelOpen"
      >
        <ArtSvgIcon :icon="panelOpen ? 'ri:close-line' : 'ri:menu-line'" class="btn-icon" />
        {{ panelOpen ? $t('pages.gis.panelToggleClose') : $t('pages.gis.panelToggleOpen') }}
      </ElButton>
      <aside class="gis-hud gis-hud-panel" :class="{ 'is-mobile-collapsed': !panelOpen }">
        <div class="gis-hud-head">
          <ElInput
            v-model="keyword"
            clearable
            size="small"
            :placeholder="$t('pages.gis.sceneNamePlaceholder')"
            class="gis-hud-search"
            @keyup.enter="onSearch"
            @clear="onSearch"
          />
          <ElButton data-gate-action="query" size="small" @click="onSearch"
            ><ArtSvgIcon icon="ri:search-line" class="btn-icon" />{{
              $t('table.searchBar.search')
            }}</ElButton
          >
          <ElButton
            data-gate-action="create"
            v-perm="'gis:scene:save'"
            size="small"
            type="primary"
            @click="goNew"
            ><ArtSvgIcon icon="ri:add-line" class="btn-icon" />{{
              $t('pages.gis.newScene')
            }}</ElButton
          >
        </div>
        <div v-if="!loading && !rows.length" class="gis-panel-empty">
          <ArtEmptyState
            :scene="searching ? 'empty-search' : 'empty-data'"
            size="compact"
            :description="
              searching ? $t('pages.gis.emptySceneSearch') : $t('pages.gis.emptySceneList')
            "
          />
        </div>
        <ul v-else v-loading="loading" class="gis-list">
          <li
            v-for="row in rows"
            :key="String(row.id)"
            class="gis-list-row gis-scene-row"
            :class="{ 'is-on': String(row.id) === selectedId }"
            @click="preview(row)"
          >
            <span class="gis-list-name" :title="row.name">{{ row.name }}</span>
            <span class="gis-list-meta">{{ overlayHint(row) }}</span>
            <span class="gis-scene-ops">
              <ElButton data-gate-action="edit" link type="primary" @click.stop="open(row)"
                ><ArtSvgIcon icon="ri:external-link-line" class="btn-icon" />{{
                  $t('pages.gis.openScene')
                }}</ElButton
              >
              <ElButton
                data-gate-action="delete"
                v-perm="'gis:scene:remove'"
                link
                type="danger"
                @click.stop="remove(row)"
              >
                <ArtSvgIcon icon="ri:delete-bin-line" class="btn-icon" />{{
                  $t('pages.gis.featDelete')
                }}
              </ElButton>
            </span>
          </li>
        </ul>
        <div v-if="total > 0" class="gis-hud-pager">
          <ElPagination
            background
            small
            layout="total, prev, pager, next"
            :total="total"
            :page-size="pageSize"
            :current-page="pageNum"
            @current-change="onPage"
          />
        </div>
      </aside>
      <GisCoach>{{ $t('pages.gis.sceneCoach') }}</GisCoach>
    </div>
  </div>
</template>

<script setup lang="ts">
  import GisBasemapEmpty from '../../components/GisBasemapEmpty.vue'
  import GisTileErrorHint from '../../components/GisTileErrorHint.vue'
  import GisCoach from '../../components/GisCoach.vue'
  import ArtEmptyState from '@/components/core/others/art-empty-state/index.vue'
  import { nextTick, onActivated, onBeforeUnmount, onDeactivated, onMounted, ref } from 'vue'
  import { useI18n } from 'vue-i18n'
  import { useRouter, onBeforeRouteLeave } from 'vue-router'
  import { ElMessageBox } from 'element-plus'
  import { fetchGisScenePage, fetchGisStatus, fetchRemoveGisScene, type GisScene } from '@/api/gis'
  import { useMapLifetime } from '@/gis/mapLifetime'
  import { bootLabMap, type LabMapBag } from '@/gis/labBoot'
  import { rememberedOrFirst } from '@/gis/preferProvider'
  import { paintSceneOnMap } from '@/gis/paintLayer'
  import { parseSceneJson } from '@/gis/types'

  defineOptions({ name: 'GisScene' })

  const { t } = useI18n()
  const router = useRouter()
  const mapHost = ref<HTMLElement>()
  const panelOpen = ref(false)
  const loading = ref(false)
  const rows = ref<GisScene[]>([])
  const total = ref(0)
  const pageNum = ref(1)
  const pageSize = 20
  const keyword = ref('')
  const searching = ref(false)
  const selectedId = ref('')
  const lifetime = useMapLifetime()
  let bag: LabMapBag | undefined

  const overlayHint = (row: GisScene): string => {
    const spec = parseSceneJson(row.sceneJson)
    const sketch = spec.layers[0]?.features.length ?? 0
    const overlays = spec.overlayLayers?.length ?? 0
    return t('pages.gis.sceneStat', { sketch, overlays })
  }

  const preview = async (row: GisScene): Promise<void> => {
    if (!bag || row.id == null) {
      return
    }
    selectedId.value = String(row.id)
    await paintSceneOnMap(bag.map, bag.overlays, row, bag.provider)
  }

  const load = async (): Promise<void> => {
    loading.value = true
    try {
      const name = keyword.value.trim()
      searching.value = Boolean(name)
      const page = await fetchGisScenePage({
        pageNum: pageNum.value,
        pageSize,
        name: name || undefined
      })
      rows.value = page?.records ?? []
      total.value = Number(page?.totalRow ?? page?.total ?? 0)
      const keep = rows.value.find((row) => String(row.id) === selectedId.value)
      if (keep) {
        await preview(keep)
      } else if (rows.value[0]) {
        await preview(rows.value[0])
      } else {
        selectedId.value = ''
        bag?.overlays.clear()
      }
    } catch {
      /* HTTP 拦截器已提示 */
    } finally {
      loading.value = false
    }
  }

  const onSearch = (): void => {
    pageNum.value = 1
    void load()
  }

  const onPage = (p: number): void => {
    pageNum.value = p
    void load()
  }

  const open = (row: GisScene): void => {
    if (!row.id) {
      return
    }
    router.push({ path: '/gis/workspace', query: { sceneId: String(row.id) } })
  }

  const goNew = (): void => {
    router.push('/gis/workspace')
  }

  const remove = async (row: GisScene): Promise<void> => {
    if (!row.id) {
      return
    }
    try {
      await ElMessageBox.confirm(
        t('pages.gis.deleteSceneConfirm', { name: row.name }),
        t('pages.gis.deleteScene'),
        { type: 'warning' }
      )
    } catch {
      return
    }
    try {
      await fetchRemoveGisScene([row.id])
      if (rows.value.length === 1 && pageNum.value > 1) {
        pageNum.value -= 1
      }
      await load()
    } catch {
      /* HTTP 拦截器已提示 */
    }
  }

  onMounted(async () => {
    const status = await fetchGisStatus()
    if (!lifetime.alive()) return
    const provider = rememberedOrFirst(status.providers)
    await nextTick()
    if (!lifetime.alive()) return
    if (mapHost.value) {
      const created = await lifetime.acquire(bootLabMap(mapHost.value, provider))
      if (!created || !lifetime.alive()) return
      bag = created
    }
    await load()
  })

  onActivated(() => {
    bag?.map.updateSize()
  })

  onDeactivated(() => {
    ElMessageBox.close()
  })

  onBeforeRouteLeave(() => {
    ElMessageBox.close()
  })

  onBeforeUnmount(() => {
    ElMessageBox.close()
    bag = undefined
  })
</script>

<style src="../gis-shell.css"></style>
<style scoped>
  .gis-hud-panel {
    width: 340px;
  }

  .gis-map-shell--panel :deep(.ol-zoom),
  .gis-map-shell--panel :deep(.gis-hud-status) {
    left: 364px;
  }

  .gis-list-row {
    flex-wrap: wrap;
    row-gap: 4px;
  }

  .gis-list-row .gis-list-name {
    flex: 1 1 100%;
  }

  .gis-scene-ops {
    display: inline-flex;
    flex-shrink: 0;
    gap: 6px;
    align-items: center;
    margin-left: auto;
  }

  .gis-hud-head :deep(.gis-hud-search) {
    flex: 1;
    width: auto;
    min-width: 100px;
  }

  @media (width <= 768px) {
    .gis-hud-panel {
      width: auto;
    }

    .gis-map-shell--panel :deep(.ol-zoom),
    .gis-map-shell--panel :deep(.gis-hud-status) {
      left: 12px;
    }
  }
</style>
