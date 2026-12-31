<template>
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
    <ElTag v-if="sceneDirty" role="status" size="small" type="warning" effect="light">
      {{ $t('c5GisDeep.scene.dirty') }}
    </ElTag>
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
          :key="baseProvider"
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
      ><ArtSvgIcon icon="ri:map-pin-line" class="btn-icon" />{{ $t('pages.gis.goto') }}</ElButton
    >
  </div>

  <div class="gis-hud gis-hud-tr">
    <ElRadioGroup
      v-model="viewMode"
      size="small"
      :disabled="sceneLoading || loading3d"
      @change="emit('viewModeChange')"
    >
      <ElRadioButton value="2d">{{ $t('pages.gis.mode2d') }}</ElRadioButton>
      <ElRadioButton value="3d">{{ $t('pages.gis.mode3d') }}</ElRadioButton>
    </ElRadioGroup>
    <ElSelect
      v-model="baseProvider"
      class="gis-provider-select"
      :disabled="sceneLoading || loading3d"
      @change="emit('basemapChange')"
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
      @change="emit('basemapChange')"
    >
      <ElOption value="vec" :label="$t('pages.gis.styleVec')" />
      <ElOption value="img" :label="$t('pages.gis.styleImg')" />
      <ElOption value="img_label" :label="$t('pages.gis.styleImgLabel')" />
      <ElOption value="vec_label" :label="$t('pages.gis.styleVecLabel')" />
    </ElSelect>
    <ElTag
      v-if="readyProviders.length"
      size="small"
      class="gis-engine-tag"
      :type="postgis ? 'success' : 'warning'"
      :title="postgis ? $t('pages.gis.enginePostgisTip') : $t('pages.gis.engineJavaTip')"
    >
      {{ postgis ? $t('pages.gis.enginePostgis') : $t('pages.gis.engineJava') }}
    </ElTag>
  </div>
</template>

<script setup lang="ts">
  import ArtSvgIcon from '@/components/core/base/art-svg-icon/index.vue'

  import type { GisProviderStatus } from '../../../api'
  import type { GisProviderCode, GisStyleCode, GisViewMode } from '@/gis/types'
  import type { useSceneDocument } from '../composables/useSceneDocument'
  import type { useMapSearch } from '../composables/useMapSearch'

  const props = defineProps<{
    scene: Pick<
      ReturnType<typeof useSceneDocument>,
      | 'sceneDirty'
      | 'sceneName'
      | 'sceneNameRef'
      | 'nameRequired'
      | 'saving'
      | 'scenes'
      | 'requestedSceneId'
      | 'failedSceneId'
      | 'sceneError'
      | 'canSaveScene'
      | 'openScene'
      | 'onSelectScene'
      | 'saveScene'
    >
    search: ReturnType<typeof useMapSearch>
    readyProviders: GisProviderStatus[]
    postgis: boolean
    mapReady: boolean
    loading3d: boolean
    sceneLoading: boolean
  }>()
  const emit = defineEmits<{ basemapChange: []; viewModeChange: [] }>()
  const viewMode = defineModel<GisViewMode>('viewMode', { required: true })
  const baseStyle = defineModel<GisStyleCode>('baseStyle', { required: true })
  const baseProvider = defineModel<GisProviderCode>('baseProvider', { required: true })
  const {
    requestedSceneId,
    scenes,
    sceneName,
    sceneDirty,
    sceneNameRef,
    nameRequired,
    saving,
    canSaveScene,
    sceneError,
    failedSceneId,
    openScene,
    onSelectScene,
    saveScene
  } = props.scene
  const { searchRef, searchText, searchAvailable, queryPoi, onPoiSelect, gotoOpen } = props.search
  const cap = (code: string): string => {
    if (code === 'tianditu') return 'Tianditu'
    if (code === 'amap') return 'Amap'
    if (code === 'baidu') return 'Baidu'
    if (code === 'xyz') return 'Xyz'
    return 'Google'
  }
</script>

<style scoped lang="scss">
  @use '../styles/hud';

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

  .gis-poi-addr {
    font-size: 12px;
    color: var(--el-text-color-secondary);
  }

  .gis-hud-tr {
    flex-wrap: wrap;
    max-width: 100%;
  }

  @media (width <= 768px) {
    .gis-hud-top > .gis-hud {
      position: static;
      inset: auto;
      box-sizing: border-box;
      width: 100%;
      max-width: none;
    }

    .gis-hud-top > .gis-hud-tr {
      order: 1;
      min-width: 0;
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

    .gis-search {
      min-width: 0;
    }

    .gis-hud-tl :deep(.el-button) {
      max-width: 100%;
      height: auto;
      white-space: normal;
    }
  }
</style>
