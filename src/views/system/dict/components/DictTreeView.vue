<!-- 字典树 CRUD 通用视图（系统字典 / 业务字典共用，通过 api 注入） -->
<template>
  <div class="dict-page art-full-height">
    <!-- 查询栏：条件实时生效、重置回默认 -->
    <ArtSearchBar
      v-model="searchForm"
      :items="searchItems"
      label-width="auto"
      :span="6"
      :button-left-limit="0"
      @search="handleSearch"
      @reset="handleResetSearch"
    />
    <ElCard class="art-table-card">
      <ArtTableHeader
        v-model:columns="columnChecks"
        :loading="loading"
        layout="refresh,size,fullscreen,columns,settings"
        class="dict-header"
        @refresh="reloadTree"
      >
        <template #left>
          <ElButton
            data-gate-action="create"
            type="primary"
            v-perm="permPrefix + ':save'"
            @click="showDialog('add')"
            v-ripple
          >
            <ArtSvgIcon icon="ri:add-line" class="btn-icon" />{{
              $t('pages.system.dict.addDict')
            }}</ElButton
          >
          <ElButton
            data-gate-action="delete"
            v-perm="permPrefix + ':remove'"
            type="danger"
            plain
            :disabled="selectedCount === 0"
            @click="deleteSelected"
          >
            <ArtSvgIcon icon="ri:delete-bin-line" class="btn-icon" />{{
              $t('pages.system.dict.deleteSelectedBtn')
            }}</ElButton
          >
        </template>
      </ArtTableHeader>

      <ElAlert v-if="error" type="error" :closable="false" :title="$t('common.session.loadFailed')">
        <ElButton link data-gate-action="query" @click="reloadTree">{{
          $t('common.session.retry')
        }}</ElButton>
      </ElAlert>
      <div class="dict-table-wrap">
        <ElTable
          ref="tableRef"
          v-loading="loading"
          :data="treeData"
          height="100%"
          row-key="id"
          default-expand-all
          :border="isBorder"
          :stripe="isZebra"
          :size="tableSize"
          :header-cell-style="headerCellStyle"
          @selection-change="handleSelectionChange"
          @header-dragend="onHeaderDragend"
        >
          <template #empty>
            <span v-if="!loading && !error">{{ emptyText }}</span>
          </template>
          <template v-for="col in columns" :key="col.prop || col.type">
            <ElTableColumn
              v-if="col.type === 'selection'"
              type="selection"
              width="42"
              v-bind="col.width ? { width: col.width } : {}"
              :fixed="narrow ? false : 'left'"
            />
            <ElTableColumn
              v-else-if="col.prop === 'dictValue'"
              prop="dictValue"
              :label="col.label"
              min-width="148"
              v-bind="col.width ? { width: col.width } : {}"
              :fixed="narrow ? false : 'left'"
              show-overflow-tooltip
            />
            <ElTableColumn
              v-else-if="col.prop === 'code'"
              prop="code"
              :label="col.label"
              min-width="118"
              v-bind="col.width ? { width: col.width } : {}"
              class-name="font-mono-code"
            >
              <template v-slot:default="{ row }">
                <div v-if="row.code" class="dict-code">
                  <span :title="row.code">{{ row.code }}</span>
                  <ElButton
                    link
                    type="primary"
                    data-gate-ignore="shell"
                    :title="$t('c6OrgDict.dict.copy')"
                    :aria-label="$t('c6OrgDict.dict.copy')"
                    @click.stop="copyCode(row.code)"
                  >
                    <ArtSvgIcon icon="ri:file-copy-line" />
                  </ElButton>
                </div>
                <span v-else>—</span>
              </template>
            </ElTableColumn>
            <ElTableColumn
              v-else-if="col.prop === 'dictKey'"
              prop="dictKey"
              :label="col.label"
              min-width="98"
              v-bind="col.width ? { width: col.width } : {}"
              class-name="font-mono-code"
              show-overflow-tooltip
            />
            <ElTableColumn
              v-else-if="col.prop === 'sort'"
              prop="sort"
              :label="col.label"
              width="56"
              v-bind="col.width ? { width: col.width } : {}"
              align="right"
            />
            <ElTableColumn
              v-else-if="col.prop === 'isSealed'"
              prop="isSealed"
              :label="col.label"
              width="76"
              v-bind="col.width ? { width: col.width } : {}"
              align="center"
            >
              <template v-slot:default="{ row }">
                <ElTag v-if="row.isSealed === 1" type="info" size="small">{{
                  $t('pages.system.dict.sealedYes')
                }}</ElTag>
                <span v-else>{{ $t('pages.system.dict.sealedNo') }}</span>
              </template>
            </ElTableColumn>
            <ElTableColumn
              v-else-if="col.prop === 'color'"
              prop="color"
              :label="$t('pages.system.dict.fields.tag')"
              width="96"
              v-bind="col.width ? { width: col.width } : {}"
            >
              <template v-slot:default="{ row }">
                <span
                  v-if="row.color"
                  class="dict-soft-pill"
                  :style="{ '--pill-color': row.color } as Record<string, string>"
                >
                  <span class="dict-soft-pill__dot" />
                  {{ row.dictValue }}
                </span>
                <span v-else>—</span>
              </template>
            </ElTableColumn>
            <ElTableColumn
              v-else-if="col.prop === 'remark'"
              prop="remark"
              :label="col.label"
              min-width="104"
              v-bind="col.width ? { width: col.width } : {}"
              show-overflow-tooltip
            >
              <template v-slot:default="{ row }">{{ row.remark || '—' }}</template>
            </ElTableColumn>
            <ElTableColumn
              v-else-if="col.prop === 'operation'"
              prop="operation"
              :label="col.label"
              width="216"
              v-bind="col.width ? { width: col.width } : {}"
              :fixed="narrow ? false : 'right'"
            >
              <template v-slot:default="{ row }">
                <ElButton
                  data-gate-action="create"
                  v-perm="permPrefix + ':save'"
                  link
                  type="primary"
                  @click="showDialog('add', row)"
                  ><ArtSvgIcon icon="ri:add-line" class="btn-icon" />{{
                    $t('pages.system.dict.addChild')
                  }}</ElButton
                >
                <ElButton
                  data-gate-action="edit"
                  v-perm="permPrefix + ':save'"
                  link
                  type="primary"
                  @click="showDialog('edit', row)"
                  ><ArtSvgIcon icon="ri:edit-line" class="btn-icon" />{{
                    $t('pages.system.dict.edit')
                  }}</ElButton
                >
                <ElButton
                  data-gate-action="delete"
                  v-perm="permPrefix + ':remove'"
                  link
                  type="danger"
                  @click="deleteRow(row)"
                  ><ArtSvgIcon icon="ri:delete-bin-line" class="btn-icon" />{{
                    $t('pages.system.dict.delete')
                  }}</ElButton
                >
              </template>
            </ElTableColumn>
          </template>
        </ElTable>
      </div>

      <ElDialog
        v-model="dialogVisible"
        :before-close="beforeClose"
        :title="
          dialogType === 'add' ? $t('pages.system.dict.addDict') : $t('pages.system.dict.editDict')
        "
        width="min(640px, 94vw)"
        align-center
        :close-on-click-modal="false"
      >
        <ElForm
          ref="formRef"
          :model="formData"
          :rules="rules"
          :label-width="formLabelWidth"
          class="dict-dialog-form"
        >
          <ElRow :gutter="16">
            <ElCol :xs="24" :sm="12">
              <ElFormItem :label="$t('pages.system.dict.fields.parent')" prop="parentId">
                <ElSelect v-model="formData.parentId" style="width: 100%">
                  <ElOption :label="$t('pages.system.dict.topDict')" :value="0" />
                  <ElOption
                    v-for="opt in topOptions"
                    :key="opt.value"
                    :label="opt.label"
                    :value="opt.value"
                  />
                </ElSelect>
              </ElFormItem>
            </ElCol>
            <ElCol :xs="24" :sm="12">
              <ElFormItem :label="$t('pages.system.dict.fields.code')" prop="code">
                <ElInput
                  v-model="formData.code"
                  :disabled="dialogType === 'edit'"
                  :placeholder="$t('pages.system.dict.placeholder.codeExample')"
                />
                <div v-if="dialogType === 'edit'" class="field-hint">{{
                  $t('pages.system.dict.codeLocked')
                }}</div>
              </ElFormItem>
            </ElCol>

            <ElCol :xs="24" :sm="12">
              <ElFormItem :label="$t('pages.system.dict.fields.dictValue')" prop="dictValue">
                <ElInput
                  v-model="formData.dictValue"
                  :placeholder="$t('pages.system.dict.placeholder.valueExample')"
                />
              </ElFormItem>
            </ElCol>
            <ElCol :xs="24" :sm="12">
              <ElFormItem :label="$t('pages.system.dict.fields.dictKey')" prop="dictKey">
                <ElInput
                  v-model="formData.dictKey"
                  :disabled="dialogType === 'edit'"
                  :placeholder="$t('pages.system.dict.placeholder.keyExample')"
                />
                <div v-if="dialogType === 'edit'" class="field-hint">{{
                  $t('pages.system.dict.keyLocked')
                }}</div>
              </ElFormItem>
            </ElCol>

            <ElCol :xs="24" :sm="12">
              <ElFormItem :label="$t('pages.system.dict.fields.sort')" prop="sort">
                <ElInputNumber
                  v-model="formData.sort"
                  :min="0"
                  controls-position="right"
                  style="width: 100%"
                />
              </ElFormItem>
            </ElCol>
            <ElCol :xs="24" :sm="12">
              <ElFormItem :label="$t('pages.system.dict.fields.sealed')">
                <ElSwitch v-model="formData.isSealed" :active-value="1" :inactive-value="0" />
              </ElFormItem>
            </ElCol>

            <ElCol :xs="24" :sm="12">
              <ElFormItem :label="$t('pages.system.dict.fields.color')" prop="color">
                <div class="tag-controls">
                  <ElSelect
                    :model-value="selectedTagType"
                    clearable
                    :placeholder="$t('c6OrgDict.dict.custom')"
                    :aria-label="$t('pages.system.dict.fields.tag')"
                    @change="chooseTag"
                  >
                    <ElOption
                      v-for="type in tagTypes"
                      :key="type"
                      :value="type"
                      :label="$t('c6OrgDict.dict.tags.' + type)"
                    />
                  </ElSelect>
                  <ElColorPicker
                    v-model="formData.color"
                    :predefine="presetColors.filter(Boolean)"
                  />
                </div>
              </ElFormItem>
            </ElCol>
            <ElCol :xs="24" :sm="12">
              <ElFormItem :label="$t('c6OrgDict.dict.preview')">
                <ElTag
                  :type="normalizedTagType"
                  :style="customPreview"
                  class="dict-preview"
                  :title="formData.dictValue"
                >
                  {{ dictPreviewLabel(formData.dictValue, $t('c6OrgDict.dict.preview')) }}
                </ElTag>
              </ElFormItem>
            </ElCol>
            <ElCol :xs="24" :sm="12">
              <ElFormItem :label="$t('pages.system.dict.fields.remark')" prop="remark">
                <ElInput
                  v-model="formData.remark"
                  :placeholder="$t('pages.system.dict.placeholder.remark')"
                />
              </ElFormItem>
            </ElCol>
          </ElRow>
        </ElForm>
        <template #footer>
          <div class="dialog-footer">
            <ElButton data-gate-ignore="shell" :disabled="dialogSaving" @click="handleCancel">{{
              $t('common.cancel')
            }}</ElButton>
            <ElButton
              data-gate-action="edit"
              type="primary"
              :loading="dialogSaving"
              @click="handleSubmit"
              >{{ $t('table.form.submit') }}</ElButton
            >
          </div>
        </template>
      </ElDialog>
    </ElCard>
  </div>
</template>

<script setup lang="ts">
  import { useFormDirtyGuard } from '@/hooks/core/useFormDirtyGuard'
  import { computed, reactive, ref, nextTick, watch, shallowRef } from 'vue'
  import { useCrud } from '@/hooks/core/useCrud'
  import type { ColumnOption } from '@/types/component'
  import { storeToRefs } from 'pinia'
  import { useWindowSize } from '@vueuse/core'
  import { useI18n } from 'vue-i18n'
  import type { FormInstance, FormRules } from 'element-plus'
  import { ElMessageBox, ElMessage } from 'element-plus'
  import ArtSearchBar from '@/components/core/forms/art-search-bar/index.vue'
  import ArtTableHeader from '@/components/core/tables/art-table-header/index.vue'
  import { useDictStore } from '@/store/modules/dict'
  import { useTableStore } from '@/store/modules/table'
  import type { TableInstance, FormItemRule } from 'element-plus'
  import type { DictVO, DictForm, DictTreeQuery } from '@/api/dict/type'
  import {
    copyDictCode,
    dictPreviewLabel,
    dictSiblings,
    findDuplicateDictEntry,
    normalizeTagType,
    tagTypes,
    type DictField,
    type DictRow
  } from '../dictUtils'

  interface Props {
    treeApi: (params?: DictTreeQuery) => Promise<DictVO[]>
    saveApi: (data: DictForm) => Promise<void>
    removeApi: (id: DictRow['id'] | DictRow['id'][]) => Promise<void>
    /** 权限码前缀（sys:dict / sys:dict-biz），按钮门控拼接 :save/:remove */
    permPrefix?: string
  }

  const props = withDefaults(defineProps<Props>(), { permPrefix: 'sys:dict' })
  const persistence = { persistKey: props.permPrefix.replace(/:/g, '-') }

  const { t, locale } = useI18n()
  const { width: winWidth } = useWindowSize()
  const narrow = computed(() => winWidth.value <= 768)
  const formLabelWidth = computed(() => (locale.value === 'en' ? '140px' : '84px'))
  const { isBorder, isZebra, tableSize, isHeaderBackground } = storeToRefs(useTableStore())
  const headerCellStyle = computed(() => ({
    background: isHeaderBackground.value ? 'var(--art-table-header-bg)' : 'var(--default-box-color)'
  }))

  const dictStore = useDictStore()

  // ===== 查询栏 =====
  const searchForm = ref({
    dictValue: '',
    code: ''
  })
  const searchItems = computed(() => [
    {
      key: 'dictValue',
      label: t('pages.system.dict.fields.dictValue'),
      type: 'input',
      props: { placeholder: t('pages.system.dict.placeholder.dictValue'), clearable: true }
    },
    {
      key: 'code',
      label: t('pages.system.dict.fields.code'),
      type: 'input',
      props: { placeholder: t('pages.system.dict.placeholder.code'), clearable: true }
    }
  ])
  const tableRef = ref<TableInstance>()
  const loading = ref(true)
  const emptyText = computed(() =>
    searchParams.code || searchParams.dictValue
      ? t('pages.system.dict.emptySearch')
      : t('pages.system.dict.emptyList')
  )
  const fullTree = shallowRef<DictVO[]>([])
  const topOptions = computed(() =>
    fullTree.value.flatMap((node) =>
      node.id == null || String(node.id) === String(formData.id)
        ? []
        : [{ label: node.dictValue || node.code || String(node.id), value: node.id }]
    )
  )
  const dialogVisible = ref(false)
  const dialogType = ref<'add' | 'edit'>('add')
  const dialogSaving = ref(false)
  const formRef = ref<FormInstance>()

  const defaultForm = (): DictForm => ({
    id: undefined,
    parentId: 0,
    code: '',
    dictValue: '',
    dictKey: '',
    sort: 0,
    remark: '',
    color: '',
    isSealed: 0
  })

  const formData = reactive(defaultForm())

  const copyCode = async (code: string) => {
    if (await copyDictCode(code)) ElMessage.success(t('c6OrgDict.dict.copied'))
    else ElMessage.warning(t('c6OrgDict.dict.copyFailed'))
  }

  // The API stores a CSS color, so resolve theme presets without adding a new request field.
  const presetColors = ref<string[]>([])
  const selectedTagType = computed(() =>
    tagTypes.find(
      (type, index) =>
        !!formData.color &&
        (formData.color === type ||
          formData.color === `var(--el-color-${type})` ||
          presetColors.value[index]?.toLowerCase() === formData.color.toLowerCase())
    )
  )
  const normalizedTagType = computed(() => normalizeTagType(selectedTagType.value))
  const chooseTag = (value: string) => {
    const type = normalizeTagType(value)
    formData.color = value
      ? presetColors.value[tagTypes.indexOf(type)] || `var(--el-color-${type})`
      : ''
  }
  const customPreview = computed(() => {
    if (!formData.color || selectedTagType.value) return {}
    return {
      '--el-tag-text-color': formData.color,
      '--el-tag-bg-color': `color-mix(in srgb, ${formData.color} 10%, transparent)`,
      '--el-tag-border-color': formData.color
    }
  })

  const { markClean, beforeClose } = useFormDirtyGuard(() => formData, {
    enabled: dialogVisible
  })
  const handleCancel = () =>
    beforeClose(() => {
      dialogVisible.value = false
    })

  const siblings = computed(() => dictSiblings(fullTree.value, formData.parentId))
  const duplicate = () => findDuplicateDictEntry(siblings.value, formData, formData.id)
  const duplicateMessage = (field: DictField) => t('c6OrgDict.dict.duplicate.' + field)
  const unique = (field: DictField): FormItemRule => ({
    trigger: ['change', 'blur'],
    validator: (_rule, _value, done) => {
      const conflict = findDuplicateDictEntry(
        siblings.value,
        { parentId: formData.parentId, [field]: formData[field] },
        formData.id
      )
      done(conflict === field ? new Error(duplicateMessage(field)) : undefined)
    }
  })
  const rules = computed<FormRules>(() => ({
    dictValue: [
      {
        required: true,
        whitespace: true,
        message: t('pages.system.dict.placeholder.dictValue'),
        trigger: 'blur'
      },
      unique('dictValue')
    ],
    code: [
      {
        required: true,
        whitespace: true,
        message: t('pages.system.dict.placeholder.code'),
        trigger: 'blur'
      },
      unique('code')
    ],
    dictKey: [
      {
        validator: (_rule, value, callback) => {
          if (
            formData.parentId &&
            String(formData.parentId) !== '0' &&
            !String(value ?? '').trim()
          ) {
            callback(new Error(t('pages.system.dict.keyRequired')))
            return
          }
          callback()
        },
        trigger: ['change', 'blur']
      },
      unique('dictKey')
    ]
  }))
  watch(
    () => formData.parentId,
    () => {
      if (dialogVisible.value) formRef.value?.clearValidate(['code', 'dictKey', 'dictValue'])
    }
  )

  const columnsFactory = (): ColumnOption[] => [
    { type: 'selection', fixed: 'left' },
    { prop: 'dictValue', label: t('pages.system.dict.fields.dictValue'), fixed: 'left' },
    { prop: 'code', label: t('pages.system.dict.fields.code') },
    { prop: 'dictKey', label: t('pages.system.dict.fields.dictKey') },
    { prop: 'sort', label: t('pages.system.dict.fields.sort') },
    { prop: 'isSealed', label: t('pages.system.dict.fields.sealed') },
    { prop: 'color', label: t('pages.system.dict.fields.tag') },
    { prop: 'remark', label: t('pages.system.dict.fields.remark') },
    { prop: 'operation', label: t('pages.system.dict.fields.operation'), fixed: 'right' }
  ]

  // 树接口没有分页。仅在筛选且候选失效时补查全树，编辑父级始终可选。
  const loadData = async ({ code, dictValue }: Record<string, unknown>) => {
    const filters: DictTreeQuery = {
      ...(typeof code === 'string' && code ? { code } : {}),
      ...(typeof dictValue === 'string' && dictValue ? { dictValue } : {})
    }
    const records = (await props.treeApi(filters)) || []
    const full =
      !code && !dictValue ? records : !fullTree.value.length ? await props.treeApi() : undefined
    return { records, full }
  }

  const {
    data: treeData,
    loading: listLoading,
    error,
    columns,
    columnChecks,
    onHeaderDragend,
    selectedCount,
    handleSelectionChange,
    searchParams,
    refreshData,
    replaceSearchParams,
    fetchData,
    resetSearchParams
  } = useCrud({
    listApi: loadData,
    columnsFactory,
    urlSync: { keys: ['dictValue', 'code'] },
    ...(/^[A-Za-z][A-Za-z0-9_-]{0,127}$/.test(persistence.persistKey) ? persistence : {}),
    shortcuts: true,
    responseAdapter: ({ records, full }) => {
      if (full) fullTree.value = full
      return { records, total: records.length, current: 1, size: 20 }
    }
  })
  watch(
    listLoading,
    (pending) => {
      loading.value = pending
    },
    { flush: 'sync' }
  )
  // 原生树表没有 ArtTable 的选择桥接，Esc 清选也要同步表内状态。
  watch(selectedCount, (count) => {
    if (!count) tableRef.value?.clearSelection()
  })
  watch(
    () => [searchParams.dictValue, searchParams.code],
    ([dictValue, code]) => {
      searchForm.value = {
        dictValue: typeof dictValue === 'string' ? dictValue : '',
        code: typeof code === 'string' ? code : ''
      }
    },
    { immediate: true }
  )

  const reloadTree = () => {
    fullTree.value = []
    return refreshData()
  }

  const handleSearch = () => {
    replaceSearchParams({ ...searchForm.value })
    return fetchData()
  }

  const handleResetSearch = () => {
    searchForm.value = { dictValue: '', code: '' }
    return resetSearchParams()
  }

  const showDialog = (type: 'add' | 'edit', row?: DictVO): void => {
    dialogType.value = type
    const next: DictForm =
      type === 'add'
        ? { parentId: row?.id ?? 0, code: row?.code ?? '' }
        : {
            id: row?.id,
            parentId: row?.parentId ?? 0,
            code: row?.code ?? '',
            dictValue: row?.dictValue ?? '',
            dictKey: row?.dictKey ?? '',
            sort: row?.sort ?? 0,
            remark: row?.remark ?? '',
            color: row?.color ?? '',
            isSealed: row?.isSealed ?? 0
          }
    if (String(next.parentId) === '0') next.parentId = 0
    const theme = getComputedStyle(document.documentElement)
    presetColors.value = tagTypes.map((type) => theme.getPropertyValue(`--el-color-${type}`).trim())
    Object.assign(formData, defaultForm(), next)
    markClean()
    dialogVisible.value = true
    nextTick(() => formRef.value?.clearValidate())
  }

  const handleSubmit = async (): Promise<void> => {
    if (!formRef.value || dialogSaving.value || loading.value) return
    if (error.value) {
      ElMessage.warning(t('common.session.loadFailed'))
      return
    }
    const valid = await formRef.value.validate().catch(() => false)
    const conflict = duplicate()
    if (conflict) {
      ElMessage.warning(duplicateMessage(conflict))
      return
    }
    if (!valid) return
    dialogSaving.value = true
    try {
      await props.saveApi({ ...formData, color: formData.color || '' })
      dialogVisible.value = false
      ElMessage.success(t('pages.system.dict.saveSuccess'))
      // 字典维护变更后重载运行时缓存，业务页即时生效
      if (formData.code) dictStore.reload(formData.code)
      await reloadTree()
    } catch {
      /* 失败提示由请求层展示，弹窗保持打开方便修正 */
    } finally {
      dialogSaving.value = false
    }
  }

  const afterRemove = (codes: string[]): void => {
    ElMessage.success(t('pages.system.dict.deleteSuccess'))
    codes.forEach((code) => {
      if (code) dictStore.reload(code)
    })
    void reloadTree()
  }

  const deleteRow = (row: DictVO): void => {
    const id = row.id
    if (id == null) return
    ElMessageBox.confirm(
      t('pages.system.dict.deleteConfirm', { name: row.dictValue }),
      t('pages.system.dict.deleteDict'),
      {
        confirmButtonText: t('common.confirm'),
        cancelButtonText: t('common.cancel'),
        type: 'warning'
      }
    )
      .then(async () => {
        await props.removeApi(id)
        afterRemove([row.code ?? ''])
      })
      .catch(() => {})
  }

  const deleteSelected = (): void => {
    const rows = (tableRef.value?.getSelectionRows() ?? []).filter(
      (row): row is DictRow => typeof row.id === 'string' || typeof row.id === 'number'
    )
    if (!rows.length) {
      ElMessage.warning(t('pages.system.dict.deleteEmpty'))
      return
    }
    ElMessageBox.confirm(
      t('pages.system.dict.deleteBatchConfirm', { count: rows.length }),
      t('pages.system.dict.deleteDict'),
      {
        confirmButtonText: t('common.confirm'),
        cancelButtonText: t('common.cancel'),
        type: 'warning'
      }
    )
      .then(async () => {
        await props.removeApi(rows.map((row) => row.id))
        afterRemove(rows.map((row) => row.code ?? ''))
      })
      .catch(() => {})
  }
</script>

<style scoped>
  /* 卡片体改为纵向 flex，树表区占满剩余高度并由 ElTable 内部滚动，空态垂直居中 */
  .dict-page :deep(.art-table-card > .el-card__body) {
    display: flex;
    flex-direction: column;
  }

  .dict-code,
  .tag-controls {
    display: flex;
    gap: 8px;
    align-items: center;
    width: 100%;
  }

  .dict-code span,
  .dict-preview :deep(.el-tag__content) {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .dict-preview {
    max-width: 100%;
  }

  .dict-header {
    flex-shrink: 0;
    margin-bottom: 12px;
  }

  .dict-table-wrap {
    flex: 1;
    min-height: 0;
  }

  .dict-dialog-form :deep(.el-form-item) {
    margin-bottom: 16px;
  }

  .field-hint {
    margin-top: 4px;
    font-size: 12px;
    line-height: 1.4;
    color: var(--el-text-color-secondary);
  }

  .dict-soft-pill {
    display: inline-flex;
    gap: 5px;
    align-items: center;
    height: 22px;
    padding: 0 8px;
    font-size: 12px;
    font-weight: 500;
    line-height: 1;
    color: var(--pill-color);
    white-space: nowrap;
    background-color: color-mix(in srgb, var(--pill-color) 11%, transparent);
    border: 1px solid color-mix(in srgb, var(--pill-color) 24%, transparent);
    border-radius: 5px;
  }

  .dict-soft-pill__dot {
    flex-shrink: 0;
    width: 6px;
    height: 6px;
    background-color: var(--pill-color);
    border-radius: 50%;
  }

  :global(.dark) .dict-soft-pill {
    color: color-mix(in srgb, var(--pill-color) 78%, var(--el-text-color-primary));
    background-color: color-mix(in srgb, var(--pill-color) 16%, transparent);
    border-color: color-mix(in srgb, var(--pill-color) 32%, transparent);
  }
</style>
