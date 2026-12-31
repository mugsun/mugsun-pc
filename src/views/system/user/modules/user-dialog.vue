<!-- 用户新增/编辑弹窗（对接后端 /system/user/submit）：建档可挂 部门/岗位/角色/邮箱/档案/主管 -->
<template>
  <ElDialog
    v-model="dialogVisible"
    :title="type === 'add' ? $t('pages.system.user.addUser') : $t('pages.system.user.editUser')"
    width="min(720px, 94vw)"
    :close-on-click-modal="false"
    :before-close="beforeClose"
    align-center
  >
    <ElForm
      ref="formRef"
      :model="formData"
      :rules="rules"
      :label-width="formLabelWidth"
      autocomplete="off"
      scroll-to-error
      class="user-dialog-form"
    >
      <ElRow :gutter="16">
        <ElCol :xs="24" :sm="12">
          <ElFormItem :label="$t('pages.system.user.fields.username')" prop="username">
            <ElInput
              v-model="formData.username"
              :disabled="type === 'edit'"
              autocomplete="off"
              :placeholder="$t('pages.system.user.placeholder.username')"
            />
          </ElFormItem>
        </ElCol>
        <ElCol :xs="24" :sm="12">
          <ElFormItem :label="$t('pages.system.user.fields.nickname')" prop="nickname">
            <ElInput
              v-model="formData.nickname"
              :placeholder="$t('pages.system.user.placeholder.nickname')"
            />
          </ElFormItem>
        </ElCol>

        <ElCol :xs="24" :sm="12">
          <ElFormItem :label="$t('pages.system.user.fields.realName')" prop="realName">
            <ElInput
              v-model="formData.realName"
              :placeholder="$t('pages.system.user.placeholder.realName')"
            />
          </ElFormItem>
        </ElCol>
        <ElCol :xs="24" :sm="12">
          <ElFormItem :label="$t('pages.system.user.fields.code')" prop="code">
            <ElInput
              v-model="formData.code"
              :placeholder="$t('pages.system.user.placeholder.code')"
            />
          </ElFormItem>
        </ElCol>

        <ElCol :xs="24" :sm="12">
          <ElFormItem :label="$t('pages.system.user.fields.sex')" prop="sex">
            <ElSelect
              v-model="formData.sex"
              clearable
              :placeholder="$t('pages.system.user.placeholder.sex')"
              class="w-full"
            >
              <ElOption
                v-for="opt in sexOptions"
                :key="opt.dictKey"
                :label="opt.dictValue"
                :value="Number(opt.dictKey)"
              />
            </ElSelect>
          </ElFormItem>
        </ElCol>
        <ElCol :xs="24" :sm="12">
          <ElFormItem :label="$t('pages.system.user.fields.birthday')" prop="birthday">
            <ElDatePicker
              v-model="formData.birthday"
              type="date"
              value-format="YYYY-MM-DD"
              :placeholder="$t('pages.system.user.placeholder.birthday')"
              style="width: 100%"
            />
          </ElFormItem>
        </ElCol>

        <ElCol :xs="24" :sm="12">
          <ElFormItem :label="$t('pages.system.user.fields.dept')" prop="deptId">
            <ElTreeSelect
              v-model="formData.deptId"
              :data="deptTree"
              node-key="id"
              :props="{ label: 'deptName', children: 'children' }"
              check-strictly
              filterable
              clearable
              :placeholder="$t('pages.system.user.placeholder.dept')"
              class="w-full"
            />
          </ElFormItem>
        </ElCol>
        <ElCol :xs="24" :sm="12">
          <ElFormItem :label="$t('pages.system.user.fields.post')" prop="postId">
            <ElSelect
              v-model="formData.postId"
              clearable
              :placeholder="$t('pages.system.user.placeholder.post')"
              class="w-full"
            >
              <ElOption v-for="p in postOptions" :key="p.value" :label="p.label" :value="p.value" />
            </ElSelect>
          </ElFormItem>
        </ElCol>

        <ElCol :xs="24" :sm="12">
          <ElFormItem :label="$t('pages.system.user.fields.email')" prop="email">
            <ElInput
              v-model="formData.email"
              autocomplete="off"
              :placeholder="$t('pages.system.user.placeholder.email')"
            />
          </ElFormItem>
        </ElCol>
        <ElCol :xs="24" :sm="12">
          <ElFormItem :label="$t('pages.system.user.fields.phone')" prop="phone">
            <ElInput
              v-model="formData.phone"
              autocomplete="off"
              :placeholder="$t('pages.system.user.placeholder.phone')"
            />
          </ElFormItem>
        </ElCol>

        <ElCol :xs="24" :sm="12">
          <ElFormItem :label="$t('pages.system.user.fields.leader')" prop="leaderId">
            <ElSelect
              v-model="formData.leaderId"
              filterable
              remote
              clearable
              :remote-method="searchLeaders"
              :loading="leaderSearching"
              :placeholder="$t('table.searchBar.searchSelectPlaceholder')"
              class="w-full"
              @change="onLeaderChange"
            >
              <ElOption
                v-for="opt in leaderOptions"
                :key="opt.value"
                :label="opt.label"
                :value="opt.value"
              />
            </ElSelect>
            <div class="form-tip">{{ $t('pages.system.user.placeholder.leader') }}</div>
          </ElFormItem>
        </ElCol>
        <ElCol :xs="24" :sm="12">
          <ElFormItem :label="$t('pages.system.user.fields.idCard')" prop="idCard">
            <ElInput
              v-model="formData.idCard"
              autocomplete="off"
              :placeholder="$t('pages.system.user.placeholder.idCard')"
            />
          </ElFormItem>
        </ElCol>

        <ElCol :span="24">
          <ElFormItem :label="$t('pages.system.user.fields.role')" prop="roleIds">
            <ElSelect
              v-model="formData.roleIds"
              multiple
              filterable
              clearable
              :placeholder="$t('pages.system.user.placeholder.role')"
              class="w-full"
            >
              <ElOption v-for="r in roleOptions" :key="r.value" :label="r.label" :value="r.value" />
            </ElSelect>
          </ElFormItem>
        </ElCol>

        <ElCol v-if="type === 'add'" :xs="24" :sm="12">
          <ElFormItem :label="$t('pages.system.user.fields.password')" prop="password">
            <ElInput
              v-model="formData.password"
              type="password"
              autocomplete="new-password"
              :placeholder="$t('aiForm.phPassword')"
              show-password
            />
            <div class="form-tip">{{ $t('pages.system.user.placeholder.password') }}</div>
          </ElFormItem>
        </ElCol>
        <ElCol :xs="24" :sm="12">
          <ElFormItem :label="$t('pages.system.user.fields.status')">
            <ElSwitch
              v-model="formData.status"
              :before-change="allowStatusChange"
              :active-value="1"
              :inactive-value="0"
            />
          </ElFormItem>
        </ElCol>
      </ElRow>
    </ElForm>
    <template #footer>
      <div class="dialog-footer">
        <ElButton data-gate-ignore="shell" @click="handleCancel">{{
          $t('common.cancel')
        }}</ElButton>
        <ElButton
          :data-gate-action="type === 'add' ? 'create' : 'edit'"
          type="primary"
          :loading="saving"
          @click="handleSubmit"
          >{{ $t('table.form.submit') }}</ElButton
        >
      </div>
    </template>
  </ElDialog>
</template>

<script setup lang="ts">
  import { useI18n } from 'vue-i18n'
  import { ElMessage, type FormInstance, type FormRules } from 'element-plus'
  import { useUserStore } from '@/store/modules/user'
  import { wouldDisableSelf } from '../userOrgTreeUtils'
  import { fetchUserDetail, fetchLeaderList, fetchLeaderInfo } from '@/api/user'
  import type { UserVO } from '@/api/user/type'
  import { fetchDeptOptions, fetchPostSelect, type DeptTreeNode } from '@/api/system-manage'
  import { fetchRoleSelect } from '@/api/role'
  import { useDict } from '@/hooks'
  import { useFormDirtyGuard } from '@/hooks/core/useFormDirtyGuard'
  import { DICT_CODE } from '@/utils/constants'

  interface Props {
    visible: boolean
    type: string
    userData?: UserVO
    /** 父级保存进行中（防重复提交） */
    saving?: boolean
  }

  interface Emits {
    (e: 'update:visible', value: boolean): void
    (e: 'submit', form: UserVO): void
  }

  const props = defineProps<Props>()
  const emit = defineEmits<Emits>()

  const { t, locale } = useI18n()
  const { user_sex: sexOptions } = useDict(DICT_CODE.USER_SEX)

  const formLabelWidth = computed(() => (locale.value === 'en' ? '126px' : '84px'))

  const dialogVisible = computed({
    get: () => props.visible,
    set: (value) => emit('update:visible', value)
  })

  const formRef = ref<FormInstance>()
  const deptTree = ref<DeptTreeNode[]>([])
  const postOptions = ref<Array<{ label: string; value: number | string }>>([])
  const roleOptions = ref<Array<{ label: string; value: number | string }>>([])
  const leaderOptions = ref<Array<{ label: string; value: number | string }>>([])
  const leaderSearching = ref(false)
  const leaderCache = new Map<number | string, { label: string; value: number | string }>()
  let leaderDebounce: ReturnType<typeof setTimeout> | undefined

  const emptyForm = (): UserVO => ({
    id: undefined,
    username: '',
    nickname: '',
    realName: '',
    code: '',
    sex: undefined,
    birthday: undefined,
    leaderId: undefined,
    password: '',
    deptId: undefined,
    postId: undefined,
    roleIds: [],
    email: '',
    phone: '',
    idCard: '',
    status: 1
  })

  const formData = reactive<UserVO>(emptyForm())
  const userStore = useUserStore()
  const allowStatusChange = () => {
    if (formData.id == null || Number(formData.status) !== 1) return true
    if (!wouldDisableSelf([{ id: formData.id }], userStore.getUserInfo.userId, 0)) return true
    ElMessage.warning(t('c6OrgDict.user.selfDisable'))
    return false
  }

  const { markClean, beforeClose } = useFormDirtyGuard(() => formData, {
    enabled: () => props.visible
  })

  const handleCancel = () => {
    void beforeClose(() => {
      dialogVisible.value = false
    })
  }

  const rules = computed<FormRules>(() => ({
    username: [
      { required: true, message: t('pages.system.user.placeholder.username'), trigger: 'blur' },
      {
        pattern: /^[A-Za-z][A-Za-z0-9_]{1,63}$/,
        message: t('pages.system.user.rules.usernameFormat'),
        trigger: ['blur', 'change']
      }
    ],
    nickname: [{ max: 64, message: t('pages.system.user.rules.nicknameLen'), trigger: 'blur' }],
    realName: [{ max: 64, message: t('pages.system.user.rules.realNameLen'), trigger: 'blur' }],
    code: [{ max: 64, message: t('pages.system.user.rules.codeLen'), trigger: 'blur' }],
    email: [
      {
        validator: (_rule, val, cb) => {
          const text = String(val ?? '').trim()
          if (!text || /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(text)) {
            cb()
            return
          }
          cb(new Error(t('pages.system.user.rules.emailFormat')))
        },
        trigger: ['blur', 'change']
      }
    ],
    phone: [
      {
        validator: (_rule, val, cb) => {
          const text = String(val ?? '').trim()
          if (!text || text.includes('*') || /^1\d{10}$/.test(text)) {
            cb()
            return
          }
          cb(new Error(t('pages.system.user.rules.phoneFormat')))
        },
        trigger: ['blur', 'change']
      }
    ],
    idCard: [
      {
        validator: (_rule, val, cb) => {
          const text = String(val ?? '').trim()
          if (!text || text.includes('*') || /(^\d{15}$)|(^\d{17}[\dXx]$)/.test(text)) {
            cb()
            return
          }
          cb(new Error(t('pages.system.user.rules.idCardFormat')))
        },
        trigger: ['blur', 'change']
      }
    ],
    password: [
      {
        validator: (_rule, val, cb) => {
          const text = String(val ?? '')
          if (!text || text.length >= 8) {
            cb()
            return
          }
          cb(new Error(t('pages.system.user.rules.passwordMin')))
        },
        trigger: ['blur', 'change']
      }
    ]
  }))

  onBeforeUnmount(() => {
    if (leaderDebounce) clearTimeout(leaderDebounce)
  })

  const rebuildLeaderOptions = (list: Array<{ label: string; value: number | string }>) => {
    const merged = new Map<number | string, { label: string; value: number | string }>()
    if (formData.leaderId != null) {
      const hit = leaderCache.get(formData.leaderId)
      if (hit) merged.set(hit.value, hit)
    }
    list.forEach((o) => merged.set(o.value, o))
    leaderOptions.value = [...merged.values()]
  }

  const loadLeaders = async (keyword?: string) => {
    leaderSearching.value = true
    try {
      const list = (await fetchLeaderList(keyword)) || []
      list.forEach((o) => leaderCache.set(o.value, o))
      rebuildLeaderOptions(list)
    } finally {
      leaderSearching.value = false
    }
  }

  const searchLeaders = (keyword: string) => {
    if (leaderDebounce) clearTimeout(leaderDebounce)
    leaderDebounce = setTimeout(() => void loadLeaders(keyword.trim() || undefined), 300)
  }

  const onLeaderChange = (value: number | string | undefined) => {
    if (value != null && leaderCache.has(value)) {
      rebuildLeaderOptions(leaderOptions.value)
    }
  }

  let openSeq = 0
  watch(
    () => [props.visible, props.userData],
    async ([visible]) => {
      const seq = ++openSeq
      if (visible) {
        Object.assign(formData, emptyForm(), props.userData || {})
        markClean()
        nextTick(() => {
          if (seq === openSeq) formRef.value?.clearValidate()
        })
        // 组织选项（每次打开拉最新，单一选项失败不阻断详情回显）
        const [treeRes, postsRes, rolesRes] = await Promise.allSettled([
          fetchDeptOptions(),
          fetchPostSelect(),
          fetchRoleSelect(),
          loadLeaders()
        ])
        if (seq !== openSeq) return
        deptTree.value = treeRes.status === 'fulfilled' ? treeRes.value || [] : []
        postOptions.value = postsRes.status === 'fulfilled' ? postsRes.value || [] : []
        roleOptions.value = rolesRes.status === 'fulfilled' ? rolesRes.value || [] : []
        // 编辑态以 detail 回显（后端按角色裁决 明文/脱敏/不可见 + 角色 id 集合），分页行值可能是密文形态，直接回显回写会二次加密毁数据
        if (props.type === 'edit' && props.userData?.id) {
          try {
            const detail = await fetchUserDetail(props.userData.id)
            if (seq !== openSeq) return
            if (detail) {
              formData.phone = detail.phone ?? ''
              formData.idCard = detail.idCard ?? ''
              formData.deptId = detail.deptId ?? undefined
              formData.postId = detail.postId ?? undefined
              formData.email = detail.email ?? ''
              formData.roleIds = detail.roleIds || []
              formData.realName = detail.realName ?? ''
              formData.code = detail.code ?? ''
              formData.sex = detail.sex ?? undefined
              formData.birthday = detail.birthday ?? undefined
              formData.leaderId = detail.leaderId ?? undefined
              // 回显主管：优先用 detail 富化名；再拉 leader-info 补全标签
              if (detail.leaderId != null) {
                const fallback = detail.leaderName || String(detail.leaderId)
                leaderCache.set(detail.leaderId, {
                  value: detail.leaderId,
                  label: fallback
                })
                try {
                  const info = await fetchLeaderInfo(detail.id!)
                  if (seq !== openSeq) return
                  if (info?.[0]) {
                    const l = info[0]
                    const name = l.realName || l.nickname || l.username || String(l.id)
                    leaderCache.set(l.id!, {
                      value: l.id!,
                      label: `${name}（${l.username}）`
                    })
                  }
                } catch {
                  /* ignore */
                }
                rebuildLeaderOptions(leaderOptions.value)
              }
            }
          } catch (e) {
            console.error('[UserDialog] fetch detail failed:', e)
          }
          if (seq === openSeq) {
            nextTick(() => {
              if (seq !== openSeq) return
              formRef.value?.clearValidate()
              markClean()
            })
          }
        }
      }
    },
    { immediate: true }
  )

  const handleSubmit = async () => {
    if (!formRef.value) return
    await formRef.value.validate((valid) => {
      if (valid) {
        const payload = { ...formData }
        // 主管标记仅由行操作 set-leader 切换，建档弹窗勿携带 isLeader 以免编辑误覆盖
        delete payload.isLeader
        emit('submit', payload)
      }
    })
  }

  defineExpose({ markClean })
</script>

<style lang="scss" scoped>
  .user-dialog-form {
    :deep(.el-form-item) {
      margin-bottom: 16px;
    }
  }

  .form-tip {
    margin-top: 4px;
    font-size: 12px;
    line-height: 1.4;
    color: var(--el-text-color-secondary);
  }
</style>
