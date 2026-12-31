<template>
  <section>
    <ElAlert :title="$t('aiAppDesign.dslParseFailed')" type="warning" :closable="false" />
    <ElInput
      v-model="repairText"
      type="textarea"
      :rows="8"
      :aria-label="$t('reliability.repair')"
    />
    <ElButton data-gate-ignore="shell" @click="emit('recover', repairText)">{{
      $t('reliability.repair')
    }}</ElButton>
  </section>
</template>

<script setup lang="ts">
  const repairText = defineModel<string>({ required: true })
  const emit = defineEmits<{ recover: [text: string] }>()
</script>
