/**
 * CSV 安全导出工具模块
 *
 * 遵循 RFC 4180 并防御 Excel / LibreOffice / WPS 等表格软件的公式注入（CSV Injection）。
 *
 * @module utils/csv
 */

/**
 * 匹配公式触发字符：
 * - 行首直接为 `= + - @ \t \r \n` 或全角 `＝ ＋ － ＠`
 * - 或前导空白（含普通空格、制表符、换行、不间断空格、全角空格）后紧跟上述触发符
 */
const FORMULA_TRIGGER_RE = /^[ \t\r\n\f\v\u00A0\u3000]*[=+\-@\t\r\n＝＋－＠]/

/**
 * 转义单个 CSV 单元格值：
 * 1. null / undefined 归一化为空串；
 * 2. 若匹配公式注入触发模式，前置单引号 `'`；
 * 3. 若包含逗号、双引号或换行符，按 RFC 4180 包裹双引号并将内部双引号双写。
 */
export function escapeCsvCell(value: unknown): string {
  const raw = value === null || value === undefined ? '' : String(value)
  const neutralized = FORMULA_TRIGGER_RE.test(raw) ? `'${raw}` : raw
  if (/[",\r\n]/.test(neutralized)) {
    return `"${neutralized.replace(/"/g, '""')}"`
  }
  return neutralized
}

/**
 * 构造带 UTF-8 BOM 与 CRLF 换行的 CSV 文本内容（兼容 Excel 正确识别中文编码）。
 */
export function buildCsvContent(headers: string[], rows: unknown[][]): string {
  const lines = [
    headers.map(escapeCsvCell).join(','),
    ...rows.map((row) => row.map(escapeCsvCell).join(','))
  ]
  return `\uFEFF${lines.join('\r\n')}`
}
