export type MailRow = ApiEntity<'SysMailTemplate'>
export type MailTemplate = Pick<MailRow, 'id'> &
  Required<Pick<MailRow, 'code' | 'name' | 'subject' | 'content' | 'status'>>

const BUILTIN = new Set(['login_2fa', 'forget_password'])

export function hasMailId(row?: MailRow | null): row is ApiRow<'SysMailTemplate'> {
  const id = row?.id
  return typeof id === 'string' ? id.trim().length > 0 : Number.isFinite(id)
}

export function canSelect(row?: MailRow | null): row is ApiRow<'SysMailTemplate'> {
  return hasMailId(row) && !BUILTIN.has(row.code ?? '')
}

export function mailRows(
  rows?: readonly (MailRow | null | undefined)[] | null
): ApiRow<'SysMailTemplate'>[] {
  return Array.isArray(rows) ? rows.filter(hasMailId) : []
}

export function mailForm(row?: MailRow | null): MailTemplate {
  return {
    id: row?.id ?? undefined,
    code: row?.code ?? '',
    name: row?.name ?? '',
    subject: row?.subject ?? '',
    content: row?.content ?? '',
    status: row?.status ?? 1
  }
}
