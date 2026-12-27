<!-- 低代码表单：设计（form-create 设计器）→ 保存 schema → 运行时渲染填报 → 数据落库 -->
<template>
  <div class="form-page art-full-height">
    <ElCard class="art-table-card">
      <div class="form-toolbar">
        <ElInput
          v-model="keyword"
          clearable
          class="form-keyword"
          :placeholder="$t('pages.system.formDesigner.searchPlaceholder')"
          @keyup.enter="handleSearch"
          @clear="handleSearch"
        />
        <ElButton data-gate-action="query" @click="handleSearch"
          ><ArtSvgIcon icon="ri:search-line" class="btn-icon" />{{
            $t('pages.system.formDesigner.search')
          }}</ElButton
        >
        <ElButton data-gate-action="query" @click="handleReset">{{
          $t('table.searchBar.reset')
        }}</ElButton>
        <ElButton
          data-gate-action="create"
          v-perm="'sys:form:save'"
          type="primary"
          @click="showCreate"
          ><ArtSvgIcon icon="ri:add-line" class="btn-icon" />{{
            $t('pages.system.formDesigner.createForm')
          }}</ElButton
        >
      </div>

      <!-- 表格自由增长：包一层 flex:1 定高壳内部滚动，防矮视口裁切 -->
      <div class="form-table-wrap">
        <ElTable :data="tableData" height="100%" v-loading="loading">
          <template #empty>
            <span>{{
              keyword.trim()
                ? $t('pages.system.formDesigner.emptySearch')
                : $t('pages.system.formDesigner.emptyList')
            }}</span>
          </template>
          <ElTableColumn
            type="index"
            :label="$t('table.column.index')"
            width="64"
            :fixed="fixedLeft"
          />
          <ElTableColumn
            prop="name"
            :label="$t('pages.system.formDesigner.formName')"
            min-width="150"
            show-overflow-tooltip
            :fixed="fixedLeft"
          />
          <ElTableColumn
            prop="formKey"
            :label="$t('pages.system.formDesigner.formKey')"
            min-width="150"
            class-name="font-mono-code"
            show-overflow-tooltip
          />
          <ElTableColumn :label="$t('pages.system.formDesigner.status')" width="96">
            <template #default="{ row }">
              <ElTag :type="row.status === 1 ? 'success' : 'info'">
                {{
                  row.status === 1
                    ? $t('pages.system.formDesigner.enable')
                    : $t('pages.system.formDesigner.disable')
                }}
              </ElTag>
            </template>
          </ElTableColumn>
          <ElTableColumn
            prop="remark"
            :label="$t('pages.system.formDesigner.remark')"
            min-width="160"
            show-overflow-tooltip
          />
          <ElTableColumn
            :label="$t('pages.system.formDesigner.colOperation')"
            width="216"
            :fixed="fixedRight"
          >
            <template #default="{ row }">
              <div class="op-actions">
                <ElButton
                  data-gate-action="edit"
                  v-perm="'sys:form:save'"
                  link
                  type="primary"
                  @click="openDesigner(row)"
                  ><ArtSvgIcon icon="ri:edit-line" class="btn-icon" />{{
                    $t('pages.system.formDesigner.design')
                  }}</ElButton
                >
                <ElButton data-gate-action="edit" link type="success" @click="openFill(row)"
                  ><ArtSvgIcon icon="ri:draft-line" class="btn-icon" />{{
                    $t('pages.system.formDesigner.fill')
                  }}</ElButton
                >
                <ArtButtonMore
                  :list="moreActions"
                  :text="$t('common.more')"
                  @click="(item) => handleMoreAction(item, row)"
                />
              </div>
            </template>
          </ElTableColumn>
        </ElTable>
      </div>
      <div v-if="pagination.total > 0" class="form-pager">
        <ElPagination
          v-model:current-page="pagination.current"
          v-model:page-size="pagination.size"
          background
          :page-sizes="[10, 20, 50, 100]"
          layout="total, sizes, prev, pager, next"
          :total="pagination.total"
          @current-change="loadData"
          @size-change="handleSizeChange"
        />
      </div>
    </ElCard>

    <!-- 新建表单 -->
    <ElDialog
      v-model="createVisible"
      :title="$t('pages.system.formDesigner.createForm')"
      width="min(500px, 94vw)"
      align-center
      destroy-on-close
      :close-on-click-modal="false"
    >
      <ElForm
        v-if="createVisible"
        ref="createRef"
        :model="createForm"
        :rules="createRules"
        :label-width="createLabelWidth"
      >
        <ElFormItem :label="$t('pages.system.formDesigner.formName')" prop="name">
          <ElInput
            v-model="createForm.name"
            :placeholder="$t('pages.system.formDesigner.formNamePlaceholder')"
          />
        </ElFormItem>
        <ElFormItem :label="$t('pages.system.formDesigner.formKey')" prop="formKey">
          <ElInput
            v-model="createForm.formKey"
            :placeholder="$t('pages.system.formDesigner.formKeyPlaceholder')"
          />
        </ElFormItem>
        <ElFormItem :label="$t('pages.system.formDesigner.remark')">
          <ElInput
            v-model="createForm.remark"
            type="textarea"
            :placeholder="$t('pages.system.formDesigner.remark')"
          />
        </ElFormItem>
      </ElForm>
      <template #footer>
        <ElButton data-gate-ignore="shell" @click="createVisible = false">{{
          $t('common.cancel')
        }}</ElButton>
        <ElButton data-gate-action="create" type="primary" :loading="creating" @click="submitCreate"
          ><ArtSvgIcon icon="ri:add-line" class="btn-icon" />{{
            $t('pages.system.formDesigner.createAndDesign')
          }}</ElButton
        >
      </template>
    </ElDialog>

    <!-- 设计器 -->
    <ElDialog
      v-model="designerVisible"
      :title="$t('pages.system.formDesigner.designerTitle', { name: current?.name || '' })"
      fullscreen
      class="fd-designer-dialog"
      :destroy-on-close="true"
      :close-on-click-modal="false"
    >
      <div class="fc-designer-scroll">
        <FcDesigner
          v-if="designerVisible"
          ref="designerRef"
          class="fc-designer-inner"
          height="100%"
        />
      </div>
      <template #footer>
        <ElButton data-gate-ignore="shell" @click="designerVisible = false">{{
          $t('common.cancel')
        }}</ElButton>
        <ElButton
          data-gate-action="edit"
          type="primary"
          :loading="designSaving"
          @click="saveDesign"
          >{{ $t('pages.system.formDesigner.saveDesign') }}</ElButton
        >
      </template>
    </ElDialog>

    <!-- 填报（运行时渲染） -->
    <ElDialog
      v-model="fillVisible"
      :title="$t('pages.system.formDesigner.fillTitle', { name: current?.name || '' })"
      width="min(720px, 94vw)"
      align-center
      class="form-fill-dialog"
      :destroy-on-close="true"
      :close-on-click-modal="false"
    >
      <div v-if="fillEmpty" class="form-empty">{{ $t('pages.system.formDesigner.fillEmpty') }}</div>
      <FormCreate
        v-else-if="fillVisible"
        v-model:api="fApi"
        :rule="fillRule"
        :option="fillOption"
        @submit="onFillSubmit"
      />
    </ElDialog>

    <!-- 填报记录 -->
    <ElDialog
      v-model="recordsVisible"
      :title="$t('pages.system.formDesigner.recordsTitle', { name: current?.name || '' })"
      width="min(720px, 94vw)"
      align-center
      destroy-on-close
      :close-on-click-modal="false"
    >
      <ElTable v-if="recordsVisible" v-loading="recordsLoading" :data="records" max-height="420">
        <template #empty>
          <span>{{ $t('pages.system.formDesigner.emptyRecords') }}</span>
        </template>
        <ElTableColumn type="index" :label="$t('table.column.index')" width="64" />
        <ElTableColumn :label="$t('pages.system.formDesigner.recordData')" min-width="320">
          <template #default="{ row }">
            <pre class="art-code-pre form-data-cell">{{ prettyData(row.formData) }}</pre>
          </template>
        </ElTableColumn>
        <ElTableColumn
          :label="$t('pages.system.formDesigner.submitter')"
          width="140"
          show-overflow-tooltip
        >
          <template #default="{ row }">{{ row.submitterName || row.submitter || '-' }}</template>
        </ElTableColumn>
        <ElTableColumn
          prop="createTime"
          :label="$t('pages.system.formDesigner.time')"
          width="176"
          class-name="tabular-nums"
          :formatter="(_, __, v) => formatTableTime(v)"
        />
      </ElTable>
      <div v-if="recordsPagination.total > 0" class="form-pager">
        <ElPagination
          v-model:current-page="recordsPagination.current"
          v-model:page-size="recordsPagination.size"
          background
          :page-sizes="[10, 20, 50, 100]"
          layout="total, sizes, prev, pager, next"
          :total="recordsPagination.total"
          @current-change="loadRecords"
          @size-change="handleRecordsSizeChange"
        />
      </div>
    </ElDialog>
  </div>
</template>

<script setup lang="ts">
  import { computed, nextTick, onDeactivated, onMounted, reactive, ref } from 'vue'
  import { useWindowSize } from '@vueuse/core'
  import type { FormInstance, FormRules } from 'element-plus'
  import { ElMessage, ElMessageBox } from 'element-plus'
  import formCreate from '@form-create/element-ui'
  import { useFcDesigner } from '@/plugins/form-create'
  import {
    fetchFormPage,
    fetchFormDetail,
    fetchSubmitForm,
    fetchRemoveForm,
    fetchSubmitFormData,
    fetchFormData
  } from '@/api/form'
  import ArtButtonMore, {
    type ButtonMoreItem
  } from '@/components/core/forms/art-button-more/index.vue'
  import { hasPerm } from '@/utils/permission'
  import { formatTableTime } from '@/utils/date'
  import { useI18n } from 'vue-i18n'

  defineOptions({ name: 'FormDesigner' })

  // 按需注册 form-create + FcDesigner（随本路由懒加载）
  useFcDesigner()

  const { t, locale } = useI18n()
  const { width: viewportWidth } = useWindowSize()
  const fixedLeft = computed(() => (viewportWidth.value >= 768 ? 'left' : false))
  const fixedRight = computed(() => (viewportWidth.value >= 768 ? 'right' : false))
  const createLabelWidth = computed(() => (locale.value === 'en' ? '108px' : '90px'))

  const moreActions = computed<ButtonMoreItem[]>(() => {
    const items: ButtonMoreItem[] = [
      {
        key: 'records',
        label: t('pages.system.formDesigner.records'),
        icon: 'ri:file-list-3-line'
      }
    ]
    if (hasPerm('sys:form:remove')) {
      items.push({
        key: 'remove',
        label: t('pages.system.formDesigner.remove'),
        icon: 'ri:delete-bin-line',
        color: 'var(--el-color-danger)'
      })
    }
    return items
  })

  const handleMoreAction = (item: ButtonMoreItem, row: any): void => {
    if (item.key === 'records') {
      void openRecords(row)
    } else if (item.key === 'remove') {
      remove(row)
    }
  }

  const tableData = ref<any[]>([])
  const loading = ref(false)
  const keyword = ref('')
  const current = ref<any>(null)
  const pagination = reactive({ current: 1, size: 20, total: 0 })

  // 新建
  const createVisible = ref(false)
  const createRef = ref<FormInstance>()
  const createForm = reactive<Record<string, any>>({ name: '', formKey: '', remark: '' })
  const createRules = computed<FormRules>(() => ({
    name: [
      {
        required: true,
        message: t('pages.system.formDesigner.formNamePlaceholder'),
        trigger: 'blur'
      }
    ],
    formKey: [
      { required: true, message: t('pages.system.formDesigner.formKeyRequired'), trigger: 'blur' },
      {
        pattern: /^[a-zA-Z][a-zA-Z0-9_]*$/,
        message: t('pages.system.formDesigner.formKeyPattern'),
        trigger: 'blur'
      }
    ]
  }))

  // 设计器
  const designerVisible = ref(false)
  const designerRef = ref<any>()

  // 填报
  const fillVisible = ref(false)
  const fillEmpty = ref(false)
  const fillRule = ref<any[]>([])
  const fillOption = ref<Record<string, any>>({})
  const fApi = ref<any>()

  // 记录
  const recordsVisible = ref(false)
  const recordsLoading = ref(false)
  const records = ref<any[]>([])
  const recordsPagination = reactive({ current: 1, size: 20, total: 0 })

  const loadData = async (): Promise<void> => {
    loading.value = true
    try {
      const resp = await fetchFormPage({
        pageNum: pagination.current,
        pageSize: pagination.size,
        name: keyword.value.trim() || undefined
      })
      tableData.value = resp?.records ?? []
      pagination.total = Number(resp?.totalRow ?? 0)
    } catch {
      /* http 拦截器已弹错 */
    } finally {
      loading.value = false
    }
  }

  const handleSearch = (): void => {
    pagination.current = 1
    loadData()
  }

  const handleReset = (): void => {
    keyword.value = ''
    pagination.current = 1
    loadData()
  }

  const handleSizeChange = (): void => {
    pagination.current = 1
    loadData()
  }

  onMounted(loadData)

  const closeDialogs = (): void => {
    createVisible.value = false
    designerVisible.value = false
    fillVisible.value = false
    recordsVisible.value = false
    ElMessageBox.close()
  }

  const showCreate = (): void => {
    designerVisible.value = false
    fillVisible.value = false
    recordsVisible.value = false
    Object.assign(createForm, { name: '', formKey: '', remark: '' })
    createVisible.value = true
  }

  const creating = ref(false)

  const submitCreate = async (): Promise<void> => {
    if (!createRef.value || creating.value) return
    await createRef.value.validate(async (valid) => {
      if (!valid) return
      creating.value = true
      try {
        await fetchSubmitForm({ ...createForm, status: 1 })
        createVisible.value = false
        pagination.current = 1
        await loadData()
        // 直接进入设计
        const row = tableData.value.find((f) => f.formKey === createForm.formKey)
        if (row) openDesigner(row)
      } catch {
        /* http 拦截器已弹错 */
      } finally {
        creating.value = false
      }
    })
  }

  const openDesigner = async (row: any): Promise<void> => {
    createVisible.value = false
    fillVisible.value = false
    recordsVisible.value = false
    current.value = row
    try {
      const detail = await fetchFormDetail(row.id)
      designerVisible.value = true
      await nextTick()
      // 回显已有设计
      if (detail?.formSchema) {
        try {
          designerRef.value?.setRule(formCreate.parseJson(detail.formSchema))
          if (detail.formOption) designerRef.value?.setOption(JSON.parse(detail.formOption))
        } catch (e) {
          console.warn('表单设计回显失败', e)
        }
      }
    } catch {
      /* http 拦截器已弹错 */
    }
  }

  const designSaving = ref(false)

  const saveDesign = async (): Promise<void> => {
    if (!current.value || !designerRef.value || designSaving.value) return
    designSaving.value = true
    try {
      const rule = designerRef.value.getJson() // 规则 JSON 字符串
      const option = JSON.stringify(designerRef.value.getOption())
      await fetchSubmitForm({
        id: current.value.id,
        name: current.value.name,
        formKey: current.value.formKey,
        formSchema: rule,
        formOption: option,
        status: current.value.status ?? 1,
        remark: current.value.remark
      })
      designerVisible.value = false
      loadData()
    } catch {
      /* http 拦截器已弹错 */
    } finally {
      designSaving.value = false
    }
  }

  const fillSubmitting = ref(false)

  const openFill = async (row: any): Promise<void> => {
    createVisible.value = false
    designerVisible.value = false
    recordsVisible.value = false
    current.value = row
    try {
      const detail = await fetchFormDetail(row.id)
      if (!detail?.formSchema) {
        fillEmpty.value = true
        fillVisible.value = true
        return
      }
      try {
        fillRule.value = formCreate.parseJson(detail.formSchema)
      } catch {
        fillEmpty.value = true
        fillVisible.value = true
        ElMessage.warning(t('pages.system.formDesigner.fillEmpty'))
        return
      }
      let opt: Record<string, any> = {}
      if (detail.formOption) {
        try {
          opt = JSON.parse(detail.formOption) || {}
        } catch {
          opt = {}
        }
      }
      fillEmpty.value = false
      opt.submitBtn = opt.submitBtn ?? { show: true, innerText: t('table.form.submit') }
      fillOption.value = opt
      fillVisible.value = true
    } catch {
      /* http 拦截器已弹错 */
    }
  }

  const onFillSubmit = async (formData: Record<string, any>): Promise<void> => {
    if (fillSubmitting.value) return
    fillSubmitting.value = true
    try {
      await fetchSubmitFormData(current.value.formKey, formData)
      fillVisible.value = false
    } catch {
      /* http 拦截器已弹错 */
    } finally {
      fillSubmitting.value = false
    }
  }

  const loadRecords = async (): Promise<void> => {
    if (!current.value?.formKey) return
    recordsLoading.value = true
    try {
      const resp = await fetchFormData(current.value.formKey, {
        pageNum: recordsPagination.current,
        pageSize: recordsPagination.size
      })
      records.value = resp?.records ?? []
      recordsPagination.total = Number(resp?.totalRow ?? 0)
    } catch {
      /* http 拦截器已弹错 */
    } finally {
      recordsLoading.value = false
    }
  }

  const handleRecordsSizeChange = (): void => {
    recordsPagination.current = 1
    loadRecords()
  }

  const openRecords = async (row: any): Promise<void> => {
    createVisible.value = false
    designerVisible.value = false
    fillVisible.value = false
    current.value = row
    recordsPagination.current = 1
    recordsVisible.value = true
    await loadRecords()
  }

  const prettyData = (data: string): string => {
    try {
      return JSON.stringify(JSON.parse(data), null, 2)
    } catch {
      return data
    }
  }

  const remove = (row: any): void => {
    ElMessageBox.confirm(
      t('pages.system.formDesigner.removeConfirm', { name: row.name }),
      t('pages.system.formDesigner.removeTitle'),
      {
        confirmButtonText: t('common.confirm'),
        cancelButtonText: t('common.cancel'),
        type: 'warning'
      }
    )
      .then(async () => {
        await fetchRemoveForm(row.id)
        loadData()
      })
      .catch(() => {})
  }

  onDeactivated(closeDialogs)
</script>

<style scoped>
  .form-toolbar {
    display: flex;
    flex-shrink: 0;
    flex-wrap: wrap;
    gap: 8px;
    align-items: center;
    margin-bottom: 12px;
  }

  .form-toolbar :deep(.el-button + .el-button) {
    margin-left: 0;
  }

  .form-keyword {
    width: min(220px, 100%);
  }

  .form-pager {
    display: flex;
    flex-shrink: 0;
    justify-content: flex-end;
    margin-top: 12px;
  }

  .fc-designer-scroll {
    flex: 1;
    width: 100%;
    min-height: 0;
    overflow-x: auto;
  }

  @media (width <= 768px) {
    .fc-designer-inner {
      min-width: 960px;
    }
  }

  .form-empty {
    padding: 40px 0;
    color: var(--el-text-color-secondary);
    text-align: center;
  }

  .op-actions {
    display: inline-flex;
    gap: 4px;
    align-items: center;
  }

  .op-actions :deep(.el-button + .el-button) {
    margin-left: 0;
  }

  .form-data-cell {
    max-height: 160px;
    padding: 8px 10px;
    font-size: 12px;
  }

  /* 表格自由增长：卡片体改 flex 列布局 + 表格壳 flex:1 定高，
     表格 height="100%" 内部滚动，防矮视口下行被 .el-card__body 裁切不可达 */
  .art-table-card :deep(.el-card__body) {
    display: flex;
    flex-direction: column;
  }

  .form-table-wrap {
    flex: 1;
    min-height: 0;
  }
</style>

<!-- 填报弹窗与全屏设计器弹窗 teleport 到 body：非 scoped 类限定滚动与全屏 100vh（消除 48px 底部露底） -->
<style>
  .form-fill-dialog .el-dialog__body {
    max-height: 72vh;
    overflow-y: auto;
  }

  .el-dialog.is-fullscreen.fd-designer-dialog {
    display: flex;
    flex-direction: column;
    height: 100vh;
    max-height: 100vh;
    margin: 0;
    border-radius: 0 !important;
  }

  .el-dialog.is-fullscreen.fd-designer-dialog .el-dialog__body {
    display: flex;
    flex: 1;
    flex-direction: column;
    min-height: 0;
    overflow: auto;
  }
</style>
