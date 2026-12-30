<!-- 通知渠道：按名称查找，内置站内信、邮件、短信不能删 -->
<template>
  <div class="notify-channel-page art-full-height">
    <ElCard class="art-table-card">
      <div class="nc-body">
        <div class="art-page-toolbar">
          <div class="art-page-toolbar__left">
            <ElInput
              v-model="keyword"
              clearable
              class="nc-search"
              :placeholder="$t('pages.system.notifyChannel.searchPlaceholder')"
              @keyup.enter="search"
              @clear="resetSearch"
            />
            <ElButton data-gate-action="query" type="primary" plain @click="search"
              ><ArtSvgIcon icon="ri:search-line" class="btn-icon" />{{
                $t('pages.system.notifyChannel.search')
              }}</ElButton
            >
            <ElButton data-gate-action="query" @click="resetSearch">{{
              $t('pages.system.notifyChannel.reset')
            }}</ElButton>
          </div>
          <div v-if="showAddBtn || hasDeletableRows" class="art-page-toolbar__right">
            <ElButton
              v-if="showAddBtn"
              data-gate-action="create"
              v-perm="'sys:notify-channel:save'"
              type="primary"
              @click="showDialog('add')"
              ><ArtSvgIcon icon="ri:add-line" class="btn-icon" />{{
                $t('pages.system.notifyChannel.addBtn')
              }}</ElButton
            >
            <ElButton
              v-if="hasDeletableRows"
              data-gate-action="delete"
              v-perm="'sys:notify-channel:remove'"
              type="danger"
              :disabled="!selectedRows.length"
              plain
              @click="deleteSelected"
              ><ArtSvgIcon icon="ri:delete-bin-line" class="btn-icon" />{{
                $t('pages.system.notifyChannel.deleteSelected')
              }}</ElButton
            >
          </div>
        </div>
        <div class="nc-table-wrap">
          <ElTable
            v-loading="loading"
            :data="tableData"
            height="100%"
            @selection-change="onSelectionChange"
          >
            <template #empty>
              <ArtEmptyState
                :scene="filtering ? 'empty-search' : 'empty-data'"
                size="compact"
                :description="emptyText"
              />
            </template>
            <ElTableColumn
              v-if="hasDeletableRows"
              type="selection"
              width="48"
              :fixed="narrow ? false : 'left'"
              :selectable="canSelect"
            />
            <ElTableColumn
              prop="channel"
              :label="$t('pages.system.notifyChannel.colChannel')"
              width="124"
              :fixed="narrow ? false : 'left'"
            >
              <template #default="{ row }">
                <ElTag :type="channelTagType(row.channel)" size="small">
                  {{ channelLabel(row.channel) }}
                </ElTag>
              </template>
            </ElTableColumn>
            <ElTableColumn
              prop="name"
              :label="$t('pages.system.notifyChannel.colName')"
              min-width="160"
              show-overflow-tooltip
            />
            <ElTableColumn :label="$t('pages.system.notifyChannel.colStatus')" width="100">
              <template #default="{ row }">
                <ElTag :type="row.status === 1 ? 'success' : 'info'">
                  {{
                    row.status === 1
                      ? $t('pages.system.notifyChannel.statusOn')
                      : $t('pages.system.notifyChannel.statusOff')
                  }}
                </ElTag>
              </template>
            </ElTableColumn>
            <ElTableColumn
              :label="$t('pages.system.notifyChannel.colOperation')"
              width="164"
              :fixed="narrow ? false : 'right'"
            >
              <template #default="{ row }">
                <ElButton
                  data-gate-action="edit"
                  v-perm="'sys:notify-channel:save'"
                  link
                  type="primary"
                  @click="showDialog('edit', row)"
                  ><ArtSvgIcon icon="ri:edit-line" class="btn-icon" />{{
                    $t('common.edit')
                  }}</ElButton
                >
                <ElButton
                  data-gate-action="delete"
                  v-if="canSelect(row)"
                  v-perm="'sys:notify-channel:remove'"
                  link
                  type="danger"
                  @click="deleteRow(row)"
                  ><ArtSvgIcon icon="ri:delete-bin-line" class="btn-icon" />{{
                    $t('common.delete')
                  }}</ElButton
                >
              </template>
            </ElTableColumn>
          </ElTable>
        </div>
        <div v-if="total > 0" class="nc-pager">
          <ElPagination
            v-model:current-page="pageNum"
            v-model:page-size="pageSize"
            :page-sizes="[10, 20, 50, 100]"
            :total="total"
            :layout="narrow ? 'total, prev, pager, next' : 'total, sizes, prev, pager, next'"
            background
            @size-change="onSizeChange"
            @current-change="loadData"
          />
        </div>
      </div>
    </ElCard>
    <ElDialog
      v-model="dialogVisible"
      :title="
        form.id
          ? $t('pages.system.notifyChannel.editTitle')
          : $t('pages.system.notifyChannel.addBtn')
      "
      width="min(560px, 94vw)"
      align-center
      :close-on-click-modal="false"
    >
      <ElForm ref="formRef" :model="form" :rules="rules" label-width="auto" autocomplete="off">
        <ElFormItem :label="$t('pages.system.notifyChannel.colChannel')" prop="channel">
          <ElSelect v-model="form.channel" :disabled="!!form.id" clearable class="nc-full">
            <ElOption
              value="in_app"
              :disabled="!form.id && existingChannels.has('in_app')"
              :label="$t('pages.system.notifyChannel.inApp')"
            />
            <ElOption
              value="mail"
              :disabled="!form.id && existingChannels.has('mail')"
              :label="$t('pages.system.notifyChannel.mail')"
            />
            <ElOption
              value="sms"
              :disabled="!form.id && existingChannels.has('sms')"
              :label="$t('pages.system.notifyChannel.sms')"
            />
          </ElSelect>
        </ElFormItem>
        <ElFormItem :label="$t('pages.system.notifyChannel.colName')" prop="name">
          <ElInput
            v-model="form.name"
            maxlength="64"
            :placeholder="$t('pages.system.notifyChannel.ruleName')"
          />
        </ElFormItem>
        <ElFormItem :label="$t('pages.system.notifyChannel.colStatus')" prop="status">
          <ElSelect v-model="form.status" class="nc-full">
            <ElOption :value="1" :label="$t('pages.system.notifyChannel.statusOn')" />
            <ElOption :value="0" :label="$t('pages.system.notifyChannel.statusOff')" />
          </ElSelect>
        </ElFormItem>
        <ElFormItem :label="$t('pages.system.notifyChannel.configLabel')">
          <ElInput
            v-model="form.config"
            type="textarea"
            :rows="3"
            :placeholder="$t('pages.system.notifyChannel.configPlaceholder')"
          />
        </ElFormItem>
        <ElFormItem :label="$t('pages.system.notifyChannel.secretLabel')">
          <ElInput
            v-model="form.secret"
            type="password"
            autocomplete="new-password"
            show-password
            :placeholder="
              form.id
                ? $t('pages.system.notifyChannel.secretPlaceholder')
                : $t('pages.system.notifyChannel.credentialAddPlaceholder')
            "
          />
        </ElFormItem>
        <ElFormItem :label="$t('pages.system.notifyChannel.remarkLabel')">
          <ElInput
            v-model="form.remark"
            maxlength="255"
            :placeholder="$t('pages.system.notifyChannel.remarkLabel')"
          />
        </ElFormItem>
      </ElForm>
      <template #footer>
        <ElButton data-gate-ignore="shell" @click="dialogVisible = false">{{
          $t('common.cancel')
        }}</ElButton>
        <ElButton data-gate-action="edit" type="primary" :loading="dialogSaving" @click="submit">{{
          $t('pages.system.notifyChannel.submitBtn')
        }}</ElButton>
      </template>
    </ElDialog>
  </div>
</template>

<script setup lang="ts">
  import ArtEmptyState from '@/components/core/others/art-empty-state/index.vue'
  import { computed, nextTick, onMounted, reactive, ref } from 'vue'
  import { useWindowSize } from '@vueuse/core'
  import type { FormInstance, FormRules } from 'element-plus'
  import { ElMessage, ElMessageBox } from 'element-plus'
  import { useI18n } from 'vue-i18n'
  import {
    fetchNotifyChannelPage,
    fetchRemoveNotifyChannel,
    fetchSaveNotifyChannel
  } from '@/api/notify'

  defineOptions({ name: 'NotifyChannel' })

  const { t } = useI18n()
  const { width: viewportWidth } = useWindowSize()
  const narrow = computed(() => viewportWidth.value <= 768)
  const BUILTIN_CHANNELS = ['in_app', 'mail', 'sms'] as const
  const BUILTIN = new Set<string>(BUILTIN_CHANNELS)
  const channelTagType = (channel?: string): 'primary' | 'success' | 'warning' | 'info' => {
    switch (channel) {
      case 'in_app':
        return 'primary'
      case 'mail':
        return 'success'
      case 'sms':
        return 'warning'
      default:
        return 'info'
    }
  }

  const channelLabel = (channel?: string): string => {
    switch (channel) {
      case 'in_app':
        return t('pages.system.notifyChannel.inApp')
      case 'mail':
        return t('pages.system.notifyChannel.mail')
      case 'sms':
        return t('pages.system.notifyChannel.sms')
      default:
        return channel || '-'
    }
  }
  const tableData = ref<any[]>([])
  const loading = ref(true)
  const loadedOnce = ref(false)
  const existingChannels = ref<Set<string>>(new Set())
  const keyword = ref('')
  const filtering = ref(false)
  const selectedRows = ref<any[]>([])
  const pageNum = ref(1)
  const pageSize = ref(10)
  const total = ref(0)
  const dialogVisible = ref(false)
  const dialogSaving = ref(false)
  const formRef = ref<FormInstance>()
  const form = reactive({
    id: undefined as string | undefined,
    channel: 'in_app',
    name: '',
    status: 1,
    config: '',
    secret: '',
    remark: ''
  })
  const emptyText = computed(() =>
    filtering.value
      ? t('pages.system.notifyChannel.emptySearch')
      : t('pages.system.notifyChannel.emptyList')
  )
  const canSelect = (row: { channel?: string }) => !BUILTIN.has(row.channel || '')
  const allBuiltinExist = computed(() =>
    BUILTIN_CHANNELS.every((ch) => existingChannels.value.has(ch))
  )
  const showAddBtn = computed(() => loadedOnce.value && !allBuiltinExist.value)
  const hasDeletableRows = computed(() => tableData.value.some((row) => canSelect(row)))
  const rules = computed<FormRules>(() => ({
    channel: [
      { required: true, message: t('pages.system.notifyChannel.ruleChannel'), trigger: 'change' }
    ],
    name: [{ required: true, message: t('pages.system.notifyChannel.ruleName'), trigger: 'blur' }],
    status: [
      { required: true, message: t('pages.system.notifyChannel.ruleStatus'), trigger: 'change' }
    ]
  }))

  const loadData = async () => {
    loading.value = true
    try {
      const res = await fetchNotifyChannelPage({
        pageNum: pageNum.value,
        pageSize: pageSize.value,
        name: filtering.value ? keyword.value.trim() : undefined
      })
      tableData.value = res?.records || []
      total.value = res?.totalRow ?? 0
      if (!filtering.value && pageNum.value === 1 && total.value <= pageSize.value) {
        existingChannels.value = new Set(
          tableData.value.map((row) => String(row.channel || '')).filter(Boolean)
        )
        loadedOnce.value = true
      }
    } finally {
      loading.value = false
    }
  }
  const search = () => {
    filtering.value = !!keyword.value.trim()
    pageNum.value = 1
    loadData()
  }
  const resetSearch = () => {
    keyword.value = ''
    filtering.value = false
    pageNum.value = 1
    loadData()
  }
  const onSizeChange = () => {
    pageNum.value = 1
    loadData()
  }
  const onSelectionChange = (rows: any[]) => {
    selectedRows.value = rows
  }
  const showDialog = (type: 'add' | 'edit', row?: any) => {
    const missingChannel = BUILTIN_CHANNELS.find((ch) => !existingChannels.value.has(ch)) ?? ''
    Object.assign(form, {
      id: type === 'edit' ? row.id : undefined,
      channel: type === 'edit' ? row.channel : missingChannel,
      name: type === 'edit' ? row.name : '',
      status: type === 'edit' ? row.status : 0,
      config: type === 'edit' ? row.config || '' : '',
      secret: '',
      remark: type === 'edit' ? row.remark || '' : ''
    })
    dialogVisible.value = true
    nextTick(() => formRef.value?.clearValidate())
  }
  const submit = async () => {
    const valid = await formRef.value?.validate().catch(() => false)
    if (!valid) return
    dialogSaving.value = true
    try {
      await fetchSaveNotifyChannel({ ...form, secret: form.secret || undefined })
      dialogVisible.value = false
      await loadData()
    } catch {
      /* http 拦截器已弹错 */
    } finally {
      dialogSaving.value = false
    }
  }
  const deleteRow = async (row: any) => {
    try {
      await ElMessageBox.confirm(
        t('pages.system.notifyChannel.deleteConfirm', { name: row.name }),
        t('pages.system.notifyChannel.deleteTitle'),
        { type: 'warning' }
      )
    } catch {
      return
    }
    try {
      await fetchRemoveNotifyChannel([row.id])
      await loadData()
    } catch {
      /* http 拦截器已弹错 */
    }
  }
  const deleteSelected = async () => {
    if (!selectedRows.value.length) {
      ElMessage.warning(t('pages.system.notifyChannel.deleteEmpty'))
      return
    }
    try {
      await ElMessageBox.confirm(
        t('pages.system.notifyChannel.deleteBatchConfirm', { count: selectedRows.value.length }),
        t('pages.system.notifyChannel.deleteTitle'),
        { type: 'warning' }
      )
    } catch {
      return
    }
    try {
      await fetchRemoveNotifyChannel(selectedRows.value.map((row) => row.id))
      await loadData()
    } catch {
      /* http 拦截器已弹错 */
    }
  }
  onMounted(loadData)
</script>

<style lang="scss" scoped>
  .nc-body {
    display: flex;
    flex-direction: column;
    height: 100%;
  }

  .nc-table-wrap {
    flex: 1;
    min-height: 0;
  }

  .nc-search {
    width: min(220px, 100%);
  }

  .nc-pager {
    display: flex;
    flex-shrink: 0;
    justify-content: flex-end;
    margin-top: 12px;
  }

  .nc-full {
    width: 100%;
  }
</style>
