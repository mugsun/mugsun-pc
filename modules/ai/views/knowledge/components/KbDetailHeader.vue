<template>
  <div class="hd">
    <ElButton data-gate-ignore="shell" @click="$router.push('/ai/knowledge')">{{
      $t('aiKbDetail.back')
    }}</ElButton>
    <div class="hd-main">
      <h3>{{ kb?.name || $t('aiKbDetail.titleFallback', { id: kbId }) }}</h3>
      <div class="hd-meta">
        <ElTag :type="kb?.status === 1 ? 'success' : 'info'" size="small">
          {{ kb?.status === 1 ? $t('aiKbDetail.enabled') : $t('aiKbDetail.disabled') }}
        </ElTag>
        <span>{{ retrievalModeLabel(kb?.retrievalMode) }}</span>
        <span>TopK {{ kb?.topK ?? 6 }}</span>
        <span>{{ $t('aiKbDetail.minScore') }} {{ kb?.minScore ?? '-' }}</span>
      </div>
      <p v-if="kb?.description" class="hd-desc">{{ kb.description }}</p>
    </div>
  </div>
</template>
<script setup lang="ts">
  import { useI18n } from 'vue-i18n'
  import type { useKbWorkspace } from '../composables/useKbWorkspace'
  defineProps<{ kb: ReturnType<typeof useKbWorkspace>['kb']['value']; kbId: string }>()
  const { t } = useI18n()
  function retrievalModeLabel(mode?: string) {
    if (mode === 'vector') return t('aiKbList.modeVector')
    if (mode === 'keyword') return t('aiKbList.modeKeyword')
    return t('aiKbList.modeHybrid')
  }
</script>
<style scoped>
  .hd {
    display: flex;
    gap: 12px;
    align-items: flex-start;
    margin-bottom: 12px;
  }

  .hd-main h3 {
    margin: 0;
    font-size: 16px;
  }

  .hd-main {
    min-width: 0;
    overflow-wrap: anywhere;
  }

  .hd-meta {
    display: flex;
    flex-wrap: wrap;
    gap: 10px;
    align-items: center;
    margin-top: 6px;
    font-size: 12px;
    color: var(--el-text-color-secondary);
  }

  .hd-desc {
    margin: 6px 0 0;
    font-size: 13px;
    color: var(--el-text-color-regular);
  }

  @media (width <= 640px) {
    .hd {
      gap: 8px;
    }

    .hd-meta {
      gap: 6px;
    }
  }
</style>
