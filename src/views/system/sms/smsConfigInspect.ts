// 这些条件字段由现有服务商表单维护，生成的基础类型尚未包含它们。
export type SmsConfig = ApiEntity<'SysSms'> & {
  templateVar?: string
  endpoint?: string
  sender?: string
}
export type SmsRow = SmsConfig & { id: ApiId }
export type SmsField =
  | 'category'
  | 'accessKey'
  | 'secretKey'
  | 'signature'
  | 'templateId'
  | 'endpoint'
  | 'sender'
  | 'templateVar'

export function inspectSmsConfig(row: SmsConfig) {
  const fields: SmsField[] = ['category', 'signature', 'templateId', 'accessKey', 'secretKey']
  const provider = row.category?.trim().toLowerCase() ?? ''
  if (provider === 'huawei') fields.push('endpoint', 'sender')
  if (['qiniu', 'yunpian', 'ctyun'].includes(provider)) fields.push('templateVar')
  const missing = fields.filter((field) => !row[field]?.trim())
  return { complete: !missing.length, missing, missingCount: missing.length, total: fields.length }
}

export function maskCredential(value?: string): string {
  return value?.trim() ? '••••••' : '—'
}
