<!-- 站内信模板：按标题查找，内置欢迎模板不能删 -->
<template>
  <div class="msg-template-page art-full-height">
    <ElCard class="art-table-card">
      <div class="mt-body">
        <div class="mt-toolbar">
          <div class="mt-filters">
            <ElInput
              v-model="keyword"
              clearable
              class="mt-search"
              :placeholder="$t('pages.system.messageTemplate.searchPlaceholder')"
              @keyup.enter="search"
              @clear="resetSearch"
            />
            <ElButton data-gate-action="query" type="primary" plain @click="search"
              ><ArtSvgIcon icon="ri:search-line" class="btn-icon" />{{
                $t('pages.system.messageTemplate.search')
              }}</ElButton
            >
            <ElButton data-gate-action="query" @click="resetSearch">{{
              $t('pages.system.messageTemplate.reset')
            }}</ElButton>
          </div>
          <div class="mt-actions">
            <ElButton
              data-gate-action="create"
              v-perm="'sys:message:manage'"
              type="primary"
              @click="showDialog('add')"
              ><ArtSvgIcon icon="ri:add-line" class="btn-icon" />{{
                $t('pages.system.messageTemplate.addBtn')
              }}</ElButton
            >
            <ElButton
              data-gate-action="delete"
              v-perm="'sys:message:manage'"
              type="danger"
              :disabled="!selectedRows.length"
              plain
              @click="deleteSelected"
              ><ArtSvgIcon icon="ri:delete-bin-line" class="btn-icon" />{{
                $t('pages.system.messageTemplate.deleteSelected')
              }}</ElButton
            >
          </div>
        </div>

        <div class="mt-table-wrap">
          <ElTable
            v-loading="loading"
            :data="tableData"
            height="100%"
            :empty-text="emptyText"
            @selection-change="onSelectionChange"
          >
            <ElTableColumn
              type="selection"
              width="48"
              :fixed="narrow ? false : 'left'"
              :selectable="canSelect"
            />
            <ElTableColumn
              prop="code"
              :label="$t('pages.system.messageTemplate.colCode')"
              width="156"
              :fixed="narrow ? false : 'left'"
              class-name="font-mono-code"
              show-overflow-tooltip
            />
            <ElTableColumn
              prop="title"
              :label="$t('pages.system.messageTemplate.titleLabel')"
              min-width="220"
              show-overflow-tooltip
            />
            <ElTableColumn
              :label="$t('pages.system.messageTemplate.colOperation')"
              width="164"
              :fixed="narrow ? false : 'right'"
            >
              <template #default="{ row }">
                <ElButton
                  data-gate-action="edit"
                  v-perm="'sys:message:manage'"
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
                  v-perm="'sys:message:manage'"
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

        <div class="mt-pager">
          <ElPagination
            v-model:current-page="pageNum"
            v-model:page-size="pageSize"
            :page-sizes="[10, 20, 50, 100]"
            :total="total"
            :layout="narrow ? 'total, prev, pager, next' : 'total, sizes, prev, pager, next'"
            background
            @current-change="loadData"
            @size-change="handleSizeChange"
          />
        </div>
      </div>
    </ElCard>

    <ElDialog
      v-model="dialogVisible"
      :title="
        form.id
          ? $t('pages.system.messageTemplate.editTitle')
          : $t('pages.system.messageTemplate.addBtn')
      "
      width="min(560px, 94vw)"
      align-center
      :close-on-click-modal="false"
    >
      <ElForm ref="formRef" :model="form" :rules="rules" label-width="auto">
        <ElFormItem :label="$t('pages.system.messageTemplate.codeLabel')" prop="code">
          <ElInput
            v-model="form.code"
            :disabled="!!form.id"
            :placeholder="$t('pages.system.messageTemplate.codePlaceholder')"
          />
        </ElFormItem>
        <ElFormItem :label="$t('pages.system.messageTemplate.titleLabel')" prop="title">
          <ElInput
            v-model="form.title"
            maxlength="255"
            :placeholder="
              $t('pages.system.messageTemplate.titlePlaceholder', {
                key: '{key}',
                name: '{name}'
              })
            "
          />
        </ElFormItem>
        <ElFormItem :label="$t('pages.system.messageTemplate.contentLabel')" prop="content">
          <ElInput
            v-model="form.content"
            type="textarea"
            :rows="4"
            maxlength="20000"
            :placeholder="
              $t('pages.system.messageTemplate.contentPlaceholder', {
                key: '{key}',
                name: '{name}',
                role: '{role}'
              })
            "
          />
        </ElFormItem>
      </ElForm>
      <template #footer>
        <ElButton
          data-gate-ignore="shell"
          :disabled="dialogSaving"
          @click="dialogVisible = false"
          >{{ $t('common.cancel') }}</ElButton
        >
        <ElButton data-gate-action="edit" type="primary" :loading="dialogSaving" @click="submit">{{
          $t('pages.system.messageTemplate.submitBtn')
        }}</ElButton>
      </template>
    </ElDialog>
  </div>
</template>

<script setup lang="ts">
  import { computed, onMounted, reactive, ref } from 'vue'
  import { useWindowSize } from '@vueuse/core'
  import type { FormInstance, FormRules } from 'element-plus'
  import { ElMessage, ElMessageBox } from 'element-plus'
  import { useI18n } from 'vue-i18n'
  import { fetchMsgTemplatePage, fetchRemoveMsgTemplate, fetchSaveMsgTemplate } from '@/api/message'

  defineOptions({ name: 'MessageTemplate' })

  const { t } = useI18n()
  const { width: winWidth } = useWindowSize()
  const narrow = computed(() => winWidth.value <= 768)
  const BUILTIN = new Set(['welcome'])
  const tableData = ref<any[]>([])
  const loading = ref(false)
  const keyword = ref('')
  const filtering = ref(false)
  const selectedRows = ref<any[]>([])
  const pageNum = ref(1)
  const pageSize = ref(10)
  const total = ref(0)
  const dialogVisible = ref(false)
  const dialogSaving = ref(false)
  const formRef = ref<FormInstance>()
  const form = reactive({ id: undefined as string | undefined, code: '', title: '', content: '' })

  const emptyText = computed(() =>
    filtering.value
      ? t('pages.system.messageTemplate.emptySearch')
      : t('pages.system.messageTemplate.emptyList')
  )
  const canSelect = (row: { code?: string }) => !BUILTIN.has(row.code || '')
  const rules = computed<FormRules>(() => ({
    code: [
      { required: true, message: t('pages.system.messageTemplate.ruleCode'), trigger: 'blur' },
      {
        pattern: /^[a-z][a-z0-9_]{0,63}$/,
        message: t('pages.system.messageTemplate.ruleCodeFormat'),
        trigger: 'blur'
      }
    ],
    title: [
      { required: true, message: t('pages.system.messageTemplate.ruleTitle'), trigger: 'blur' }
    ]
  }))

  const loadData = async () => {
    loading.value = true
    try {
      const res = await fetchMsgTemplatePage({
        pageNum: pageNum.value,
        pageSize: pageSize.value,
        name: filtering.value ? keyword.value.trim() : undefined
      })
      tableData.value = res?.records || []
      total.value = res?.totalRow ?? 0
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

  const handleSizeChange = () => {
    pageNum.value = 1
    loadData()
  }

  const onSelectionChange = (rows: any[]) => {
    selectedRows.value = rows
  }

  const showDialog = (type: 'add' | 'edit', row?: any) => {
    Object.assign(form, {
      id: type === 'edit' ? row.id : undefined,
      code: type === 'edit' ? row.code : '',
      title: type === 'edit' ? row.title : '',
      content: type === 'edit' ? row.content || '' : ''
    })
    dialogVisible.value = true
    nextTick(() => formRef.value?.clearValidate())
  }

  const submit = async () => {
    const valid = await formRef.value?.validate().catch(() => false)
    if (!valid) return
    dialogSaving.value = true
    try {
      await fetchSaveMsgTemplate({ ...form })
      dialogVisible.value = false
      await loadData()
    } catch {
      /* 失败提示由请求层展示，弹窗保持打开方便修正 */
    } finally {
      dialogSaving.value = false
    }
  }

  const deleteRow = async (row: any) => {
    try {
      await ElMessageBox.confirm(
        t('pages.system.messageTemplate.deleteConfirm', { name: row.title }),
        t('pages.system.messageTemplate.deleteTitle'),
        { type: 'warning' }
      )
    } catch {
      return
    }
    try {
      await fetchRemoveMsgTemplate([row.id])
      await loadData()
    } catch {
      /* 失败提示由请求层展示 */
    }
  }

  const deleteSelected = async () => {
    if (!selectedRows.value.length) {
      ElMessage.warning(t('pages.system.messageTemplate.deleteEmpty'))
      return
    }
    try {
      await ElMessageBox.confirm(
        t('pages.system.messageTemplate.deleteBatchConfirm', { count: selectedRows.value.length }),
        t('pages.system.messageTemplate.deleteTitle'),
        { type: 'warning' }
      )
    } catch {
      return
    }
    try {
      await fetchRemoveMsgTemplate(selectedRows.value.map((row) => row.id))
      await loadData()
    } catch {
      /* 失败提示由请求层展示 */
    }
  }

  onMounted(loadData)
</script>

<style lang="scss" scoped>
  .mt-body {
    display: flex;
    flex-direction: column;
    height: 100%;
  }

  .mt-table-wrap {
    flex: 1;
    min-height: 0;
  }

  .mt-toolbar {
    display: flex;
    flex-wrap: wrap;
    gap: 8px 12px;
    align-items: center;
    justify-content: space-between;
    margin-bottom: 12px;
  }

  .mt-filters,
  .mt-actions {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    align-items: center;
  }

  .mt-toolbar :deep(.el-button + .el-button) {
    margin-left: 0;
  }

  .mt-search {
    width: 220px;
  }

  .mt-pager {
    display: flex;
    justify-content: flex-end;
    margin-top: 12px;
  }
</style>
