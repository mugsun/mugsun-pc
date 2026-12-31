<!-- 通知渠道：按名称查找，内置站内信、邮件、短信不能删 -->
<template>
  <div class="notify-channel-page art-full-height">
    <ElCard class="art-table-card">
      <div class="nc-body">
        <ArtTableHeader
          v-model:columns="columnChecks"
          :loading="loading"
          layout="refresh,size,fullscreen,columns,settings"
          @refresh="refreshData"
        >
          <template #left>
            <div class="art-page-toolbar">
              <div class="art-page-toolbar__left">
                <ElInput
                  type="search"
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
          </template>
        </ArtTableHeader>
        <section v-if="target" class="channel-feedback" data-test="channel-feedback">
          <div role="status" class="test-result">
            <strong>{{ target.name }}</strong>
            <span v-if="testing">{{ t('c6DashAuth.notify.testing') }}</span>
            <template v-else-if="feedback">
              <ElTag :type="feedback.connected ? 'success' : 'danger'" size="small">
                {{
                  feedback.connected
                    ? t('c6DashAuth.notify.reachable')
                    : t('c6DashAuth.notify.failed')
                }}
              </ElTag>
              <span v-if="feedback.disabled">{{ t('c6DashAuth.notify.disabled') }}</span>
              <span>{{ t('c6DashAuth.notify.elapsed', { ms: feedback.durationMs }) }}</span>
              <span v-if="feedback.code !== null">{{
                t('c6DashAuth.notify.code', { code: feedback.code })
              }}</span>
              <span v-if="feedback.reason">{{ t('c6DashAuth.failure.' + feedback.reason) }}</span>
              <time :datetime="new Date(feedback.testedAt).toISOString()">
                {{ new Date(feedback.testedAt).toLocaleString(locale) }}
              </time>
            </template>
          </div>
          <div class="test-actions">
            <span>{{ t('c6DashAuth.notify.scope') }}</span>
            <ElButton
              data-gate-action="query"
              size="small"
              :disabled="testing"
              @click="testChannel(target)"
            >
              <ArtSvgIcon icon="ri:refresh-line" class="btn-icon" aria-hidden="true" />
              {{ t('c6DashAuth.notify.retest') }}
            </ElButton>
            <ElButton data-gate-action="query" size="small" @click="closeTest">
              <ArtSvgIcon icon="ri:close-line" class="btn-icon" aria-hidden="true" />
              {{ t('c6DashAuth.notify.close') }}
            </ElButton>
          </div>
        </section>
        <div class="nc-table-wrap">
          <ArtTable
            :data="tableData as CrudRow[]"
            :loading="loading"
            :columns="columns"
            :show-table-header="false"
            :pagination="paginationMobile"
            :pagination-options="
              paginationMobile.small ? { layout: 'prev, pager, next', pagerCount: 5 } : {}
            "
            :empty-text="emptyText"
            :has-active-filters="filtering"
            @reset-filters="resetSearch"
            :error-message="error?.message"
            @retry="refreshData"
            @pagination:size-change="handleSizeChange"
            @pagination:current-change="handleCurrentChange"
            @selection-change="handleSelectionChange"
          >
            <template #channel="{ row }">
              <ElTag :type="channelTagType(row.channel)" size="small">
                {{ channelLabel(row.channel) }}
              </ElTag>
            </template>
            <template #status="{ row }">
              <ElTag :type="row.status === 1 ? 'success' : 'info'">
                {{
                  row.status === 1
                    ? $t('pages.system.notifyChannel.statusOn')
                    : $t('pages.system.notifyChannel.statusOff')
                }}
              </ElTag>
            </template>
            <template #operation="{ row }">
              <ElButton
                data-gate-action="query"
                link
                type="primary"
                :loading="testing && target?.id === row.id"
                :disabled="row.id == null"
                :title="t('c6DashAuth.notify.scope')"
                @click="testChannel({ id: row.id, name: row.name || channelLabel(row.channel) })"
              >
                <ArtSvgIcon icon="ri:time-line" class="btn-icon" aria-hidden="true" />
                {{ t('c6DashAuth.notify.test') }}
              </ElButton>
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
          </ArtTable>
        </div>
      </div>
    </ElCard>
    <ElDialog
      v-model="dialogVisible"
      :before-close="beforeClose"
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
        <ElButton data-gate-ignore="shell" @click="handleCancel">{{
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
  import { useChannelTest } from './useChannelTest'
  import { useFormDirtyGuard } from '@/hooks/core/useFormDirtyGuard'
  import { useCrud, type CrudRow } from '@/hooks/core/useCrud'
  import ArtTable from '@/components/core/tables/art-table/index.vue'
  import ArtTableHeader from '@/components/core/tables/art-table-header/index.vue'
  import { computed, nextTick, reactive, ref, watch } from 'vue'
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

  const { t, locale } = useI18n()
  const { target, testing, feedback, test: testChannel, close: closeTest } = useChannelTest()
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
  const loadedOnce = ref(false)
  const existingChannels = ref<Set<string>>(new Set())
  const keyword = ref('')
  const dialogVisible = ref(false)
  const dialogSaving = ref(false)
  const formRef = ref<FormInstance>()
  type Row = NonNullable<Awaited<ReturnType<typeof fetchNotifyChannelPage>>['records']>[number]
  const form = reactive({
    id: undefined as Row['id'] | undefined,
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
  const rules = computed<FormRules>(() => ({
    channel: [
      { required: true, message: t('pages.system.notifyChannel.ruleChannel'), trigger: 'change' }
    ],
    name: [{ required: true, message: t('pages.system.notifyChannel.ruleName'), trigger: 'blur' }],
    status: [
      { required: true, message: t('pages.system.notifyChannel.ruleStatus'), trigger: 'change' }
    ]
  }))

  const {
    data: tableData,
    loading: tableLoading,
    error,
    columns: allColumns,
    columnChecks,
    refreshData,
    paginationMobile,
    handleSizeChange,
    handleCurrentChange,
    searchParams,
    replaceSearchParams,
    resetSearchParams,
    fetchData,
    refreshRemove,
    refreshCreate,
    refreshUpdate,
    selectedRows,
    handleSelectionChange,
    pagination
  } = useCrud({
    listApi: async ({
      pageNum,
      pageSize,
      name
    }: {
      pageNum: number
      pageSize: number
      name?: string
    }) => {
      const page = await fetchNotifyChannelPage({ pageNum, pageSize, name })
      return { pageNumber: pageNum, ...page }
    },
    apiParams: { pageNum: 1, pageSize: 10 },
    urlSync: true,
    persistKey: 'sys:notify-channel',
    shortcuts: true,
    columnsFactory: () => [
      { type: 'selection', width: 48, fixed: narrow.value ? false : 'left', selectable: canSelect },
      {
        prop: 'channel',
        label: t('pages.system.notifyChannel.colChannel'),
        width: 124,
        fixed: narrow.value ? false : 'left',
        useSlot: true
      },
      {
        prop: 'name',
        label: t('pages.system.notifyChannel.colName'),
        minWidth: 160,
        showOverflowTooltip: true
      },
      {
        prop: 'status',
        label: t('pages.system.notifyChannel.colStatus'),
        width: 100,
        useSlot: true
      },
      {
        prop: 'operation',
        label: t('pages.system.notifyChannel.colOperation'),
        width: locale.value === 'en' ? 282 : 252,
        fixed: narrow.value ? false : 'right',
        useSlot: true
      }
    ]
  })

  // 首次挂载前也显示骨架，避免闪现空状态。
  const loading = ref(true)
  watch(
    tableLoading,
    (pending) => {
      loading.value = pending
    },
    { flush: 'sync' }
  )

  const filtering = computed(() => !!searchParams.name)
  watch(
    () => [searchParams.name] as const,
    ([queryName]) => {
      keyword.value = queryName ?? ''
    },
    { immediate: true }
  )
  function search() {
    replaceSearchParams({ name: keyword.value.trim() || undefined })
    return fetchData()
  }
  function resetSearch() {
    keyword.value = ''
    return resetSearchParams()
  }

  const hasDeletableRows = computed(() => tableData.value.some((row) => canSelect(row as CrudRow)))
  const columns = computed(() =>
    allColumns?.value.filter(
      (col: { type?: string }) => col.type !== 'selection' || hasDeletableRows.value
    )
  )
  watch(tableData, (rows) => {
    closeTest()
    if (
      !error.value &&
      !filtering.value &&
      pagination.current === 1 &&
      pagination.total <= pagination.size
    ) {
      existingChannels.value = new Set(
        (rows as CrudRow[]).map((row) => String(row.channel || '')).filter(Boolean)
      )
      loadedOnce.value = true
    }
  })

  const { markClean, beforeClose } = useFormDirtyGuard(() => form, {
    enabled: dialogVisible,
    watchRouteLeave: true
  })
  const handleCancel = () =>
    beforeClose(() => {
      dialogVisible.value = false
    })

  const showDialog = (...[type, row]: ['add'] | ['edit', Row]) => {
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
    markClean()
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
      await (!form.id ? refreshCreate() : refreshUpdate())
    } catch {
      /* http 拦截器已弹错 */
    } finally {
      dialogSaving.value = false
    }
  }
  const deleteRow = async (row: Row) => {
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
      await refreshRemove()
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
      await fetchRemoveNotifyChannel(selectedRows.value.map((row) => row.id as string | number))
      await refreshRemove()
    } catch {
      /* http 拦截器已弹错 */
    }
  }
</script>

<style lang="scss" scoped>
  .nc-body {
    display: flex;
    flex-direction: column;
    height: 100%;
  }

  .channel-feedback {
    flex-shrink: 0;
    max-height: 40%;
    padding: 12px 16px;
    margin: 8px 0;
    overflow-y: auto;
    font-size: 13px;
    color: var(--el-text-color-regular);
    overflow-wrap: anywhere;
    background: var(--art-surface-subtle);
    border: 1px solid var(--el-border-color);
    border-radius: var(--art-radius-md);

    .test-result,
    .test-actions {
      display: flex;
      flex-wrap: wrap;
      gap: 8px 16px;
      align-items: center;
      font-variant-numeric: tabular-nums;
    }

    .test-actions {
      margin-top: 8px;

      span {
        margin-inline-end: auto;
      }

      .el-button {
        margin: 0;
      }
    }
  }

  .nc-table-wrap {
    flex: 1;
    min-height: 0;
  }

  .nc-search {
    width: min(220px, 100%);
  }

  .nc-full {
    width: 100%;
  }
</style>
