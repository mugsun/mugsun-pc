import { describe, expect, it } from 'vitest'
import { buildCsvContent, escapeCsvCell } from '@/utils/csv'

describe('utils/csv', () => {
  describe('escapeCsvCell', () => {
    it('keeps normal text unchanged', () => {
      expect(escapeCsvCell('hello')).toBe('hello')
      expect(escapeCsvCell('张三')).toBe('张三')
      expect(escapeCsvCell('')).toBe('')
    })

    it('handles null, undefined, numbers, and booleans', () => {
      expect(escapeCsvCell(null)).toBe('')
      expect(escapeCsvCell(undefined)).toBe('')
      expect(escapeCsvCell(0)).toBe('0')
      expect(escapeCsvCell(42)).toBe('42')
      expect(escapeCsvCell(3.14)).toBe('3.14')
      expect(escapeCsvCell(true)).toBe('true')
    })

    it('quotes values containing comma, double quote, or newline per RFC 4180', () => {
      expect(escapeCsvCell('a,b')).toBe('"a,b"')
      expect(escapeCsvCell('say "hi"')).toBe('"say ""hi"""')
      expect(escapeCsvCell('line1\nline2')).toBe('"line1\nline2"')
      expect(escapeCsvCell('line1\r\nline2')).toBe('"line1\r\nline2"')
      expect(escapeCsvCell('a,"b"\nc')).toBe('"a,""b""\nc"')
    })

    it('neutralizes formula injection triggers with leading single quote', () => {
      expect(escapeCsvCell("=CMD|'/C calc'!A0")).toBe("'=CMD|'/C calc'!A0")
      expect(escapeCsvCell('+1+1')).toBe("'+1+1")
      expect(escapeCsvCell('-2+3')).toBe("'-2+3")
      expect(escapeCsvCell(-2)).toBe("'-2")
      expect(escapeCsvCell('@SUM(A1:A2)')).toBe("'@SUM(A1:A2)")
      expect(escapeCsvCell('\t=1+1')).toBe("'\t=1+1")
      expect(escapeCsvCell('\r=1+1')).toBe('"\'\r=1+1"')
      expect(escapeCsvCell('\n=1+1')).toBe('"\'\n=1+1"')
      expect(escapeCsvCell('   =1+1')).toBe("'   =1+1")
      expect(escapeCsvCell('\u3000+1')).toBe("'\u3000+1")
      expect(escapeCsvCell('＝1+1')).toBe("'＝1+1")
      expect(escapeCsvCell('＋1')).toBe("'＋1")
      expect(escapeCsvCell('－1')).toBe("'－1")
      expect(escapeCsvCell('＠SUM(A1)')).toBe("'＠SUM(A1)")
    })

    it('neutralizes formula triggers combined with RFC 4180 quoting', () => {
      expect(escapeCsvCell('=HYPERLINK("https://evil.test","click")')).toBe(
        '"\'=HYPERLINK(""https://evil.test"",""click"")"'
      )
    })

    it('does not prefix whitespace-only text without formula trigger', () => {
      expect(escapeCsvCell('   ')).toBe('   ')
      expect(escapeCsvCell('  normal')).toBe('  normal')
    })
  })

  describe('buildCsvContent', () => {
    it('prepends UTF-8 BOM and joins lines with CRLF', () => {
      const csv = buildCsvContent(
        ['行号', '用户名', '失败原因'],
        [
          [1, '=evil', '包含,逗号'],
          [2, 'alice', null]
        ]
      )
      expect(csv.startsWith('\uFEFF')).toBe(true)
      expect(csv).toBe('\uFEFF行号,用户名,失败原因\r\n1,\'=evil,"包含,逗号"\r\n2,alice,')
    })
  })
})
