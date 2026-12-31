export const layers = ['all', 'java', 'vue', 'sql'] as const
export type Layer = (typeof layers)[number]
export type PreviewFile = { key: string; label: string; layer: Layer }

export function fileLayer(path: string): Layer {
  const name = path.toLowerCase()
  if (name === 'menu' || name === 'sql' || /\.sql$/.test(name)) return 'sql'
  if (/^(vue|api|type|frontend)$|\.(vue|[jt]sx?|css|scss|html|json)$/.test(name)) return 'vue'
  if (
    /^(entity|mapper|childentity|childmapper|service|serviceimpl|controller|java|vo|dto)$|\.(java|xml|kt)$/.test(
      name
    )
  )
    return 'java'
  return 'all'
}

export function filterFiles(files: PreviewFile[], keyword: string, layer: Layer) {
  const query = keyword.trim().replaceAll('\\', '/').toLowerCase()
  return files.filter(
    (file) =>
      (layer === 'all' || layer === file.layer) &&
      [file.key, file.label].some((value) =>
        value.replaceAll('\\', '/').toLowerCase().includes(query)
      )
  )
}

export function codeLines(text: string) {
  return text.split(/\r\n?|\n/)
}

const reserved = new Set(
  (
    'abstract assert boolean break byte case catch char class const continue default do double else enum ' +
    'extends final finally float for goto if implements import instanceof int interface long native new ' +
    'package private protected public return short static strictfp super switch synchronized this throw ' +
    'throws transient try void volatile while true false null _'
  ).split(' ')
)

export const namingFields = ['tableName', 'packageName', 'moduleName', 'className'] as const
export type NamingField = (typeof namingFields)[number]
export type Naming = Partial<Record<NamingField | 'entityName' | 'basePackage', string | null>>

const aliases = { packageName: 'basePackage', className: 'entityName' } as const

export function namingKey(input: Naming, key: NamingField): keyof Naming {
  if (key !== 'packageName' && key !== 'className') return key
  const alias = aliases[key]
  const primary = input[key]
  if (primary == null) return alias
  const alternative = input[alias]
  if (
    typeof primary === 'string' &&
    !primary.trim() &&
    typeof alternative === 'string' &&
    alternative.trim()
  )
    return alias
  return key
}

// Keep both spellings in sync when a response includes both. Never invent absent optional fields.
export function setNamingValue(input: Naming, key: NamingField, value: string) {
  input[namingKey(input, key)] = value
  if (key !== 'packageName' && key !== 'className') return
  const alias = aliases[key]
  if (key in input && alias in input) {
    input[key] = value
    input[alias] = value
  }
}

export function validateNaming(input: Naming) {
  const valid: Record<NamingField, (value: string) => boolean> = {
    tableName: (value) => /^[a-zA-Z][a-zA-Z0-9_]*$/.test(value),
    packageName: (value) =>
      /^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)+$/.test(value) &&
      value.split('.').every((part) => !reserved.has(part)),
    moduleName: (value) => /^[a-z][a-z0-9_-]*$/.test(value),
    className: (value) => /^[A-Z][a-zA-Z0-9]*$/.test(value)
  }
  return namingFields.filter((key) => {
    const value = input[namingKey(input, key)]
    return value != null && (typeof value !== 'string' || !valid[key](value))
  })
}

export type FileNode = { id: string; label: string; key?: string; children?: FileNode[] }

export function fileTree(files: PreviewFile[]) {
  const nodes: FileNode[] = []
  const directories = new Map<string, FileNode[]>()
  for (const file of files) {
    const parts = file.label.split(/[\\/]/)
    const label = parts.pop() || file.label
    let children = nodes
    let id = 'dir:'
    for (const folder of parts) {
      id += folder + '/'
      if (!directories.has(id)) {
        const next: FileNode[] = []
        children.push({ id, label: folder, children: next })
        directories.set(id, next)
      }
      children = directories.get(id)!
    }
    children.push({ id: file.key, key: file.key, label })
  }
  return nodes
}
