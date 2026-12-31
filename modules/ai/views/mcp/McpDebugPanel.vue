<template>
  <div>
    <div class="debug-bar">
      <ElSelect
        v-if="tools.length"
        :model-value="toolIndex"
        :disabled="debugging || pulling"
        :aria-label="t('c5AiStudio.mcp.tool')"
        @change="selectTool"
      >
        <ElOption v-for="(tool, index) in tools" :key="index" :label="tool.name" :value="index" />
      </ElSelect>
      <template v-else>
        <span>{{ t('c5AiStudio.mcp.noTools') }}</span>
        <ElButton
          data-gate-action="query"
          :loading="pulling"
          :disabled="debugging || pulling"
          @click="pullTools"
        >
          {{ t('c5AiStudio.mcp.pull') }}
        </ElButton>
      </template>
    </div>
    <ElAlert
      v-if="pullFailed"
      type="warning"
      :closable="false"
      :title="t('c5AiStudio.mcp.pullFailed')"
    />
    <p v-if="activeTool?.description" class="field-hint">{{ activeTool.description }}</p>
    <div class="debug-bar">
      <ElButton
        data-gate-ignore="shell"
        :type="rawMode ? 'default' : 'primary'"
        :disabled="!fields.length || debugging"
        @click="switchMode(false)"
      >
        {{ t('c5AiStudio.mcp.form') }}
      </ElButton>
      <ElButton
        data-gate-ignore="shell"
        :type="rawMode ? 'primary' : 'default'"
        :disabled="debugging || pulling"
        @click="switchMode(true)"
      >
        {{ t('c5AiStudio.mcp.raw') }}
      </ElButton>
      <ElButton
        v-if="rawMode"
        data-gate-ignore="shell"
        link
        :disabled="debugging || pulling"
        @click="formatRaw"
      >
        {{ t('c5AiStudio.mcp.format') }}
      </ElButton>
    </div>
    <div v-if="rawMode">
      <ElInput
        v-model="rawJson"
        class="raw-editor"
        type="textarea"
        :rows="9"
        :disabled="debugging || pulling"
        :aria-label="t('c5AiStudio.mcp.raw')"
        spellcheck="false"
      />
      <ElAlert
        v-if="!rawValues"
        type="error"
        :closable="false"
        :title="t('c5AiStudio.mcp.invalid')"
      />
      <p v-for="(message, name) in fieldErrors" :key="name" class="debug-error">
        {{ name }} · {{ t(message) }}
      </p>
    </div>
    <ElForm
      v-else
      label-position="top"
      :disabled="debugging || pulling"
      class="debug-fields"
      @submit.prevent="runDebug"
    >
      <ElFormItem
        v-for="field in fields"
        :key="field.name"
        :label="field.name"
        :required="field.required"
        :error="fieldErrors[field.name] ? t(fieldErrors[field.name]) : ''"
      >
        <ElSelect
          v-if="field.type === 'enum'"
          :model-value="selectedOption(field)"
          clearable
          @update:model-value="setField(field.name, field.enum?.[$event])"
        >
          <ElOption
            v-for="(option, index) in field.enum"
            :key="index"
            :value="index"
            :label="String(option)"
          />
        </ElSelect>
        <ElSwitch
          v-else-if="field.type === 'boolean'"
          :model-value="values[field.name] === true"
          @update:model-value="setField(field.name, $event)"
        />
        <ElInputNumber
          v-else-if="field.type === 'number' || field.type === 'integer'"
          :model-value="numericValue(field.name)"
          :min="field.minimum"
          :max="field.maximum"
          @update:model-value="setField(field.name, $event)"
        />
        <ElInput
          v-else
          :model-value="String(values[field.name] ?? '')"
          :type="field.type === 'json' ? 'textarea' : 'text'"
          :rows="4"
          :class="{ 'raw-editor': field.type === 'json' }"
          @update:model-value="setField(field.name, $event)"
        />
        <span v-if="field.description" class="field-hint">{{ field.description }}</span>
      </ElFormItem>
    </ElForm>
    <div v-if="debugResult" role="status">
      <div class="debug-bar">
        <ElTag :type="debugResult.ok ? 'success' : 'danger'">
          {{ debugResult.ok ? t('c5AiStudio.mcp.success') : t('c5AiStudio.mcp.failed') }}
        </ElTag>
        <span class="tabular-nums">{{ debugResult.durationMs }} ms</span>
        <ElTag v-if="debugResult.isJson" type="info">JSON</ElTag>
        <ElButton data-gate-ignore="shell" link @click="copyResult">{{
          t('c5AiStudio.mcp.copy')
        }}</ElButton>
      </div>
      <pre class="art-code-pre debug-out">{{ debugResult.text }}</pre>
    </div>
  </div>
</template>
<script setup lang="ts">
  import { useI18n } from 'vue-i18n'
  import type { useMcpDebugger } from './useMcpDebugger'
  type Debugger = ReturnType<typeof useMcpDebugger>
  const props = defineProps<{
    controls: Debugger['controls']
    tools: Debugger['tools']['value']
    debugResult: Debugger['debugResult']['value']
    debugging: boolean
    pulling: boolean
    pullFailed: boolean
    pullTools: Debugger['pullTools']
    runDebug: Debugger['runDebug']
  }>()
  const rawJson = defineModel<string>('rawJson', { required: true })
  const { t } = useI18n()
  const {
    toolIndex,
    activeTool,
    fields,
    values,
    rawMode,
    rawValues,
    fieldErrors,
    selectTool,
    switchMode,
    formatRaw,
    selectedOption,
    numericValue,
    setField,
    copyResult
  } = props.controls
</script>
<style scoped>
  .debug-bar {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    align-items: center;
    margin: 12px 0;
  }

  .debug-bar .el-button {
    margin-left: 0;
  }

  .debug-fields :deep(.el-form-item__error) {
    position: static;
    width: 100%;
    line-height: 1.5;
  }

  .debug-fields :deep(.el-form-item__label),
  .field-hint,
  .debug-error {
    height: auto;
    overflow-wrap: anywhere;
  }

  .field-hint {
    width: 100%;
    font-size: 13px;
    line-height: 1.6;
    color: var(--el-text-color-regular);
  }

  .debug-error {
    color: var(--el-color-danger);
  }

  .raw-editor :deep(textarea),
  .debug-out {
    font-family: ui-monospace, monospace;
  }

  .debug-out {
    max-height: 240px;
    margin-top: 12px;
    overflow: auto;
    overflow-wrap: anywhere;
    white-space: pre-wrap;
  }
</style>
