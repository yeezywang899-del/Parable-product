# evals

**0.8.0 电话语音访谈回归**　运行 `node evals/voice-call-smoke.mjs` 验证双层端点检测（长辈 5–10 秒思考停顿保护与语义闭合）、流式首句分句规则、边说边后台 WAV 分片暂存、噪音过滤、可插拔云端 ASR 转写兼容层、刷新恢复、Barge-in 语音打断取消未完成生成并合并追补发言与原声、HTTP Range 原声回放、删除访谈同步清理原声与草稿，以及本机中文语音合成。

**0.8.0 phone interview regression**　Run `node evals/voice-call-smoke.mjs` to check dual-layer turn detection (5–10 s thinking-pause protection vs. semantic completion), streaming sentence-first splitting, background WAV segment staging, noise filtering, pluggable cloud ASR fallback, refresh recovery, barge-in cancellation with respondent turn/audio merging, HTTP Range playback, voice asset cleanup on delete, and TTS synthesis.

**0.7.2 回归**　`node evals/voice-route.mjs` 检查两个主持模式共用的本地 SenseVoice 接口、身份校验和录音上限。`node evals/streamed-question.mjs` 检查普通访谈只调用一次模型、沿用既有输出顺序、流式预览不含内部标记，以及完成后保存。

**0.7.2 regression**　Run `node evals/voice-route.mjs` for the shared SenseVoice route, authentication and audio limit. Run `node evals/streamed-question.mjs` for a single model call, the existing output order, private-marker suppression and the saved result.

**0.7.0 桌面验证**　在隔离的 DSH 宿主和 Edge 工作台中，使用中文合成语音作为虚拟麦克风输入，验证本机识别、自动润色、原文还原和第二轮提问。使用虚构材料和桌面配置的真实模型，观察到提问、模拟回答、律师建议、两类访谈总结及文档总结在完成前返回正文，点击已核验的文档引文可高亮对应原文。此测试覆盖软件录音路径，实体麦克风仍取决于本机设备和权限。

**0.7.0 desktop check**　In an isolated DSH host and Edge workbench, synthetic Mandarin speech fed through a virtual microphone exercised local transcription, automatic polishing, restoration and a follow-up question. With fictional inputs and the configured model, questions, simulated answers, lawyer suggestions, both interview summaries and document summaries emitted text before completion. Clicking a verified citation highlighted its source. Physical microphone capture depends on the user's device and permissions.

**中文**　运行 `node evals/stream-smoke.mjs` 测试真实 HTTP 分段传输。虚构模型等待客户端读到首段才继续，用于发现缓冲到结束、泄漏内部标记，以及把中断回复误判为成功等回归。

**English**　Run `node evals/stream-smoke.mjs` to exercise the HTTP stream. The fictional model waits for the client to read its first public text, detecting response buffering, private-marker leakage and incorrectly accepted interruptions.

**中文**　访前资料回归通过正式 HTTP 接口核对三份总结复用时的模型调用数、首问、逐字出处和单份引文失配时的回退。Edge 桌面实测在 1260 × 780 窗口中，从点击开始到首问与简报可见为 1.01 秒（三份虚构文档，均已有总结）。另已验证窄屏跳转、历史问答和真实模型第二轮提问。

**English**　The preparation regression checks the model call count, opening, exact citations and single-source fallback over HTTP. In a 1260 × 780 Edge window, three previously summarized fictional documents took 1.01 seconds from Start to the visible question and brief. Additional checks covered narrow-screen navigation, conversation history and a live-model follow-up.


**中文**　资料回归用虚构记录验证每种访谈的回收和恢复、重复操作、独立的文档与导入记录，以及回收后的历史引文。文档回归还覆盖后台分析时移入回收站和恢复续跑。

**English**　The materials regression exercises recycling and restoring each interview type, repeated requests, independent documents and imported records, and historical citations. The document regression also checks pausing between chunks and resuming a restored document.


**中文**　文档回归覆盖插件超时、宿主中断和重启续跑。测试在第二块中断，重建服务后检查模型调用次数和每条引文的段内偏移。

**English**　The document regression distinguishes a local timeout from a host cancellation. It interrupts the second chunk, recreates the service, and verifies the remaining call count and quotation offsets.


**中文**　运行 `node evals/documents-smoke.mjs` 验证文档迁移、历史私阅隔离、失败重试、去重和长段引用定位。 2026-12-02 在隔离 DSH 配置和 Edge 中完成真实模型验收。两页虚构中文 PDF 的两条引用均逐字高亮，PDF 与 TXT 可同时选入访谈，并能再加入已有记录启动真人访谈。组合筛选与展开资料前后说明卡的位置也已核对。

**English**　Run `node evals/documents-smoke.mjs` to check archive migration, legacy private sources, retries, deduplication and exact offsets in long paragraphs. On 2026-12-02, the live DSH model and Edge were tested in an isolated profile. Both citations in a two-page fictional Chinese PDF highlighted the matching text. A PDF, a TXT file and an existing record were selected together to start a human interview. Combined filters and the position of the guide card were also verified.

**中文**　在仓库根目录运行 `node evals/materials-smoke.mjs`，以虚构材料验证长文末尾、引文、私有来源、主持交接及重复保存。桌面真实模型验收可临时挂载该模块，传入本地结果文件路径 `config.result`。验收用独立的临时访谈目录。

**English**　Run `node evals/materials-smoke.mjs` from the repository root for a synthetic regression check covering long input, citations, private sources, host handoff, and duplicate saves. To check the desktop model, temporarily load the same module with a local `config.result` path. The test uses an isolated interview store.

真实模型验收脚本与结果记录。

## 现状

P1–P4 的验收是在 `parable-harness` 工作区里用临时脚本跑的（`dsh-runtime/smoke-*.mjs`），结论已整理进 `docs/reports/`。这些脚本依赖本机的 DSH_HOME 与私有语料，暂不入库。

## 计划

| 脚本 | 用途 |
|---|---|
| `interview.mjs` | 真人模式 N 轮：检查状态连续、失败率、耗时 |
| `vision.mjs` | 愿景上下文：引用校验的拒绝率、无效输出样本分类 |
| `simulation.mjs` | 模拟访谈：Jobs 语料的命中与人物一致性抽查 |
| `polish.mjs` | 润色：输入输出对比、字数变化、异常样本 |

## 原则

- 只用虚构素材，不把真实受访者隐私或私有语料发到模型。
- 结果记 HTTP 状态、业务错误码、耗时、token 用量；不记正文与引用原文。
- 失败样本保留，不用重新抽样覆盖旧失败。
