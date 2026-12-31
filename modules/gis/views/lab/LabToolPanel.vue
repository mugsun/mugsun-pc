<template>
  <div v-if="panel" :key="code" class="gis-hud" :class="panel.classes" :data-test="panel.test">
    <template v-if="code === 'measure'">
      <ElRadioGroup v-model="measureMode" size="small" @change="resetMeasure">
        <ElRadioButton value="length">{{ $t('pages.gis.opLength') }}</ElRadioButton>
        <ElRadioButton value="area">{{ $t('pages.gis.opArea') }}</ElRadioButton>
      </ElRadioGroup>
      <ElButton data-gate-action="query" size="small" @click="resetMeasure"
        ><ArtSvgIcon icon="ri:refresh-line" class="btn-icon" />{{
          $t('pages.gis.featClear')
        }}</ElButton
      >
    </template>
    <template v-else-if="code === 'ops'">
      <span class="gis-bar-label">{{ $t('pages.gis.labOpsPick') }}</span>
      <ElSelect v-model="opsOp" size="small" class="gis-ops-select" @change="() => runOps()">
        <ElOption v-for="item in OPS_DEMO" :key="item" :value="item" :label="opLabel(item)" />
      </ElSelect>
      <span class="gis-clock" data-test="lab-ops-metrics">{{
        opsText || $t('pages.gis.labOpsRunning')
      }}</span>
    </template>
    <template v-else-if="code === 'raster'">
      <ElSwitch
        v-model="rasterOn"
        size="small"
        :active-text="$t('pages.gis.labRasterOn')"
        @change="applyRaster"
      />
      <span class="gis-bar-label">{{ $t('pages.gis.labRasterOpacity') }}</span>
      <ElSlider
        v-model="rasterOpacity"
        :min="10"
        :max="100"
        tooltip-class="gis-slider-tooltip"
        class="gis-play-slider"
        @update:model-value="applyRaster"
      />
      <span class="gis-clock" data-test="lab-raster-opacity">{{ rasterOpacity }}%</span>
    </template>
    <template v-else-if="code === 'ingest'">
      <div class="gis-ingest-head">
        <ElRadioGroup v-model="ingestFormat" size="small" @change="pickSample">
          <ElRadioButton v-for="row in ingestSamples" :key="row.format" :value="row.format">
            {{ row.label }}
          </ElRadioButton>
        </ElRadioGroup>
        <ElButton
          data-gate-action="edit"
          size="small"
          type="primary"
          :loading="ingesting"
          @click="runIngest"
        >
          <ArtSvgIcon icon="ri:play-circle-line" class="btn-icon" />{{
            $t('pages.gis.labIngestRun')
          }}
        </ElButton>
        <span class="gis-clock" data-test="lab-ingest-count">{{ ingestText }}</span>
      </div>
      <ElInput
        v-model="ingestRaw"
        type="textarea"
        :rows="4"
        spellcheck="false"
        :placeholder="$t('pages.gis.labIngestPlaceholder')"
      />
    </template>
  </div>
</template>

<script setup lang="ts">
  import { computed } from 'vue'
  import type { useLabTools } from './composables/useLabTools'
  const props = defineProps<{ code: string; tools: ReturnType<typeof useLabTools> }>()
  const panel = computed(() => {
    switch (props.code) {
      case 'measure':
        return { classes: 'gis-playbar gis-playbar--compact' }
      case 'ops':
        return { classes: 'gis-playbar gis-playbar--compact', test: 'lab-ops-bar' }
      case 'raster':
        return { classes: 'gis-playbar', test: 'lab-raster-bar' }
      case 'ingest':
        return { classes: 'gis-ingest-bar', test: 'lab-ingest-bar' }
      default:
        return undefined
    }
  })
  const measureMode = defineModel<'length' | 'area'>('measureMode', { required: true })
  const emit = defineEmits<{ reset: [] }>()
  const resetMeasure = () => emit('reset')
  const {
    OPS_DEMO,
    opsOp,
    opsText,
    opLabel,
    runOps,
    rasterOn,
    rasterOpacity,
    applyRaster,
    ingestFormat,
    ingestRaw,
    ingestSamples,
    ingestText,
    ingesting,
    pickSample,
    runIngest
  } = props.tools
</script>
<style scoped>
  .gis-play-slider {
    flex: 1;
    min-width: 80px;
  }

  .gis-clock {
    flex-shrink: 0;
    font-size: 12px;
    font-variant-numeric: tabular-nums;
    color: var(--el-text-color-regular);
  }

  .gis-bar-label {
    flex-shrink: 0;
    font-size: 12px;
    color: var(--el-text-color-secondary);
  }

  .gis-ops-select {
    width: 128px;
  }

  /* 入站示例要放原文输入，改成上下两行；右侧留出缩放按钮空间，底部让开版权归属 */
  .gis-ingest-bar {
    right: 54px;
    bottom: 28px;
    left: 304px;
    z-index: 5;
    flex-direction: column;
    gap: 8px;
    align-items: stretch;
  }

  .gis-ingest-head {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    align-items: center;
  }

  .gis-ingest-bar :deep(.el-textarea__inner) {
    font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
    font-size: 12px;
    line-height: 1.5;
    resize: none;
  }

  @media (width <= 768px) {
    .gis-ingest-bar {
      right: 12px;
      bottom: 28px;
      left: 12px;
    }
  }
</style>
