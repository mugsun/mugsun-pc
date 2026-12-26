<!-- 详情 / 编辑页 id 不存在时的统一占位：不渲染可编辑的假页面，只给返回入口 -->
<template>
  <ElCard class="art-table-card ai-not-found" shadow="never">
    <ElResult
      icon="warning"
      :title="$t('aiShared.notFound', { what })"
      :sub-title="$t('aiShared.notFoundId', { id })"
    >
      <template #extra>
        <ElButton data-gate-action="edit" type="primary" @click="$router.push(backPath)">{{
          backText
        }}</ElButton>
      </template>
    </ElResult>
  </ElCard>
</template>

<script setup lang="ts">
  defineProps<{ what: string; id: string; backPath: string; backText: string }>()
</script>

<style scoped>
  .ai-not-found {
    height: 100%;
  }
</style>
