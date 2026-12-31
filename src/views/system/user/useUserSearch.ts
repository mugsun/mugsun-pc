import { useI18n } from 'vue-i18n'
import { useDict } from '@/hooks'
import { DICT_CODE } from '@/utils/constants'
import { fetchDeptOptions, type DeptTreeNode } from '@/api/system-manage'

export function useUserSearch() {
  const { t } = useI18n()
  const filtering = ref(false)
  const emptyText = computed(() =>
    filtering.value ? t('pages.system.user.emptySearch') : t('pages.system.user.emptyList')
  )
  const { user_status: statusDictOptions } = useDict(DICT_CODE.USER_STATUS)

  // ===== 查询栏 =====
  const searchForm = ref({
    username: '',
    nickname: '',
    phone: '',
    status: undefined as number | undefined,
    deptId: undefined as ApiId | undefined
  })
  const deptTreeData = ref<DeptTreeNode[]>([])
  const searchItems = computed(() => [
    {
      key: 'username',
      label: t('pages.system.user.fields.username'),
      type: 'input',
      props: { placeholder: t('pages.system.user.placeholder.username'), clearable: true }
    },
    {
      key: 'nickname',
      label: t('pages.system.user.fields.nickname'),
      type: 'input',
      props: { placeholder: t('pages.system.user.placeholder.nickname'), clearable: true }
    },
    {
      key: 'phone',
      label: t('pages.system.user.fields.phone'),
      type: 'input',
      props: { placeholder: t('pages.system.user.placeholder.phone'), clearable: true }
    },
    {
      key: 'status',
      label: t('pages.system.user.fields.status'),
      type: 'select',
      props: {
        placeholder: t('pages.system.user.placeholder.status'),
        clearable: true,
        options:
          statusDictOptions.value.length > 0
            ? statusDictOptions.value.map((opt) => ({
                label: opt.dictValue,
                value: Number(opt.dictKey)
              }))
            : [
                { label: t('pages.system.user.status.enabled'), value: 1 },
                { label: t('pages.system.user.status.disabled'), value: 0 }
              ]
      }
    },
    {
      key: 'deptId',
      label: t('pages.system.user.fields.dept'),
      type: 'treeselect',
      props: {
        data: deptTreeData.value,
        props: { value: 'id', label: 'deptName', children: 'children' },
        checkStrictly: true,
        clearable: true,
        placeholder: t('pages.system.user.placeholder.dept')
      }
    }
  ])

  const toOptionalNumber = (val: unknown): number | undefined => {
    if (val === undefined || val === null || val === '') return undefined
    const n = Number(val)
    return Number.isFinite(n) ? n : undefined
  }

  const syncSearchFormFromUrl = (params: Record<string, unknown>): void => {
    const next = {
      username: typeof params.username === 'string' ? params.username : '',
      nickname: typeof params.nickname === 'string' ? params.nickname : '',
      phone: typeof params.phone === 'string' ? params.phone : '',
      status: toOptionalNumber(params.status),
      deptId:
        typeof params.deptId === 'string' &&
        params.deptId &&
        !Number.isSafeInteger(Number(params.deptId))
          ? params.deptId
          : toOptionalNumber(params.deptId)
    }
    searchForm.value = next
    filtering.value = !!(
      next.username ||
      next.nickname ||
      next.phone ||
      next.status !== undefined ||
      next.deptId !== undefined
    )
  }

  const deptLoading = ref(true)
  let loadSeq = 0
  const deptFailed = ref(false)
  const loadDepartments = async () => {
    const seq = ++loadSeq
    deptLoading.value = true
    deptFailed.value = false
    try {
      const tree = await fetchDeptOptions()
      if (seq === loadSeq) deptTreeData.value = tree || []
    } catch {
      if (seq === loadSeq) deptFailed.value = true
    } finally {
      if (seq === loadSeq) deptLoading.value = false
    }
  }
  onMounted(loadDepartments)

  return {
    filtering,
    emptyText,
    searchForm,
    searchItems,
    syncSearchFormFromUrl,
    deptTreeData,
    deptLoading,
    deptFailed,
    loadDepartments
  }
}
