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
    <ElAlert
      v-if="detailFailed"
      type="error"
      :closable="false"
      :title="$t('common.session.loadFailed')"
    >
      <ElButton data-gate-action="query" type="primary" link @click="loadDetail">
        {{ $t('common.session.retry') }}
      </ElButton>
    </ElAlert>
    <ElForm
      v-loading="detailLoading"
      :disabled="detailLoading || detailFailed || saving"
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
          :disabled="detailLoading || detailFailed"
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
  import { useDialogSession } from '@/views/system/role/modules/useDialogSession'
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

  const dirtyGuard = useFormDirtyGuard(() => formData, {
    enabled: () => props.visible
  })
  const { markClean, beforeClose, beginOpen, captureOpen } = useDialogSession(
    dialogVisible,
    dirtyGuard,
    formRef
  )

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

  let leaderSeq = 0
  onBeforeUnmount(() => {
    leaderSeq++
    if (leaderDebounce) clearTimeout(leaderDebounce)
  })

  const rebuildLeaderOptions = (list: Array<{ label: string; value: number | string }>) => {
    const merged = new Map<number | string, { label: string; value: number | string }>()
    if (formData.leaderId != null) {
      const hit = leaderCache.get(formData.leaderId)
      if (hit) merged.set(hit.value, hit)
    }
    list.forEach((o) => {
      if (!merged.has(o.value)) merged.set(o.value, o)
    })
    leaderOptions.value = [...merged.values()]
  }

  const loadLeaders = async (keyword?: string) => {
    const seq = ++leaderSeq
    leaderSearching.value = true
    try {
      const list = (await fetchLeaderList(keyword)) || []
      if (seq !== leaderSeq) return
      list.forEach((o) => leaderCache.set(o.value, o))
      rebuildLeaderOptions(list)
    } catch {
      // 主管搜索失败时保留已选项
    } finally {
      if (seq === leaderSeq) leaderSearching.value = false
    }
  }

  const searchLeaders = (keyword: string) => {
    if (leaderDebounce) clearTimeout(leaderDebounce)
    leaderSeq++
    leaderDebounce = setTimeout(() => void loadLeaders(keyword.trim() || undefined), 300)
  }

  const onLeaderChange = (value: number | string | undefined) => {
    if (value != null && leaderCache.has(value)) {
      rebuildLeaderOptions(leaderOptions.value)
    }
  }

  const detailLoading = ref(false)
  const detailFailed = ref(false)

  async function loadDetail() {
    const id = props.userData?.id
    if (id == null || !String(id).trim()) {
      detailFailed.value = true
      return
    }
    if (detailLoading.value) return
    const current = captureOpen()
    const baseline = { ...formData }
    detailLoading.value = true
    detailFailed.value = false
    try {
      const detail = await fetchUserDetail(id)
      if (!current()) return
      if (!detail || (detail.id != null && String(detail.id) !== String(id))) {
        detailFailed.value = true
        return
      }
      const fields = {
        phone: detail.phone ?? '',
        idCard: detail.idCard ?? '',
        deptId: detail.deptId ?? undefined,
        postId: detail.postId ?? undefined,
        email: detail.email ?? '',
        roleIds: [...(detail.roleIds ?? [])],
        realName: detail.realName ?? '',
        code: detail.code ?? '',
        sex: detail.sex ?? undefined,
        birthday: detail.birthday ?? undefined,
        leaderId: detail.leaderId ?? undefined
      }
      Object.assign(formData, fields)
      markClean({ ...baseline, ...fields })
      if (detail.leaderId != null) {
        void resolveLeader(id, detail.leaderId, detail.leaderName)
      }
    } catch {
      if (current()) detailFailed.value = true
    } finally {
      if (current()) detailLoading.value = false
    }
  }

  async function resolveLeader(id: number | string, leaderId: number | string, label?: string) {
    const current = captureOpen()
    leaderCache.set(leaderId, { value: leaderId, label: label || String(leaderId) })
    rebuildLeaderOptions(leaderOptions.value)
    try {
      const [leader] = (await fetchLeaderInfo(id)) || []
      if (!current() || leader?.id == null || String(leader.id) !== String(leaderId)) return
      const name = leader.realName || leader.nickname || leader.username || String(leader.id)
      leaderCache.set(leaderId, { value: leaderId, label: `${name}（${leader.username}）` })
      rebuildLeaderOptions(leaderOptions.value)
    } catch {
      // 主管名称是辅助信息，失败时保留详情标签。
    }
  }

  watch(
    () => [props.visible, props.type, props.userData] as const,
    async ([visible, type, row]) => {
      if (leaderDebounce) clearTimeout(leaderDebounce)
      leaderSeq++
      leaderSearching.value = false
      leaderCache.clear()
      leaderOptions.value = []
      detailLoading.value = false
      detailFailed.value = false
      if (!visible) return
      const current = beginOpen()
      // 分页行可能含密文和只读字段，敏感字段与角色仅从当前用户详情回填。
      Object.assign(formData, emptyForm(), {
        id: row?.id,
        username: row?.username ?? '',
        nickname: row?.nickname ?? '',
        status: row?.status ?? 1
      })
      markClean()
      if (type === 'edit') void loadDetail()
      deptTree.value = []
      postOptions.value = []
      roleOptions.value = []
      void loadLeaders()
      const [treeRes, postsRes, rolesRes] = await Promise.allSettled([
        fetchDeptOptions(),
        fetchPostSelect(),
        fetchRoleSelect()
      ])
      if (!current()) return
      deptTree.value = treeRes.status === 'fulfilled' ? treeRes.value || [] : []
      postOptions.value = postsRes.status === 'fulfilled' ? postsRes.value || [] : []
      roleOptions.value = rolesRes.status === 'fulfilled' ? rolesRes.value || [] : []
    },
    { immediate: true }
  )

  const handleSubmit = async () => {
    if (!formRef.value || detailLoading.value || detailFailed.value || props.saving) return
    const current = captureOpen()
    await formRef.value.validate((valid) => {
      if (valid && current()) {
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
