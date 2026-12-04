# Parable 产品库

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

引用文件开始访谈时，工作台会优先读取所选文档已完成的总结，逐条核对引文与原文位置。全部文档都可复用时，简报取每份文档的一个要点，首问取自已有主题，启动阶段无需调用模型。选中访谈记录、总结尚未完成或引文不匹配时，页面会显示正在核对的文件和分析块。开始后，完整问答和输入框显示在同一对话区。点击页头的「访前简报」可展开简报，点击出处可查看高亮原文。

When starting an interview with references, the workbench first checks completed document summaries and verifies their citations against the source text. If all selected documents qualify, it assembles one brief point per document and opens with a question based on an existing topic, with no model call during startup. For interview records, unfinished summaries or invalid citations, progress identifies the source and chunk being checked. The conversation shows the full timeline and reply box. Open the collapsible briefing from the interview header to view highlighted source passages.


## 0.5.0 · 回收站（0.7.18 起取消）

在「文档」或「记录」列表点击「删除」，确认后该项移入本页的「回收站」。打开回收站，点击「恢复」，即可用原来的编号再次打开。记录支持导入、真人和模拟访谈，也包括进行中的访谈。删除只作用于选中项；其他记录及旧访谈已保存的引文仍可查阅。回收项会从新访谈的资料选择器中隐藏。

Choose Delete in Documents or Records and confirm to move the item to that page’s recycle bin. Select Restore in the bin to return it with its original ID. This applies to imported records and to active or ended human and simulated interviews. Each item is independent. Existing interviews retain their citations, and the source picker omits recycled items when starting a new interview.


## 0.4.1 · 文档分析重试

工作台 0.4.1 将文档总结的单次模型调用上限从 3 分钟延长到 10 分钟。文档页显示已核对的块数，并分别提示插件超时与模型请求中断。每块通过逐字引文校验后即保存；中断后用同一模型重试会复用已完成的块。已有总结可以继续查看。

Workbench 0.4.1 allows up to ten minutes per document-summary model call, previously three. The document page shows the number of verified chunks and distinguishes a plugin timeout from an interrupted model request. Each chunk is saved after quotation verification. Retrying with the same model reuses completed chunks. Existing summaries remain readable.


家族传承预访谈的产品资产与交付物。**人设、契约、验收记录的唯一来源**放在这里，各交付形态从这里取。

## 仓库结构

```text
parable-product/
├─ docs/                  需求、架构、安装、路线图、验收记录
│  ├─ architecture.md
│  ├─ brand.md            品牌叙事与界面文案落点
│  ├─ install.md
│  ├─ roadmap.md
│  └─ reports/            P1–P5.5 阶段验证记录
├─ packages/
│  └─ dsh-workbench/      DeepSeek Harness 插件（当前唯一交付形态）
│     ├─ lib/             服务端 · 会话 · 存储 · 语料 · 客户端
│     ├─ prompts/         采访者人设与方法（产品资产的代码侧来源）
│     ├─ scripts/         安装到 DSH profile 的小工具
│     └─ package.json     dsh.bundle.patch / dsh.client
├─ domain/                领域模块（愿景上下文、证据校验）—— 从插件与网站抽取的共享实现
└─ evals/                 真实模型验收脚本与结果
```

## 现在能做什么

装在 DSH 里的访谈工作台：真人/模拟访谈、本地语音输入与手动润色、记录与导出、采访者设置（只读查看）。

记录页支持文件夹分组与筛选，每份纪要可生成三档总结（整体梳理 / 受访者要点 / 采访者复盘）；文档页可将归档纪要导入为访谈记录。

详见 [packages/dsh-workbench/README.md](packages/dsh-workbench/README.md)。

## 安装

见 [docs/install.md](docs/install.md)。

## 边界

- **Jobs 语料随包入库**：`packages/dsh-workbench/jobs/0.7.0/` 只包含插件实际读取的部分（manifest、人物卡、系统提示词、27 个 knowledge 文件，约 180 KB）；`raw/` 与 `local-books/` 全文库（约 6 MB）不入库，需要时放本机 `$DSH_HOME/parable/jobs/`。
- **访谈数据不入库**：`$DSH_HOME/parable/`（config 与 interviews）。
- 部署产物、DSH 运行底座副本不入库。
- 网站（vinext / Workers）目前仍在原仓库，待 domain 抽取后再决定是否迁入。

> 语料含大量原文摘录，仓库请保持 **Private**。

## 路线

**中文**　在「文档」上传 DOCX、带文字层的 PDF、UTF-8 TXT 或 Markdown（每份最多 15 MB）。上传成功后，DSH 当前模型在后台逐段生成总结。打开文档并点击总结下的引用，可在旁边查看带高亮的原文；PDF 同时显示页码。支持按名称搜索，组合筛选用户命名的家族、内容种类和文件格式。单份文档可修改归档信息，也可导入为访谈记录。历史上传件可手动生成首份总结，旧版标为私阅的资料保留在原访谈准备中。

真人访谈点「引用文件」，通过「选择文件」和「选择已有记录」打开右侧窗口，按名称搜索并多选。选好后点「开始访谈」，模型根据所选资料准备开场。 [使用与配置](packages/dsh-workbench/README.md)

**English**　Upload DOCX, text-layer PDF, UTF-8 TXT or Markdown files (up to 15 MB each) in Documents. The configured DSH model summarizes each new upload in the background. Open a summary and select a citation to highlight the exact passage in the adjacent reader. PDF citations include page numbers. Search by filename and combine family, content category and format filters. Open a document to edit its labels or convert it into an interview record. Previously uploaded documents can be analyzed on demand. Legacy private sources retain their restricted preparation view.

For a human interview, select “引用文件” (References). Open either picker to search and select multiple archived documents or records, then start the interview to prepare an opening from the selected sources. [Usage and setup](packages/dsh-workbench/README.md)

见 [docs/roadmap.md](docs/roadmap.md)。下一步是 P5 愿景上下文：先把 `applyVisionDelta` / `validateVisionState` 抽到 `domain/vision.js`，插件与网站共同引用。
