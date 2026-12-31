<template>
  <ElButton
    v-perm="'sys:user:edit'"
    data-gate-action="toggle"
    size="small"
    :disabled="busy"
    @click="emit('status', 1)"
  >
    <ArtSvgIcon icon="ri:check-line" class="btn-icon" />
    {{ $t('c6OrgDict.user.enable') }}
  </ElButton>
  <ElButton
    v-perm="'sys:user:edit'"
    data-gate-action="toggle"
    size="small"
    :disabled="busy"
    @click="emit('status', 0)"
  >
    <ArtSvgIcon icon="ri:close-line" class="btn-icon" />
    {{ $t('c6OrgDict.user.disable') }}
  </ElButton>
  <ElButton
    v-perm="'sys:user:grant'"
    data-gate-action="edit"
    size="small"
    :disabled="busy"
    @click="emit('grant')"
  >
    <ArtSvgIcon icon="ri:shield-keyhole-line" class="btn-icon" />
    {{ $t('c6OrgDict.user.addRoles') }}
  </ElButton>
</template>

<script setup lang="ts">
  defineProps<{ busy: boolean }>()
  const emit = defineEmits<{ status: [value: 0 | 1]; grant: [] }>()
</script>
