<!-- HTTP 请求方式等宽语义微徽章（用于操作日志、接口日志、开放平台日志） -->
<template>
  <span class="art-http-method" :class="`is-${normalized}`">{{ normalized || '—' }}</span>
</template>

<script setup lang="ts">
  import { computed } from 'vue'

  defineOptions({ name: 'ArtHttpMethodTag' })

  const props = defineProps<{
    method?: string | null
  }>()

  const normalized = computed(() => (props.method || '').trim().toUpperCase())
</script>

<style lang="scss" scoped>
  .art-http-method {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    min-width: 52px;
    height: 22px;
    padding: 0 7px;
    font-family: var(--art-font-mono);
    font-size: 11px;
    font-weight: 600;
    color: var(--art-gray-700);
    letter-spacing: 0.02em;
    white-space: nowrap;
    background: var(--art-gray-200);
    border: 1px solid var(--art-gray-300);
    border-radius: 4px;

    &.is-GET {
      color: var(--el-color-primary);
      background: color-mix(in srgb, var(--el-color-primary) 10%, transparent);
      border-color: color-mix(in srgb, var(--el-color-primary) 24%, transparent);
    }

    &.is-POST {
      color: var(--el-color-success);
      background: color-mix(in srgb, var(--el-color-success) 10%, transparent);
      border-color: color-mix(in srgb, var(--el-color-success) 24%, transparent);
    }

    &.is-PUT,
    &.is-PATCH {
      color: var(--el-color-warning);
      background: color-mix(in srgb, var(--el-color-warning) 11%, transparent);
      border-color: color-mix(in srgb, var(--el-color-warning) 26%, transparent);
    }

    &.is-DELETE {
      color: var(--el-color-danger);
      background: color-mix(in srgb, var(--el-color-danger) 10%, transparent);
      border-color: color-mix(in srgb, var(--el-color-danger) 24%, transparent);
    }
  }

  html.dark .art-http-method.is-GET {
    color: #93c5fd;
    background: rgb(59 130 246 / 18%);
    border-color: rgb(96 165 250 / 35%);
  }
</style>
