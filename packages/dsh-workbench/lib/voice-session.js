/**
 * 电话语音访谈服务端模块：
 * 1. 中文访谈双层端点检测（声学静音时长 + 口语语义完整度，保护长辈 5–10 秒回忆停顿）
 * 2. 分片原始录音暂存（断线/刷新可恢复）、整轮 16kHz PCM16 WAV 合并归档与删除彻底清理
 * 3. 可插拔云端/本地网关语音转写（ASR）兼容层（补充 DSH 本地 SenseVoice）
 * 4. 原声回放流（支持 HTTP Range 拖动）与可插拔语音合成（云端兼容接口 / Windows 本机中文合成）
 */

import { spawn } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { access, mkdir, readFile, rename, rm, unlink, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { writeJson } from './store.js'

const SAFE_ID = /^[a-zA-Z0-9_-]{1,80}$/

/** 默认端点检测与防误触参数：兼顾边说边转、长辈深访停顿保护与笔记本外放防回声自打断。 */
export const DEFAULT_EOU_CONFIG = Object.freeze({
  segmentSilenceMs: 950,
  completeSilenceMs: 2600,
  thinkingSilenceMs: 9500,
  graceMs: 1400,
  bargeInHoldMs: 580,
  headsetBargeInHoldMs: 320,
  generatingBargeInHoldMs: 760,
  echoGuardWindowMs: 550,
})

const EXPLICIT_FINISH_RE = /(?:我说完了|就说这么多|大概就是这样|基本上就是这样|没有别的了|就这些吧?|你继续问吧?|问下一个吧?|下一个问题)[。！？!?.…\s]*$/
const STANDALONE_SHORT_RE = /^(?:对|是的|对的|没错|好|好的|可以|可以的|行|没问题|没有|没有了|不清楚|记不清了|不记得了|忘了|算了|不想谈|先跳过)[呀啊吧呢啦嘛。！？!?.…\s]*$/
const OPEN_PUNCT_RE = /[，、：；——…~,\-:;]$|\.{2,}$/
const TRAILING_FILLER_RE = /(?:嗯+|啊+|呃+|哦+|唉+|诶+|那个|这个|就是|就是说|怎么说呢?|怎么讲呢?|其实|说白了|坦白讲|老实说|说实话|你想想?)$/
const TRAILING_CONJ_RE = /(?:因为|所以|但是|可是|不过|然而|而且|并且|或者|还是|如果|要是|假如|既然|虽然|尽管|哪怕|只要|只有|除非|不论|不管|后来|当时|那时候|那一年|当年|起初|一开始|结果|首先|第一|第二|第三|一方面|另一方面|比如|例如|就像|包括)$/
const TRAILING_DANGLING_RE = /(?:地|得|着|把|被|给|在|向|往|从|对于|关于|按照|根据|跟|和|与|同|让|叫|使|觉得|认为|希望|担心|害怕|记得|想起|想到|决定|打算|准备|开始|继续)$/

function assertSafeId(value, label = '编号') {
  if (typeof value !== 'string' || !SAFE_ID.test(value)) {
    throw Object.assign(new Error(`无效的${label}`), { statusCode: 400, code: 'INVALID_ID' })
  }
}

function stripTrailingPunct(text) {
  return text.replace(/[。！？!?.…\s]+$/g, '')
}

function countContentChars(text) {
  return (text.match(/[\u4e00-\u9fffA-Za-z0-9]/g) ?? []).length
}

/**
 * 结合当前已转写文本、静音时长与后台转写队列状态，判断受访者是否仍在回忆思考。
 * @param {string} rawText
 * @param {{silenceMs?: number, transcribingCount?: number, config?: Partial<typeof DEFAULT_EOU_CONFIG>}} [options]
 */
export function evaluateTurnCompleteness(rawText, options = {}) {
  const config = { ...DEFAULT_EOU_CONFIG, ...(options.config ?? {}) }
  const silenceMs = Math.max(0, Number(options.silenceMs) || 0)
  const transcribingCount = Math.max(0, Number(options.transcribingCount) || 0)
  const text = String(rawText ?? '').trim()

  if (transcribingCount > 0) {
    const total = config.thinkingSilenceMs + config.graceMs
    return {
      status: 'transcribing',
      isThinkingPause: true,
      inGrace: false,
      shouldCommit: false,
      silenceMs,
      requiredSilenceMs: config.thinkingSilenceMs,
      graceMs: config.graceMs,
      remainingMs: total,
      reason: '正在转写刚说出的语音片段',
    }
  }

  if (!text) {
    const total = config.thinkingSilenceMs + config.graceMs
    return {
      status: 'empty',
      isThinkingPause: false,
      inGrace: false,
      shouldCommit: false,
      silenceMs,
      requiredSilenceMs: config.thinkingSilenceMs,
      graceMs: config.graceMs,
      remainingMs: total,
      reason: '等待受访者开口',
    }
  }

  let isThinkingPause = false
  let requiredSilenceMs = config.completeSilenceMs
  let reason = '语义已完整'

  if (EXPLICIT_FINISH_RE.test(text)) {
    requiredSilenceMs = 1100
    reason = '识别到明确结束语'
  } else if (OPEN_PUNCT_RE.test(text)) {
    isThinkingPause = true
    requiredSilenceMs = config.thinkingSilenceMs
    reason = '句末标点未闭合，保留回忆停顿窗口'
  } else {
    const core = stripTrailingPunct(text)
    const chars = countContentChars(core)
    if (TRAILING_FILLER_RE.test(core)) {
      isThinkingPause = true
      requiredSilenceMs = config.thinkingSilenceMs
      reason = '句末为口语停顿词，等待继续回忆'
    } else if (TRAILING_CONJ_RE.test(core)) {
      isThinkingPause = true
      requiredSilenceMs = config.thinkingSilenceMs
      reason = '句末为转折或时间引出词，等待下文'
    } else if (TRAILING_DANGLING_RE.test(core)) {
      isThinkingPause = true
      requiredSilenceMs = config.thinkingSilenceMs
      reason = '句末谓词或介词尚未说完，等待补充'
    } else if (chars < 8 && !STANDALONE_SHORT_RE.test(text)) {
      isThinkingPause = true
      requiredSilenceMs = config.thinkingSilenceMs
      reason = '短句尚未展开，预留长辈思考时间'
    }
  }

  const totalRequired = requiredSilenceMs + config.graceMs
  const shouldCommit = silenceMs >= totalRequired
  const inGrace = !shouldCommit && silenceMs >= requiredSilenceMs
  const remainingMs = Math.max(0, totalRequired - silenceMs)

  return {
    status: isThinkingPause ? 'thinking_pause' : 'complete',
    isThinkingPause,
    inGrace,
    shouldCommit,
    silenceMs,
    requiredSilenceMs,
    graceMs: config.graceMs,
    remainingMs,
    reason,
  }
}

/**
 * 将流式增量文本切分为可立即送入 TTS 的完整句队列（避免超短碎词单独合成破坏语调）。
 * @param {string} rawText
 * @param {{flushAll?: boolean, minChars?: number}} [options]
 */
export function splitStreamingSentences(rawText, options = {}) {
  const flushAll = Boolean(options.flushAll)
  const minChars = options.minChars ?? 8
  const source = String(rawText ?? '')
  if (!source.trim()) return { sentences: [], consumedLength: 0 }

  const re = /[^。！？!?\n]*[。！？!?\n]+/g
  const sentences = []
  let carry = ''
  let consumedLength = 0
  let match

  while ((match = re.exec(source)) !== null) {
    const piece = carry + match[0]
    const endPos = match.index + match[0].length
    if (countContentChars(piece) >= minChars) {
      sentences.push(piece.trim())
      carry = ''
      consumedLength = endPos
    } else {
      carry = piece
    }
  }

  if (flushAll) {
    const tail = (carry + source.slice(consumedLength ? re.lastIndex || consumedLength : 0)).trim()
    // 重新从 consumedLength 截取剩余全文，防止 carry 重复拼接
    const rest = source.slice(consumedLength).trim()
    if (rest) {
      if (sentences.length > 0 && countContentChars(rest) < 4) {
        sentences[sentences.length - 1] = `${sentences[sentences.length - 1]} ${rest}`.trim()
      } else {
        sentences.push(rest)
      }
    } else if (tail && sentences.length === 0) {
      sentences.push(tail)
    }
    consumedLength = source.length
  }

  return { sentences: sentences.filter(Boolean), consumedLength }
}

/**
 * 解析 16-bit PCM WAV，支持附带额外 RIFF 块的标准头并兼容双声道折算单声道。
 * @param {Buffer} buffer
 */
export function parseWavPcm16(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 44) {
    throw Object.assign(new Error('音频数据过短，不是有效的 WAV 文件'), { statusCode: 415, code: 'INVALID_WAV' })
  }
  if (buffer.toString('ascii', 0, 4) !== 'RIFF' || buffer.toString('ascii', 8, 12) !== 'WAVE') {
    throw Object.assign(new Error('音频头缺少 RIFF/WAVE 标识'), { statusCode: 415, code: 'INVALID_WAV' })
  }

  let offset = 12
  let fmt = null
  let dataSlice = null

  while (offset + 8 <= buffer.length) {
    const id = buffer.toString('ascii', offset, offset + 4)
    const size = buffer.readUInt32LE(offset + 4)
    const bodyStart = offset + 8
    const bodyEnd = Math.min(buffer.length, bodyStart + size)
    if (id === 'fmt ' && bodyEnd - bodyStart >= 16) {
      fmt = {
        audioFormat: buffer.readUInt16LE(bodyStart),
        channels: buffer.readUInt16LE(bodyStart + 2),
        sampleRate: buffer.readUInt32LE(bodyStart + 4),
        bitsPerSample: buffer.readUInt16LE(bodyStart + 14),
      }
    } else if (id === 'data') {
      dataSlice = buffer.subarray(bodyStart, bodyEnd)
      break
    }
    offset = bodyStart + size + (size % 2)
  }

  if (!fmt || !dataSlice) {
    throw Object.assign(new Error('WAV 缺少 fmt 或 data 数据块'), { statusCode: 415, code: 'INVALID_WAV' })
  }
  if (fmt.audioFormat !== 1 || fmt.bitsPerSample !== 16 || (fmt.channels !== 1 && fmt.channels !== 2)) {
    throw Object.assign(new Error('仅支持 16-bit PCM 单/双声道 WAV 音频'), { statusCode: 415, code: 'UNSUPPORTED_WAV' })
  }

  let pcmBytes = dataSlice.subarray(0, dataSlice.length - (dataSlice.length % (2 * fmt.channels)))
  if (fmt.channels === 2) {
    const frames = pcmBytes.length / 4
    const mono = Buffer.allocUnsafe(frames * 2)
    for (let i = 0; i < frames; i++) {
      const left = pcmBytes.readInt16LE(i * 4)
      const right = pcmBytes.readInt16LE(i * 4 + 2)
      mono.writeInt16LE(Math.round((left + right) / 2), i * 2)
    }
    pcmBytes = mono
  }

  const sampleCount = pcmBytes.length / 2
  const sampleRate = fmt.sampleRate || 16000
  const durationMs = Math.round((sampleCount / sampleRate) * 1000)
  return { sampleRate, pcmBytes, sampleCount, durationMs }
}

/**
 * 将单声道 PCM16 原始采样封装为标准 44 字节头 WAV。
 * @param {Buffer} pcmBytes
 * @param {number} [sampleRate]
 */
export function encodePcm16Wav(pcmBytes, sampleRate = 16000) {
  const evenLength = pcmBytes.length - (pcmBytes.length % 2)
  const header = Buffer.alloc(44)
  header.write('RIFF', 0, 'ascii')
  header.writeUInt32LE(36 + evenLength, 4)
  header.write('WAVE', 8, 'ascii')
  header.write('fmt ', 12, 'ascii')
  header.writeUInt32LE(16, 16)
  header.writeUInt16LE(1, 20)
  header.writeUInt16LE(1, 22)
  header.writeUInt32LE(sampleRate, 24)
  header.writeUInt32LE(sampleRate * 2, 28)
  header.writeUInt16LE(2, 32)
  header.writeUInt16LE(16, 34)
  header.write('data', 36, 'ascii')
  header.writeUInt32LE(evenLength, 40)
  return Buffer.concat([header, pcmBytes.subarray(0, evenLength)])
}

/**
 * 合并多个 WAV 分片，在分片之间插入轻微静音间隔保持自然听感。
 * @param {Buffer[]} wavBuffers
 * @param {{gapMs?: number}} [options]
 */
export function concatWavBuffers(wavBuffers, options = {}) {
  if (!Array.isArray(wavBuffers) || wavBuffers.length === 0) return null
  const parsed = wavBuffers.map(parseWavPcm16)
  const sampleRate = parsed[0].sampleRate || 16000
  const gapSamples = Math.max(0, Math.round(((options.gapMs ?? 100) / 1000) * sampleRate))
  const gapBuffer = gapSamples > 0 ? Buffer.alloc(gapSamples * 2) : null

  const parts = []
  let totalSamples = 0
  for (let i = 0; i < parsed.length; i++) {
    if (i > 0 && gapBuffer) {
      parts.push(gapBuffer)
      totalSamples += gapSamples
    }
    parts.push(parsed[i].pcmBytes)
    totalSamples += parsed[i].sampleCount
  }

  const combinedPcm = Buffer.concat(parts)
  return {
    wavBuffer: encodePcm16Wav(combinedPcm, sampleRate),
    durationMs: Math.round((totalSamples / sampleRate) * 1000),
    sampleRate,
    segments: parsed.length,
  }
}

function interviewAudioDir(store, interviewId) {
  assertSafeId(interviewId, '访谈编号')
  return join(store.root, 'interviews', `${interviewId}.audio`)
}

function voiceDraftPath(store, interviewId) {
  assertSafeId(interviewId, '访谈编号')
  return join(store.root, 'interviews', `${interviewId}.voice-draft.json`)
}

async function writeBinaryAtomic(targetPath, buffer) {
  const tmp = `${targetPath}.${randomUUID().slice(0, 8)}.tmp`
  try {
    await writeFile(tmp, buffer)
    await rename(tmp, targetPath)
  } catch (error) {
    await unlink(tmp).catch(() => {})
    throw error
  }
}

/**
 * 读取当前访谈尚未提交的语音草稿（供断线/刷新后恢复上下文与原声分片）。
 */
export async function readVoiceDraft(store, interviewId) {
  const path = voiceDraftPath(store, interviewId)
  try {
    const raw = JSON.parse(await readFile(path, 'utf8'))
    const segments = Array.isArray(raw?.segments) ? raw.segments : []
    const combinedText = segments.map(item => String(item.text ?? '').trim()).filter(Boolean).join(' ')
    const totalDurationMs = segments.reduce((sum, item) => sum + (Number(item.durationMs) || 0), 0)
    return {
      interviewId,
      updatedAt: raw?.updatedAt ?? null,
      segments,
      segmentCount: segments.length,
      combinedText,
      totalDurationMs,
    }
  } catch {
    return {
      interviewId,
      updatedAt: null,
      segments: [],
      segmentCount: 0,
      combinedText: '',
      totalDurationMs: 0,
    }
  }
}

/**
 * 追加一段刚识别出的语音分片与原始音频；空文本（纯环境噪音）不落盘污染草稿。
 */
export async function appendVoiceDraftSegment(store, interviewId, { wavBuffer, text }) {
  const parsed = parseWavPcm16(wavBuffer)
  const cleanText = String(text ?? '').trim()
  const current = await readVoiceDraft(store, interviewId)
  if (!cleanText) {
    return { saved: false, segment: null, draft: current }
  }

  const audioDir = interviewAudioDir(store, interviewId)
  await mkdir(audioDir, { recursive: true })
  const segId = `seg_${Date.now().toString(36)}_${randomUUID().slice(0, 6)}`
  const normalizedWav = encodePcm16Wav(parsed.pcmBytes, parsed.sampleRate)
  await writeBinaryAtomic(join(audioDir, `draft-${segId}.wav`), normalizedWav)

  const segment = {
    id: segId,
    text: cleanText,
    durationMs: parsed.durationMs,
    bytes: normalizedWav.length,
    at: new Date().toISOString(),
  }
  const nextSegments = [...current.segments, segment]
  const updatedAt = segment.at
  await writeJson(voiceDraftPath(store, interviewId), {
    interviewId,
    updatedAt,
    segments: nextSegments,
  })

  return {
    saved: true,
    segment,
    draft: {
      interviewId,
      updatedAt,
      segments: nextSegments,
      segmentCount: nextSegments.length,
      combinedText: nextSegments.map(item => item.text).join(' '),
      totalDurationMs: nextSegments.reduce((sum, item) => sum + item.durationMs, 0),
    },
  }
}

/**
 * 清理未提交的语音分片草稿。
 */
export async function clearVoiceDraft(store, interviewId) {
  const draft = await readVoiceDraft(store, interviewId)
  const audioDir = interviewAudioDir(store, interviewId)
  for (const seg of draft.segments) {
    if (seg?.id && SAFE_ID.test(seg.id)) {
      await unlink(join(audioDir, `draft-${seg.id}.wav`)).catch(() => {})
    }
  }
  await unlink(voiceDraftPath(store, interviewId)).catch(() => {})
}

/**
 * 删除访谈记录时一并彻底清除其关联的全部原声录音与未提交语音草稿（对齐 0.7.18 删除即销毁语义）。
 */
export async function purgeInterviewVoiceAssets(store, interviewId) {
  assertSafeId(interviewId, '访谈编号')
  await rm(interviewAudioDir(store, interviewId), { recursive: true, force: true })
  await rm(voiceDraftPath(store, interviewId), { force: true })
}

/**
 * 将暂存的全部分片合并为正式消息的原始语音文件；打断追补时支持与上一条未答复语音合并。
 * @param {any} store
 * @param {string} interviewId
 * @param {{mergeAudioId?: string}} [options]
 */
export async function commitVoiceDraftToAudio(store, interviewId, options = {}) {
  const draft = await readVoiceDraft(store, interviewId)
  const audioDir = interviewAudioDir(store, interviewId)
  const buffers = []

  if (options.mergeAudioId && SAFE_ID.test(options.mergeAudioId)) {
    try {
      buffers.push(await readFile(join(audioDir, `${options.mergeAudioId}.wav`)))
    } catch {
      // 旧音频缺失时仅合并当前新增分片。
    }
  }

  for (const seg of draft.segments) {
    if (!seg?.id || !SAFE_ID.test(seg.id)) continue
    try {
      buffers.push(await readFile(join(audioDir, `draft-${seg.id}.wav`)))
    } catch {
      // 跳过已被外部清理的损坏分片。
    }
  }

  if (buffers.length === 0) {
    await clearVoiceDraft(store, interviewId)
    return null
  }

  await mkdir(audioDir, { recursive: true })
  const merged = concatWavBuffers(buffers, { gapMs: 100 })
  const audioId = `aud_${randomUUID().replace(/-/g, '').slice(0, 12)}`
  await writeBinaryAtomic(join(audioDir, `${audioId}.wav`), merged.wavBuffer)

  await clearVoiceDraft(store, interviewId)
  if (options.mergeAudioId && SAFE_ID.test(options.mergeAudioId) && options.mergeAudioId !== audioId) {
    await unlink(join(audioDir, `${options.mergeAudioId}.wav`)).catch(() => {})
  }

  return {
    id: audioId,
    durationMs: merged.durationMs,
    segments: merged.segments,
    bytes: merged.wavBuffer.length,
    mime: 'audio/wav',
  }
}

/**
 * 读取已归档的单轮原始语音。
 */
export async function readTurnAudio(store, interviewId, audioId) {
  assertSafeId(interviewId, '访谈编号')
  assertSafeId(audioId, '音频编号')
  const filePath = join(interviewAudioDir(store, interviewId), `${audioId}.wav`)
  try {
    await access(filePath)
    return await readFile(filePath)
  } catch {
    throw Object.assign(new Error('找不到这段原始录音'), { statusCode: 404, code: 'AUDIO_NOT_FOUND' })
  }
}

/**
 * 发送音频响应并支持浏览器 <audio> 进度条的 HTTP Range 请求。
 */
export function serveAudioBuffer(req, res, buffer, contentType = 'audio/wav') {
  const total = buffer.length
  const range = req.headers.range
  res.setHeader('content-type', contentType)
  res.setHeader('accept-ranges', 'bytes')
  res.setHeader('cache-control', 'private, max-age=3600')
  res.setHeader('x-content-type-options', 'nosniff')

  if (range && /^bytes=\d*-\d*$/.test(range)) {
    const [rawStart, rawEnd] = range.slice(6).split('-')
    const start = rawStart ? Number(rawStart) : 0
    const end = rawEnd ? Math.min(total - 1, Number(rawEnd)) : total - 1
    if (Number.isNaN(start) || Number.isNaN(end) || start > end || start >= total) {
      res.statusCode = 416
      res.setHeader('content-range', `bytes */${total}`)
      res.end()
      return
    }
    const chunk = buffer.subarray(start, end + 1)
    res.statusCode = 206
    res.setHeader('content-range', `bytes ${start}-${end}/${total}`)
    res.setHeader('content-length', chunk.length)
    res.end(req.method === 'HEAD' ? undefined : chunk)
    return
  }

  res.statusCode = 200
  res.setHeader('content-length', total)
  res.end(req.method === 'HEAD' ? undefined : buffer)
}

function isPlaceholderSecret(val) {
  return !val || val.includes('在此填入')
}

/**
 * 读取语音转写（ASR）与语音合成（TTS）运行配置（优先环境变量，其次 $DSH_HOME/parable/voice.json，不落仓库）。
 */
export async function readVoiceRuntimeConfig(store) {
  let fileConfig = {}
  if (store?.root) {
    try {
      fileConfig = JSON.parse(await readFile(join(store.root, 'voice.json'), 'utf8'))
    } catch {
      fileConfig = {}
    }
  }
  const asr = fileConfig?.asr ?? {}
  const asrUrl = (process.env.PARABLE_ASR_URL || asr.url || '').trim()
  const rawAsrKey = (process.env.PARABLE_ASR_KEY || asr.apiKey || '').trim()
  const asrKey = isPlaceholderSecret(rawAsrKey) ? '' : rawAsrKey
  const asrModel = (process.env.PARABLE_ASR_MODEL || asr.model || 'FunAudioLLM/SenseVoiceSmall').trim()
  const isLocalAsrHttp = /^https?:\/\/(?:127\.0\.0\.1|localhost)(?::\d+)?\b/i.test(asrUrl)
  const cloudAsrConfigured = Boolean(asrUrl && (asrKey || isLocalAsrHttp))

  const tts = fileConfig?.tts ?? {}
  const ttsUrl = (process.env.PARABLE_TTS_URL || tts.url || '').trim()
  const rawTtsKey = (process.env.PARABLE_TTS_KEY || tts.apiKey || '').trim()
  const ttsKey = isPlaceholderSecret(rawTtsKey) ? '' : rawTtsKey
  const ttsModel = (process.env.PARABLE_TTS_MODEL || tts.model || 'tts-1').trim()
  const ttsVoice = (process.env.PARABLE_TTS_VOICE || tts.voice || 'alloy').trim()
  const isLocalTtsHttp = /^https?:\/\/(?:127\.0\.0\.1|localhost)(?::\d+)?\b/i.test(ttsUrl)
  const cloudConfigured = Boolean(ttsUrl && (ttsKey || isLocalTtsHttp))
  const localSapiSupported = process.platform === 'win32'

  return {
    cloudAsrConfigured,
    asr: { url: asrUrl, apiKey: asrKey, model: asrModel },
    cloudConfigured,
    localSapiSupported,
    mode: cloudConfigured ? 'cloud' : localSapiSupported ? 'local-sapi' : 'browser-only',
    cloud: { url: ttsUrl, apiKey: ttsKey, model: ttsModel, voice: ttsVoice },
  }
}

/**
 * 调用兼容 OpenAI `/v1/audio/transcriptions` 协议的云端或本地网关语音转写（如 SenseVoice / Whisper / 豆包兼容网关）。
 */
export async function transcribeCloudWav(store, wavBuffer, signal) {
  const runtime = await readVoiceRuntimeConfig(store)
  if (!runtime.cloudAsrConfigured) {
    throw Object.assign(new Error('未配置云端语音转写接口'), { statusCode: 503, code: 'CLOUD_ASR_UNCONFIGURED' })
  }
  const form = new FormData()
  form.append('file', new Blob([wavBuffer], { type: 'audio/wav' }), 'segment.wav')
  if (runtime.asr.model) form.append('model', runtime.asr.model)
  form.append('language', 'zh')
  form.append('response_format', 'json')

  const headers = {}
  if (runtime.asr.apiKey) headers.Authorization = `Bearer ${runtime.asr.apiKey}`

  const response = await fetch(runtime.asr.url, {
    method: 'POST',
    headers,
    body: form,
    signal,
  })
  if (!response.ok) {
    const detail = (await response.text().catch(() => '')).slice(0, 180)
    throw Object.assign(
      new Error(`云端语音转写失败（HTTP ${response.status}${detail ? `：${detail}` : ''}）`),
      { statusCode: 502, code: 'CLOUD_ASR_FAILED' },
    )
  }
  const contentType = response.headers.get('content-type') || ''
  if (contentType.includes('application/json')) {
    const payload = await response.json()
    return { text: String(payload?.text ?? payload?.result ?? '').trim(), provider: 'cloud-asr' }
  }
  return { text: (await response.text()).trim(), provider: 'cloud-asr' }
}

function synthesizeWindowsSapiWav(text, signal) {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(Object.assign(new Error('语音播报已取消'), { statusCode: 499, code: 'ABORTED' }))
      return
    }
    // 通过 UTF-8 标准输入传递朗读文本，禁止拼接命令行参数，防止编码乱码与命令注入。
    const psScript = [
      '[Console]::InputEncoding = [System.Text.Encoding]::UTF8',
      '[Console]::OutputEncoding = [System.Text.Encoding]::ASCII',
      '$text = [Console]::In.ReadToEnd()',
      'Add-Type -AssemblyName System.Speech',
      '$synth = New-Object System.Speech.Synthesis.SpeechSynthesizer',
      '$zhVoice = $synth.GetInstalledVoices() | Where-Object { $_.Enabled -and $_.VoiceInfo.Culture.Name -like "zh*" } | Select-Object -First 1',
      'if ($zhVoice) { $synth.SelectVoice($zhVoice.VoiceInfo.Name) }',
      '$synth.Rate = 0',
      '$ms = New-Object System.IO.MemoryStream',
      '$fmt = New-Object System.Speech.AudioFormat.SpeechAudioFormatInfo(16000, [System.Speech.AudioFormat.AudioBitsPerSample]::Sixteen, [System.Speech.AudioFormat.AudioChannel]::Mono)',
      '$synth.SetOutputToAudioStream($ms, $fmt)',
      '$synth.Speak($text)',
      '$synth.Dispose()',
      '[Console]::Out.Write([Convert]::ToBase64String($ms.ToArray()))',
    ].join('; ')

    const child = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', psScript], {
      stdio: ['pipe', 'pipe', 'pipe'],
      windowsHide: true,
    })

    const out = []
    const err = []
    const onAbort = () => {
      try { child.kill() } catch {}
      reject(Object.assign(new Error('语音播报已打断'), { statusCode: 499, code: 'ABORTED' }))
    }
    signal?.addEventListener('abort', onAbort, { once: true })

    child.stdout.on('data', chunk => out.push(chunk))
    child.stderr.on('data', chunk => err.push(chunk))
    child.on('error', error => {
      signal?.removeEventListener('abort', onAbort)
      reject(error)
    })
    child.on('close', code => {
      signal?.removeEventListener('abort', onAbort)
      if (signal?.aborted) return
      if (code !== 0) {
        reject(Object.assign(new Error(`本机语音合成失败：${Buffer.concat(err).toString('utf8').trim() || code}`), { statusCode: 502 }))
        return
      }
      const b64 = Buffer.concat(out).toString('ascii').trim()
      if (!b64) {
        reject(Object.assign(new Error('本机语音合成返回空音频'), { statusCode: 502 }))
        return
      }
      const rawPcm = Buffer.from(b64, 'base64')
      const wavAudio = rawPcm.subarray(0, 4).toString('ascii') === 'RIFF'
        ? rawPcm
        : encodePcm16Wav(rawPcm, 16000)
      resolve({ audio: wavAudio, contentType: 'audio/wav', provider: 'local-sapi' })
    })

    child.stdin.end(Buffer.from(text, 'utf8'))
  })
}

/**
 * 合成采访者提问语音：已配置云端兼容接口时优先走云端，否则在 Windows 上使用本机中文语音合成。
 */
export async function synthesizeInterviewerSpeech(store, rawText, signal) {
  const text = String(rawText ?? '').replace(/\s+/g, ' ').trim().slice(0, 1200)
  if (!text) {
    throw Object.assign(new Error('朗读内容不能为空'), { statusCode: 400, code: 'EMPTY_TTS_TEXT' })
  }

  const runtime = await readVoiceRuntimeConfig(store)
  if (runtime.cloudConfigured) {
    const headers = { 'Content-Type': 'application/json' }
    if (runtime.cloud.apiKey) headers.Authorization = `Bearer ${runtime.cloud.apiKey}`
    const response = await fetch(runtime.cloud.url, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        model: runtime.cloud.model,
        input: text,
        voice: runtime.cloud.voice,
        response_format: 'wav',
      }),
      signal,
    })
    if (!response.ok) {
      throw Object.assign(new Error(`云端语音合成失败（HTTP ${response.status}）`), { statusCode: 502, code: 'CLOUD_TTS_FAILED' })
    }
    const contentType = response.headers.get('content-type') || 'audio/wav'
    const audio = Buffer.from(await response.arrayBuffer())
    return { audio, contentType, provider: 'cloud' }
  }

  if (runtime.localSapiSupported) {
    return synthesizeWindowsSapiWav(text, signal)
  }

  throw Object.assign(new Error('当前宿主未配置服务端语音合成，请使用浏览器语音播报'), {
    statusCode: 503,
    code: 'TTS_BROWSER_FALLBACK',
  })
}
