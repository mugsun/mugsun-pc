import path from 'node:path'

export const meta = { name: 'eslint-plugin-mugsun', version: '3.0.0' }

function problem(message, create, extra = {}) {
  return {
    meta: { type: 'problem', schema: [], messages: { invalid: message }, ...extra },
    create
  }
}

function filename(context) {
  return path.relative(context.cwd, context.filename).replaceAll('\\', '/')
}

function template(context, visitors, script = {}) {
  const services = context.sourceCode.parserServices
  return services.defineTemplateBodyVisitor?.(visitors, script) ?? script
}

function literal(node) {
  if (node?.type === 'Literal') return node.value
  if (node?.type === 'TemplateLiteral' && !node.expressions.length)
    return node.quasis[0].value.cooked
  if (['TSAsExpression', 'TSSatisfiesExpression', 'TSTypeAssertion'].includes(node?.type)) {
    return literal(node.expression)
  }
}

function propName(attr) {
  if (!attr.directive) return attr.key.name
  if (attr.key.name.name === 'bind') return attr.key.argument?.name
}

function propValue(attr) {
  return attr.directive ? literal(attr.value?.expression) : attr.value?.value
}

function report(context, node, fix) {
  context.report({ node, messageId: 'invalid', fix })
}

const singleRoot = problem(
  '路由页须有一个可透传 class 的真实根元素，请把弹窗放入根容器。',
  (context) => {
    const view = /(?:^|\/)(?:src|modules\/.+?)\/views\/(.+\.vue)$/i.exec(filename(context))?.[1]
    if (
      !view ||
      /(?:^|\/)(?:components|modules|shared|drawer)\/|-(?:drawer|dialog|modal)\.vue$|^lab\/LabNav\.vue$|^system\/api-key\/ApiKeyLogsDrawer\.vue$/i.test(
        view
      )
    )
      return {}
    return template(context, {
      VElement(node) {
        if (node !== context.sourceCode.ast.templateBody) return
        const roots = node.children.filter((child) =>
          child.type === 'VElement'
            ? child.name !== 'teleport'
            : child.type === 'VExpressionContainer' ||
              (child.type === 'VText' && child.value.trim())
        )
        if (roots.length !== 1 || roots[0].type !== 'VElement' || roots[0].name === 'template') {
          report(context, node.startTag)
        }
      }
    })
  }
)

const closePolicy = problem(
  'ElDialog 必须显式设置 :close-on-click-modal="false"，避免误关丢稿。',
  (context) => {
    const allowTrue = /(?:^|\/)art-global-search\/index\.vue$/.test(filename(context))
    const binding = ':close-on-click-modal="false"'
    return template(context, {
      VElement(node) {
        if (!['eldialog', 'el-dialog'].includes(node.name)) return
        const tag = node.startTag
        const policyIndex = tag.attributes.findIndex((a) =>
          ['close-on-click-modal', 'closeonclickmodal'].includes(propName(a))
        )
        const lastSpreadIndex = tag.attributes.findLastIndex(
          (a) => a.directive && a.key.name.name === 'bind' && !a.key.argument
        )
        const policy = tag.attributes[policyIndex]
        const spread = tag.attributes[lastSpreadIndex]
        if (!policy) {
          const offset = tag.range[0] + 1 + node.rawName.length
          report(context, tag, (fixer) =>
            spread
              ? fixer.insertTextAfter(spread, ' ' + binding)
              : fixer.insertTextAfterRange([offset, offset], ' ' + binding)
          )
          return
        }
        const value = propValue(policy)
        const isValid = value === false || (allowTrue && value === true)
        const isStaticInvalid = value === true || !policy.directive || typeof value === 'string'
        // Dynamic expressions need a human decision, regardless of spread order.
        if (!isValid && !isStaticInvalid) {
          report(context, policy)
          return
        }
        if (lastSpreadIndex > policyIndex) {
          // Keep valid bindings verbatim, including the global search opt-in.
          const replacement = isValid ? context.sourceCode.getText(policy) : binding
          report(context, policy, (fixer) => {
            const [start, end] = policy.range
            const before = context.sourceCode.text[start - 1]
            return [
              fixer.removeRange([/\s/.test(before) ? start - 1 : start, end]),
              fixer.insertTextAfter(spread, ' ' + replacement)
            ]
          })
        } else if (!isValid) {
          report(context, policy, (fixer) => fixer.replaceText(policy, binding))
        }
      }
    })
  },
  { fixable: 'code' }
)

const destructive = new Set([
  'delete',
  'remove',
  'del',
  'reset',
  'disable',
  'clear',
  'clean',
  'revoke',
  'purge',
  'ban',
  'kick',
  'kickout',
  'terminate',
  'stop',
  'reject',
  'unbind'
])

function hasVerb(name) {
  return name
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/([A-Z])([A-Z][a-z])/g, '$1 $2')
    .toLowerCase()
    .split(/[^a-z]+/)
    .some((word) => destructive.has(word))
}

// Vue event handlers can be statement lists (VOnExpression), not just expressions.
function someNode(context, node, test) {
  if (!node) return false
  if (Array.isArray(node)) return node.some((child) => someNode(context, child, test))
  if (test(node)) return true
  const keys =
    node.type === 'VOnExpression' ? ['body'] : (context.sourceCode.visitorKeys[node.type] ?? [])
  return keys.some((key) => someNode(context, node[key], test))
}

function localMutation(node) {
  if (!node) return false
  if (node.type === 'VOnExpression') return node.body.length === 1 && localMutation(node.body[0])
  if (node.type === 'ExpressionStatement' || node.type === 'ChainExpression')
    return localMutation(node.expression)
  if (node.type === 'LogicalExpression' && node.operator === '&&') {
    return ['Identifier', 'MemberExpression'].includes(node.left.type) && localMutation(node.right)
  }
  if (node.type === 'AssignmentExpression' && node.operator === '=') {
    return (
      /visible$/i.test(node.left.name ?? node.left.property?.name) && literal(node.right) === false
    )
  }
  return (
    node.type === 'CallExpression' &&
    node.callee.property?.name === 'splice' &&
    node.arguments.every((arg) => ['Identifier', 'Literal', 'MemberExpression'].includes(arg.type))
  )
}

// Exact file + event pairs only. A different event in the same component is checked.
const localActions = new Set([
  // Clear local editor inputs, preview settings or unsaved selections.
  'src/views/system/crypto/index.vue:clearInput',
  'src/views/system/gen/index.vue:resetPreview()',
  'src/views/system/role/modules/role-permission-dialog.vue:clearAllNodes',
  'src/views/system/tenant-package/index.vue:clearAllMenus',
  'src/views/system/user/modules/user-role-dialog.vue:clearAllRoles',
  'modules/ai/views/prompt/index.vue:clearValues',
  // Unsaved form rows, canvas nodes and map overlays.
  'src/views/system/flow-def/index.vue:removeNode(idx)',
  'src/views/system/flow-graph/GraphChain.vue:removeNode(idx)',
  'src/views/system/report/index.vue:removeChart(idx)',
  'modules/track/views/funnel/index.vue:removeStep(i)',
  'modules/ai/views/app/components/WorkflowNodeProperties.vue:removeBranch(Number(bi))',
  "modules/ai/views/app/components/WorkflowNodeProperties.vue:emit('remove')",
  "modules/ai/views/gen/GenHistoryDrawer.vue:emit('remove', entry.id)",
  'modules/ai/views/gen/GenLayout.vue:stop',
  'modules/ai/views/assistant/ChatPanel.vue:stopAndFocus',
  'modules/gis/components/GisPick.vue:clear',
  'modules/gis/views/workspace/components/LayerPanel.vue:dropOverlay(row.id)',
  'modules/gis/views/workspace/components/TilesetPanel.vue:dropTileset(row.id)',
  'modules/gis/views/workspace/components/SketchPanel.vue:sketch?.removeById(row.id)',
  'modules/gis/views/lab/TrajectoryHud.vue:player.reset',
  'src/views/system/user-center/index.vue:resetDraftProfile',
  'src/views/system/top-menu/index.vue:clearChecked',
  // Self-service operations and workflow actions authorized per task, not per menu.
  "src/views/system/user-center/index.vue:unbindSocial('mock')",
  'src/views/system/message/index.vue:removeSelected',
  'src/views/system/message/index.vue:removeOne(row)',
  "src/views/system/flow-todo/index.vue:open('reject', row as TodoRow)",
  "src/views/system/flow-center/components/ApprovalActions.vue:emit('operation', 'reject')",
  "src/views/system/flow-center/components/ApprovalTaskTabs.vue:emit('revoke', row as FlowTask)",
  'modules/ai/views/assistant/ChatPanel.vue:removeSession(s)',
  'modules/ai/views/assistant/ChatPanel.vue:clearMessages'
])

// Existing AI controllers have no documented per-action codes in this repository.
// Retire each entry when the server publishes its matching permission. Never
// infer a permission from an endpoint or grandfather a second matching button.
const legacyAiRemovals = [
  'modules/ai/views/dashboard/design.vue:remove',
  "modules/ai/views/knowledge/components/KbAssetActions.vue:emit('remove')",
  ...['model', 'knowledge', 'prompt', 'mcp', 'vector'].map(
    (resource) => 'modules/ai/views/' + resource + '/index.vue:remove(row)'
  )
]

function requiresPermission(context, click, action, legacy) {
  const expr = click?.value?.expression
  const handler = expr ? context.sourceCode.getText(expr).trim() : ''
  if (
    action === 'query' &&
    /^(?:(?:on|handle)?reset(?:Search|LogSearch|Query|Logs|Zoom|Samples|Measure|FunnelFilter)?|clearFilters|emit\(['"]reset['"]\))$/i.test(
      handler
    )
  )
    return false
  if (action === 'delete' && legacy.delete(filename(context) + ':' + handler)) return false
  if (localMutation(expr) || localActions.has(filename(context) + ':' + handler)) return false
  return (
    action === 'delete' ||
    someNode(context, expr, (node) => {
      if (node.type === 'Identifier') return hasVerb(node.name)
      if (node.type === 'UnaryExpression' && node.operator === 'delete') return true
      return (
        node.type === 'Literal' &&
        typeof node.value === 'string' &&
        ['emit', '$emit'].includes(node.parent?.callee?.name) &&
        hasVerb(node.value)
      )
    })
  )
}

function unwrap(node) {
  while (
    [
      'TSAsExpression',
      'TSNonNullExpression',
      'TSSatisfiesExpression',
      'TSTypeAssertion',
      'ChainExpression'
    ].includes(node?.type)
  ) {
    node = node.expression
  }
  return node
}

function nonEmptyPermission(expr) {
  const node = unwrap(expr)
  switch (node?.type) {
    case 'Literal':
      return typeof node.value === 'string' && node.value.trim().length > 0
    case 'TemplateLiteral':
      return (
        node.quasis.some((q) => (q.value.cooked ?? q.value.raw).trim().length > 0) ||
        node.expressions.some(nonEmptyPermission)
      )
    case 'Identifier':
      return node.name !== 'undefined' && node.name !== 'NaN'
    case 'MemberExpression':
    case 'CallExpression':
      return true
    case 'ArrayExpression':
      return (
        node.elements.length > 0 &&
        node.elements.every(
          (el) => el && nonEmptyPermission(el.type === 'SpreadElement' ? el.argument : el)
        )
      )
    case 'BinaryExpression':
      return (
        node.operator === '+' && nonEmptyPermission(node.left) && nonEmptyPermission(node.right)
      )
    case 'LogicalExpression':
      if (node.operator === '&&')
        return !isStaticallyFalsy(node.left) && nonEmptyPermission(node.right)
      return (
        (node.operator === '||' || node.operator === '??') &&
        nonEmptyPermission(node.left) &&
        nonEmptyPermission(node.right)
      )
    case 'ConditionalExpression':
      return nonEmptyPermission(node.consequent) && nonEmptyPermission(node.alternate)
    default:
      return false
  }
}

// Unknown runtime values are neither provably truthy nor provably falsy.
function isStaticallyTruthy(expr) {
  const node = unwrap(expr)
  switch (node?.type) {
    case 'Literal':
    case 'TemplateLiteral':
      return Boolean(literal(node))
    case 'ObjectExpression':
    case 'ArrayExpression':
    case 'FunctionExpression':
    case 'ArrowFunctionExpression':
      return true
    case 'UnaryExpression':
      return node.operator === '!' && isStaticallyFalsy(node.argument)
    default:
      return false
  }
}

function isStaticallyFalsy(expr) {
  const node = unwrap(expr)
  switch (node?.type) {
    case 'Literal':
      return !node.value
    case 'TemplateLiteral':
      return literal(node) === ''
    case 'Identifier':
      return node.name === 'undefined' || node.name === 'NaN'
    case 'UnaryExpression':
      if (node.operator === 'void') return true
      if (node.operator === '!') return isStaticallyTruthy(node.argument)
      return (node.operator === '+' || node.operator === '-') && isStaticallyFalsy(node.argument)
    case 'LogicalExpression':
      if (node.operator === '&&') {
        return isStaticallyFalsy(node.left) || isStaticallyFalsy(node.right)
      }
      return (
        (node.operator === '||' || node.operator === '??') &&
        isStaticallyFalsy(node.left) &&
        isStaticallyFalsy(node.right)
      )
    case 'ConditionalExpression':
      return isStaticallyFalsy(node.consequent) && isStaticallyFalsy(node.alternate)
    default:
      return false
  }
}

// Every path that makes the button visible must require an affirmative permission.
function requiresPositiveHasPerm(expr) {
  const node = unwrap(expr)
  switch (node?.type) {
    case 'CallExpression':
      return unwrap(node.callee)?.name === 'hasPerm' && nonEmptyPermission(node.arguments[0])
    case 'LogicalExpression':
      if (node.operator === '&&') {
        return requiresPositiveHasPerm(node.left) || requiresPositiveHasPerm(node.right)
      }
      return (
        (node.operator === '||' || node.operator === '??') &&
        requiresPositiveHasPerm(node.left) &&
        requiresPositiveHasPerm(node.right)
      )
    case 'ConditionalExpression':
      return (
        (requiresPositiveHasPerm(node.consequent) && requiresPositiveHasPerm(node.alternate)) ||
        (requiresPositiveHasPerm(node.test) && isStaticallyFalsy(node.alternate))
      )
    default:
      return false
  }
}

const permission = problem(
  '危险按钮须在同一元素上声明 v-perm 或用 v-if / v-show 调用 hasPerm()。',
  (context) => {
    const legacy = new Set(legacyAiRemovals)
    return template(context, {
      VElement(node) {
        if (!['elbutton', 'el-button'].includes(node.name)) return
        const attrs = node.startTag.attributes
        const value = (name) => {
          const attr = attrs.find((a) => propName(a) === name)
          return attr && propValue(attr)
        }
        const guarded = attrs.some((a) => {
          if (!a.directive) return false
          const directive = a.key.name.name
          if (directive === 'perm') return nonEmptyPermission(a.value?.expression)
          return ['if', 'show'].includes(directive) && requiresPositiveHasPerm(a.value?.expression)
        })
        if (guarded) return
        const click = attrs.find(
          (a) => a.directive && a.key.name.name === 'on' && a.key.argument?.name === 'click'
        )
        if (requiresPermission(context, click, value('data-gate-action'), legacy))
          report(context, node.startTag)
      }
    })
  }
)

const persistKey = problem(
  'persistKey / tableKey 必须以字母开头，仅限字母、数字、下划线或连字符，最长 128 位。',
  (context) => {
    function check(node, value) {
      if (typeof value === 'string' && !/^[A-Za-z][A-Za-z0-9_-]{0,127}$/.test(value))
        report(context, node)
    }
    function property(node) {
      const key =
        !node.computed && node.key.type === 'Identifier' ? node.key.name : literal(node.key)
      if (key === 'persistKey' || key === 'tableKey') check(node.value, literal(node.value))
    }
    return template(
      context,
      {
        Property: property,
        VAttribute(attr) {
          if (['persist-key', 'persistkey', 'table-key', 'tablekey'].includes(propName(attr)))
            check(attr, propValue(attr))
        }
      },
      { Property: property }
    )
  }
)

const eagerI18n = problem(
  '请在函数内调用 t / $t，withDefaults 的翻译默认值须使用工厂函数。',
  (context) => {
    const doc = context.sourceCode.parserServices.getDocumentFragment?.()
    const setup = doc?.children.find(
      (n) => n.name === 'script' && n.startTag.attributes.some((a) => a.key.name === 'setup')
    )
    return {
      CallExpression(node) {
        if (!['$t', 't'].includes(node.callee.name)) return
        for (
          let child = node, parent = node.parent;
          parent;
          child = parent, parent = parent.parent
        ) {
          if (
            ['FunctionDeclaration', 'FunctionExpression', 'ArrowFunctionExpression'].includes(
              parent.type
            )
          )
            return
          if (
            parent.type === 'CallExpression' &&
            parent.callee.name === 'withDefaults' &&
            parent.arguments[1] === child
          ) {
            report(context, node)
            return
          }
        }
        if (setup && node.range[0] >= setup.range[0] && node.range[1] <= setup.range[1]) return
        report(context, node)
      }
    }
  }
)

function isFragment(node) {
  const parent = node.parent
  if (parent?.type === 'CallExpression') {
    const method = parent.callee.name ?? parent.callee.property?.name
    if (
      ['querySelector', 'querySelectorAll', 'closest', 'matches', 'getElementById'].includes(method)
    )
      return true
    if (method === 'setAttribute' && ['href', 'xlink:href'].includes(literal(parent.arguments[0])))
      return true
  }
  const key = parent?.key ?? parent?.id ?? parent?.left?.property ?? parent?.left ?? parent?.name
  return /^(href|hash|to|url|selector)$/i.test(key?.name ?? key?.value)
}

const scriptColor = problem(
  '请使用语义色变量，如 var(--el-color-primary)，不要在脚本中硬编码 HEX。',
  (context) => {
    function check(node, value) {
      if (typeof value !== 'string' || !value.includes('#') || isFragment(node)) return
      const text = value.replace(
        /https?:\/\/[^\s"'<>]+|url\(\s*[^)]*\)|\b(?:href|hash|to)\s*=\s*['"]?#[\w-]+/gi,
        ' '
      )
      if (/(?<![\w./-])#(?:[\da-f]{3,4}|[\da-f]{6}|[\da-f]{8})(?![\w-]|\s*\{)/i.test(text))
        report(context, node)
    }
    return {
      Literal(node) {
        check(node, node.value)
      },
      TemplateElement(node) {
        check(node.parent, node.value.cooked ?? node.value.raw)
      }
    }
  }
)

export const rules = {
  'single-root-route-view': singleRoot,
  'dialog-explicit-close-policy': closePolicy,
  'dangerous-action-permission': permission,
  'valid-persist-key': persistKey,
  'no-eager-module-i18n': eagerI18n,
  'no-hardcoded-hex-in-script': scriptColor
}

export default { meta, rules }
