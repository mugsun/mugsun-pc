import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

const script = readFileSync(resolve(process.cwd(), 'scripts/ci/run-csp-e2e.sh'), 'utf8')
const workflow = readFileSync(resolve(process.cwd(), '.github/workflows/ci.yml'), 'utf8')
const compose = 'docker compose -p "$CSP_E2E_PROJECT_NAME"'

describe('CSP e2e compose 隔离脚本', () => {
  it('忽略通用 COMPOSE_PROJECT_NAME 并显式传入带命名空间的项目名', () => {
    expect(script).toContain('unset COMPOSE_PROJECT_NAME')
    expect(script).toMatch(/else\s+CSP_E2E_PROJECT_NAME="mugsun-csp-e2e-\$\$-\$\{RANDOM\}"\s+fi/)
    expect(script).toContain(`DC=(${compose} `)
  })

  it('启动、失败诊断和最终清理都使用本次 job 的项目名', () => {
    const job = workflow.split(/^ {2}csp-e2e:\s*$/m)[1].split(/^ {2}\S/m)[0]
    const [settings, ...steps] = job.split(/^ {6}- name: /m)
    expect(settings).toContain(
      '    env:\n      CSP_E2E_PROJECT_NAME: mugsun-csp-e2e-${{ github.run_id }}-${{ github.run_attempt }}'
    )
    expect(job.match(/CSP_E2E_PROJECT_NAME\s*:/g)).toHaveLength(1)
    expect(steps.some((step) => step.includes('run: scripts/ci/run-csp-e2e.sh'))).toBe(true)
    for (const [condition, command] of [
      ['failure()', 'logs --tail'],
      ['always()', 'down -v --remove-orphans']
    ]) {
      const step = steps.find((item) => item.includes(command))
      expect(step).toContain(`if: ${condition}`)
      expect(step).toContain(compose)
    }
    expect(workflow).not.toMatch(/docker compose -p mugsun-csp-e2e/)
  })

  it('KEEP=1 只保留栈，退出清理仍由同一项目名控制', () => {
    expect(script).toMatch(/if \[\[ "\$\{KEEP:-0\}" == 1 \]\]; then[\s\S]*return 0/)
    expect(script.match(/down -v/g)).toHaveLength(1)
    expect(script).toMatch(/trap cleanup EXIT\s+"\${DC\[@\]}" up -d/)
  })
})
