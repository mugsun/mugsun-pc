<template>
  <template v-if="selectedFeat">
    <ElForm label-position="top" size="small">
      <ElFormItem v-if="coordinates" :label="$t('c5GisDeep.scene.position')">
        <div class="point-readout">
          <span>{{ coordinates }}</span>
          <span>{{ formatDms(selectedFeat.geometry.coordinates) }}</span>
          <ElButton data-gate-action="special" size="small" @click="copyPosition">
            {{ $t('c5GisDeep.scene.copy') }}
          </ElButton>
        </div>
      </ElFormItem>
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
  import { computed } from 'vue'
  import { useI18n } from 'vue-i18n'
  import { ElMessage } from 'element-plus'
  import { copyText } from '@/utils/clipboard'
  import { coordinateClipboardText, formatDms } from '../composables/coordinateFormat'

  const { t } = useI18n()
  const props = defineProps<{
    selectedFeat?: GisSketchFeature
    sketch?: Pick<OlSketchHandle, 'setName' | 'setColor' | 'setRemark'>
    sketchColor: string
  }>()
  const coordinates = computed(() => {
    const geom = props.selectedFeat?.geometry
    return geom?.type === 'Point' ? coordinateClipboardText(geom.coordinates) : ''
  })
  const copyPosition = async () => {
    if (!coordinates.value) return
    if (await copyText(coordinates.value)) ElMessage.success(t('c5GisDeep.scene.copied'))
    else ElMessage.error(t('common.copyFailed'))
  }
</script>

<style scoped lang="scss">
  .point-readout {
    display: grid;
    gap: 4px;
    justify-items: start;
    font-variant-numeric: tabular-nums;
    overflow-wrap: anywhere;
  }

  .gis-feats-empty {
    margin: 12px 4px;
    font-size: 12px;
    line-height: 1.6;
    color: var(--el-text-color-secondary);
  }
</style>
