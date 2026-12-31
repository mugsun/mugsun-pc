<template>
  <TraceTimelineDrawer v-if="traceId" v-model="traceId" />
</template>
<script setup lang="ts">
  import { defineAsyncComponent, onDeactivated } from 'vue'

  const TraceTimelineDrawer = defineAsyncComponent(
    () => import('@/views/system/log/shared/TraceTimelineDrawer.vue')
  )
  const traceId = defineModel<string>('traceId', { required: true })
  onDeactivated(() => {
    traceId.value = ''
  })
</script>
