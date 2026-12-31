<template>
  <ElForm ref="formRef" :model="form" :rules="formRules" label-width="auto">
    <ElFormItem
      :label="$t('pages.system.rateLimit.colName')"
      prop="ruleName"
      :error="submitted ? requiredErrors.ruleName : undefined"
    >
      <ElInput
        v-model="form.ruleName"
        maxlength="64"
        :placeholder="$t('pages.system.rateLimit.namePlaceholder')"
      />
    </ElFormItem>
    <ElFormItem
      :label="$t('pages.system.rateLimit.colCode')"
      prop="ruleCode"
      :error="submitted ? requiredErrors.ruleCode : undefined"
    >
      <ElInput
        v-model="form.ruleCode"
        maxlength="64"
        :placeholder="$t('pages.system.rateLimit.codePlaceholder')"
      />
    </ElFormItem>
    <ElFormItem
      :label="$t('pages.system.rateLimit.colPath')"
      prop="pathPattern"
      :error="submitted ? requiredErrors.pathPattern : undefined"
    >
      <ElInput
        v-model="form.pathPattern"
        maxlength="128"
        :placeholder="$t('pages.system.rateLimit.pathPlaceholder')"
      />
    </ElFormItem>
    <ElRow :gutter="12">
      <ElCol :xs="24" :sm="12">
        <ElFormItem :label="$t('pages.system.rateLimit.colMethod')" prop="httpMethod">
          <ElSelect v-model="form.httpMethod" style="width: 100%">
            <ElOption value="ALL" label="ALL" />
            <ElOption value="GET" label="GET" />
            <ElOption value="POST" label="POST" />
            <ElOption value="PUT" label="PUT" />
            <ElOption value="DELETE" label="DELETE" />
            <ElOption value="PATCH" label="PATCH" />
          </ElSelect>
        </ElFormItem>
      </ElCol>
      <ElCol :xs="24" :sm="12">
        <ElFormItem :label="$t('pages.system.rateLimit.colDimension')" prop="limitType">
          <ElSelect v-model="form.limitType" style="width: 100%">
            <ElOption value="IP" :label="$t('pages.system.rateLimit.typeIp')" />
            <ElOption value="USER" :label="$t('pages.system.rateLimit.typeUser')" />
            <ElOption value="TENANT" :label="$t('pages.system.rateLimit.typeTenant')" />
            <ElOption value="GLOBAL" :label="$t('pages.system.rateLimit.typeGlobal')" />
          </ElSelect>
        </ElFormItem>
      </ElCol>
    </ElRow>
    <ElRow :gutter="12">
      <ElCol :xs="24" :sm="12">
        <ElFormItem
          :label="$t('pages.system.rateLimit.limitCount')"
          prop="limitCount"
          :error="submitted ? requiredErrors.limitCount : undefined"
        >
          <ElInputNumber v-model="form.limitCount" :min="1" :max="1000000" style="width: 100%" />
        </ElFormItem>
      </ElCol>
      <ElCol :xs="24" :sm="12">
        <ElFormItem
          :label="$t('pages.system.rateLimit.windowSeconds')"
          prop="windowSeconds"
          :error="submitted ? requiredErrors.windowSeconds : undefined"
        >
          <ElInputNumber v-model="form.windowSeconds" :min="1" :max="86400" style="width: 100%" />
        </ElFormItem>
      </ElCol>
    </ElRow>
    <ElFormItem :label="$t('pages.system.rateLimit.colStatus')">
      <ElSwitch v-model="form.status" :active-value="1" :inactive-value="0" />
    </ElFormItem>
    <ElFormItem :label="$t('pages.system.rateLimit.remarkLabel')">
      <ElInput
        v-model="form.remark"
        type="textarea"
        :rows="2"
        maxlength="255"
        :placeholder="$t('pages.system.rateLimit.remarkPlaceholder')"
      />
    </ElFormItem>
  </ElForm>
</template>

<script setup lang="ts">
  import { computed, ref } from 'vue'
  import { useI18n } from 'vue-i18n'
  import type { FormInstance, FormRules } from 'element-plus'
  import type { RateLimitRule } from '@/api/rate-limit'
  const props = defineProps<{ form: Omit<RateLimitRule, 'id'>; submitted: boolean }>()
  const form = props.form
  const formRef = ref<FormInstance>()
  const { t } = useI18n()
  const formRules = computed<FormRules>(() => ({
    ruleName: [
      {
        required: true,
        whitespace: true,
        message: t('pages.system.rateLimit.nameRequired'),
        trigger: 'blur'
      }
    ],
    ruleCode: [
      {
        required: true,
        whitespace: true,
        message: t('pages.system.rateLimit.codeRequired'),
        trigger: 'blur'
      }
    ],
    pathPattern: [
      {
        required: true,
        whitespace: true,
        message: t('pages.system.rateLimit.pathRequired'),
        trigger: 'blur'
      }
    ],
    limitCount: [
      { required: true, message: t('pages.system.rateLimit.quotaRequired'), trigger: 'change' }
    ],
    windowSeconds: [
      { required: true, message: t('pages.system.rateLimit.windowRequired'), trigger: 'change' }
    ]
  }))
  const requiredErrors = computed(() => ({
    ruleName: !form.ruleName?.trim() ? t('pages.system.rateLimit.nameRequired') : '',
    ruleCode: !form.ruleCode?.trim() ? t('pages.system.rateLimit.codeRequired') : '',
    pathPattern: !form.pathPattern?.trim() ? t('pages.system.rateLimit.pathRequired') : '',
    limitCount: !form.limitCount ? t('pages.system.rateLimit.quotaRequired') : '',
    windowSeconds: !form.windowSeconds ? t('pages.system.rateLimit.windowRequired') : ''
  }))

  async function validate() {
    if (Object.values(requiredErrors.value).some(Boolean)) return false
    return formRef.value?.validate()
  }
  defineExpose({ validate, clearValidate: () => formRef.value?.clearValidate() })
</script>
