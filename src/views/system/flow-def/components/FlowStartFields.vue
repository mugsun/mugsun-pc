<template>
  <ElForm :label-width="designLabelWidth">
    <ElFormItem :label="$t('pages.system.flowDef.businessId')" required>
      <ElInput
        v-model="startBusinessId"
        :placeholder="$t('pages.system.flowDef.businessId')"
        style="width: 100%"
      />
    </ElFormItem>
    <template v-if="leave">
      <ElFormItem :label="$t('pages.system.flowDef.leaveStart')" required>
        <ElDatePicker
          v-model="startTime"
          type="datetime"
          value-format="YYYY-MM-DD HH:mm:ss"
          :placeholder="$t('pages.system.flowDef.leaveStart')"
          style="width: 100%"
        />
      </ElFormItem>
      <ElFormItem :label="$t('pages.system.flowDef.leaveEnd')" required>
        <ElDatePicker
          v-model="endTime"
          type="datetime"
          value-format="YYYY-MM-DD HH:mm:ss"
          :placeholder="$t('pages.system.flowDef.leaveEnd')"
          style="width: 100%"
        />
      </ElFormItem>
      <ElFormItem :label="$t('pages.system.flowDef.leaveReason')" required>
        <ElInput
          v-model="reason"
          type="textarea"
          maxlength="500"
          show-word-limit
          :placeholder="$t('pages.system.flowDef.leaveReasonPlaceholder')"
        />
      </ElFormItem>
    </template>
  </ElForm>
</template>

<script setup lang="ts">
  defineProps<{ designLabelWidth: string; leave: boolean }>()
  const startBusinessId = defineModel<string>('businessId', { required: true })
  const startTime = defineModel<string>('startTime', { required: true })
  const endTime = defineModel<string>('endTime', { required: true })
  const reason = defineModel<string>('reason', { required: true })
</script>
