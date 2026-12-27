<template>
  <ElTooltip :content="$t('aiDrawer.closeAssistant')" placement="bottom">
    <ElButton
      data-gate-action="edit"
      text
      class="ai-dclose"
      data-testid="ai-drawer-close"
      :aria-label="$t('aiDrawer.closeAssistant')"
      @click="$emit('close')"
    >
      <ElIcon :size="20"><Close /></ElIcon>
    </ElButton>
  </ElTooltip>
</template>

<script setup lang="ts">
  /**
   * 抽屉关闭按钮：加载中 / 加载失败 / 正常三种状态共用这一个组件，
   * 始终固定在 48px 顶栏最右侧同一位置。
   */
  import { Close } from '@element-plus/icons-vue'

  defineEmits<{ close: [] }>()
</script>

<style scoped>
  .ai-dclose.el-button {
    flex-shrink: 0;
    width: 32px;
    height: 32px;
    padding: 0;
    margin: 0;
    color: var(--el-text-color-regular);
    border-radius: 8px;
    transition:
      background-color 0.15s ease,
      color 0.15s ease;
  }

  .ai-dclose.el-button:hover,
  .ai-dclose.el-button:focus-visible {
    color: var(--el-text-color-primary);
    background: var(--el-fill-color-light);
  }

  /* 暗色沿用同一组语义变量 */
  .ai-dclose.el-button:focus-visible {
    outline: 2px solid var(--el-color-primary) !important;
    outline-offset: 2px;
  }

  /* 窄屏触控：点击区域 44×44 */
  @media screen and (width <= 640px) {
    .ai-dclose.el-button {
      width: 44px;
      height: 44px;
    }

    /* 44px 按钮放在 48px 顶栏里，外偏描边会被抽屉 overflow 裁掉，窄屏改为内偏 */
    .ai-dclose.el-button:focus-visible {
      outline-offset: -2px;
    }
  }
</style>
