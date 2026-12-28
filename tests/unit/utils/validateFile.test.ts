import { describe, expect, it } from 'vitest'
import { detectFileSignature, validateFileSignature } from '@/utils/file/validateFile'

function makeFile(bytes: number[], name: string, type: string): File {
  return new File([new Uint8Array(bytes)], name, { type })
}

function makeTextFile(content: string, name: string, type: string): File {
  return new File([content], name, { type })
}

const PNG_BYTES = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d]
const JPEG_BYTES = [0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01]
const GIF89_BYTES = [0x47, 0x49, 0x46, 0x38, 0x39, 0x61, 0x01, 0x00, 0x01, 0x00]
const GIF87_BYTES = [0x47, 0x49, 0x46, 0x38, 0x37, 0x61, 0x01, 0x00, 0x01, 0x00]
const WEBP_BYTES = [
  0x52,
  0x49,
  0x46,
  0x46, // RIFF
  0x24,
  0x00,
  0x00,
  0x00, // size
  0x57,
  0x45,
  0x42,
  0x50, // WEBP
  0x56,
  0x50,
  0x38,
  0x20
]
const PDF_BYTES = [0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x37]
const ZIP_BYTES = [0x50, 0x4b, 0x03, 0x04, 0x14, 0x00, 0x06, 0x00]

describe('validateFileSignature', () => {
  it('detectFileSignature 正确识别 PNG / JPEG / GIF / WEBP / PDF / ZIP', () => {
    expect(detectFileSignature(new Uint8Array(PNG_BYTES))).toBe('png')
    expect(detectFileSignature(new Uint8Array(JPEG_BYTES))).toBe('jpeg')
    expect(detectFileSignature(new Uint8Array(GIF89_BYTES))).toBe('gif')
    expect(detectFileSignature(new Uint8Array(GIF87_BYTES))).toBe('gif')
    expect(detectFileSignature(new Uint8Array(WEBP_BYTES))).toBe('webp')
    expect(detectFileSignature(new Uint8Array(PDF_BYTES))).toBe('pdf')
    expect(detectFileSignature(new Uint8Array(ZIP_BYTES))).toBe('zip')
    expect(detectFileSignature(new Uint8Array([0x50, 0x4b, 0x05, 0x06]))).toBe('zip')
    expect(detectFileSignature(new Uint8Array([0x50, 0x4b, 0x07, 0x08]))).toBe('zip')
    // 过短与部分匹配魔数
    expect(detectFileSignature(new Uint8Array([0x89, 0x50]))).toBe('unknown')
    expect(
      detectFileSignature(new Uint8Array([0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0, 0, 0, 0]))
    ).toBe('unknown')
  })

  it('校验 zip 同时允许 zip 与 read-failed 异常处理', async () => {
    expect(
      await validateFileSignature(makeFile(ZIP_BYTES, 'a.zip', 'application/zip'), ['zip'])
    ).toEqual({
      valid: true,
      detected: 'zip'
    })
    expect(
      await validateFileSignature(makeFile(ZIP_BYTES, 'a.zip', 'application/zip'), ['zip', 'xlsx'])
    ).toEqual({
      valid: true,
      detected: 'zip'
    })
    const badBlob = {
      size: 10,
      slice: () => ({
        arrayBuffer: () => Promise.reject(new Error('io'))
      })
    } as unknown as Blob
    expect(await validateFileSignature(badBlob, ['png'])).toEqual({
      valid: false,
      detected: 'unknown',
      reason: 'read-failed'
    })
  })

  it('校验允许的真实图片和文档格式通过', async () => {
    const imgAllowed = ['png', 'jpeg', 'gif', 'webp'] as const
    expect(
      (await validateFileSignature(makeFile(PNG_BYTES, 'a.png', 'image/png'), imgAllowed)).valid
    ).toBe(true)
    expect(
      (await validateFileSignature(makeFile(JPEG_BYTES, 'a.jpg', 'image/jpeg'), imgAllowed)).valid
    ).toBe(true)
    expect(
      (await validateFileSignature(makeFile(GIF89_BYTES, 'a.gif', 'image/gif'), imgAllowed)).valid
    ).toBe(true)
    expect(
      (await validateFileSignature(makeFile(WEBP_BYTES, 'a.webp', 'image/webp'), imgAllowed)).valid
    ).toBe(true)
    expect(
      (await validateFileSignature(makeFile(PDF_BYTES, 'doc.pdf', 'application/pdf'), ['pdf']))
        .valid
    ).toBe(true)
    expect(
      await validateFileSignature(makeFile(ZIP_BYTES, 'sheet.xlsx', 'application/octet-stream'), [
        'xlsx'
      ])
    ).toEqual({
      valid: true,
      detected: 'xlsx'
    })
  })

  it('拒绝伪装成 PNG 的 SVG / HTML / 脚本以及空文件', async () => {
    const imgAllowed = ['png', 'jpeg', 'gif', 'webp'] as const
    const fakeSvg = makeTextFile(
      '<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>',
      'x.png',
      'image/png'
    )
    const fakeHtml = makeTextFile(
      '<!DOCTYPE html><html><body>hi</body></html>',
      'x.png',
      'image/png'
    )
    const fakeScript = makeTextFile('#!/bin/sh\necho pwned\n', 'x.png', 'image/png')
    const empty = new File([], 'empty.png', { type: 'image/png' })

    expect(await validateFileSignature(fakeSvg, imgAllowed)).toEqual({
      valid: false,
      detected: 'unknown',
      reason: 'unsupported-signature'
    })
    expect((await validateFileSignature(fakeHtml, imgAllowed)).valid).toBe(false)
    expect((await validateFileSignature(fakeScript, imgAllowed)).valid).toBe(false)
    expect(await validateFileSignature(empty, imgAllowed)).toEqual({
      valid: false,
      detected: 'unknown',
      reason: 'empty-file'
    })
  })

  it('真实签名但不在允许集合时拒绝并标明 disallowed-type', async () => {
    const result = await validateFileSignature(makeFile(PDF_BYTES, 'disguised.png', 'image/png'), [
      'png',
      'jpeg'
    ])
    expect(result).toEqual({
      valid: false,
      detected: 'pdf',
      reason: 'disallowed-type'
    })
  })
})
