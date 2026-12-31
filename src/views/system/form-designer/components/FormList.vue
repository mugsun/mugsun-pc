<template>
  <ElCard class="art-table-card">
    <div class="form-toolbar">
      <ElInput
        v-model="keyword"
        clearable
        class="form-keyword"
        :placeholder="$t('pages.system.formDesigner.searchPlaceholder')"
        @keyup.enter="emit('search')"
        @clear="emit('search')"
      />
      <ElButton data-gate-action="query" @click="emit('search')"
        ><ArtSvgIcon icon="ri:search-line" class="btn-icon" />{{
          $t('pages.system.formDesigner.search')
        }}</ElButton
      >
      <ElButton data-gate-action="query" @click="emit('reset')">{{
        $t('table.searchBar.reset')
      }}</ElButton>
      <ElButton
        data-gate-action="create"
        v-perm="'sys:form:save'"
        type="primary"
        @click="emit('create')"
        ><ArtSvgIcon icon="ri:add-line" class="btn-icon" />{{
          $t('pages.system.formDesigner.createForm')
        }}</ElButton
      >
    </div>

    <!-- 表格自由增长：包一层 flex:1 定高壳内部滚动，防矮视口裁切 -->
    <div class="form-table-wrap">
      <ElTable :data="tableData" height="100%" v-loading="loading">
        <template #empty>
          <span v-if="!loading">{{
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
                @click="emit('design', row as FormRow)"
                ><ArtSvgIcon icon="ri:edit-line" class="btn-icon" />{{
                  $t('pages.system.formDesigner.design')
                }}</ElButton
              >
              <ElButton
                data-gate-action="edit"
                link
                type="success"
                @click="emit('fill', row as FormRow)"
                ><ArtSvgIcon icon="ri:draft-line" class="btn-icon" />{{
                  $t('pages.system.formDesigner.fill')
                }}</ElButton
              >
              <ArtButtonMore
                :list="moreActions"
                :text="$t('common.more')"
                @click="(item) => emit('more', item, row as FormRow)"
              />
            </div>
          </template>
        </ElTableColumn>
      </ElTable>
    </div>
    <div v-if="total > 0" class="form-pager">
      <ElPagination
        v-model:current-page="current"
        v-model:page-size="size"
        background
        :page-sizes="[10, 20, 50, 100]"
        layout="total, sizes, prev, pager, next"
        :total="total"
        @current-change="emit('load')"
        @size-change="emit('resize')"
      />
    </div>
  </ElCard>
</template>

<script setup lang="ts">
  import type { FormRow } from '../form-types'
  import { computed } from 'vue'
  import { useWindowSize } from '@vueuse/core'
  import ArtButtonMore, {
    type ButtonMoreItem
  } from '@/components/core/forms/art-button-more/index.vue'

  defineProps<{
    tableData: FormRow[]
    loading: boolean
    total: number
    moreActions: ButtonMoreItem[]
  }>()
  const keyword = defineModel<string>('keyword', { required: true })

  const current = defineModel<number>('current', { required: true })
  const size = defineModel<number>('size', { required: true })
  const emit = defineEmits<{
    search: []
    reset: []
    create: []
    load: []
    resize: []
    design: [row: FormRow]
    fill: [row: FormRow]
    more: [action: ButtonMoreItem, row: FormRow]
  }>()
  const { width: viewportWidth } = useWindowSize()
  const fixedLeft = computed(() => (viewportWidth.value >= 768 ? 'left' : false))
  const fixedRight = computed(() => (viewportWidth.value >= 768 ? 'right' : false))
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

  .op-actions {
    display: inline-flex;
    gap: 4px;
    align-items: center;
  }

  .op-actions :deep(.el-button + .el-button) {
    margin-left: 0;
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
