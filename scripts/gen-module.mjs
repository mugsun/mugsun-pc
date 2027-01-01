#!/usr/bin/env node
import { parseArgs, isDeepStrictEqual } from 'node:util'
import { randomBytes } from 'node:crypto'
import {
  closeSync,
  lstatSync,
  mkdirSync,
  openSync,
  readFileSync,
  realpathSync,
  renameSync,
  rmdirSync,
  unlinkSync,
  writeFileSync
} from 'node:fs'
import path from 'node:path'
import { format, resolveConfig } from 'prettier'
import { api, dialog, unitTest } from './gen-module/resource.mjs'
import { page } from './gen-module/page.mjs'

const usage =
  'pnpm run gen:module -- --name <name> --domain <system|biz> --title <中文名> --en <English> [--layout <crud|tree-table|master-detail|cockpit>] [--fields "code:string:编码:Code"] [--dry-run] [--out <dir>]'
const defaults =
  'code:string:编码:Code,name:string:名称:Name,status:status:状态:Status,remark:text:备注:Remark'
const capitalize = (s) => s[0].toUpperCase() + s.slice(1)
const object = (value) => value !== null && typeof value === 'object' && !Array.isArray(value)

function label(value, english) {
  if (!value?.trim() || /[{}@|<>\p{Cc}]/u.test(value))
    throw new Error('请填写不含 Vue I18n 保留符号的纯文本标题和字段名')
  if (english && /[\p{Script=Han}\u3000-\u303f\uff00-\uffef]/u.test(value))
    throw new Error('英文文案不能包含中文或全角字符')
  return value.trim()
}

function parseFields(spec) {
  const used = new Set([
    'id',
    'operation',
    'categoryId',
    'pageNum',
    'pageSize',
    'constructor',
    'prototype',
    '__proto__'
  ])
  const fields = spec.split(',').map((entry) => {
    const parts = entry.split(':').map((v) => v.trim())
    const [key, type, zh, en] = parts
    if (parts.length !== 4 || !/^[a-z][a-zA-Z0-9_]*$/.test(key) || used.has(key))
      throw new Error('字段格式、保留字或重名错误，请使用 code:string:编码:Code')
    if (!['string', 'number', 'status', 'date', 'text'].includes(type))
      throw new Error('字段类型应为 string、number、status、date 或 text')
    used.add(key)
    return { key, type, zh: label(zh), en: label(en, true) }
  })
  if (fields.length > 32) throw new Error('单个编辑表单最多支持 32 个字段')
  return fields
}

function options() {
  const args = process.argv.slice(2)
  if (args[0] === '--') args.shift()
  const string = { type: 'string' }
  const { values: v } = parseArgs({
    args,
    options: {
      name: string,
      domain: string,
      title: string,
      en: string,
      layout: { type: 'string', default: 'crud' },
      fields: string,
      out: string,
      'dry-run': { type: 'boolean' },
      help: { type: 'boolean' }
    }
  })
  if (v.help) {
    console.log(usage)
    return
  }
  if (
    !/^[a-z][a-z0-9]*(?:[-_][a-z0-9]+)*$/.test(v.name ?? '') ||
    !['biz', 'system'].includes(v.domain) ||
    !['crud', 'tree-table', 'master-detail', 'cockpit'].includes(v.layout)
  )
    throw new Error(usage)
  const name = v.name.replaceAll('_', '-')
  const [first, ...rest] = name.split('-')
  const camel = first + rest.map(capitalize).join('')
  const key = v.domain + '_' + name.replaceAll('-', '_') + '_table'
  if (key.length > 128 || ['constructor', 'prototype'].includes(camel))
    throw new Error('模块名过长或与系统属性冲突')
  const fields = parseFields(v.fields ?? defaults)
  return {
    domain: v.domain,
    name,
    camel,
    model: capitalize(camel),
    key,
    fields,
    layout: v.layout,
    title: { zh: label(v.title), en: label(v.en, true) },
    locale: `pages.${v.domain}.${camel}`,
    permission: `${v.domain === 'system' ? 'sys' : 'biz'}:${name}`,
    tree: v.layout === 'tree-table',
    detail: v.layout === 'master-detail',
    cockpit: v.layout === 'cockpit',
    out: path.resolve(v.out ?? '.'),
    dry: v['dry-run']
  }
}

function messages(o, lang) {
  const tr = (zh, en) => (lang === 'zh' ? zh : en)
  const title = o.title[lang]
  return {
    title,
    create: tr('新增' + title, 'Add ' + title),
    editTitle: tr('编辑' + title, 'Edit ' + title),
    edit: tr('编辑', 'Edit'),
    remove: tr('删除', 'Delete'),
    operation: tr('操作', 'Actions'),
    cancel: tr('取消', 'Cancel'),
    save: tr('保存', 'Save'),
    required: tr('请填写{field}', '{field} is required'),
    empty: tr('暂无记录', 'No records yet'),
    noMatches: tr('没有符合条件的记录', 'No matching records'),
    enabled: tr('启用', 'Enabled'),
    disabled: tr('停用', 'Disabled'),
    retry: tr('重试', 'Retry'),
    failed: tr('加载失败，请重试', 'Could not load data. Please try again.'),
    ...(o.tree
      ? {
          categories: tr('分类', 'Categories'),
          filter: tr('查找分类', 'Find a category'),
          all: tr('全部分类', 'All categories'),
          noCategory: tr('未找到分类', 'No categories found')
        }
      : {}),
    ...(o.detail
      ? {
          view: tr('查看', 'View'),
          details: tr('记录详情', 'Record details'),
          items: tr('明细项目', 'Line items'),
          item: tr('项目', 'Item'),
          value: tr('数值', 'Value'),
          noItems: tr('暂无明细', 'No line items')
        }
      : {}),
    ...(o.cockpit
      ? {
          metrics: {
            total: tr('符合条件的记录', 'Matching records'),
            page: tr('本页记录', 'Records on page'),
            pages: tr('总页数', 'Total pages'),
            size: tr('每页条数', 'Page size')
          }
        }
      : {}),
    fields: Object.fromEntries(o.fields.map((f) => [f.key, f[lang]]))
  }
}

function merge(source, o, lang) {
  const json = JSON.parse(source)
  if (!object(json)) throw new Error('语言包根节点必须为对象')
  let parent = json
  for (const part of ['pages', o.domain]) {
    if (!Object.hasOwn(parent, part)) parent[part] = {}
    if (!object(parent[part])) throw new Error('语言包路径冲突 ' + o.locale)
    parent = parent[part]
  }
  const next = messages(o, lang)
  if (Object.hasOwn(parent, o.camel)) {
    if (isDeepStrictEqual(parent[o.camel], next)) return source
    throw new Error('语言包节点已存在 ' + o.locale)
  }
  parent[o.camel] = next
  return JSON.stringify(json, null, 2) + '\n'
}

// Resolve aliases of the user-selected root (including macOS /tmp) once.
// Below this boundary every component, including the final file, must be real.
function canonicalOutput(out) {
  let ancestor = out
  while (!lstatSync(ancestor, { throwIfNoEntry: false })) {
    const parent = path.dirname(ancestor)
    if (parent === ancestor) throw new Error('无法解析输出目录')
    ancestor = parent
  }
  return path.join(realpathSync(ancestor), path.relative(ancestor, out))
}

function inspect(file) {
  const stat = lstatSync(file, { throwIfNoEntry: false })
  if (stat?.isSymbolicLink()) throw new Error('拒绝写入符号链接 (symlink) ' + file)
  return stat
}

function checkTarget(root, file) {
  let part = root
  for (const segment of path.relative(root, file).split(path.sep)) {
    part = path.join(part, segment)
    const stat = inspect(part)
    if (!stat) return
    if (part === file) {
      if (!stat.isFile()) throw new Error('目标不是普通文件 ' + file)
      return stat
    }
    if (!stat.isDirectory()) throw new Error('路径不是目录 ' + part)
  }
}

// Record undo steps as soon as each resource exists, even before the first
// write. Reverse order removes children before their newly created parents.
function ensureDirectory(dir, undo) {
  const stat = inspect(dir)
  if (stat?.isDirectory()) return
  if (stat) throw new Error('路径不是目录 ' + dir)
  ensureDirectory(path.dirname(dir), undo)
  mkdirSync(dir)
  undo.push(() => rmdirSync(dir))
}

function writeAndClose(fd, content) {
  try {
    writeFileSync(fd, content)
  } finally {
    closeSync(fd)
  }
}

function replaceLocale(root, file, content, mode) {
  const temp = path.join(
    path.dirname(file),
    '.' + path.basename(file) + '.' + randomBytes(8).toString('hex') + '.tmp'
  )
  const fd = openSync(temp, 'wx', mode)
  try {
    writeAndClose(fd, content)
    checkTarget(root, file)
    renameSync(temp, file)
  } catch (error) {
    unlinkSync(temp)
    throw error
  }
}

function commitFiles(root, pending, snapshots) {
  const undo = []
  try {
    for (const [file, content] of pending) {
      checkTarget(root, file)
      ensureDirectory(path.dirname(file), undo)
      const snapshot = snapshots.get(file)
      if (snapshot?.existed) {
        replaceLocale(root, file, content, snapshot.mode)
        undo.push(() => replaceLocale(root, file, snapshot.content, snapshot.mode))
      } else {
        const fd = openSync(file, 'wx')
        undo.push(() => unlinkSync(file))
        writeAndClose(fd, content)
      }
    }
  } catch (error) {
    for (const revert of undo.reverse()) {
      try {
        revert()
      } catch (rollbackError) {
        console.error('回滚失败', rollbackError.message)
      }
    }
    throw error
  }
}

async function generate(o) {
  const view = `src/views/${o.domain}/${o.name}`
  const sources = new Map([
    [`src/api/${o.name}.ts`, api(o)],
    [view + '/index.vue', page(o)],
    [`${view}/modules/${o.name}-dialog.vue`, dialog(o)],
    [`tests/unit/${o.domain}/${o.name}.test.ts`, unitTest(o)]
  ])
  const locales = ['zh', 'en'].map((lang) => [`src/locales/langs/${lang}.json`, lang])
  console.log(
    `${o.dry ? '[dry-run] ' : ''}${o.layout} /${o.domain}/${o.name}  ${o.model}  ${o.key}`
  )
  for (const file of [...sources.keys(), ...locales.map(([file]) => file)]) console.log(file)
  const keys = (obj, prefix) =>
    Object.entries(obj).flatMap(([key, v]) =>
      object(v) ? keys(v, prefix + '.' + key) : [prefix + '.' + key]
    )
  console.log(keys(messages(o, 'zh'), o.locale).join(', '))
  if (o.dry) return
  const root = canonicalOutput(o.out)
  const config = await resolveConfig(import.meta.filename)
  const pending = new Map()
  const snapshots = new Map()
  // Finish asynchronous formatting before checking any existing output.
  for (const [rel, source] of sources) {
    const file = path.join(root, rel)
    pending.set(file, await format(source, { ...config, filepath: file }))
  }
  const targets = [...pending.keys(), ...locales.map(([rel]) => path.join(root, rel))]
  const existing = new Map(targets.map((file) => [file, checkTarget(root, file)]))
  for (const [file, text] of pending) {
    if (!existing.get(file)) continue
    if (readFileSync(file, 'utf8') !== text)
      throw new Error('拒绝覆盖已有文件 ' + path.relative(root, file))
    pending.delete(file)
  }
  for (const [rel, lang] of locales) {
    const file = path.join(root, rel)
    const stat = existing.get(file)
    const content = stat ? readFileSync(file) : undefined
    snapshots.set(file, { existed: !!stat, content, mode: stat?.mode })
    const source = content?.toString('utf8') ?? '{}'
    const next = merge(source, o, lang)
    if (next !== source) pending.set(file, next)
  }
  commitFiles(root, pending, snapshots)
}

try {
  const o = options()
  if (o) await generate(o)
} catch (error) {
  console.error(error.message)
  process.exitCode = 1
}
