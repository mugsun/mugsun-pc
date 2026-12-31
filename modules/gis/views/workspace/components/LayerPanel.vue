<template>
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
        <span v-if="row.tiled" class="gis-ov-tiled" :title="$t('pages.gis.wsTiledHint')">{{
          $t('pages.gis.wsTiled')
        }}</span>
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
</template>

<script setup lang="ts">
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
    >
    overlayRows: OverlayEntry[]
  }>()
  const {
    setOverlayVisible,
    setOverlayOpacity,
    overlayKindOf,
    overlayKindText,
    fitOverlay,
    dropOverlay,
    addOverlay,
    catalogLayers
  } = props.layers
</script>

<style scoped lang="scss">
  @use '../styles/layer-list';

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
