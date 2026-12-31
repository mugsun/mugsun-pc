import { ref } from 'vue'
import { fetchRoleCodeSelect } from '@/api/role'
import { fetchDeptSelect } from '@/api/system-manage'
import { fetchFormPage } from '@/api/form'
import type { DesignOption } from '../design'

export function useFlowDesignOptions() {
  let optionsSeq = 0
  const roles = ref<DesignOption[]>([])
  const depts = ref<DesignOption[]>([])
  const forms = ref<Array<{ label: string; value: string }>>([])
  const loadOptions = async () => {
    const seq = ++optionsSeq
    const [r, d, p] = await Promise.allSettled([
      fetchRoleCodeSelect(),
      fetchDeptSelect(),
      fetchFormPage({ pageNum: 1, pageSize: 100 })
    ])
    if (seq !== optionsSeq) return
    if (r.status === 'fulfilled') roles.value = r.value || []
    if (d.status === 'fulfilled') depts.value = d.value || []
    if (p.status === 'fulfilled') {
      forms.value = (p.value?.records ?? []).flatMap(({ formKey, name }) =>
        formKey ? [{ label: name || formKey, value: formKey }] : []
      )
    }
  }
  function invalidateOptions() {
    optionsSeq++
  }
  return { roles, depts, forms, loadOptions, invalidateOptions }
}
