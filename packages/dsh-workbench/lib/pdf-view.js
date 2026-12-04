/**
 * PDF 原页面：按页渲染成 PNG（首次渲染后落盘缓存），并按引文在文字层里定位矩形。
 * 矩形用归一化坐标（0–1，原点在页面左上角），前端据此叠加高亮，不依赖渲染分辨率。
 */
import { readFile, writeFile, mkdir } from 'node:fs/promises'
import { join } from 'node:path'
import { deflateSync } from 'node:zlib'
import { loadPdf } from './document-text.js'

const PAGE_SCALE = 1.5
const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])

const CRC_TABLE = (() => {
  const table = new Int32Array(256)
  for (let n = 0; n < 256; n++) {
    let c = n
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
    table[n] = c
  }
  return table
})()

function crc32(buffer) {
  let crc = -1
  for (let i = 0; i < buffer.length; i++) crc = CRC_TABLE[(crc ^ buffer[i]) & 0xff] ^ (crc >>> 8)
  return (crc ^ -1) >>> 0
}

function chunk(type, data) {
  const head = Buffer.alloc(8)
  head.writeUInt32BE(data.length, 0)
  head.write(type, 4, 'ascii')
  const crc = Buffer.alloc(4)
  crc.writeUInt32BE(crc32(Buffer.concat([head.subarray(4), data])), 0)
  return Buffer.concat([head, data, crc])
}

/** 把 pdfium 输出的 RGBA 位图编码成 PNG。只依赖 node:zlib，不引入图像库。 */
export function encodePng(width, height, rgba) {
  const pixels = Buffer.from(rgba.buffer ?? rgba, rgba.byteOffset ?? 0, rgba.length)
  const stride = width * 4
  const raw = Buffer.alloc((stride + 1) * height)
  for (let y = 0; y < height; y++) {
    raw[y * (stride + 1)] = 0
    pixels.copy(raw, y * (stride + 1) + 1, y * stride, y * stride + stride)
  }
  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(width, 0)
  ihdr.writeUInt32BE(height, 4)
  ihdr[8] = 8
  ihdr[9] = 6
  return Buffer.concat([PNG_SIGNATURE, chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw, { level: 6 })), chunk('IEND', Buffer.alloc(0))])
}

const originalPath = (store, id) => join(store.root, 'materials', id, 'original.pdf')
const cachePath = (store, id, page) => join(store.root, 'materials', id, 'pages', page + '.png')

/** 渲染第 page 页（1 起）为 PNG，命中缓存直接返回。 */
export async function pagePng(store, id, page) {
  const file = cachePath(store, id, page)
  const cached = await readFile(file).catch(error => { if (error.code === 'ENOENT') return null; throw error })
  if (cached) return cached
  const pdf = await loadPdf(await readFile(originalPath(store, id)))
  try {
    if (page < 1 || page > pdf.getPageCount()) return null
    const target = pdf.getPage(page - 1)
    try {
      const shot = await target.render({ scale: PAGE_SCALE })
      const png = encodePng(shot.width, shot.height, shot.data)
      await mkdir(join(store.root, 'materials', id, 'pages'), { recursive: true })
      await writeFile(file, png).catch(() => {})
      return png
    } finally { target.close() }
  } finally { pdf.destroy() }
}

/** 把两段文字都去掉空白后比较；返回引文在原文里的起止字符下标。 */
function compactIndex(text) {
  let compact = ''
  const map = []
  for (let i = 0; i < text.length; i++) {
    if (/\s/.test(text[i])) continue
    compact += text[i]
    map.push(i)
  }
  return { compact, map }
}

function charBoxes(module, textPage, first, last) {
  const buffer = module.wasmExports.malloc(32)
  const view = new Float64Array(module.HEAPF64.buffer, buffer, 4)
  const boxes = []
  try {
    for (let index = first; index <= last; index++) {
      module._FPDFText_GetCharBox(textPage, index, buffer, buffer + 8, buffer + 16, buffer + 24)
      boxes.push({ left: view[0], right: view[1], bottom: view[2], top: view[3] })
    }
  } finally { module.wasmExports.free(buffer) }
  return boxes
}

/** 把逐字框合并成行框：同一行、水平相邻的字符并成一条。 */
function lineRects(boxes) {
  const rects = []
  for (const box of boxes) {
    if (!(box.right > box.left) || !(box.top > box.bottom)) continue
    const last = rects[rects.length - 1]
    if (last && Math.abs(last.top - box.top) < 3 && box.left - last.right < 12) {
      last.right = Math.max(last.right, box.right)
      last.bottom = Math.min(last.bottom, box.bottom)
      last.top = Math.max(last.top, box.top)
    } else rects.push({ ...box })
  }
  return rects
}

/** 在第 start 页（必要时顺延一页）里定位引文，返回归一化矩形。 */
export async function locateQuote(store, id, quote, startPage = 1) {
  const needle = String(quote ?? '').replace(/\s+/g, '')
  if (!needle) return { page: startPage, rects: [] }
  const pdf = await loadPdf(await readFile(originalPath(store, id)))
  try {
    const total = pdf.getPageCount()
    const first = Math.min(Math.max(1, Number(startPage) || 1), total)
    for (const pageNumber of [first, first + 1].filter(n => n <= total)) {
      const page = pdf.getPage(pageNumber - 1)
      try {
        const { width, height } = page.getSize({ scale: 1 })
        const module = page.module
        const textPage = module._FPDFText_LoadPage(page.pageIdx)
        if (!textPage) continue
        try {
          const count = module._FPDFText_CountChars(textPage)
          if (count <= 0) continue
          const ptr = module.wasmExports.malloc((count + 1) * 2)
          module._FPDFText_GetText(textPage, 0, count, ptr)
          const text = new TextDecoder('utf-16le').decode(new Uint8Array(module.HEAPU8.buffer, ptr, count * 2))
          module.wasmExports.free(ptr)
          const { compact, map } = compactIndex(text)
          const at = compact.indexOf(needle)
          if (at < 0) continue
          const boxes = charBoxes(module, textPage, map[at], map[at + needle.length - 1])
          const rects = lineRects(boxes).map(box => ({
            x: Math.max(0, Math.min(1, box.left / width)),
            y: Math.max(0, Math.min(1, (height - box.top) / height)),
            w: Math.max(0, Math.min(1, (box.right - box.left) / width)),
            h: Math.max(0, Math.min(1, (box.top - box.bottom) / height)),
          }))
          return { page: pageNumber, rects }
        } finally { module._FPDFText_ClosePage(textPage) }
      } finally { page.close() }
    }
    return { page: first, rects: [] }
  } finally { pdf.destroy() }
}
