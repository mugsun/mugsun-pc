export interface McpToolSchemaProperty {
  type?: string
  description?: string
  enum?: unknown[]
  default?: unknown
  minimum?: number
  maximum?: number
  properties?: Record<string, unknown>
  items?: unknown
}

export interface McpToolInputSchema {
  type?: string
  properties?: Record<string, McpToolSchemaProperty>
  required?: string[]
}

export interface McpToolDescriptor {
  name: string
  description?: string
  inputSchema?: McpToolInputSchema
}

type FieldType = 'string' | 'integer' | 'number' | 'boolean' | 'enum' | 'json'
export interface SchemaFieldDescriptor {
  name: string
  type: FieldType
  required: boolean
  description?: string
  default?: unknown
  minimum?: number
  maximum?: number
  enum?: unknown[]
  jsonType?: 'object' | 'array'
}
type Values = Record<string, unknown>
const isObject = (value: unknown): value is Values =>
  !!value && typeof value === 'object' && !Array.isArray(value)
const has = (object: Values, key: string) => Object.prototype.hasOwnProperty.call(object, key)

function decode(raw: unknown): unknown {
  if (typeof raw !== 'string') return raw
  try {
    return JSON.parse(raw)
  } catch {
    return undefined
  }
}

export function parseMcpToolsPayload(raw: unknown): McpToolDescriptor[] {
  const parsed = decode(raw)
  const entries: unknown = isObject(parsed) ? decode(parsed.tools ?? parsed.toolsJson) : parsed
  if (!Array.isArray(entries)) return []
  const tools: McpToolDescriptor[] = []
  for (const entry of entries) {
    if (!isObject(entry) || typeof entry.name !== 'string' || !entry.name.trim()) continue
    const schema = decode(entry.inputSchema ?? entry.input_schema ?? entry.parameters)
    tools.push({
      name: entry.name.trim(),
      description: typeof entry.description === 'string' ? entry.description : undefined,
      inputSchema: isObject(schema) ? schema : undefined
    })
  }
  return tools
}

export function extractSchemaFields(schema?: McpToolInputSchema): SchemaFieldDescriptor[] {
  if (!isObject(schema?.properties)) return []
  const required = new Set(Array.isArray(schema.required) ? schema.required : [])
  return Object.entries(schema.properties).map(([name, raw]) => {
    const prop = isObject(raw) ? raw : {}
    const choices = Array.isArray(prop.enum) ? prop.enum : undefined
    const kind = prop.type ?? (prop.properties ? 'object' : prop.items ? 'array' : 'string')
    const type = choices?.length
      ? 'enum'
      : kind === 'string' || kind === 'boolean' || kind === 'number' || kind === 'integer'
        ? kind
        : 'json'
    return {
      name,
      type,
      required: required.has(name),
      description: typeof prop.description === 'string' ? prop.description : undefined,
      default: prop.default,
      minimum: typeof prop.minimum === 'number' ? prop.minimum : undefined,
      maximum: typeof prop.maximum === 'number' ? prop.maximum : undefined,
      enum: choices,
      jsonType: kind === 'array' || kind === 'object' ? kind : undefined
    }
  })
}

function formValue(field: SchemaFieldDescriptor, value: unknown) {
  if (field.type === 'json') return JSON.stringify(value, null, 2)
  if (
    (field.type === 'integer' || field.type === 'number') &&
    typeof value === 'string' &&
    value.trim() &&
    Number.isFinite(Number(value))
  )
    return Number(value)
  return value
}

export function buildInitialFormValues(fields: SchemaFieldDescriptor[]): Values {
  return Object.fromEntries(
    fields.map((field) => [
      field.name,
      field.default !== undefined
        ? formValue(field, field.default)
        : field.type === 'boolean'
          ? false
          : field.type === 'string' || field.type === 'json'
            ? ''
            : undefined
    ])
  )
}

const empty = (value: unknown) => value == null || (typeof value === 'string' && !value.trim())

export function formValuesToJson(fields: SchemaFieldDescriptor[], values: Values): string {
  // Keep additional properties entered in the raw editor on a round trip.
  const output: Values = { ...values }
  for (const field of fields) {
    const { name, type } = field
    if (!has(values, name)) continue
    const value = values[name]
    if (empty(value)) delete output[name]
    else if (type === 'number' || type === 'integer') output[name] = Number(value)
    else if (type === 'json' && typeof value === 'string') output[name] = JSON.parse(value)
    else if (type === 'boolean' && (value === 'true' || value === 'false'))
      output[name] = value === 'true'
  }
  return JSON.stringify(output, null, 2)
}

export function jsonToFormValues(fields: SchemaFieldDescriptor[], rawJson: string): Values {
  const obj: unknown = JSON.parse(rawJson)
  if (!isObject(obj)) throw new SyntaxError('Expected a JSON object')
  for (const field of fields) {
    if (has(obj, field.name)) obj[field.name] = formValue(field, obj[field.name])
  }
  return obj
}

export function validateSchemaValues(
  fields: SchemaFieldDescriptor[],
  values: Values
): Record<string, string> {
  const errors: Record<string, string> = Object.create(null)
  for (const field of fields) {
    const { name, type, minimum, maximum } = field
    const value = has(values, name) ? values[name] : undefined
    let reason = ''
    if (empty(value)) {
      if (field.required) reason = 'required'
    } else if (type === 'integer' || type === 'number') {
      const n = typeof value === 'number' || typeof value === 'string' ? Number(value) : NaN
      if (!Number.isFinite(n)) reason = 'number'
      else if (type === 'integer' && !Number.isInteger(n)) reason = 'integer'
      else if (minimum !== undefined && n < minimum) reason = 'minimum'
      else if (maximum !== undefined && n > maximum) reason = 'maximum'
    } else if (type === 'enum' && !field.enum?.includes(value)) reason = 'enum'
    else if (type === 'boolean' && typeof value !== 'boolean') reason = 'boolean'
    else if (type === 'string' && typeof value !== 'string') reason = 'string'
    else if (type === 'json') {
      const nested = decode(value)
      if (
        nested === undefined ||
        (field.jsonType === 'array' && !Array.isArray(nested)) ||
        (field.jsonType === 'object' && !isObject(nested))
      )
        reason = 'json'
    }
    if (reason) errors[name] = 'c5AiStudio.mcp.errors.' + reason
  }
  return errors
}

export function formatDebugResult(raw: unknown): { text: string; isJson: boolean } {
  const parsed = decode(raw)
  if (parsed !== undefined) {
    try {
      const text = JSON.stringify(parsed, null, 2)
      if (text !== undefined) return { text, isJson: true }
    } catch {
      // A non-serializable response can still be copied as plain text.
    }
  }
  return { text: String(raw ?? ''), isJson: false }
}
