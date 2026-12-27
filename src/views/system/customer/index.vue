<!-- 客户管理（演示业务，对接 /system/customer）：数据按当前租户的独立数据源路由 -->
<template>
  <div class="customer-page art-full-height">
    <ElCard class="art-table-card">
      <div class="customer-toolbar">
        <div class="customer-filters">
          <ElInput
            v-model="keyword"
            clearable
            :placeholder="$t('pages.system.customer.searchPlaceholder')"
            style="width: 220px"
            @keyup.enter="search"
            @clear="search"
          />
          <ElButton data-gate-action="query" type="primary" plain @click="search"
            ><ArtSvgIcon icon="ri:search-line" class="btn-icon" />{{
              $t('pages.system.customer.search')
            }}</ElButton
          >
          <ElButton data-gate-action="query" @click="resetSearch">{{
            $t('common.reset')
          }}</ElButton>
        </div>
        <div class="customer-actions">
          <ElButton
            data-gate-action="create"
            v-perm="'sys:customer:save'"
            type="primary"
            @click="showCreate"
            ><ArtSvgIcon icon="ri:add-line" class="btn-icon" />{{
              $t('pages.system.customer.create')
            }}</ElButton
          >
        </div>
      </div>

      <!-- 表格为自由增长内容：art-table-card 卡片体是 height:100%+overflow:hidden 裁剪，
           内部须自备滚动，否则矮视口下底部行被切断且不可达（同 track/user 修法） -->
      <div v-loading="loading" class="customer-table-wrap">
        <ElTable :data="tableData" height="100%">
          <template #empty>
            <span>{{
              keyword.trim()
                ? $t('pages.system.customer.emptySearch')
                : $t('pages.system.customer.emptyList')
            }}</span>
          </template>
          <ElTableColumn
            type="index"
            :label="$t('table.column.index')"
            width="64"
            :fixed="narrow ? false : 'left'"
          />
          <ElTableColumn
            prop="tenantId"
            :label="$t('pages.system.customer.tenant')"
            width="112"
            :fixed="narrow ? false : 'left'"
            class-name="font-mono-code"
          />
          <ElTableColumn
            prop="name"
            :label="$t('pages.system.customer.name')"
            min-width="160"
            :fixed="narrow ? false : 'left'"
            show-overflow-tooltip
          />
          <ElTableColumn
            prop="phone"
            :label="$t('pages.system.customer.phone')"
            min-width="140"
            class-name="font-mono-code tabular-nums"
            show-overflow-tooltip
          />
          <ElTableColumn
            prop="remark"
            :label="$t('pages.system.customer.remark')"
            min-width="160"
            show-overflow-tooltip
          />
          <ElTableColumn
            :label="$t('pages.system.customer.actions')"
            width="168"
            :fixed="narrow ? false : 'right'"
          >
            <template #default="{ row }">
              <ElButton
                data-gate-action="edit"
                v-perm="'sys:customer:save'"
                link
                type="primary"
                @click="showEdit(row)"
                ><ArtSvgIcon icon="ri:edit-line" class="btn-icon" />{{
                  $t('pages.system.customer.edit')
                }}</ElButton
              >
              <ElButton
                data-gate-action="delete"
                v-perm="'sys:customer:remove'"
                link
                type="danger"
                @click="remove(row)"
                ><ArtSvgIcon icon="ri:delete-bin-line" class="btn-icon" />{{
                  $t('pages.system.customer.delete')
                }}</ElButton
              >
            </template>
          </ElTableColumn>
        </ElTable>
      </div>

      <!-- 分页器放滚动区外并禁止收缩：翻页始终可见可达（同 mail-template 范式） -->
      <div class="customer-pager">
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
    </ElCard>

    <ElDialog
      v-model="dialogVisible"
      :title="form.id ? $t('pages.system.customer.editTitle') : $t('pages.system.customer.create')"
      width="min(500px, 94vw)"
      align-center
      destroy-on-close
      :close-on-click-modal="false"
    >
      <ElForm ref="formRef" :model="form" :rules="rules" label-width="auto">
        <ElFormItem :label="$t('pages.system.customer.name')" prop="name">
          <ElInput v-model="form.name" :placeholder="$t('pages.system.customer.namePlaceholder')" />
        </ElFormItem>
        <ElFormItem :label="$t('pages.system.customer.phone')" prop="phone">
          <ElInput
            v-model="form.phone"
            :placeholder="$t('pages.system.customer.phonePlaceholder')"
          />
        </ElFormItem>
        <ElFormItem :label="$t('pages.system.customer.remark')">
          <ElInput
            v-model="form.remark"
            type="textarea"
            :placeholder="$t('pages.system.customer.remarkPlaceholder')"
          />
        </ElFormItem>
      </ElForm>
      <template #footer>
        <ElButton data-gate-ignore="shell" @click="dialogVisible = false">{{
          $t('common.cancel')
        }}</ElButton>
        <ElButton data-gate-action="edit" type="primary" :loading="dialogSaving" @click="submit">{{
          $t('pages.system.customer.save')
        }}</ElButton>
      </template>
    </ElDialog>
  </div>
</template>

<script setup lang="ts">
  import { computed, ref, reactive, onMounted, onDeactivated, onBeforeUnmount } from 'vue'
  import { useWindowSize } from '@vueuse/core'
  import { useI18n } from 'vue-i18n'
  import { onBeforeRouteLeave } from 'vue-router'
  import type { FormInstance, FormRules } from 'element-plus'
  import { ElMessageBox } from 'element-plus'
  import { fetchCustomerPage, fetchSubmitCustomer, fetchRemoveCustomer } from '@/api/datasource'

  defineOptions({ name: 'Customer' })

  const { t } = useI18n()
  const { width: viewportWidth } = useWindowSize()
  const narrow = computed(() => viewportWidth.value <= 768)

  const tableData = ref<any[]>([])
  const loading = ref(false)
  const pageNum = ref(1)
  const pageSize = ref(10)
  const keyword = ref('')
  const total = ref(0)
  const dialogVisible = ref(false)
  const dialogSaving = ref(false)
  const formRef = ref<FormInstance>()

  const form = reactive<Record<string, any>>({ id: undefined, name: '', phone: '', remark: '' })

  const rules = computed<FormRules>(() => ({
    name: [
      { required: true, message: t('pages.system.customer.namePlaceholder'), trigger: 'blur' },
      { max: 64, message: '客户名称不能超过 64 个字符', trigger: 'blur' }
    ],
    phone: [{ max: 32, message: '联系电话不能超过 32 个字符', trigger: 'blur' }]
  }))

  const loadData = async (): Promise<void> => {
    loading.value = true
    try {
      const resp = await fetchCustomerPage({
        pageNum: pageNum.value,
        pageSize: pageSize.value,
        name: keyword.value.trim() || undefined
      })
      tableData.value = resp?.records ?? []
      total.value = resp?.totalRow ?? 0
    } catch {
      /* http 拦截器已弹错 */
    } finally {
      loading.value = false
    }
  }

  const search = (): void => {
    pageNum.value = 1
    loadData()
  }

  const resetSearch = (): void => {
    keyword.value = ''
    pageNum.value = 1
    loadData()
  }

  const onSizeChange = (): void => {
    pageNum.value = 1
    loadData()
  }

  onMounted(loadData)

  const showCreate = (): void => {
    Object.assign(form, { id: undefined, name: '', phone: '', remark: '' })
    dialogVisible.value = true
  }

  const showEdit = (row: Record<string, any>): void => {
    Object.assign(form, {
      id: row.id,
      name: row.name,
      phone: row.phone,
      remark: row.remark
    })
    dialogVisible.value = true
  }

  const submit = async (): Promise<void> => {
    if (!formRef.value) return
    await formRef.value.validate(async (valid) => {
      if (!valid) return
      dialogSaving.value = true
      try {
        await fetchSubmitCustomer({ ...form })
        dialogVisible.value = false
        loadData()
      } catch {
        /* http 拦截器已弹错 */
      } finally {
        dialogSaving.value = false
      }
    })
  }

  const remove = (row: any): void => {
    ElMessageBox.confirm(
      t('pages.system.customer.confirmDelete', { name: row.name }),
      t('pages.system.customer.deleteTitle'),
      {
        confirmButtonText: t('common.confirm'),
        cancelButtonText: t('common.cancel'),
        type: 'warning'
      }
    )
      .then(async () => {
        await fetchRemoveCustomer(row.id)
        loadData()
      })
      .catch(() => {
        /* cancel */
      })
  }

  const closeOverlays = (): void => {
    dialogVisible.value = false
    ElMessageBox.close()
  }

  onDeactivated(closeOverlays)
  onBeforeRouteLeave(() => {
    closeOverlays()
  })
  onBeforeUnmount(closeOverlays)
</script>

<style scoped>
  /* 卡片体改为纵向 flex，表格滚动区占满剩余高度（滚动区见模板注释） */
  .customer-page :deep(.art-table-card > .el-card__body) {
    display: flex;
    flex-direction: column;
  }

  .customer-toolbar {
    display: flex;
    flex-shrink: 0;
    flex-wrap: wrap;
    gap: 8px 12px;
    align-items: center;
    justify-content: space-between;
    margin-bottom: 12px;
  }

  .customer-filters,
  .customer-actions {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    align-items: center;
  }

  .customer-toolbar :deep(.el-button + .el-button) {
    margin-left: 0;
  }

  .customer-table-wrap {
    flex: 1;
    min-height: 0;
  }

  .customer-pager {
    display: flex;
    flex-shrink: 0;
    justify-content: flex-end;
    margin-top: 12px;
  }
</style>
