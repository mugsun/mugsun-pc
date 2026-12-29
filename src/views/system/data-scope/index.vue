<template>
  <div class="data-scope-page art-full-height">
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
        class="ds-header"
        @refresh="load"
      >
        <template #left>
          <ElButton
            data-gate-action="edit"
            v-perm="'sys:data-scope:save'"
            type="primary"
            @click="openEdit()"
            ><ArtSvgIcon icon="ri:add-line" class="btn-icon" />{{
              $t('pages.system.dataScope.add')
            }}</ElButton
          >
          <span class="effective">
            {{ $t('pages.system.dataScope.effective') }}：
            <template v-if="effective.length">
              <ElTag v-for="item in effective" :key="item.table" class="tag">
                {{ item.table }} · {{ scopeLabel(item.scopeType) }}
              </ElTag>
            </template>
            <span v-else>{{ $t('pages.system.dataScope.effectiveEmpty') }}</span>
          </span>
        </template>
      </ArtTableHeader>
      <div class="ds-table-scroll">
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
            :label="$t('pages.system.dataScope.name')"
            min-width="130"
            :fixed="narrow ? false : 'left'"
            show-overflow-tooltip
          />
          <ElTableColumn
            prop="resourceCode"
            :label="$t('pages.system.dataScope.code')"
            min-width="124"
            class-name="font-mono-code"
            show-overflow-tooltip
          />
          <ElTableColumn
            prop="tableName"
            :label="$t('pages.system.dataScope.table')"
            min-width="108"
            class-name="font-mono-code"
            show-overflow-tooltip
          />
          <ElTableColumn
            prop="deptColumn"
            :label="$t('pages.system.dataScope.deptColumn')"
            min-width="92"
            class-name="font-mono-code"
            show-overflow-tooltip
          />
          <ElTableColumn
            prop="userColumn"
            :label="$t('pages.system.dataScope.userColumn')"
            min-width="88"
            class-name="font-mono-code"
            show-overflow-tooltip
          />
          <ElTableColumn :label="$t('pages.system.dataScope.scopeType')" width="124">
            <template #default="{ row }">{{ scopeLabel(row.scopeType) }}</template>
          </ElTableColumn>
          <ElTableColumn :label="$t('pages.system.dataScope.status')" width="76" align="center">
            <template #default="{ row }">
              <ElTag :type="row.status === 1 ? 'success' : 'info'" size="small">
                {{
                  row.status === 1
                    ? $t('pages.system.dataScope.enabled')
                    : $t('pages.system.dataScope.disabled')
                }}
              </ElTag>
            </template>
          </ElTableColumn>
          <ElTableColumn
            :label="$t('table.column.operation')"
            width="144"
            :fixed="narrow ? false : 'right'"
          >
            <template #default="{ row }">
              <ElButton
                data-gate-action="edit"
                v-perm="'sys:data-scope:save'"
                link
                type="primary"
                @click="openEdit(row)"
                ><ArtSvgIcon icon="ri:edit-line" class="btn-icon" />{{
                  $t('common.edit')
                }}</ElButton
              >
              <ElButton
                data-gate-action="delete"
                v-perm="'sys:data-scope:remove'"
                link
                type="danger"
                @click="removeRow(row)"
                ><ArtSvgIcon icon="ri:delete-bin-line" class="btn-icon" />{{
                  $t('pages.system.dataScope.delete')
                }}</ElButton
              >
            </template>
          </ElTableColumn>
          <template #empty>
            <span v-if="!loading">{{ $t('pages.system.dataScope.empty') }}</span>
          </template>
        </ElTable>
      </div>
      <div class="ds-pager">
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
      :title="form.id ? $t('pages.system.dataScope.edit') : $t('pages.system.dataScope.add')"
      width="min(640px, 94vw)"
      align-center
      destroy-on-close
      :close-on-click-modal="false"
    >
      <p class="hint">{{ $t('pages.system.dataScope.hint') }}</p>
      <ElForm ref="formRef" :model="form" :label-width="formLabelWidth" class="ds-dialog-form">
        <ElRow :gutter="16">
          <ElCol :xs="24" :sm="12">
            <ElFormItem
              :label="$t('pages.system.dataScope.name')"
              prop="scopeName"
              :rules="[
                {
                  required: true,
                  whitespace: true,
                  message: t('pages.system.dataScope.nameRequired'),
                  trigger: 'blur'
                }
              ]"
            >
              <ElInput
                v-model="form.scopeName"
                maxlength="64"
                show-word-limit
                :placeholder="$t('pages.system.dataScope.namePlaceholder')"
              />
            </ElFormItem>
          </ElCol>
          <ElCol :xs="24" :sm="12">
            <ElFormItem
              :label="$t('pages.system.dataScope.code')"
              prop="resourceCode"
              :rules="[
                {
                  required: true,
                  whitespace: true,
                  message: t('pages.system.dataScope.codeRequired'),
                  trigger: 'blur'
                }
              ]"
            >
              <ElInput
                v-model="form.resourceCode"
                maxlength="64"
                :placeholder="$t('pages.system.dataScope.codePlaceholder')"
              />
            </ElFormItem>
          </ElCol>

          <ElCol :xs="24" :sm="12">
            <ElFormItem
              :label="$t('pages.system.dataScope.table')"
              prop="tableName"
              :rules="[
                {
                  required: true,
                  whitespace: true,
                  message: t('pages.system.dataScope.tableNameRequired'),
                  trigger: 'blur'
                }
              ]"
            >
              <ElInput
                v-model="form.tableName"
                :placeholder="$t('pages.system.dataScope.tablePlaceholder')"
              />
            </ElFormItem>
          </ElCol>
          <ElCol :xs="24" :sm="12">
            <ElFormItem :label="$t('pages.system.dataScope.scopeType')">
              <ElSelect v-model="form.scopeType" class="full">
                <ElOption :value="1" :label="$t('pages.system.dataScope.scopeAll')" />
                <ElOption :value="2" :label="$t('pages.system.dataScope.scopeDept')" />
                <ElOption :value="3" :label="$t('pages.system.dataScope.scopeDeptChild')" />
                <ElOption :value="4" :label="$t('pages.system.dataScope.scopeSelf')" />
              </ElSelect>
            </ElFormItem>
          </ElCol>

          <ElCol :xs="24" :sm="12">
            <ElFormItem
              :label="$t('pages.system.dataScope.deptColumn')"
              prop="deptColumn"
              :rules="[
                {
                  required: true,
                  whitespace: true,
                  message: t('pages.system.dataScope.deptColumnRequired'),
                  trigger: 'blur'
                }
              ]"
            >
              <ElInput
                v-model="form.deptColumn"
                :placeholder="$t('pages.system.dataScope.deptPlaceholder')"
              />
            </ElFormItem>
          </ElCol>
          <ElCol :xs="24" :sm="12">
            <ElFormItem
              :label="$t('pages.system.dataScope.userColumn')"
              prop="userColumn"
              :rules="[
                {
                  required: true,
                  whitespace: true,
                  message: t('pages.system.dataScope.userColumnRequired'),
                  trigger: 'blur'
                }
              ]"
            >
              <ElInput
                v-model="form.userColumn"
                :placeholder="$t('pages.system.dataScope.userPlaceholder')"
              />
            </ElFormItem>
          </ElCol>

          <ElCol :xs="24" :sm="12">
            <ElFormItem :label="$t('pages.system.dataScope.status')">
              <ElSwitch v-model="form.status" :active-value="1" :inactive-value="0" />
            </ElFormItem>
          </ElCol>
          <ElCol :xs="24" :sm="12">
            <ElFormItem :label="$t('pages.system.dataScope.remark')">
              <ElInput
                v-model="form.remark"
                maxlength="255"
                :placeholder="$t('pages.system.dataScope.remarkPlaceholder')"
              />
            </ElFormItem>
          </ElCol>
        </ElRow>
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
  </div>
</template>

<script setup lang="ts">
  import type { FormInstance } from 'element-plus'
  import { computed, onDeactivated, onMounted, reactive, ref, nextTick } from 'vue'
  import { storeToRefs } from 'pinia'
  import { useWindowSize } from '@vueuse/core'
  import { useI18n } from 'vue-i18n'
  import { ElMessage, ElMessageBox } from 'element-plus'
  import ArtTableHeader from '@/components/core/tables/art-table-header/index.vue'
  import { useTableStore } from '@/store/modules/table'
  import {
    fetchDataScopeEffective,
    fetchDataScopePage,
    fetchRemoveDataScope,
    fetchSaveDataScope
  } from '@/api/data-scope'

  defineOptions({ name: 'DataScope' })

  const { t, locale } = useI18n()
  const { width: viewportWidth } = useWindowSize()
  const narrow = computed(() => viewportWidth.value <= 768)
  const formLabelWidth = computed(() => (locale.value === 'en' ? '114px' : '84px'))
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
  const effective = ref<
    Array<{ table: string; deptColumn: string; userColumn: string; scopeType: number }>
  >([])
  const editVisible = ref(false)
  const searchForm = ref({ name: '' })
  const formRef = ref<FormInstance>()
  const form = reactive({
    id: '' as string | number | '',
    scopeName: '',
    resourceCode: '',
    tableName: '',
    deptColumn: '',
    userColumn: '',
    scopeType: 1,
    status: 1,
    remark: ''
  })

  const searchItems = computed(() => [
    {
      key: 'name',
      label: t('pages.system.dataScope.searchName'),
      type: 'input',
      props: { placeholder: t('pages.system.dataScope.namePlaceholder'), clearable: true }
    }
  ])

  function scopeLabel(type: number) {
    if (type === 2) return t('pages.system.dataScope.scopeDept')
    if (type === 3) return t('pages.system.dataScope.scopeDeptChild')
    if (type === 4) return t('pages.system.dataScope.scopeSelf')
    return t('pages.system.dataScope.scopeAll')
  }

  async function load() {
    loading.value = true
    try {
      const page = await fetchDataScopePage({
        pageNum: pageNum.value,
        pageSize: pageSize.value,
        name: searchForm.value.name || undefined
      })
      rows.value = page?.records || page?.data?.records || []
      total.value = Number(page?.totalRow ?? page?.data?.totalRow ?? 0)
      const active = await fetchDataScopeEffective()
      effective.value = Array.isArray(active) ? active : ((active as any)?.data ?? [])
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
    form.tableName = row?.tableName ?? ''
    form.deptColumn = row?.deptColumn ?? ''
    form.userColumn = row?.userColumn ?? ''
    form.scopeType = row?.scopeType ?? 1
    form.status = row?.status ?? 1
    form.remark = row?.remark ?? ''
    editVisible.value = true
    nextTick(() => formRef.value?.clearValidate())
  }

  async function save() {
    if (!(await formRef.value?.validate().catch(() => false))) return
    if (!form.tableName.trim() || !form.deptColumn.trim() || !form.userColumn.trim()) {
      ElMessage.warning(t('pages.system.dataScope.tableRequired'))
      return
    }
    if (saving.value) return
    saving.value = true
    try {
      await fetchSaveDataScope({
        id: form.id || undefined,
        scopeName: form.scopeName.trim(),
        resourceCode: form.resourceCode.trim(),
        tableName: form.tableName.trim(),
        deptColumn: form.deptColumn.trim(),
        userColumn: form.userColumn.trim(),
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

  async function removeRow(row: any) {
    try {
      await ElMessageBox.confirm(
        t('pages.system.dataScope.deleteConfirm', { name: row.scopeName }),
        t('pages.system.dataScope.deleteTitle'),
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
      await fetchRemoveDataScope([row.id])
      await load()
    } catch {
      /* http 拦截器已弹错 */
    }
  }

  onMounted(load)
  onDeactivated(() => {
    editVisible.value = false
  })
</script>

<style scoped>
  .art-table-card :deep(.el-card__body) {
    display: flex;
    flex-direction: column;
  }

  .ds-header {
    flex-shrink: 0;
    margin-bottom: 12px;
  }

  .ds-dialog-form :deep(.el-form-item) {
    margin-bottom: 16px;
  }

  .ds-table-scroll {
    flex: 1;
    min-height: 0;
    overflow-y: auto;
  }

  .ds-pager {
    display: flex;
    flex-shrink: 0;
    justify-content: flex-end;
    margin-top: 12px;
  }

  .effective {
    font-size: 13px;
    color: var(--el-text-color-secondary);
  }

  .tag {
    margin-left: 6px;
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
</style>
