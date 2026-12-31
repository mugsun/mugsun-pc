<template>
  <div class="layer-actions">
    <ElInput
      v-model="keyword"
      clearable
      size="small"
      :placeholder="t('c6Gis3d.layer.search')"
      :aria-label="t('c6Gis3d.layer.search')"
      data-test="gis-layer-filter"
    >
      <template #prefix><ArtSvgIcon icon="ri:search-line" /></template>
    </ElInput>
    <div v-if="overlayRows.length && setAllVisible">
      <ElButton
        data-gate-action="toggle"
        size="small"
        :disabled="overlayRows.every((row) => row.visible) && !soloId"
        @click="setAllVisible?.(true)"
      >
        <ArtSvgIcon icon="ri:eye-line" />{{ t('c6Gis3d.layer.showAll') }}
      </ElButton>
      <ElButton
        data-gate-action="toggle"
        size="small"
        :disabled="overlayRows.every((row) => !row.visible)"
        @click="setAllVisible?.(false)"
      >
        <ArtSvgIcon icon="ri:eye-off-line" />{{ t('c6Gis3d.layer.hideAll') }}
      </ElButton>
    </div>
  </div>
  <ul v-if="filteredRows.length" class="gis-ov-list">
    <li v-for="row in filteredRows" :key="row.id" class="gis-ov-card">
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
        <span v-if="row.tiled" class="gis-ov-tiled" :title="$t('pages.gis.wsTiledHint')">{{
          $t('pages.gis.wsTiled')
        }}</span>
        <ElButton
          v-if="toggleSolo"
          data-gate-action="toggle"
          size="small"
          :type="soloId === row.id ? 'primary' : 'default'"
          :aria-pressed="soloId === row.id"
          @click="toggleSolo?.(row.id)"
        >
          {{ soloId === row.id ? t('c6Gis3d.layer.restore') : t('c6Gis3d.layer.solo') }}
        </ElButton>
        <ElButton data-gate-action="query" link type="primary" @click="fitOverlay(row)">{{
          $t('pages.gis.featLocate')
        }}</ElButton>
        <ElButton data-gate-action="delete" link type="danger" @click="dropOverlay(row.id)">{{
          $t('pages.gis.featDelete')
        }}</ElButton>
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
  <p v-else-if="overlayRows.length" class="gis-feats-empty">{{ t('c6Gis3d.layer.noMatch') }}</p>
  <p v-else class="gis-feats-empty">{{ $t('pages.gis.overlayEmpty') }}</p>
  <div class="gis-feats-head">{{ $t('pages.gis.overlayPick') }}</div>
  <ul class="gis-ov-list">
    <li
      v-for="row in filteredCatalog"
      :key="String(row.id)"
      class="gis-feat-row"
      @click="addOverlay(row)"
    >
      <span class="gis-feat-kind">{{ overlayKindText(overlayKindOf(row.kind)) }}</span>
      <span class="gis-ov-name" :title="row.name">{{ row.name }}</span>
      <span class="gis-ov-count">{{ row.featureCount ?? 0 }}</span>
    </li>
  </ul>
</template>

<script setup lang="ts">
  import { computed, ref } from 'vue'
  import { useI18n } from 'vue-i18n'
  import ArtSvgIcon from '@/components/core/base/art-svg-icon/index.vue'
  import { filterLayers } from '@/gis/layerVisibility'
  import type { OverlayEntry } from '@/gis/olOverlay'
  import type { useWorkspaceLayers } from '../composables/useWorkspaceLayers'
  const props = defineProps<{
    layers: Pick<
      ReturnType<typeof useWorkspaceLayers>,
      | 'catalogLayers'
      | 'addOverlay'
      | 'dropOverlay'
      | 'fitOverlay'
      | 'setOverlayOpacity'
      | 'setOverlayVisible'
      | 'overlayKindOf'
      | 'overlayKindText'
    > &
      Partial<
        Pick<ReturnType<typeof useWorkspaceLayers>, 'setAllVisible' | 'toggleSolo' | 'soloId'>
      >
    overlayRows: OverlayEntry[]
  }>()
  const {
    setOverlayVisible,
    setAllVisible,
    toggleSolo,
    soloId,
    setOverlayOpacity,
    overlayKindOf,
    overlayKindText,
    fitOverlay,
    dropOverlay,
    addOverlay,
    catalogLayers
  } = props.layers
  const { t } = useI18n()
  const keyword = ref('')
  const filteredRows = computed(() => filterLayers(props.overlayRows, keyword.value))
  const filteredCatalog = computed(() => filterLayers(catalogLayers.value, keyword.value))
</script>

<style scoped lang="scss">
  @use '../styles/layer-list';

  .layer-actions {
    display: grid;
    flex: none;
    gap: 6px;
    margin-bottom: 8px;

    > div {
      display: flex;
      flex-wrap: wrap;
      gap: 4px;
    }

    :deep(.el-button) {
      margin: 0;
    }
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
</style>
