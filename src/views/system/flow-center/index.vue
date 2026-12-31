<!-- 审批中心：待办/我发起/已办/抄送我的 + 通用审批抽屉（表单渲染·流程图进度·时间轴·下一节点预测·buttonList 动作） -->
<template>
  <div class="flow-center-page art-full-height">
    <ElCard class="art-table-card">
      <ElTabs v-model="tab" @tab-change="onTabChange">
        <ElTabPane :label="$t('pages.system.flowCenter.tabTodo')" name="todo">
          <div class="fc-toolbar">
            <ElButton data-gate-action="query" :loading="loading" @click="load"
              ><ArtSvgIcon icon="ri:refresh-line" class="btn-icon" />{{
                $t('pages.system.flowCenter.refresh')
              }}</ElButton
            >
          </div>
          <ElTable :data="rows" height="100%" v-loading="loading">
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
              prop="nodeName"
              :label="$t('pages.system.flowCenter.currentNode')"
              min-width="130"
              show-overflow-tooltip
            />
            <ElTableColumn
              prop="createTime"
              :label="$t('pages.system.flowCenter.arriveTime')"
              width="176"
              class-name="tabular-nums"
            >
              <template #default="{ row }">{{ formatTableTime(row.createTime) }}</template>
            </ElTableColumn>
            <ElTableColumn
              :label="$t('pages.system.flowCenter.actions')"
              width="120"
              :fixed="fixedRight"
            >
              <template #default="{ row }">
                <ElButton
                  data-gate-action="query"
                  link
                  type="primary"
                  @click="openDetail(row, 'todo')"
                  ><ArtSvgIcon icon="ri:check-line" class="btn-icon" />{{
                    $t('pages.system.flowCenter.handle')
                  }}</ElButton
                >
              </template>
            </ElTableColumn>
          </ElTable>
        </ElTabPane>

        <ElTabPane :label="$t('pages.system.flowCenter.tabClaim')" name="claim">
          <div class="fc-toolbar">
            <ElButton data-gate-action="query" :loading="loading" @click="load"
              ><ArtSvgIcon icon="ri:refresh-line" class="btn-icon" />{{
                $t('pages.system.flowCenter.refresh')
              }}</ElButton
            >
          </div>
          <ElAlert
            v-if="!loading && tab === 'claim' && rows.length === 0"
            class="fc-alert"
            type="info"
            :closable="false"
            :title="$t('pages.system.flowCenter.claimEmpty')"
          />
          <ElTable :data="rows" height="100%" v-loading="loading">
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
              prop="nodeName"
              :label="$t('pages.system.flowCenter.currentNode')"
              min-width="130"
              show-overflow-tooltip
            />
            <ElTableColumn
              :label="$t('pages.system.flowCenter.actions')"
              width="104"
              :fixed="fixedRight"
            >
              <template #default="{ row }">
                <ElButton data-gate-action="edit" link type="primary" @click="claim(row)"
                  ><ArtSvgIcon icon="ri:edit-line" class="btn-icon" />{{
                    $t('pages.system.flowCenter.claim')
                  }}</ElButton
                >
              </template>
            </ElTableColumn>
          </ElTable>
        </ElTabPane>

        <ElTabPane :label="$t('pages.system.flowCenter.tabStarted')" name="started">
          <div class="fc-toolbar">
            <ElButton data-gate-action="query" :loading="loading" @click="load"
              ><ArtSvgIcon icon="ri:refresh-line" class="btn-icon" />{{
                $t('pages.system.flowCenter.refresh')
              }}</ElButton
            >
          </div>
          <ElTable :data="rows" height="100%" v-loading="loading">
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
              prop="nodeName"
              :label="$t('pages.system.flowCenter.currentNode')"
              min-width="130"
              show-overflow-tooltip
            />
            <ElTableColumn :label="$t('pages.system.flowCenter.status')" width="112">
              <template #default="{ row }"
                ><ElTag :type="statusTag(row)">{{ statusText(row) }}</ElTag></template
              >
            </ElTableColumn>
            <ElTableColumn
              prop="createTime"
              :label="$t('pages.system.flowCenter.startTime')"
              width="176"
              class-name="tabular-nums"
            >
              <template #default="{ row }">{{ formatTableTime(row.createTime) }}</template>
            </ElTableColumn>
            <ElTableColumn
              :label="$t('pages.system.flowCenter.actions')"
              width="168"
              :fixed="fixedRight"
            >
              <template #default="{ row }">
                <ElButton
                  data-gate-action="query"
                  link
                  type="primary"
                  @click="openDetail(row, 'view')"
                  ><ArtSvgIcon icon="ri:eye-line" class="btn-icon" />{{
                    $t('pages.system.flowCenter.detail')
                  }}</ElButton
                >
                <ElButton
                  data-gate-action="delete"
                  v-if="String(row.flowStatus) === '1'"
                  link
                  type="warning"
                  @click="revoke(row)"
                  ><ArtSvgIcon icon="ri:delete-bin-line" class="btn-icon" />{{
                    $t('pages.system.flowCenter.revoke')
                  }}</ElButton
                >
              </template>
            </ElTableColumn>
          </ElTable>
        </ElTabPane>

        <ElTabPane :label="$t('pages.system.flowCenter.tabDone')" name="done">
          <div class="fc-toolbar">
            <ElButton data-gate-action="query" :loading="loading" @click="load"
              ><ArtSvgIcon icon="ri:refresh-line" class="btn-icon" />{{
                $t('pages.system.flowCenter.refresh')
              }}</ElButton
            >
          </div>
          <ElTable :data="rows" height="100%" v-loading="loading">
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
              prop="nodeName"
              :label="$t('pages.system.flowCenter.handleNode')"
              min-width="130"
              show-overflow-tooltip
            />
            <ElTableColumn :label="$t('pages.system.flowCenter.myAction')" width="104">
              <template #default="{ row }">{{ skipText(row.skipType) }}</template>
            </ElTableColumn>
            <ElTableColumn :label="$t('pages.system.flowCenter.flowStatus')" width="112">
              <template #default="{ row }"
                ><ElTag :type="statusTag(row)">{{ statusText(row) }}</ElTag></template
              >
            </ElTableColumn>
            <ElTableColumn
              prop="createTime"
              :label="$t('pages.system.flowCenter.handleTime')"
              width="176"
              class-name="tabular-nums"
            >
              <template #default="{ row }">{{ formatTableTime(row.createTime) }}</template>
            </ElTableColumn>
            <ElTableColumn
              :label="$t('pages.system.flowCenter.actions')"
              width="104"
              :fixed="fixedRight"
            >
              <template #default="{ row }">
                <ElButton
                  data-gate-action="query"
                  link
                  type="primary"
                  @click="openDetail(row, 'view')"
                  ><ArtSvgIcon icon="ri:eye-line" class="btn-icon" />{{
                    $t('pages.system.flowCenter.detail')
                  }}</ElButton
                >
              </template>
            </ElTableColumn>
          </ElTable>
        </ElTabPane>

        <ElTabPane :label="$t('pages.system.flowCenter.tabCopy')" name="copy">
          <div class="fc-toolbar">
            <ElButton data-gate-action="query" :loading="loading" @click="load"
              ><ArtSvgIcon icon="ri:refresh-line" class="btn-icon" />{{
                $t('pages.system.flowCenter.refresh')
              }}</ElButton
            >
          </div>
          <ElTable :data="rows" height="100%" v-loading="loading">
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
            <ElTableColumn :label="$t('pages.system.flowCenter.status')" width="112">
              <template #default="{ row }"
                ><ElTag :type="statusTag(row)">{{ statusText(row) }}</ElTag></template
              >
            </ElTableColumn>
            <ElTableColumn
              prop="createTime"
              :label="$t('pages.system.flowCenter.copyTime')"
              width="176"
              class-name="tabular-nums"
            >
              <template #default="{ row }">{{ formatTableTime(row.createTime) }}</template>
            </ElTableColumn>
            <ElTableColumn
              :label="$t('pages.system.flowCenter.actions')"
              width="104"
              :fixed="fixedRight"
            >
              <template #default="{ row }">
                <ElButton
                  data-gate-action="query"
                  link
                  type="primary"
                  @click="openDetail(row, 'view')"
                  ><ArtSvgIcon icon="ri:eye-line" class="btn-icon" />{{
                    $t('pages.system.flowCenter.detail')
                  }}</ElButton
                >
              </template>
            </ElTableColumn>
          </ElTable>
        </ElTabPane>
      </ElTabs>
    </ElCard>

    <!-- 通用审批抽屉 -->
    <ElDrawer
      v-model="detailVisible"
      :title="detailTitle"
      @close="detailVisible = false"
      size="min(620px, 94vw)"
      :destroy-on-close="true"
    >
      <ElAlert
        v-if="detailFailed"
        type="error"
        :closable="false"
        :title="invalidForm ? $t('common.session.invalidForm') : $t('common.session.loadFailed')"
      >
        <ElButton data-gate-action="query" type="primary" link @click="retryDetail">{{
          $t('common.session.retry')
        }}</ElButton>
      </ElAlert>
      <ElSkeleton v-else-if="detailLoading" animated :rows="6" />
      <div v-else-if="detailReady" class="fc-detail" :key="detailSeq" :inert="submitting">
        <ElDivider content-position="left">{{
          $t('pages.system.flowCenter.progressDivider')
        }}</ElDivider>
        <FlowProgress :nodes="progress" />

        <ElDivider content-position="left">{{
          $t('pages.system.flowCenter.formDivider')
        }}</ElDivider>
        <ApprovalForm
          v-if="form.schema"
          :key="detailSeq"
          :generation="detailSeq"
          @invalid="onInvalidForm"
          ref="formRef"
          :schema="form.schema"
          :option-json="form.option"
          :data="form.data"
          :perms="form.fieldPerms"
          :readonly="mode !== 'todo'"
        />
        <ElDescriptions v-else-if="form.data?.startTime" :column="1" border size="small">
          <ElDescriptionsItem :label="$t('pages.system.flowCenter.leaveStart')">{{
            form.data.startTime
          }}</ElDescriptionsItem>
          <ElDescriptionsItem :label="$t('pages.system.flowCenter.leaveEnd')">{{
            form.data.endTime
          }}</ElDescriptionsItem>
          <ElDescriptionsItem :label="$t('pages.system.flowCenter.leaveReason')">{{
            form.data.reason
          }}</ElDescriptionsItem>
        </ElDescriptions>
        <ArtEmptyState
          scene="empty-flow"
          size="compact"
          v-else
          :description="$t('pages.system.flowCenter.noForm')"
        />

        <template v-if="aiWritebackVars.length">
          <ElDivider content-position="left">{{
            $t('pages.system.flowCenter.aiVarsDivider')
          }}</ElDivider>
          <ElDescriptions :column="1" border size="small">
            <ElDescriptionsItem v-for="item in aiWritebackVars" :key="item.key" :label="item.label">
              {{ item.value }}
            </ElDescriptionsItem>
          </ElDescriptions>
        </template>

        <template v-if="mode === 'todo'">
          <ElDivider content-position="left">{{
            $t('pages.system.flowCenter.nextApproverDivider')
          }}</ElDivider>
          <div v-if="nextApprovers.length" class="fc-next">
            <div v-for="na in nextApprovers" :key="na.nodeCode" class="fc-next-node">
              <span class="fc-next-name">{{ na.nodeName }}</span>
              <template v-if="na.end"
                ><ElTag size="small" type="info">{{
                  $t('pages.system.flowCenter.flowEnd')
                }}</ElTag></template
              >
              <template v-else>
                <ElTag v-for="a in na.approvers" :key="a.id" size="small" class="fc-next-tag">{{
                  a.name
                }}</ElTag>
                <span v-if="!na.approvers.length" class="fc-next-empty">{{
                  $t('pages.system.flowCenter.noneText')
                }}</span>
              </template>
            </div>
          </div>
          <ArtEmptyState
            scene="empty-flow"
            size="compact"
            v-else
            :description="$t('pages.system.flowCenter.noNextNode')"
          />

          <ElDivider content-position="left">{{
            $t('pages.system.flowCenter.opinionDivider')
          }}</ElDivider>
          <ElInput
            v-model="opinion"
            type="textarea"
            :rows="2"
            :placeholder="$t('pages.system.flowCenter.optional')"
          />
        </template>

        <ElDivider content-position="left">{{
          $t('pages.system.flowCenter.historyDivider')
        }}</ElDivider>
        <ElTimeline>
          <ElTimelineItem
            v-for="(h, i) in timeline"
            :key="i"
            :type="h.statusTagType"
            :timestamp="h.createTime ? formatTableTime(h.createTime) : ''"
          >
            <div class="fc-his-node">
              <strong>{{ h.nodeName }}</strong>
              <ElTag :type="h.statusTagType" size="small">
                <ArtSvgIcon :icon="h.statusIcon" />
                {{ h.flowStatus == null && h.skipType ? skipText(h.skipType) : statusText(h) }}
              </ElTag>
              <span v-if="h.durationLabel" class="fc-duration">
                <ArtSvgIcon icon="ri:timer-line" /> {{ h.durationLabel }}
              </span>
            </div>
            <div v-if="h.approver || h.handler" class="fc-his-meta">
              {{ $t('pages.system.flowCenter.handlerText', { name: h.approver || h.handler }) }}
            </div>
            <div v-if="h.message" class="fc-opinion-card">{{ h.message }}</div>
            <div
              v-if="h.aiTrace"
              class="fc-ai-trace"
              :class="{ 'is-error': !!h.aiTrace.errorCode || !!h.aiTrace.errorMsg }"
            >
              <div class="fc-ai-trace-hd">{{ $t('pages.system.flowCenter.aiTraceTitle') }}</div>
              <div v-if="h.aiTrace.inputSummary" class="fc-ai-line">
                <span class="fc-ai-k">{{ $t('pages.system.flowCenter.aiInputSummary') }}</span>
                {{ h.aiTrace.inputSummary }}
              </div>
              <div v-if="h.aiTrace.output" class="fc-ai-line">
                <span class="fc-ai-k">{{ $t('pages.system.flowCenter.aiSummary') }}</span>
                {{ h.aiTrace.output.ai_summary }}
              </div>
              <div v-if="h.aiTrace.output && h.aiTrace.output.ai_pass != null" class="fc-ai-line">
                <span class="fc-ai-k">{{ $t('pages.system.flowCenter.aiPass') }}</span>
                {{
                  h.aiTrace.output.ai_pass
                    ? $t('pages.system.flowCenter.pass')
                    : $t('pages.system.flowCenter.reject')
                }}
              </div>
              <div v-if="h.aiTrace.output?.ai_reason" class="fc-ai-line">
                <span class="fc-ai-k">{{ $t('pages.system.flowCenter.aiReason') }}</span>
                {{ h.aiTrace.output.ai_reason }}
              </div>
              <div v-if="h.aiTrace.errorCode || h.aiTrace.errorMsg" class="fc-ai-line fc-ai-err">
                <span class="fc-ai-k">{{ $t('pages.system.flowCenter.aiError') }}</span>
                {{ h.aiTrace.errorCode }} {{ h.aiTrace.errorMsg }}
              </div>
              <div class="fc-ai-line fc-ai-meta">
                <span v-if="h.aiTrace.runId">runId={{ h.aiTrace.runId }}</span>
                <span v-if="h.aiTrace.aiFlowId"> · aiFlowId={{ h.aiTrace.aiFlowId }}</span>
                <span v-if="h.aiTrace.durationMs != null"> · {{ h.aiTrace.durationMs }}ms </span>
              </div>
            </div>
          </ElTimelineItem>
        </ElTimeline>
      </div>

      <template v-if="canHandle" #footer>
        <div class="fc-actions">
          <ElButton
            data-gate-action="edit"
            v-if="btn('pass')"
            type="success"
            :loading="submitting"
            @click="doPass"
            >{{ $t('pages.system.flowCenter.pass') }}</ElButton
          >
          <ElButton
            data-gate-action="delete"
            v-if="btn('reject')"
            type="warning"
            :disabled="submitting"
            @click="openOp('reject')"
            ><ArtSvgIcon icon="ri:delete-bin-line" class="btn-icon" />{{
              $t('pages.system.flowCenter.reject')
            }}</ElButton
          >
          <ElDropdown v-if="hasMore" :disabled="submitting" @command="openOp">
            <ElButton data-gate-ignore="shell"
              >{{ $t('pages.system.flowCenter.more') }}<ElIcon><ArrowDown /></ElIcon
            ></ElButton>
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
    </ElDrawer>

    <!-- 二级动作对话框（退回/转办/委派/加减签/抄送/作废） -->
    <ElDialog
      v-model="opVisible"
      :title="opTitle"
      width="min(460px, 94vw)"
      align-center
      destroy-on-close
      :close-on-click-modal="false"
    >
      <ElForm
        :label-width="opLabelWidth"
        :label-position="viewportWidth < 520 ? 'top' : 'right'"
        class="fc-operation"
      >
        <ElFormItem
          v-if="opKind === 'node'"
          required
          :error="opErrors.nodeCode ? t(opErrors.nodeCode) : ''"
          :label="$t('pages.system.flowCenter.rejectNodeLabel')"
        >
          <ElSelect
            v-model="opForm.nodeCode"
            :placeholder="$t('pages.system.flowCenter.selectHistoryNode')"
            style="width: 100%"
          >
            <ElOption
              v-for="n in backNodes"
              :key="n.nodeCode"
              :label="n.nodeName"
              :value="n.nodeCode"
            />
          </ElSelect>
        </ElFormItem>
        <ElFormItem
          v-if="opKind === 'user'"
          :label="$t('pages.system.flowCenter.selectUser')"
          required
          :error="userLoadError || (opErrors.handlers ? t(opErrors.handlers) : '')"
        >
          <ElSelect
            v-model="opForm.handlers"
            multiple
            filterable
            remote
            :remote-method="searchUsers"
            :loading="userSearching"
            :placeholder="$t('pages.system.flowCenter.userSearchPlaceholder')"
            style="width: 100%"
            @change="syncSelected"
          >
            <ElOption v-for="u in users" :key="u.value" :label="u.label" :value="u.value" />
          </ElSelect>
        </ElFormItem>
        <div
          v-if="opAction === 'reject' || opAction === 'rejectNode'"
          class="fc-return"
          data-testid="fc-return-preview"
        >
          <strong>{{ fcText('target') }}</strong>
          <template v-if="returnPreview">
            <div
              >{{ returnPreview.nodeName }} <code>{{ returnPreview.nodeCode }}</code></div
            >
            <div v-if="returnPreview.steps">{{ fcText('steps') }} · {{ returnPreview.steps }}</div>
            <div v-else>{{ fcText('missingHistory') }}</div>
            <div v-if="returnPreview.handler">{{ returnPreview.handler }}</div>
            <div v-if="returnPreview.createTime">{{
              formatTableTime(returnPreview.createTime)
            }}</div>
          </template>
          <div v-else>{{
            opAction === 'rejectNode' && backNodes.length
              ? t('pages.system.flowCenter.selectHistoryNode')
              : fcText('unknownTarget')
          }}</div>
        </div>
        <ElFormItem
          v-if="opAction !== 'copy'"
          :required="requiresReason(opAction)"
          :error="opErrors.message ? t(opErrors.message) : ''"
          :label="
            requiresReason(opAction)
              ? fcText('reason')
              : $t('pages.system.flowCenter.opinionDivider')
          "
        >
          <ElInput
            v-model="opForm.message"
            type="textarea"
            :rows="2"
            :placeholder="
              requiresReason(opAction)
                ? fcText('reasonRequired')
                : $t('pages.system.flowCenter.optional')
            "
          />
          <div v-if="requiresReason(opAction)" class="fc-reasons">
            <ElButton
              v-for="reason in quickReasons"
              :key="reason"
              data-gate-ignore="shell"
              round
              size="small"
              @click="opForm.message = reason"
              >{{ reason }}</ElButton
            >
          </div>
        </ElFormItem>
      </ElForm>
      <template #footer>
        <ElButton data-gate-ignore="shell" @click="opVisible = false">{{
          $t('common.cancel')
        }}</ElButton>
        <ElButton
          data-gate-action="edit"
          type="primary"
          :loading="submitting"
          :disabled="!canHandle"
          @click="submitOp"
          >{{ $t('common.confirm') }}</ElButton
        >
      </template>
    </ElDialog>
  </div>
</template>

<script setup lang="ts">
  import {
    approvalStatus,
    buildApprovalTimeline,
    buildReturnTargetPreview,
    requiresReason,
    validateApprovalOp
  } from './composables/useApprovalTimeline'
  import type { FlowNode } from '@/api/system-manage'
  import ArtEmptyState from '@/components/core/others/art-empty-state/index.vue'
  import {
    ref,
    shallowRef,
    reactive,
    computed,
    watch,
    onMounted,
    onActivated,
    onBeforeUnmount,
    onDeactivated
  } from 'vue'
  import { useWindowSize } from '@vueuse/core'
  import { useI18n } from 'vue-i18n'
  import { ArrowDown } from '@element-plus/icons-vue'
  import { ElMessage, ElMessageBox } from 'element-plus'
  import { formatTableTime } from '@/utils/date'
  import FlowProgress from './components/FlowProgress.vue'
  import ApprovalForm from './components/ApprovalForm.vue'
  import {
    fetchFlowMyTodo,
    fetchFlowClaimList,
    fetchFlowClaim,
    fetchFlowMyStarted,
    fetchFlowMyDone,
    fetchFlowMyCopy,
    fetchFlowProgress,
    fetchFlowHistory,
    fetchFlowNextApprovers,
    fetchFlowTaskButtons,
    fetchFlowTaskForm,
    fetchFlowInstanceForm,
    fetchFlowHandle,
    fetchFlowReject,
    fetchFlowRejectNode,
    fetchFlowRevoke,
    fetchFlowTerminate,
    fetchFlowOperation,
    fetchFlowCopy,
    fetchFlowBackNodes,
    fetchFlowTaskUserSelect
  } from '@/api/system-manage'
  import { useUserSelectSearch } from '@/hooks/core/useUserSelectSearch'
  import { useAsyncSession } from '@/hooks/core/useAsyncSession'
  import { isNoAnswerYet } from '@/utils/http/error'

  defineOptions({ name: 'FlowCenter' })

  const { t, locale } = useI18n()
  const { width: viewportWidth } = useWindowSize()
  const fixedLeft = computed(() => (viewportWidth.value >= 768 ? 'left' : false))
  const fixedRight = computed(() => (viewportWidth.value >= 768 ? 'right' : false))
  const opLabelWidth = computed(() => (locale.value === 'en' ? '132px' : '80px'))
  let loadSeq = 0
  let opSeq = 0
  let tabSeq = 0
  let active = true
  const fcText = (key: string) => t(`c5LowcodeFlow.flowCenter.${key}`)

  const LOADERS: Record<string, () => Promise<any[]>> = {
    todo: fetchFlowMyTodo,
    claim: fetchFlowClaimList,
    started: fetchFlowMyStarted,
    done: fetchFlowMyDone,
    copy: fetchFlowMyCopy
  }

  const tab = ref('todo')
  const rows = ref<any[]>([])
  const loading = ref(false)

  // 详情抽屉
  const detailVisible = ref(false)
  type Task = {
    instanceId: string | number
    taskId: string | number
    businessId?: string
    nodeCode?: string
  }
  type Mode = 'todo' | 'view'
  const mode = ref<Mode>('view')
  const current = shallowRef<Readonly<Task>>()
  const loadSnapshot = async (task: Readonly<Task>, action: Mode) => {
    const todo = action === 'todo'
    if (task.instanceId === '' || (todo && task.taskId === '')) throw new Error('Missing task')
    const [progress, history, source, buttons, next] = await Promise.all([
      fetchFlowProgress(task.instanceId),
      fetchFlowHistory(task.instanceId),
      todo ? fetchFlowTaskForm(task.taskId) : fetchFlowInstanceForm(task.instanceId),
      todo ? fetchFlowTaskButtons(task.taskId) : [],
      todo ? fetchFlowNextApprovers(task.taskId) : []
    ])
    if (
      !source ||
      typeof source !== 'object' ||
      Array.isArray(source) ||
      (source.taskId != null && todo && String(source.taskId) !== String(task.taskId)) ||
      (source.instanceId != null && String(source.instanceId) !== String(task.instanceId)) ||
      (source.hasForm == null && !('data' in source)) ||
      (source.hasForm && (!source.schema || typeof source.schema !== 'string')) ||
      ![progress, history, buttons, next].every(Array.isArray)
    ) {
      throw new Error('Incomplete task details')
    }
    return {
      task,
      action,
      progress,
      history,
      buttons,
      next,
      form: {
        schema: source.hasForm ? source.schema : '',
        option: source.option ?? '',
        data: source.data ?? {},
        fieldPerms: source.fieldPerms ?? {}
      }
    }
  }
  const detail = useAsyncSession<Awaited<ReturnType<typeof loadSnapshot>>, string | number>()
  const detailSeq = detail.seq
  const detailLoading = computed(() => detail.status.value === 'loading')
  const invalidForm = ref(false)
  const detailFailed = computed(() => detail.status.value === 'error')
  const detailReady = computed(
    () =>
      detailVisible.value &&
      detail.status.value === 'ready' &&
      detail.data.value?.task === current.value &&
      detail.data.value?.action === mode.value
  )
  const progress = computed(() => detail.data.value?.progress ?? [])
  const history = computed(() => detail.data.value?.history ?? [])
  const timeline = computed(() => buildApprovalTimeline(history.value, locale.value))
  const nextApprovers = computed(() => detail.data.value?.next ?? [])
  const buttonList = computed(() => detail.data.value?.buttons ?? [])
  const form = computed(
    () => detail.data.value?.form ?? { schema: '', option: '', data: {}, fieldPerms: {} }
  )
  const formRef = ref<InstanceType<typeof ApprovalForm>>()
  const canHandle = computed(
    () =>
      detailReady.value &&
      mode.value === 'todo' &&
      current.value?.taskId === detail.targetKey.value &&
      (!form.value.schema ||
        (formRef.value?.ready && formRef.value.generation() === detailSeq.value))
  )
  const onInvalidForm = (seq?: number) => {
    if (seq !== detailSeq.value) return
    invalidForm.value = true
    detail.status.value = 'error'
    detail.data.value = null
  }
  // 目标人员远程搜索（默认 50 条 + 关键字防抖查询）：候选人按当前打开的这条待办去取，办理人不需要用户管理的权限；
  // 打开动作弹窗时才请求，取不到时原因显示在选人框下方
  const {
    userOptions: users,
    userSearching,
    userLoadError,
    searchUsers,
    loadUsers,
    syncSelected
  } = useUserSelectSearch({
    immediate: false,
    fetcher: (keyword) =>
      current.value && canHandle.value && opKind.value === 'user'
        ? fetchFlowTaskUserSelect(current.value.taskId, keyword)
        : Promise.resolve([])
  })
  const opinion = ref('')
  const submitting = ref(false)

  // 二级动作对话框
  const opVisible = ref(false)
  const opAction = ref('')
  const backNodes = ref<FlowNode[]>([])
  const opForm = reactive<{ message: string; handlers: Array<string | number>; nodeCode: string }>({
    message: '',
    handlers: [],
    nodeCode: ''
  })

  const opChecked = ref(false)
  const opValidation = computed(() => validateApprovalOp(opAction.value, opForm, backNodes.value))
  const opErrors = computed(() => (opChecked.value ? opValidation.value.errors : {}))
  const returnPreview = computed(() =>
    buildReturnTargetPreview(
      opAction.value,
      history.value,
      backNodes.value,
      opForm.nodeCode,
      current.value?.nodeCode
    )
  )
  const quickReasons = computed(() =>
    (opAction.value === 'terminate'
      ? ['duplicate', 'withdrawn']
      : ['incomplete', 'inconsistent']
    ).map(fcText)
  )

  // Every asynchronous continuation must still belong to this tab, detail and operation.
  const generation = () => {
    const ticket = { tab: tabSeq, detail: detailSeq.value, op: opSeq }
    return () =>
      active && ticket.tab === tabSeq && ticket.detail === detailSeq.value && ticket.op === opSeq
  }
  const detailTitle = computed(() =>
    mode.value === 'todo'
      ? t('pages.system.flowCenter.titleHandle', { name: current.value?.businessId ?? '' })
      : t('pages.system.flowCenter.titleDetail', { name: current.value?.businessId ?? '' })
  )
  const btn = (code: string): boolean => buttonList.value.includes(code)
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

  const load = async (): Promise<void> => {
    if (!active) return
    const seq = ++loadSeq
    loading.value = true
    try {
      const data = (await LOADERS[tab.value]()) || []
      if (seq === loadSeq) rows.value = data
    } catch {
      /* http 拦截器已弹错 */
    } finally {
      if (seq === loadSeq) loading.value = false
    }
  }
  const invalidateTab = () => {
    tabSeq++
    loadSeq++
    loading.value = false
    rows.value = []
    closeDialogs()
  }
  watch(tab, invalidateTab, { flush: 'sync' })
  const onTabChange = (name: string | number = tab.value): void => {
    // The synchronous model watcher owns invalidation. Ignore delayed events for an old tab.
    if (!active || name !== tab.value) return
    void load()
  }

  const claim = async (row: Record<string, unknown>): Promise<void> => {
    const id = row.taskId
    if ((typeof id !== 'number' && typeof id !== 'string') || id === '') return
    if (!active || tab.value !== 'claim' || !rows.value.includes(row)) return
    const currentRequest = generation()
    try {
      await fetchFlowClaim(id)
      if (!currentRequest() || !rows.value.includes(row) || row.taskId !== id) return
      ElMessage.success(t('pages.system.flowCenter.claimed'))
      await load()
    } catch {
      /* http 拦截器已弹错 */
    }
  }

  const resetOp = () => {
    opSeq++
    opChecked.value = false
    opAction.value = ''
    opVisible.value = false
    backNodes.value = []
    Object.assign(opForm, { message: '', handlers: [], nodeCode: '' })
    syncSelected([])
    users.value = []
    // 取消上一轮尚未发出的防抖搜索，并使已发出的候选人请求过期。
    void loadUsers()
  }
  watch(
    opVisible,
    (visible) => {
      if (!visible && opAction.value) resetOp()
    },
    { flush: 'sync' }
  )
  const resetDetail = () => {
    detail.reset()
    invalidForm.value = false
    current.value = undefined
    opinion.value = ''
    submitting.value = false
    resetOp()
  }
  watch(
    detailVisible,
    (visible) => {
      if (!visible) resetDetail()
    },
    { flush: 'sync' }
  )
  const closeDialogs = (): void => {
    detailVisible.value = false
    ElMessageBox.close()
  }

  const openDetail = (row: Partial<Task>, action: Mode) => {
    if (!active) return
    resetDetail()
    const task = Object.freeze({
      taskId: row.taskId ?? '',
      instanceId: row.instanceId ?? '',
      businessId: row.businessId,
      nodeCode: row.nodeCode
    })
    current.value = task
    mode.value = action
    detailVisible.value = true
    return detail.run(action === 'todo' ? task.taskId : task.instanceId, () =>
      loadSnapshot(task, action)
    )
  }
  const retryDetail = () => {
    if (detailFailed.value && current.value) void openDetail(current.value, mode.value)
  }

  const doPass = async (): Promise<void> => {
    const task = current.value
    if (!task || submitting.value || !canHandle.value || !btn('pass')) return
    const seq = detailSeq.value
    const editor = formRef.value
    submitting.value = true
    try {
      let variable: Record<string, unknown> | undefined
      if (form.value.schema) {
        if (!editor) return
        try {
          await editor.validate()
          if (seq !== detailSeq.value || !canHandle.value || editor !== formRef.value) return
          variable = editor.getFormData()
        } catch {
          if (seq === detailSeq.value)
            ElMessage.warning(t('pages.system.flowCenter.msgFormIncomplete'))
          return
        }
      }
      await fetchFlowHandle(task.taskId, opinion.value, variable)
      if (seq !== detailSeq.value) return
      ElMessage.success(t('pages.system.flowCenter.approved'))
      detailVisible.value = false
      void load()
    } catch (e) {
      if (seq === detailSeq.value && isNoAnswerYet(e)) {
        detailVisible.value = false
        void load()
      }
    } finally {
      if (seq === detailSeq.value) submitting.value = false
    }
  }

  const OP = computed<
    Record<
      string,
      {
        title: string
        kind: 'message' | 'node' | 'user'
        run: (r: Readonly<Task>) => Promise<unknown>
      }
    >
  >(() => ({
    reject: {
      title: t('pages.system.flowCenter.titleRejectPrev'),
      kind: 'message',
      run: (r) => fetchFlowReject(r.taskId, opForm.message)
    },
    rejectNode: {
      title: t('pages.system.flowCenter.rejectNode'),
      kind: 'node',
      run: (r) => fetchFlowRejectNode(r.taskId, opForm.nodeCode, opForm.message)
    },
    terminate: {
      title: t('pages.system.flowCenter.terminate'),
      kind: 'message',
      run: (r) => fetchFlowTerminate(r.taskId, opForm.message)
    },
    transfer: {
      title: t('pages.system.flowCenter.transfer'),
      kind: 'user',
      run: (r) => fetchFlowOperation(r.taskId, 'transfer', opForm.handlers, opForm.message)
    },
    depute: {
      title: t('pages.system.flowCenter.depute'),
      kind: 'user',
      run: (r) => fetchFlowOperation(r.taskId, 'depute', opForm.handlers, opForm.message)
    },
    addSignature: {
      title: t('pages.system.flowCenter.addSignature'),
      kind: 'user',
      run: (r) => fetchFlowOperation(r.taskId, 'addSignature', opForm.handlers, opForm.message)
    },
    reductionSignature: {
      title: t('pages.system.flowCenter.reductionSignature'),
      kind: 'user',
      run: (r) =>
        fetchFlowOperation(r.taskId, 'reductionSignature', opForm.handlers, opForm.message)
    },
    copy: {
      title: t('pages.system.flowCenter.copy'),
      kind: 'user',
      run: (r) => fetchFlowCopy(r.taskId, opForm.handlers)
    }
  }))
  const opTitle = computed(
    () => OP.value[opAction.value]?.title || t('pages.system.flowCenter.opFallback')
  )
  const opKind = computed(() => OP.value[opAction.value]?.kind)

  const openOp = async (action: string): Promise<void> => {
    const task = current.value
    if (
      !active ||
      !task ||
      !canHandle.value ||
      submitting.value ||
      !btn(action) ||
      !OP.value[action]
    )
      return
    resetOp()
    const currentRequest = generation()
    opAction.value = action
    if (requiresReason(action)) opForm.message = opinion.value.trim()
    if (opKind.value === 'node') {
      try {
        const nodes = await fetchFlowBackNodes(task.instanceId)
        if (!currentRequest() || !canHandle.value || submitting.value) return
        backNodes.value = Array.isArray(nodes) ? nodes : []
      } catch {
        return
      }
    }
    if (opKind.value === 'user') void loadUsers()
    opVisible.value = true
  }

  const submitOp = async (): Promise<void> => {
    const task = current.value
    const currentRequest = generation()
    const detailTicket = detailSeq.value
    const operation = OP.value[opAction.value]
    if (
      !active ||
      !task ||
      !opVisible.value ||
      !canHandle.value ||
      submitting.value ||
      !operation ||
      !btn(opAction.value)
    )
      return
    opChecked.value = true
    if (!opValidation.value.valid) return
    opForm.message = opForm.message.trim()
    submitting.value = true
    try {
      await operation.run(task)
      if (!currentRequest()) return
      const serverToast = operation.kind === 'user'
      if (!serverToast) ElMessage.success(t('pages.system.flowCenter.msgSuccess'))
      opVisible.value = false
      detailVisible.value = false
      load()
    } catch {
      /* http 拦截器已弹错 */
    } finally {
      // Closing the operation invalidates its feedback, but keep the same task locked until it settles.
      if (active && detailTicket === detailSeq.value) submitting.value = false
    }
  }

  const revoke = async (row: Record<string, unknown>): Promise<void> => {
    const id = row.instanceId
    if ((typeof id !== 'number' && typeof id !== 'string') || id === '') return
    if (!active || tab.value !== 'started' || !rows.value.includes(row)) return
    const currentRequest = generation()
    try {
      await ElMessageBox.confirm(
        t('pages.system.flowCenter.confirmRevoke'),
        t('pages.system.flowCenter.revoke'),
        { type: 'warning' }
      )
    } catch {
      return
    }
    try {
      if (!currentRequest() || !rows.value.includes(row) || row.instanceId !== id) return
      await fetchFlowRevoke(id)
      if (!currentRequest() || !rows.value.includes(row) || row.instanceId !== id) return
      ElMessage.success(t('pages.system.flowCenter.msgRevoked'))
      load()
    } catch {
      /* http 拦截器已弹错 */
    }
  }

  // ==================== 文案 ====================

  const STATUS = computed<Record<string, string>>(() => ({
    '0': t('pages.system.flowCenter.statusDraft'),
    '1': t('pages.system.flowCenter.statusApproving'),
    '2': t('pages.system.flowCenter.approved'),
    '3': t('pages.system.flowCenter.statusAutoDone'),
    '4': t('pages.system.flowCenter.statusTerminated'),
    '5': t('pages.system.flowCenter.statusVoided'),
    '6': t('pages.system.flowCenter.statusRevoked'),
    '7': t('pages.system.flowCenter.statusTakenBack'),
    '8': t('pages.system.flowCenter.statusCompleted'),
    '9': t('pages.system.flowCenter.returned'),
    '10': t('pages.system.flowCenter.statusExpired'),
    '11': t('pages.system.flowCenter.statusRetrieved'),
    '12': t('pages.system.flowCenter.statusRestarted'),
    '13': t('pages.system.flowCenter.statusSaved')
  }))
  const statusText = (h: any): string =>
    STATUS.value[String(h.flowStatus)] || t('pages.system.flowCenter.statusFallback')
  const statusTag = (h: { flowStatus?: number | string }) => approvalStatus(h).statusTagType
  const skipText = (s: string): string =>
    ({
      PASS: t('pages.system.flowCenter.pass'),
      REJECT: t('pages.system.flowCenter.reject'),
      NONE: t('pages.system.flowCenter.submit')
    })[s] ||
    s ||
    '-'
  const AI_VAR_KEYS: Array<{ key: string; labelKey: string }> = [
    { key: 'ai_summary', labelKey: 'pages.system.flowCenter.aiSummary' },
    { key: 'ai_pass', labelKey: 'pages.system.flowCenter.aiPass' },
    { key: 'ai_reason', labelKey: 'pages.system.flowCenter.aiReason' },
    { key: 'ai_run_id', labelKey: 'pages.system.flowCenter.aiRunId' },
    { key: 'ai_error_code', labelKey: 'pages.system.flowCenter.aiErrorCode' },
    { key: 'ai_error_msg', labelKey: 'pages.system.flowCenter.aiErrorMsg' }
  ]
  const aiWritebackVars = computed(() => {
    const data = form.value.data
    return AI_VAR_KEYS.filter(
      (k) => data[k.key] !== undefined && data[k.key] !== null && data[k.key] !== ''
    ).map((k) => ({
      key: k.key,
      label: t(k.labelKey),
      value: typeof data[k.key] === 'boolean' ? String(data[k.key]) : data[k.key]
    }))
  })

  onMounted(() => {
    load()
  })

  // 页面会被缓存：发起、办理可能发生在别的页面，切回来时重新取当前页签的列表，不然看到的是离开前的旧数据。
  // 第一次进入也会触发 onActivated，那一次由 onMounted 取。
  let shownBefore = false
  onActivated(() => {
    active = true
    if (!shownBefore) {
      shownBefore = true
      return
    }
    load()
  })

  onDeactivated(() => {
    active = false
    invalidateTab()
  })
  onBeforeUnmount(() => {
    active = false
    tabSeq++
    opSeq++
    loadSeq++
  })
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

  .fc-detail {
    padding: 0 4px;
  }

  .fc-detail :deep(.el-descriptions__label) {
    white-space: nowrap;
  }

  .fc-detail :deep(.el-descriptions__content) {
    overflow-wrap: break-word;
  }

  .fc-next-node {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
    align-items: center;
    margin-bottom: 6px;
  }

  .fc-next-name {
    font-weight: 500;
  }

  .fc-next-tag {
    margin-left: 2px;
  }

  .fc-next-empty {
    font-size: 12px;
    color: var(--el-text-color-secondary);
  }

  .fc-return,
  .fc-opinion-card {
    padding: 12px;
    margin: 8px 0 16px;
    line-height: 1.6;
    color: var(--el-text-color-regular);
    overflow-wrap: anywhere;
    white-space: pre-wrap;
    background: var(--el-fill-color-light);
    border-left: 3px solid var(--el-border-color-darker);
    border-radius: 4px;
  }

  .fc-return {
    border-left-color: var(--el-color-primary);
  }

  .fc-reasons,
  .fc-his-node {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    align-items: center;
  }

  .fc-reasons {
    margin-top: 8px;
  }

  .fc-reasons :deep(.el-button) {
    max-width: 100%;
    height: auto;
    min-height: 24px;
    line-height: 1.4;
    text-align: left;
    white-space: normal;
  }

  .fc-reasons :deep(.el-button + .el-button) {
    margin-left: 0;
  }

  .fc-operation :deep(.el-form-item__error) {
    position: static;
    width: 100%;
  }

  .fc-duration {
    padding: 2px 8px;
    font-size: 12px;
    color: var(--el-text-color-regular);
    background: var(--el-fill-color-light);
    border-radius: 12px;
  }

  .fc-his-node {
    font-weight: 500;
  }

  .fc-his-meta {
    margin-top: 2px;
    font-size: 12px;
    color: var(--art-gray-600);
  }

  .fc-actions {
    display: flex;
    gap: 8px;
    align-items: center;
  }

  .fc-actions :deep(.el-button + .el-button) {
    margin-left: 0;
  }

  .fc-ai-trace {
    padding: 8px 10px;
    margin-top: 6px;
    font-size: 12px;
    line-height: 1.5;
    background: var(--art-surface-subtle);
    border: 1px solid var(--default-border);
    border-left: 3px solid var(--el-color-primary);
    border-radius: 6px;
  }

  .fc-ai-trace.is-error {
    border-left-color: var(--el-color-danger);
  }

  .fc-ai-trace-hd {
    margin-bottom: 4px;
    font-weight: 600;
    color: var(--el-text-color-primary);
  }

  .fc-ai-line {
    color: var(--el-text-color-regular);
  }

  .fc-ai-k {
    margin-right: 4px;
    color: var(--el-text-color-secondary);
  }

  .fc-ai-err {
    color: var(--el-color-danger);
  }

  .fc-ai-meta {
    margin-top: 2px;
    font-family: var(--art-font-mono);
    font-size: 11.5px;
    color: var(--el-text-color-secondary);
  }
</style>
