export type TenantRow = ApiRow<'SysTenant'>
export type TenantPackage = Pick<ApiEntity<'SysTenantPackage'>, 'id' | 'name'>
export type TenantDialogRow = Pick<
  ApiEntity<'SysTenant'>,
  | 'id'
  | 'tenantName'
  | 'contactUser'
  | 'contactPhone'
  | 'packageId'
  | 'expireTime'
  | 'accountCount'
  | 'status'
>
export type TenantDialogForm = {
  id: ApiId | null
  tenantName: string
  contactUser: string
  contactPhone: string
  packageId: ApiId | null
  expireTime: string
  accountCount: number
  status: number
}

export type CaptchaTenantRow = Pick<
  ApiEntity<'SysTenant'>,
  'id' | 'tenantCode' | 'tenantName' | 'captchaEnabled' | 'captchaTypes'
>

export type TenantPackageRow = ApiRow<'SysTenantPackage'>
export type TenantPackageForm = Pick<
  ApiEntity<'SysTenantPackage'>,
  'name' | 'status' | 'remark' | 'menuKeys'
> & {
  id: ApiId | null
}

export type DatasourceRow = ApiRow<'SysTenantDatasource'> & { tenantCode: string }
