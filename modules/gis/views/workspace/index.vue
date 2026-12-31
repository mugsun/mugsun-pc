<!-- 地图工作台：底图 + 二维标绘/量算（落场景 JSON）+ 三维只读回显。 -->
<template>
  <div class="gis-workspace art-full-height">
    <div v-if="basemapState !== 'ready'" class="gis-map-shell">
      <GisBasemapEmpty
        controlled
        :status="statusLoaded ? status : null"
        :error="statusError"
        :loading="statusLoading"
        @retry="init"
      />
    </div>
    <template v-else>
      <div class="gis-map-shell" :style="{ '--gis-hud-top-h': `${hudTopOffset}px` }">
        <GisTileErrorHint
          :host="viewMode === '3d' ? viewerContainer : olHost"
          :top="hudTopOffset"
        />
        <div
          v-show="viewMode === '2d'"
          ref="olHost"
          class="gis-map"
          :inert="sceneLoading"
          @pointerdown.capture="beginGesture"
        ></div>
        <div v-show="viewMode === '3d'" ref="cesiumHost" class="gis-map">
          <div v-if="loading3d" class="gis-loading">{{ $t('pages.gis.load3d') }}</div>
        </div>

        <div ref="hudTopRef" class="gis-hud-top">
          <div class="gis-hud gis-hud-tl">
            <ElSelect
              :model-value="requestedSceneId"
              :aria-busy="sceneLoading"
              :disabled="!mapReady"
              clearable
              filterable
              :placeholder="$t('pages.gis.selectScene')"
              class="gis-scene-select"
              @change="onSelectScene"
            >
              <ElOption v-for="s in scenes" :key="s.id" :label="s.name" :value="s.id!" />
            </ElSelect>
            <ElInput
              ref="sceneNameRef"
              v-model="sceneName"
              :disabled="sceneLoading"
              :aria-invalid="nameRequired"
              @input="nameRequired = false"
              :placeholder="$t('pages.gis.sceneNamePlaceholder')"
              class="gis-name-input"
            />
            <ElButton
              data-gate-action="edit"
              v-perm="'gis:scene:save'"
              type="primary"
              size="small"
              :loading="saving || sceneLoading"
              :disabled="!canSaveScene"
              @click="saveScene"
            >
              <ArtSvgIcon icon="ri:save-line" class="btn-icon" />{{ $t('pages.gis.saveScene') }}
            </ElButton>
            <div v-if="sceneError || nameRequired" class="gis-scene-error" role="alert">
              <span v-if="nameRequired">{{ $t('pages.gis.sceneNameRequired') }}</span>
              <template v-else>
                <span>{{ $t('common.session.loadFailed') }}</span>
                <ElButton data-gate-action="query" size="small" @click="openScene(failedSceneId)">
                  {{ $t('common.session.retry') }}
                </ElButton>
              </template>
            </div>
          </div>

          <div class="gis-hud gis-hud-tc">
            <ElTooltip
              :disabled="searchAvailable"
              :content="$t('pages.gis.searchXyzTip')"
              placement="bottom"
            >
              <span class="gis-search-wrap">
                <ElAutocomplete
                  ref="searchRef"
                  v-model="searchText"
                  class="gis-search"
                  clearable
                  value-key="name"
                  :disabled="!searchAvailable"
                  :trigger-on-focus="false"
                  :fetch-suggestions="queryPoi"
                  :placeholder="$t('pages.gis.searchPlaceholder')"
                  @select="onPoiSelect"
                >
                  <template #prefix>
                    <ArtSvgIcon icon="ri:search-line" class="gis-search-icon" />
                  </template>
                  <template #default="{ item }">
                    <div class="gis-poi">
                      <div>{{ item.name }}</div>
                      <div class="gis-poi-addr">{{
                        item.address || `${item.lon.toFixed(4)}, ${item.lat.toFixed(4)}`
                      }}</div>
                    </div>
                  </template>
                </ElAutocomplete>
              </span>
            </ElTooltip>
            <ElButton data-gate-action="edit" text size="small" @click="gotoOpen = true"
              ><ArtSvgIcon icon="ri:map-pin-line" class="btn-icon" />{{
                $t('pages.gis.goto')
              }}</ElButton
            >
          </div>

          <div class="gis-hud gis-hud-tr">
            <ElRadioGroup
              v-model="viewMode"
              size="small"
              :disabled="sceneLoading || loading3d"
              @change="onViewModeChange"
            >
              <ElRadioButton value="2d">{{ $t('pages.gis.mode2d') }}</ElRadioButton>
              <ElRadioButton value="3d">{{ $t('pages.gis.mode3d') }}</ElRadioButton>
            </ElRadioGroup>
            <ElSelect
              v-model="baseProvider"
              class="gis-provider-select"
              :disabled="sceneLoading || loading3d"
              @change="onBasemapChange"
            >
              <ElOption
                v-for="p in readyProviders"
                :key="p.provider"
                :label="$t(`pages.gis.provider${cap(p.provider)}`)"
                :value="p.provider"
              />
            </ElSelect>
            <ElSelect
              v-model="baseStyle"
              class="gis-style-select"
              :disabled="sceneLoading || loading3d"
              @change="onBasemapChange"
            >
              <ElOption value="vec" :label="$t('pages.gis.styleVec')" />
              <ElOption value="img" :label="$t('pages.gis.styleImg')" />
              <ElOption value="img_label" :label="$t('pages.gis.styleImgLabel')" />
              <ElOption value="vec_label" :label="$t('pages.gis.styleVecLabel')" />
            </ElSelect>
            <ElTag
              v-if="status.enabled && hasReadyProvider"
              size="small"
              class="gis-engine-tag"
              :type="spatial.postgis ? 'success' : 'warning'"
              :title="
                spatial.postgis ? $t('pages.gis.enginePostgisTip') : $t('pages.gis.engineJavaTip')
              "
            >
              {{ spatial.postgis ? $t('pages.gis.enginePostgis') : $t('pages.gis.engineJava') }}
            </ElTag>
          </div>
        </div>

        <ElButton
          data-gate-ignore="shell"
          size="small"
          class="gis-mobile-toggle"
          @click="toggleMobilePanel"
        >
          <ArtSvgIcon :icon="mobileToolsOpen ? 'ri:close-line' : 'ri:menu-line'" class="btn-icon" />
          {{ mobileToolsOpen ? $t('pages.gis.panelToggleClose') : $t('pages.gis.panelToggleOpen') }}
        </ElButton>

        <div class="gis-hud gis-hud-rail" :class="{ 'is-mobile-collapsed': !mobileToolsOpen }">
          <button
            v-for="item in primaryTools"
            :key="item"
            type="button"
            class="gis-tool"
            :class="{ 'is-on': tool === item }"
            :title="$t(`pages.gis.tool${capTool(item)}`)"
            :aria-label="$t(`pages.gis.tool${capTool(item)}`)"
            @click="onToolChange(item)"
          >
            <ArtSvgIcon :icon="toolIcons[item]" />
          </button>
          <ElDropdown trigger="click" placement="right-start" @command="onMoreTool">
            <button
              type="button"
              class="gis-tool"
              :class="{ 'is-on': moreToolsOn }"
              :title="$t('pages.gis.more')"
              :aria-label="$t('pages.gis.more')"
            >
              <ArtSvgIcon icon="ri:more-2-line" />
            </button>
            <template #dropdown>
              <ElDropdownMenu>
                <ElDropdownItem v-for="item in extraTools" :key="item" :command="`tool:${item}`">
                  {{ $t(`pages.gis.tool${capTool(item)}`) }}
                </ElDropdownItem>
                <ElDropdownItem command="heatmap" divided>
                  {{ heatmapOn ? '✓ ' : '' }}{{ $t('pages.gis.heatmap') }}
                </ElDropdownItem>
                <ElDropdownItem v-if="trackModuleOn" command="trackHeat">
                  {{ trackHeatOn ? '✓ ' : '' }}{{ $t('pages.gis.trackHeat') }}
                </ElDropdownItem>
                <ElDropdownItem command="cluster">
                  {{ clusterOn ? '✓ ' : '' }}{{ $t('pages.gis.cluster') }}
                </ElDropdownItem>
                <ElDropdownItem command="overview">
                  {{ overviewOn ? '✓ ' : '' }}{{ $t('pages.gis.overview') }}
                </ElDropdownItem>
                <ElDropdownItem command="analyze">{{ $t('pages.gis.openAnalyze') }}</ElDropdownItem>
                <ElDropdownItem command="undo" divided :disabled="!canUndo">{{
                  $t('pages.gis.undo')
                }}</ElDropdownItem>
                <ElDropdownItem command="redo" :disabled="!canRedo">{{
                  $t('pages.gis.redo')
                }}</ElDropdownItem>
                <ElDropdownItem command="locate">{{ $t('pages.gis.locateMe') }}</ElDropdownItem>
                <ElDropdownItem
                  command="fit"
                  :disabled="!featureRows.length && !overlayRows.length"
                >
                  {{ $t('pages.gis.fitAll') }}
                </ElDropdownItem>
                <ElDropdownItem command="snapshot">{{ $t('pages.gis.snapshot') }}</ElDropdownItem>
                <ElDropdownItem command="export">{{ $t('pages.gis.exportJson') }}</ElDropdownItem>
                <ElDropdownItem command="import">{{ $t('pages.gis.importJson') }}</ElDropdownItem>
                <ElDropdownItem command="buffer" :disabled="!selectedFeat">
                  {{ $t('pages.gis.bufferSelected') }}
                </ElDropdownItem>
                <ElDropdownItem command="newScene">{{ $t('pages.gis.newScene') }}</ElDropdownItem>
                <ElDropdownItem
                  v-if="loadedSceneId != null"
                  v-perm="'gis:scene:remove'"
                  command="removeScene"
                  :disabled="!canSaveScene"
                >
                  {{ $t('pages.gis.deleteScene') }}
                </ElDropdownItem>
                <ElDropdownItem command="clear" divided :disabled="!featureRows.length">
                  {{ $t('pages.gis.featClear') }}
                </ElDropdownItem>
              </ElDropdownMenu>
            </template>
          </ElDropdown>
          <button
            type="button"
            class="gis-tool"
            :class="{ 'is-on': panelOpen }"
            :title="$t('pages.gis.openLayers')"
            :aria-label="$t('pages.gis.openLayers')"
            @click="toggleLayerPanel"
          >
            <ArtSvgIcon icon="ri:stack-line" />
          </button>
        </div>

        <aside
          v-if="panelOpen"
          class="gis-hud gis-hud-panel"
          :class="{ 'is-mobile-collapsed': !mobileToolsOpen }"
        >
          <ElTabs v-model="sideTab" class="gis-side-tabs">
            <ElTabPane
              :label="`${$t('pages.gis.wsSideOverlay')} (${overlayRows.length})`"
              name="overlay"
            >
              <ul v-if="overlayRows.length" class="gis-ov-list">
                <li v-for="row in overlayRows" :key="row.id" class="gis-ov-card">
                  <div class="gis-ov-row">
                    <ElCheckbox
                      :model-value="row.visible"
                      @update:model-value="
                        (v: boolean | string | number) => setOverlayVisible(row.id, Boolean(v))
                      "
                    />
                    <span class="gis-feat-kind">{{ overlayKindText(row.kind) }}</span>
                    <span class="gis-ov-name" :title="row.name">{{ row.name }}</span>
                    <span class="gis-ov-count">{{ row.count }}</span>
                    <span
                      v-if="row.tiled"
                      class="gis-ov-tiled"
                      :title="$t('pages.gis.wsTiledHint')"
                      >{{ $t('pages.gis.wsTiled') }}</span
                    >
                    <ElButton
                      data-gate-action="query"
                      link
                      type="primary"
                      @click="fitOverlay(row)"
                      >{{ $t('pages.gis.featLocate') }}</ElButton
                    >
                    <ElButton
                      data-gate-action="delete"
                      link
                      type="danger"
                      @click="dropOverlay(row.id)"
                      >{{ $t('pages.gis.featDelete') }}</ElButton
                    >
                  </div>
                  <div class="gis-opacity-wrap" @pointerdown.stop @mousedown.stop>
                    <ElSlider
                      :model-value="Math.round(row.opacity * 100)"
                      :min="0"
                      :max="100"
                      :step="1"
                      size="small"
                      :show-tooltip="false"
                      class="gis-opacity"
                      @update:model-value="(v: number | number[]) => setOverlayOpacity(row.id, v)"
                    />
                  </div>
                </li>
              </ul>
              <p v-else class="gis-feats-empty">{{ $t('pages.gis.overlayEmpty') }}</p>
              <div class="gis-feats-head">{{ $t('pages.gis.overlayPick') }}</div>
              <ul class="gis-ov-list">
                <li
                  v-for="row in catalogLayers"
                  :key="String(row.id)"
                  class="gis-feat-row"
                  @click="addOverlay(row)"
                >
                  <span class="gis-feat-kind">{{ overlayKindText(overlayKindOf(row.kind)) }}</span>
                  <span class="gis-ov-name" :title="row.name">{{ row.name }}</span>
                  <span class="gis-ov-count">{{ row.featureCount ?? 0 }}</span>
                </li>
              </ul>
              <div class="gis-query">
                <div class="gis-feats-head">{{ $t('pages.gis.wsSideQuery') }}</div>
                <ElSelect
                  v-model="queryLayerId"
                  size="small"
                  clearable
                  :placeholder="$t('pages.gis.wsQueryLayer')"
                  data-test="gis-query-layer"
                >
                  <ElOption
                    v-for="row in queryableLayers"
                    :key="String(row.id)"
                    :label="`${row.name} (${row.featureCount})`"
                    :value="String(row.id)"
                  />
                </ElSelect>
                <div class="gis-query-row">
                  <ElButton
                    data-gate-action="query"
                    size="small"
                    :loading="queryBusy"
                    data-test="gis-query-bbox"
                    @click="runQueryBbox"
                  >
                    {{ $t('pages.gis.wsQueryView') }}
                  </ElButton>
                  <ElButton
                    data-gate-action="query"
                    size="small"
                    :loading="queryBusy"
                    data-test="gis-query-nearest"
                    @click="runQueryNearest"
                  >
                    {{ $t('pages.gis.wsQueryNearest') }}
                  </ElButton>
                </div>
                <div class="gis-query-row">
                  <ElInputNumber
                    v-model="queryMeters"
                    size="small"
                    :min="10"
                    :max="200000"
                    :step="500"
                    controls-position="right"
                    data-test="gis-query-meters"
                  />
                  <ElButton
                    data-gate-action="query"
                    size="small"
                    :loading="queryBusy"
                    data-test="gis-query-radius"
                    @click="runQueryRadius"
                  >
                    {{ $t('pages.gis.wsQueryRadius') }}
                  </ElButton>
                </div>
                <p v-if="queryHint" class="gis-query-hint" data-test="gis-query-hint">
                  {{ queryHint }}
                </p>
                <GisSkippedHint :count="querySkipped" />
              </div>
            </ElTabPane>
            <ElTabPane
              :label="`${$t('pages.gis.wsSideSketch')} (${featureRows.length})`"
              name="sketch"
            >
              <p v-if="!featureRows.length" class="gis-feats-empty">{{
                $t('pages.gis.overlayDemoHint')
              }}</p>
              <ul v-else class="gis-feat-ul">
                <li
                  v-for="row in featureRows"
                  :key="row.id"
                  class="gis-feat-row"
                  :class="{ 'is-active': row.id === selectedId }"
                  @click="sketch?.selectById(row.id)"
                >
                  <ElCheckbox
                    :model-value="row.properties.visible"
                    @click.stop
                    @update:model-value="
                      (v: boolean | string | number) => sketch?.setVisible(row.id, Boolean(v))
                    "
                  />
                  <i
                    class="gis-feat-swatch"
                    :style="{ background: row.properties.color || '#2563eb' }"
                  />
                  <span class="gis-feat-kind">{{
                    $t(`pages.gis.kind${capKind(row.properties.kind)}`)
                  }}</span>
                  <span class="gis-ov-name" :title="row.properties.name">{{
                    row.properties.name
                  }}</span>
                  <ElButton
                    data-gate-action="query"
                    link
                    type="primary"
                    @click.stop="sketch?.fit(row.id)"
                  >
                    {{ $t('pages.gis.featLocate') }}
                  </ElButton>
                  <ElButton
                    data-gate-action="delete"
                    link
                    type="danger"
                    @click.stop="sketch?.removeById(row.id)"
                  >
                    {{ $t('pages.gis.featDelete') }}
                  </ElButton>
                </li>
              </ul>
            </ElTabPane>
            <ElTabPane
              :label="`${$t('pages.gis.wsSide3d')} (${tilesetRows.length})`"
              name="scene3d"
            >
              <p v-if="viewMode !== '3d'" class="gis-feats-empty">
                {{ $t('pages.gis.tilesetNeed3d') }}
              </p>
              <div class="gis-3d-switches">
                <label class="gis-3d-switch">
                  <ElSwitch
                    :model-value="terrainOn"
                    :disabled="!terrainReady"
                    size="small"
                    data-test="gis-terrain-switch"
                    @update:model-value="
                      (v: boolean | string | number) => onTerrainChange(Boolean(v))
                    "
                  />
                  <span>{{ $t('pages.gis.terrain') }}</span>
                  <span v-if="!terrainReady" class="gis-3d-hint">{{
                    $t('pages.gis.terrainUnset')
                  }}</span>
                </label>
                <label class="gis-3d-switch">
                  <ElSwitch
                    :model-value="extrudeOn"
                    size="small"
                    data-test="gis-extrude-switch"
                    @update:model-value="
                      (v: boolean | string | number) => onExtrudeChange(Boolean(v))
                    "
                  />
                  <span>{{ $t('pages.gis.extrude') }}</span>
                </label>
              </div>
              <ul v-if="tilesetRows.length" class="gis-ov-list">
                <li v-for="row in tilesetRows" :key="row.id" class="gis-ov-card">
                  <div class="gis-ov-row">
                    <ElCheckbox
                      :model-value="row.visible"
                      data-test="gis-tileset-visible"
                      @update:model-value="
                        (v: boolean | string | number) => setTilesetVisible(row.id, Boolean(v))
                      "
                    />
                    <span class="gis-feat-kind">{{ $t('pages.gis.kind3dtiles') }}</span>
                    <span class="gis-ov-name" :title="row.name">{{ row.name }}</span>
                    <ElButton
                      data-gate-action="query"
                      link
                      type="primary"
                      @click="fitTileset(row.id)"
                      >{{ $t('pages.gis.featLocate') }}</ElButton
                    >
                    <ElButton
                      data-gate-action="delete"
                      link
                      type="danger"
                      @click="dropTileset(row.id)"
                      >{{ $t('pages.gis.featDelete') }}</ElButton
                    >
                  </div>
                </li>
              </ul>
              <p v-else class="gis-feats-empty">{{ $t('pages.gis.tilesetEmpty') }}</p>
              <template v-if="pick3d">
                <div class="gis-feats-head">{{ $t('pages.gis.tilesetPick') }}</div>
                <ul class="gis-pick-list" data-test="gis-tileset-pick">
                  <li v-for="item in pick3d.properties" :key="item.key">
                    <span class="gis-pick-key">{{ item.key }}</span>
                    <span class="gis-pick-val">{{ item.value }}</span>
                  </li>
                </ul>
              </template>
            </ElTabPane>
            <ElTabPane :label="$t('pages.gis.inspect')" name="inspect">
              <template v-if="selectedFeat">
                <ElForm label-position="top" size="small">
                  <ElFormItem :label="$t('pages.gis.featName')">
                    <ElInput
                      :model-value="selectedFeat.properties.name"
                      @change="
                        (v: string) =>
                          sketch?.setName(
                            selectedFeat!.id,
                            String(v).trim() || selectedFeat!.properties.name
                          )
                      "
                    />
                  </ElFormItem>
                  <ElFormItem :label="$t('pages.gis.featColor')">
                    <ElColorPicker
                      :model-value="selectedFeat.properties.color || '#2563eb'"
                      @change="(v: string | null) => v && sketch?.setColor(selectedFeat!.id, v)"
                    />
                  </ElFormItem>
                  <ElFormItem :label="$t('pages.gis.featRemark')">
                    <ElInput
                      type="textarea"
                      :rows="3"
                      :model-value="selectedFeat.properties.remark"
                      @change="(v: string) => sketch?.setRemark(selectedFeat!.id, v)"
                    />
                  </ElFormItem>
                </ElForm>
              </template>
              <p v-else class="gis-feats-empty">{{ $t('pages.gis.inspectEmpty') }}</p>
            </ElTabPane>
          </ElTabs>
        </aside>

        <p v-if="!featureRows.length && !overlayRows.length && !panelOpen" class="gis-coach">
          {{ $t('pages.gis.wsCoach') }}
        </p>

        <div class="gis-hud gis-hud-status">
          <span class="gis-hud-hint">{{ drawHint }}</span>
          <span v-if="cursorText">{{ cursorText }}</span>
          <span v-if="placeText">{{ placeText }}</span>
        </div>
      </div>
      <input
        ref="fileRef"
        class="gis-file"
        type="file"
        accept=".json,.geojson,application/geo+json"
        @change="onImportFile"
      />
      <ElDialog
        v-model="gotoOpen"
        :title="$t('pages.gis.goto')"
        width="420px"
        destroy-on-close
        :close-on-click-modal="false"
      >
        <ElInput
          v-model="gotoText"
          :placeholder="$t('pages.gis.gotoPlaceholder')"
          @keyup.enter="applyGoto"
        />
        <template #footer>
          <ElButton data-gate-ignore="shell" @click="gotoOpen = false">{{
            $t('common.cancel')
          }}</ElButton>
          <ElButton data-gate-action="edit" type="primary" @click="applyGoto">{{
            $t('pages.gis.goto')
          }}</ElButton>
        </template>
      </ElDialog>
    </template>
  </div>
</template>

<script setup lang="ts">
  import GisBasemapEmpty from '../../components/GisBasemapEmpty.vue'
  import GisTileErrorHint from '../../components/GisTileErrorHint.vue'
  import { basemapStateOf, isCanceled } from '@/gis/basemapState'
  import {
    computed,
    nextTick,
    onActivated,
    onBeforeUnmount,
    onDeactivated,
    onMounted,
    ref,
    shallowRef,
    watch
  } from 'vue'
  import { useI18n } from 'vue-i18n'
  import GisSkippedHint from '../../components/GisSkippedHint.vue'
  import { skippedCount } from '@/gis/skippedHint'
  import { useRoute, useRouter, onBeforeRouteLeave } from 'vue-router'
  import { ElMessage, ElMessageBox } from 'element-plus'
  import type Map from 'ol/Map'
  import {
    fetchGisScenePage,
    fetchGisSceneDetail,
    fetchGisStatus,
    fetchRemoveGisScene,
    fetchSaveGisScene,
    fetchGisSearch,
    fetchGisReverse,
    fetchGisLayerList,
    fetchGisSpatialStatus,
    fetchGisSpatialBbox,
    fetchGisSpatialRadius,
    fetchGisSpatialNearest,
    gisMvtUrlTemplate,
    fetchGisLayerDetail,
    fetchGisAnalyze,
    type GisId,
    type GisLayerRow,
    type GisSpatialResult,
    type GisPoi,
    type GisProviderStatus,
    type GisScene
  } from '../../api'
  import { isTrackRuntimeOn } from '@/modules/flags'
  import { useUserStore } from '@/store/modules/user'
  import { geoPointsToSketch } from '@/gis/trackHeat'
  import { rememberGisProvider, rememberedOrFirst } from '@/gis/preferProvider'
  import {
    DEFAULT_SCENE,
    featuresFromImportJson,
    layersWithSketch,
    parseSceneJson,
    sketchFeaturesFromLayers,
    type GisDrawTool,
    type GisFeatureKind,
    type GisOverlayRef,
    type OverlayKind,
    type GisProviderCode,
    type GisSceneSpec,
    type GisSketchFeature,
    type GisStyleCode,
    type GisView3d,
    type GisViewMode
  } from '@/gis/types'
  import { useMapLifetime, createMapLifetime, createLayerQueue } from '@/gis/mapLifetime'
  import type { CesiumMod, CesiumTileset, CesiumViewer, TilesetPick } from '@/gis/cesiumMap'
  import { parseTilesetSpec, type TilesetSpec } from '@/gis/raster'
  import type { OlSketchHandle } from '@/gis/olSketch'
  import {
    attachOlOverlays,
    collectionToSketch,
    parseRasterSpec,
    type OlOverlayHandle,
    type OverlayEntry
  } from '@/gis/olOverlay'
  import { attachOverview, type OlOverviewHandle } from '@/gis/olOverview'
  import { downloadDataUrl, snapshotOlMap } from '@/gis/olSnapshot'
  import { useSettingStore } from '@/store/modules/setting'
  import ArtSvgIcon from '@/components/core/base/art-svg-icon/index.vue'

  defineOptions({ name: 'GisWorkspace' })

  const { t } = useI18n()
  const settingStore = useSettingStore()
  const router = useRouter()
  const route = useRoute()

  const primaryTools: GisDrawTool[] = ['pan', 'select', 'point', 'line', 'polygon']
  const extraTools: GisDrawTool[] = ['circle', 'rect', 'text', 'measureLength', 'measureArea']
  const toolIcons: Record<string, string> = {
    pan: 'ri:drag-move-line',
    select: 'ri:cursor-line',
    point: 'ri:map-pin-2-line',
    line: 'ri:guide-line',
    polygon: 'ri:shape-line'
  }
  const extraActiveLabel = computed(() => {
    if (!extraTools.includes(tool.value)) {
      return ''
    }
    return t(`pages.gis.tool${capTool(tool.value)}`)
  })
  const moreToolsOn = computed(
    () =>
      !!extraActiveLabel.value ||
      heatmapOn.value ||
      trackHeatOn.value ||
      clusterOn.value ||
      overviewOn.value
  )
  const sideTab = ref('overlay')
  const panelOpen = ref(false)
  const mobileToolsOpen = ref(false)
  const hudTopRef = ref<HTMLElement>()
  const hudTopOffset = ref(72)

  const syncHudTopOffset = (): void => {
    const el = hudTopRef.value
    if (!el) return
    const h = el.getBoundingClientRect().height
    if (h <= 0) return
    const next = Math.max(68, Math.ceil(h) + 22)
    if (next !== hudTopOffset.value) {
      hudTopOffset.value = next
    }
  }

  const toggleLayerPanel = (): void => {
    panelOpen.value = !panelOpen.value
    if (panelOpen.value) {
      sideTab.value = 'overlay'
    }
  }

  const toggleMobilePanel = (): void => {
    mobileToolsOpen.value = !mobileToolsOpen.value
    panelOpen.value = mobileToolsOpen.value
    if (panelOpen.value) {
      sideTab.value = 'overlay'
    }
  }

  const status = ref({
    enabled: true,
    providers: [] as GisProviderStatus[],
    terrainUrl: '',
    tilesets: [] as string[]
  })

  interface TilesetRow {
    id: string
    layerId: string | number
    name: string
    visible: boolean
    spec: TilesetSpec
  }

  const tilesetRows = ref<TilesetRow[]>([])
  const terrainOn = ref(false)
  const extrudeOn = ref(false)
  const pick3d = ref<TilesetPick | undefined>()
  /** 地形要有服务地址才能开，否则开关置灰而不是点了没反应 */
  const terrainReady = computed(() => Boolean(status.value.terrainUrl))
  const scenes = ref<GisScene[]>([])
  const requestedSceneId = ref<GisId>()
  const sceneLoading = ref(false)
  const sceneError = ref(false)
  const failedSceneId = ref<GisId>()
  const nameRequired = ref(false)
  const lifetime = useMapLifetime()
  let workspaceActive = true
  let pendingViewer: ReturnType<typeof createMapLifetime> | undefined
  let installedViewer: ReturnType<typeof createMapLifetime> | undefined
  let terrainSeq = 0
  let loadGeneration = 0
  // 只有地图及图层已安装的文档拥有保存身份。加载中的选择只驱动选择框。
  const sceneDocument = ref({
    id: undefined as GisId | undefined,
    name: '',
    revision: 0,
    savedRevision: 0
  })
  const loadedSceneId = computed(() => sceneDocument.value.id)
  const sceneDirty = computed(
    () => sceneDocument.value.revision !== sceneDocument.value.savedRevision
  )
  const sceneName = computed({
    get: () => sceneDocument.value.name,
    set: (name: string) => {
      if (sceneDocument.value.name !== name) {
        sceneDocument.value.name = name
        sceneDocument.value.revision++
      }
    }
  })
  const viewMode = ref<GisViewMode>('2d')
  const baseProvider = ref<GisProviderCode>('tianditu')
  const lastProvider = ref<GisProviderCode>('tianditu')
  const baseStyle = ref<GisStyleCode>('img_label')
  let basemapRevision = 0
  watch(
    [baseProvider, baseStyle],
    () => {
      basemapRevision++
    },
    { flush: 'sync' }
  )
  const saving = ref(false)
  const mapReady = ref(false)
  const canSaveScene = computed(
    () =>
      mapReady.value &&
      !saving.value &&
      !sceneLoading.value &&
      !loading3d.value &&
      requestedSceneId.value === loadedSceneId.value
  )
  const loading3d = ref(false)
  const tool = ref<GisDrawTool>('pan')
  const featureRows = shallowRef<GisSketchFeature[]>([])
  const selectedId = ref<string | undefined>()
  const canUndo = ref(false)
  const canRedo = ref(false)
  const heatmapOn = ref(false)
  const userStore = useUserStore()
  const loadTrackApi = Object.values(
    import.meta.glob<{
      fetchTrackAppPage(params: { pageNum: number; pageSize: number }): Promise<{
        records?: { appKey?: string }[]
      }>
      fetchTrackGeo(params: { appKey: string; days: number }): Promise<{
        points?: { lon: number; lat: number }[]
      }>
    }>('/modules/track/api.ts')
  ).at(0)
  const trackModuleOn = computed(() => !!loadTrackApi && isTrackRuntimeOn(userStore.info))
  const trackHeatOn = ref(false)
  const TRACK_HEAT_ID = 'track-heat'
  const clusterOn = ref(false)
  const overviewOn = ref(false)
  const overlayRows = ref<OverlayEntry[]>([])
  watch(
    [heatmapOn, terrainOn, extrudeOn, overlayRows, tilesetRows],
    () => {
      sceneDocument.value.revision++
    },
    { deep: true, flush: 'sync' }
  )
  const catalogLayers = ref<GisLayerRow[]>([])
  /** 要素超过这个数就改走矢量瓦片：再往上整层 GeoJSON 的解析与渲染会明显掉帧 */
  const TILE_THRESHOLD = 2000
  const spatial = ref({ postgis: false, mvt: false, limitMax: 5000 })
  /**
   * 高德 / 百度底图要逐点纠偏才对得上，而矢量瓦片是后端裁好的 WGS84 坐标没法逐点动，
   * 所以这两家底图下即便图层很大也只能回落整层渲染。
   */
  const tileFriendlyProvider = (provider: GisProviderCode) =>
    provider !== 'amap' && provider !== 'baidu'
  const searchText = ref('')
  const searchRef = ref<{ blur?: () => void } | null>(null)
  const sceneNameRef = ref<{ focus?: () => void } | null>(null)
  /** xyz 自定义瓦片没有地名检索源（后端对 xyz 直接拒绝）：搜索框置灰说明原因，不让人对着死输入框打字 */
  const searchAvailable = computed(() => baseProvider.value !== 'xyz')
  const gotoOpen = ref(false)
  const gotoText = ref('116.397428, 39.90923')
  const placeText = ref('')
  const fileRef = ref<HTMLInputElement>()
  const cursorText = ref('')
  const olHost = ref<HTMLElement>()
  const cesiumHost = ref<HTMLElement>()

  let olMap: Map | undefined
  let sketch: OlSketchHandle | undefined
  let overlays: OlOverlayHandle | undefined
  let overview: OlOverviewHandle | undefined
  let cesiumMod: CesiumMod | undefined
  let cesiumViewer: CesiumViewer | undefined
  let cesiumSketch: InstanceType<CesiumMod['DataSource']> | undefined
  let cesiumApi: typeof import('@/gis/cesiumMap') | undefined
  /** 已加载的三维切片，key 与 tilesetRows.id 一致 */
  const loadedTilesets: globalThis.Map<string, CesiumTileset> = new globalThis.Map()
  const loadedSpecs = new globalThis.Map<string, string>()
  let layerQueue = createLayerQueue()
  let olApi: typeof import('@/gis/olMap') | undefined
  let pointerKey: unknown
  let clickKey: unknown
  let resizeObs: ResizeObserver | undefined
  let hudTopResizeObs: ResizeObserver | undefined

  const readyProviders = computed(() =>
    status.value.providers.filter((p) => p.configured && p.enabled)
  )
  const hasReadyProvider = computed(() => readyProviders.value.length > 0)
  const statusLoaded = ref(false)
  const statusLoading = ref(false)
  const statusError = ref<unknown>(null)
  /** 底图可用性以后端 status 为准；取不到状态时是 error，不当成未配置 */
  const basemapState = computed(() => {
    if (statusError.value) return 'error'
    if (!statusLoaded.value) return 'loading'
    return basemapStateOf(status.value)
  })

  const drawHint = computed(() => t(`pages.gis.hint${capTool(tool.value)}`))

  const cap = (code: string): string => {
    if (code === 'tianditu') return 'Tianditu'
    if (code === 'amap') return 'Amap'
    if (code === 'baidu') return 'Baidu'
    if (code === 'xyz') return 'Xyz'
    return 'Google'
  }

  const selectedFeat = computed(() => featureRows.value.find((f) => f.id === selectedId.value))
  watch(selectedFeat, (feat) => {
    if (feat) {
      sideTab.value = 'inspect'
      panelOpen.value = true
    }
  })

  const capTool = (code: GisDrawTool): string => {
    if (code === 'measureLength') return 'MeasureLength'
    if (code === 'measureArea') return 'MeasureArea'
    return `${code.charAt(0).toUpperCase()}${code.slice(1)}`
  }

  const capKind = (kind: GisFeatureKind): string => capTool(kind)

  const captureSpec = (): GisSceneSpec => {
    const spec: GisSceneSpec = {
      viewMode: viewMode.value,
      baseMap: { provider: baseProvider.value, style: baseStyle.value },
      view2d: { ...DEFAULT_SCENE.view2d },
      view3d: { ...DEFAULT_SCENE.view3d },
      layers: layersWithSketch(featureRows.value),
      overlayLayers: currentOverlayRefs(),
      heatmap: heatmapOn.value,
      terrain: terrainOn.value,
      extrude: extrudeOn.value
    }
    if (olMap && olApi) {
      spec.view2d = olApi.readOlView(olMap, baseProvider.value)
    }
    if (cesiumMod && cesiumViewer && cesiumApi) {
      spec.view3d = cesiumApi.readCesiumView(cesiumMod, cesiumViewer, baseProvider.value)
    }
    return spec
  }

  // OL 在 importFeatures 时清空自己的投影历史。工作台只保存 WGS84 编辑快照，
  // 导入、选中和重投影的通知不能被当作编辑，也不能截断重做分支。
  const past: GisSketchFeature[][] = []
  const future: GisSketchFeature[][] = []
  let renderingSketch = false
  let projectedSketch = '[]'
  let gestureStarted = false
  let gestureRecorded = false
  const beginGesture = () => {
    if (!workspaceActive) return
    gestureStarted = true
    gestureRecorded = false
  }
  const endGesture = () => {
    gestureStarted = false
    gestureRecorded = false
  }

  const syncHistory = (): void => {
    canUndo.value = past.length > 0
    canRedo.value = future.length > 0
    selectedId.value = sketch?.selectedId()
  }

  const syncSketchState = (): void => {
    if (renderingSketch || !sketch) return
    const features = sketch.exportFeatures(lastProvider.value)
    const encoded = JSON.stringify(features)
    if (encoded !== projectedSketch) {
      if (!gestureRecorded) {
        past.push(featureRows.value)
        if (past.length > 40) past.shift()
        gestureRecorded = gestureStarted
      }
      future.length = 0
      projectedSketch = encoded
      featureRows.value = features
      void refreshCesiumSketch()
      sceneDocument.value.revision++
    }
    syncHistory()
  }

  const renderSketch = (features: GisSketchFeature[], selection?: string): void => {
    renderingSketch = true
    try {
      sketch?.importFeatures(features, baseProvider.value)
      sketch?.selectById(selection)
      // 记录引擎回读值用于去重，避免每次切换供应商都把坐标舍入误差写回文档。
      projectedSketch = JSON.stringify(sketch?.exportFeatures(baseProvider.value) ?? [])
      featureRows.value = features
    } finally {
      renderingSketch = false
    }
    syncHistory()
  }

  const stepHistory = (direction: 'undo' | 'redo'): void => {
    if (sceneLoading.value) return
    const [from, to] = direction === 'undo' ? [past, future] : [future, past]
    const features = from.pop()
    if (!features) return
    to.push(featureRows.value)
    renderSketch(features)
    sceneDocument.value.revision++
    void refreshCesiumSketch()
  }

  const flyTo = (lon: number, lat: number, zoom = 15): void => {
    if (olMap && olApi) {
      olApi.setOlView(olMap, { center: [lon, lat], zoom, rotation: 0 }, baseProvider.value)
    }
    if (viewMode.value === '3d' && cesiumMod && cesiumViewer && cesiumApi) {
      cesiumApi.flyCesiumTo(
        cesiumMod,
        cesiumViewer,
        { lon, lat, height: Math.max(1200, 40000000 / Math.pow(2, zoom)), heading: 0, pitch: -45 },
        baseProvider.value
      )
    }
  }

  const parseLonLatText = (raw: string): [number, number] | undefined => {
    const parts = raw
      .trim()
      .split(/[,，\s]+/)
      .filter(Boolean)
    if (parts.length < 2) {
      return undefined
    }
    const a = Number(parts[0])
    const b = Number(parts[1])
    if (!Number.isFinite(a) || !Number.isFinite(b)) {
      return undefined
    }
    if (Math.abs(a) <= 180 && Math.abs(b) <= 90) {
      return [a, b]
    }
    if (Math.abs(a) <= 90 && Math.abs(b) <= 180) {
      return [b, a]
    }
    return undefined
  }

  const bindPointer = (): void => {
    if (!olMap || !olApi || pointerKey) return
    pointerKey = olMap.on('pointermove', (evt) => {
      if (evt.dragging || !olMap || !olApi) return
      const wgs = olApi.pointerWgs84(olMap, evt.pixel, baseProvider.value)
      cursorText.value = wgs
        ? `${t('pages.gis.cursorWgs84')} ${wgs[0].toFixed(6)}, ${wgs[1].toFixed(6)}`
        : ''
    })
  }

  const bindMapClick = (): void => {
    if (!olMap || !olApi || clickKey) return
    clickKey = olMap.on('singleclick', (evt) => {
      if (!olMap || !olApi) return
      if (tool.value !== 'pan' && tool.value !== 'select') return
      let hit = ''
      olMap.forEachFeatureAtPixel(evt.pixel, (feat) => {
        const id = String(feat.getId() ?? feat.get('mugsunId') ?? '')
        if (id) {
          hit = id
          return true
        }
        return undefined
      })
      if (hit) {
        sketch?.selectById(hit)
        return
      }
      if (tool.value !== 'pan') return
      const wgs = olApi.pointerWgs84(olMap, evt.pixel, baseProvider.value)
      if (!wgs) return
      void fetchGisReverse(wgs[0], wgs[1], baseProvider.value)
        .then((rev) => {
          placeText.value = [rev.address, rev.poi].filter(Boolean).join(' · ')
        })
        .catch(() => {
          placeText.value = ''
        })
    })
  }

  const bindResize = (): void => {
    resizeObs?.disconnect()
    hudTopResizeObs?.disconnect()
    const el = olHost.value?.parentElement
    if (el) {
      resizeObs = new ResizeObserver(() => {
        olMap?.updateSize()
        cesiumViewer?.resize()
        syncHudTopOffset()
      })
      resizeObs.observe(el)
    }
    if (hudTopRef.value) {
      hudTopResizeObs = new ResizeObserver(syncHudTopOffset)
      hudTopResizeObs.observe(hudTopRef.value)
      syncHudTopOffset()
    }
  }

  const ensureOl = async (): Promise<void> => {
    const host = olHost.value
    if (olMap || !host || !lifetime.alive()) return
    const [engine, sketchApi] = await Promise.all([
      import('@/gis/olMap'),
      import('@/gis/olSketch'),
      import('ol/ol.css')
    ])
    if (!lifetime.alive() || host !== olHost.value || olMap) return
    olApi = engine
    olMap = olApi.createOlMap(host, DEFAULT_SCENE.view2d, baseProvider.value)
    sketch = sketchApi.attachOlSketch(olMap)
    overlays = attachOlOverlays(olMap)
    overview = attachOverview(olMap)
    sketch.onChange(syncSketchState)
    olApi.applyOlBasemap(olMap, baseProvider.value, baseStyle.value)
    bindPointer()
    bindMapClick()
    bindResize()
    mapReady.value = true
  }

  let sketchRenderSeq = 0
  const refreshCesiumSketch = async (): Promise<void> => {
    if (!cesiumMod || !cesiumViewer || !cesiumApi) return
    const viewer = cesiumViewer
    const seq = ++sketchRenderSeq
    const generation = loadGeneration
    const current = () =>
      lifetime.alive() &&
      generation === loadGeneration &&
      seq === sketchRenderSeq &&
      viewer === cesiumViewer &&
      !viewer.isDestroyed()
    // 同一次编辑引起的同步通知只解析最后一份快照。
    await nextTick()
    if (!current()) return
    try {
      const next = await cesiumApi.syncCesiumSketch(
        cesiumMod,
        viewer,
        [...featureRows.value, ...(overlays?.exportAll(baseProvider.value) ?? [])],
        baseProvider.value,
        undefined,
        current
      )
      if (!current()) {
        if (next && !viewer.isDestroyed()) viewer.dataSources.remove(next, true)
        return
      }
      if (cesiumSketch) viewer.dataSources.remove(cesiumSketch, true)
      cesiumSketch = next
      if (extrudeOn.value) cesiumApi.setCesiumExtrude(cesiumMod, cesiumSketch, true)
    } catch {
      if (current()) ElMessage.error(t('common.session.loadFailed'))
    }
  }

  const applyCesiumBackdrop = (mod = cesiumMod, viewer = cesiumViewer): void => {
    if (!mod || !viewer) return
    const dark = settingStore.isDark
    const bg = mod.Color.fromCssColorString(dark ? '#0f131d' : '#f2efe8')
    viewer.scene.backgroundColor = bg
    if (viewer.scene.globe) {
      viewer.scene.globe.baseColor = bg
    }
    const layers = viewer.imageryLayers
    for (let i = 0; i < layers.length; i++) {
      const layer = layers.get(i)
      layer.alpha = 1
      layer.brightness = dark ? 0.72 : 1
      layer.contrast = dark ? 1.1 : 1
      layer.saturation = dark ? 0.85 : 1
    }
    viewer.scene.requestRender()
  }

  watch(
    () => settingStore.isDark,
    () => applyCesiumBackdrop()
  )

  // 在独立容器中准备三维数据，失败或被后一次选择取代时销毁候选资源。
  const prepareViewer = async (
    spec: GisSceneSpec,
    features: GisSketchFeature[],
    layers: PreparedOverlays,
    current: () => boolean
  ) => {
    const api = await import('@/gis/cesiumMap')
    const mod = await api.loadCesium()
    if (!current() || !cesiumHost.value) return
    const container = document.createElement('div')
    container.style.cssText = 'position:absolute;inset:0'
    const viewer = api.createCesiumViewer(container, mod)
    const resources = createMapLifetime()
    pendingViewer = resources
    resources.own(() => {
      if (!viewer.isDestroyed()) viewer.destroy()
    })
    let ready = false
    try {
      api.applyCesiumBasemap(mod, viewer, spec.baseMap.provider, spec.baseMap.style)
      api.flyCesiumTo(mod, viewer, spec.view3d, spec.baseMap.provider)
      const source = await api.syncCesiumSketch(
        mod,
        viewer,
        [...features, ...layers.vectors],
        spec.baseMap.provider,
        undefined,
        current
      )
      if (!current()) return
      const tilesets = new globalThis.Map<string, CesiumTileset>()
      const specs = new globalThis.Map<string, string>()
      for (const row of layers.tilesets) {
        if (tilesets.has(row.id)) continue
        const tileset = await api.loadCesiumTileset(mod, viewer, row.spec, current)
        if (!current() || !tileset) return
        specs.set(row.id, JSON.stringify(row.spec))
        tileset.show = row.visible
        tilesets.set(row.id, tileset)
      }
      if (spec.terrain && terrainReady.value) {
        await api.setCesiumTerrain(mod, viewer, true, status.value.terrainUrl, current)
        if (!current()) return
      }
      if (spec.extrude) api.setCesiumExtrude(mod, source, true)
      applyCesiumBackdrop(mod, viewer)
      viewer.resize()
      api.scheduleCesiumRender(viewer, 120)
      const handler = createCesiumPick(mod, viewer)
      resources.own(() => handler.destroy())
      ready = true
      return {
        api,
        mod,
        viewer,
        container,
        source,
        tilesets,
        specs,
        resources,
        dispose: resources.dispose
      }
    } finally {
      if (pendingViewer === resources) pendingViewer = undefined
      if (!ready) resources.dispose()
    }
  }

  const viewerContainer = shallowRef<HTMLElement>()
  const installViewer = (next: Awaited<ReturnType<typeof prepareViewer>>) => {
    ++sketchRenderSeq
    installedViewer?.dispose()
    installedViewer = next?.resources
    layerQueue = createLayerQueue()
    loadedSpecs.clear()
    viewerContainer.value?.remove()
    loadedTilesets.clear()
    cesiumViewer = next?.viewer
    viewerContainer.value = next?.container
    cesiumSketch = next?.source
    if (!next) return
    cesiumApi = next.api
    cesiumMod = next.mod
    for (const [id, tileset] of next.tilesets) loadedTilesets.set(id, tileset)
    cesiumHost.value?.appendChild(next.container)
    for (const [id, key] of next.specs) loadedSpecs.set(id, key)
  }

  const ensureCesium = async (initialView?: GisView3d): Promise<boolean> => {
    if (cesiumViewer || !cesiumHost.value || loading3d.value || sceneLoading.value) return false
    const generation = loadGeneration
    const ownsView = () =>
      lifetime.alive() && generation === loadGeneration && viewMode.value === '3d'
    loading3d.value = true
    try {
      while (ownsView()) {
        const revision = basemapRevision
        const current = () => ownsView() && revision === basemapRevision
        const spec = captureSpec()
        if (initialView) spec.view3d = initialView
        const projection = await prepareViewer(
          spec,
          featureRows.value,
          {
            vectors: overlays?.exportAll(spec.baseMap.provider) ?? [],
            tilesets: [],
            paint: []
          },
          current
        )
        if (projection && current()) {
          installViewer(projection)
          return true
        }
        projection?.dispose()
        // 只在底图变更时重新取快照。场景切换和页面失活由外层代次终止。
        if (revision === basemapRevision) break
      }
      return false
    } catch {
      if (ownsView()) ElMessage.warning(t('pages.gis.webglFallback'))
      return false
    } finally {
      if (generation === loadGeneration) {
        if (!cesiumViewer && ownsView()) viewMode.value = '2d'
        loading3d.value = false
      }
    }
  }

  /** 三维点选：命中 3D Tiles 要素就把 Batch Table 属性摆到侧栏 */
  const createCesiumPick = (Cesium: CesiumMod, viewer: CesiumViewer) => {
    const handler = new Cesium.ScreenSpaceEventHandler(viewer.canvas)
    handler.setInputAction((movement: { position: unknown }) => {
      const picked = viewer.scene.pick(movement.position as never)
      const hit = cesiumApi?.readTilesetPick(Cesium, picked)
      pick3d.value = hit
      if (hit) {
        sideTab.value = 'scene3d'
        panelOpen.value = true
      }
    }, Cesium.ScreenSpaceEventType.LEFT_CLICK)
    return handler
  }

  const applyBasemap = (): void => {
    if (olMap && olApi) {
      olApi.applyOlBasemap(olMap, baseProvider.value, baseStyle.value)
    }
    if (cesiumMod && cesiumViewer && cesiumApi) {
      cesiumApi.applyCesiumBasemap(cesiumMod, cesiumViewer, baseProvider.value, baseStyle.value)
      applyCesiumBackdrop()
    }
  }

  // 仅调整显示投影。展示模式切换不重新导入草图、重新请求图层或改动历史。
  const applyView = async (spec: GisSceneSpec): Promise<void> => {
    const generation = loadGeneration
    await nextTick()
    if (generation !== loadGeneration || viewMode.value !== spec.viewMode) return
    if (spec.viewMode === '2d') {
      if (olApi && olMap) {
        olApi.setOlView(olMap, spec.view2d, baseProvider.value)
        olMap.updateSize()
      }
      return
    }
    const created = await ensureCesium(spec.view3d)
    if (generation !== loadGeneration || viewMode.value !== '3d') return
    if (cesiumMod && cesiumViewer && cesiumApi) {
      if (!created) {
        cesiumApi.flyCesiumTo(cesiumMod, cesiumViewer, spec.view3d, baseProvider.value)
        await refreshCesiumSketch()
      }
      if (generation !== loadGeneration || !cesiumViewer) return
      cesiumViewer.resize()
      cesiumApi.scheduleCesiumRender(cesiumViewer, 120)
      await syncCesiumTilesets()
    }
  }

  const pickDefaultProvider = (): void => {
    const code = rememberedOrFirst(status.value.providers)
    if (hasReadyProvider.value) {
      baseProvider.value = code
      lastProvider.value = code
      rememberGisProvider(code)
    }
  }

  const onBasemapChange = (): void => {
    if (sceneLoading.value) return
    sceneDocument.value.revision++
    if (baseProvider.value === lastProvider.value) {
      applyBasemap()
      return
    }
    const view2d =
      olMap && olApi ? olApi.readOlView(olMap, lastProvider.value) : { ...DEFAULT_SCENE.view2d }
    applyBasemap()
    if (olMap && olApi) {
      olApi.setOlView(olMap, view2d, baseProvider.value)
    }
    lastProvider.value = baseProvider.value
    renderSketch(featureRows.value, selectedId.value)
    rememberGisProvider(baseProvider.value)
    void applyOverlays(currentOverlayRefs())
  }

  const onViewModeChange = async (): Promise<void> => {
    if (sceneLoading.value) return
    sceneDocument.value.revision++
    const spec = captureSpec()
    spec.viewMode = viewMode.value
    if (viewMode.value === '3d') {
      sketch?.abort()
      tool.value = 'pan'
      spec.view3d = {
        lon: spec.view2d.center[0],
        lat: spec.view2d.center[1],
        height: Math.max(2500, 40000000 / Math.pow(2, spec.view2d.zoom)),
        heading: 0,
        pitch: -55
      }
    } else {
      spec.view2d.center = [spec.view3d.lon, spec.view3d.lat]
    }
    await applyView(spec)
  }

  const onToolChange = async (val: string | number | boolean | undefined): Promise<void> => {
    const next = String(val) as GisDrawTool
    if (next !== 'pan' && next !== 'select' && viewMode.value === '3d') {
      ElMessage.info(t('pages.gis.drawNeed2d'))
      viewMode.value = '2d'
      await onViewModeChange()
    }
    tool.value = next
    sketch?.setTool(next)
  }

  const syncOverlayRows = (): void => {
    overlayRows.value = overlays?.list() ?? []
  }

  const setOverlayVisible = (id: string, visible: boolean): void => {
    overlays?.setVisible(id, visible)
    const row = overlayRows.value.find((item) => item.id === id)
    if (row) {
      row.visible = visible
    }
  }

  const setOverlayOpacity = (id: string, raw: number | number[]): void => {
    const pct = Number(Array.isArray(raw) ? raw[0] : raw)
    if (!Number.isFinite(pct)) {
      return
    }
    overlays?.setOpacity(id, pct / 100)
    const row = overlayRows.value.find((item) => item.id === id)
    if (row) {
      row.opacity = Math.min(1, Math.max(0, pct / 100))
    }
  }

  // ==================== 空间查询 ====================

  const queryLayerId = ref<string>('')
  const queryMeters = ref(2000)
  const queryBusy = ref(false)
  const queryHint = ref('')
  const querySkipped = ref(0)
  const QUERY_OVERLAY_ID = 'ov-spatial-query'

  /** 只有矢量 / 热力图层有几何可查，栅格与三维切片没有 */
  const queryableLayers = computed(() =>
    (Array.isArray(catalogLayers.value) ? catalogLayers.value : []).filter(
      (row) => row.kind === 'vector' || row.kind === 'heatmap'
    )
  )

  // 目录到位后默认选要素最多的那层：多数情况就是用户想查的，省掉一次必然的下拉操作
  watch(queryableLayers, (rows) => {
    if (queryLayerId.value || !rows.length) {
      return
    }
    const biggest = rows.reduce((a, b) => ((b.featureCount ?? 0) > (a.featureCount ?? 0) ? b : a))
    queryLayerId.value = String(biggest.id)
  })

  /** 把命中要素画成一个临时叠加层，再查一次就整层替换 */
  const showQueryResult = (result: GisSpatialResult): void => {
    const feats = collectionToSketch(result)
    overlays?.set(QUERY_OVERLAY_ID, feats, baseProvider.value, {
      name: t('pages.gis.wsSideQuery'),
      kind: 'vector',
      visible: true,
      color: '#f97316'
    })
    syncOverlayRows()
    querySkipped.value = skippedCount(result)
    queryHint.value = feats.length
      ? `${t('pages.gis.wsQueryHitCount')} ${result.count} · ${t('pages.gis.wsQueryEngine')} ${result.engine}` +
        (result.truncated ? ` · ${t('pages.gis.wsQueryTruncated')}` : '')
      : t('pages.gis.wsQueryEmpty')
    if (feats.length) {
      overlays?.fit(QUERY_OVERLAY_ID)
    }
  }

  /** 三个查询共用的前置检查与异常收口，避免各自重复 try/catch */
  const runQuery = async (fn: (layerId: string) => Promise<GisSpatialResult>): Promise<void> => {
    if (!queryLayerId.value) {
      querySkipped.value = 0
      queryHint.value = t('pages.gis.wsQueryNoLayer')
      return
    }
    queryBusy.value = true
    try {
      showQueryResult(await fn(queryLayerId.value))
    } catch (e) {
      querySkipped.value = 0
      queryHint.value = e instanceof Error ? e.message : String(e)
    } finally {
      queryBusy.value = false
    }
  }

  const runQueryBbox = (): Promise<void> =>
    runQuery(async (layerId) => {
      if (!olMap || !olApi) {
        throw new Error('map not ready')
      }
      const box = olApi.readOlExtentLonLat(olMap, baseProvider.value)
      return fetchGisSpatialBbox({ layerId, ...box })
    })

  const runQueryRadius = (): Promise<void> =>
    runQuery(async (layerId) => {
      const center = currentCenter()
      return fetchGisSpatialRadius({
        layerId,
        lon: center[0],
        lat: center[1],
        meters: queryMeters.value
      })
    })

  const runQueryNearest = (): Promise<void> =>
    runQuery(async (layerId) => {
      const center = currentCenter()
      return fetchGisSpatialNearest({ layerId, lon: center[0], lat: center[1], limit: 10 })
    })

  /** 半径与最近邻以当前地图中心为基准点，省掉一个额外的取点交互 */
  const currentCenter = (): [number, number] => {
    if (olMap && olApi) {
      return olApi.readOlView(olMap, baseProvider.value).center
    }
    return [116.397428, 39.90923]
  }

  /**
   * 定位到图层。瓦片图层前端手里没有要素，OpenLayers 算不出范围，
   * 改用图层入库时算好的 bbox。
   */
  const fitOverlay = (row: OverlayEntry): void => {
    if (!row.tiled) {
      overlays?.fit(row.id)
      return
    }
    const meta = (Array.isArray(catalogLayers.value) ? catalogLayers.value : []).find(
      (l) => String(l.id) === String(row.layerId)
    )
    let box: number[] | undefined
    try {
      const parsed = meta?.bbox ? JSON.parse(meta.bbox) : undefined
      if (Array.isArray(parsed) && parsed.length === 4) {
        box = parsed.map(Number)
      }
    } catch {
      box = undefined
    }
    if (!box || box.some((n) => !Number.isFinite(n))) {
      return
    }
    if (olMap && olApi) {
      olApi.fitOlLonLatExtent(olMap, baseProvider.value, box[0], box[1], box[2], box[3])
    }
  }

  /** 是否改用矢量瓦片渲染：能力在、底图不纠偏、要素够多、且是矢量图层 */
  const shouldTile = (meta: GisLayerRow | undefined, provider = baseProvider.value): boolean =>
    Boolean(
      spatial.value.mvt &&
      tileFriendlyProvider(provider) &&
      meta &&
      meta.kind === 'vector' &&
      (meta.featureCount ?? 0) >= TILE_THRESHOLD
    )

  /** 当前全部叠加引用：二维图层 + 三维切片。重排 overlays 时必须带全，否则会丢层 */
  const currentOverlayRefs = (): GisOverlayRef[] => [
    ...(overlays?.list().map((row) => ({
      id: row.id,
      layerId: row.layerId,
      name: row.name,
      kind: row.kind,
      visible: row.visible,
      color: row.color,
      opacity: row.opacity
    })) ?? []),
    ...tilesetRows.value.map((row) => ({
      id: row.id,
      layerId: row.layerId,
      name: row.name,
      kind: '3dtiles' as OverlayKind,
      visible: row.visible
    }))
  ]

  // 先准备绘制指令。所有异步读取完成之前不触碰当前地图、图层和切片。
  const prepareOverlays = async (
    refs: GisOverlayRef[],
    provider: GisProviderCode,
    current: () => boolean
  ) => {
    const paint: Array<(target: OlOverlayHandle) => void> = []
    const tilesets: TilesetRow[] = []
    const vectors: GisSketchFeature[] = []
    for (const item of refs) {
      if (!current()) return
      const { layerId, visible, color, opacity } = item
      if (layerId == null || layerId === '') continue
      const id = `ov-${layerId}`
      const meta = catalogLayers.value.find((l) => String(l.id) === String(layerId))
      if (shouldTile(meta, provider)) {
        const url = gisMvtUrlTemplate(layerId, meta?.updateTime)
        paint.push((target) =>
          target.setTiles(id, url, {
            layerId,
            name: item.name || meta?.name || '',
            count: meta?.featureCount ?? 0,
            visible,
            color,
            opacity
          })
        )
        continue
      }
      const row = await fetchGisLayerDetail(layerId)
      if (!current()) return
      if (row.id != null && String(row.id) !== String(layerId)) throw new Error('Layer mismatch')
      const parsed: unknown = row.dataJson ? JSON.parse(row.dataJson) : {}
      const name = item.name || row.name
      if (row.kind === '3dtiles') {
        const spec = parseTilesetSpec(parsed)
        if (!spec) throw new Error('Invalid tileset')
        tilesets.push({ id: `ts-${layerId}`, layerId, name, visible, spec })
      } else if (row.kind === 'xyz' || row.kind === 'wms') {
        const raster = parseRasterSpec(parsed)
        if (!raster) throw new Error('Invalid raster')
        const kind = row.kind
        paint.push((target) =>
          target.setRaster(id, raster, { layerId, name, kind, visible, opacity })
        )
      } else {
        const features = collectionToSketch(parsed)
        const kind = overlayKindOf(item.kind, row.kind)
        if (visible) vectors.push(...features)
        paint.push((target) =>
          target.set(id, features, provider, { layerId, name, kind, visible, color, opacity })
        )
      }
    }
    return { paint, tilesets, vectors }
  }

  type PreparedOverlays = NonNullable<Awaited<ReturnType<typeof prepareOverlays>>>

  const createOverlays = (layers: PreparedOverlays, map: Map): OlOverlayHandle => {
    const target = attachOlOverlays(map)
    try {
      for (const draw of layers.paint) draw(target)
      target.setCluster(clusterOn.value)
      return target
    } catch (error) {
      target.destroy()
      throw error
    }
  }

  const replaceOverlays = (target: OlOverlayHandle, layers: PreparedOverlays) => {
    overlays?.destroy()
    overlays = target
    tilesetRows.value = layers.tilesets
    pick3d.value = undefined
    trackHeatOn.value = false
    syncOverlayRows()
  }

  let overlayGeneration = 0
  const applyOverlays = async (refs: GisOverlayRef[]): Promise<boolean> => {
    const seq = ++overlayGeneration
    const current = () => lifetime.alive() && seq === overlayGeneration && !sceneLoading.value
    try {
      const layers = await prepareOverlays(refs, baseProvider.value, current)
      if (!current() || !layers || !olMap) return false
      replaceOverlays(createOverlays(layers, olMap), layers)
      void refreshCesiumSketch()
      void syncCesiumTilesets()
      return true
    } catch {
      if (current()) ElMessage.error(t('common.session.loadFailed'))
      return false
    }
  }

  const addOverlay = async (row: GisLayerRow): Promise<void> => {
    if (row.id == null || row.id === '') {
      return
    }
    if (row.kind === '3dtiles') {
      await addTilesetLayer(row)
      return
    }
    const already = overlayRows.value.some((o) => String(o.layerId) === String(row.id))
    if (already) {
      overlays?.fit(`ov-${row.id}`)
      return
    }
    const applied = await applyOverlays([
      ...currentOverlayRefs(),
      {
        id: `ov-${row.id}`,
        layerId: row.id,
        name: row.name,
        kind: overlayKindOf(row.kind),
        visible: true
      }
    ])
    if (applied) overlays?.fit(`ov-${row.id}`)
  }

  const dropOverlay = (id: string): void => {
    if (id === TRACK_HEAT_ID) {
      trackHeatOn.value = false
    }
    overlays?.remove(id)
    syncOverlayRows()
    void refreshCesiumSketch()
  }

  /** 把图层 dataJson 解析成三维切片行；同一图层重复加只更新可见性 */
  const registerTileset = (
    layerId: string | number,
    name: string,
    parsed: unknown,
    visible: boolean
  ): void => {
    const spec = parseTilesetSpec(parsed)
    if (!spec) {
      return
    }
    const id = `ts-${layerId}`
    const exist = tilesetRows.value.find((row) => row.id === id)
    if (exist) {
      exist.visible = visible
      exist.spec = spec
      return
    }
    tilesetRows.value.push({ id, layerId, name, visible, spec })
  }

  /** 让 Cesium 侧的切片与 tilesetRows 对齐：缺的加载、多的移除、显隐同步 */
  const syncCesiumTilesets = async (): Promise<void> => {
    const generation = loadGeneration
    if (!tilesetRows.value.length && !loadedTilesets.size) {
      return
    }
    if (viewMode.value !== '3d') {
      return
    }
    await ensureCesium()
    if (generation !== loadGeneration || !cesiumMod || !cesiumViewer || !cesiumApi) {
      return
    }
    const viewer = cesiumViewer
    const api = cesiumApi
    const mod = cesiumMod
    const queue = layerQueue
    const ownsViewer = () =>
      lifetime.alive() &&
      generation === loadGeneration &&
      viewer === cesiumViewer &&
      !viewer.isDestroyed()
    for (const [id, tileset] of loadedTilesets) {
      const row = tilesetRows.value.find((item) => item.id === id)
      if (!row || JSON.stringify(row.spec) !== loadedSpecs.get(id)) {
        api.removeCesiumTileset(viewer, tileset)
        loadedTilesets.delete(id)
        loadedSpecs.delete(id)
      }
    }
    for (const row of tilesetRows.value) {
      if (!ownsViewer()) return
      const existing = loadedTilesets.get(row.id)
      if (existing) {
        existing.show = row.visible
        continue
      }
      const spec = { ...row.spec }
      const fingerprint = JSON.stringify(spec)
      const target = () =>
        tilesetRows.value.find(
          (item) => item.id === row.id && JSON.stringify(item.spec) === fingerprint
        )
      const current = () => ownsViewer() && !!target()
      if (!current()) continue
      await queue.run(JSON.stringify([generation, row.id, fingerprint]), async () => {
        try {
          const tileset = await api.loadCesiumTileset(mod, viewer, spec, current)
          if (!tileset) return
          const latest = target()
          if (!ownsViewer() || !latest) {
            if (!viewer.isDestroyed()) api.removeCesiumTileset(viewer, tileset)
            return
          }
          loadedTilesets.set(row.id, tileset)
          loadedSpecs.set(row.id, fingerprint)
          tileset.show = latest.visible
          api.flyToCesiumTileset(mod, viewer, tileset)
        } catch {
          if (current()) ElMessage.error(t('pages.gis.tilesetFailed', { name: row.name }))
        }
      })
    }
  }

  const addTilesetLayer = async (row: GisLayerRow): Promise<void> => {
    const generation = loadGeneration
    const detail = await fetchGisLayerDetail(row.id as GisId)
    if (generation !== loadGeneration || sceneLoading.value) return
    let parsed: unknown
    try {
      parsed = detail.dataJson ? JSON.parse(detail.dataJson) : {}
    } catch {
      parsed = {}
    }
    registerTileset(row.id as GisId, row.name, parsed, true)
    if (viewMode.value !== '3d') {
      viewMode.value = '3d'
      await onViewModeChange()
    }
    sideTab.value = 'scene3d'
    await syncCesiumTilesets()
  }

  const setTilesetVisible = (id: string, visible: boolean): void => {
    const row = tilesetRows.value.find((item) => item.id === id)
    if (!row) {
      return
    }
    row.visible = visible
    const tileset = loadedTilesets.get(id)
    if (tileset) {
      tileset.show = visible
    }
  }

  const fitTileset = (id: string): void => {
    const tileset = loadedTilesets.get(id)
    if (tileset && cesiumViewer && cesiumApi && cesiumMod) {
      cesiumApi.flyToCesiumTileset(cesiumMod, cesiumViewer, tileset)
    }
  }

  const dropTileset = (id: string): void => {
    const tileset = loadedTilesets.get(id)
    if (tileset && cesiumViewer && cesiumApi) {
      cesiumApi.removeCesiumTileset(cesiumViewer, tileset)
    }
    loadedTilesets.delete(id)
    loadedSpecs.delete(id)
    tilesetRows.value = tilesetRows.value.filter((row) => row.id !== id)
    pick3d.value = undefined
  }

  const onTerrainChange = async (val: boolean): Promise<void> => {
    const seq = ++terrainSeq
    const generation = loadGeneration
    if (val && !terrainReady.value) {
      ElMessage.info(t('pages.gis.terrainUnsetTip'))
      return
    }
    if (viewMode.value !== '3d') {
      viewMode.value = '3d'
      await onViewModeChange()
    }
    await ensureCesium()
    if (!cesiumMod || !cesiumViewer || !cesiumApi) {
      return
    }
    // 开关状态以实际生效结果为准，接地形服务失败就弹回关闭
    if (generation !== loadGeneration) return
    const viewer = cesiumViewer
    const current = () =>
      seq === terrainSeq && generation === loadGeneration && viewer === cesiumViewer
    const enabled = await cesiumApi
      .setCesiumTerrain(cesiumMod, viewer, val, status.value.terrainUrl, current)
      .catch(() => {
        if (current()) ElMessage.error(t('pages.gis.terrainFailed'))
        return false
      })
    if (current()) terrainOn.value = enabled
  }

  const onExtrudeChange = async (val: boolean): Promise<void> => {
    const generation = loadGeneration
    extrudeOn.value = val
    if (viewMode.value !== '3d') {
      viewMode.value = '3d'
      await onViewModeChange()
    }
    await ensureCesium()
    if (generation !== loadGeneration || !cesiumMod || !cesiumApi) {
      return
    }
    const count = cesiumApi.setCesiumExtrude(cesiumMod, cesiumSketch, val)
    if (val && !count) {
      ElMessage.info(t('pages.gis.extrudeEmpty'))
    }
    cesiumViewer?.scene.requestRender()
  }

  const toggleTrackHeat = async (): Promise<void> => {
    if (!loadTrackApi || !trackModuleOn.value) {
      return
    }
    if (trackHeatOn.value) {
      overlays?.remove(TRACK_HEAT_ID)
      trackHeatOn.value = false
      syncOverlayRows()
      return
    }
    try {
      const { fetchTrackAppPage, fetchTrackGeo } = await loadTrackApi()
      const preferred = localStorage.getItem('track:appKey') || ''
      const page = await fetchTrackAppPage({ pageNum: 1, pageSize: 20 })
      const records = page?.records || []
      if (!records.length) {
        ElMessage.info(t('pages.gis.trackHeatEmpty'))
        return
      }
      const ordered = [...records]
      if (preferred) {
        ordered.sort((a, b) => {
          if (a.appKey === preferred) return -1
          if (b.appKey === preferred) return 1
          return 0
        })
      }
      let feats: ReturnType<typeof geoPointsToSketch> = []
      for (const row of ordered) {
        if (!row.appKey) continue
        const geo = await fetchTrackGeo({ appKey: row.appKey, days: 7 })
        feats = geoPointsToSketch(geo?.points || [])
        if (feats.length) break
      }
      if (!feats.length) {
        ElMessage.info(t('pages.gis.trackHeatEmpty'))
        return
      }
      overlays?.set(TRACK_HEAT_ID, feats, baseProvider.value, {
        name: t('pages.gis.trackHeat'),
        kind: 'heatmap',
        color: '#ef4444'
      })
      overlays?.fit(TRACK_HEAT_ID)
      trackHeatOn.value = true
      syncOverlayRows()
    } catch {
      ElMessage.info(t('pages.gis.trackHeatEmpty'))
    }
  }

  const onMoreTool = (cmd: string | number): void => {
    const key = String(cmd)
    if (key.startsWith('tool:')) {
      void onToolChange(key.slice(5))
      return
    }
    if (key === 'heatmap') {
      heatmapOn.value = !heatmapOn.value
      onHeatmapChange(heatmapOn.value)
      return
    }
    if (key === 'trackHeat') {
      void toggleTrackHeat()
      return
    }
    if (key === 'cluster') {
      clusterOn.value = !clusterOn.value
      onClusterChange(clusterOn.value)
      return
    }
    if (key === 'overview') {
      overviewOn.value = !overviewOn.value
      onOverviewChange(overviewOn.value)
      return
    }
    if (key === 'newScene') {
      void newScene()
      return
    }
    if (key === 'removeScene') {
      void removeScene()
      return
    }
    if (key === 'undo') {
      stepHistory('undo')
      return
    }
    if (key === 'redo') {
      stepHistory('redo')
      return
    }
    if (key === 'locate') {
      locateMe()
      return
    }
    if (key === 'fit') {
      if (overlayRows.value.length) {
        overlays?.fitAll()
      } else {
        sketch?.fitAll()
      }
      return
    }
    if (key === 'snapshot') {
      void takeSnapshot()
      return
    }
    if (key === 'export') {
      exportGeoJson()
      return
    }
    if (key === 'import') {
      fileRef.value?.click()
      return
    }
    if (key === 'buffer') {
      void bufferSelected()
      return
    }
    if (key === 'analyze') {
      void router.push('/gis/analyze')
      return
    }
    if (key === 'clear') {
      void clearSketch()
    }
  }

  const loadCatalog = async (): Promise<void> => {
    const list = await fetchGisLayerList()
    catalogLayers.value = Array.isArray(list) ? list : []
    try {
      const st = await fetchGisSpatialStatus()
      if (st) {
        spatial.value = st
      }
    } catch {
      // 空间能力探测失败按不可用处理，整层渲染这条老路始终可用
    }
  }

  const overlayKindOf = (kind?: string, fallback?: string): OverlayKind => {
    const raw = kind || fallback
    if (raw === 'heatmap' || raw === 'xyz' || raw === 'wms' || raw === '3dtiles') {
      return raw
    }
    return 'vector'
  }

  const overlayKindText = (kind: OverlayKind): string => {
    if (kind === 'heatmap') {
      return t('pages.gis.heatmap')
    }
    if (kind === 'xyz') {
      return t('pages.gis.kindXyz')
    }
    if (kind === 'wms') {
      return t('pages.gis.kindWms')
    }
    if (kind === '3dtiles') {
      return t('pages.gis.kind3dtiles')
    }
    return t('pages.gis.kindVector')
  }

  const onClusterChange = (val: string | number | boolean): void => {
    overlays?.setCluster(Boolean(val))
  }

  const onHeatmapChange = (val: string | number | boolean): void => {
    sketch?.setHeatmap(Boolean(val))
  }

  const onOverviewChange = (val: string | number | boolean): void => {
    overview?.setEnabled(Boolean(val))
  }

  const takeSnapshot = async (): Promise<void> => {
    if (!olMap) {
      return
    }
    const url = await snapshotOlMap(olMap)
    downloadDataUrl(url, `${(sceneName.value.trim() || 'map').replace(/[\\/:*?"<>|]/g, '_')}.png`)
    ElMessage.success(t('pages.gis.snapshot'))
  }

  const bufferSelected = async (): Promise<void> => {
    const feat = selectedFeat.value
    if (!feat) {
      return
    }
    const data = await fetchGisAnalyze({
      op: 'buffer',
      distance: 500,
      payload: { type: 'FeatureCollection', features: [feat] }
    })
    overlays?.set('ov-buffer-tmp', collectionToSketch(data.collection), baseProvider.value, {
      name: t('pages.gis.opBuffer'),
      kind: 'vector',
      color: '#b45309'
    })
    overlays?.fit('ov-buffer-tmp')
    syncOverlayRows()
  }

  type GisPoiSuggest = GisPoi & { value: string }

  const queryPoi = async (q: string): Promise<GisPoiSuggest[]> => {
    const keyword = q.trim()
    if (keyword.length < 2 || !searchAvailable.value) {
      return []
    }
    try {
      const center =
        olMap && olApi
          ? olApi.readOlView(olMap, baseProvider.value).center
          : DEFAULT_SCENE.view2d.center
      const list = await fetchGisSearch({
        q: keyword,
        lon: center[0],
        lat: center[1],
        provider: baseProvider.value
      })
      return (list ?? []).map((item) => ({
        ...item,
        value: item.name
      }))
    } catch (e) {
      // 搜索失败要让用户看见（后端文案优先），不能静默空结果让人以为没这个地方；grouping 防逐字输入刷屏
      ElMessage.error({
        message: e instanceof Error && e.message ? e.message : t('pages.gis.searchFailed'),
        duration: 5000,
        grouping: true
      })
      return []
    }
  }

  const onPoiSelect = (item: Record<string, unknown>): void => {
    const name = String(item.name ?? '')
    const lon = Number(item.lon)
    const lat = Number(item.lat)
    if (!name || !Number.isFinite(lon) || !Number.isFinite(lat)) {
      return
    }
    searchText.value = name
    flyTo(lon, lat, 16)
    sketch?.addWgs84Point([lon, lat], baseProvider.value, name, String(item.address ?? ''))
    placeText.value = [name, item.address].filter(Boolean).join(' · ')
    ElMessage.success(t('pages.gis.located'))
    // 选中后收起建议浮层，避免挡住地图点击（逆地理 / 标绘）
    void nextTick(() => searchRef.value?.blur?.())
  }

  const applyGoto = (): void => {
    const lonlat = parseLonLatText(gotoText.value)
    if (!lonlat) {
      ElMessage.warning(t('pages.gis.gotoInvalid'))
      return
    }
    flyTo(lonlat[0], lonlat[1], 15)
    sketch?.addWgs84Point(
      lonlat,
      baseProvider.value,
      t('pages.gis.gotoPoint'),
      `${lonlat[0]}, ${lonlat[1]}`
    )
    gotoOpen.value = false
  }

  const exportGeoJson = (): void => {
    const features = featureRows.value
    const body = JSON.stringify({ type: 'FeatureCollection', features }, null, 2)
    const blob = new Blob([body], { type: 'application/geo+json' })
    const href = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = href
    link.download = `${(sceneName.value.trim() || 'scene').replace(/[\\/:*?"<>|]/g, '_')}.geojson`
    link.click()
    URL.revokeObjectURL(href)
  }

  const onImportFile = async (ev: Event): Promise<void> => {
    const generation = loadGeneration
    const input = ev.target as HTMLInputElement
    const file = input.files?.[0]
    input.value = ''
    if (!file) return
    let parsed: unknown
    try {
      parsed = JSON.parse(await file.text())
    } catch {
      ElMessage.error(t('pages.gis.importFail'))
      return
    }
    const features = featuresFromImportJson(parsed)
    if (!features.length) {
      ElMessage.warning(t('pages.gis.importEmpty'))
      return
    }
    if (featureRows.value.length) {
      try {
        await ElMessageBox.confirm(t('pages.gis.importReplaceConfirm'), t('pages.gis.importJson'), {
          type: 'warning'
        })
      } catch {
        return
      }
    }
    if (generation !== loadGeneration || sceneLoading.value) return
    renderSketch(features)
    past.length = future.length = 0
    syncHistory()
    sceneDocument.value.revision++
    void refreshCesiumSketch()
    ElMessage.success(t('pages.gis.imported', { n: features.length }))
  }

  const onSketchKey = (ev: KeyboardEvent): void => {
    if (!workspaceActive || !olMap || sceneLoading.value || !onWorkspacePage()) return
    const el = ev.target as HTMLElement | null
    const tag = el?.tagName
    if (tag === 'INPUT' || tag === 'TEXTAREA' || el?.isContentEditable) {
      return
    }
    const meta = ev.ctrlKey || ev.metaKey
    if (meta && ev.key.toLowerCase() === 'z' && !ev.shiftKey) {
      ev.preventDefault()
      stepHistory('undo')
      return
    }
    if (meta && (ev.key.toLowerCase() === 'y' || (ev.key.toLowerCase() === 'z' && ev.shiftKey))) {
      ev.preventDefault()
      stepHistory('redo')
    }
  }

  const bindSketchEvents = () => {
    if (!workspaceActive || !olMap || !lifetime.alive()) return
    document.addEventListener('keydown', onSketchKey)
    window.addEventListener('pointerup', endGesture)
    window.addEventListener('pointercancel', endGesture)
  }

  const unbindSketchEvents = () => {
    workspaceActive = false
    document.removeEventListener('keydown', onSketchKey)
    window.removeEventListener('pointerup', endGesture)
    window.removeEventListener('pointercancel', endGesture)
    endGesture()
  }

  let sceneListSeq = 0
  const loadScenes = async (): Promise<void> => {
    const seq = ++sceneListSeq
    const page = await fetchGisScenePage({ pageNum: 1, pageSize: 50 })
    if (seq === sceneListSeq) scenes.value = page?.records ?? []
  }

  const cancelSceneLoad = () => {
    ++loadGeneration
    pendingViewer?.dispose()
    pendingViewer = undefined
    ++overlayGeneration
    ++routeQuerySeq
    if (loading3d.value && !cesiumViewer) viewMode.value = '2d'
    loading3d.value = false
    sceneLoading.value = false
    sceneError.value = false
    requestedSceneId.value = loadedSceneId.value
  }

  // 详情、图层、三维资源均就绪后才在同一个同步步骤切换编辑文档。
  const openScene = async (id?: GisId): Promise<boolean> => {
    cancelSceneLoad()
    const generation = loadGeneration
    const current = () => lifetime.alive() && generation === loadGeneration
    requestedSceneId.value = id
    sceneLoading.value = true
    nameRequired.value = false
    let projection: Awaited<ReturnType<typeof prepareViewer>>
    try {
      const row = id == null ? undefined : await fetchGisSceneDetail(id)
      if (!current()) return false
      if (id != null && (!row || (row.id != null && String(row.id) !== String(id)))) {
        throw new Error('Scene mismatch')
      }
      // parseSceneJson 对损坏的 JSON 有默认回退。编辑已有场景时不能把它当成空白文档。
      if (row?.sceneJson) {
        const data: unknown = JSON.parse(row.sceneJson)
        if (!data || typeof data !== 'object' || Array.isArray(data))
          throw new Error('Invalid scene')
      }
      const spec = parseSceneJson(row?.sceneJson)
      if (!row) spec.baseMap.provider = rememberedOrFirst(status.value.providers)
      const features = sketchFeaturesFromLayers(spec.layers)
      const layers = await prepareOverlays(spec.overlayLayers ?? [], spec.baseMap.provider, current)
      if (!current() || !layers) return false
      if (spec.viewMode === '3d') {
        projection = await prepareViewer(spec, features, layers, current)
        if (!current() || !projection) return false
      }
      if (!olApi || !olMap || !sketch) throw new Error('Map unavailable')
      const map = olMap
      const engine = olApi
      const editor = sketch
      const previous = captureSpec()
      const previousFeatures = featureRows.value
      const selection = selectedId.value
      const target = createOverlays(layers, olMap)
      const draw = (source: GisSceneSpec, rows: GisSketchFeature[], selected?: string) => {
        baseProvider.value = lastProvider.value = source.baseMap.provider
        baseStyle.value = source.baseMap.style
        engine.applyOlBasemap(map, baseProvider.value, baseStyle.value)
        engine.setOlView(map, source.view2d, baseProvider.value)
        renderSketch(rows, selected)
        editor.setHeatmap(source.heatmap === true)
        map.updateSize()
      }
      try {
        draw(spec, features)
      } catch (error) {
        target.destroy()
        draw(previous, previousFeatures, selection)
        throw error
      }
      replaceOverlays(target, layers)
      installViewer(projection)
      projection = undefined
      viewMode.value = spec.viewMode
      heatmapOn.value = spec.heatmap === true
      terrainOn.value = spec.terrain === true && terrainReady.value
      extrudeOn.value = spec.extrude === true
      tool.value = 'pan'
      sketch.abort()
      endGesture()
      past.length = future.length = 0
      syncHistory()
      const loadedId = row?.id ?? id
      sceneDocument.value = { id: loadedId, name: row?.name ?? '', revision: 0, savedRevision: 0 }
      requestedSceneId.value = loadedId
      syncSceneQuery(loadedId)
      void nextTick(() => {
        if (!current()) return
        olMap?.updateSize()
        cesiumViewer?.resize()
      })
      return true
    } catch {
      if (current()) {
        requestedSceneId.value = loadedSceneId.value
        sceneError.value = true
        failedSceneId.value = id
      }
      return false
    } finally {
      projection?.dispose()
      if (current()) sceneLoading.value = false
    }
  }

  const onSelectScene = (id?: GisId) => {
    if (id == null || id === '') {
      cancelSceneLoad()
      return
    }
    return openScene(id)
  }

  const newScene = () => openScene()

  const saveScene = async (): Promise<void> => {
    if (!canSaveScene.value || !olMap || !sketch) return
    const doc = sceneDocument.value
    const name = doc.name.trim()
    if (!name) {
      nameRequired.value = true
      sceneNameRef.value?.focus?.()
      return
    }
    const revision = doc.revision
    const snapshot = Object.freeze({ id: doc.id, name, sceneJson: JSON.stringify(captureSpec()) })
    saving.value = true
    try {
      const saved = await fetchSaveGisScene(snapshot)
      if (sceneDocument.value === doc) {
        doc.savedRevision = revision
        if (doc.id == null && saved.id != null) {
          doc.id = saved.id
          if (!sceneLoading.value) requestedSceneId.value = doc.id
        }
      }
      await loadScenes()
    } catch {
      // 请求层已提示，保留编辑内容以便重试。
    } finally {
      saving.value = false
    }
  }

  const removeScene = async (): Promise<void> => {
    const id = loadedSceneId.value
    const generation = loadGeneration
    if (id == null || !canSaveScene.value) return
    try {
      await ElMessageBox.confirm(
        t('pages.gis.deleteSceneConfirm', { name: sceneName.value || '' }),
        t('pages.gis.deleteScene'),
        { type: 'warning' }
      )
      if (generation !== loadGeneration || !canSaveScene.value) return
      saving.value = true
      try {
        await fetchRemoveGisScene([id])
        if (generation === loadGeneration) await newScene()
        await loadScenes()
      } finally {
        saving.value = false
      }
    } catch {
      // 取消或请求层已提示
    }
  }

  const clearSketch = async (): Promise<void> => {
    const generation = loadGeneration
    try {
      await ElMessageBox.confirm(t('pages.gis.featClearConfirm'), t('pages.gis.featClearTitle'), {
        type: 'warning'
      })
    } catch {
      return
    }
    if (generation !== loadGeneration || sceneLoading.value) return
    beginGesture()
    sketch?.clear()
    endGesture()
  }

  const locateMe = (): void => {
    if (!navigator.geolocation) {
      ElMessage.warning(t('pages.gis.locateDenied'))
      return
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const center: [number, number] = [pos.coords.longitude, pos.coords.latitude]
        if (olMap && olApi) {
          olApi.setOlView(olMap, { center, zoom: 15, rotation: 0 }, baseProvider.value)
        }
        if (viewMode.value === '3d' && cesiumMod && cesiumViewer && cesiumApi) {
          cesiumApi.flyCesiumTo(
            cesiumMod,
            cesiumViewer,
            { lon: center[0], lat: center[1], height: 2500, heading: 0, pitch: -45 },
            baseProvider.value
          )
        }
      },
      () => ElMessage.warning(t('pages.gis.locateDenied')),
      { enableHighAccuracy: true, timeout: 8000 }
    )
  }

  const bootMap = async (): Promise<void> => {
    pickDefaultProvider()
    await nextTick()
    await ensureOl()
    applyBasemap()
  }

  const queryId = (raw: unknown): string => {
    if (typeof raw === 'string' || typeof raw === 'number') {
      const text = String(raw).trim()
      return /^\d+$/.test(text) ? text : ''
    }
    return ''
  }

  const onWorkspacePage = (): boolean => {
    const path = route.path.replace(/\/+$/, '')
    return path === '/gis/workspace' || route.name === 'GisWorkspace'
  }

  let routeQuerySeq = 0
  let consumedSceneId = ''

  // 提交文档后再同步地址。缓存标签仍可能携带替换前的深链。
  const syncSceneQuery = (id?: GisId) => {
    if (!workspaceActive || !onWorkspacePage()) return
    const previous = queryId(route.query.sceneId)
    if (previous) consumedSceneId = previous
    const next = id == null ? '' : String(id)
    if (previous === next) return
    const query = { ...route.query }
    if (next) query.sceneId = next
    else delete query.sceneId
    void router.replace({ query, hash: route.hash }).catch(() => {
      // 导航失败时保留已提交的文档，激活时仍按已消费的深链判定。
    })
  }

  const applyLayerIdQuery = async (rawLayerId: unknown): Promise<void> => {
    if (!workspaceActive || !onWorkspacePage() || !olMap) {
      return
    }
    const layerIdQ = queryId(rawLayerId)
    if (!layerIdQ) {
      return
    }
    const seq = ++routeQuerySeq
    try {
      const row = await fetchGisLayerDetail(layerIdQ)
      if (seq !== routeQuerySeq || !olMap || sceneLoading.value) {
        return
      }
      await addOverlay(row)
    } catch {
      /* HTTP 拦截器已提示错误 */
    }
  }

  const applyRouteQuery = async (explicitNavigation = false): Promise<void> => {
    if (!workspaceActive || !onWorkspacePage()) {
      return
    }
    const sceneIdQ = queryId(route.query.sceneId)
    const layerIdQ = queryId(route.query.layerId)
    const demoQ = typeof route.query.demo === 'string' ? route.query.demo.trim() : ''
    if (sceneIdQ) {
      if (sceneLoading.value && sceneIdQ === String(requestedSceneId.value)) return
      if (sceneIdQ === String(loadedSceneId.value)) {
        if (sceneLoading.value) cancelSceneLoad()
        if (!explicitNavigation && layerIdQ && !sceneDirty.value) await applyLayerIdQuery(layerIdQ)
        return
      }
      if (!explicitNavigation && sceneDirty.value && sceneIdQ === consumedSceneId) {
        syncSceneQuery(loadedSceneId.value)
        return
      }
      const opening = openScene(sceneIdQ)
      const seq = routeQuerySeq
      if (!(await opening) || seq !== routeQuerySeq) return
      await applyLayerIdQuery(route.query.layerId)
      return
    }
    if (sceneLoading.value) cancelSceneLoad()
    if (demoQ) {
      await router.replace({ path: '/gis/lab', query: { code: demoQ } })
      return
    }
    if (layerIdQ) {
      await applyLayerIdQuery(layerIdQ)
    }
  }

  watch(
    () => route.query.layerId,
    (nextLayerId) => {
      if (!workspaceActive || !olMap || !onWorkspacePage() || sceneLoading.value) {
        return
      }
      ++routeQuerySeq
      void applyLayerIdQuery(nextLayerId)
    }
  )

  watch(
    () =>
      onWorkspacePage()
        ? `${queryId(route.query.sceneId)}:${String(route.query.demo || '')}`
        : null,
    (next, previous) => {
      if (!olMap || next === null) return
      void applyRouteQuery(previous !== null)
    }
  )

  onActivated(() => {
    workspaceActive = true
    bindSketchEvents()
    if (!olMap) {
      return
    }
    olMap.updateSize()
    syncHudTopOffset()
    void applyRouteQuery()
  })

  const closeOverlays = (): void => {
    cancelSceneLoad()
    gotoOpen.value = false
    panelOpen.value = false
    mobileToolsOpen.value = false
    searchRef.value?.blur?.()
    ElMessageBox.close()
  }

  onDeactivated(() => {
    unbindSketchEvents()
    closeOverlays()
  })

  onBeforeRouteLeave(() => {
    closeOverlays()
  })

  watch(panelOpen, (open) => {
    if (open) {
      void loadCatalog()
    }
  })

  let initSeq = 0
  async function init(): Promise<void> {
    const seq = ++initSeq
    const current = () => lifetime.alive() && seq === initSeq
    statusLoading.value = true
    statusError.value = null
    let next: Awaited<ReturnType<typeof fetchGisStatus>>
    try {
      next = await fetchGisStatus({ silent: true })
    } catch (e) {
      if (current() && !isCanceled(e)) statusError.value = e
      return
    } finally {
      if (current()) statusLoading.value = false
    }
    if (!current()) return
    statusLoaded.value = true
    status.value = {
      enabled: next.enabled,
      providers: next.providers,
      terrainUrl: next.terrainUrl ?? '',
      tilesets: next.tilesets ?? []
    }
    if (!status.value.enabled || !hasReadyProvider.value) return
    // 地图容器在状态就绪后才渲染
    await nextTick()
    if (!current()) return
    // 引擎标签与大图层是否走瓦片都依赖这条探测，不能等打开图层面板才拉
    void loadCatalog()
    await loadScenes()
    if (!current()) return
    await bootMap()
    if (!current() || !olMap) return
    await applyRouteQuery()
    if (!current()) return
    bindSketchEvents()
  }

  onMounted(init)

  onBeforeUnmount(() => {
    cancelSceneLoad()
    ++sceneListSeq
    closeOverlays()
    mapReady.value = false
    unbindSketchEvents()
    resizeObs?.disconnect()
    hudTopResizeObs?.disconnect()
    overlays?.destroy()
    overlays = undefined
    overview?.destroy()
    overview = undefined
    sketch?.destroy()
    sketch = undefined
    olMap?.setTarget(undefined)
    olMap?.dispose?.()
    olMap = undefined
    installViewer(undefined)
  })
</script>

<style scoped>
  .gis-workspace {
    display: flex;
    flex-direction: column;
    min-height: 0;
    overflow: hidden;
  }

  .gis-map-shell {
    position: relative;
    flex: 1;
    min-height: 0;
    overflow: hidden;
    background: var(--el-fill-color-darker);
    border-radius: 8px;
  }

  .gis-map {
    position: absolute;
    inset: 0;
  }

  .gis-map :deep(.ol-zoom) {
    top: auto;
    bottom: 52px;
    left: 12px;
  }

  .gis-hud {
    position: absolute;
    z-index: 5;
    display: flex;
    gap: 8px;
    align-items: center;
    padding: 6px 8px;
    background: color-mix(in srgb, var(--el-bg-color) 92%, transparent);
    border: 1px solid var(--el-border-color-extra-light);
    border-radius: 10px;
    box-shadow: var(--el-box-shadow-light);
    -webkit-backdrop-filter: blur(8px);
    backdrop-filter: blur(8px);
  }

  /* 顶部三组工具条排进同一行，中间的搜索条夹在左右两组之间自己伸缩。
     原先搜索条按「居中 + 固定 360px」摆，1366 宽时会和左右两组叠在一起，「跳转坐标」被盖住点不到。
     容器本身不接鼠标，空隙处的拖动和点击照常落到地图上 */
  .gis-hud-top {
    position: absolute;
    top: 12px;
    right: 12px;
    left: 12px;
    z-index: 5;
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    align-items: flex-start;
    justify-content: space-between;
    pointer-events: none;
  }

  /* 显式复位 top/right/bottom/left/transform，防止全局 gis-shell.css 载入后发生级联定位污染 */
  .gis-hud-top > .gis-hud {
    position: static;
    inset: auto;
    flex-shrink: 0;
    pointer-events: auto;
    transform: none;
  }

  .gis-hud-top > .gis-hud-tc {
    flex: 1 1 180px;
    width: auto;
    min-width: 170px;
    max-width: 400px;
  }

  .gis-hud-tl {
    flex-wrap: wrap;
    max-width: 100%;
  }

  .gis-scene-error {
    display: flex;
    flex: 1 1 100%;
    gap: 8px;
    align-items: center;
    max-width: 100%;
    color: var(--el-text-color-primary);
    overflow-wrap: anywhere;
  }

  .gis-hud-tc > .el-button {
    flex-shrink: 0;
  }

  /* 特异性须高于 :root .el-button (0,2,0)，桌面端隐藏、窄屏显示 */
  .gis-map-shell .el-button.gis-mobile-toggle {
    position: absolute;
    top: var(--gis-hud-top-h, 72px);
    left: 10px;
    z-index: 14;
    display: none;
    margin-left: 0;
    background: color-mix(in srgb, var(--el-bg-color) 92%, transparent);
    border-color: var(--el-border-color-light);
    box-shadow: var(--el-box-shadow-light);
    -webkit-backdrop-filter: blur(8px);
    backdrop-filter: blur(8px);
  }

  .gis-hud-rail {
    top: var(--gis-hud-top-h, 72px);
    left: 12px;
    flex-direction: column;
    padding: 6px;
  }

  .gis-hud-panel {
    top: var(--gis-hud-top-h, 72px);
    bottom: 52px;
    left: 64px;
    flex-direction: column;
    align-items: stretch;
    width: 280px;
    padding: 8px 10px;
    overflow: hidden;
  }

  .gis-hud-status {
    right: 12px;
    bottom: 28px;
    left: auto;
    max-width: min(520px, calc(100% - 160px));
    font-size: 12px;
    color: var(--el-text-color-regular);
  }

  /* 窄屏：长操作提示收起，状态条让开左下缩放/比例尺和右下 AI 浮钮 */
  @media screen and (width <= 640px) {
    .gis-hud-status {
      right: 60px;
      left: 52px;
      max-width: none;
    }

    .gis-hud-status:not(:has(span + span)) {
      display: none;
    }

    .gis-hud-hint {
      display: none;
    }
  }

  .gis-tool {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 36px;
    height: 36px;
    padding: 0;
    color: var(--el-text-color-regular);
    cursor: pointer;
    background: transparent;
    border: 0;
    border-radius: 8px;
  }

  .gis-tool:hover,
  .gis-tool.is-on {
    color: var(--art-primary-text, var(--el-color-primary));
    background: var(--el-color-primary-light-9);
  }

  .gis-coach {
    position: absolute;
    top: var(--gis-hud-top-h, 72px);
    left: 50%;
    z-index: 4;
    max-width: 420px;
    padding: 8px 12px;
    margin: 0;
    font-size: 13px;
    color: var(--el-text-color-regular);
    pointer-events: none;
    background: color-mix(in srgb, var(--el-bg-color) 92%, transparent);
    border-radius: 8px;
    box-shadow: var(--el-box-shadow-light);
    transform: translateX(-50%);
  }

  .gis-side-tabs {
    display: flex;
    flex: 1;
    flex-direction: column;
    min-height: 0;
  }

  .gis-side-tabs :deep(.el-tabs__header) {
    margin: 0 0 8px;
  }

  /* 四个页签要在固定宽度的 HUD 面板里排下，默认 padding 会把最后一个挤出面板点不到 */
  .gis-side-tabs :deep(.el-tabs__item) {
    padding: 0 10px;
    font-size: 12px;
  }

  .gis-side-tabs :deep(.el-tabs__content),
  .gis-side-tabs :deep(.el-tab-pane) {
    display: flex;
    flex: 1;
    flex-direction: column;
    min-height: 0;
    overflow: auto;
  }

  .gis-scene-select,
  .gis-name-input {
    flex-shrink: 0;
    width: 104px;
  }

  .gis-provider-select,
  .gis-style-select {
    flex-shrink: 0;
    width: 92px;
  }

  /* 「自定义瓦片」五个字在 92px 里显示不全 */
  .gis-provider-select {
    width: 108px;
  }

  .gis-engine-tag {
    flex-shrink: 0;
    cursor: default;
  }

  .gis-search {
    flex: 1;
    min-width: 110px;
  }

  .gis-search-icon {
    font-size: 14px;
    color: var(--el-text-color-placeholder);
  }

  /* tooltip 包裹层吃下搜索条的伸缩：置灰时禁用控件不冒 hover，靠这层冒泡出提示 */
  .gis-search-wrap {
    display: flex;
    flex: 1;
    min-width: 0;
  }

  .gis-heat {
    display: inline-flex;
    gap: 6px;
    align-items: center;
    font-size: 12px;
    color: var(--el-text-color-regular);
    cursor: pointer;
  }

  .gis-file {
    display: none;
  }

  .gis-hint {
    flex-shrink: 0;
    margin: 0 0 8px;
    font-size: 12px;
    color: var(--el-text-color-secondary);
  }

  .gis-body {
    display: flex;
    flex: 1;
    gap: 8px;
    min-height: 0;
  }

  .gis-feats {
    display: flex;
    flex-shrink: 0;
    flex-direction: column;
    width: 280px;
    min-height: 0;
    padding: 8px;
    overflow: hidden;
    background: var(--el-bg-color);
    border: 1px solid var(--el-border-color-lighter);
    border-radius: 8px;
  }

  .gis-inspect {
    display: flex;
    flex-shrink: 0;
    flex-direction: column;
    width: 220px;
    min-height: 0;
    padding: 8px;
    overflow: auto;
    background: var(--el-bg-color);
    border: 1px solid var(--el-border-color-lighter);
    border-radius: 8px;
  }

  .gis-feats-head {
    display: flex;
    flex-shrink: 0;
    gap: 8px;
    align-items: center;
    justify-content: space-between;
    margin-bottom: 8px;
    font-size: 13px;
    font-weight: 600;
  }

  .gis-feats-empty {
    margin: 12px 4px;
    font-size: 12px;
    line-height: 1.6;
    color: var(--el-text-color-secondary);
  }

  .gis-feat-ul {
    flex: 1;
    min-height: 0;
    padding: 0;
    margin: 0;
    overflow: auto;
    list-style: none;
  }

  .gis-ov-list {
    flex: 0 1 auto;
    max-height: 42%;
    padding: 0;
    margin: 0 0 8px;
    overflow: auto;
    list-style: none;
  }

  .gis-ov-card {
    padding: 6px 2px 4px;
    border-bottom: 1px solid var(--el-border-color-extra-light);
  }

  .gis-3d-switches {
    display: flex;
    flex-wrap: wrap;
    gap: 8px 16px;
    margin-bottom: 8px;
  }

  .gis-3d-switch {
    display: flex;
    gap: 6px;
    align-items: center;
    font-size: 12px;
    cursor: pointer;
  }

  .gis-3d-hint {
    color: var(--el-text-color-secondary);
  }

  .gis-pick-list {
    padding: 0;
    margin: 0;
    list-style: none;
  }

  .gis-pick-list li {
    display: flex;
    gap: 8px;
    align-items: baseline;
    padding: 3px 2px;
    font-size: 12px;
    border-bottom: 1px solid var(--el-border-color-extra-light);
  }

  .gis-pick-key {
    flex: 0 0 88px;
    color: var(--el-text-color-secondary);
  }

  .gis-pick-val {
    flex: 1;
    min-width: 0;
    word-break: break-all;
  }

  .gis-ov-row {
    display: flex;
    gap: 4px;
    align-items: center;
  }

  .gis-ov-name {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    font-size: 12px;
    white-space: nowrap;
  }

  .gis-ov-count {
    flex-shrink: 0;
    font-size: 12px;
    color: var(--el-text-color-secondary);
  }

  .gis-ov-tiled {
    flex-shrink: 0;
    padding: 0 4px;
    font-size: 11px;
    line-height: 16px;
    color: var(--art-primary-text, var(--el-color-primary));
    background: var(--el-color-primary-light-9);
    border-radius: 3px;
  }

  .gis-query {
    display: flex;
    flex-direction: column;
    gap: 6px;
    padding-top: 8px;
    margin-top: 8px;
    border-top: 1px solid var(--el-border-color-lighter);
  }

  .gis-query-row {
    display: flex;
    gap: 6px;
    align-items: center;

    .el-input-number {
      width: 108px;
    }
  }

  .gis-query-hint {
    margin: 0;
    font-size: 12px;
    line-height: 1.5;
    color: var(--el-text-color-secondary);
  }

  .gis-feat-ul-short {
    flex: 0 0 auto;
    max-height: 28%;
  }

  .gis-feat-row {
    display: flex;
    gap: 4px;
    align-items: center;
    padding: 4px;
    cursor: pointer;
    border-bottom: 1px solid var(--el-border-color-extra-light);
    border-radius: 4px;
  }

  .gis-feat-row.is-active {
    background: var(--el-color-primary-light-9);
  }

  .gis-feat-swatch {
    display: inline-block;
    flex-shrink: 0;
    width: 8px;
    height: 8px;
    border-radius: 50%;
  }

  .gis-feat-kind {
    flex-shrink: 0;
    font-size: 12px;
    color: var(--el-text-color-secondary);
  }

  .gis-feat-name {
    flex: 1;
    min-width: 0;
  }

  .gis-feat-label {
    flex-shrink: 0;
    max-width: 72px;
    overflow: hidden;
    text-overflow: ellipsis;
    font-size: 12px;
    color: var(--el-text-color-regular);
    white-space: nowrap;
  }

  .gis-place {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    color: var(--el-text-color-regular);
    white-space: nowrap;
  }

  .gis-poi-addr {
    font-size: 12px;
    color: var(--el-text-color-secondary);
  }

  .gis-opacity-wrap {
    width: 100%;
    padding: 8px 4px 2px;
  }

  .gis-opacity {
    width: 100%;
    margin: 0;
  }

  .gis-opacity :deep(.el-slider__runway) {
    height: 6px;
  }

  .gis-attrs {
    margin: 0 0 8px;
    font-size: 12px;
  }

  .gis-attrs dt {
    color: var(--el-text-color-secondary);
  }

  .gis-attrs dd {
    margin: 0 0 6px;
    word-break: break-all;
  }

  .gis-inspect-actions {
    display: flex;
    gap: 8px;
  }

  .gis-empty {
    display: flex;
    flex: 1;
    align-items: center;
    justify-content: center;
  }

  .gis-empty-desc {
    max-width: 480px;
    margin: 0 0 16px;
    line-height: 1.6;
    color: var(--el-text-color-secondary);
  }

  .gis-loading {
    position: absolute;
    inset: 0;
    z-index: 2;
    display: flex;
    align-items: center;
    justify-content: center;
    color: var(--el-text-color-regular);
    background: color-mix(in srgb, var(--el-bg-color) 70%, transparent);
  }

  .gis-map :deep(.cesium-viewer),
  .gis-map :deep(.cesium-widget),
  .gis-map :deep(.cesium-widget canvas) {
    width: 100%;
    height: 100%;
  }

  .gis-map :deep(.gis-measure-tip) {
    padding: 2px 8px;
    font-size: 12px;
    color: var(--el-text-color-primary);
    white-space: nowrap;
    pointer-events: none;
    background: var(--el-bg-color-overlay);
    border-radius: 4px;
    box-shadow: var(--el-box-shadow-light);
  }

  /* 窄屏：顶部三组工具条采用流式纵向 flex 堆叠，彻底消除特异性定位冲突；左侧工具条与抽屉默认折叠 */
  @media (width <= 768px) {
    .gis-hud-top {
      top: 10px;
      right: 10px;
      left: 10px;
      flex-flow: column nowrap;
      gap: 6px;
      align-items: stretch;
      justify-content: flex-start;
    }

    .gis-hud-top > .gis-hud {
      position: static;
      inset: auto;
      box-sizing: border-box;
      width: 100%;
      max-width: none;
    }

    .gis-hud-top > .gis-hud-tr {
      order: 1;
      overflow-x: auto;
    }

    .gis-hud-top > .gis-hud-tl {
      order: 2;
    }

    .gis-hud-top > .gis-hud-tc {
      flex: 0 0 auto;
      order: 3;
      min-width: 0;
      max-width: none;
    }

    .gis-map-shell .el-button.gis-mobile-toggle {
      display: inline-flex;
    }

    .gis-hud-rail.is-mobile-collapsed,
    .gis-hud-panel.is-mobile-collapsed {
      display: none;
    }

    .gis-hud-rail {
      top: calc(var(--gis-hud-top-h, 166px) + 36px);
      left: 10px;
      z-index: 12;
    }

    .gis-hud-panel {
      top: calc(var(--gis-hud-top-h, 166px) + 36px);
      right: 10px;
      left: 62px;
      z-index: 12;
      width: auto;
    }

    .gis-hud-tr :deep(.el-radio-group) {
      flex-shrink: 0;
    }

    .gis-provider-select,
    .gis-style-select,
    .gis-scene-select,
    .gis-name-input {
      flex: 1;
      width: auto;
      min-width: 0;
    }

    .gis-engine-tag {
      display: none;
    }

    .gis-coach {
      top: var(--gis-hud-top-h, 166px);
      right: 10px;
      left: 106px;
      max-width: none;
      transform: none;
    }

    .gis-hud-status {
      right: 10px;
      bottom: 34px;
      left: 10px;
      max-width: none;
    }

    .gis-map :deep(.ol-zoom) {
      inset: auto auto 64px 10px;
    }

    .gis-map :deep(.ol-attribution) {
      max-width: calc(100% - 132px);
      font-size: 10px;
    }
  }
</style>
<style>
  /* 暗黑模式：工作台直达时不依赖 gis-shell.css，兜底 2D 瓦片降亮与 OpenLayers / Cesium 原生控件冷暗表面 */
  html.dark .gis-workspace .gis-map-shell .ol-layer canvas {
    filter: brightness(0.78) contrast(1.06) saturate(0.88);
  }

  html.dark .gis-workspace .gis-map-shell .ol-zoom {
    padding: 2px;
    background: rgb(20 23 32 / 88%);
    border: 1px solid rgb(255 255 255 / 12%);
    border-radius: 8px;
    box-shadow: var(--el-box-shadow-light);
    -webkit-backdrop-filter: blur(8px);
    backdrop-filter: blur(8px);
  }

  html.dark .gis-workspace .gis-map-shell .ol-zoom button {
    color: #cbd5e1;
    background: #1e2330;
    border: 1px solid rgb(255 255 255 / 10%);
  }

  html.dark .gis-workspace .gis-map-shell .ol-zoom button:hover,
  html.dark .gis-workspace .gis-map-shell .ol-zoom button:focus-visible {
    color: #f1f5f9;
    outline: 1px solid rgb(255 255 255 / 22%);
    background: #283044;
  }

  html.dark .gis-workspace .gis-map-shell .ol-scale-line {
    background: rgb(20 23 32 / 88%);
    border: 1px solid rgb(255 255 255 / 12%);
    border-radius: 6px;
    -webkit-backdrop-filter: blur(8px);
    backdrop-filter: blur(8px);
  }

  html.dark .gis-workspace .gis-map-shell .ol-scale-line-inner {
    color: #cbd5e1;
    border-color: rgb(203 213 225 / 55%);
  }

  html.dark .gis-workspace .gis-map-shell .ol-attribution,
  html.dark .gis-workspace .gis-map-shell .ol-attribution:not(.ol-collapsed) {
    background: rgb(20 23 32 / 88%);
    border-top: 1px solid rgb(255 255 255 / 12%);
    border-left: 1px solid rgb(255 255 255 / 12%);
    -webkit-backdrop-filter: blur(8px);
    backdrop-filter: blur(8px);
  }

  html.dark .gis-workspace .gis-map-shell .ol-attribution ul {
    color: #cbd5e1;
    text-shadow: none;
  }

  html.dark .gis-workspace .gis-map-shell .ol-attribution a {
    color: var(--art-primary-text, #93c5fd);
  }

  html.dark .gis-workspace .gis-map-shell .gis-cesium-credit {
    color: #cbd5e1 !important;
    background: rgb(20 23 32 / 88%) !important;
    border-top: 1px solid rgb(255 255 255 / 12%);
    border-left: 1px solid rgb(255 255 255 / 12%);
    border-radius: 4px 0 0;
  }
</style>
