<template>
  <div class="chat-mode">
    <ElForm :model="chat" label-width="auto" class="chat-form">
      <ElFormItem :label="$t('aiAppDesign.temperature')"
        ><ElSlider v-model="chat.temperature" :min="0" :max="2" :step="0.1" show-input
      /></ElFormItem>
      <ElFormItem :label="$t('aiAppDesign.maxTokens')"
        ><ElInputNumber
          v-model="chat.maxTokens"
          :min="1"
          :max="128000"
          controls-position="right"
          class="w-full"
          style="width: 100%"
      /></ElFormItem>
      <ElFormItem label="Top P"
        ><ElSlider v-model="chat.topP" :min="0" :max="1" :step="0.05" show-input
      /></ElFormItem>
      <ElFormItem :label="$t('aiAppDesign.frequencyPenalty')"
        ><ElSlider v-model="chat.frequencyPenalty" :min="-2" :max="2" :step="0.1" show-input
      /></ElFormItem>
      <ElFormItem :label="$t('aiAppDesign.systemPrompt')"
        ><ElInput v-model="chat.systemPrompt" type="textarea" :rows="4"
      /></ElFormItem>
      <ElFormItem :label="$t('aiAppDesign.greeting')"
        ><ElInput v-model="chat.greeting" type="textarea" :rows="2"
      /></ElFormItem>
      <ElFormItem :label="$t('aiAppDesign.presets')">
        <ElSelect
          v-model="chat.presets"
          multiple
          filterable
          allow-create
          default-first-option
          style="width: 100%"
        />
      </ElFormItem>
    </ElForm>
  </div>
</template>

<script setup lang="ts">
  import type { ChatConfig } from '../workflowDsl'
  const chat = defineModel<ChatConfig>({ required: true })
</script>

<style lang="scss" scoped>
  .chat-mode {
    flex: 1;
    padding: 16px;
    overflow: auto;
    border: 1px solid var(--el-border-color);
    border-radius: 8px;
  }

  .chat-form {
    max-width: 720px;
  }
</style>
