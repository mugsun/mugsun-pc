<!-- 事件定义编辑弹窗（对接后端 /system/track/event-def/submit；仅显示名/描述/负责人/状态可改） -->
<template>
  <ElDialog
    v-model="dialogVisible"
    :title="$t('pages.track.app.editDefTitle')"
    width="min(520px, 94vw)"
    align-center
    destroy-on-close
    :close-on-click-modal="false"
  >
    <ElForm ref="formRef" :model="formData" label-width="96px">
      <ElFormItem :label="$t('pages.track.shared.eventName')">
        <ElInput :model-value="formData.eventName" disabled />
      </ElFormItem>
      <ElFormItem :label="$t('pages.track.app.displayName')" prop="displayName">
        <ElInput
          v-model="formData.displayName"
          :placeholder="$t('pages.track.app.displayNamePlaceholder')"
        />
      </ElFormItem>
      <ElFormItem :label="$t('pages.track.app.description')" prop="description">
        <ElInput
          v-model="formData.description"
          type="textarea"
          :rows="3"
          :placeholder="$t('pages.track.app.descriptionPlaceholder')"
        />
      </ElFormItem>
      <ElFormItem :label="$t('pages.track.app.owner')" prop="owner">
        <ElInput v-model="formData.owner" :placeholder="$t('pages.track.app.ownerPlaceholder')" />
      </ElFormItem>
      <ElFormItem :label="$t('pages.track.shared.enabled')" prop="status">
        <ElSwitch v-model="formData.status" :active-value="1" :inactive-value="0" />
      </ElFormItem>
    </ElForm>
    <template #footer>
      <div class="dialog-footer">
        <ElButton data-gate-ignore="shell" @click="dialogVisible = false">{{
          $t('common.cancel')
        }}</ElButton>
        <ElButton data-gate-action="edit" type="primary" @click="handleSubmit">{{
          $t('table.form.submit')
        }}</ElButton>
      </div>
    </template>
  </ElDialog>
</template>

<script setup lang="ts">
  import type { fetchSaveTrackEventDef } from '@/api/track'
  interface Props {
    visible: boolean
    defData?: FormDataModel
  }

  interface Emits {
    (e: 'update:visible', value: boolean): void
    (e: 'submit', form: FormDataModel): void
  }

  const props = defineProps<Props>()
  const emit = defineEmits<Emits>()

  const dialogVisible = computed({
    get: () => props.visible,
    set: (value) => emit('update:visible', value)
  })

  type FormDataModel = Parameters<typeof fetchSaveTrackEventDef>[0]
  const formData = reactive<FormDataModel>({
    id: undefined,
    eventName: '',
    displayName: '',
    description: '',
    owner: '',
    status: 1
  })

  watch(
    () => [props.visible, props.defData],
    ([visible]) => {
      if (visible) {
        Object.assign(
          formData,
          { id: undefined, eventName: '', displayName: '', description: '', owner: '', status: 1 },
          props.defData || {}
        )
      }
    },
    { immediate: true }
  )

  const handleSubmit = () => {
    emit('submit', { ...formData })
  }
</script>
