<template>
  <ElRow :gutter="16">
    <ElCol :xs="24" :sm="12">
      <ElFormItem
        :label="$t('pages.system.flowDef.flowCode')"
        prop="flowCode"
        :error="invalidCode ? defText('codeInvalid') : ''"
        :rules="[
          {
            required: true,
            whitespace: true,
            message: t('pages.system.flowDef.flowCodeRequired'),
            trigger: 'blur'
          }
        ]"
      >
        <ElInput v-model="flowCode" :placeholder="$t('pages.system.flowDef.flowCodePlaceholder')" />
      </ElFormItem>
    </ElCol>
    <ElCol :xs="24" :sm="12">
      <ElFormItem
        :label="$t('pages.system.flowDef.flowName')"
        prop="flowName"
        :rules="[
          {
            required: true,
            whitespace: true,
            message: t('pages.system.flowDef.flowNameRequired'),
            trigger: 'blur'
          }
        ]"
      >
        <ElInput v-model="flowName" :placeholder="$t('pages.system.flowDef.flowNamePlaceholder')" />
      </ElFormItem>
    </ElCol>
    <ElCol :span="24">
      <ElFormItem :label="$t('pages.system.flowDef.bindForm')">
        <ElSelect
          v-model="formKey"
          clearable
          filterable
          :placeholder="$t('pages.system.flowDef.bindFormPlaceholder')"
          style="width: 100%"
          @change="emit('formChange')"
        >
          <ElOption v-for="f in forms" :key="f.value" :label="f.label" :value="f.value" />
        </ElSelect>
      </ElFormItem>
    </ElCol>
    <slot />
  </ElRow>
</template>

<script setup lang="ts">
  import { useI18n } from 'vue-i18n'
  import type { DesignOption } from '../design'
  defineProps<{ forms: DesignOption[]; invalidCode: boolean }>()
  const flowCode = defineModel<string>('flowCode', { required: true })
  const flowName = defineModel<string>('flowName', { required: true })
  const formKey = defineModel<string>('formKey', { required: true })
  const emit = defineEmits<{ formChange: [] }>()
  const { t } = useI18n()
  const defText = (key: string, params?: Record<string, unknown>) =>
    t(`c5LowcodeFlow.flowDef.${key}`, params ?? {})
</script>
