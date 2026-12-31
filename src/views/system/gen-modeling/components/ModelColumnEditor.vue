<template>
  <ElTable :data="columns" size="small" :aria-label="t('c6LowcodeSlim.model.columns')">
    <ElTableColumn type="index" :label="$t('table.column.index')" width="64" :fixed="fixedLeft" />
    <ElTableColumn
      :label="$t('pages.system.genModeling.colColumnName')"
      min-width="160"
      :fixed="fixedLeft"
    >
      <template #default="{ row }">
        <ElInput v-model="row.columnName" size="small" />
      </template>
    </ElTableColumn>
    <ElTableColumn :label="$t('pages.system.genModeling.colComment')" min-width="150">
      <template #default="{ row }">
        <ElInput v-model="row.columnComment" size="small" />
      </template>
    </ElTableColumn>
    <ElTableColumn :label="$t('pages.system.genModeling.colType')" width="150">
      <template #default="{ row }">
        <ElSelect v-model="row.javaType" size="small">
          <ElOption v-for="kind in javaTypes" :key="kind" :label="kind" :value="kind" />
        </ElSelect>
      </template>
    </ElTableColumn>
    <ElTableColumn :label="$t('pages.system.genModeling.colList')" width="72" align="center">
      <template #default="{ row }">
        <ElCheckbox v-model="row.isList" :true-value="1" :false-value="0" />
      </template>
    </ElTableColumn>
    <ElTableColumn :label="$t('pages.system.genModeling.colRequired')" width="84" align="center">
      <template #default="{ row }">
        <ElCheckbox v-model="row.isRequired" :true-value="1" :false-value="0" />
      </template>
    </ElTableColumn>
    <ElTableColumn :label="$t('pages.system.genModeling.colQuery')" width="76" align="center">
      <template #default="{ row }">
        <ElCheckbox v-model="row.isQuery" :true-value="1" :false-value="0" />
      </template>
    </ElTableColumn>
    <ElTableColumn
      :label="$t('pages.system.genModeling.colOperation')"
      width="172"
      :fixed="fixedRight"
    >
      <template #default="{ $index }">
        <ElButton
          data-gate-ignore="shell"
          link
          size="small"
          :aria-label="t('c5LowcodeGen.ddl.up')"
          :title="t('c5LowcodeGen.ddl.up')"
          :disabled="$index === 0"
          @click="emit('move', $index, -1)"
          ><ArtSvgIcon icon="ri:arrow-up-wide-fill" class="text-[14px]" aria-hidden="true"
        /></ElButton>
        <ElButton
          data-gate-ignore="shell"
          link
          size="small"
          :aria-label="t('c5LowcodeGen.ddl.down')"
          :title="t('c5LowcodeGen.ddl.down')"
          :disabled="$index === columns.length - 1"
          @click="emit('move', $index, 1)"
          ><ArtSvgIcon icon="ri:arrow-down-wide-fill" class="text-[14px]" aria-hidden="true"
        /></ElButton>
        <slot name="remove" :index="$index" />
      </template>
    </ElTableColumn>
  </ElTable>
</template>

<script setup lang="ts">
  import { computed } from 'vue'
  import { useWindowSize } from '@vueuse/core'
  import { useI18n } from 'vue-i18n'
  import type { ModelColumn } from '../ddlRiskGrader'
  defineProps<{ columns: ModelColumn[] }>()
  const emit = defineEmits<{ move: [index: number, step: -1 | 1] }>()
  const { t } = useI18n()
  const { width: viewportWidth } = useWindowSize()
  const fixedLeft = computed(() => (viewportWidth.value >= 768 ? 'left' : false))
  const fixedRight = computed(() => (viewportWidth.value >= 768 ? 'right' : false))
  const javaTypes = [
    'String',
    'Integer',
    'Long',
    'BigDecimal',
    'Double',
    'LocalDateTime',
    'LocalDate'
  ]
</script>
