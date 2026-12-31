<template>
  <section class="template-preview" :aria-label="t('c5OpsNotify.preview.title')">
    <header>
      <strong>{{ t('c5OpsNotify.preview.title') }}</strong>
      <ElTag size="small" type="info">
        {{ t('c5OpsNotify.preview.count', { count: parsed.variables.length }) }}
      </ElTag>
      <ElButton
        size="small"
        data-gate-action="query"
        :disabled="!samples.size"
        @click="resetSamples"
      >
        {{ t('c5OpsNotify.preview.reset') }}
      </ElButton>
    </header>
    <ul v-if="parsed.diagnostics.length" class="diagnostics" role="status">
      <li v-for="issue in parsed.diagnostics" :key="issue.source + issue.position">
        {{
          t('c5OpsNotify.preview.location', {
            source: t('c5OpsNotify.preview.' + issue.source),
            position: issue.position + 1,
            problem: t('c5OpsNotify.preview.' + issue.type)
          })
        }}
        <code>{{ issue.fragment }}</code>
      </li>
    </ul>
    <div v-if="parsed.variables.length" class="samples">
      <label v-for="{ name } in parsed.variables" :key="name">
        <code>{{ name }}</code>
        <ElInput
          size="small"
          :aria-label="name"
          :model-value="samples.get(name) || ''"
          :placeholder="t('c5OpsNotify.preview.sample')"
          @update:model-value="setSample(name, $event)"
        />
      </label>
    </div>
    <div class="rendered">
      <div v-for="field in fields" :key="field">
        <small>{{ t('c5OpsNotify.preview.' + field) }}</small>
        <div class="preview-text">
          <span v-for="(part, index) in rendered[field].tokens" :key="index" :class="part.type">{{
            part.text
          }}</span>
          <span v-if="!rendered[field].text">—</span>
        </div>
      </div>
    </div>
  </section>
</template>

<script setup lang="ts">
  import { computed, reactive } from 'vue'
  import { ElButton, ElInput, ElTag } from 'element-plus'
  import { useI18n } from 'vue-i18n'
  import { parseTemplate, renderTemplate } from './templateVars'

  const props = defineProps<{ subject?: string; content: string }>()
  const { t } = useI18n()
  const samples = reactive(new Map<string, string>())
  const parsed = computed(() => parseTemplate(props.content ?? '', props.subject ?? ''))
  const rendered = computed(() => renderTemplate(parsed.value, samples))
  const fields = computed(() =>
    props.subject == null ? (['content'] as const) : (['subject', 'content'] as const)
  )
  function setSample(name: string, value: string) {
    if (value) samples.set(name, value)
    else samples.delete(name)
  }
  function resetSamples() {
    samples.clear()
  }
</script>

<style scoped>
  .template-preview {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 12px;
    min-width: 0;
    padding: 14px;
    color: var(--el-text-color-primary);
    overflow-wrap: anywhere;
    background: var(--el-fill-color-light);
    border: 1px solid var(--el-border-color-lighter);
    border-radius: var(--el-border-radius-base);
  }

  header {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    align-items: center;
  }

  header .el-button {
    margin-inline-start: auto;
  }

  .samples {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(100%, 150px), 1fr));
    gap: 8px 12px;
    max-height: 180px;
    overflow: auto;
  }

  .samples label {
    display: grid;
    gap: 4px;
    align-content: end;
    min-width: 0;
  }

  .diagnostics {
    max-height: 96px;
    padding-inline-start: 18px;
    margin: 0;
    overflow: auto;
    color: var(--el-color-danger);
  }

  .rendered {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 10px;
    min-width: 0;
    max-height: 240px;
    padding: 12px;
    overflow: auto;
    line-height: 1.6;
    background: var(--el-bg-color);
    border-radius: var(--el-border-radius-base);
  }

  small {
    color: var(--el-text-color-secondary);
  }

  .preview-text {
    white-space: pre-wrap;
  }

  .missing,
  .invalid {
    padding-inline: 3px;
    color: color-mix(in srgb, var(--el-color-warning) 50%, var(--el-text-color-primary));
    background: var(--el-color-warning-light-9);
    border-radius: 4px;
  }

  .invalid {
    color: color-mix(in srgb, var(--el-color-danger) 50%, var(--el-text-color-primary));
    text-decoration: underline wavy;
    background: var(--el-color-danger-light-9);
  }

  .filled {
    color: color-mix(in srgb, var(--el-color-primary) 50%, var(--el-text-color-primary));
  }

  @media (width <= 480px) {
    .template-preview {
      padding: 10px;
    }

    .samples {
      grid-template-columns: minmax(0, 1fr);
    }

    header .el-button {
      max-width: 100%;
      height: auto;
      white-space: normal;
    }
  }
</style>
