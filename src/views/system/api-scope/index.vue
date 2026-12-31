<template>
  <div class="api-scope-page art-full-height">
    <ArtSearchBar
      v-model="searchForm"
      :items="searchItems"
      :span="6"
      :button-left-limit="0"
      @search="handleSearch"
      @reset="resetSearch"
    />
    <ElCard class="art-table-card">
      <ArtTableHeader
        :loading="loading"
        layout="refresh,size,fullscreen,settings"
        class="as-header"
        @refresh="load"
      >
        <template #left>
          <ElButton
            data-gate-action="edit"
            v-perm="'sys:api-scope:save'"
            type="primary"
            @click="openEdit()"
            ><ArtSvgIcon icon="ri:add-line" class="btn-icon" />{{
              $t('pages.system.apiScope.add')
            }}</ElButton
          >
        </template>
      </ArtTableHeader>
      <div class="as-table-scroll">
        <ElTable
          v-loading="loading"
          :data="rows"
          height="100%"
          :border="isBorder"
          :stripe="isZebra"
          :size="tableSize"
          :header-cell-style="headerCellStyle"
        >
          <ElTableColumn
            type="index"
            width="56"
            :fixed="narrow ? false : 'left'"
            :label="$t('table.column.index')"
          />
          <ElTableColumn
            prop="scopeName"
            :label="$t('pages.system.apiScope.name')"
            min-width="132"
            :fixed="narrow ? false : 'left'"
            show-overflow-tooltip
          />
          <ElTableColumn
            prop="resourceCode"
            :label="$t('pages.system.apiScope.code')"
            min-width="128"
            class-name="font-mono-code"
            show-overflow-tooltip
          />
          <ElTableColumn
            prop="scopePath"
            :label="$t('pages.system.apiScope.path')"
            min-width="160"
            class-name="font-mono-code"
            show-overflow-tooltip
          />
          <ElTableColumn :label="$t('pages.system.apiScope.scopeType')" width="92">
            <template #default="{ row }">{{
              row.scopeType === 2
                ? $t('pages.system.apiScope.typeBiz')
                : $t('pages.system.apiScope.typeSystem')
            }}</template>
          </ElTableColumn>
          <ElTableColumn :label="$t('pages.system.apiScope.status')" width="76" align="center">
            <template #default="{ row }">
              <ElTag :type="row.status === 1 ? 'success' : 'info'" size="small">
                {{
                  row.status === 1
                    ? $t('pages.system.apiScope.enabled')
                    : $t('pages.system.apiScope.disabled')
                }}
              </ElTag>
            </template>
          </ElTableColumn>
          <ElTableColumn
            :label="$t('pages.system.apiScope.granted')"
            width="76"
            align="right"
            class-name="tabular-nums"
          >
            <template #default="{ row }">{{ row.grantCount || 0 }}</template>
          </ElTableColumn>
          <ElTableColumn
            :label="$t('table.column.operation')"
            width="220"
            :fixed="narrow ? false : 'right'"
          >
            <template #default="{ row }">
              <ElButton
                data-gate-action="edit"
                v-perm="'sys:api-scope:grant'"
                link
                type="primary"
                @click="openGrant(row)"
                ><ArtSvgIcon icon="ri:shield-keyhole-line" class="btn-icon" />{{
                  $t('pages.system.apiScope.grant')
                }}</ElButton
              >
              <ElButton
                data-gate-action="edit"
                v-perm="'sys:api-scope:save'"
                link
                type="primary"
                @click="openEdit(row)"
                ><ArtSvgIcon icon="ri:edit-line" class="btn-icon" />{{
                  $t('common.edit')
                }}</ElButton
              >
              <ElButton
                data-gate-action="delete"
                v-perm="'sys:api-scope:remove'"
                link
                type="danger"
                @click="removeRow(row)"
                ><ArtSvgIcon icon="ri:delete-bin-line" class="btn-icon" />{{
                  $t('pages.system.apiScope.delete')
                }}</ElButton
              >
            </template>
          </ElTableColumn>
          <template #empty>
            <span v-if="!loading">{{ $t('pages.system.apiScope.empty') }}</span>
          </template>
        </ElTable>
      </div>
      <div class="as-pager">
        <ElPagination
          v-model:current-page="pageNum"
          v-model:page-size="pageSize"
          :page-sizes="[10, 20, 50, 100]"
          :total="total"
          :layout="narrow ? 'total, prev, pager, next' : 'total, sizes, prev, pager, next'"
          background
          @size-change="onSizeChange"
          @current-change="load"
        />
      </div>
    </ElCard>

    <ElDialog
      v-model="editVisible"
      :title="form.id ? $t('pages.system.apiScope.edit') : $t('pages.system.apiScope.add')"
      width="min(520px, 94vw)"
      align-center
      destroy-on-close
      :close-on-click-modal="false"
    >
      <p class="hint">{{ $t('pages.system.apiScope.hint') }}</p>
      <ElForm ref="formRef" :model="form" label-width="auto">
        <ElFormItem
          :label="$t('pages.system.apiScope.name')"
          prop="scopeName"
          :rules="[
            {
              required: true,
              whitespace: true,
              message: t('pages.system.apiScope.nameRequired'),
              trigger: 'blur'
            }
          ]"
        >
          <ElInput
            v-model="form.scopeName"
            maxlength="64"
            show-word-limit
            :placeholder="$t('pages.system.apiScope.namePlaceholder')"
          />
        </ElFormItem>
        <ElFormItem
          :label="$t('pages.system.apiScope.code')"
          prop="resourceCode"
          :rules="[
            {
              required: true,
              whitespace: true,
              message: t('pages.system.apiScope.codeRequired'),
              trigger: 'blur'
            }
          ]"
        >
          <ElInput
            v-model="form.resourceCode"
            maxlength="64"
            :placeholder="$t('pages.system.apiScope.codePlaceholder')"
          />
        </ElFormItem>
        <ElFormItem
          :label="$t('pages.system.apiScope.path')"
          prop="scopePath"
          :rules="[
            {
              required: true,
              whitespace: true,
              message: t('pages.system.apiScope.pathRequired'),
              trigger: 'blur'
            }
          ]"
        >
          <ElInput
            v-model="form.scopePath"
            :placeholder="$t('pages.system.apiScope.pathPlaceholder')"
          />
        </ElFormItem>
        <ElFormItem :label="$t('pages.system.apiScope.scopeType')">
          <ElSelect v-model="form.scopeType" class="full">
            <ElOption :value="1" :label="$t('pages.system.apiScope.typeSystem')" />
            <ElOption :value="2" :label="$t('pages.system.apiScope.typeBiz')" />
          </ElSelect>
        </ElFormItem>
        <ElFormItem :label="$t('pages.system.apiScope.status')">
          <ElSwitch v-model="form.status" :active-value="1" :inactive-value="0" />
        </ElFormItem>
        <ElFormItem :label="$t('pages.system.apiScope.remark')">
          <ElInput
            v-model="form.remark"
            maxlength="255"
            :placeholder="$t('pages.system.apiScope.remarkPlaceholder')"
          />
        </ElFormItem>
      </ElForm>
      <template #footer>
        <ElButton data-gate-ignore="shell" @click="editVisible = false">{{
          $t('common.cancel')
        }}</ElButton>
        <ElButton data-gate-action="edit" type="primary" :loading="saving" @click="save">{{
          $t('common.confirm')
        }}</ElButton>
      </template>
    </ElDialog>

    <ElDialog
      v-model="grantVisible"
      :title="$t('pages.system.apiScope.grantTitle', { name: grantName })"
      width="min(480px, 94vw)"
      align-center
      :close-on-click-modal="false"
    >
      <ElAlert
        v-if="failed"
        type="error"
        :closable="false"
        :title="$t('common.session.loadFailed')"
      >
        <ElButton data-gate-action="query" type="primary" link @click="retry">{{
          $t('common.session.retry')
        }}</ElButton>
      </ElAlert>
      <p v-if="changes.added || changes.removed" role="status">{{
        $t('common.session.changes', changes)
      }}</p>
      <div v-if="!failed" v-loading="grantLoading">
        <p class="hint">{{ $t('pages.system.apiScope.grantHint') }}</p>
        <ElCheckboxGroup
          v-if="roleOptions.length"
          v-model="checkedRoles"
          :disabled="!canGrant"
          class="roles"
        >
          <ElCheckbox v-for="role in roleOptions" :key="role.id" :value="role.id">
            {{ role.roleName }}（{{ role.roleCode }}）
          </ElCheckbox>
        </ElCheckboxGroup>
        <p v-else-if="!grantLoading" class="hint">{{ $t('pages.system.apiScope.grantEmpty') }}</p>
      </div>
      <template #footer>
        <ElButton data-gate-ignore="shell" @click="grantVisible = false">{{
          $t('common.cancel')
        }}</ElButton>
        <ElButton
          data-gate-action="edit"
          type="primary"
          :loading="granting"
          :disabled="!canGrant"
          @click="saveGrant"
          >{{ $t('common.confirm') }}</ElButton
        >
      </template>
    </ElDialog>
  </div>
</template>

<script setup lang="ts">
  import { useGrantEditor } from '@/views/system/role/modules/role-permission-dialog.vue'
  import type { FormInstance } from 'element-plus'
  import { computed, watch, onDeactivated, onMounted, reactive, ref, nextTick } from 'vue'
  import { storeToRefs } from 'pinia'
  import { useWindowSize } from '@vueuse/core'
  import { useI18n } from 'vue-i18n'
  import { ElMessageBox } from 'element-plus'
  import ArtTableHeader from '@/components/core/tables/art-table-header/index.vue'
  import { useTableStore } from '@/store/modules/table'
  import {
    fetchApiScopePage,
    fetchApiScopeRoles,
    fetchGrantApiScope,
    fetchRemoveApiScope,
    fetchSaveApiScope
  } from '@/api/api-scope'

  defineOptions({ name: 'ApiScope' })

  const { t } = useI18n()
  const { width: viewportWidth } = useWindowSize()
  const narrow = computed(() => viewportWidth.value <= 768)
  const { isBorder, isZebra, tableSize, isHeaderBackground } = storeToRefs(useTableStore())
  const headerCellStyle = computed(() => ({
    background: isHeaderBackground.value ? 'var(--art-table-header-bg)' : 'var(--default-box-color)'
  }))
  const loading = ref(true)
  const saving = ref(false)
  const rows = ref<any[]>([])
  const pageNum = ref(1)
  const pageSize = ref(10)
  const total = ref(0)
  const editVisible = ref(false)
  const grantVisible = ref(false)
  const grantName = ref('')
  type RoleOption = Awaited<ReturnType<typeof fetchApiScopeRoles>>['roles'][number]
  const {
    options: roleOptions,
    checked: checkedRoles,
    loading: grantLoading,
    failed,
    saving: granting,
    canSave: canGrant,
    changes,
    open,
    retry,
    close,
    submit: submitGrant
  } = useGrantEditor<RoleOption, string>(async (id) => {
    const { roles, checked } = await fetchApiScopeRoles(id)
    return { options: roles, checked }
  })
  watch(
    grantVisible,
    (visible) => {
      if (!visible) close()
    },
    { flush: 'sync' }
  )
  const searchForm = ref({ name: '' })
  const formRef = ref<FormInstance>()
  const form = reactive({
    id: '' as string | number | '',
    scopeName: '',
    resourceCode: '',
    scopePath: '',
    scopeType: 1,
    status: 1,
    remark: ''
  })

  const searchItems = computed(() => [
    {
      key: 'name',
      label: t('pages.system.apiScope.searchName'),
      type: 'input',
      props: { placeholder: t('pages.system.apiScope.namePlaceholder'), clearable: true }
    }
  ])

  async function load() {
    loading.value = true
    try {
      const page = await fetchApiScopePage({
        pageNum: pageNum.value,
        pageSize: pageSize.value,
        name: searchForm.value.name || undefined
      })
      rows.value = page?.records || []
      total.value = Number(page?.totalRow ?? 0)
    } catch {
      /* http 拦截器已弹错 */
    } finally {
      loading.value = false
    }
  }

  function handleSearch() {
    pageNum.value = 1
    load()
  }

  function resetSearch() {
    searchForm.value.name = ''
    pageNum.value = 1
    load()
  }

  function onSizeChange() {
    pageNum.value = 1
    load()
  }

  function openEdit(row?: any) {
    form.id = row?.id ?? ''
    form.scopeName = row?.scopeName ?? ''
    form.resourceCode = row?.resourceCode ?? ''
    form.scopePath = row?.scopePath ?? ''
    form.scopeType = row?.scopeType ?? 1
    form.status = row?.status ?? 1
    form.remark = row?.remark ?? ''
    editVisible.value = true
    nextTick(() => formRef.value?.clearValidate())
  }

  async function save() {
    if (!(await formRef.value?.validate().catch(() => false))) return
    if (saving.value) return
    saving.value = true
    try {
      await fetchSaveApiScope({
        id: form.id || undefined,
        scopeName: form.scopeName.trim(),
        resourceCode: form.resourceCode.trim(),
        scopePath: form.scopePath.trim(),
        scopeType: form.scopeType,
        status: form.status,
        remark: form.remark.trim()
      })
      editVisible.value = false
      await load()
    } catch {
      /* http 拦截器已弹错 */
    } finally {
      saving.value = false
    }
  }

  function openGrant(row: { id?: string | number; scopeName?: string }) {
    if (row.id == null || row.id === '') return
    grantName.value = row.scopeName || String(row.id)
    grantVisible.value = true
    return open(row.id)
  }

  async function saveGrant() {
    if (!grantVisible.value) return
    if (await submitGrant(grantName.value, (id, ids) => fetchGrantApiScope(String(id), ids))) {
      grantVisible.value = false
      await load()
    }
  }

  async function removeRow(row: any) {
    try {
      await ElMessageBox.confirm(
        t('pages.system.apiScope.deleteConfirm', { name: row.scopeName }),
        t('pages.system.apiScope.deleteTitle'),
        {
          confirmButtonText: t('common.confirm'),
          cancelButtonText: t('common.cancel'),
          type: 'warning'
        }
      )
    } catch {
      return
    }
    try {
      await fetchRemoveApiScope([row.id])
      await load()
    } catch {
      /* http 拦截器已弹错 */
    }
  }

  onMounted(load)
  onDeactivated(() => {
    editVisible.value = false
    grantVisible.value = false
  })
</script>

<style scoped>
  .art-table-card :deep(.el-card__body) {
    display: flex;
    flex-direction: column;
  }

  .as-header {
    flex-shrink: 0;
    margin-bottom: 12px;
  }

  .as-table-scroll {
    flex: 1;
    min-height: 0;
    overflow-y: auto;
  }

  .as-pager {
    display: flex;
    flex-shrink: 0;
    justify-content: flex-end;
    margin-top: 12px;
  }

  .hint {
    margin: 0 0 12px;
    font-size: 13px;
    line-height: 1.5;
    color: var(--el-text-color-secondary);
  }

  .full {
    width: 100%;
  }

  .roles {
    display: flex;
    flex-direction: column;
    gap: 8px;
    align-items: flex-start;
    max-height: 280px;
    overflow: auto;
  }
</style>
