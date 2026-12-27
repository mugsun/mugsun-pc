<!--
  全局空状态：统一风格双色定制 SVG 插画（ArtIllustration）+ 标题/说明 + 引导主操作（actions 插槽）。
  覆盖列表空、筛选无结果、待办空、通知空、图表空、流程空、AI 欢迎态与错误态，全面替代原生灰色纸箱 ElEmpty。
-->
<template>
  <div class="art-empty-state" :class="[`is-${size}`, { 'is-error': error }]" role="status">
    <ArtIllustration :scene="resolvedScene" :size="illustrationSize" />
    <h3 v-if="title" class="art-empty-state__title">{{ title }}</h3>
    <div v-if="$slots.description" class="art-empty-state__desc">
      <slot name="description" />
    </div>
    <p v-else-if="description" class="art-empty-state__desc">{{ description }}</p>
    <div v-if="$slots.actions" class="art-empty-state__actions">
      <slot name="actions" />
    </div>
  </div>
</template>

<script setup lang="ts">
  import { computed } from 'vue'
  import ArtIllustration, {
    type IllustrationScene
  } from '@/components/core/others/art-illustration/index.vue'

  defineOptions({ name: 'ArtEmptyState' })

  const props = withDefaults(
    defineProps<{
      /** 定制双色插画场景 */
      scene?: IllustrationScene
      /** 兼容旧调用的 icon 属性（已由定制双色 SVG 插画体系接管） */
      icon?: string
      title?: string
      description?: string
      /** page：列表 / 整块区域；compact：图表、卡片内 */
      size?: 'page' | 'compact'
      error?: boolean
    }>(),
    {
      scene: undefined,
      icon: '',
      title: '',
      description: '',
      size: 'page',
      error: false
    }
  )

  const resolvedScene = computed<IllustrationScene>(() => {
    if (props.error) return 'error-state'
    if (props.scene) return props.scene
    const desc = `${props.title} ${props.description}`.toLowerCase()
    if (/搜索|筛选|匹配|search|filter|match/.test(desc)) return 'empty-search'
    if (/待办|任务|todo|task/.test(desc)) return 'empty-todo'
    if (/通知|公告|消息|notice|message/.test(desc)) return 'empty-notice'
    if (/图表|统计|趋势|分布|chart|trend|metric/.test(desc)) return 'empty-chart'
    if (/流程|审批|flow|approval/.test(desc)) return 'empty-flow'
    if (/对话|会话|助手|模型|ai|chat|prompt/.test(desc)) return 'empty-ai'
    return 'empty-data'
  })

  const illustrationSize = computed(() => (props.size === 'compact' ? 'sm' : 'md'))
</script>

<style scoped>
  .art-empty-state {
    box-sizing: border-box;
    display: flex;
    flex: 1 0 auto;
    flex-direction: column;
    grid-column: 1 / -1;
    align-items: center;
    justify-content: center;
    width: 100%;
    padding: 28px 16px;
    text-align: center;
  }

  .art-empty-state.is-compact {
    padding: 16px 12px;
  }

  .art-empty-state__title {
    margin: 10px 0 0;
    font-size: 15px;
    font-weight: 600;
    color: var(--art-gray-900);
  }

  .is-compact .art-empty-state__title {
    margin-top: 6px;
    font-size: 14px;
  }

  .art-empty-state__desc {
    max-width: 420px;
    margin: 6px 0 0;
    font-size: 13px;
    line-height: 1.65;
    color: var(--art-gray-500);
  }

  .is-compact .art-empty-state__desc {
    font-size: 12px;
  }

  .art-empty-state__actions {
    display: flex;
    flex-wrap: wrap;
    gap: 10px;
    justify-content: center;
    margin-top: 14px;
  }
</style>
