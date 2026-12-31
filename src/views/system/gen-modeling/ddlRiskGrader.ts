import type { GenMeta } from '@/api/system-manage'

export type ModelColumn = GenMeta['columns'][number] & {
  _origName?: string
  columnDefault?: string | number | null
}
export type Model = { table: GenMeta['table']; columns: ModelColumn[] }
export type Risk = 'safe' | 'caution' | 'high'
export interface Change {
  risk: Risk
  reason:
    | 'create'
    | 'comment'
    | 'optional'
    | 'required'
    | 'drop'
    | 'type'
    | 'shorter'
    | 'longer'
    | 'relax'
    | 'default'
    | 'index'
    | 'rename'
    | 'order'
    | 'unknown'
  subject: string
}

export function summarizePlan(changes: Change[]) {
  const counts = { safe: 0, caution: 0, high: 0 }
  for (const change of changes) counts[change.risk]++
  const highest: Risk = counts.high ? 'high' : counts.caution ? 'caution' : 'safe'
  return { counts, highest }
}

function auditField(
  columnName: string,
  columnComment: string,
  columnType: string,
  javaType: string,
  isRequired = 0,
  columnDefault: ModelColumn['columnDefault'] = null
): ModelColumn {
  return {
    columnName,
    columnComment,
    columnType,
    javaType,
    columnDefault,
    isRequired,
    isPk: 0,
    isInsert: 0,
    isEdit: 0,
    isList: 0,
    isQuery: 0,
    queryType: 'EQ',
    htmlType: javaType === 'LocalDateTime' ? 'datetime' : 'input'
  }
}

const auditFields = [
  auditField('tenant_id', '租户编号', 'bigint(20)', 'Long', 1, 0),
  auditField('create_user', '创建人', 'bigint(20)', 'Long'),
  auditField('create_time', '创建时间', 'datetime', 'LocalDateTime', 1, 'CURRENT_TIMESTAMP'),
  auditField('update_user', '更新人', 'bigint(20)', 'Long'),
  auditField('update_time', '更新时间', 'datetime', 'LocalDateTime'),
  auditField('is_deleted', '删除标记', 'tinyint(1)', 'Integer', 1, 0),
  auditField('remark', '备注', 'varchar(500)', 'String')
]

const normalize = (s: string) => s.trim().toLowerCase()
export function withAuditFields(columns: ModelColumn[]) {
  const names = new Set(columns.map((c) => normalize(c.columnName)))
  const extra = auditFields.filter((c) => !names.has(c.columnName)).map((c) => ({ ...c }))
  return {
    columns: [...columns, ...extra],
    added: extra.length,
    skipped: auditFields.length - extra.length
  }
}

export function moveColumn<T>(columns: T[], index: number, step: -1 | 1): T[] {
  const target = index + step
  if (
    !Number.isInteger(index) ||
    index < 0 ||
    index >= columns.length ||
    target < 0 ||
    target >= columns.length
  )
    return columns
  const moved = columns.slice()
  moved.splice(target, 0, ...moved.splice(index, 1))
  return moved
}

// Metadata adapters represent an absent default as null, an omitted field or blank text.
export function columnDefaultValue(col: ModelColumn) {
  const value = col.columnDefault
  if (
    value == null ||
    (typeof value === 'string' && (!value.trim() || normalize(value) === 'null'))
  )
    return undefined
  return value
}

function compareTypes(a: ModelColumn, b: ModelColumn): Change | undefined {
  const before = normalize(a.columnType ?? a.javaType ?? '')
  const after = normalize(b.columnType ?? b.javaType ?? '')
  if (before === after && a.javaType === b.javaType) return
  const subject = b.columnName + ' (' + before + ' → ' + after + ')'
  const sized = /^(var(?:char|binary)|char|binary)\s*\(\s*(\d+)\s*\)$/
  const x = before.match(sized)
  const y = after.match(sized)
  if (x && y && x[1] === y[1] && a.javaType === b.javaType) {
    if (+y[2] < +x[2]) return { risk: 'high', reason: 'shorter', subject }
    if (+y[2] > +x[2]) return { risk: 'caution', reason: 'longer', subject }
    return
  }
  return { risk: 'high', reason: 'type', subject }
}

export function compareModels(base: Model | null, target: Model): Change[] {
  const name = target.table.tableName ?? ''
  if (!base) return [{ risk: 'safe', reason: 'create', subject: name }]
  const changes: Change[] = []
  if (base.table.tableName !== name)
    changes.push({ risk: 'caution', reason: 'rename', subject: name })
  if (base.table.tableComment !== target.table.tableComment)
    changes.push({ risk: 'safe', reason: 'comment', subject: name })
  const remaining = new Map(base.columns.map((c) => [normalize(c.columnName), c]))
  const order: string[] = []
  for (const col of target.columns) {
    const subject = col.columnName
    const key = normalize(col._origName ?? col.columnNameOld ?? subject)
    const old = remaining.get(key)
    if (!old) {
      changes.push(
        col.isRequired && columnDefaultValue(col) === undefined
          ? { risk: 'high', reason: 'required', subject }
          : { risk: 'safe', reason: 'optional', subject }
      )
      continue
    }
    remaining.delete(key)
    order.push(key)
    if (old.columnName !== subject)
      changes.push({ risk: 'caution', reason: 'rename', subject: old.columnName + ' → ' + subject })
    const type = compareTypes(old, col)
    if (type) changes.push(type)
    if (!!old.isRequired !== !!col.isRequired)
      changes.push(
        col.isRequired
          ? { risk: 'high', reason: 'required', subject }
          : { risk: 'caution', reason: 'relax', subject }
      )
    if (columnDefaultValue(old) !== columnDefaultValue(col))
      changes.push({ risk: 'caution', reason: 'default', subject })
    if (old.columnComment !== col.columnComment)
      changes.push({ risk: 'safe', reason: 'comment', subject })
    if (!!old.isPk !== !!col.isPk) changes.push({ risk: 'caution', reason: 'index', subject })
  }
  for (const col of remaining.values())
    changes.push({ risk: 'high', reason: 'drop', subject: col.columnName })
  const previous = base.columns
    .map((c) => normalize(c.columnName))
    .filter((key) => !remaining.has(key))
  if (order.some((key, i) => key !== previous[i]))
    changes.push({ risk: 'caution', reason: 'order', subject: name })
  return changes
}

// Keep commas inside type declarations and quoted literals in the same operation.
// Preserve the original operation for display. Only unquoted tokens affect its grade.
function operations(sql: string) {
  const parts: { subject: string; tokens: string }[] = []
  let start = 0
  let tokens = ''
  let depth = 0
  let quote = ''
  let malformed = false
  function finish(end: number) {
    if (tokens.trim()) parts.push({ subject: sql.slice(start, end).trim(), tokens })
    start = end + 1
    tokens = ''
  }

  for (let i = 0; i < sql.length; i++) {
    const ch = sql[i]
    if (quote) {
      if (ch === '\\') i++
      else if (ch === quote) {
        if (sql[i + 1] === quote) i++
        else quote = ''
      }
    } else if (ch === '-' && sql[i + 1] === '-') {
      tokens += ' '
      i += 2
      while (i < sql.length && sql[i] !== '\n' && sql[i] !== '\r') i++
    } else if (ch === '/' && sql[i + 1] === '*') {
      const end = sql.indexOf('*/', i + 2)
      if (end < 0 || sql[i + 2] === '!') {
        malformed = true
        break
      }
      tokens += ' '
      i = end + 1
    } else if (ch === "'" || ch === '"' || ch === '`') {
      quote = ch
      tokens += "''"
    } else if (!depth && (ch === ';' || ch === ',')) {
      finish(i)
    } else {
      if (ch === '(') depth++
      if (ch === ')') {
        depth--
        if (depth < 0) malformed = true
      }
      tokens += ch
    }
  }
  finish(sql.length)
  return { parts, malformed: malformed || !!quote || depth !== 0 }
}

export function gradeDdl(statements: string[]): Change[] {
  return statements.flatMap((statement) => {
    const parsed = operations(statement)
    if (parsed.malformed) {
      return [{ risk: 'high', reason: 'unknown', subject: statement.trim() } satisfies Change]
    }
    return parsed.parts.map(({ subject, tokens }): Change => {
      const sql = tokens
        .replace(/\s+/g, ' ')
        .trim()
        .replace(/^ALTER TABLE (?:IF EXISTS )?\S+ /i, '')
        .toUpperCase()
      const change = (risk: Risk, reason: Change['reason']) => ({ risk, reason, subject })
      if (/^CREATE (?:TEMPORARY )?TABLE\b/.test(sql)) return change('safe', 'create')
      if (
        /^(?:(?:ADD|DROP|CREATE|ALTER|RENAME) (?:UNIQUE |FULLTEXT |SPATIAL )?(?:INDEX|KEY|CONSTRAINT|PRIMARY KEY|FOREIGN KEY|UNIQUE)\b)/.test(
          sql
        )
      )
        return change('caution', 'index')
      if (/^(DROP|TRUNCATE)\b/.test(sql)) return change('high', 'drop')
      if (/^COMMENT\b/.test(sql)) return change('safe', 'comment')
      if (/^ADD\b/.test(sql)) {
        return /\bNOT NULL\b/.test(sql) && !/\bDEFAULT\s+(?!NULL\b)/.test(sql)
          ? change('high', 'required')
          : change('safe', 'optional')
      }
      if (/\bDROP NOT NULL\b/.test(sql)) return change('caution', 'relax')
      if (/\bNOT NULL\b/.test(sql)) return change('high', 'required')
      if (/\b(?:SET|DROP) DEFAULT\b/.test(sql)) return change('caution', 'default')
      if (/^RENAME\b/.test(sql)) return change('caution', 'rename')
      // Without the original definition a MODIFY may narrow a field.
      if (/^(MODIFY|CHANGE)\b|\bTYPE\b/.test(sql)) return change('high', 'type')
      return change('high', 'unknown')
    })
  })
}
