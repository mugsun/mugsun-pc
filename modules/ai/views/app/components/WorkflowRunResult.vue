<template>
  <div v-if="controlOutputs.length" class="control-detail">
    <h4>{{ $t('aiAppDesign.runControlDetail') }}</h4>
    <div v-for="c in controlOutputs" :key="c.nodeId + c.nodeType" class="control-card">
      <div class="control-hd">
        <ElTag size="small">{{ displayLabel(c.nodeType, '', t) }}</ElTag>
        <span class="cid">{{ c.nodeId }}</span>
        <ElTag v-if="c.truncated" type="warning" size="small">{{
          $t('aiAppDesign.truncated')
        }}</ElTag>
        <ElTag v-if="c.partial" type="warning" size="small">{{ $t('aiAppDesign.partial') }}</ElTag>
      </div>
      <div v-if="c.iterations?.length" class="control-sec">
        <div class="sec-title"
          >{{ $t('aiAppDesign.iterations') }} ({{ c.ranCount ?? c.iterations.length }}/{{
            c.inputCount ?? '?'
          }})</div
        >
        <pre class="art-code-pre mini">{{ JSON.stringify(c.iterations, null, 2) }}</pre>
      </div>
      <div v-if="c.branches?.length" class="control-sec">
        <div class="sec-title">{{ $t('aiAppDesign.parallelBranches') }}</div>
        <pre class="art-code-pre mini">{{ JSON.stringify(c.branches, null, 2) }}</pre>
      </div>
    </div>
  </div>
  <pre v-if="runResult" class="art-code-pre result">{{ runResult }}</pre>
</template>

<script setup lang="ts">
  import { useI18n } from 'vue-i18n'
  import type { ControlNodeOutput } from '../flowControl'
  import { displayLabel } from '../flowNodes'

  defineProps<{ controlOutputs: ControlNodeOutput[]; runResult: string }>()
  const { t } = useI18n()
</script>

<style lang="scss" scoped>
  .control-detail {
    padding: 10px 12px;
    background: var(--el-fill-color-blank);
    border: 1px solid var(--el-border-color);
    border-radius: 8px;
  }

  .control-detail h4 {
    margin: 0 0 8px;
    font-size: 14px;
  }

  .control-card {
    padding: 8px;
    margin-bottom: 8px;
    background: var(--el-bg-color);
    border: 1px solid var(--el-border-color-lighter);
    border-radius: 6px;
  }

  .control-hd {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    align-items: center;
    margin-bottom: 6px;
  }

  .cid {
    font-size: 12px;
    color: var(--el-text-color-secondary);
  }

  .sec-title {
    margin-bottom: 4px;
    font-size: 12px;
    color: var(--el-text-color-secondary);
  }

  .mini {
    max-height: 180px;
    padding: 8px 10px;
    font-size: 12px;
  }

  .result {
    max-height: 200px;
  }
</style>
