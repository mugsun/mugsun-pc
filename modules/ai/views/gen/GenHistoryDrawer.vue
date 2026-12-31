<template>
  <ElDrawer
    v-model="visible"
    :title="t('c6AiGen.gen.history')"
    size="min(840px, 100vw)"
    destroy-on-close
  >
    <section class="rr-block" data-track-mask>
      <p v-if="!entries.length">{{ t('c6AiGen.gen.emptyHistory') }}</p>
      <template v-else>
        <p>{{ t('c6AiGen.gen.limit', { limit: HISTORY_LIMIT }) }}</p>
        <div class="history-list">
          <div
            v-for="entry in entries"
            :key="entry.id"
            class="entry"
            :class="{ selected: selected?.id === entry.id }"
          >
            <span class="summary">
              <strong>{{ entry.mode === 'poster' ? entry.form.title : entry.form.topic }}</strong>
              <small>{{ new Date(entry.createdAt).toLocaleString(locale) }}</small>
            </span>
            <ElButton
              data-gate-action="query"
              link
              type="primary"
              :aria-pressed="selected?.id === entry.id"
              @click="selectedId = entry.id"
            >
              <ArtSvgIcon icon="ri:eye-line" class="btn-icon" />{{ t('c6AiGen.gen.compare') }}
            </ElButton>
            <ElButton data-gate-action="edit" link :disabled="streaming" @click="restore(entry)">
              <ArtSvgIcon icon="ri:refresh-line" class="btn-icon" />{{ t('c6AiGen.gen.restore') }}
            </ElButton>
            <ElButton
              data-gate-action="delete"
              link
              type="danger"
              @click="emit('remove', entry.id)"
            >
              <ArtSvgIcon icon="ri:delete-bin-line" class="btn-icon" />{{ t('aiModelList.delete') }}
            </ElButton>
          </div>
        </div>
        <div class="comparison">
          <article v-for="side in sides" :key="side.label">
            <h3>{{ t(side.label) }}</h3>
            <ElTag size="small">{{ t('c6AiGen.gen.stats', contentStats(side.content)) }}</ElTag>
            <h4>{{ t('c6AiGen.gen.prompt') }}</h4>
            <pre>{{ side.prompt }}</pre>
            <h4>{{ t('aiGen.preview') }}</h4>
            <pre>{{ side.content || '—' }}</pre>
          </article>
        </div>
      </template>
    </section>
  </ElDrawer>
</template>

<script setup lang="ts">
  import { computed, ref } from 'vue'
  import { useI18n } from 'vue-i18n'
  import { HISTORY_LIMIT, contentStats, type GenSnapshot } from './genHelpers'

  const visible = defineModel<boolean>()
  const props = defineProps<{
    entries: readonly GenSnapshot[]
    prompt: string
    content: string
    streaming: boolean
  }>()
  const emit = defineEmits<{ restore: [GenSnapshot]; remove: [string] }>()
  const { t, locale } = useI18n()
  const selectedId = ref('')
  const selected = computed(
    () => props.entries.find((item) => item.id === selectedId.value) ?? props.entries[0]
  )
  const sides = computed(() => [
    {
      label: 'c6AiGen.gen.snapshot',
      prompt: selected.value?.prompt ?? '',
      content: selected.value?.content ?? ''
    },
    { label: 'c6AiGen.gen.current', prompt: props.prompt, content: props.content }
  ])
  function restore(entry: GenSnapshot) {
    if (props.streaming) return
    emit('restore', entry)
    visible.value = false
  }
</script>

<style scoped>
  .history-list {
    max-height: 36vh;
    overflow: auto;
  }

  .entry {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    align-items: center;
    padding: 10px;
    border-bottom: 1px solid var(--el-border-color-lighter);
  }

  .selected {
    background: var(--el-color-primary-light-9);
  }

  .summary {
    display: grid;
    flex: 1 1 140px;
    min-width: 0;
  }

  .summary strong {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .summary small {
    color: var(--el-text-color-secondary);
  }

  .comparison {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(100%, 280px), 1fr));
    gap: 16px;
    margin-top: 16px;
  }

  article {
    min-width: 0;
  }

  h3,
  h4 {
    margin: 12px 0 6px;
  }

  pre {
    max-height: 36vh;
    padding: 10px;
    margin: 0;
    overflow: auto;
    overflow-wrap: anywhere;
    white-space: pre-wrap;
    background: var(--el-fill-color-light);
  }
</style>
