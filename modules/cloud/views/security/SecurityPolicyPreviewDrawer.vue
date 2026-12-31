<template>
  <ChangeReviewDrawer
    kind="security"
    :source="source"
    :blocked="blocked"
    :evaluate="evaluate"
    @close="emit('close')"
  />
</template>
<script setup lang="ts">
  import { computed } from 'vue'
  import type { CloudSecurityOverview } from '@/api/cloud'
  import ChangeReviewDrawer from '../traffic/ChangeReviewDrawer.vue'
  import { parseSecurityDraft, securityDiff, securityDraft } from './securityDiff'

  const props = defineProps<{ security: CloudSecurityOverview; blocked: boolean }>()
  const emit = defineEmits<{ close: [] }>()
  const source = computed(() => securityDraft(props.security))
  function evaluate(value: unknown) {
    const next = parseSecurityDraft(value)
    const review = securityDiff(source.value, next)
    const { affectedPaths, granted, revoked } = review
    return {
      ...review,
      impact: { pathCount: affectedPaths.length, affectedPaths, granted, revoked },
      patch: () => next
    }
  }
</script>
