// End-to-end verification for 5.3 Phone Voice Interview (0.8.0):
// 1. Dual-layer EOU (5-10s elder thinking pause protection vs complete sentence commit) & streaming sentence-first TTS splitter
// 2. Streaming WAV sub-segment staging, noise filtering, crash/refresh recovery, and stitched WAV archival + HTTP Range playback
// 3. Barge-in cancellation during interviewer /step generation + seamless text & WAV merging onto the active respondent turn
// 4. Pluggable Cloud/Gateway ASR fallback (PARABLE_ASR_URL) when local SenseVoice is absent
// 5. Unified interview engine state continuity, interviewer TTS synthesis, and complete voice asset cleanup on DELETE (0.7.18+)
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { access, mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { apply } from '../packages/dsh-workbench/lib/index.js'
import {
  encodePcm16Wav,
  evaluateTurnCompleteness,
  parseWavPcm16,
  splitStreamingSentences,
} from '../packages/dsh-workbench/lib/voice-session.js'

function makeSineWav(durationMs, freqHz = 440, sampleRate = 16000) {
  const samples = Math.round((durationMs / 1000) * sampleRate)
  const pcm = Buffer.alloc(samples * 2)
  for (let i = 0; i < samples; i++) {
    const val = Math.round(Math.sin((2 * Math.PI * freqHz * i) / sampleRate) * 12000)
    pcm.writeInt16LE(val, i * 2)
  }
  return encodePcm16Wav(pcm, sampleRate)
}

async function exists(targetPath) {
  try {
    await access(targetPath)
    return true
  } catch {
    return false
  }
}

// --- 1. 纯规则验证：长辈 5–10 秒思考停顿保护、语义闭合检测与流式首句切分 ---
{
  for (const text of [
    '九八年厂里资金链最紧的时候，当时我，',
    '这件事情其实怎么说呢',
    '我一直希望孩子们记住，因为',
    '那一年冬天',
  ]) {
    for (const silenceMs of [1500, 5000, 7500, 9200]) {
      const res = evaluateTurnCompleteness(text, { silenceMs })
      assert.equal(res.status, 'thinking_pause', `应识别为思考停顿: ${text}`)
      assert.equal(res.shouldCommit, false, `${silenceMs}ms 时不应抢答: ${text}`)
    }
    const afterLongPause = evaluateTurnCompleteness(text, { silenceMs: 11200 })
    assert.equal(afterLongPause.shouldCommit, true, '超过完整保护窗口后应允许收束')
  }

  const busyAsr = evaluateTurnCompleteness('当时我把老宅抵押了。', { silenceMs: 12000, transcribingCount: 1 })
  assert.equal(busyAsr.shouldCommit, false)

  const midComplete = evaluateTurnCompleteness('当时我把老宅抵押了，也没敢跟孩子们讲，怕他们心里慌。', { silenceMs: 3000 })
  assert.equal(midComplete.status, 'complete')
  assert.equal(midComplete.inGrace, true)
  assert.equal(midComplete.shouldCommit, false)

  const doneComplete = evaluateTurnCompleteness('当时我把老宅抵押了，也没敢跟孩子们讲，怕他们心里慌。', { silenceMs: 4200 })
  assert.equal(doneComplete.shouldCommit, true)

  const explicitDone = evaluateTurnCompleteness('我就先讲这些，我说完了。', { silenceMs: 2600 })
  assert.equal(explicitDone.shouldCommit, true)

  // 流式分句：首句闭合即可提前送入 TTS，未闭合尾句暂留缓冲，最终收尾完整不重不漏
  const partialStream = '听得出九八年那次危机让您对现金流格外敬畏。如果将来孩子们遇到一个新机会，当时'
  const firstCut = splitStreamingSentences(partialStream, { flushAll: false })
  assert.deepEqual(firstCut.sentences, ['听得出九八年那次危机让您对现金流格外敬畏。'])
  const fullStream = '听得出九八年那次危机让您对现金流格外敬畏。如果将来孩子们遇到一个新机会，您希望他们先守住哪条底线？'
  const restCut = splitStreamingSentences(fullStream.slice(firstCut.consumedLength), { flushAll: true })
  assert.deepEqual(restCut.sentences, ['如果将来孩子们遇到一个新机会，您希望他们先守住哪条底线？'])
}

// --- 2. 真实 HTTP 链路验证：分片边说边转、断线恢复、Barge-in 打断合并、原声回放、删除清理与云端 ASR 兜底 ---
const dir = await mkdtemp(join(tmpdir(), 'parable-voice-call-'))
let server
let mockCloudAsrServer
let holdGeneration = false
let releaseHeldGeneration = null
let cancelCount = 0
let dshAsrAvailable = true

try {
  const transcripts = [
    '九八年冬天厂里账上只剩三万块钱',
    '', // 模拟一声咳嗽或翻纸噪音（空转写不污染草稿）
    '我把家里唯一的房子押给了信用社',
    '连我爱人都是半年后才知道这件事。',
  ]
  let asrIndex = 0
  const listeners = new Map()

  const ctx = {
    effect: fn => fn(),
    on(event, fn) {
      if (!listeners.has(event)) listeners.set(event, new Set())
      listeners.get(event).add(fn)
      return () => listeners.get(event)?.delete(fn)
    },
    inject(deps, fn) {
      if (deps.includes('speechController')) {
        fn({
          effect: f => f(),
          speechController: {
            catalog: () => ({
              providers: dshAsrAvailable
                ? [{ id: 'sensevoice-local', location: 'host-local', preparation: { phase: 'ready' } }]
                : [],
              maxDurationSeconds: 30,
              maxAudioBytes: 2 * 1024 * 1024,
            }),
            async transcribe(req) {
              assert.equal(req.providerId, 'sensevoice-local')
              const buf = Buffer.from(req.audioBase64, 'base64')
              assert.ok(parseWavPcm16(buf).durationMs >= 300)
              return { text: transcripts[asrIndex++] ?? '补充一句' }
            },
          },
        })
      }
    },
    get: () => ({ requestRejection: () => undefined }),
    webServer: { register: ({ handler }) => { server = createServer(handler) } },
    agentDefaultModel: { currentSelection: () => ({ provider: 'fixture', model: 'fixture-low' }) },
    agentLoop: {
      async create() {
        const session = {}
        const agent = {
          session,
          status: 'idle',
          cancel() {
            cancelCount += 1
            agent.status = 'idle'
            releaseHeldGeneration?.()
          },
          followup() {
            agent.status = 'running'
            ;(async () => {
              if (holdGeneration) {
                await new Promise(resolve => { releaseHeldGeneration = resolve })
                return
              }
              const replyText = [
                '<!--PARABLE-VISION {"changes":[],"thinking":"关注独自承担风险的边界","focus":{"action":"major_question"}}-->',
                '那半年里您一个人扛着这件事，后来回头看，您希望下一代遇到同样的坎时也自己硬扛，还是早一点跟家里人摊开商量？',
              ].join('\n')
              for (const fn of listeners.get('session/event') ?? []) {
                fn(session, {
                  type: 'assistant/message',
                  at: new Date().toISOString(),
                  data: {
                    message: { content: [{ type: 'text', text: replyText }] },
                    stream: [{ chunk: { type: 'finish', reason: { kind: 'stop' } } }],
                  },
                })
              }
              agent.status = 'idle'
            })()
          },
        }
        return agent
      },
    },
  }

  apply(ctx, { dataHome: dir })
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  const base = `http://127.0.0.1:${server.address().port}/parable-api`

  // 2.1 检查语音配置接口（含防回声与思考态打断参数）
  const cfgRes = await fetch(`${base}/voice/config`)
  assert.equal(cfgRes.status, 200)
  const cfg = await cfgRes.json()
  assert.equal(cfg.asrReady, true)
  assert.equal(cfg.asrMode, 'sensevoice-local')
  assert.equal(cfg.eou.thinkingSilenceMs, 9500)
  assert.equal(cfg.eou.echoGuardWindowMs, 550)
  assert.equal(cfg.eou.generatingBargeInHoldMs, 760)

  // 2.2 创建真人访谈
  const createdRes = await fetch(`${base}/interviews`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ title: '陈老先生的语音传承访谈', mode: 'human' }),
  })
  assert.equal(createdRes.status, 201)
  const interview = await createdRes.json()
  assert.equal(interview.messages.length, 1)

  // 2.3 连续上传分片 1（有效语音）、分片 2（纯环境噪音）、分片 3（长停顿后继续回忆）
  const seg1 = await (await fetch(`${base}/interviews/${interview.id}/voice-segments`, {
    method: 'POST',
    headers: { 'content-type': 'audio/wav' },
    body: makeSineWav(500, 320),
  })).json()
  assert.equal(seg1.saved, true)
  assert.equal(seg1.draft.segmentCount, 1)

  const segNoise = await (await fetch(`${base}/interviews/${interview.id}/voice-segments`, {
    method: 'POST',
    headers: { 'content-type': 'audio/wav' },
    body: makeSineWav(400, 180),
  })).json()
  assert.equal(segNoise.saved, false)
  assert.equal(segNoise.draft.segmentCount, 1)

  const seg2 = await (await fetch(`${base}/interviews/${interview.id}/voice-segments`, {
    method: 'POST',
    headers: { 'content-type': 'audio/wav' },
    body: makeSineWav(600, 440),
  })).json()
  assert.equal(seg2.saved, true)
  assert.equal(seg2.draft.segmentCount, 2)

  // 2.4 模拟页面刷新重进：未提交的 2 段录音和识别草稿完整恢复
  const recovered = await (await fetch(`${base}/interviews/${interview.id}/voice-state`)).json()
  assert.equal(recovered.draft.segmentCount, 2)
  assert.equal(recovered.draft.combinedText, '九八年冬天厂里账上只剩三万块钱 我把家里唯一的房子押给了信用社')

  // 2.5 提交首轮语音回答并合并原声录音
  const ans1 = await (await fetch(`${base}/interviews/${interview.id}/answer`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      content: recovered.draft.combinedText,
      commitVoiceDraft: true,
      channel: 'voice-call',
    }),
  })).json()
  const firstRespMsg = ans1.messages.at(-1)
  assert.equal(firstRespMsg.actor, 'respondent')
  assert.equal(firstRespMsg.audio.segments, 2)
  assert.ok(firstRespMsg.audio.durationMs >= 1150)

  const afterCommitState = await (await fetch(`${base}/interviews/${interview.id}/voice-state`)).json()
  assert.equal(afterCommitState.draft.segmentCount, 0)
  assert.equal(afterCommitState.needsInterviewerStep, true)

  // 2.6 模拟采访者正在思考下一问（/step）时，长辈突然开口补充（Barge-in 打断）
  holdGeneration = true
  const stepAbort = new AbortController()
  const stepPromise = fetch(`${base}/interviews/${interview.id}/step`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', accept: 'application/x-ndjson' },
    body: '{}',
    signal: stepAbort.signal,
  }).catch(err => err)

  await new Promise(resolve => setTimeout(resolve, 120))
  stepAbort.abort()
  await stepPromise
  await new Promise(resolve => setTimeout(resolve, 60))
  assert.ok(cancelCount >= 1, 'Barge-in 应取消正在运行的模型生成')

  const checkAfterBarge = await (await fetch(`${base}/interviews/${interview.id}`)).json()
  assert.equal(checkAfterBarge.messages.length, 2)
  assert.equal(checkAfterBarge.messages.at(-1).actor, 'respondent')

  // 2.7 长辈补充第 3 段语音，并以 mergeLastRespondent 合并到同一轮发言与原声 WAV
  const seg3 = await (await fetch(`${base}/interviews/${interview.id}/voice-segments`, {
    method: 'POST',
    headers: { 'content-type': 'audio/wav' },
    body: makeSineWav(700, 520),
  })).json()
  assert.equal(seg3.saved, true)

  const mergedInterview = await (await fetch(`${base}/interviews/${interview.id}/answer`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      content: seg3.draft.combinedText,
      commitVoiceDraft: true,
      mergeLastRespondent: true,
      channel: 'voice-call',
    }),
  })).json()
  assert.equal(mergedInterview.messages.length, 2, '追补发言应合并进当前受访者轮次，不产生重复轮次')
  const mergedMsg = mergedInterview.messages.at(-1)
  assert.match(mergedMsg.content, /信用社，连我爱人都是半年后才知道这件事/)
  assert.ok(mergedMsg.audio.durationMs >= 1850, '合并后的原声 WAV 时长应包含前两段与新增补充段')

  // 2.8 验证原声录音全量读取与 HTTP 206 Range 分段拖动读取
  const fullAudioRes = await fetch(`${base}/interviews/${interview.id}/audio/${mergedMsg.audio.id}`)
  assert.equal(fullAudioRes.status, 200)
  const fullWav = Buffer.from(await fullAudioRes.arrayBuffer())
  assert.ok(parseWavPcm16(fullWav).durationMs >= 1850)

  const rangeAudioRes = await fetch(`${base}/interviews/${interview.id}/audio/${mergedMsg.audio.id}`, {
    headers: { Range: 'bytes=0-43' },
  })
  assert.equal(rangeAudioRes.status, 206)
  const headerSlice = Buffer.from(await rangeAudioRes.arrayBuffer())
  assert.equal(headerSlice.length, 44)
  assert.equal(headerSlice.toString('ascii', 0, 4), 'RIFF')

  // 2.9 正常完成统一访谈引擎的下一轮提问生成与 Vision State 更新
  holdGeneration = false
  const stepRes = await fetch(`${base}/interviews/${interview.id}/step`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: '{}',
  })
  assert.equal(stepRes.status, 200)
  const stepped = await stepRes.json()
  assert.equal(stepped.messages.length, 3)
  assert.equal(stepped.messages.at(-1).actor, 'interviewer')
  assert.equal(stepped.messages.at(-1).visionState.revision, 1)
  assert.equal(stepped.messages.at(-1).trace.stage, '张力挑战')

  // 2.10 验证未启用本地 SenseVoice 时，自动切换 PARABLE_ASR_URL 云端/本地兼容网关转写
  dshAsrAvailable = false
  let cloudAsrReceivedMultipart = false
  mockCloudAsrServer = createServer(async (req, res) => {
    const ct = req.headers['content-type'] || ''
    assert.match(ct, /multipart\/form-data/)
    const chunks = []
    for await (const c of req) chunks.push(c)
    const rawBody = Buffer.concat(chunks)
    assert.ok(rawBody.includes(Buffer.from('RIFF')), '上传载荷应包含原始 WAV 音频头')
    cloudAsrReceivedMultipart = true
    res.writeHead(200, { 'content-type': 'application/json; charset=utf-8' })
    res.end(JSON.stringify({ text: '这是通过兼容网关转写出的受访者原话。' }))
  })
  await new Promise(resolve => mockCloudAsrServer.listen(0, '127.0.0.1', resolve))
  process.env.PARABLE_ASR_URL = `http://127.0.0.1:${mockCloudAsrServer.address().port}/v1/audio/transcriptions`
  try {
    const cloudCfg = await (await fetch(`${base}/voice/config`)).json()
    assert.equal(cloudCfg.asrReady, true)
    assert.equal(cloudCfg.asrMode, 'cloud-asr')

    const cloudSeg = await (await fetch(`${base}/interviews/${interview.id}/voice-segments`, {
      method: 'POST',
      headers: { 'content-type': 'audio/wav' },
      body: makeSineWav(450, 380),
    })).json()
    assert.equal(cloudAsrReceivedMultipart, true)
    assert.equal(cloudSeg.transcribedBy, 'cloud-asr')
    assert.equal(cloudSeg.text, '这是通过兼容网关转写出的受访者原话。')
  } finally {
    delete process.env.PARABLE_ASR_URL
  }

  // 2.11 验证服务端 TTS 语音合成（Windows 本机 SAPI 实测返回 WAV）
  const ttsRes = await fetch(`${base}/tts`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ text: '您好，欢迎开始家族传承电话访谈。' }),
  })
  if (process.platform === 'win32') {
    assert.equal(ttsRes.status, 200)
    const ttsWav = Buffer.from(await ttsRes.arrayBuffer())
    assert.ok(parseWavPcm16(ttsWav).durationMs >= 800, '本机中文 TTS 应返回有效 WAV 语音')
  } else {
    assert.ok([200, 503].includes(ttsRes.status))
  }

  // 2.12 验证 0.7.18+ 删除访谈时一并清理 .audio 原声目录与 .voice-draft.json 草稿（无残留文件）
  const audioDirPath = join(dir, 'parable', 'interviews', `${interview.id}.audio`)
  const draftFilePath = join(dir, 'parable', 'interviews', `${interview.id}.voice-draft.json`)
  assert.equal(await exists(audioDirPath), true)
  assert.equal(await exists(draftFilePath), true)

  const delRes = await fetch(`${base}/interviews/${interview.id}`, { method: 'DELETE' })
  assert.equal(delRes.status, 200)
  assert.equal(await exists(audioDirPath), false, '删除记录后应彻底移除原声录音目录')
  assert.equal(await exists(draftFilePath), false, '删除记录后应彻底移除未提交语音草稿')

  console.log('电话语音访谈 0.8.0：双层防抢答端点、流式首句切分、分片边说边转、云端 ASR 兼容、断线恢复、Barge-in 打断合并、原声回放、删除清理及 TTS 合成全部验证通过')
} finally {
  releaseHeldGeneration?.()
  if (mockCloudAsrServer?.listening) await new Promise(resolve => mockCloudAsrServer.close(resolve))
  if (server?.listening) await new Promise(resolve => server.close(resolve))
  await rm(dir, { recursive: true, force: true })
}
