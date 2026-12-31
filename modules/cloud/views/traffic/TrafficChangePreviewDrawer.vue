<template>
  <ChangeReviewDrawer
    kind="traffic"
    :source="source"
    :blocked="blocked"
    :evaluate="evaluate"
    @close="emit('close')"
  />
</template>
<script setup lang="ts">
  import { computed } from 'vue'
  import type { CloudLanesOverview, CloudRoutesOverview } from '@/api/cloud'
  import ChangeReviewDrawer from './ChangeReviewDrawer.vue'
  import { parseTrafficDraft, trafficDiff, trafficDraft } from './trafficDiff'

  const props = defineProps<{
    lanes: CloudLanesOverview
    routes: CloudRoutesOverview
    blocked: boolean
  }>()
  const emit = defineEmits<{ close: [] }>()
  const source = computed(() => trafficDraft(props.lanes, props.routes))
  function evaluate(value: unknown) {
    const next = parseTrafficDraft(value)
    const review = trafficDiff(source.value, next, props.lanes.serviceLaneMatrix ?? {})
    const { services, instanceCount, routeIds, paths } = review
    return {
      ...review,
      impact: { services, instanceCount, routeIds, paths },
      patch: () => ({
        lanes: { dataId: props.lanes.dataId, 'header-from': next.headerFrom, lanes: next.rules },
        routes: { dataId: props.routes.dataId, routes: next.routes }
      })
    }
  }
</script>
