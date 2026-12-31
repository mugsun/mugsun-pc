<template>
  <div :class="{ compact: uri }">
    <div v-if="uri" :title="uri">{{ uri }}</div>
    <ElButton
      v-if="id"
      data-gate-action="query"
      class="trace-link"
      link
      type="primary"
      :title="id"
      :aria-label="t('pages.system.logShared.traceTitle') + ' ' + id"
      @click.stop="emit('open', id)"
    >
      <code>{{ id }}</code>
    </ElButton>
    <span v-else-if="!uri">—</span>
  </div>
</template>
<script setup lang="ts">
  import { useI18n } from 'vue-i18n'
  defineProps<{ id?: string; uri?: string }>()
  const emit = defineEmits<{ open: [id: string] }>()
  const { t } = useI18n()
</script>
<style scoped>
  .trace-link {
    max-width: 100%;
    height: auto;
    white-space: normal;
  }

  .trace-link :deep(span) {
    min-width: 0;
  }

  code {
    overflow-wrap: anywhere;
  }

  .compact div,
  .compact code {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
</style>
