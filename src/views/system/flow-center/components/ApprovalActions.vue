<template>
  <div class="fc-actions">
    <ElButton
      data-gate-action="edit"
      v-if="btn('pass')"
      type="success"
      :loading="submitting"
      @click="emit('pass')"
      >{{ $t('pages.system.flowCenter.pass') }}</ElButton
    >
    <ElButton
      data-gate-action="delete"
      v-if="btn('reject')"
      type="warning"
      :disabled="submitting"
      @click="emit('operation', 'reject')"
      ><ArtSvgIcon icon="ri:delete-bin-line" class="btn-icon" />{{
        $t('pages.system.flowCenter.reject')
      }}</ElButton
    >
    <ElDropdown
      v-if="hasMore"
      :disabled="submitting"
      @command="(action: string) => emit('operation', action)"
    >
      <ElButton data-gate-ignore="shell"
        >{{ $t('pages.system.flowCenter.more') }}<ArtSvgIcon icon="ri:arrow-down-s-line"
      /></ElButton>
      <template #dropdown>
        <ElDropdownMenu>
          <ElDropdownItem v-if="btn('rejectNode')" command="rejectNode">{{
            $t('pages.system.flowCenter.rejectNode')
          }}</ElDropdownItem>
          <ElDropdownItem v-if="btn('transfer')" command="transfer">{{
            $t('pages.system.flowCenter.transfer')
          }}</ElDropdownItem>
          <ElDropdownItem v-if="btn('depute')" command="depute">{{
            $t('pages.system.flowCenter.depute')
          }}</ElDropdownItem>
          <ElDropdownItem v-if="btn('addSignature')" command="addSignature">{{
            $t('pages.system.flowCenter.addSignature')
          }}</ElDropdownItem>
          <ElDropdownItem v-if="btn('reductionSignature')" command="reductionSignature">{{
            $t('pages.system.flowCenter.reductionSignature')
          }}</ElDropdownItem>
          <ElDropdownItem v-if="btn('copy')" command="copy">{{
            $t('pages.system.flowCenter.copy')
          }}</ElDropdownItem>
          <ElDropdownItem v-if="btn('terminate')" command="terminate" divided>{{
            $t('pages.system.flowCenter.terminate')
          }}</ElDropdownItem>
        </ElDropdownMenu>
      </template>
    </ElDropdown>
  </div>
</template>

<script setup lang="ts">
  import { computed } from 'vue'
  const props = defineProps<{ buttons: string[]; submitting: boolean }>()
  const emit = defineEmits<{ pass: []; operation: [action: string] }>()
  const btn = (code: string) => props.buttons.includes(code)
  const hasMore = computed(() =>
    [
      'rejectNode',
      'transfer',
      'depute',
      'addSignature',
      'reductionSignature',
      'copy',
      'terminate'
    ].some(btn)
  )
</script>

<style scoped>
  .fc-actions {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    align-items: center;
  }

  .fc-actions :deep(.el-button + .el-button) {
    margin-left: 0;
  }
</style>
