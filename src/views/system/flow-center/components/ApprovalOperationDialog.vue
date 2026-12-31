<template>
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
          v-model="nodeCode"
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
          v-model="handlers"
          multiple
          filterable
          remote
          :remote-method="searchUsers"
          :loading="userSearching"
          :placeholder="$t('pages.system.flowCenter.userSearchPlaceholder')"
          style="width: 100%"
          @change="(ids: UserSelectOption['value'][]) => emit('selection', ids)"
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
          <div v-if="returnPreview.createTime">{{ formatTableTime(returnPreview.createTime) }}</div>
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
          requiresReason(opAction) ? fcText('reason') : $t('pages.system.flowCenter.opinionDivider')
        "
      >
        <ElInput
          v-model="message"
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
            @click="message = reason"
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
        @click="emit('submit')"
        >{{ $t('common.confirm') }}</ElButton
      >
    </template>
  </ElDialog>
</template>

<script setup lang="ts">
  import { computed } from 'vue'
  import type { FlowNode, FlowHistory } from '@/api/system-manage'
  import type { UserSelectOption } from '@/hooks/core/useUserSelectSearch'
  import {
    buildReturnTargetPreview,
    requiresReason,
    type validateApprovalOp
  } from '../composables/useApprovalTimeline'
  import { useWindowSize } from '@vueuse/core'
  import { useI18n } from 'vue-i18n'
  import { formatTableTime } from '@/utils/date'

  const props = defineProps<{
    opTitle: string
    opKind: 'message' | 'node' | 'user' | undefined
    opAction: string
    opErrors: ReturnType<typeof validateApprovalOp>['errors']
    users: UserSelectOption[]
    userLoadError: string
    userSearching: boolean
    searchUsers: (keyword: string) => void
    backNodes: FlowNode[]
    history: FlowHistory[]
    currentCode?: string
    submitting: boolean
    canHandle: boolean
  }>()
  const opVisible = defineModel<boolean>({ required: true })
  const nodeCode = defineModel<string>('nodeCode', { required: true })
  const handlers = defineModel<UserSelectOption['value'][]>('handlers', { required: true })
  const message = defineModel<string>('message', { required: true })
  const emit = defineEmits<{ submit: []; selection: [ids: UserSelectOption['value'][]] }>()

  const { t, locale } = useI18n()
  const { width: viewportWidth } = useWindowSize()
  const opLabelWidth = computed(() => (locale.value === 'en' ? '132px' : '80px'))
  const fcText = (key: string) => t(`c5LowcodeFlow.flowCenter.${key}`)
  const returnPreview = computed(() =>
    buildReturnTargetPreview(
      props.opAction,
      props.history,
      props.backNodes,
      nodeCode.value,
      props.currentCode
    )
  )
  const quickReasons = computed(() =>
    (props.opAction === 'terminate'
      ? ['duplicate', 'withdrawn']
      : ['incomplete', 'inconsistent']
    ).map(fcText)
  )
</script>

<style scoped>
  .fc-return {
    padding: 12px;
    margin: 8px 0 16px;
    line-height: 1.6;
    color: var(--el-text-color-regular);
    overflow-wrap: anywhere;
    white-space: pre-wrap;
    background: var(--el-fill-color-light);
    border-left: 3px solid var(--el-color-primary);
    border-radius: 4px;
  }

  .fc-reasons {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    align-items: center;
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
</style>
