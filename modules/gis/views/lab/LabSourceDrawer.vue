<template>
  <ElDrawer
    v-model="srcOpen"
    :title="meta?.title || code"
    direction="btt"
    size="42%"
    destroy-on-close
  >
    <p class="gis-lab-sum">{{ meta?.summary }}</p>
    <ElTabs v-model="tab">
      <ElTabPane :label="$t('pages.gis.labCode')" name="code">
        <pre class="art-code-pre gis-pre">{{ snippet }}</pre>
        <ElButton data-gate-action="query" size="small" @click="copy(snippet)"
          ><ArtSvgIcon icon="ri:file-copy-line" class="btn-icon" />{{
            $t('pages.gis.labCopy')
          }}</ElButton
        >
      </ElTabPane>
      <ElTabPane :label="$t('pages.gis.labData')" name="data">
        <pre class="art-code-pre gis-pre">{{ jsonView || $t('pages.gis.labDataEmpty') }}</pre>
        <div class="gis-lab-actions">
          <ElButton
            data-gate-action="edit"
            v-if="canExpand"
            size="small"
            @click="jsonOpen = !jsonOpen"
          >
            {{ jsonOpen ? $t('pages.gis.labShowLess') : $t('pages.gis.labShowAll') }}
          </ElButton>
          <ElButton
            data-gate-action="query"
            size="small"
            :disabled="!jsonView"
            @click="copy(jsonView)"
          >
            <ArtSvgIcon icon="ri:file-copy-line" class="btn-icon" />{{ $t('pages.gis.labCopy') }}
          </ElButton>
        </div>
      </ElTabPane>
    </ElTabs>
    <dl v-if="lines.length" class="gis-metrics">
      <div v-for="row in lines" :key="row">{{ row }}</div>
    </dl>
    <ul v-if="hits.length" class="gis-hits">
      <li v-for="name in hits" :key="name">{{ name }}</li>
    </ul>
  </ElDrawer>
</template>

<script setup lang="ts">
  import { computed, onScopeDispose, watch } from 'vue'
  import { useI18n } from 'vue-i18n'
  import { ElMessage } from 'element-plus'
  import { copyText } from '@/utils/clipboard'
  import type { GisDemoMeta } from '../../api'
  import { compactLabJson, labSnippet } from '@/gis/labBoot'

  const props = defineProps<{
    code: string
    meta?: GisDemoMeta
    payload: unknown
    lines: string[]
    hits: string[]
  }>()
  const srcOpen = defineModel<boolean>({ required: true })
  const tab = defineModel<string>('tab', { required: true })
  const jsonOpen = defineModel<boolean>('expanded', { required: true })
  const { t } = useI18n()
  const snippet = computed(() => labSnippet(props.code))
  const jsonView = computed(() => compactLabJson(props.payload, jsonOpen.value))
  const canExpand = computed(() => jsonView.value.includes('"omitted":'))
  let copySeq = 0
  const invalidateCopy = () => {
    copySeq++
  }
  watch(srcOpen, invalidateCopy, { flush: 'sync' })
  onScopeDispose(invalidateCopy)

  const copy = async (text: string): Promise<void> => {
    const seq = ++copySeq
    const copied = await copyText(text).catch(() => false)
    if (seq !== copySeq || !srcOpen.value) return
    if (copied) ElMessage.success(t('pages.gis.copiedContent'))
    else ElMessage.error(t('common.copyFailed'))
  }
</script>

<style scoped>
  .gis-lab-sum {
    margin: 0 0 12px;
    font-size: 13px;
    color: var(--el-text-color-secondary);
  }

  .gis-pre {
    min-height: 80px;
    max-height: 220px;
    margin-bottom: 8px;
  }

  .gis-lab-actions {
    display: flex;
    gap: 8px;
  }

  .gis-metrics,
  .gis-hits {
    padding: 0;
    margin: 12px 0 0;
    font-size: 13px;
    line-height: 1.7;
    list-style: none;
  }
</style>
