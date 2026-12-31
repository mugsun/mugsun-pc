<template>
  <ElCard class="art-table-card">
    <ElTabs v-model="tab" @tab-change="onTabChange">
      <ElTabPane
        v-for="pane in panes"
        :key="pane.name"
        :name="pane.name"
        :label="t('pages.system.flowCenter.' + pane.title)"
      >
        <div class="fc-toolbar">
          <ElButton data-gate-action="query" :loading="loading" @click="emit('load')"
            ><ArtSvgIcon icon="ri:refresh-line" class="btn-icon" />{{
              $t('pages.system.flowCenter.refresh')
            }}</ElButton
          >
        </div>
        <ElAlert
          v-if="!loading && pane.name === 'claim' && tab === 'claim' && rows.length === 0"
          class="fc-alert"
          type="info"
          :closable="false"
          :title="$t('pages.system.flowCenter.claimEmpty')"
        />
        <ElTable :data="rows" height="100%" v-loading="loading">
          <template v-if="loading" #empty><span aria-hidden="true" /></template>
          <ElTableColumn
            type="index"
            :label="$t('table.column.index')"
            width="64"
            :fixed="fixedLeft"
          />
          <ElTableColumn
            prop="businessId"
            :label="$t('pages.system.flowCenter.businessId')"
            min-width="160"
            class-name="font-mono-code"
            show-overflow-tooltip
            :fixed="fixedLeft"
          />
          <ElTableColumn
            prop="flowName"
            :label="$t('pages.system.flowCenter.flow')"
            min-width="140"
            show-overflow-tooltip
          />
          <ElTableColumn
            v-if="pane.name !== 'copy'"
            prop="nodeName"
            :label="
              pane.name === 'done'
                ? t('pages.system.flowCenter.handleNode')
                : t('pages.system.flowCenter.currentNode')
            "
            min-width="130"
            show-overflow-tooltip
          />
          <ElTableColumn
            v-if="pane.name === 'done'"
            :label="$t('pages.system.flowCenter.myAction')"
            width="104"
          >
            <template #default="{ row }">{{ skipText(row.skipType) }}</template>
          </ElTableColumn>
          <ElTableColumn
            v-if="pane.name !== 'todo' && pane.name !== 'claim'"
            :label="
              pane.name === 'done'
                ? t('pages.system.flowCenter.flowStatus')
                : t('pages.system.flowCenter.status')
            "
            width="112"
          >
            <template #default="{ row }"
              ><ElTag :type="statusTag(row)">{{ statusText(row) }}</ElTag></template
            >
          </ElTableColumn>
          <ElTableColumn
            v-if="pane.time"
            prop="createTime"
            :label="t('pages.system.flowCenter.' + pane.time)"
            width="176"
            class-name="tabular-nums"
          >
            <template #default="{ row }">{{ formatTableTime(row.createTime) }}</template>
          </ElTableColumn>
          <ElTableColumn
            :label="$t('pages.system.flowCenter.actions')"
            :width="pane.width"
            :fixed="fixedRight"
          >
            <template #default="{ row }">
              <ElButton
                v-if="pane.name === 'todo'"
                data-gate-action="query"
                link
                type="primary"
                @click="emit('detail', row as FlowTask, 'todo')"
                ><ArtSvgIcon icon="ri:check-line" class="btn-icon" />{{
                  $t('pages.system.flowCenter.handle')
                }}</ElButton
              >
              <ElButton
                v-else-if="pane.name === 'claim'"
                data-gate-action="edit"
                link
                type="primary"
                @click="emit('claim', row as FlowTask)"
                ><ArtSvgIcon icon="ri:edit-line" class="btn-icon" />{{
                  $t('pages.system.flowCenter.claim')
                }}</ElButton
              >
              <template v-else>
                <ElButton
                  data-gate-action="query"
                  link
                  type="primary"
                  @click="emit('detail', row as FlowTask, 'view')"
                  ><ArtSvgIcon icon="ri:eye-line" class="btn-icon" />{{
                    $t('pages.system.flowCenter.detail')
                  }}</ElButton
                >
                <ElButton
                  data-gate-action="delete"
                  v-if="pane.name === 'started' && String(row.flowStatus) === '1'"
                  link
                  type="warning"
                  @click="emit('revoke', row as FlowTask)"
                  ><ArtSvgIcon icon="ri:delete-bin-line" class="btn-icon" />{{
                    $t('pages.system.flowCenter.revoke')
                  }}</ElButton
                >
              </template>
            </template>
          </ElTableColumn>
        </ElTable>
      </ElTabPane>
    </ElTabs>
  </ElCard>
</template>

<script setup lang="ts">
  import { useApprovalLabels } from '../composables/useApprovalLabels'
  import type { FlowTask } from '@/api/system-manage'
  import { computed } from 'vue'
  import { useWindowSize } from '@vueuse/core'
  import { useI18n } from 'vue-i18n'
  import { formatTableTime } from '@/utils/date'

  defineProps<{ rows: FlowTask[]; loading: boolean }>()
  const tab = defineModel<string>({ required: true })
  const emit = defineEmits<{
    load: []
    change: [name: string | number]
    detail: [row: FlowTask, mode: 'todo' | 'view']
    claim: [row: FlowTask]
    revoke: [row: FlowTask]
  }>()
  const onTabChange = (name: string | number) => emit('change', name)
  const panes = [
    { name: 'todo', title: 'tabTodo', time: 'arriveTime', width: 120 },
    { name: 'claim', title: 'tabClaim', time: '', width: 104 },
    { name: 'started', title: 'tabStarted', time: 'startTime', width: 168 },
    { name: 'done', title: 'tabDone', time: 'handleTime', width: 104 },
    { name: 'copy', title: 'tabCopy', time: 'copyTime', width: 104 }
  ] as const
  const { t } = useI18n()
  const { statusText, statusTag, skipText } = useApprovalLabels()
  const { width: viewportWidth } = useWindowSize()
  const fixedLeft = computed(() => (viewportWidth.value >= 768 ? 'left' : false))
  const fixedRight = computed(() => (viewportWidth.value >= 768 ? 'right' : false))
</script>

<style scoped>
  .fc-toolbar {
    display: flex;
    flex-shrink: 0;
    flex-wrap: wrap;
    gap: 8px;
    align-items: center;
    margin-bottom: 12px;
  }

  .fc-toolbar :deep(.el-button + .el-button) {
    margin-left: 0;
  }

  .fc-alert {
    margin-bottom: 12px;
  }

  /* 页签内表格自由增长：卡片体与 tabs 改 flex 列布局，el-tabs__content 内部滚动，
     防矮视口下表格行被 .el-card__body（height:100% + overflow:hidden）裁切不可达 */
  .art-table-card :deep(.el-card__body) {
    display: flex;
    flex-direction: column;
  }

  .art-table-card :deep(.el-tabs) {
    display: flex;
    flex: 1;
    flex-direction: column;
    min-height: 0;
  }

  .art-table-card :deep(.el-tabs__content) {
    display: flex;
    flex: 1;
    flex-direction: column;
    min-height: 0;
    overflow: hidden;
  }

  .art-table-card :deep(.el-tab-pane) {
    display: flex;
    flex: 1;
    flex-direction: column;
    min-height: 0;
  }

  .art-table-card :deep(.el-tab-pane > .el-table) {
    flex: 1;
    min-height: 0;
  }
</style>
