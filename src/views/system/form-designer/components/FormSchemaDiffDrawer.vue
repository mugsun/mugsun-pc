<template>
  <ElDrawer
    v-model="diffVisible"
    :title="fdText('preview')"
    size="min(520px, 96vw)"
    append-to-body
    destroy-on-close
  >
    <template v-if="schemaDiff">
      <div class="fd-status" role="group" :aria-label="t('c6LowcodeSlim.form.diffSummary')">
        <ElTag v-for="group in diffGroups" :key="group.key" :type="group.type">
          {{ group.mark }} {{ fdText(group.key) }} {{ schemaDiff.counts[group.key] }}
        </ElTag>
      </div>
      <ElAlert
        v-if="schemaDiff.optionChanged"
        type="info"
        :closable="false"
        :title="fdText('optionChanged')"
      />
      <ElAlert
        v-if="schemaDiff.structureChanged"
        type="warning"
        :closable="false"
        :title="fdText('structureChanged')"
      />
      <p
        v-if="
          !schemaDiff.optionChanged &&
          !schemaDiff.structureChanged &&
          !diffGroups.some((group) => schemaDiff?.counts[group.key])
        "
        >{{ fdText('unchanged') }}</p
      >
      <template v-for="group in diffGroups" :key="group.key">
        <article v-for="change in schemaDiff[group.key]" :key="change.field" class="fd-change">
          <strong>{{ group.mark }} {{ change.field }}</strong>
          <p v-if="change.changedProps.length"
            >{{ fdText('changed') }} · {{ change.changedProps.join(', ') }}</p
          >
          <p v-if="change.before">{{ fdText('before') }} · {{ describeField(change.before) }}</p>
          <p v-if="change.after">{{ fdText('after') }} · {{ describeField(change.after) }}</p>
        </article>
      </template>
    </template>
  </ElDrawer>
</template>

<script setup lang="ts">
  import { useI18n } from 'vue-i18n'
  import { diffGroups, type FieldSummary, type SchemaDiff } from '../composables/useFormSchemaDiff'
  defineProps<{ schemaDiff?: SchemaDiff }>()
  const diffVisible = defineModel<boolean>({ required: true })
  const { t } = useI18n()
  const fdText = (key: string) => t(`c5LowcodeFlow.formDesigner.${key}`)
  const describeField = (field: FieldSummary) =>
    [
      field.title,
      field.type,
      fdText(field.required ? 'required' : 'optional'),
      fdText('options') + ' ' + field.optionsCount
    ]
      .filter(Boolean)
      .join(' · ')
</script>

<style scoped lang="scss">
  .fd-status {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    align-items: center;
    font-size: 13px;
    color: var(--el-text-color-regular);
  }

  .fd-change {
    padding: 12px;
    margin-top: 12px;
    color: var(--el-text-color-primary);
    overflow-wrap: anywhere;
    background: var(--el-fill-color-lighter);
    border: 1px solid var(--el-border-color);
    border-radius: 8px;

    p {
      margin: 8px 0 0;
      font-size: 13px;
      color: var(--el-text-color-regular);
    }
  }
</style>
