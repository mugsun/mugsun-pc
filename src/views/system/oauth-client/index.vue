<!-- OAuth2 客户端管理（开放平台，对接 /system/oauth-client） -->
<template>
  <div class="oauth-client-page art-full-height">
    <ArtSearchBar
      v-model="searchForm"
      :items="searchItems"
      :span="6"
      @search="handleSearch"
      @reset="handleResetSearch"
    />
    <ElCard class="art-table-card">
      <!-- 卡片体为定高裁剪（全局 overflow:hidden），内容须自备内部滚动，防矮视口裁切 -->
      <div class="oauth-body-scroll">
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

        <div class="oauth-table-wrap">
          <ElTable :data="tableData" class="oauth-table" height="100%" v-loading="loading">
            <template #empty>
              <span v-if="!loading">{{ emptyText }}</span>
            </template>
            <ElTableColumn
              type="index"
              :label="$t('table.column.index')"
              width="48"
              :fixed="narrow ? false : 'left'"
            />
            <ElTableColumn
              prop="name"
              :label="$t('pages.system.oauthClient.name')"
              min-width="96"
              :fixed="narrow ? false : 'left'"
              show-overflow-tooltip
            />
            <ElTableColumn
              prop="clientId"
              label="ClientId"
              min-width="112"
              class-name="font-mono-code"
              show-overflow-tooltip
            />
            <ElTableColumn
              prop="clientSecret"
              label="ClientSecret"
              min-width="110"
              class-name="font-mono-code"
              show-overflow-tooltip
            />
            <ElTableColumn :label="$t('pages.system.oauthClient.grantTypes')" min-width="112">
              <template #default="{ row }">
                <!-- 多授权类型时允许折行，避免被右侧固定操作列横切半截标签 -->
                <div class="oauth-grant-tags">
                  <ElTag
                    v-for="g in (row.grantTypes || '').split(',').filter(Boolean)"
                    :key="g"
                    size="small"
                    class="oauth-tag"
                  >
                    {{ grantLabel(g) }}
                  </ElTag>
                </div>
              </template>
            </ElTableColumn>
            <ElTableColumn
              prop="scopes"
              :label="$t('pages.system.oauthClient.scopes')"
              min-width="92"
              class-name="font-mono-code"
              show-overflow-tooltip
            />
            <ElTableColumn
              :label="$t('pages.system.oauthClient.validity')"
              width="96"
              align="right"
              class-name="tabular-nums"
              prop="accessTokenValidity"
            />
            <ElTableColumn :label="$t('pages.system.oauthClient.status')" width="72">
              <template #default="{ row }">
                <ElTag :type="row.status === 1 ? 'success' : 'info'">
                  {{
                    row.status === 1
                      ? $t('pages.system.oauthClient.enabled')
                      : $t('pages.system.oauthClient.disabled')
                  }}
                </ElTag>
              </template>
            </ElTableColumn>
            <ElTableColumn
              :label="$t('pages.system.oauthClient.actions')"
              width="140"
              :fixed="narrow ? false : 'right'"
            >
              <template #default="{ row }">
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
            </ElTableColumn>
          </ElTable>
        </div>

        <div v-if="total > 0" class="oauth-pager">
          <ElPagination
            background
            :layout="narrow ? 'total, prev, pager, next' : 'total, sizes, prev, pager, next'"
            :total="total"
            v-model:page-size="pageSize"
            :page-sizes="[10, 20, 50, 100]"
            :current-page="pageNum"
            @size-change="onSizeChange"
            @current-change="onPage"
          />
        </div>
      </div>
    </ElCard>

    <!-- 新建/编辑 -->
    <ElDialog
      v-model="dialogVisible"
      :title="
        form.id ? $t('pages.system.oauthClient.editTitle') : $t('pages.system.oauthClient.create')
      "
      width="min(560px, 94vw)"
      align-center
      destroy-on-close
      :close-on-click-modal="false"
    >
      <ElForm ref="formRef" :model="form" :rules="rules" label-width="auto">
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
        <ElButton data-gate-ignore="shell" @click="dialogVisible = false">{{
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
            <code class="oauth-code">{{ generated.clientSecret }}</code>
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
  import { computed, ref, reactive, onDeactivated, onBeforeUnmount, onMounted } from 'vue'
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
  const tableData = ref<any[]>([])
  const loading = ref(true)
  const submitting = ref(false)
  const total = ref(0)
  const pageNum = ref(1)
  const pageSize = ref(10)
  const dialogVisible = ref(false)
  const resultVisible = ref(false)
  const generated = ref<Record<string, any>>({})
  const formRef = ref<FormInstance>()

  const form = reactive<Record<string, any>>({
    id: null,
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
  const filtering = ref(false)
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

  const loadData = async (): Promise<void> => {
    loading.value = true
    filtering.value = Boolean(searchForm.value.name)
    try {
      const resp = await fetchOauthClientPage({
        pageNum: pageNum.value,
        pageSize: pageSize.value,
        name: searchForm.value.name || undefined
      })
      tableData.value = resp?.records ?? []
      total.value = resp?.totalRow ?? 0
    } catch {
      /* http 拦截器已弹错 */
    } finally {
      loading.value = false
    }
  }

  const handleSearch = async (): Promise<void> => {
    pageNum.value = 1
    await loadData()
  }

  const handleResetSearch = async (): Promise<void> => {
    searchForm.value = { name: '' }
    pageNum.value = 1
    await loadData()
  }

  const onPage = (p: number): void => {
    pageNum.value = p
    loadData()
  }

  const onSizeChange = (): void => {
    pageNum.value = 1
    loadData()
  }

  onMounted(loadData)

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
    resetForm()
    dialogVisible.value = true
  }

  const showEdit = (row: any): void => {
    Object.assign(form, {
      id: row.id,
      name: row.name,
      redirectUri: row.redirectUri,
      accessTokenValidity: row.accessTokenValidity ?? 7200,
      remark: row.remark
    })
    grantList.value = (row.grantTypes || '').split(',').filter(Boolean)
    scopeList.value = (row.scopes || '').split(',').filter(Boolean)
    dialogVisible.value = true
  }

  const submit = async (): Promise<void> => {
    if (!formRef.value) return
    form.grantTypes = grantList.value.join(',')
    await formRef.value.validate(async (valid) => {
      if (!valid) return
      submitting.value = true
      try {
        const payload = {
          ...form,
          grantTypes: grantList.value.join(','),
          scopes: scopeList.value.join(',')
        }
        const saved = (await fetchSaveOauthClient(payload)) || {}
        dialogVisible.value = false
        // 新建返回明文密钥
        if (!form.id && saved.clientSecret && !saved.clientSecret.includes('*')) {
          generated.value = saved
          resultVisible.value = true
        } else {
          ElMessage.success(t('pages.system.oauthClient.msgSaved'))
        }
        loadData()
      } catch {
        /* http 拦截器已弹错 */
      } finally {
        submitting.value = false
      }
    })
  }

  const resetSecret = (row: any): void => {
    ElMessageBox.confirm(
      t('pages.system.oauthClient.confirmReset', { name: row.name }),
      t('pages.system.oauthClient.resetSecret'),
      {
        confirmButtonText: t('common.confirm'),
        cancelButtonText: t('common.cancel'),
        type: 'warning'
      }
    )
      .then(async () => {
        generated.value = (await fetchResetOauthSecret(row.id)) || {}
        resultVisible.value = true
        loadData()
      })
      .catch(() => {
        /* cancel */
      })
  }

  const toggle = (row: any): void => {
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
          loadData()
        })
        .catch(() => {
          /* cancel */
        })
    } else {
      fetchEnableOauthClient(row.id)
        .then(() => {
          ElMessage.success(t('pages.system.oauthClient.msgEnabled'))
          loadData()
        })
        .catch(() => {})
    }
  }

  const remove = (row: any): void => {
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
        loadData()
      })
      .catch(() => {
        /* cancel */
      })
  }

  const onMoreCommand = (command: string, row: any): void => {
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

  .oauth-pager {
    display: flex;
    flex-shrink: 0;
    justify-content: flex-end;
    margin-top: 12px;
  }

  .oauth-tag {
    margin-right: 6px;
    margin-bottom: 2px;
  }

  .oauth-grant-tags {
    display: flex;
    flex-wrap: wrap;
    gap: 2px 0;
    align-items: center;
    line-height: 1.6;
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
