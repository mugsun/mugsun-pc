<template>
  <ElAlert
    type="info"
    :closable="false"
    :title="$t('pages.system.flowDef.fieldPermsTip')"
    style="margin-bottom: 12px"
  />
  <ElTable :data="fields" max-height="360">
    <ElTableColumn
      prop="title"
      :label="$t('pages.system.flowDef.field')"
      min-width="140"
      show-overflow-tooltip
    />
    <ElTableColumn
      prop="field"
      :label="$t('pages.system.flowDef.fieldKey')"
      min-width="140"
      class-name="font-mono-code"
      show-overflow-tooltip
    />
    <ElTableColumn :label="$t('pages.system.flowDef.perm')" width="140">
      <template #default="{ row }">
        <ElSelect
          :model-value="permDraft[row.field]"
          @update:model-value="(permission: string) => emit('change', row.field, permission)"
          size="small"
          style="width: 100%"
        >
          <ElOption :label="$t('pages.system.flowDef.writable')" value="WRITE" />
          <ElOption :label="$t('pages.system.flowDef.readonly')" value="READ" />
          <ElOption :label="$t('pages.system.flowDef.hidden')" value="NONE" />
        </ElSelect>
      </template>
    </ElTableColumn>
    <template #empty>
      <ArtEmptyState
        scene="empty-flow"
        size="compact"
        :description="$t('pages.system.flowDef.noFields')"
      />
    </template>
  </ElTable>
</template>

<script setup lang="ts">
  import ArtEmptyState from '@/components/core/others/art-empty-state/index.vue'
  import type { FormField } from '../design'
  const emit = defineEmits<{ change: [field: string, permission: string] }>()
  defineProps<{ fields: FormField[]; permDraft: Record<string, string> }>()
</script>
