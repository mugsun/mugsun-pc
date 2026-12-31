<template>
  <ElDialog
    v-model="recordsVisible"
    :title="$t('pages.system.formDesigner.recordsTitle', { name: name || '' })"
    width="min(720px, 94vw)"
    align-center
    destroy-on-close
    :close-on-click-modal="false"
  >
    <ElAlert v-if="failed" type="error" :closable="false" :title="$t('common.session.loadFailed')">
      <ElButton data-gate-action="query" type="primary" link @click="emit('load')">{{
        $t('common.session.retry')
      }}</ElButton>
    </ElAlert>
    <ElTable v-else-if="recordsVisible" v-loading="recordsLoading" :data="records" max-height="420">
      <template #empty>
        <span v-if="!recordsLoading">{{ $t('pages.system.formDesigner.emptyRecords') }}</span>
      </template>
      <ElTableColumn type="index" :label="$t('table.column.index')" width="64" />
      <ElTableColumn :label="$t('pages.system.formDesigner.recordData')" min-width="320">
        <template #default="{ row }">
          <pre class="art-code-pre form-data-cell">{{ prettyData(row.formData) }}</pre>
        </template>
      </ElTableColumn>
      <ElTableColumn
        :label="$t('pages.system.formDesigner.submitter')"
        width="140"
        show-overflow-tooltip
      >
        <template #default="{ row }">{{ row.submitterName || row.submitter || '-' }}</template>
      </ElTableColumn>
      <ElTableColumn
        prop="createTime"
        :label="$t('pages.system.formDesigner.time')"
        width="176"
        class-name="tabular-nums"
        :formatter="(_, __, v) => formatTableTime(v)"
      />
    </ElTable>
    <div v-if="total > 0" class="form-pager">
      <ElPagination
        v-model:current-page="current"
        v-model:page-size="size"
        background
        :page-sizes="[10, 20, 50, 100]"
        layout="total, sizes, prev, pager, next"
        :total="total"
        @current-change="emit('load')"
        @size-change="emit('resize')"
      />
    </div>
  </ElDialog>
</template>

<script setup lang="ts">
  import type { SubmissionRow } from '../form-types'
  import { formatTableTime } from '@/utils/date'

  defineProps<{
    name?: string
    failed: boolean
    recordsLoading: boolean
    records: SubmissionRow[]
    total: number
  }>()
  const recordsVisible = defineModel<boolean>({ required: true })
  const emit = defineEmits<{ load: []; resize: [] }>()

  const current = defineModel<number>('current', { required: true })
  const size = defineModel<number>('size', { required: true })
  const prettyData = (data: string): string => {
    try {
      return JSON.stringify(JSON.parse(data), null, 2)
    } catch {
      return data
    }
  }
</script>

<style scoped>
  .form-pager {
    display: flex;
    flex-shrink: 0;
    justify-content: flex-end;
    margin-top: 12px;
  }

  .form-data-cell {
    max-height: 160px;
    padding: 8px 10px;
    font-size: 12px;
  }
</style>
