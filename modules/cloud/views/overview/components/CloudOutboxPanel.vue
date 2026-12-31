<template>
  <ElCard class="cloud-panel-card" shadow="never">
    <template #header>
      <div class="cloud-card-header">
        <span class="cloud-card-header__title">
          <ArtSvgIcon icon="ri:mail-send-line" />
          {{ $t('pages.cloud.overview.outboxTitle') }}
          <ElTag
            size="small"
            :type="outboxDeadCount > 0 ? 'danger' : 'success'"
            :effect="outboxDeadCount > 0 ? 'dark' : 'light'"
          >
            DEAD: {{ outboxDeadCount }}
          </ElTag>
        </span>
        <div class="cloud-outbox-actions">
          <ElTag size="small" type="warning" effect="plain">
            PENDING: {{ outboxCounts.PENDING }}
          </ElTag>
          <ElTag size="small" type="info" effect="plain">
            PROCESSING: {{ outboxCounts.PROCESSING }}
          </ElTag>
          <ElTag size="small" type="success" effect="plain"> SENT: {{ outboxCounts.SENT }} </ElTag>
          <ElButton
            v-if="outboxDeadEvents.length"
            v-perm="'sys:cloud:logger'"
            data-gate-action="edit"
            type="danger"
            size="small"
            :disabled="!selectedEvents.length || replayBusy || outboxLoading || !!outboxError"
            :loading="batchBusy"
            @click="replaySelected()"
          >
            {{ $t('c5CloudOpen.plan.replay') }} ({{ selectedEvents.length }})
          </ElButton>
          <ElButton
            v-if="outboxDeadCount > 0"
            v-perm="'sys:cloud:logger'"
            size="small"
            type="danger"
            plain
            data-gate-action="edit"
            :disabled="replayBusy"
            :loading="replayingAllOutbox"
            @click="handleReplayOutbox()"
          >
            <ArtSvgIcon icon="ri:restart-line" class="mr-1" />
            {{ $t('pages.cloud.overview.outboxReplayAll') }}
          </ElButton>
          <ElButton
            size="small"
            data-gate-action="query"
            :loading="outboxLoading"
            @click="loadOutboxSummary"
          >
            <ArtSvgIcon icon="ri:refresh-line" class="mr-1" />
            {{ $t('pages.cloud.common.refresh') }}
          </ElButton>
        </div>
      </div>
    </template>

    <section v-if="batchResult" aria-live="polite" class="replay-summary">
      <strong>{{
        $t('c5CloudOpen.plan.summary', {
          ok: batchResult.succeeded.length,
          failed: batchResult.failed.length,
          skipped: batchResult.skipped.length
        })
      }}</strong>
      <div v-for="{ item, error } in batchResult.failed" :key="item.id">
        <ElTag type="danger" size="small">{{ item.id }}</ElTag> {{ failureReason(error) }}
      </div>
      <ElButton
        v-if="batchResult.failed.length"
        v-perm="'sys:cloud:logger'"
        data-gate-action="edit"
        :disabled="replayBusy"
        type="warning"
        size="small"
        @click="retryFailed"
      >
        {{ $t('c5CloudOpen.plan.retry') }}
      </ElButton>
    </section>
    <ElAlert v-if="outboxError" type="warning" :closable="false" show-icon :title="outboxError" />

    <div v-else-if="outboxDeadEvents.length === 0" class="cloud-outbox-healthy">
      <ArtSvgIcon icon="ri:checkbox-circle-fill" class="cloud-outbox-healthy__icon" />
      <span>{{ $t('pages.cloud.overview.outboxHealthyDesc') }}</span>
    </div>

    <ElTable
      v-else
      :data="outboxDeadEvents"
      row-key="id"
      stripe
      size="small"
      class="cloud-table"
      @selection-change="selectEvents"
    >
      <ElTableColumn type="selection" width="44" />
      <ElTableColumn
        prop="id"
        :label="$t('pages.cloud.overview.outboxColId')"
        min-width="150"
        show-overflow-tooltip
      >
        <template #default="{ row }">
          <span class="cloud-mono">{{ row.id }}</span>
        </template>
      </ElTableColumn>
      <ElTableColumn
        prop="topic"
        :label="$t('pages.cloud.overview.outboxColTopic')"
        min-width="170"
        show-overflow-tooltip
      >
        <template #default="{ row }">
          <span class="cloud-mono font-semibold">{{ row.topic }}</span>
        </template>
      </ElTableColumn>
      <ElTableColumn
        :label="$t('pages.cloud.overview.outboxColAggregate')"
        min-width="160"
        show-overflow-tooltip
      >
        <template #default="{ row }">
          <span class="cloud-mono">
            {{ row.aggregateType || '—' }}:{{ row.aggregateId || '—' }}
          </span>
        </template>
      </ElTableColumn>
      <ElTableColumn
        prop="tenantId"
        :label="$t('pages.cloud.overview.outboxColTenant')"
        width="100"
      >
        <template #default="{ row }">
          <span class="cloud-mono">{{ row.tenantId || '—' }}</span>
        </template>
      </ElTableColumn>
      <ElTableColumn
        prop="retryCount"
        :label="$t('pages.cloud.overview.outboxColRetry')"
        width="84"
        align="right"
      >
        <template #default="{ row }">
          <span class="cloud-num">{{ row.retryCount }}</span>
        </template>
      </ElTableColumn>
      <ElTableColumn
        prop="lastError"
        :label="$t('pages.cloud.overview.outboxColError')"
        min-width="200"
        show-overflow-tooltip
      >
        <template #default="{ row }">
          <ElButton
            v-if="extractTraceId(row)"
            link
            type="primary"
            data-gate-action="query"
            @click="traceId = extractTraceId(row)"
          >
            {{ extractTraceId(row) }}
          </ElButton>
          <span class="cloud-mono text-xs">{{ row.lastError || '—' }}</span>
        </template>
      </ElTableColumn>
      <ElTableColumn
        :label="$t('pages.cloud.overview.colActions')"
        width="100"
        fixed="right"
        align="center"
      >
        <template #default="{ row }">
          <ElButton
            v-perm="'sys:cloud:logger'"
            link
            type="primary"
            data-gate-action="edit"
            :disabled="replayBusy"
            :loading="replayingEventId === (row as CloudOutboxDeadEvent).id"
            @click="handleReplayOutbox([(row as CloudOutboxDeadEvent).id])"
          >
            <ArtSvgIcon icon="ri:restart-line" class="mr-1" />
            {{ $t('pages.cloud.overview.outboxReplayOne') }}
          </ElButton>
        </template>
      </ElTableColumn>
    </ElTable>
    <CloudTraceTimeline v-model:trace-id="traceId" />
  </ElCard>
</template>

<script setup lang="ts">
  import { ref } from 'vue'
  import CloudTraceTimeline from './CloudTraceTimeline.vue'
  import { extractTraceId } from '../composables/traceLookup'
  import ArtSvgIcon from '@/components/core/base/art-svg-icon/index.vue'

  import type { CloudOutboxDeadEvent } from '@/api/cloud'
  import type { useCloudOutbox } from '../composables/useCloudOutbox'

  const props = defineProps<{ outbox: ReturnType<typeof useCloudOutbox> }>()
  const {
    outboxLoading,
    outboxError,
    replayingAllOutbox,
    replayingEventId,
    outboxCounts,
    outboxDeadCount,
    outboxDeadEvents,
    loadOutboxSummary,
    handleReplayOutbox,
    replaySelected,
    retryFailed,
    selectedEvents,
    selectEvents,
    batchResult,
    batchBusy,
    replayBusy,
    failureReason
  } = props.outbox
  const traceId = ref('')
</script>

<style scoped lang="scss">
  @use '../styles/panel';
  @use '../styles/table';

  .cloud-outbox-actions {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    align-items: center;
    min-width: 0;
    max-width: 100%;
  }

  .cloud-outbox-healthy {
    display: flex;
    gap: 8px;
    align-items: center;
    padding: 10px 12px;
    font-size: 13px;
    color: var(--el-color-success);
    background: color-mix(in srgb, var(--el-color-success) 8%, transparent);
    border: 1px solid color-mix(in srgb, var(--el-color-success) 24%, transparent);
    border-radius: var(--art-radius-md, 8px);
  }

  .cloud-outbox-healthy__icon {
    font-size: 18px;
  }

  @media (width <= 480px) {
    .cloud-outbox-actions :deep(.el-button) {
      max-width: 100%;
      height: auto;
      margin-left: 0;
      white-space: normal;
    }
  }

  .replay-summary {
    display: grid;
    gap: 8px;
    justify-items: start;
    padding: 12px;
    margin-bottom: 12px;
    overflow-wrap: anywhere;
    background: var(--el-fill-color-light);
  }
</style>
