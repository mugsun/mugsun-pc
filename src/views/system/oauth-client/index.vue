<!-- OAuth2 客户端管理（开放平台，对接 /system/oauth-client） -->
<template>
  <div class="oauth-client-page art-full-height">
    <ArtSearchBar
      v-model="searchForm"
      :items="searchItems"
      :span="6"
      @search="search"
      @reset="resetSearch"
    />
    <ElCard class="art-table-card">
      <!-- 卡片体为定高裁剪（全局 overflow:hidden），内容须自备内部滚动，防矮视口裁切 -->
      <div class="oauth-body-scroll">
        <ArtTableHeader
          v-model:columns="columnChecks"
          :loading="loading"
          layout="refresh,size,fullscreen,columns,settings"
          @refresh="refreshData"
        >
          <template #left>
            <div class="oauth-toolbar">
              <ElButton
                data-gate-action="create"
                v-perm="'sys:oauth:manage'"
                type="primary"
                @click="showCreate"
                ><ArtSvgIcon icon="ri:add-line" class="btn-icon" />{{
                  $t('pages.system.oauthClient.create')
                }}</ElButton
              >
            </div>
          </template>
        </ArtTableHeader>

        <div class="oauth-table-wrap">
          <ArtTable
            :data="tableData as CrudRow[]"
            :loading="loading"
            :columns="columns"
            class="oauth-table"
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
          >
            <template #clientSecret="{ row }">
              {{ row.clientSecret ? '••••••••' : '—' }}
            </template>
            <template #grantTypes="{ row }">
              <OAuthTokenTags :value="row.grantTypes" kind="grant" :label="grantLabel" :limit="1" />
            </template>
            <template #scopes="{ row }">
              <OAuthTokenTags :value="row.scopes" kind="scope" :limit="1" />
            </template>
            <template #status="{ row }">
              <ElTag :type="row.status === 1 ? 'success' : 'info'">
                {{
                  row.status === 1
                    ? $t('pages.system.oauthClient.enabled')
                    : $t('pages.system.oauthClient.disabled')
                }}
              </ElTag>
            </template>
            <template #operation="{ row }">
              <div class="oauth-op-actions">
                <ElButton
                  data-gate-action="edit"
                  v-perm="'sys:oauth:manage'"
                  link
                  type="primary"
                  @click="showEdit(row)"
                  ><ArtSvgIcon icon="ri:edit-line" class="btn-icon" />{{
                    $t('pages.system.oauthClient.edit')
                  }}</ElButton
                >
                <ElDropdown
                  v-perm="'sys:oauth:manage'"
                  trigger="click"
                  class="oauth-more"
                  @command="(c: string) => onMoreCommand(c, row)"
                >
                  <ElButton data-gate-ignore="shell" link type="info">
                    {{ $t('pages.system.oauthClient.more') }}
                    <ElIcon class="oauth-more-icon"><ArrowDown /></ElIcon>
                  </ElButton>
                  <template #dropdown>
                    <ElDropdownMenu>
                      <ElDropdownItem command="resetSecret">{{
                        $t('pages.system.oauthClient.resetSecret')
                      }}</ElDropdownItem>
                      <ElDropdownItem command="toggle">
                        {{
                          row.status === 1
                            ? $t('pages.system.oauthClient.disabled')
                            : $t('pages.system.oauthClient.enabled')
                        }}
                      </ElDropdownItem>
                      <ElDropdownItem command="remove" divided>{{
                        $t('pages.system.oauthClient.delete')
                      }}</ElDropdownItem>
                    </ElDropdownMenu>
                  </template>
                </ElDropdown>
              </div>
            </template>
          </ArtTable>
        </div>
      </div>
    </ElCard>

    <!-- 新建/编辑 -->
    <ElDialog
      v-model="dialogVisible"
      :before-close="beforeClose"
      :show-close="!submitting"
      :close-on-press-escape="!submitting"
      :title="
        form.id ? $t('pages.system.oauthClient.editTitle') : $t('pages.system.oauthClient.create')
      "
      width="min(560px, 94vw)"
      align-center
      destroy-on-close
      :close-on-click-modal="false"
    >
      <ElForm ref="formRef" :model="form" :rules="rules" :disabled="submitting" label-width="auto">
        <ElFormItem :label="$t('pages.system.oauthClient.name')" prop="name">
          <ElInput
            v-model="form.name"
            :placeholder="$t('pages.system.oauthClient.namePlaceholder')"
          />
        </ElFormItem>
        <ElFormItem :label="$t('pages.system.oauthClient.grantTypes')" prop="grantTypes">
          <ElCheckboxGroup v-model="grantList">
            <ElCheckbox value="client_credentials">{{
              $t('pages.system.oauthClient.grantClientCredentials')
            }}</ElCheckbox>
            <ElCheckbox value="authorization_code">{{
              $t('pages.system.oauthClient.grantAuthorizationCode')
            }}</ElCheckbox>
          </ElCheckboxGroup>
        </ElFormItem>
        <ElFormItem :label="$t('pages.system.oauthClient.scopes')">
          <ElSelect
            v-model="scopeList"
            multiple
            filterable
            allow-create
            style="width: 100%"
            :placeholder="$t('pages.system.oauthClient.scopePlaceholder')"
          >
            <ElOption v-for="s in scopeOptions" :key="s" :label="s" :value="s" />
          </ElSelect>
        </ElFormItem>
        <ElFormItem :label="$t('pages.system.oauthClient.redirectUri')">
          <ElInput
            v-model="form.redirectUri"
            :placeholder="$t('pages.system.oauthClient.redirectUriPlaceholder')"
          />
        </ElFormItem>
        <ElFormItem :label="$t('pages.system.oauthClient.validityLabel')">
          <div class="oauth-validity-row">
            <ElInputNumber
              v-model="form.accessTokenValidity"
              :min="60"
              :step="60"
              controls-position="right"
              class="oauth-validity-input"
            />
            <span class="oauth-hint">{{ $t('pages.system.oauthClient.secondUnit') }}</span>
          </div>
        </ElFormItem>
        <ElFormItem :label="$t('pages.system.oauthClient.remarkPlaceholder')">
          <ElInput
            v-model="form.remark"
            type="textarea"
            :placeholder="$t('pages.system.oauthClient.remarkPlaceholder')"
          />
        </ElFormItem>
      </ElForm>
      <template #footer>
        <ElButton data-gate-ignore="shell" :disabled="submitting" @click="handleCancel">{{
          $t('common.cancel')
        }}</ElButton>
        <ElButton data-gate-action="edit" type="primary" :loading="submitting" @click="submit">{{
          $t('pages.system.oauthClient.save')
        }}</ElButton>
      </template>
    </ElDialog>

    <!-- 密钥结果（仅此一次） -->
    <ElDialog
      v-model="resultVisible"
      :title="$t('pages.system.oauthClient.secretTitle')"
      width="min(600px, 94vw)"
      align-center
      destroy-on-close
      :close-on-click-modal="false"
    >
      <ElAlert type="warning" :closable="false" :title="$t('pages.system.oauthClient.secretTip')" />
      <ElDescriptions :column="1" border label-width="108px" class="oauth-result">
        <ElDescriptionsItem label="ClientId">
          <div class="oauth-copy-row">
            <code class="oauth-code">{{ generated.clientId }}</code>
            <ElButton
              data-gate-ignore="shell"
              link
              type="primary"
              size="small"
              class="oauth-copy-link"
              @click="copyValue(generated.clientId)"
              ><ArtSvgIcon icon="ri:file-copy-line" class="btn-icon" />{{
                $t('common.copy')
              }}</ElButton
            >
          </div>
        </ElDescriptionsItem>
        <ElDescriptionsItem label="ClientSecret">
          <div class="oauth-copy-row">
            <code class="oauth-code">{{ revealed ? generated.clientSecret : '••••••••' }}</code>
            <ElButton
              data-gate-action="toggle"
              link
              type="primary"
              size="small"
              :aria-pressed="revealed"
              @click="toggleReveal"
            >
              {{ t(revealed ? 'c5OpsNotify.oauth.hide' : 'c5OpsNotify.oauth.show') }}
            </ElButton>
            <ElButton
              data-gate-ignore="shell"
              link
              type="primary"
              size="small"
              class="oauth-copy-link"
              @click="copyValue(generated.clientSecret)"
              ><ArtSvgIcon icon="ri:file-copy-line" class="btn-icon" />{{
                $t('common.copy')
              }}</ElButton
            >
          </div>
        </ElDescriptionsItem>
        <ElDescriptionsItem :label="t('pages.system.oauthClient.grantTypes')">
          <OAuthTokenTags :value="resultGrants" kind="grant" :label="grantLabel" :limit="3" />
        </ElDescriptionsItem>
        <ElDescriptionsItem :label="t('pages.system.oauthClient.scopes')">
          <OAuthTokenTags :value="resultScopes" kind="scope" :limit="3" />
        </ElDescriptionsItem>
      </ElDescriptions>
      <template #footer>
        <ElButton data-gate-action="edit" type="primary" @click="resultVisible = false">{{
          $t('pages.system.oauthClient.saved')
        }}</ElButton>
      </template>
    </ElDialog>
  </div>
</template>

<script setup lang="ts">
  import OAuthTokenTags from './OAuthTokenTags.vue'
  import { parseOAuthTokens } from './oauthHelpers'
  import type { ColumnOption } from '@/types/component'
  import { useCredentialSession } from '@/hooks/core/useCredentialSession'
  import { useFormDirtyGuard } from '@/hooks/core/useFormDirtyGuard'
  import { useCrud, type CrudRow } from '@/hooks/core/useCrud'
  import ArtTable from '@/components/core/tables/art-table/index.vue'
  import ArtTableHeader from '@/components/core/tables/art-table-header/index.vue'
  import { computed, ref, reactive, onDeactivated, onBeforeUnmount, watch } from 'vue'
  import { useClipboard, useWindowSize } from '@vueuse/core'
  import { useI18n } from 'vue-i18n'
  import { onBeforeRouteLeave } from 'vue-router'
  import type { FormInstance, FormRules } from 'element-plus'
  import { ElMessage, ElMessageBox } from 'element-plus'
  import ArtSearchBar from '@/components/core/forms/art-search-bar/index.vue'
  import { ArrowDown } from '@element-plus/icons-vue'
  import {
    fetchOauthClientPage,
    fetchSaveOauthClient,
    fetchResetOauthSecret,
    fetchEnableOauthClient,
    fetchDisableOauthClient,
    fetchRemoveOauthClient
  } from '@/api/oauth'

  defineOptions({ name: 'OauthClient' })

  const { t } = useI18n()
  const { copy } = useClipboard({ legacy: true })
  const { width: viewportWidth } = useWindowSize()
  const narrow = computed(() => viewportWidth.value <= 768)

  const copyValue = async (val?: string): Promise<void> => {
    if (!val) return
    try {
      await copy(val)
      ElMessage.success(t('common.copied'))
    } catch {
      ElMessage.warning(t('common.copyFailed'))
    }
  }

  const scopeOptions = ['user:read', 'user:write']
  const { submitting, dialogVisible, resultVisible, openEditor, closeEditor, run } =
    useCredentialSession()
  type OAuthRow = {
    id: string | number
    name: string
    clientId?: string
    grantTypes?: string
    scopes?: string
    status?: number
    accessTokenValidity?: number
    redirectUri?: string
    remark?: string
  }
  const generated = ref<{ clientId?: string; clientSecret?: string }>({})
  // 只在一次性结果窗口打开期间保留返回值，关闭或离开页面立即清空。
  const resultGrants = ref('')
  const resultScopes = ref('')
  const revealed = ref(false)
  function toggleReveal() {
    revealed.value = !revealed.value
  }

  watch(
    resultVisible,
    (visible) => {
      if (!visible) {
        generated.value = {}
        resultGrants.value = ''
        resultScopes.value = ''
        revealed.value = false
      }
    },
    { flush: 'sync' }
  )
  const formRef = ref<FormInstance>()

  const form = reactive({
    id: undefined as string | number | undefined,
    name: '',
    grantTypes: '',
    scopes: '',
    redirectUri: '',
    accessTokenValidity: 7200,
    remark: ''
  })
  const grantList = ref<string[]>([])
  const scopeList = ref<string[]>([])

  const rules = computed<FormRules>(() => ({
    name: [
      { required: true, message: t('pages.system.oauthClient.namePlaceholder'), trigger: 'blur' }
    ],
    grantTypes: [
      {
        validator: (_r, _v, cb) =>
          grantList.value.length
            ? cb()
            : cb(new Error(t('pages.system.oauthClient.grantRequired'))),
        trigger: 'change'
      }
    ]
  }))

  const grantLabel = (g: string): string =>
    g === 'client_credentials'
      ? t('pages.system.oauthClient.grantClientCredentials')
      : g === 'authorization_code'
        ? t('pages.system.oauthClient.grantAuthorizationCode')
        : g

  const searchForm = ref({ name: '' })
  const searchItems = computed(() => [
    {
      key: 'name',
      label: t('pages.system.oauthClient.name'),
      type: 'input',
      props: { placeholder: t('pages.system.oauthClient.namePlaceholder'), clearable: true }
    }
  ])
  const emptyText = computed(() =>
    filtering.value
      ? t('pages.system.oauthClient.emptySearch')
      : t('pages.system.oauthClient.empty')
  )

  const columnsFactory = (): ColumnOption[] => [
    {
      type: 'index',
      label: t('table.column.index'),
      width: 48,
      fixed: narrow.value ? false : 'left'
    },
    {
      prop: 'name',
      label: t('pages.system.oauthClient.name'),
      minWidth: 96,
      fixed: narrow.value ? false : 'left',
      showOverflowTooltip: true
    },
    {
      prop: 'clientId',
      label: 'ClientId',
      minWidth: 112,
      className: 'font-mono-code',
      showOverflowTooltip: true
    },
    {
      prop: 'clientSecret',
      label: 'ClientSecret',
      minWidth: 110,
      className: 'font-mono-code',
      useSlot: true
    },
    {
      prop: 'grantTypes',
      label: t('pages.system.oauthClient.grantTypes'),
      minWidth: 128,
      useSlot: true
    },
    {
      prop: 'scopes',
      label: t('pages.system.oauthClient.scopes'),
      minWidth: 116,
      className: 'font-mono-code',
      useSlot: true
    },
    {
      label: t('pages.system.oauthClient.validity'),
      width: 96,
      align: 'right',
      className: 'tabular-nums',
      prop: 'accessTokenValidity'
    },
    { prop: 'status', label: t('pages.system.oauthClient.status'), width: 72, useSlot: true },
    {
      prop: 'operation',
      label: t('pages.system.oauthClient.actions'),
      width: 140,
      fixed: narrow.value ? false : 'right',
      useSlot: true
    }
  ]

  const {
    data: tableData,
    loading,
    error,
    columns,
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
    refreshUpdate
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
      const page = await fetchOauthClientPage({ pageNum, pageSize, name })
      return { pageNumber: pageNum, ...page }
    },
    apiParams: { pageNum: 1, pageSize: 10 },
    urlSync: true,
    persistKey: 'sys-oauth-client',
    shortcuts: true,
    columnsFactory
  })

  const filtering = computed(() => !!searchParams.name)
  watch(
    () => [searchParams.name] as const,
    ([queryName]) => {
      searchForm.value.name = queryName ?? ''
    },
    { immediate: true }
  )
  function search() {
    replaceSearchParams({ name: searchForm.value.name || undefined })
    return fetchData()
  }
  function resetSearch() {
    searchForm.value.name = ''
    return resetSearchParams()
  }

  const { markClean, confirmDiscard } = useFormDirtyGuard(
    () => ({ ...form, grantTypes: grantList.value, scopes: scopeList.value }),
    {
      enabled: dialogVisible,
      watchRouteLeave: true
    }
  )
  const beforeClose = (done: () => void) => closeEditor(confirmDiscard, done)
  const handleCancel = () =>
    beforeClose(() => {
      dialogVisible.value = false
    })

  const resetForm = (): void => {
    Object.assign(form, {
      id: null,
      name: '',
      grantTypes: '',
      scopes: '',
      redirectUri: '',
      accessTokenValidity: 7200,
      remark: ''
    })
    grantList.value = ['client_credentials']
    scopeList.value = ['user:read']
  }

  const showCreate = (): void => {
    if (!openEditor()) return
    resetForm()
    markClean()
    dialogVisible.value = true
  }

  const showEdit = (row: OAuthRow): void => {
    if (!openEditor()) return
    Object.assign(form, {
      id: row.id,
      name: row.name,
      redirectUri: row.redirectUri,
      accessTokenValidity: row.accessTokenValidity ?? 7200,
      remark: row.remark
    })
    grantList.value = parseOAuthTokens(row.grantTypes, 'grant').all
    scopeList.value = parseOAuthTokens(row.scopes, 'scope').all
    markClean()
    dialogVisible.value = true
  }

  const submit = async (): Promise<void> => {
    const editor = formRef.value
    if (!editor || !dialogVisible.value) return
    const creating = form.id == null
    const payload = {
      ...form,
      grantTypes: grantList.value.join(','),
      scopes: scopeList.value.join(',')
    }
    await run(async (current) => {
      if (!(await editor.validate()) || !current()) return
      const saved = (await fetchSaveOauthClient(payload)) || {}
      if (!current()) return
      dialogVisible.value = false
      if (creating && saved.clientSecret && !saved.clientSecret.includes('*')) {
        resultGrants.value = payload.grantTypes
        resultScopes.value = payload.scopes
        generated.value = saved
        resultVisible.value = true
      } else {
        ElMessage.success(t('pages.system.oauthClient.msgSaved'))
      }
      void (creating ? refreshCreate() : refreshUpdate())
    })
  }

  const resetSecret = async (row: OAuthRow): Promise<void> => {
    if (dialogVisible.value) return
    const { id, name } = row
    await run(async (current) => {
      try {
        await ElMessageBox.confirm(
          t('c5OpsNotify.oauth.confirmReset', { name, clientId: row.clientId || '—' }),
          t('pages.system.oauthClient.resetSecret'),
          {
            confirmButtonText: t('common.confirm'),
            cancelButtonText: t('common.cancel'),
            type: 'warning'
          }
        )
      } catch {
        return
      }
      if (!current()) return
      const saved = await fetchResetOauthSecret(id)
      if (!current()) return
      resultGrants.value = row.grantTypes ?? ''
      resultScopes.value = row.scopes ?? ''
      generated.value = saved || {}
      resultVisible.value = true
      void refreshData()
    })
  }

  const toggle = (row: OAuthRow): void => {
    // 停用会使该客户端令牌立即失效，需二次确认；启用无风险直接执行
    if (row.status === 1) {
      ElMessageBox.confirm(
        t('pages.system.oauthClient.confirmDisable', { name: row.name }),
        t('pages.system.oauthClient.disableTitle'),
        {
          confirmButtonText: t('common.confirm'),
          cancelButtonText: t('common.cancel'),
          type: 'warning'
        }
      )
        .then(async () => {
          await fetchDisableOauthClient(row.id)
          ElMessage.success(t('pages.system.oauthClient.msgDisabled'))
          refreshData()
        })
        .catch(() => {
          /* cancel */
        })
    } else {
      fetchEnableOauthClient(row.id)
        .then(() => {
          ElMessage.success(t('pages.system.oauthClient.msgEnabled'))
          refreshData()
        })
        .catch(() => {})
    }
  }

  const remove = (row: OAuthRow): void => {
    ElMessageBox.confirm(
      t('pages.system.oauthClient.confirmDelete', { name: row.name }),
      t('pages.system.oauthClient.deleteTitle'),
      {
        confirmButtonText: t('common.confirm'),
        cancelButtonText: t('common.cancel'),
        type: 'warning'
      }
    )
      .then(async () => {
        await fetchRemoveOauthClient(row.id)
        ElMessage.success(t('pages.system.oauthClient.msgDeleted'))
        await refreshRemove()
      })
      .catch(() => {
        /* cancel */
      })
  }

  const onMoreCommand = (command: string, row: OAuthRow): void => {
    if (command === 'resetSecret') resetSecret(row)
    else if (command === 'toggle') toggle(row)
    else if (command === 'remove') remove(row)
  }

  const closeOverlays = (): void => {
    dialogVisible.value = false
    resultVisible.value = false
    ElMessageBox.close()
  }

  onDeactivated(closeOverlays)

  onBeforeRouteLeave(() => {
    closeOverlays()
  })

  onBeforeUnmount(closeOverlays)
</script>

<style scoped>
  /* 卡片体为定高裁剪（全局 overflow:hidden），纵向 flex + 表格壳 flex:1 占满剩余空间 */
  .oauth-body-scroll {
    display: flex;
    flex-direction: column;
    height: 100%;
    min-height: 0;
  }

  .oauth-toolbar {
    flex-shrink: 0;
    margin-bottom: 12px;
  }

  .oauth-table-wrap {
    flex: 1;
    min-height: 0;
  }

  .oauth-table :deep(.el-table__header .cell) {
    white-space: nowrap;
  }

  .oauth-table :deep(.el-table__cell .cell) {
    padding: 0 8px;
  }

  .oauth-op-actions {
    display: inline-flex;
    gap: 4px;
    align-items: center;
    white-space: nowrap;
  }

  .oauth-op-actions :deep(.el-button + .el-button) {
    margin-left: 0;
  }

  .oauth-more {
    margin-left: 4px;
    vertical-align: middle;
  }

  .oauth-more-icon {
    margin-left: 2px;
  }

  .oauth-result {
    margin-top: 14px;

    /* 密钥为无空格长串，允许折行防撑破弹窗 */
    :deep(.el-descriptions__content) {
      word-break: break-all;
    }
  }

  .oauth-copy-row {
    display: flex;
    gap: 8px;
    align-items: center;
    justify-content: space-between;
  }

  .oauth-code {
    font-family: var(--art-font-mono);
    font-size: 12px;
    word-break: break-all;
  }

  .oauth-copy-link {
    flex-shrink: 0;
    color: var(--art-primary-text, var(--el-color-primary));
  }

  .oauth-validity-row {
    display: flex;
    gap: 8px;
    align-items: center;
    width: 100%;
  }

  .oauth-validity-input {
    flex: 1;
    width: 100%;
  }

  .oauth-hint {
    flex-shrink: 0;
    color: var(--el-text-color-secondary);
    white-space: nowrap;
  }
</style>
