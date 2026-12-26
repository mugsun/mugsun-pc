<!-- 用户角色授权弹窗（对接 /system/user/grant，回显 /role-ids） -->
<template>
  <ElDialog
    v-model="dialogVisible"
    :title="dialogTitle"
    width="min(440px, 94vw)"
    align-center
    :close-on-click-modal="false"
  >
    <ElCheckboxGroup v-model="checkedRoles" v-loading="loading" class="role-list">
      <div v-for="opt in roleOptions" :key="opt.value" class="role-item">
        <ElCheckbox :value="opt.value">{{ opt.label }}</ElCheckbox>
      </div>
    </ElCheckboxGroup>
    <template #footer>
      <div class="dialog-footer">
        <ElButton data-gate-ignore="shell" @click="dialogVisible = false">{{
          $t('common.cancel')
        }}</ElButton>
        <ElButton
          data-gate-action="edit"
          type="primary"
          :loading="submitting"
          @click="handleSubmit"
          >{{ $t('pages.system.user.save') }}</ElButton
        >
      </div>
    </template>
  </ElDialog>
</template>

<script setup lang="ts">
  import { useI18n } from 'vue-i18n'
  import { ElMessage } from 'element-plus'
  import { fetchRoleSelect } from '@/api/role'
  import { fetchUserRoleIds, grantUser } from '@/api/user'

  interface Props {
    visible: boolean
    userData?: Record<string, any>
  }

  interface Emits {
    (e: 'update:visible', value: boolean): void
    (e: 'success'): void
  }

  const props = defineProps<Props>()
  const emit = defineEmits<Emits>()

  const { t } = useI18n()

  const dialogVisible = computed({
    get: () => props.visible,
    set: (value) => emit('update:visible', value)
  })

  const roleOptions = ref<Array<{ label: string; value: string }>>([])
  const checkedRoles = ref<Array<string | number>>([])
  const loading = ref(false)
  const submitting = ref(false)

  const dialogTitle = computed(() => {
    const u = props.userData?.username
    return u ? `${t('pages.system.user.grantTitle')} — ${u}` : t('pages.system.user.grantTitle')
  })

  watch(
    () => props.visible,
    async (visible) => {
      if (visible && props.userData?.id) {
        checkedRoles.value = []
        loading.value = true
        try {
          const [roles, assigned] = await Promise.all([
            fetchRoleSelect(),
            fetchUserRoleIds(props.userData.id)
          ])
          roleOptions.value = roles || []
          checkedRoles.value = assigned || []
        } catch {
          // HTTP 拦截器已提示错误
        } finally {
          loading.value = false
        }
      }
    }
  )

  const handleSubmit = async (): Promise<void> => {
    if (!props.userData?.id) return
    submitting.value = true
    try {
      await grantUser(props.userData.id, checkedRoles.value)
      ElMessage.success(t('pages.system.user.grantSuccess'))
      dialogVisible.value = false
      emit('success')
    } finally {
      submitting.value = false
    }
  }
</script>

<style scoped>
  /* 角色多时列表限高内滚，防弹窗超高顶出视口 */
  .role-list {
    max-height: 300px;
    overflow-y: auto;
  }

  .role-item {
    margin-bottom: 8px;
  }
</style>
