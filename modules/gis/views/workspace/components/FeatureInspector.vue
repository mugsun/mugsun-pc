<template>
  <template v-if="selectedFeat">
    <ElForm label-position="top" size="small">
      <ElFormItem :label="$t('pages.gis.featName')">
        <ElInput
          :model-value="selectedFeat.properties.name"
          @change="
            (v: string) =>
              sketch?.setName(selectedFeat!.id, String(v).trim() || selectedFeat!.properties.name)
          "
        />
      </ElFormItem>
      <ElFormItem :label="$t('pages.gis.featColor')">
        <ElColorPicker
          :model-value="selectedFeat.properties.color || sketchColor"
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
</template>

<script setup lang="ts">
  import type { OlSketchHandle } from '@/gis/olSketch'
  import type { GisSketchFeature } from '@/gis/types'
  defineProps<{
    selectedFeat?: GisSketchFeature
    sketch?: Pick<OlSketchHandle, 'setName' | 'setColor' | 'setRemark'>
    sketchColor: string
  }>()
</script>

<style scoped lang="scss">
  .gis-feats-empty {
    margin: 12px 4px;
    font-size: 12px;
    line-height: 1.6;
    color: var(--el-text-color-secondary);
  }
</style>
