/**
 * 抽取 PDF 文字层：先按物理行读出，再把被排版切断的行接回段落，保留每个段落的起始页。
 * PDF 没有段落结构，只能靠行尾标点和行首特征判断：句末标点收段，标题行、元信息行、
 * 发言人行各自独立，其余行接到上一段。英文连字符断行按拼写接回。
 */
import { readFile } from 'node:fs/promises'
import { MAX_IMPORT_BYTES, readDocumentText } from './import.js'
import { speakerLead } from './markdown-text.js'

let library
async function loadLibrary() {
  const { PDFiumLibrary } = await import('./vendor/pdfium/index.esm.js')
  const wasmBinary = await readFile(new URL('./vendor/pdfium/pdfium.wasm', import.meta.url))
  return PDFiumLibrary.init({ wasmBinary })
}

/** 打开一份 PDF 供页面渲染与引文定位复用；wasm 只初始化一次。 */
export async function loadPdf(buffer) {
  library ??= loadLibrary().catch(error => { library = null; throw error })
  return (await library).loadDocument(buffer)
}

/** 句末标点（含收尾引号、括号）才算一段结束；逗号、顿号、冒号接下一行。 */
const SENTENCE_END = /[。！？!?；;…]["'”’）)」』】]*$/
const META_LINE = /^(?:\d{4}\s*年|\d{1,2}\s*月|\d{1,2}\s*日|访谈人|受访人|采访人|被访人|记录|时间|地点|日期|整理|主题)[\s　:：]|｜/
const LIST_LINE = /^(?:[-*+]\s|\d{1,3}[.)、]\s|#{1,6}\s|>)/
const HEADING_LIMIT = 16

/** 短行、无句读、不是元信息，才当小标题；数字允许保留（「模拟访谈 · 1」）；以连字符收尾的是断词，不是标题。 */
function headingLike(line) {
  const text = line.trim()
  if (!text || text.length > HEADING_LIMIT || /-$/.test(text)) return false
  return !SENTENCE_END.test(text) && !/[，,、;；:]/.test(text)
}

const metaLike = line => META_LINE.test(line.trim())

/** 接回两行：中文直接拼；两侧都是拉丁字母或数字时补一个空格；连字符断词去掉连字符。 */
function joinLine(previous, next) {
  if (/[A-Za-z]-$/.test(previous) && /^[a-z]/.test(next)) return { text: previous.slice(0, -1) + next, hyphen: true }
  const gap = /[A-Za-z0-9]$/.test(previous) && /^[A-Za-z0-9]/.test(next) ? ' ' : ''
  return { text: previous + gap + next, hyphen: false }
}

/**
 * 把物理行重排成逻辑段落。返回的 pages 与段落一一对应，取该段第一行的页码。
 * @param {string[]} lines
 * @param {number[]} pages
 */
export function reflowParagraphs(lines, pages) {
  const out = [], pageOf = []
  for (let index = 0; index < lines.length; index++) {
    const line = lines[index].trim()
    if (!line) continue
    const last = out.length - 1
    const previous = last >= 0 ? out[last] : ''
    const merge = last >= 0
      && !SENTENCE_END.test(previous)
      && !headingLike(previous)
      && !metaLike(previous)
      && !metaLike(line)
      && !LIST_LINE.test(line)
      && !speakerLead(line)
    if (merge) out[last] = joinLine(previous, line).text
    else { out.push(line); pageOf.push(pages[index]) }
  }
  return { paragraphs: out, pages: pageOf }
}

export async function extractDocument(buffer, name) {
  if (!/\.pdf$/i.test(name)) return readDocumentText(buffer, name)
  if (!buffer.length || buffer.length > MAX_IMPORT_BYTES) throw Object.assign(new Error('PDF 为空或超过 15 MB'), { statusCode: 400 })
  library ??= loadLibrary().catch(error => { library = null; throw error })
  const pdfium = await library
  let pdf
  try {
    pdf = await pdfium.loadDocument(buffer)
    const lines = [], pages = []
    let pageNumber = 0
    for (const page of pdf.pages()) {
      pageNumber++
      try {
        for (const line of page.getText().split(/\r\n|[\r\n]/).map(s => s.trim()).filter(Boolean)) {
          lines.push(line)
          pages.push(pageNumber)
        }
      } finally { page.close() }
    }
    if (!lines.length) throw new Error('没有可读取的文字层，请提供带文字层的 PDF')
    const reflowed = reflowParagraphs(lines, pages)
    return { text: reflowed.paragraphs.join('\n'), pages: reflowed.pages, format: 'pdf', reflow: 2 }
  } catch (error) {
    throw Object.assign(new Error('无法读取 PDF：' + error.message), { statusCode: 400 })
  } finally { pdf?.destroy() }
}
