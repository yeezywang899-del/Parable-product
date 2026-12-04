/** 档案索引、用户填写的分类和模型结果分别保存，后台总结与用户编辑可同时完成。 */
import { readdir, readFile, mkdir, stat, rm } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import { basename, extname, join } from 'node:path'
import { askModel, documentChunks, invalid, jsonReply, sourceText, uploadSource } from './materials.js'
import { extractDocument } from './document-text.js'
import { locateQuote, pagePng } from './pdf-view.js'
import { withInterviewLock } from './interview.js'
import { readInterview, writeJson } from './store.js'

const isId = value => /^[a-f0-9]{64}$/.test(value)
const names = path => readdir(path).catch(error => { if (error.code === 'ENOENT') return []; throw error })
const json = async (path, fallback) => {
  try { return JSON.parse(await readFile(path, 'utf8')) }
  catch (error) { if (error.code === 'ENOENT') return fallback; throw error }
}
const classification = value => String(value ?? '').trim().slice(0, 80)

const instruction = '按这一部分原文的内容写中文文档总结。返回 JSON 对象 {"sections":[{"title":"具体主题","body":"一至三句概括，明确谁说了什么；每处事实标一个 [序号]，序号是本小节 citations 的第几条","citations":[{"p":起始段号,"to":结束段号,"quote":"起始段内连续、逐字的短引文"}]}]}。每块一到三个小节。写正文时先看这条事实在原文里覆盖哪一段连续内容：连续就只标一个序号，标在这段话的末尾；中间隔开或换成另一处原文，才另起一个序号。对应的 citations 也照此写：连续多段支持同一处事实时只写一条引文，用 p 到 to 覆盖这段连续原文（同一段时 to 与 p 相同），不要每句、每段各写一条。每节的事实都要有引文支持；保留否定、例外与归属。序号只用于标注出处，不要在正文里另写解释。'

/**
 * 正文里的 [n] 指向本小节第 n 条引文。取出句子位置后把标记从正文删掉：存档只保留干净正文，
 * 页面再按全文档连续编号把 [n] 插回原句末。越界或重复的标记直接丢弃，不因此判分析失败。
 */
function takeMarks(body, count) {
  const at = new Array(count).fill(null)
  let cleaned = '', cursor = 0, match
  const marks = /[\[【]\s*(\d{1,3})\s*[\]】]/g
  while ((match = marks.exec(body))) {
    cleaned += body.slice(cursor, match.index)
    const index = Number(match[1])
    if (index >= 1 && index <= count && at[index - 1] === null) at[index - 1] = cleaned.length
    cursor = match.index + match[0].length
  }
  cleaned += body.slice(cursor)
  const lead = cleaned.length - cleaned.trimStart().length
  const text = cleaned.trim()
  return { text, at: at.map(value => value === null ? null : Math.max(0, Math.min(text.length, value - lead))) }
}

/** 段号与段内偏移必须同时匹配。长段切块后也要回到整段的坐标系。 */
function verifySections(reply, chunk) {
  const sections = jsonReply(reply)?.sections
  if (!Array.isArray(sections) || !sections.length) throw invalid('模型没有返回可核对的总结', 502)
  return sections.map(section => {
    if (!section?.title?.trim?.() || !section.body?.trim?.() || !Array.isArray(section.citations) || !section.citations.length)
      throw invalid('总结小节缺少正文或出处', 502)
    const citations = section.citations.map(citation => {
      const line = chunk.find(row => row.p === citation?.p && citation.quote?.trim?.() && row.text.includes(citation.quote))
      if (!line) throw invalid('引文与原文不符，请重试分析', 502)
      // 一条引文可以覆盖起始段到结束段的连续原文；越界或倒序的 to 收回到起始段。
      const last = chunk[chunk.length - 1]?.p ?? line.p
      const to = Number.isInteger(citation.to) && citation.to > line.p ? Math.min(citation.to, last) : line.p
      return { p: line.p, to, quote: citation.quote, offset: line.offset + line.text.indexOf(citation.quote) }
    })
    const { text, at } = takeMarks(section.body, citations.length)
    if (!text) throw invalid('总结小节缺少正文或出处', 502)
    return { title: section.title.trim(), body: text, citations: citations.map((citation, index) => ({ ...citation, at: at[index] })) }
  })
}

/**
 * Read only title/body string values from an unfinished JSON response. Consume every
 * quoted token (including escaped quotes) so words in quoted evidence cannot become fields.
 * Citations do not enter this projection; their paragraph offsets require full verification.
 */
export function summaryDraft(raw) {
  const strings = /"((?:[^"\\]|\\.)*)("|$)/gs
  const lines = []
  let token
  while ((token = strings.exec(raw))) {
    if (!token[2] || !['title', 'body'].includes(token[1])) continue
    const colon = /^\s*:\s*/.exec(raw.slice(strings.lastIndex))
    if (!colon || raw[strings.lastIndex + colon[0].length] !== '"') continue
    strings.lastIndex += colon[0].length
    const value = strings.exec(raw)
    if (!value) break
    let encoded = value[1]
    if (!value[2]) encoded = encoded.replace(/\\u[0-9a-f]{0,3}$/i, '')
    try { lines.push(JSON.parse('"' + encoded + '"')) } catch { /* wait for the rest of an escape */ }
  }
  return lines.join('\n\n')
}

export function documentArchive(ctx, store) {
  const base = join(store.root, 'materials')
  const file = (id, name) => join(base, id, name + '.json')
  const jobs = new Map()
  const previews = new Map(), watchers = new Map()
  function publish(id, sections, draft) {
    const frame = { sections:[...sections], draft }
    previews.set(id, frame)
    for (const notify of watchers.get(id) || []) notify(frame)
  }
  let queue = Promise.resolve(), initializing
  async function register(source, uploadedAt, status) {
    const path = file(source.id, 'document')
    if (await json(path)) return
    // 索引最后发布，读者可立即访问完整原文。分类和总结的状态分别落盘。
    await writeJson(file(source.id, 'summary'), { status })
    await writeJson(path, { id: source.id, name: source.name, format: extname(source.name).slice(1).toLowerCase().replace(/^markdown$/, 'md'), uploadedAt })
  }

  /** 旧版本把上传件和访谈快照放在同一目录。只迁入真正上传的材料，排除已标为私阅的来源。 */
  async function migrate() {
    await mkdir(base, { recursive: true })
    const marker = join(base, 'document-migration-v1.json')
    if (await json(marker)) return
    const hidden = new Set(), uploads = new Set(), privateRecords = new Set()
    const prepDir = join(store.root, 'preparations')
    for (const name of (await names(prepDir)).filter(n => n.endsWith('.json'))) {
      const prep = await json(join(prepDir, name))
      for (const s of prep?.sources || []) {
        if (s.archive && s.snapshot) hidden.add(s.snapshot)
        if (!s.archive && s.access === 'use') uploads.add(s.id)
        if (s.access === 'private') privateRecords.add(s.id)
      }
    }
    for (const id of (await names(base)).filter(isId)) {
      if (privateRecords.has(id) || (hidden.has(id) && !uploads.has(id))) continue
      const source = await json(file(id, 'source'))
      if (source) await register({ id, name: source.name }, (await stat(file(id, 'source'))).mtime.toISOString(), 'idle')
    }
    // 记录页历史导入的原始文件同样可在文档页检索；保持原记录编号、时间和文件夹。
    const imports = join(store.root, 'imports')
    for (const id of (await names(imports)).filter(n => /^[\w-]{36}$/.test(n))) {
      if (privateRecords.has(id)) continue
      const record = await readInterview(store, id)
      if (record?.source !== 'import' || !record.originalName) continue
      const name = basename(record.originalName)
      let bytes
      try { bytes = await readFile(join(imports, id, name)) }
      catch (error) { if (error.code === 'ENOENT') continue; throw error }
      try {
        const source = await uploadSource(store, name, bytes)
        if (!privateRecords.has(source.id)) await register(source, record.createdAt, 'idle')
      } catch (error) { if (error.statusCode !== 400) throw error }
    }
    await writeJson(marker, true)
  }
  function ready() {
    return initializing ??= migrate().catch(error => { initializing = null; throw error })
  }
  async function entry(id) {
    if (!isId(id)) throw invalid('无效的文档编号')
    const doc = await json(file(id, 'document'))
    if (!doc) throw invalid('找不到该文档', 404)
    return doc
  }
  // 每次只向宿主提交一个档案任务。同一文件的并发上传或重试共用同一个任务。
  function schedule(id) {
    if (jobs.has(id)) return
    queue = queue.then(async () => {
      // 列表轮询可能刚好读到旧的 pending。只有磁盘上仍待处理的任务才会发起模型请求。
      if ((await json(file(id, 'summary')))?.status !== 'pending') return
      let completed = 0, total = 0
      try {
        const { text } = await sourceText(store, { id })
        const chunks = Array.from(documentChunks(text))
        total = chunks.length
        const selection = ctx.agentDefaultModel.currentSelection()
        const cacheDir = join(base, id, 'summary-chunks')
        await mkdir(cacheDir, { recursive: true })
        await writeJson(file(id, 'summary'), { status: 'pending', completed, total })
        const sections = []
        for (const paragraphs of chunks) {
          // 已经发出的模型调用可保存校验结果；后续块按顺序继续。
          // 原文、提示或模型发生变化时使用新的缓存。只有通过逐字校验的完整小节才会落盘。
          const key = createHash('sha256').update(JSON.stringify([instruction, selection.provider, selection.model, paragraphs])).digest('hex')
          const checkpoint = join(cacheDir, key + '.json')
          let verified = await json(checkpoint)
          if (!verified) {
            const response = await askModel(ctx, instruction, { paragraphs }, { selection, timeoutMs: 600_000,
              onText:raw => publish(id, sections, summaryDraft(raw)) })
            verified = verifySections(response, paragraphs)
            await writeJson(checkpoint, verified)
          }
          sections.push(...verified)
          publish(id, sections, '')
          completed++
          await writeJson(file(id, 'summary'), { status: 'pending', completed, total })
        }
        await writeJson(file(id, 'sections'), sections)
        await writeJson(file(id, 'summary'), { status: 'done', completed, total })
      } catch (error) {
        await writeJson(file(id, 'summary'), { status: 'failed', error: error.message, completed, total })
      }
    }).catch(error => console.error('[parable] 保存文档总结失败', error.message)).finally(() => { jobs.delete(id); previews.delete(id) })
    jobs.set(id, queue)
  }
  async function row(doc) {
    const labels = await json(file(doc.id, 'labels'), { kind: '', family: '' })
    const summary = await json(file(doc.id, 'summary'), { status: 'idle' })
    if (summary.status === 'pending') schedule(doc.id)
    return { ...doc, ...labels, ...summary }
  }
  return {
    async list() {
      await ready()
      const rows = []
      for (const id of (await names(base)).filter(isId)) {
        const doc = await json(file(id, 'document'))
        if (doc) rows.push(await row(doc))
      }
      return rows.sort((a,b) => b.uploadedAt.localeCompare(a.uploadedAt))
    },
    /** 取消回收站：删除即销毁原件、原文、总结与分类，不做软删除。 */
    async remove(id) {
      const doc = await entry(id)
      await withInterviewLock(file(id, 'document'), () => rm(join(base, id), { recursive: true, force: true }))
      jobs.delete(id); previews.delete(id); watchers.delete(id)
      return { id, name: doc.name, removed: true }
    },
    /** PDF 原页面：按页渲染成 PNG，供原文栏显示原版式。 */
    async page(id, pageNumber) {
      const doc = await entry(id)
      if (doc.format !== 'pdf') throw invalid('只有 PDF 能显示原页面', 400)
      return pagePng(store, id, pageNumber)
    },
    /** 按引文在 PDF 文字层里定位，返回归一化矩形。 */
    async locate(id, quote, pageNumber) {
      const doc = await entry(id)
      if (doc.format !== 'pdf') throw invalid('只有 PDF 能按页面定位', 400)
      return locateQuote(store, id, quote, pageNumber)
    },
    async upload(name, bytes) {
      await ready()
      const source = await uploadSource(store, name, bytes)
      await withInterviewLock(file(source.id, 'document'), () => register(source, new Date().toISOString(), 'pending'))
      return this.analyze(source.id)
    },
    /** 按保存的原件重抽原文：修正 PDF 的断行后重新接段。段落号会变，所以总结回到待分析。 */
    async retext(id) {
      const doc = await entry(id)
      const dir = join(base, id)
      const original = (await readdir(dir).catch(() => [])).find(name => name.startsWith('original.'))
      if (!original) throw invalid('这份文档没有保存原件，请重新上传', 400)
      const { text, pages } = await extractDocument(await readFile(join(dir, original)), doc.name)
      await withInterviewLock(file(id, 'document'), async () => {
        await writeJson(file(id, 'source'), { name: doc.name, text, pages })
        await rm(join(dir, 'summary-chunks'), { recursive: true, force: true })
        await rm(file(id, 'sections'), { force: true })
        await writeJson(file(id, 'summary'), { status: 'idle', completed: 0, total: 0 })
      })
      jobs.delete(id); previews.delete(id)
      return row(doc)
    },
    async analyze(id, reanalyze = false) {
      const doc = await entry(id)
      await withInterviewLock(file(id, 'summary'), async () => {
        const summary = await json(file(id, 'summary'))
        // 已完成的总结只有在明确要求重新分析时才重跑：新提示词会生成逐块新缓存。
        if (summary?.status === 'done' && !reanalyze) return
        if (summary?.status !== 'pending') await writeJson(file(id, 'summary'), { status: 'pending' })
        schedule(id)
      })
      return row(doc)
    },
    async label(id, input) {
      const doc = await entry(id)
      await writeJson(file(id, 'labels'), { family: classification(input.family), kind: classification(input.kind) })
      return row(doc)
    },
    async follow(id, notify, signal) {
      const doc = await row(await entry(id))
      const task = jobs.get(id)
      if (doc.status === 'pending' && task && notify && !signal.aborted) {
        // Joining a running upload replays its latest preview; closing the page only detaches the viewer.
        if (!watchers.has(id)) watchers.set(id, new Set())
        const group = watchers.get(id)
        group.add(notify)
        if (previews.has(id)) notify(previews.get(id))
        let leave
        try {
          await Promise.race([task, new Promise(resolve => {
            leave = resolve
            signal.addEventListener('abort', leave, { once:true })
          })])
        } finally {
          signal.removeEventListener('abort', leave); group.delete(notify)
          if (!group.size) watchers.delete(id)
        }
      }
      if (signal?.aborted) return {}
      const state = await json(file(id, 'summary'))
      return { ...state, sections:state.status === 'done' ? await json(file(id, 'sections'), []) : [] }
    },
    async detail(id) {
      const doc = await row(await entry(id))
      const { text, pages } = await sourceText(store, { id })
      return { ...doc, paragraphs: text.split(/\r?\n/).map(s=>s.trim()).filter(Boolean), pages, sections: doc.status === 'done' ? await json(file(id, 'sections'), []) : [] }
    },
    async original(id) {
      const { name } = await entry(id)
      return { name, bytes: await readFile(join(base, id, 'original' + extname(name).toLowerCase())) }
    },
  }
}
