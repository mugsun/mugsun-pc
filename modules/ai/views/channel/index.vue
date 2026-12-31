<template>
  <div class="art-full-height">
    <ElCard class="art-table-card" shadow="never">
      <div class="art-page-toolbar">
        <div class="art-page-toolbar__left">
          <ElInput
            v-model="keyword"
            clearable
            :placeholder="$t('aiChannelList.searchPh')"
            style="width: 220px"
            @keyup.enter="onSearch"
            @clear="onSearch"
          />
          <ElButton data-gate-action="query" @click="onSearch"
            ><ArtSvgIcon icon="ri:search-line" class="btn-icon" />{{
              $t('aiChannelList.search')
            }}</ElButton
          >
          <ElButton data-gate-action="query" @click="onReset"
            ><ArtSvgIcon icon="ri:refresh-line" class="btn-icon" />{{
              $t('common.reset')
            }}</ElButton
          >
        </div>
        <div class="art-page-toolbar__right">
          <ElButton data-gate-action="edit" type="primary" @click="openEdit()"
            ><ArtSvgIcon icon="ri:add-line" class="btn-icon" />{{
              $t('aiChannelList.add')
            }}</ElButton
          >
        </div>
      </div>
      <AiCheckStatus v-if="latest && hasPerm('ai:channel:debug')" v-bind="latest" />
      <ProbeDiagnostics v-if="diagnostic && hasPerm('ai:channel:debug')" :result="diagnostic" />
      <ArtTable
        :loading="loading"
        :data="records"
        :columns="columns"
        :pagination="pager"
        :empty-text="emptyText"
        @pagination:size-change="
          (s: number) => {
            pageSize = s
            reload()
          }
        "
        @pagination:current-change="
          (p: number) => {
            pageNum = p
            reload()
          }
        "
      />
    </ElCard>
    <ElDialog
      v-model="visible"
      class="ai-channel-dialog"
      :title="form.id ? $t('aiForm.editChannel') : $t('aiForm.newChannel')"
      width="min(560px, 94vw)"
      :close-on-click-modal="false"
    >
      <ElForm ref="formRef" :model="form" label-width="auto">
        <ElFormItem :label="$t('aiForm.name')" prop="name" :rules="requiredRule($t('aiForm.name'))">
          <ElInput v-model="form.name" maxlength="64" :placeholder="$t('aiForm.phListName')" />
        </ElFormItem>
        <ElFormItem
          :label="$t('aiForm.channelType')"
          prop="channelType"
          :rules="requiredRule($t('aiForm.channelType'), true)"
        >
          <ElSelect v-model="form.channelType" style="width: 100%">
            <ElOption :label="$t('aiForm.optWecom')" value="wecom" />
            <ElOption :label="$t('aiForm.optDingtalk')" value="dingtalk" />
            <ElOption :label="$t('aiForm.optFeishu')" value="feishu" />
            <ElOption label="Webhook" value="webhook" />
          </ElSelect>
        </ElFormItem>
        <ElFormItem label="Webhook">
          <ElInput
            v-model="form.webhookUrl"
            :placeholder="form.savedWebhook ? $t('aiForm.phWebhookKeep') : $t('aiForm.phWebhook')"
          />
          <div v-if="form.savedWebhook" class="field-tip">{{
            $t('aiForm.phWebhookSaved', { addr: form.savedWebhook })
          }}</div>
        </ElFormItem>
        <ElFormItem :label="$t('aiForm.boundApp')">
          <ElInput v-model="form.appId" maxlength="64" :placeholder="$t('aiForm.phBoundApp')" />
        </ElFormItem>
        <ElFormItem :label="$t('aiForm.status')">
          <ElSwitch v-model="form.status" :active-value="1" :inactive-value="0" />
        </ElFormItem>
      </ElForm>
      <template #footer>
        <ElButton data-gate-ignore="shell" @click="visible = false">{{
          $t('aiForm.cancel')
        }}</ElButton>
        <ElButton data-gate-action="edit" type="primary" :loading="saving" @click="save">{{
          $t('aiForm.save')
        }}</ElButton>
      </template>
    </ElDialog>
  </div>
</template>
<script setup lang="ts">
  import { hasPerm } from '@/utils/permission'
  import AiCheckStatus from '../shared/AiCheckStatus.vue'
  import { useAiCheck } from '../shared/useAiCheck'
  import type { AiId } from '../../api'
  import ArtSvgIcon from '@/components/core/base/art-svg-icon/index.vue'
  import type { FormInstance } from 'element-plus'
  import { useI18n } from 'vue-i18n'
  import { requiredRule } from '../shared/formRules'
  import { toChannelForm, normalizeChannel, type ChannelForm, type ChannelRow } from './channelForm'
  import ProbeDiagnostics from '../model/ProbeDiagnostics.vue'
  import { withDiagnostics, type ProbeDiagnostic } from '../model/modelDiagnostics'
  import type { ColumnOption } from '@/types/component'
  import { computed, h, onMounted, reactive, ref, nextTick } from 'vue'
  import { ElButton, ElMessageBox, ElTag } from 'element-plus'
  import {
    fetchAiChannelPage,
    fetchDebugAiChannel,
    fetchRemoveAiChannel,
    fetchSaveAiChannel
  } from '../../api'
  defineOptions({ name: 'AiChannel' })
  const { t } = useI18n()
  const formRef = ref<FormInstance>()
  /** 渠道类型 → 显示用 i18n key；存储/发送的仍是 type 值本身 */
  const TYPE_LABEL_KEYS: Record<string, string> = {
    wecom: 'aiForm.optWecom',
    dingtalk: 'aiForm.optDingtalk',
    feishu: 'aiForm.optFeishu'
  }
  const typeLabel = (v: string) =>
    TYPE_LABEL_KEYS[v] ? t(TYPE_LABEL_KEYS[v]) : v === 'webhook' ? 'Webhook' : v || ''
  const diagnostic = ref<ProbeDiagnostic>()
  const { checking, latest, runCheck } = useAiCheck(
    withDiagnostics(fetchDebugAiChannel, (result) => {
      diagnostic.value = result
    })
  )
  const loading = ref(false)
  const searched = ref(false)
  const records = ref<ChannelRow[]>([])
  const keyword = ref('')
  const pageNum = ref(1)
  const pageSize = ref(20)
  const total = ref(0)
  const visible = ref(false)
  const saving = ref(false)
  const form = reactive<ChannelForm>({})
  const pager = computed(() => ({
    current: pageNum.value,
    size: pageSize.value,
    total: total.value
  }))
  const emptyText = computed(() =>
    searched.value ? t('aiChannelList.emptySearched') : t('aiChannelList.empty')
  )
  const columns = computed<ColumnOption[]>(() => [
    { type: 'index', width: 64, fixed: 'left', label: t('table.column.index') },
    { prop: 'name', label: t('aiChannelList.colName'), minWidth: 140, fixed: 'left' },
    {
      prop: 'channelType',
      label: t('aiChannelList.colType'),
      width: 128,
      showOverflowTooltip: false,
      formatter: (row: ChannelRow) => {
        const label = typeLabel(row.channelType)
        if (!label) return '-'
        const tagTypes: Record<string, 'primary' | 'success' | 'warning' | 'info'> = {
          wecom: 'success',
          dingtalk: 'primary',
          feishu: 'warning',
          webhook: 'info'
        }
        return h(
          ElTag,
          { size: 'small', type: tagTypes[row.channelType] || 'info', effect: 'light' },
          () => label
        )
      }
    },
    {
      prop: 'webhookUrl',
      label: 'Webhook',
      minWidth: 200,
      className: 'font-mono-code',
      showOverflowTooltip: true,
      formatter: (row: ChannelRow) => String(row.webhookUrl || '').trim() || '—'
    },
    {
      prop: 'status',
      label: t('aiChannelList.colStatus'),
      width: 104,
      showOverflowTooltip: false,
      formatter: (r: ChannelRow) =>
        h(
          ElTag,
          { size: 'small', type: r.status === 1 ? 'success' : 'info', effect: 'light' },
          () => (r.status === 1 ? t('aiChannelList.enabled') : t('aiChannelList.disabled'))
        )
    },
    {
      prop: 'operation',
      label: t('aiChannelList.colOps'),
      width: 244,
      fixed: 'right',
      formatter: (row: ChannelRow) =>
        h('div', { class: 'ops' }, [
          h(
            ElButton,
            {
              'data-gate-action': 'edit',
              link: true,
              type: 'primary',
              size: 'small',
              onClick: () => openEdit(row)
            },
            () => [
              h(ArtSvgIcon, { icon: 'ri:edit-line', class: 'btn-icon' }),
              t('aiChannelList.edit')
            ]
          ),
          hasPerm('ai:channel:debug') &&
            h(
              ElButton,
              {
                'data-gate-action': 'query',
                loading: checking.has(row.id),
                link: true,
                size: 'small',
                onClick: () => debug(row)
              },
              () => [
                h(ArtSvgIcon, { icon: 'ri:flashlight-line', class: 'btn-icon' }),
                t('aiChannelList.debug')
              ]
            ),
          h(
            ElButton,
            {
              'data-gate-action': 'delete',
              link: true,
              type: 'danger',
              size: 'small',
              onClick: () => remove(row)
            },
            () => [
              h(ArtSvgIcon, { icon: 'ri:delete-bin-line', class: 'btn-icon' }),
              t('aiChannelList.remove')
            ]
          )
        ])
    }
  ])
  function onSearch() {
    pageNum.value = 1
    void reload()
  }
  function onReset() {
    keyword.value = ''
    pageNum.value = 1
    void reload()
  }
  async function reload() {
    loading.value = true
    const name = keyword.value.trim()
    searched.value = name.length > 0
    try {
      const res = await fetchAiChannelPage({
        pageNum: pageNum.value,
        pageSize: pageSize.value,
        alias: name || undefined
      })
      records.value = (res?.records ?? []).map(normalizeChannel)
      total.value = res?.totalRow ?? res?.total ?? 0
    } finally {
      loading.value = false
    }
  }
  function openEdit(row?: ChannelRow) {
    Object.keys(form).forEach((k) => delete form[k])
    Object.assign(form, toChannelForm(row))
    visible.value = true
    nextTick(() => formRef.value?.clearValidate())
  }
  async function save() {
    if (!(await formRef.value?.validate().catch(() => false))) return
    saving.value = true
    try {
      await fetchSaveAiChannel({
        id: form.id,
        channelCode: form.channelType,
        alias: form.name,
        templateCode: form.appId || '',
        paramsSample: form.webhookUrl || '',
        status: form.status
      })
      visible.value = false
      await reload()
    } catch {
      /* 失败提示由请求层展示，弹窗留着方便改完再存 */
    } finally {
      saving.value = false
    }
  }
  async function debug(row: { id: AiId; name: string }) {
    await runCheck(row.id, row.name)
  }
  async function remove(row: ChannelRow) {
    try {
      await ElMessageBox.confirm(
        t('aiChannelList.removeConfirm', { name: row.name || t('aiChannelList.thisOne') }),
        t('aiChannelList.confirm')
      )
    } catch {
      return
    }
    try {
      await fetchRemoveAiChannel(row.id)
      await reload()
    } catch {
      /* 失败提示由请求层展示 */
    }
  }
  onMounted(reload)
</script>
<style scoped>
  :deep(.ops) {
    display: flex;
    flex-wrap: nowrap;
    gap: 4px;
    align-items: center;
  }

  :deep(.ops .el-button + .el-button) {
    margin-left: 0;
  }

  .field-tip {
    width: 100%;
    margin-top: 4px;
    font-size: 12px;
    line-height: 1.5;
    color: var(--el-text-color-secondary);
    word-break: break-all;
  }
</style>
