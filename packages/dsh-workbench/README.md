# Parable 工作台

## 文档资料与访谈

在「文档」上传资料，查看带出处的总结。新建真人访谈时点「引用文件」，可一次带入本次要用的文件或过往访谈。真人访谈由 AI 主持：开场取自所选资料的要点，之后按本场回答继续追问。首次使用时，在 DSH 插件管理启用「语音输入」并准备 SenseVoice 模型；转写文字进入草稿，可以手动润色和还原。

Upload source files under Documents to review summaries with citations. When starting a human interview, select References (引用文件) to bring in the files or past interviews for this session. The AI hosts the interview: it opens from a point in the selected sources and follows up from what the respondent says. Enable the voice-input plugin and prepare the SenseVoice model; transcription goes into a draft you can polish or restore.

## 0.7.20 · PDF 按原版式显示与高亮

PDF 的原文栏改为原页面：逐页渲染成图片、可翻页，点总结里的 `[n]` 会跳到引文所在页并在页面上叠高亮；对带文字层的 PDF 用字符框定位，跨行引文分成多块。没有文字层或渲染失败时自动回落到文字版，其他格式仍用文字版。

PDFs now open on their original pages: each page is rendered to an image with paging, and selecting `[n]` jumps to the cited page and highlights the passage in place. Positions come from the text layer's character boxes, so wrapped quotes highlight as several blocks. Files without a text layer, or pages that fail to render, fall back to the text view; other formats keep the text view.

## 0.7.19 · PDF 断行接回段落

PDF 的文字层按排版行返回，入库时先接回逻辑段落：句末标点收段，标题、页眉信息与发言行各自独立，其余行接回上一段；英文软连字符断词按拼写接回。已入库的文档可在详情页点「重新整理原文」，按原件重抽并重排，总结会回到「待分析」。

PDF text layers arrive as layout lines. Uploads now reflow them into paragraphs: lines end at sentence punctuation, while headings, header metadata and speaker turns stay separate and other lines are joined to the previous paragraph; soft-hyphenated words are rejoined. Existing documents can be re-extracted from the original with Reparse text, which resets the summary to pending.

## 0.7.18 · 取消回收站

「文档」和「记录」不再有回收站。点「删除」确认一次即永久删除：文档会连同原件、原文和总结一起删除，记录会连同导入的原件一起删除，都无法恢复。

There is no recycle bin any more. Confirming Delete discards the item for good: a document is removed together with its original file, extracted text and summary; a record is removed together with its imported original.

## 0.7.9 · 访谈改为单一 AI 主持

新建真人访谈只保留 AI 主持；原来的「当事人与 AI 对话 / 律师主持 · AI 辅助」选择、律师现场面板、主持交接与现场追问建议一并移除。「用已有资料开始访谈」勾选框改为「引用文件」按钮，点开后仍从「选择文件」和「选择已有记录」多选本次要用的材料。

Human interviews now use a single AI host. The host selector, the in-session lawyer desk, host handover and live suggested questions are removed. The old “用已有资料开始访谈” checkbox is now a References (引用文件) button that opens the same document and past-record pickers.

## 0.6.0 · 访谈开场与简报

引用文件开始访谈时，工作台会优先读取所选文档已完成的总结，逐条核对引文与原文位置。全部文档都可复用时，简报取每份文档的一个要点，首问取自已有主题，启动阶段无需调用模型。选中访谈记录、总结尚未完成或引文不匹配时，页面会显示正在核对的文件和分析块。开始后，完整问答和输入框显示在同一对话区。点击页头的「访前简报」可展开简报，点击出处可查看高亮原文。收起简报后可继续使用全宽对话区，再次打开时保留上次展开的引文。

When starting an interview, the workbench first checks completed document summaries and verifies their citations against the source text. If all selected documents qualify, it assembles one brief point per document and opens with a question based on an existing topic, with no model call during startup. For interview records, unfinished summaries or invalid citations, progress identifies the source and chunk being checked. The conversation shows the full timeline and reply box. Open the collapsible briefing from the interview header to view highlighted source passages. Closing it restores the full conversation width and keeps the selected citation available when reopened.


## 0.5.0 · 回收站（0.7.18 起取消）

在「文档」或「记录」列表点击「删除」，确认后该项移入本页的「回收站」。打开回收站，点击「恢复」，即可用原来的编号再次打开。记录支持导入、真人和模拟访谈，也包括进行中的访谈。删除只作用于选中项；其他记录及旧访谈已保存的引文仍可查阅。回收项会从新访谈的资料选择器中隐藏。

Choose Delete in Documents or Records and confirm to move the item to that page’s recycle bin. Select Restore in the bin to return it with its original ID. This applies to imported records and to active or ended human and simulated interviews. Each item is independent. Existing interviews retain their citations, and the source picker omits recycled items when starting a new interview.


## 0.4.1 · 文档分析重试

工作台 0.4.1 将文档总结的单次模型调用上限从 3 分钟延长到 10 分钟。文档页显示已核对的块数，并分别提示插件超时与模型请求中断。每块通过逐字引文校验后即保存；中断后用同一模型重试会复用已完成的块。已有总结可以继续查看。

Workbench 0.4.1 allows up to ten minutes per document-summary model call, previously three. The document page shows the number of verified chunks and distinguishes a plugin timeout from an interrupted model request. Each chunk is saved after quotation verification. Retrying with the same model reuses completed chunks. Existing summaries remain readable.


## 0.4.0 · 文档与访谈资料选择

**中文**　在「文档」上传 DOCX、带文字层的 PDF、UTF-8 TXT 或 Markdown（每份最多 15 MB）。上传成功后，DSH 当前模型在后台逐段生成总结。打开文档并点击总结下的引用，可在旁边查看带高亮的原文；PDF 同时显示页码。支持按名称搜索，组合筛选用户命名的家族、内容种类和文件格式。单份文档可修改归档信息，也可导入为访谈记录。历史上传件可手动生成首份总结，旧版标为私阅的资料保留在原访谈准备中。

真人访谈点「引用文件」，通过「选择文件」和「选择已有记录」打开右侧窗口，按名称搜索并多选。选好后点「开始访谈」，模型根据所选资料准备开场。家属版可在访谈结束后的总结页勾选本人发言导出。

PDF 文字提取使用随插件分发的 @hyzyla/pdfium 3.0.0。对应授权文件位于 lib/vendor/pdfium。

**English**　Upload DOCX, text-layer PDF, UTF-8 TXT or Markdown files (up to 15 MB each) in Documents. The configured DSH model summarizes each new upload in the background. Open a summary and select a citation to highlight the exact passage in the adjacent reader. PDF citations include page numbers. Search by filename and combine family, content category and format filters. Open a document to edit its labels or convert it into an interview record. Previously uploaded documents can be analyzed on demand. Legacy private sources retain their restricted preparation view.

For a human interview, select “引用文件” (References). Open either picker to search and select multiple archived documents or records, then start the interview to prepare an opening from the selected sources.

PDF text extraction uses the bundled @hyzyla/pdfium 3.0.0. The associated licenses are in lib/vendor/pdfium.

The narrator can select passages for a family copy after the interview.

装在 [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness)（DSH）里的家族传承访谈工作台。

### 新访谈会记得上一次聊过什么吗？

默认新建访谈时，插件会创建独立记录。即使是同一位受访者，新场次也不会自动载入旧场次的聊天。旧记录保存在本机，可在「记录」中回看。真人访谈会沿用本场问答继续追问，模拟受访者与采访者各有独立会话。不同场次可以使用相同的采访者设定，模拟访谈也可以使用同一套人物语料。

如果希望第二次真人访谈接着上次的内容聊，点「引用文件」，在「选择已有记录」中选中上次访谈，也可以在「选择文件」中补充文档。插件据此准备访前提纲。之后 AI 每次追问会参考本场最近 10 条发言（每条最多取末尾 2,200 个字符）、本场已整理的愿景要点、访前提纲和最多 4 条相关引文。

### What does a new interview remember?

The plugin creates a separate record for each new interview. Even when the same person returns, the plugin does not automatically load their earlier conversations. Past interviews remain available locally under Records (记录). In a human interview, follow-up questions use the conversation within that interview. The interviewer and simulated respondent have separate sessions. Interviews can share interviewer settings, and simulations can draw on the same persona materials.

To build on a previous conversation with a real respondent, select “引用文件” (References) and choose the earlier interview under “选择已有记录”. You can also add documents under “选择文件”. The plugin uses the selected sources to prepare a briefing. For each subsequent question, it supplies the latest 10 messages from the current interview (up to the final 2,200 characters of each), the current interview’s accumulated vision notes, the briefing, and up to four relevant quotations.

## 能力

| 模块 | 现在能做什么 |
|---|---|
| 访谈空间 | 新建真人/模拟访谈；「引用文件」带入文档或过往访谈；固定开场不调模型；逐轮追问；结束；导出 Markdown / JSON |
| 模拟访谈 | 本地虚构人物与 Jobs 历史人物（本地语料检索）；单步或连续 N 轮，可暂停 |
| 语音输入 | DSH 本地 SenseVoice 转写，可手动润色和还原 |
| 文档 | 原件归档、三维度分类、模型总结、句末 `[n]` 出处对照；原文按 Markdown 整理，说话人带彩色标记；记录导入 |
| 记录 | 按场次列表；进行中可一键结束（带确认）；只读回看与导出；每场可下载调试记录（`.debug.jsonl`） |
| 访谈进展 | 与「访前简报」共用可收起的侧栏。进展页显示本场阶段、聚焦、愿景和逐轮小结，点击提问旁的「本轮小结」可直达对应轮次 |
| 设置 | 采访者人设 / 方法文本（只读，产品方维护）；新访谈按当前版本建档，旧访谈保留快照 |
| 说明 | 产品定位、访谈方法与家族传承案例轮播 |

## 真人访谈语音输入

在同一 DSH profile 的「插件管理」启用实验性「语音输入」，在插件详情点「下载并准备」SenseVoice 模型。就绪后，在 Parable 点击「语音输入」并允许麦克风权限。停止录音后，文字会追加到当前草稿。转写由 DSH Host 完成，可点击「润色」调用现有文本模型。模型尚未就绪时，可继续键盘输入。

## 安装

见仓库的 `docs/install.md`（压缩包里是同内容的 `INSTALL.md`）。一句话版本：解压后双击 `install.cmd`（或执行 `dsh plugin --profile desktop add link:<目录>`），重启 DSH。

## 开发

插件是「双面包」：`lib/index.js` 跑在 DSH 的 Node 进程里（HTTP 路由 + 会话），`lib/client.js` 跑在浏览器里（React 页面 + 侧栏图标）。纯 JS、无构建步骤，改完重启 DSH 即可。

```text
lib/index.js      服务端插件：/parable-api/*（配置、访谈、模拟、润色、导出）
lib/interview.js  本场采访者与模拟受访者的会话、逐轮追问和润色
lib/store.js      本地存储（$DSH_HOME/parable，原子写）
lib/corpus.js     Jobs 语料加载与关键词检索
lib/client.js     客户端插件：工作台三页与侧栏图标
prompts/          2.6.10 人设与方法文本，首次运行据此初始化配置
scripts/          install.cmd：装进 DSH profile 的入口
```

打包分发件（zip 内含 `install.cmd` 与 `INSTALL.md`）：

```powershell
powershell -ExecutionPolicy Bypass -File tools\package.ps1
```

独立调试（不装进 DSH profile）：

```powershell
$env:DSH_HOME = '<你的 DSH_HOME>'
dsh --profile <profile> --port 3081 --no-open
```

## 数据与隐私

- 访谈记录与配置：`$DSH_HOME/parable/`（`config.json`、`interviews/*.json`）。
- Jobs 语料：`$DSH_HOME/parable/jobs/0.7.0/`，**不随仓库分发**。
- 插件接口只监听回环；经隧道或反向代理暴露时必须自行加鉴权。
- 模拟回答由模型生成，不代表本人观点。

## 已知限制

- 界面只支持浏览器形态（`dsh web` 与桌面版窗口）。
- 模拟访谈的关键词检索不是语义检索，抽象问题可能命中弱相关段落。
- 长会话里人设可能随轮次漂移，尚未做周期性约束重申。
- 真人和模拟访谈的愿景状态都可在「访谈进展」中查看。

## 路线图

见 [docs/roadmap.md](docs/roadmap.md)。
