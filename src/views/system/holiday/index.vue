<!-- 节假日与工作日日历管理（对接后端 /system/holiday） -->
<template>
  <div class="holiday-page art-full-height">
    <ElCard class="holiday-tool-card">
      <div class="holiday-calc-bar">
        <div class="calc-group">
          <span class="calc-label">{{ $t('pages.system.holiday.quickCheck') }}</span>
          <ElDatePicker
            v-model="checkDate"
            type="date"
            value-format="YYYY-MM-DD"
            class="calc-date"
            :clearable="false"
            @change="runCheck"
          />
          <ElInputNumber
            v-model="offsetDays"
            :min="-100"
            :max="100"
            controls-position="right"
            class="calc-offset"
            @change="runAddWorkdays"
          />
          <ElButton
            data-gate-action="edit"
            type="primary"
            plain
            :loading="checking"
            @click="runCheckAndOffset"
            >{{ $t('pages.system.holiday.calcBtn') }}</ElButton
          >
        </div>
        <div v-if="checkResult" class="calc-result">
          <ElTag :type="dayTagType(checkResult.dayType)" class="nowrap-tag">
            {{ dayStatusLabel(checkResult.dayType) }}
          </ElTag>
          <span v-if="checkResult.holidayName" class="calc-name">{{
            checkResult.holidayName
          }}</span>
          <span v-if="targetDateText" class="calc-target">{{ targetDateText }}</span>
        </div>
      </div>
    </ElCard>

    <ElCard class="art-table-card holiday-list-card">
      <ArtTableHeader
        :loading="loading"
        layout="refresh,size,fullscreen,settings"
        class="holiday-header"
        @refresh="loadPage()"
      >
        <template #left>
          <ElSelect
            v-model="search.year"
            clearable
            class="holiday-year-select"
            :placeholder="$t('pages.system.holiday.colYear')"
            @change="loadPage(1)"
          >
            <ElOption v-for="y in yearOptions" :key="y" :value="y" :label="String(y)" />
          </ElSelect>
          <ElSelect
            v-model="search.dayType"
            clearable
            class="holiday-type-select"
            :placeholder="$t('pages.system.holiday.colType')"
            @change="loadPage(1)"
          >
            <ElOption value="HOLIDAY" :label="$t('pages.system.holiday.typeHoliday')" />
            <ElOption value="WORKDAY" :label="$t('pages.system.holiday.typeAdjusted')" />
          </ElSelect>
          <ElInput
            v-model="search.name"
            clearable
            class="holiday-input"
            :placeholder="$t('pages.system.holiday.searchName')"
            @keyup.enter="loadPage(1)"
            @clear="loadPage(1)"
          />
          <ElButton data-gate-action="query" type="primary" plain @click="loadPage(1)"
            ><ArtSvgIcon icon="ri:search-line" class="btn-icon" />{{
              $t('common.search')
            }}</ElButton
          >
          <ElButton data-gate-action="query" @click="resetSearch">{{
            $t('common.reset')
          }}</ElButton>
          <ElDropdown v-if="presetYears.length" v-perm="'sys:holiday:save'" @command="importYear">
            <ElButton data-gate-ignore="shell" :loading="importing"
              ><ArtSvgIcon icon="ri:download-line" class="btn-icon" />{{
                $t('pages.system.holiday.importBtn')
              }}</ElButton
            >
            <template #dropdown>
              <ElDropdownMenu>
                <ElDropdownItem v-for="y in presetYears" :key="y" :command="y">
                  {{ $t('pages.system.holiday.importYearItem', { year: y }) }}
                </ElDropdownItem>
              </ElDropdownMenu>
            </template>
          </ElDropdown>
          <ElButton
            data-gate-action="edit"
            v-perm="'sys:holiday:save'"
            type="primary"
            @click="openEdit()"
            ><ArtSvgIcon icon="ri:add-line" class="btn-icon" />{{
              $t('pages.system.holiday.addBtn')
            }}</ElButton
          >
        </template>
      </ArtTableHeader>

      <div class="holiday-table-scroll">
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
            width="64"
            :fixed="narrow ? false : 'left'"
            :label="$t('pages.system.holiday.colIndex')"
          />
          <ElTableColumn
            prop="holidayDate"
            :label="$t('pages.system.holiday.colDate')"
            width="136"
            :fixed="narrow ? false : 'left'"
            class-name="tabular-nums"
          />
          <ElTableColumn
            prop="holidayYear"
            :label="$t('pages.system.holiday.colYear')"
            width="84"
            align="center"
            class-name="tabular-nums"
          />
          <ElTableColumn
            prop="holidayName"
            :label="$t('pages.system.holiday.colName')"
            min-width="160"
            show-overflow-tooltip
          />
          <ElTableColumn :label="$t('pages.system.holiday.colType')" width="156" align="center">
            <template #default="{ row }">
              <ElTag :type="row.dayType === 'HOLIDAY' ? 'danger' : 'warning'" class="nowrap-tag">
                {{
                  row.dayType === 'HOLIDAY'
                    ? $t('pages.system.holiday.typeHoliday')
                    : $t('pages.system.holiday.typeAdjusted')
                }}
              </ElTag>
            </template>
          </ElTableColumn>
          <ElTableColumn
            prop="remark"
            :label="$t('pages.system.holiday.colRemark')"
            min-width="160"
            show-overflow-tooltip
          >
            <template #default="{ row }">{{ row.remark || '-' }}</template>
          </ElTableColumn>
          <ElTableColumn
            :label="$t('pages.system.holiday.colOperation')"
            width="168"
            :fixed="narrow ? false : 'right'"
          >
            <template #default="{ row }">
              <ElButton
                data-gate-action="edit"
                v-perm="'sys:holiday:save'"
                link
                type="primary"
                @click="openEdit(row)"
                ><ArtSvgIcon icon="ri:edit-line" class="btn-icon" />{{
                  $t('common.edit')
                }}</ElButton
              >
              <ElButton
                data-gate-action="delete"
                v-perm="'sys:holiday:remove'"
                link
                type="danger"
                @click="removeRow(row)"
                ><ArtSvgIcon icon="ri:delete-bin-line" class="btn-icon" />{{
                  $t('common.delete')
                }}</ElButton
              >
            </template>
          </ElTableColumn>
          <template #empty>
            <span>{{ $t('pages.system.holiday.empty') }}</span>
          </template>
        </ElTable>
      </div>

      <div class="holiday-pagination">
        <ElPagination
          v-model:current-page="page.pageNum"
          v-model:page-size="page.pageSize"
          :total="page.total"
          :page-sizes="[20, 50, 100]"
          :layout="narrow ? 'total, prev, pager, next' : 'total, sizes, prev, pager, next'"
          @current-change="loadPage"
          @size-change="() => loadPage(1)"
        />
      </div>
    </ElCard>

    <ElDialog
      v-model="dialogVisible"
      :before-close="beforeClose"
      :title="form.id ? $t('pages.system.holiday.editTitle') : $t('pages.system.holiday.addBtn')"
      width="min(480px, 94vw)"
      align-center
      destroy-on-close
      :close-on-click-modal="false"
    >
      <ElForm ref="formRef" :model="form" :rules="formRules" label-width="auto">
        <ElFormItem :label="$t('pages.system.holiday.colDate')" prop="holidayDate">
          <ElDatePicker
            v-model="form.holidayDate"
            type="date"
            value-format="YYYY-MM-DD"
            style="width: 100%"
            :placeholder="$t('pages.system.holiday.datePlaceholder')"
          />
        </ElFormItem>
        <ElFormItem :label="$t('pages.system.holiday.colName')" prop="holidayName">
          <ElInput
            v-model="form.holidayName"
            maxlength="64"
            :placeholder="$t('pages.system.holiday.namePlaceholder')"
          />
        </ElFormItem>
        <ElFormItem :label="$t('pages.system.holiday.colType')" prop="dayType">
          <ElRadioGroup v-model="form.dayType">
            <ElRadio value="HOLIDAY">{{ $t('pages.system.holiday.typeHoliday') }}</ElRadio>
            <ElRadio value="WORKDAY">{{ $t('pages.system.holiday.typeAdjusted') }}</ElRadio>
          </ElRadioGroup>
        </ElFormItem>
        <ElFormItem :label="$t('pages.system.holiday.colRemark')">
          <ElInput
            v-model="form.remark"
            type="textarea"
            :rows="2"
            maxlength="255"
            :placeholder="$t('pages.system.holiday.remarkPlaceholder')"
          />
        </ElFormItem>
      </ElForm>
      <template #footer>
        <ElButton data-gate-ignore="shell" :disabled="saving" @click="handleCancel">{{
          $t('common.cancel')
        }}</ElButton>
        <ElButton data-gate-action="edit" type="primary" :loading="saving" @click="saveRow">{{
          $t('common.confirm')
        }}</ElButton>
      </template>
    </ElDialog>
  </div>
</template>

<script setup lang="ts">
  import { useFormDirtyGuard } from '@/hooks/core/useFormDirtyGuard'
  import type { FormInstance, FormRules } from 'element-plus'
  import { ElMessageBox } from 'element-plus'
  import { computed, nextTick, onDeactivated, onMounted, reactive, ref } from 'vue'
  import { storeToRefs } from 'pinia'
  import { useWindowSize } from '@vueuse/core'
  import { useI18n } from 'vue-i18n'
  import ArtTableHeader from '@/components/core/tables/art-table-header/index.vue'
  import { useTableStore } from '@/store/modules/table'
  import {
    fetchAddWorkdays,
    fetchCheckHoliday,
    fetchHolidayPage,
    fetchHolidayPresetYears,
    fetchInitHolidayYear,
    fetchRemoveHoliday,
    fetchSaveHoliday,
    type HolidayDayInfo
  } from '@/api/holiday'

  defineOptions({ name: 'Holiday' })

  const { t } = useI18n()
  const { width: viewportWidth } = useWindowSize()
  const narrow = computed(() => viewportWidth.value <= 768)
  const { isBorder, isZebra, tableSize, isHeaderBackground } = storeToRefs(useTableStore())
  const headerCellStyle = computed(() => ({
    background: isHeaderBackground.value ? 'var(--art-table-header-bg)' : 'var(--default-box-color)'
  }))

  const loading = ref(false)
  const saving = ref(false)
  const importing = ref(false)
  const checking = ref(false)
  const dialogVisible = ref(false)
  const formRef = ref<FormInstance>()

  const rows = ref<any[]>([])
  const presetYears = ref<number[]>([2025, 2026])
  const yearOptions = computed(() => {
    const base = new Set<number>([2025, 2026, 2027, 2028, ...presetYears.value])
    return Array.from(base).sort((a, b) => b - a)
  })

  const page = reactive({ pageNum: 1, pageSize: 20, total: 0 })
  const search = reactive<{ year: number | undefined; dayType: string; name: string }>({
    year: 2026,
    dayType: '',
    name: ''
  })

  const checkDate = ref('2026-10-01')
  const offsetDays = ref(3)
  const checkResult = ref<HolidayDayInfo | null>(null)
  const targetDate = ref('')

  const targetDateText = computed(() =>
    targetDate.value
      ? t('pages.system.holiday.offsetResult', {
          days: offsetDays.value,
          target: targetDate.value
        })
      : ''
  )

  const form = reactive({
    id: undefined as number | string | undefined,
    holidayDate: '',
    holidayName: '',
    dayType: 'HOLIDAY',
    remark: ''
  })

  const { markClean, beforeClose } = useFormDirtyGuard(() => form, {
    enabled: dialogVisible
  })
  const handleCancel = () =>
    beforeClose(() => {
      dialogVisible.value = false
    })

  const formRules = computed<FormRules>(() => ({
    holidayDate: [
      { required: true, message: t('pages.system.holiday.dateRequired'), trigger: 'change' }
    ],
    holidayName: [
      {
        required: true,
        whitespace: true,
        message: t('pages.system.holiday.nameRequired'),
        trigger: 'blur'
      }
    ],
    dayType: [
      { required: true, message: t('pages.system.holiday.typeRequired'), trigger: 'change' }
    ]
  }))

  const dayTagType = (type: string): 'danger' | 'warning' | 'info' | 'success' => {
    switch (type) {
      case 'HOLIDAY':
        return 'danger'
      case 'ADJUSTED_WORKDAY':
        return 'warning'
      case 'WEEKEND':
        return 'info'
      default:
        return 'success'
    }
  }

  const dayStatusLabel = (type: string): string => {
    switch (type) {
      case 'HOLIDAY':
        return t('pages.system.holiday.typeHoliday')
      case 'ADJUSTED_WORKDAY':
        return t('pages.system.holiday.typeAdjusted')
      case 'WEEKEND':
        return t('pages.system.holiday.typeWeekend')
      default:
        return t('pages.system.holiday.typeWorkday')
    }
  }

  const loadPage = async (pageNum?: number): Promise<void> => {
    if (typeof pageNum === 'number') page.pageNum = pageNum
    loading.value = true
    try {
      const resp = await fetchHolidayPage({
        pageNum: page.pageNum,
        pageSize: page.pageSize,
        year: search.year,
        dayType: search.dayType || undefined,
        name: search.name || undefined
      })
      rows.value = resp?.records ?? []
      page.total = Number(resp?.totalRow ?? resp?.total ?? 0)
    } catch {
      /* http 拦截器已弹错 */
    } finally {
      loading.value = false
    }
  }

  const runCheck = async (): Promise<void> => {
    if (!checkDate.value) return
    try {
      checkResult.value = await fetchCheckHoliday(checkDate.value)
    } catch {
      /* http 拦截器已弹错 */
    }
  }

  const runAddWorkdays = async (): Promise<void> => {
    if (!checkDate.value) return
    try {
      const resp = await fetchAddWorkdays(checkDate.value, offsetDays.value)
      targetDate.value = resp?.targetDate ?? ''
    } catch {
      /* http 拦截器已弹错 */
    }
  }

  const runCheckAndOffset = async (): Promise<void> => {
    checking.value = true
    try {
      await Promise.all([runCheck(), runAddWorkdays()])
    } finally {
      checking.value = false
    }
  }

  const resetSearch = (): void => {
    search.year = undefined
    search.dayType = ''
    search.name = ''
    loadPage(1)
  }

  const importYear = async (year: number): Promise<void> => {
    if (importing.value) return
    importing.value = true
    try {
      await fetchInitHolidayYear(year)
      search.year = year
      await loadPage(1)
      await runCheckAndOffset()
    } catch {
      /* http 拦截器已弹错 */
    } finally {
      importing.value = false
    }
  }

  const openEdit = (row?: any): void => {
    form.id = row?.id
    form.holidayDate = row?.holidayDate ?? ''
    form.holidayName = row?.holidayName ?? ''
    form.dayType = row?.dayType ?? 'HOLIDAY'
    form.remark = row?.remark ?? ''
    markClean()
    dialogVisible.value = true
    nextTick(() => formRef.value?.clearValidate())
  }

  const saveRow = async (): Promise<void> => {
    if (saving.value) return
    const valid = await formRef.value?.validate().catch(() => false)
    if (!valid) return
    saving.value = true
    try {
      await fetchSaveHoliday({
        id: form.id,
        holidayDate: form.holidayDate,
        holidayName: form.holidayName.trim(),
        dayType: form.dayType,
        remark: form.remark.trim()
      })
      dialogVisible.value = false
      await loadPage()
      await runCheckAndOffset()
    } catch {
      /* http 拦截器已弹错 */
    } finally {
      saving.value = false
    }
  }

  const removeRow = (row: any): void => {
    ElMessageBox.confirm(
      t('pages.system.holiday.deleteConfirm', {
        date: row.holidayDate,
        name: row.holidayName
      }),
      t('pages.system.holiday.deleteTitle'),
      {
        confirmButtonText: t('common.confirm'),
        cancelButtonText: t('common.cancel'),
        type: 'warning'
      }
    )
      .then(async () => {
        await fetchRemoveHoliday([row.id])
        await loadPage()
        await runCheckAndOffset()
      })
      .catch(() => {})
  }

  onMounted(async () => {
    const years = await fetchHolidayPresetYears().catch(() => [2025, 2026])
    if (Array.isArray(years) && years.length) {
      presetYears.value = years
    }
    await Promise.all([loadPage(1), runCheckAndOffset()])
  })

  onDeactivated(() => {
    dialogVisible.value = false
  })
</script>

<style scoped>
  .holiday-page {
    display: flex;
    flex-direction: column;
    gap: 12px;
    overflow: hidden;
  }

  .holiday-tool-card {
    flex-shrink: 0;
  }

  .holiday-calc-bar {
    display: flex;
    flex-wrap: wrap;
    gap: 12px;
    align-items: center;
    justify-content: space-between;
  }

  .calc-group {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    align-items: center;
  }

  .calc-group :deep(.el-button + .el-button) {
    margin-left: 0;
  }

  .calc-label {
    font-size: 13px;
    font-weight: 500;
    color: var(--el-text-color-regular);
    white-space: nowrap;
  }

  .calc-date {
    width: 150px;
  }

  .calc-offset {
    width: 108px;
  }

  .calc-result {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    align-items: center;
    font-size: 13px;
    color: var(--el-text-color-regular);
  }

  .calc-name {
    font-weight: 600;
    color: var(--el-text-color-primary);
  }

  .calc-target {
    color: var(--el-text-color-secondary);
  }

  .holiday-list-card {
    flex: 1;
    min-height: 0;
  }

  .holiday-list-card :deep(.el-card__body) {
    display: flex;
    flex-direction: column;
    height: 100%;
    overflow: hidden;
  }

  .holiday-header {
    flex-shrink: 0;
    margin-bottom: 12px;
  }

  .holiday-year-select {
    width: 104px;
  }

  .holiday-type-select {
    width: 132px;
  }

  .holiday-input {
    width: 168px;
  }

  .holiday-table-scroll {
    flex: 1;
    min-height: 0;
    overflow: hidden auto;
  }

  .holiday-pagination {
    display: flex;
    flex-shrink: 0;
    justify-content: flex-end;
    margin-top: 12px;
  }

  .nowrap-tag {
    white-space: nowrap;
  }

  @media (width <= 640px) {
    .calc-date,
    .calc-offset,
    .holiday-year-select,
    .holiday-type-select,
    .holiday-input {
      width: 100%;
    }
  }
</style>
