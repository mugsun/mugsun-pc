<template>
  <p
    class="mt-7 mb-4 flex items-center gap-3 text-[13px] font-semibold tracking-[0.01em] text-g-900"
    :style="style"
  >
    <span class="h-px flex-1 bg-[var(--default-border)]" aria-hidden="true" />
    <span class="shrink-0">{{ title }}</span>
    <span class="h-px flex-1 bg-[var(--default-border)]" aria-hidden="true" />
  </p>
</template>

<script setup lang="ts">
  interface Props {
    title: string
    style?: import('vue').CSSProperties
  }

  defineProps<Props>()
</script>
