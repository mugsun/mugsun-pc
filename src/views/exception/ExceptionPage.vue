<template>
  <div class="exception-layout">
    <ArtException :data="data" />
    <footer class="keyboard-help">
      <span><kbd>H</kbd> / <kbd>Enter</kbd> {{ t('c6DashAuth.exception.home') }}</span>
      <span><kbd>B</kbd> / <kbd>Esc</kbd> {{ t('c6DashAuth.exception.back') }}</span>
      <span v-if="data.code === '500'"><kbd>R</kbd> {{ t('c6DashAuth.exception.retry') }}</span>
    </footer>
  </div>
</template>

<script setup lang="ts">
  import { useI18n } from 'vue-i18n'
  import ArtException from '@/components/core/views/exception/ArtException.vue'
  import { useExceptionKeyboardNav, type ExceptionCode } from './useExceptionKeyboardNav'

  const props = defineProps<{
    data: { code: ExceptionCode; title: string; desc: string; btnText: string }
  }>()
  const { t } = useI18n()
  useExceptionKeyboardNav(props.data.code)
</script>

<style scoped lang="scss">
  .exception-layout {
    display: flex;
    flex-direction: column;
    min-height: 100vh;
    min-height: 100dvh;
    background: var(--default-bg-color);

    :deep(.art-exception-page) {
      flex: 1 0 auto;
      min-height: 0;
    }
  }

  .keyboard-help {
    display: flex;
    flex-wrap: wrap;
    gap: 12px 24px;
    justify-content: center;
    padding: 12px 16px 24px;
    font-size: 13px;
    color: var(--el-text-color-regular);

    kbd {
      padding: 2px 6px;
      background: var(--el-bg-color);
      border: 1px solid var(--el-border-color);
      border-radius: var(--art-radius-xs);
    }
  }
</style>
