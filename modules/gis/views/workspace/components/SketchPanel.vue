<template>
  <p v-if="!featureRows.length" class="gis-feats-empty">{{ $t('pages.gis.overlayDemoHint') }}</p>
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
      <i class="gis-feat-swatch" :style="{ background: row.properties.color || sketchColor }" />
      <span class="gis-feat-kind">{{ $t(`pages.gis.kind${capTool(row.properties.kind)}`) }}</span>
      <span class="gis-ov-name" :title="row.properties.name">{{ row.properties.name }}</span>
      <ElButton data-gate-action="query" link type="primary" @click.stop="sketch?.fit(row.id)">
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
</template>

<script setup lang="ts">
  import type { OlSketchHandle } from '@/gis/olSketch'
  import type { GisSketchFeature } from '@/gis/types'
  import { capTool } from '../composables/useWorkspaceTools'

  defineProps<{
    featureRows: GisSketchFeature[]
    selectedId?: string
    sketch?: Pick<OlSketchHandle, 'selectById' | 'setVisible' | 'fit' | 'removeById'>
    sketchColor: string
  }>()
</script>

<style scoped lang="scss">
  @use '../styles/layer-list';

  .gis-feat-ul {
    flex: 1;
    min-height: 0;
    padding: 0;
    margin: 0;
    overflow: auto;
    list-style: none;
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
</style>
