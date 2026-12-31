import type { InjectionKey } from 'vue'
import type { UserSelectOption } from '@/hooks/core/useUserSelectSearch'

export interface GraphOptions {
  roles: { label: string; value: string }[]
  depts: { label: string; value: string }[]
  users: UserSelectOption[]
  userSearching: boolean
  searchUsers: (keyword: string) => void
  syncSelected: () => void
}
export const graphOptionsKey: InjectionKey<GraphOptions> = Symbol('flowReg')
