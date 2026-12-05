window.__ModuleLoader__.load({ id: '@parable/dsh-workbench', factory: (require) => {
var module = { exports: {} }; var exports = module.exports;

const React = require('react')
const h = React.createElement
const { useCallback, useEffect, useMemo, useRef, useState } = React

/* 弹层挂到 body：插件页面容器的入场动画会形成包含块，就地渲染的 fixed 遮罩会被关在内容区里，
 * 盖不住页头、导航和页脚。宿主没有 react-dom 时退回就地渲染。 */
let createPortal = null
try { createPortal = require('react-dom').createPortal ?? null } catch { /* 老宿主没有 react-dom */ }

/** 与 package.json / lib/index.js 保持一致；用于发现“页面新、服务端旧”。 */
const CLIENT_VERSION = '0.8.0'

/* ------------------------------------------------------------------ *
 * 设计令牌
 * ------------------------------------------------------------------ */

// 承序工作区的配色与排版，保持插件可独立安装。
const T = {
  paper: '#f1f2f3',
  paperDeep: '#eceef0',
  card: '#ffffff',
  ink: '#1b1d21',
  inkSoft: '#4a4f57',
  muted: '#5f656e',
  faint: '#6e747d',
  line: '#dee1e5',
  lineSoft: '#e9ebee',
  accent: '#7d303b',
  accentDeep: '#5e2029',
  accentMist: '#faf1f2',
  accentWash: '#f3e0e3',
  night: '#1a1918',
  controlRadius: 8,
  cardRadius: 12,
  tagRadius: 4,
  green: '#2f6b4f',
  red: '#9e3b22',
  brand: '"Songti SC", "Noto Serif CJK SC", "STSong", Georgia, serif',
  sans: '"PingFang SC", "Microsoft YaHei", system-ui, -apple-system, sans-serif',
  mono: 'ui-monospace, SFMono-Regular, "SF Mono", Menlo, Consolas, monospace',
}

/* ------------------------------------------------------------------ *
 * 样式：只在首次加载时注入一次
 * ------------------------------------------------------------------ */

const CSS = `
.pw-root * { box-sizing: border-box; }
.pw-root :is(button,a,summary):focus-visible { outline:2px solid ${T.accent}; outline-offset:2px; }
.pw-scroll::-webkit-scrollbar { width: 10px; height: 10px; }
.pw-scroll::-webkit-scrollbar-thumb { background: #8b9199; border-radius: 8px; border: 3px solid transparent; background-clip: content-box; }
.pw-scroll::-webkit-scrollbar-thumb:hover { background: #8b9199; background-clip: content-box; }
@keyframes pwFade { from { opacity: 0; transform: translateY(6px); } to { opacity: 1; transform: none; } }
@keyframes pwPulse { 0%,100% { opacity: .35; } 50% { opacity: 1; } }
@keyframes pwSpin { to { transform: rotate(360deg); } }
.pw-fade { animation: pwFade .42s cubic-bezier(.22,1,.36,1) both; }
@keyframes pwFadeSoft { from { opacity: 0; } to { opacity: 1; } }
.pw-fade-soft { animation: pwFadeSoft .22s ease both; }
.pw-reveal {
  display: grid; grid-template-rows: 0fr; opacity: 0;
  transition: grid-template-rows .36s cubic-bezier(.22, 1, .36, 1), opacity .24s ease;
}
.pw-reveal.is-open { grid-template-rows: 1fr; opacity: 1; }
.pw-reveal > * { overflow: hidden; min-height: 0; }
.pw-reveal:not(.is-open) > * { pointer-events: none; }
.pw-card { transition: box-shadow .28s ease, border-color .28s ease, background .28s ease, transform .25s ease; }
.pw-card:hover { border-color: #bc858f; box-shadow: 0 10px 30px -18px rgba(27,29,33,.45); }
.pw-row { transition: background .18s ease, border-color .18s ease, box-shadow .18s ease; }
.pw-row:hover { background: #f7f8f9; border-color: #dee1e5; box-shadow: inset 3px 0 0 #bc858f; }
.pw-btn { transition: background .18s ease, border-color .18s ease, color .18s ease, opacity .18s ease, transform .12s ease, box-shadow .18s ease; }
.pw-btn:hover:not(:disabled) { transform: translateY(-1px); }
.pw-btn:active:not(:disabled) { transform: translateY(0); }
.pw-btn:disabled { opacity: .5; cursor: not-allowed; }
.pw-link { text-decoration: none; }
.pw-link:hover { color: #7d303b !important; }
.pw-materials { border: 1px solid #dee1e5; background: #ffffff; border-radius: 12px; padding: 16px; display: grid; gap: 12px; min-width: 0; margin: 12px 0; max-height: 60vh; overflow: auto; }
.pw-tools { display: flex; flex-wrap: wrap; align-items:center; gap:8px; }
.pw-materials select,.pw-tools select,.pw-materials textarea,.pw-materials input:not([type=checkbox]) { padding:7px; max-width:100%; border:1px solid #dee1e5; border-radius:6px; color:#1b1d21; background:#FFF; }
.pw-field,.pw-prep-review { display:grid; gap:8px; }
.pw-excerpt { white-space:pre-wrap; overflow-wrap:anywhere; max-height:12rem; overflow:auto; }
.pw-textarea { resize: vertical; }
.pw-textarea:focus, .pw-input:focus { outline: none; border-color: #bc858f; box-shadow: 0 0 0 3px rgba(125,48,59,.13); }
.pw-dot { animation: pwPulse 1.6s ease-in-out infinite; }
.pw-spin { animation: pwSpin .9s linear infinite; }
.pw-end-chip {
  display: inline-grid; grid-template-areas: "label"; align-items: center; justify-items: center;
  cursor: pointer;
  font-family: ${T.sans};
  font-size: 12.5px; letter-spacing: .02em; padding: 5px 12px; border-radius: 999px; line-height: 1.4;
  border: 1px solid #cbe0d4; background: #e7f0ea; color: #2f6b4f;
  transition: background .24s ease, border-color .24s ease, color .24s ease;
}
.pw-end-chip > span {
  grid-area: label; line-height: 1.4; white-space: nowrap;
  transition: opacity .18s ease;
}
.pw-end-chip .pw-end-chip-hover { opacity: 0; }
.pw-end-chip:hover { background: #f7eff1; border-color: #efd5cf; color: #9e3b22; }
.pw-end-chip:hover .pw-end-chip-idle { opacity: 0; }
.pw-end-chip:hover .pw-end-chip-hover { opacity: 1; }
.pw-overlay {
  position: fixed; inset: 0; z-index: 1000; display: flex; align-items: center; justify-content: center;
  background: rgba(27, 29, 33, .32); backdrop-filter: blur(2px);
  animation: pwOverlayIn .2s ease both;
}
.pw-dialog {
  width: min(420px, calc(100vw - 48px)); background: #ffffff; border: 1px solid #dee1e5;
  border-radius: 16px; padding: 24px 24px 20px; box-shadow: 0 30px 60px -30px rgba(27, 29, 33, .5);
  animation: pwDialogIn .26s cubic-bezier(.22, 1, .36, 1) both;
}
@keyframes pwOverlayIn { from { opacity: 0; } to { opacity: 1; } }
@keyframes pwDialogIn { from { opacity: 0; transform: translateY(8px) scale(.985); } to { opacity: 1; transform: none; } }

/* 遮罩挂在 body 上，不在 .pw-root 里，字体、盒模型和焦点圈要单独补一份。 */
.pw-overlay, .pw-source-overlay { font-family: ${T.sans}; color: ${T.ink}; }
.pw-overlay *, .pw-source-overlay * { box-sizing: border-box; }
.pw-overlay :is(button,a,summary):focus-visible, .pw-source-overlay :is(button,a,summary):focus-visible {
  outline: 2px solid ${T.accent}; outline-offset: 2px;
}

/* ---- 装饰层 ---- */
.pw-root {
  position: relative;
  background-color: ${T.paper};
}
.pw-topline {
  height: 3px; width: 100%;
  background: linear-gradient(90deg, transparent, #e3bcc3 18%, #7d303b 50%, #e3bcc3 82%, transparent);
  opacity: .55;
}
.pw-wall {
  position: absolute; left: 0; right: 0; top: 0; height: 420px; overflow: hidden; pointer-events: none; z-index: 0;
  opacity: 1; transition: opacity .25s ease;
}
.pw-wall.is-off { opacity: 0; }
.pw-wall-img {
  position: absolute; inset: -16px;
  background: url('/parable-api/assets/mural.jpg') 46% 38% / cover no-repeat;
  filter: grayscale(1);
  opacity: .13;
}
.pw-wall-fade {
  position: absolute; inset: 0;
  background: linear-gradient(180deg,
    rgba(241, 242, 243, 0) 0px,
    rgba(241, 242, 243, 0) 100px,
    rgba(241, 242, 243, .12) 132px,
    rgba(241, 242, 243, .34) 162px,
    rgba(241, 242, 243, .62) 196px,
    rgba(241, 242, 243, .80) 226px,
    rgba(241, 242, 243, .90) 262px,
    rgba(241, 242, 243, .955) 300px,
    rgba(241, 242, 243, .99) 340px,
    #f1f2f3 364px);
}
.pw-root > header { position: relative; z-index: 3; }
.pw-root > nav, .pw-root > .pw-topline { position: relative; z-index: 1; }
/* ---- 封面图说明 ---- */
.pw-note { position: relative; display: inline-flex; }
.pw-note-btn {
  width: 24px; height: 24px; padding: 0; border-radius: 50%; cursor: pointer;
  display: inline-flex; align-items: center; justify-content: center;
  background: rgba(255, 255, 255, .26); border: 1px solid rgba(255, 255, 255, .48); color: #4a4f57;
  font-family: ${T.sans}; font-size: 12.5px; line-height: 1;
  backdrop-filter: blur(10px); -webkit-backdrop-filter: blur(10px);
  box-shadow: 0 2px 10px -6px rgba(27, 29, 33, .4);
  transition: opacity .3s ease .1s, background .2s ease, border-color .2s ease, color .2s ease;
}
.pw-note-btn:hover, .pw-note-btn:focus-visible {
  background: rgba(255, 255, 255, .5); border-color: rgba(255, 255, 255, .8); color: #4a4f57; outline: none;
}
.pw-note.is-open .pw-note-btn {
  opacity: 0; pointer-events: none;
  transition: opacity .12s ease, background .2s ease, border-color .2s ease, color .2s ease;
}
.pw-note-card {
  position: absolute; top: -26px; right: -10px; z-index: 20;
  width: min(430px, calc(100vw - 96px));
  padding: 18px 26px 16px;
  isolation: isolate;
  background: none;
  border: none; border-radius: 0; box-shadow: none;
  transform-origin: top right;
  will-change: opacity, transform;
  opacity: 0; visibility: hidden; transform: scale(.965) translate3d(0, -8px, 0); pointer-events: none;
  transition:
    opacity .18s ease,
    transform .22s cubic-bezier(.32, 0, .67, 0),
    visibility 0s linear .22s;
}
.pw-note-card::before {
  content: ''; position: absolute; inset: -80px; z-index: -1; pointer-events: none;
  background: radial-gradient(52% 58% at 62% 40%,
    rgba(241, 242, 243, .58) 0%,
    rgba(241, 242, 243, .34) 42%,
    rgba(241, 242, 243, .12) 66%,
    rgba(241, 242, 243, 0) 86%);
}
.pw-note.is-open .pw-note-card {
  opacity: 1; visibility: visible; transform: none; pointer-events: auto;
  transition:
    opacity .28s cubic-bezier(.22, 1, .36, 1),
    transform .44s cubic-bezier(.16, 1, .3, 1),
    visibility 0s linear;
}
.pw-note-card > * {
  opacity: 0; transform: translate3d(0, 7px, 0);
  transition: opacity .14s ease, transform .16s cubic-bezier(.32, 0, .67, 0);
}
.pw-note.is-open .pw-note-card > * {
  opacity: 1; transform: none;
  transition: opacity .32s cubic-bezier(.22, 1, .36, 1), transform .44s cubic-bezier(.16, 1, .3, 1);
}
.pw-note.is-open .pw-note-card > *:nth-child(1) { transition-delay: .04s; }
.pw-note.is-open .pw-note-card > *:nth-child(2) { transition-delay: .07s; }
.pw-note.is-open .pw-note-card > *:nth-child(3) { transition-delay: .1s; }
.pw-note.is-open .pw-note-card > *:nth-child(4) { transition-delay: .13s; }
.pw-note-title {
  font-family: ${T.sans};
  font-size: 13px; font-weight: 600; letter-spacing: .14em; color: #1b1d21; margin-bottom: 10px;
  text-shadow: 0 0 2px rgba(241, 242, 243, .95), 0 0 9px rgba(241, 242, 243, .8);
}
.pw-note-body {
  font-family: ${T.sans};
  font-size: 12.2px; font-weight: 400; line-height: 1.95; color: #1b1d21; margin: 0 0 8px;
  letter-spacing: .01em;
  text-shadow: 0 0 2px rgba(241, 242, 243, .95), 0 0 9px rgba(241, 242, 243, .78);
}
.pw-note-foot {
  font-family: ${T.sans};
  font-size: 9px; letter-spacing: .14em; color: rgba(74, 79, 87, .8);
  margin-top: 10px; padding-top: 8px; border-top: 1px solid rgba(241, 242, 243, .45);
  text-shadow: 0 0 2px rgba(241, 242, 243, .95), 0 0 9px rgba(241, 242, 243, .75);
}
.pw-rule { display: flex; align-items: center; gap: 12px; }
.pw-rule::before, .pw-rule::after {
  content: ''; flex: 1; height: 1px;
  background: linear-gradient(90deg, transparent, #dee1e5, transparent);
}
/* 三条分寸是并排的三列，装饰线会抢走描述文字的宽度，这里只保留文字。 */
.pw-rules .pw-rule { display: block; }
.pw-rules .pw-rule::before, .pw-rules .pw-rule::after { display: none; }
.pw-rule-num { flex: 0 0 auto; }
.pw-rule-mark { color: #bc858f; font-size: 9px; letter-spacing: .3em; transform: translateY(-1px); }
.pw-frame {
  box-shadow: inset 0 0 0 4px #ffffff, inset 0 0 0 5px #eceef0;
}
.pw-seal {
  width: 76px; height: 76px; border-radius: 50%;
  border: 1px solid rgba(125, 48, 59, .45);
  box-shadow: inset 0 0 0 3px #fafafb, inset 0 0 0 4px rgba(125, 48, 59, .35);
  display: flex; align-items: center; justify-content: center;
  font-family: ${T.sans};
  color: rgba(125, 48, 59, .62); font-size: 26px; letter-spacing: .08em;
  transform: rotate(-6deg); user-select: none;
}
.pw-caret { display:inline-block; width:2px; height:1em; margin-left:2px; vertical-align:text-bottom; background:currentColor; animation:pwPulse 1s infinite; }
.pw-thread { position: absolute; left: 16px; top: 10px; bottom: 0; width: 1px;
  background: linear-gradient(180deg, #dee1e5, #dee1e5 70%, transparent); }
.pw-thread-top { position: absolute; left: 12px; top: 2px; width: 9px; height: 9px;
  border: 1px solid #e3bcc3; transform: rotate(45deg); background: #f1f2f3; }
.pw-node { position: absolute; left: 13px; width: 7px; height: 7px; transform: rotate(45deg);
  border: 1px solid #8b9199; background: #f7f8f9; }
.pw-docs { width:100%; max-width:1160px; margin:0 auto; color:#4a4f57; font-family:${T.sans} }
/* 各页共用同一套页头：小标 + 标题左对齐，右侧动作，下方分割线与访谈记录页同款。 */
.pw-page-head { display:flex; align-items:flex-end; justify-content:space-between; gap:16px; flex-wrap:wrap; margin-bottom:6px }
.pw-page-eyebrow { font-family:${T.sans}; font-size:10px; letter-spacing:.3em; color:${T.accent}; text-transform:uppercase; margin-bottom:8px }
.pw-page-name { font-family:${T.sans}; font-size:26px; font-weight:600; margin:0; color:${T.ink}; letter-spacing:.02em; overflow-wrap:anywhere }
.pw-page-head.is-compact .pw-page-name { font-size:22px; line-height:1.45 }
.pw-page-actions { display:flex; align-items:center; justify-content:flex-end; gap:12px; flex-wrap:wrap }
.pw-page-meta { font-family:${T.sans}; font-size:12px; color:${T.faint}; letter-spacing:.06em }
.pw-doc-filters,.pw-doc-row,.pw-prep-picks .pw-tools { display:flex; gap:14px; align-items:center; flex-wrap:wrap }
.pw-doc-panel h3,.pw-source-picker h3 { font-family: ${T.sans}; margin:6px 0 12px; overflow-wrap:anywhere }
.pw-doc-hint,.pw-doc-row span,.pw-doc-row small,.pw-doc-panel small,.pw-pick-list small { color:#5f656e; font-size:13px; line-height:1.7 }
.pw-doc-filters { align-items:end; padding:15px 0 22px }
.pw-doc-field { display:grid; gap:5px; color:#5f656e; font-size:13px; min-width:120px }
.pw-doc-field input,.pw-doc-field select,.pw-source-picker input[type=search] { font-family:${T.sans}; font-size:13px; padding:9px 12px; background:#ffffff; color:#4a4f57; border:1px solid #dee1e5; border-radius:8px }
.pw-doc-item { display:flex; gap:12px; align-items:center; background:#ffffff; border-bottom:1px solid #dee1e5; padding-right:12px }
.pw-doc-item .pw-doc-row { flex:1; min-width:0; border-bottom:0 }
.pw-doc-list { border-top:1px solid #dee1e5 }
.pw-doc-row { background:#ffffff; border:0; border-bottom:1px solid #dee1e5; color:inherit; width:100%; padding:16px; text-align:left; cursor:pointer }
.pw-doc-row:hover,.pw-pick-list label:hover { background:#f7f8f9 }
.pw-doc-row strong { flex:1; min-width:150px; overflow-wrap:anywhere; font-family:${T.sans}; font-size:14px; font-weight:400; color:${T.inkSoft} }
.pw-doc-row small { min-width:5em; text-align:end; font-size:12px }
.pw-doc-spread { display:grid; grid-template-columns:minmax(0,1fr) minmax(0,1fr); gap:20px; align-items:start }
.pw-doc-panel,.pw-source-picker { background:#ffffff; border:1px solid #dee1e5; border-radius:14px; padding:20px; overflow-wrap:anywhere }
.pw-doc-panel article { border-top:1px solid #e9ebee; padding:10px 0; line-height:1.8 }
.pw-doc-panel article h4 { margin:4px 0 }
.pw-doc-panel article p { margin:4px 0 8px; white-space:pre-wrap }
.pw-doc-panel { max-height:65vh; overflow:auto }
.pw-doc-panel:last-child { display:flex; flex-direction:column }
/* 原文按连续正文排：段号不再单独占行，段与段之间用留白分隔。 */
.pw-source-pane { overflow:auto; min-height:4em; font-family:${T.sans}; font-size:14.5px; line-height:1.95; color:${T.inkSoft}; white-space:pre-wrap }
.pw-source-pane p { margin:0 0 1.05em }
.pw-source-pane p:last-child { margin-bottom:0 }
/* .md 原文按 Markdown 排：标题比正文大一级，引用、列表、代码各自成形。 */
.pw-source-pane h4,.pw-source-pane h5,.pw-source-pane h6 { font-family:${T.sans}; color:${T.ink}; font-weight:600; margin:1.15em 0 .45em; line-height:1.6; letter-spacing:.01em }
.pw-source-pane h4 { font-size:19px }
.pw-source-pane h5 { font-size:16.5px }
.pw-source-pane h6 { font-size:15px }
.pw-source-pane > :first-child { margin-top:0 }
.pw-source-pane blockquote { margin:0 0 1em; padding:2px 0 2px 12px; border-left:2px solid #e3bcc3; color:#5f656e }
.pw-source-pane ul,.pw-source-pane ol { margin:0 0 1em; padding-left:1.5em }
.pw-source-pane li { margin:.15em 0 }
.pw-source-pane pre { margin:0 0 1em; padding:10px 12px; background:#f7f8f9; border:1px solid #e9ebee; border-radius:8px; font-family:${T.mono}; font-size:12.5px; line-height:1.75; white-space:pre-wrap; overflow:auto }
.pw-source-pane code { font-family:${T.mono}; font-size:.9em; background:#f3f4f5; border-radius:4px; padding:1px 4px }
.pw-source-pane pre code { background:none; padding:0 }
.pw-source-pane hr { border:0; border-top:1px solid ${T.line}; margin:1.3em 0 }
.pw-source-pane strong { font-weight:600; color:${T.ink} }
.pw-source-pane a { color:${T.accent}; text-decoration:underline }
.pw-source-pane mark { background:${T.accentWash}; color:${T.accentDeep}; border-radius:2px; padding:0 1px }
/* PDF 原页面：页面图按栏宽缩放，高亮按归一化坐标叠在图上。 */
.pw-pdf { flex:1 1 auto; min-height:0; overflow:auto; padding:2px 2px 8px; background:#f2f3f4; border:1px solid #eceef0; border-radius:8px }
.pw-pdf-frame { position:relative; display:block }
.pw-pdf-frame img { display:block; width:100%; height:auto; background:#ffffff; border-radius:4px; box-shadow:0 1px 4px rgba(27,29,33,.14) }
.pw-pdf-hit { position:absolute; background:rgba(227,188,195,.45); outline:1px solid #d79aa4; border-radius:2px; pointer-events:none }
.pw-page-nav { padding:2px 0 8px }
/* 一条引文覆盖连续多段时，被覆盖的段落统一加浅底和左侧细线。 */
.pw-source-pane .is-cited { background:rgba(125,48,59,.045); box-shadow:inset 2px 0 0 #e9c9ce }
/* 说话人胶囊：浅底、同色描边、深色字，按出场顺序取 5 色之一。 */
.pw-speaker { display:inline-flex; align-items:center; justify-content:center; margin-right:8px; padding:0 8px; border:1px solid; border-radius:999px; font-family:${T.sans}; font-size:11.5px; line-height:1.75; letter-spacing:.02em; white-space:nowrap; vertical-align:1px }
.pw-source-ref { font-family:${T.sans}; font-size:10.5px; color:${T.accent}; vertical-align:super; margin-left:1px; letter-spacing:.02em }
.pw-ref { font-family:${T.sans}; font-size:10.5px; line-height:1; vertical-align:super; margin-left:1px; padding:0 2px; border:0; background:none; color:${T.accentDeep}; cursor:pointer; letter-spacing:.02em }
.pw-ref:hover { text-decoration:underline }
.pw-ref[aria-pressed=true] { background:${T.accentWash}; border-radius:3px }
.pw-legacy { display:flex; align-items:center; gap:10px; flex-wrap:wrap; padding:8px 0 2px; border-bottom:1px solid ${T.lineSoft}; margin-bottom:8px }
.pw-legacy p { margin:0; color:#5f656e; font-size:12.5px; line-height:1.7 }
/* 总结面板标题行：标题左，重新分析在右，不再挤在内容里。 */
.pw-doc-panel-head { display:flex; align-items:baseline; justify-content:space-between; gap:12px }
.pw-doc-panel-head h3 { margin:6px 0 12px }
.pw-doc-panel-head .pw-btn { flex:0 0 auto }
.pw-pick-list small { display:block }
.pw-doc-error { white-space:pre-line; color:#9e3b22 }
.pw-prep-picks { margin-top:16px }
/* 已选资料一行一项：长文件名在行内折行，不再用顿号拼成一整段。 */
.pw-prep-list { list-style:none; margin:4px 0 0; padding:0 }
.pw-prep-list li { display:flex; align-items:center; gap:10px; padding:7px 0; border-top:1px solid ${T.lineSoft} }
.pw-prep-list li:first-child { border-top:0 }
.pw-prep-name { flex:1 1 auto; min-width:0; font-family:${T.sans}; font-size:13px; line-height:1.7; color:#5f656e; overflow-wrap:anywhere }
.pw-prep-remove { flex:0 0 auto; width:24px; height:24px; padding:0; display:inline-flex; align-items:center; justify-content:center; border:1px solid transparent; border-radius:50%; background:none; color:${T.faint}; font-size:12px; line-height:1; cursor:pointer }
.pw-prep-remove:hover { border-color:${T.line}; background:${T.accentMist}; color:${T.accentDeep} }
.pw-source-overlay { position:fixed; inset:0; z-index:1000; display:flex; justify-content:flex-end; align-items:center; padding:16px; background:#18233735 }
.pw-source-picker { width:min(360px,100%); max-height:80vh; display:flex; flex-direction:column; gap:12px; box-shadow:0 12px 40px #26324633; animation:pw-slide-in .16s ease-out }
@keyframes pw-slide-in { from { transform:translateX(30px); opacity:0 } }
.pw-pick-list { overflow:auto; max-height:50vh }
.pw-pick-list label { display:flex; align-items:center; gap:10px; padding:10px 4px; border-bottom:1px solid #e9ebee; cursor:pointer }
@media(max-width:800px) { .pw-doc-spread { grid-template-columns:1fr } .pw-doc-field { min-width:0 } }

.pw-session { display:flex; flex-direction:column; flex:1; width:100%; min-width:0; min-height:0; container:session / inline-size }
.pw-session-body { flex:1 1 0; min-height:0; overflow:auto; overscroll-behavior:contain; container:interview-body / size }
.pw-session-grid { position:relative; display:grid; align-items:start; gap:20px; grid-template-columns:minmax(0,1fr) }
.pw-session-grid.has-sidebar { grid-template-columns:minmax(0,1fr) clamp(280px,29cqw,380px) }
.pw-session-main { min-width:0 }
.pw-session-history { position:relative; padding:10px 6px 12px }
.pw-session-aside { position:sticky; top:8px; display:flex; flex-direction:column; min-width:0; max-height:calc(100cqh - 16px); margin-top:12px; background:${T.card}; border:1px solid ${T.line}; border-radius:${T.cardRadius}px; overflow-wrap:anywhere; overflow:hidden }
.pw-session-aside[hidden] { display:none }
.pw-session-aside:focus-visible { outline:2px solid #7d303b; outline-offset:-2px }
.pw-sidebar-head { display:flex; align-items:center; justify-content:space-between; flex-wrap:wrap; gap:6px; padding:9px 11px; border-bottom:1px solid ${T.line} }
.pw-sidebar-tabs { display:flex; flex-wrap:wrap; gap:4px }
.pw-sidebar-tab { border:0; border-radius:7px; padding:7px 8px; background:transparent; color:${T.inkSoft}; cursor:pointer; font:inherit; font-size:13px; white-space:nowrap }
.pw-sidebar-tab[aria-selected=true] { background:${T.accentMist}; color:#5e2029; font-weight:600 }
.pw-sidebar-page { min-height:0; overflow:auto; padding:12px 14px; overscroll-behavior:contain }
.pw-round-summary { margin-left:48px; margin-top:-15px; margin-bottom:18px }
.pw-progress-round { display:flex; flex-direction:column; gap:8px; margin-top:16px; scroll-margin-block-start:7px }
.pw-round-select { display:flex; flex-wrap:wrap; align-items:center; justify-content:space-between; gap:6px; font-size:13px }
.pw-round-select select { max-width:100%; color:${T.inkSoft}; background:${T.card}; border:1px solid ${T.line}; border-radius:7px; padding:4px 6px }
.pw-session-aside h3,.pw-session-aside h4 { margin:0 0 10px; color:#4a4f57 }
.pw-session-aside h3 { font-family: ${T.sans}; font-size:19px }
.pw-brief-points { margin:0; padding:0; list-style:none }
.pw-brief-points li + li,.pw-evidence { border-top:1px solid #dee1e5; margin-top:12px; padding-top:12px }
.pw-brief-points p,.pw-evidence-point p,.pw-passage p { margin:4px 0; font-size:14px; line-height:1.75 }
.pw-cite-link { color:#7d303b; background:transparent; border:0; text-align:left; cursor:pointer; text-decoration:underline; text-underline-offset:3px; padding:4px 0; overflow-wrap:anywhere }
.pw-passage { background:#ffffff; border:1px solid #dee1e5; border-radius:8px; padding:10px; margin:6px 0 }
.pw-passage-head { display:flex; align-items:center; justify-content:space-between; gap:8px }
.pw-passage small { display:block; color:#5f656e }
.pw-passage mark { background:${T.accentWash}; color:${T.accentDeep} }
.pw-evidence summary { cursor:pointer; padding:7px 0; color:#4a4f57 }
.pw-session-head { flex:none; flex-wrap:wrap; padding-block-start:clamp(12px,3vh,26px) }
.pw-session-head > div { flex-wrap:wrap; min-width:0 }
.pw-session-dock { flex:none; max-height:45%; overflow:auto; border-top:1px solid ${T.line}; padding-block:8px 4px }
.pw-session-dock.is-resizable { max-height:none; display:flex; flex-direction:column; padding-top:0 }
.pw-dock-handle { flex:none; display:grid; place-items:center; height:15px; cursor:row-resize; touch-action:none; user-select:none }
.pw-dock-handle::before { content:''; width:46px; height:4px; border-radius:4px; background:#8b9199 }
.pw-dock-handle:hover::before,.pw-dock-handle:focus-visible::before { background:${T.accent} }
.pw-dock-handle:focus-visible { outline:2px solid ${T.accent}; outline-offset:-2px }
.pw-answer-pane { display:flex; flex-direction:column; flex:1; min-height:0; overflow:auto; gap:5px }
.pw-answer-bar { display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:5px 12px; flex:none }
.pw-answer-pane .pw-answer-text { flex:1; min-height:34px; resize:none }
.pw-answer-actions { display:flex; align-items:center; justify-content:space-between; flex:none; gap:8px }
@container session (max-width:850px) {
 .pw-session-grid.has-sidebar { grid-template-columns:minmax(0,1fr) }
 .pw-session-grid.has-sidebar > :is(.pw-session-main,.pw-session-aside) { grid-area:1 / 1 }
 .pw-session-aside { z-index:8; justify-self:end; width:min(100%,360px); box-shadow:0 8px 26px #2D241D33 }
}

.pw-nav-tab { display:flex; align-items:center; justify-content:center; min-height:42px; padding:8px 18px; line-height:1.35; text-align:center; white-space:nowrap; }
.pw-nav-label { position:relative; display:inline-flex; align-items:center; gap:9px; }
.pw-nav-dot { position:absolute; inset-inline-end:calc(100% + 7px); top:50%; width:5px; height:5px; transform:translateY(-50%) rotate(45deg); background:#bc858f; }
.pw-colophon { display: flex; align-items: center; justify-content: center; gap: 12px;
  padding: 20px 44px 22px; color: #6e747d; font-family: ${T.sans};
  font-size: 10.5px; letter-spacing: .22em; text-transform: uppercase; }
.pw-main { position:relative; isolation:isolate; flex:1; min-height:0; overflow-y:auto; padding:34px 44px 14px; display:flex; flex-direction:column }
.pw-conversation-page > :is(.pw-topline,header,nav,.pw-colophon) { flex-shrink:0 }
.pw-conversation-page > .pw-main { overflow:hidden; padding-block:0 }
.pw-conversation-page > .pw-colophon { padding-block:7px 9px }
@media (max-height:540px) {
 .pw-conversation-page > header { padding-top:12px !important }
 .pw-conversation-page > nav { padding-top:9px !important; margin-top:10px !important }
}
.pw-voice-choice { padding:9px 12px; max-width:350px; border:1px solid #dee1e5; border-radius:10px; background:#ffffff; }
.pw-voice-choice small[role=status] { order:-1; flex-basis:100%; line-height:1.55; }
.pw-start-actions { display:flex; align-items:center; justify-content:space-between; flex-wrap:wrap; gap:10px 16px; margin-top:16px; }
.pw-landing-grid { display: grid; grid-template-columns: minmax(0, 1fr) 360px; gap: 56px; align-items: stretch; }
.pw-settings-grid { display: grid; grid-template-columns: minmax(0, 3fr) minmax(0, 2fr); gap: 32px; align-items: start; }
@media (max-width: 1000px) {
  .pw-landing-grid, .pw-settings-grid { grid-template-columns: minmax(0, 1fr); gap: 28px; }
}
.pw-main::before {
  content: '一生有所悟　故事传后人';
  position: absolute; right: 10px; top: 26px; z-index: -1;
  writing-mode: vertical-rl; text-orientation: upright; white-space: nowrap;
  font-family: ${T.sans};
  font-size: 15px; letter-spacing: .46em;
  color: rgba(27, 29, 33, .06);
  pointer-events: none; user-select: none;
}
.pw-card-deco { position: relative; overflow: hidden; }
.pw-card-deco::before {
  content: ''; position: absolute; inset: 0; pointer-events: none;
  background:
    linear-gradient(135deg, rgba(125, 48, 59, .07), transparent 38%),
    radial-gradient(240px 120px at 100% 0%, rgba(125, 48, 59, .07), transparent 70%);
}
@media (prefers-reduced-motion: reduce) {
  .pw-fade, .pw-dot, .pw-spin { animation: none !important; }
  .pw-card, .pw-btn, .pw-row { transition: none !important; }
}

/* ---- 说明页 ---- */
.pw-about { width: 100%; max-width: 1000px; margin: 0 auto; display: flex; flex-direction: column; }
.pw-about-sec + .pw-about-sec { margin-top: 84px; }
.pw-about-sec.pw-cases-section { min-width: 0; margin-top: 36px; }
.pw-cases-heading { margin-bottom: 14px; }
.pw-cases-heading h3 { margin: 0 0 5px; font-family: ${T.sans}; font-size: 23px; font-weight: 600; color: ${T.ink}; }
.pw-cases-heading p { margin: 0; color: ${T.muted}; font-size: 13px; line-height: 1.8; }
.pw-cases-list {
  display: flex; align-items: stretch; gap: 12px; margin: 0; padding: 2px 1px 12px; list-style: none;
  overflow-x: auto; overscroll-behavior-x: contain; scrollbar-width: none;
}
.pw-cases-list::-webkit-scrollbar { display: none; }
.pw-cases-list:focus-visible { outline: 2px solid ${T.accent}; outline-offset: 2px; }
.pw-case-item { flex: 0 0 min(82%, 270px); min-width: 0; display: flex; }
.pw-case {
  box-sizing: border-box; flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 7px;
  padding: 14px 15px 12px; background: ${T.card}; border: 1px solid ${T.line}; border-radius: 12px;
  text-decoration: none; color: inherit;
  transition: border-color .16s ease, box-shadow .16s ease;
}
.pw-case:hover { border-color: ${T.accent}; box-shadow: 0 10px 24px -18px rgba(125, 48, 59, .55); }
.pw-case:focus-visible { outline: 2px solid ${T.accent}; outline-offset: 2px; }
.pw-case-head { display: flex; justify-content: space-between; align-items: baseline; gap: 8px; }
.pw-case-head h4 { margin: 0; color: ${T.ink}; font: 600 17px/1.45 ${T.sans}; }
.pw-case-years { color: ${T.accent}; font: 12px/1.5 ${T.sans}; white-space: nowrap; }
.pw-case-kind, .pw-case-result { color: ${T.muted}; font-size: 12px; line-height: 1.6; }
.pw-case-line { margin: 0; color: ${T.ink}; font-size: 13px; line-height: 1.7; }
.pw-case-result { border-top: 1px solid ${T.lineSoft}; margin: auto 0 0; padding-top: 7px; }
.pw-case-more { color: ${T.accent}; font: 12px/1.6 ${T.sans}; }
.pw-cases-rail { display: flex; align-items: center; gap: 14px; margin: 14px 0 0; }
.pw-cases-range {
  -webkit-appearance: none; appearance: none; flex: 1; min-width: 0; height: 22px; margin: 0; padding: 0;
  border-radius: 999px; cursor: default; background-color: transparent; background-repeat: no-repeat;
  background-image: linear-gradient(to right, ${T.accent} 0 var(--pw-fill, 0%), #cfd3d8 var(--pw-fill, 0%) 100%);
  background-size: 100% 8px; background-position: 0 50%;
}
.pw-cases-range:disabled { cursor: default; opacity: .45; }
.pw-cases-range::-webkit-slider-runnable-track { height: 8px; background: transparent; border-radius: 999px; }
.pw-cases-range::-webkit-slider-thumb {
  -webkit-appearance: none; appearance: none; width: 34px; height: 16px; margin-top: -4px; border-radius: 999px;
  background: ${T.accent}; border: 2px solid #fff; box-shadow: 0 1px 5px rgba(0, 0, 0, .28); cursor: default;
}
.pw-cases-range::-moz-range-track { height: 8px; background: transparent; border-radius: 999px; }
.pw-cases-range::-moz-range-thumb {
  width: 34px; height: 16px; border-radius: 999px; background: ${T.accent}; border: 2px solid #fff;
  box-shadow: 0 1px 5px rgba(0, 0, 0, .28); cursor: default;
}
.pw-cases-range:focus-visible { outline: 2px solid ${T.accent}; outline-offset: 4px; border-radius: 999px; }
.pw-cases-count { color: ${T.muted}; font: 11.5px/1.5 ${T.sans}; white-space: nowrap; }
.pw-cases-footnote { margin: 9px 0 0; color: ${T.muted}; font-size: 11.5px; line-height: 1.7; }
.pw-case-report {
  display: flex; flex-direction: column; width: min(1080px, 96vw); height: min(88vh, 920px);
  background: #ffffff; border-radius: 12px; overflow: hidden; box-shadow: 0 30px 70px rgba(20, 20, 20, .28);
}
.pw-case-report-head {
  display: flex; align-items: flex-start; justify-content: space-between; gap: 16px;
  padding: 15px 20px; border-bottom: 1px solid #e9ebee; background: #fbfbfc;
}
.pw-case-report-title { font-family: ${T.sans}; font-size: 17px; font-weight: 600; color: ${T.ink}; }
.pw-case-report-sub { margin-top: 3px; font-family: ${T.sans}; font-size: 12px; color: ${T.muted}; }
.pw-case-report-close {
  border: none; background: none; padding: 0 4px; cursor: pointer; line-height: 1;
  font-family: ${T.sans}; font-size: 24px; color: ${T.faint};
}
.pw-case-report-close:hover { color: ${T.ink}; }
.pw-case-report-frame { flex: 1; width: 100%; border: 0; background: #ffffff; }
.pw-case-report-loading {
  flex: 1; display: grid; place-items: center; padding: 24px;
  font-family: ${T.sans}; font-size: 13px; color: ${T.muted};
}
@media (max-width: 540px) {
  .pw-cases-heading h3 { font-size: 19px; }
}
.pw-about-eyebrow {
  font-family: ${T.sans}; font-size: 10.5px;
  letter-spacing: .28em; text-transform: uppercase; color: #7d303b; margin-bottom: 12px;
}
.pw-bridge { display: grid; grid-template-columns: minmax(0, 1fr) 104px 116px 104px minmax(0, 1fr); align-items: center; margin-top: 26px; }
.pw-side {
  background: #f7f8f9; border: 1px solid #dee1e5; border-radius: 14px; padding: 18px 20px;
  display: flex; flex-direction: column; align-self: center;
}
.pw-side-tag { font-family: ${T.sans}; font-size: 10px; letter-spacing: .24em; color: #7d303b; margin-bottom: 14px; }
.pw-role + .pw-role { border-top: 1px solid #e9ebee; margin-top: 14px; padding-top: 14px; }
.pw-role-name { font-family: ${T.sans}; font-size: 16px; font-weight: 600; color: #1b1d21; letter-spacing: .01em; margin-bottom: 5px; }
.pw-role-line { font-family: ${T.sans}; font-size: 12px; line-height: 1.65; color: #5f656e; }
.pw-bridge-bar {
  background: #1a1918; border-radius: 12px; display: grid; place-items: center; padding: 20px 0;
  align-self: stretch;
  box-shadow: 0 18px 34px -26px rgba(27, 29, 33, .9);
}
.pw-bridge-bar span {
  writing-mode: vertical-rl; text-orientation: upright; font-family: ${T.sans};
  font-size: 13px; letter-spacing: .46em; color: #e3bcc3;
}
.pw-lane { display: flex; flex-direction: column; justify-content: center; gap: 5px; padding: 0 10px; }
.pw-lane-label {
  font-family: ${T.sans}; font-size: 10.5px;
  letter-spacing: .04em; color: #5f656e; text-align: center; white-space: nowrap;
}
.pw-lane-track { position: relative; height: 1px; background: #e3bcc3; }
.pw-lane-track.is-right::after {
  content: ''; position: absolute; right: 0; top: -3px; width: 6px; height: 6px;
  border-top: 1px solid #bc858f; border-right: 1px solid #bc858f; transform: rotate(45deg);
}
.pw-lane-track.is-left::after {
  content: ''; position: absolute; left: 0; top: -3px; width: 6px; height: 6px;
  border-top: 1px solid #bc858f; border-left: 1px solid #bc858f; transform: rotate(-45deg);
}
.pw-about-note { margin-top: 28px; font-family: ${T.sans}; font-size: 12px; color: #5f656e; line-height: 1.65; letter-spacing: .01em; text-wrap: pretty; }
.pw-method-card { background: #ffffff; border: 1px solid #dee1e5; border-radius: 16px; padding: 24px 26px 22px; margin-top: 22px; }
.pw-core { background: #1a1918; color: #fff; border-radius: 10px; padding: 14px 22px; text-align: center; max-width: 560px; margin: 0 auto; }
.pw-core strong { display: block; font-family: ${T.sans}; font-size: 17px; font-weight: 600; color: #ede9e3; margin-bottom: 4px; }
.pw-core span { font-family: ${T.sans}; font-size: 11.5px; color: #b9b2a9; }
.pw-stroke { width: 1px; height: 24px; background: #bc858f; margin: 0 auto; position: relative; }
.pw-stroke::after {
  content: ''; position: absolute; bottom: -1px; left: -3px; width: 6px; height: 6px;
  border-right: 1px solid #bc858f; border-bottom: 1px solid #bc858f; transform: rotate(45deg);
}
.pw-sense { border: 1px solid #e3bcc3; background: #fafafb; border-radius: 10px; padding: 14px 20px; text-align: center; max-width: 560px; margin: 0 auto; }
.pw-sense strong { font-family: ${T.sans}; font-size: 16px; font-weight: 600; color: #1a1918; }
.pw-sense p { margin: 6px 0 0; font-family: ${T.sans}; font-size: 12px; color: #5f656e; line-height: 1.7; }
.pw-branch { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 12px; margin-top: 24px; padding-top: 16px; position: relative; }
.pw-branch::before { content: ''; position: absolute; left: 16.6%; right: 16.6%; top: 8px; border-top: 1px solid #e3bcc3; }
.pw-branch::after { content: ''; position: absolute; left: 50%; top: 0; height: 8px; border-left: 1px solid #e3bcc3; }
.pw-method { position: relative; border: 1px solid #dee1e5; background: #fff; border-radius: 10px; padding: 15px 13px 13px; text-align: center; }
.pw-method::before { content: ''; position: absolute; top: -16px; left: 50%; height: 16px; border-left: 1px solid #e3bcc3; }
.pw-method h4 { font-family: ${T.sans}; font-size: 16px; font-weight: 600; color: #1b1d21; margin: 0 0 6px; }
.pw-method p { margin: 0; font-family: ${T.sans}; font-size: 11.5px; line-height: 1.7; color: #6e747d; }
.pw-loop { display: flex; align-items: center; justify-content: center; gap: 10px; margin-top: 18px; font-family: ${T.sans}; font-size: 11.5px; color: #5f656e; }
.pw-loop span:first-child { font-family: ${T.sans}; font-size: 17px; }
.pw-memory { margin-top: 14px; background: #eceef0; border-radius: 9px; padding: 11px 16px; text-align: center; font-family: ${T.sans}; font-size: 11.5px; line-height: 1.7; color: #5f656e; }
.pw-rules { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 22px; margin-top: 28px; border-top: 1px solid #dee1e5; padding-top: 20px; }
.pw-rule-num { font-family: ${T.sans}; font-size: 11px; letter-spacing: .12em; color: #7d303b; margin-bottom: 7px; }
.pw-rule-title { flex: 0 0 auto; font-family: ${T.sans}; font-size: 15px; font-weight: 600; color: #1b1d21; margin-bottom: 6px; white-space: nowrap; }
.pw-rule-line { flex: 1; min-width: 0; font-family: ${T.sans}; font-size: 11.5px; line-height: 1.8; color: #6e747d; }
.pw-about-foot { margin-top: 60px; padding-top: 14px; border-top: 1px solid #e9ebee; font-family: ${T.sans}; font-size: 11.5px; line-height: 1.65; color: #6e747d; letter-spacing: .01em; text-wrap: pretty; }
@media (max-width: 980px) {
  .pw-bridge { grid-template-columns: minmax(0, 1fr); gap: 12px; }
  .pw-lane { display: none; }
  .pw-bridge-bar { padding: 14px 0; justify-self: center; }
  .pw-bridge-bar span { writing-mode: vertical-rl; text-orientation: upright; letter-spacing: .4em; }
  .pw-branch { grid-template-columns: minmax(0, 1fr); gap: 10px; padding-top: 0; }
  .pw-branch::before, .pw-branch::after, .pw-method::before { display: none; }
  .pw-rules { grid-template-columns: minmax(0, 1fr); gap: 16px; }
}
/* ---- 电话语音访谈与原声回放 ---- */
.pw-call-dock {
  background: #ffffff;
  border: 1px solid #d9bec3;
  border-radius: 14px;
  padding: 11px 16px;
  display: flex;
  flex-direction: column;
  gap: 8px;
  box-shadow: 0 14px 32px -24px rgba(94, 32, 41, .38);
}
.pw-call-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  flex-wrap: wrap;
}
.pw-call-status {
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
  flex-wrap: wrap;
}
.pw-call-orb {
  width: 12px;
  height: 12px;
  border-radius: 50%;
  flex: 0 0 auto;
  background: #7d303b;
  transition: transform .12s ease, background .2s ease, box-shadow .2s ease;
}
.pw-call-orb.is-listening {
  background: #2f6b4f;
  box-shadow: 0 0 0 calc(3px + var(--pw-mic-level, 0) * 10px) rgba(47, 107, 79, .18);
}
.pw-call-orb.is-thinking-pause {
  background: #8a6418;
  animation: pwPulse 2.2s ease-in-out infinite;
}
.pw-call-orb.is-speaking, .pw-call-orb.is-generating {
  background: #7d303b;
  animation: pwPulse 1.3s ease-in-out infinite;
}
.pw-call-orb.is-paused {
  background: #8b9199;
}
.pw-call-progress {
  height: 4px;
  width: 100%;
  background: #eceef0;
  border-radius: 999px;
  overflow: hidden;
}
.pw-call-progress-bar {
  height: 100%;
  background: linear-gradient(90deg, #bc858f, #7d303b);
  transition: width .15s linear;
}
.pw-call-transcript {
  width: 100%;
  font-family: ${T.sans};
  font-size: 14px;
  line-height: 1.65;
  color: ${T.ink};
  background: #fafafb;
  border: 1px solid ${T.line};
  border-radius: 10px;
  padding: 7px 11px;
  resize: vertical;
}
.pw-audio-bar {
  margin-top: 10px;
  padding-top: 9px;
  border-top: 1px dashed ${T.lineSoft};
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
}
.pw-audio-bar audio {
  height: 30px;
  max-width: min(320px, 100%);
}
`

let styleInjected = false
function ensureStyle() {
  if (styleInjected || typeof document === 'undefined') return
  styleInjected = true
  const tag = document.createElement('style')
  tag.dataset.plugin = '@parable/dsh-workbench'
  tag.textContent = CSS
  document.head.appendChild(tag)
}

/* ------------------------------------------------------------------ *
 * 基础组件
 * ------------------------------------------------------------------ */

function Button({ children, variant = 'ghost', size = 'md', disabled, onClick, title, style, buttonRef, ...attributes }) {
  const base = {
    display: 'inline-flex', alignItems: 'center', gap: 8,
    fontFamily: T.sans, fontWeight: 500, cursor: disabled ? 'not-allowed' : 'pointer',
    borderRadius: T.controlRadius, border: '1px solid transparent', whiteSpace: 'nowrap',
    fontSize: size === 'sm' ? 12.5 : 13.5, padding: size === 'sm' ? '7px 12px' : '10px 18px',
  }
  const variants = {
    primary: { background: T.accent, color: '#ffffff', borderColor: T.accent },
    accent: { background: T.accentMist, color: T.accentDeep, borderColor: '#e3bcc3' },
    ghost: { background: 'transparent', color: T.inkSoft, borderColor: T.line },
    quiet: { background: 'transparent', color: T.muted, borderColor: 'transparent' },
    danger: { background: 'transparent', color: T.red, borderColor: '#efd5cf' },
  }
  return h('button', {
    ...attributes, ref:buttonRef, type: 'button', className: 'pw-btn', disabled, title, onClick,
    style: { ...base, ...variants[variant], ...style },
  }, children)
}

/** 全屏遮罩：能挂 body 就挂 body，保证盖住页头、导航和页脚。 */
function Overlay({ className, onClick, children }) {
  const layer = h('div', { className, onClick }, children)
  return createPortal ? createPortal(layer, document.body) : layer
}

function Pill({ children, tone = 'neutral', style }) {
  const tones = {
    neutral: { color: T.muted, borderColor: T.line, background: '#fafafb' },
    accent: { color: T.accentDeep, borderColor: '#e3bcc3', background: T.accentMist },
    warning: { color: '#6e4e0d', borderColor: '#e3e1cb', background: '#f1f2ed' },
    green: { color: T.green, borderColor: '#cbe0d4', background: '#e7f0ea' },
    navy: { color: '#4a4f57', borderColor: '#dee1e5', background: '#f7f8f9' },
    slate: { color: '#4a4f57', borderColor: '#dee1e5', background: '#f7f8f9' },
  }
  return h('span', {
    style: {
      display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 6, fontFamily: T.sans,
      fontSize: 12.5, letterSpacing: '.02em', padding: '5px 12px', lineHeight: 1.4, whiteSpace: 'nowrap', flexShrink: 0,
      borderRadius: T.tagRadius, border: '1px solid', ...tones[tone], ...style,
    },
  }, children)
}

function OrnamentRule({ width, style }) {
  return h('div', { className: 'pw-rule', style: { width: width ?? '100%', margin: '18px 0', ...style } },
    h('span', { className: 'pw-rule-mark' }, '❖'),
  )
}

function Seal({ children = '传', size = 76 }) {
  return h('div', {
    className: 'pw-seal',
    style: { width: size, height: size, fontSize: Math.round(size * 0.34) },
    'aria-hidden': true,
  }, children)
}

function Label({ children, hint }) {
  return h('div', {
    style: { display: 'flex', alignItems: 'baseline', gap: 8, flexWrap: 'wrap', justifyContent: 'space-between', marginBottom: 8 },
  },
    h('span', { style: { fontFamily: T.sans, fontSize: 13.5, fontWeight: 600, color: T.inkSoft, letterSpacing: '.02em' } }, children),
    hint ? h('span', { style: { fontFamily: T.sans, fontSize: 11.5, color: T.faint } }, hint) : null,
  )
}

function Toast({ error, notice, onClose, action }) {
  if (!error && !notice) return null
  const tone = error
    ? { bg: '#f7eff1', border: '#efd5cf', color: '#9e3b22', accent: '#9e3b22' }
    : { bg: '#e7f0ea', border: '#cbe0d4', color: '#2f6b4f', accent: '#2f6b4f' }
  return h('div', {
    className: 'pw-fade',
    role: 'alert',
    'aria-live': 'assertive',
    style: {
      position: 'sticky', top: 0, zIndex: 6,
      display: 'flex', alignItems: 'flex-start', gap: 12, marginBottom: 20,
      background: tone.bg, border: `1px solid ${tone.border}`, borderLeft: `3px solid ${tone.accent}`,
      color: tone.color, borderRadius: 12, padding: '13px 15px',
      fontFamily: T.sans, fontSize: 13.5, lineHeight: 1.65,
      boxShadow: '0 12px 28px -22px rgba(27,29,33,.55)',
    },
  },
    h('span', { style: { marginTop: 1, fontWeight: 700 } }, error ? '!' : '✓'),
    h('div', { style: { flex: 1, minWidth: 0 } },
      h('div', { style: { fontWeight: 600, letterSpacing: '.01em', marginBottom: 2 } },
        error ? '这一步没有完成' : '已完成'),
      h('div', { style: { fontWeight: 400 } }, error || notice),
    ),
    action
      ? h('button', {
        type: 'button', onClick: action.onClick, className: 'pw-btn',
        style: {
          background: 'transparent', border: `1px solid ${tone.border}`, color: tone.color,
          borderRadius: 8, padding: '5px 10px', fontFamily: T.sans, fontSize: 12, cursor: 'pointer', whiteSpace: 'nowrap',
        },
      }, action.label)
      : null,
    h('button', {
      type: 'button', onClick: onClose, 'aria-label': '关闭提示',
      style: { background: 'none', border: 'none', color: 'inherit', cursor: 'pointer', opacity: .55, fontSize: 16, lineHeight: 1 },
    }, '×'),
  )
}

/* ------------------------------------------------------------------ *
 * 数据请求
 * ------------------------------------------------------------------ */

async function api(path, init) {
  const response = await fetch(`/parable-api${path}`, {
    ...init,
    headers: { 'content-type': 'application/json', accept: 'application/json', ...(init?.headers ?? {}) },
  })
  const text = await response.text()
  let data
  try {
    data = text ? JSON.parse(text) : {}
  } catch {
    throw Object.assign(new Error(`服务返回了无法解析的内容（HTTP ${response.status}）`), { status: response.status })
  }
  if (!response.ok) {
    throw Object.assign(new Error(data.error || `请求失败（HTTP ${response.status}）`), {
      status: response.status,
      code: data.code,
    })
  }
  return data
}

const fmtTime = (iso) => {
  if (!iso) return ''
  const date = new Date(iso)
  const now = new Date()
  const sameDay = date.toDateString() === now.toDateString()
  return sameDay
    ? date.toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit', hour12: false })
    : date.toLocaleString('zh-CN', { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false })
}

/* ------------------------------------------------------------------ *
 * 访谈空间
 * ------------------------------------------------------------------ */


/** 资料目录只有在打开文档页或访前选择器时才读取。后台生成期间只轮询轻量索引。 */
function useDocuments(revision = 0) {
  const [rows, setRows] = useState([])
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)
  const seq = useRef(0)
  const reload = useCallback(async () => {
    const request = ++seq.current
    try {
      const data = await api('/documents')
      if (request === seq.current) { setRows(data); setError('') }
    } catch (err) { if (request === seq.current) setError(err.message) }
    finally { if (request === seq.current) setLoading(false) }
  }, [])
  useEffect(() => { void reload(); return () => { seq.current++ } }, [reload, revision])
  const pending = rows.some(row => row.status === 'pending')
  useEffect(() => {
    if (!pending) return
    const timer = setInterval(reload, 3000)
    return () => clearInterval(timer)
  }, [pending, reload])
  return { rows, loading, error, reload }
}

const docStatus = { idle: '待分析', pending: '正在分析', done: '总结已就绪', failed: '分析失败' }
const contentKinds = ['家谱', '家族宪章', '访谈纪要', '书信', '回忆录', '其他']
const formatName = value => ({ docx: 'Word', txt: 'TXT', md: 'Markdown', pdf: 'PDF' })[value] || value
const docField = (label, child) => h('label', { className: 'pw-doc-field' }, label, child)
const matchingName = (text, query) => text.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase())
const docError = message => message && h('p', { role: 'alert', className: 'pw-doc-error' }, message)

/** 页头统一为「小标 + 标题左对齐，右侧动作」，各页只换文字，不再各写一套字号。 */
const PageHead = ({ eyebrow, title, compact, children }) => h('div', { className: 'pw-page-head' + (compact ? ' is-compact' : '') },
  h('div', { style: { minWidth: 0 } },
    eyebrow && h('div', { className: 'pw-page-eyebrow' }, eyebrow),
    h('h2', { className: 'pw-page-name' }, title)),
  children && h('div', { className: 'pw-page-actions' }, children))

/* ------------------------------------------------------------------ *
 * 原文的 Markdown（仅 .md 文档）
 * 块级按行识别；行内标记保留原文偏移，引文高亮才能落在正确位置。
 * ------------------------------------------------------------------ */

const INLINE_MD = /(\*\*[^*\n]+\*\*|__[^_\n]+__|`[^`\n]+`|!\[[^\]\n]*\]\([^)\s]+\)|\[[^\]\n]+\]\([^)\s]+\)|\*[^*\n]+\*|_[^_\n]+_)/g
const safeHref = href => /^(https?:\/\/|mailto:)/i.test(href) ? href : null

/** 拆成「显示文字 + 原文起点」的片段，供高亮时把原文偏移映射回显示文字。 */
function inlineSegments(text) {
  const segments = []
  let last = 0, match
  INLINE_MD.lastIndex = 0
  while ((match = INLINE_MD.exec(text))) {
    if (match.index > last) segments.push({ text: text.slice(last, match.index), innerStart: last })
    const token = match[0]
    if (token.startsWith('![')) {
      segments.push({ text: token.slice(2, token.indexOf(']')), innerStart: match.index + 2 })
    } else if (token.startsWith('`')) {
      segments.push({ text: token.slice(1, -1), code: true, innerStart: match.index + 1 })
    } else if (token.startsWith('**') || token.startsWith('__')) {
      segments.push({ text: token.slice(2, -2), strong: true, innerStart: match.index + 2 })
    } else if (token.startsWith('[')) {
      const link = /^\[([^\]]+)\]\(([^)\s]+)\)$/.exec(token)
      segments.push(link ? { text: link[1], href: safeHref(link[2]), innerStart: match.index + 1 } : { text: token, innerStart: match.index })
    } else {
      segments.push({ text: token.slice(1, -1), em: true, innerStart: match.index + 1 })
    }
    last = match.index + token.length
  }
  if (last < text.length) segments.push({ text: text.slice(last), innerStart: last })
  return segments
}

const MD_FENCE = /^\s{0,3}(```|~~~)\s*([\w+#-]*)\s*$/
const MD_CLOSE = /^\s{0,3}(```|~~~)\s*$/
const SPEAKER_MARKUP = /^\*\*([^*\n]{1,12})\*\*([　:：])\s*(.+)$/
const SPEAKER_PLAIN = /^([^\s\u3000:：*#>]{1,12})([　:：])\s*(.+)$/
const SPEAKER_NAME = /^[\u4e00-\u9fa5A-Za-z][\u4e00-\u9fa5A-Za-z·]{0,11}$/
const SPEAKER_META = /^(访谈人|受访人|采访人|被访人|记录|时间|地点|日期|整理|主题)[　:：]/
const HEADING_STOP = /[。！？；，、,.!?;…“”"'（）()【】\[\]｜|]/
const MD_MARKUP = /^(#{1,6}\s|[-*+]\s|\d{1,3}[.)]\s|>|```|~~~)/
/* 说话人按出场顺序取色，与「进行中」胶囊同一套浅底深字。 */
const SPEAKER_TONES = [
  { color: '#5e2029', background: '#faf1f2', border: '#e3bcc3' },
  { color: '#2f6b4f', background: '#e7f0ea', border: '#cbe0d4' },
  { color: '#2f4b6b', background: '#eaf0f6', border: '#cbd9e6' },
  { color: '#6e4e0d', background: '#f5efe1', border: '#e5dcc3' },
  { color: '#5b3f63', background: '#f3ecf5', border: '#dfd0e4' },
]

/** 行首说话人：`**名字**：内容` 与 `名字　内容`。与服务端 markdown-text.js 同一套规则。 */
function speakerLead(line) {
  const text = String(line ?? '').trim()
  if (!text || SPEAKER_META.test(text)) return null
  const match = SPEAKER_MARKUP.exec(text) ?? SPEAKER_PLAIN.exec(text)
  if (!match || !SPEAKER_NAME.test(match[1]) || !match[3].trim()) return null
  return { name: match[1], body: match[3].trim() }
}

/** 全文出现两次以上的人名才算说话人，避免把普通词当成人名。 */
function speakerNames(lines) {
  const counts = new Map()
  for (const line of lines ?? []) {
    const lead = speakerLead(line)
    if (lead) counts.set(lead.name, (counts.get(lead.name) ?? 0) + 1)
  }
  return [...counts].filter(([, count]) => count >= 2).map(([name]) => name)
}

function headingLike(line) {
  const text = String(line ?? '').trim()
  if (text.length < 3 || text.length > 16) return false
  if (MD_MARKUP.test(text) || SPEAKER_META.test(text) || HEADING_STOP.test(text) || /\d/.test(text)) return false
  return !speakerLead(text)
}

/**
 * 每块记住所在段号 p 与内容在原文行里的起点 offset，引文按段号对回。
 * heuristic：没有 Markdown 标记的旧资料，按短行猜小节标题，看起来与 .md 一致。
 */
function sourceBlocks(lines, start, { heuristic = false, speakers = [] } = {}) {
  const blocks = []
  const known = new Set(speakers)
  let fenced = false
  lines.forEach((line, index) => {
    const p = start + index + 1
    if (fenced) {
      if (MD_CLOSE.test(line)) { fenced = false; return }
      const last = blocks[blocks.length - 1]
      if (last?.kind === 'code') last.lines.push(line)
      else blocks.push({ kind: 'code', lines: [line], p })
      return
    }
    if (MD_FENCE.test(line)) { fenced = true; return }
    const speaker = speakerLead(line)
    if (speaker && known.has(speaker.name)) {
      blocks.push({ kind: 'speaker', name: speaker.name, text: speaker.body, offset: line.length - speaker.body.length, p, raw: line })
      return
    }
    const heading = /^\s{0,3}(#{1,6})\s+(.*)$/.exec(line)
    if (heading) { blocks.push({ kind: 'heading', level: heading[1].length, text: heading[2], offset: line.length - heading[2].length, p, raw: line }); return }
    if (/^\s{0,3}(?:-\s*){3,}$|^\s{0,3}(?:\*\s*){3,}$|^\s{0,3}(?:_\s*){3,}$/.test(line)) { blocks.push({ kind: 'rule', p }); return }
    const quote = /^\s{0,3}>\s?(.*)$/.exec(line)
    if (quote) { blocks.push({ kind: 'quote', text: quote[1], offset: line.length - quote[1].length, p, raw: line }); return }
    const item = /^\s{0,3}([-*+]|\d{1,3}[.)])\s+(.*)$/.exec(line)
    if (item) {
      const kind = /\d/.test(item[1]) ? 'ol' : 'ul'
      const last = blocks[blocks.length - 1]
      const block = last?.kind === kind ? last : (blocks.push({ kind, items: [] }), blocks[blocks.length - 1])
      block.items.push({ text: item[2], offset: line.length - item[2].length, p, raw: line })
      return
    }
    if (heuristic && start === 0 && index === 0) { blocks.push({ kind: 'heading', level: 1, text: line, offset: 0, p, raw: line }); return }
    if (heuristic && headingLike(line)) { blocks.push({ kind: 'heading', level: 2, text: line, offset: 0, p, raw: line }); return }
    blocks.push({ kind: 'p', text: line, offset: 0, p, raw: line })
  })
  return blocks
}

/** 只有引文经过服务端逐字比对后才显示按钮；高亮位置采用同一份归档正文的段号和偏移。 */
function DocumentReader({ row, families, kinds, onRefresh, onImport, onBack, onDelete }) {
  const [doc, setDoc] = useState(null)
  const [family, setFamily] = useState(row.family)
  const [kind, setKind] = useState(row.kind)
  const [citation, setCitation] = useState(null)
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  const [reloadKey, setReloadKey] = useState(0)
  const [liveSummary, setLiveSummary] = useState(null)
  const [retext, setRetext] = useState(false)
  const [retexting, setRetexting] = useState(false)
  useEffect(() => {
    if (row.status !== 'pending') { if (row.status === 'failed') setLiveSummary(null); return }
    setLiveSummary(null)
    const controller = new AbortController()
    requestStream('/documents/' + row.id + '/preview', {signal:controller.signal}, event => {
      if (!controller.signal.aborted && event.stage === 'preview') setLiveSummary(event.value)
    }).then(result => {
      if (!controller.signal.aborted) { setLiveSummary(result); if (result.error) setError(result.error) }
    }).catch(err => { if (!controller.signal.aborted) setError(err.message) })
    return () => controller.abort()
  }, [row.id, row.status, reloadKey])
  const [page, setPage] = useState(0)
  const pageSize = 48
  const mark = useRef(null)
  const reader = useRef(null)
  const pdf = row.format === 'pdf'
  const [viewMode, setViewMode] = useState(pdf ? 'page' : 'text')
  const [pdfPage, setPdfPage] = useState(1)
  const [pdfFailed, setPdfFailed] = useState(false)
  const [hits, setHits] = useState(null)
  const totalPages = doc?.pages?.length ? Math.max(...doc.pages) : 1
  useEffect(() => {
    let active = true
    api('/documents/' + row.id).then(data => { if (active) { setDoc(data); setError('') } })
      .catch(err => { if (active) setError(err.message) })
    return () => { active = false }
  }, [row.id, row.status, reloadKey])
  /* 原页面模式下，按引文在 PDF 文字层里定位矩形；失败就停在文字版。 */
  useEffect(() => {
    if (!pdf || pdfFailed || viewMode !== 'page' || !doc || !citation?.quote) return undefined
    const controller = new AbortController()
    const pageNumber = doc.pages?.[citation.p - 1] ?? 1
    api('/documents/' + row.id + '/locate?page=' + pageNumber + '&quote=' + encodeURIComponent(citation.quote))
      .then(data => {
        if (controller.signal.aborted) return
        setHits(data)
        if (Number.isInteger(data?.page)) setPdfPage(data.page)
      })
      .catch(() => { if (!controller.signal.aborted) setHits(null) })
    return () => controller.abort()
  }, [pdf, pdfFailed, viewMode, doc, citation, row.id])
  useEffect(() => {
    // 只滚动原文栏，保留正在阅读的总结位置；窄屏时将原文栏带入视野。
    if (!mark.current) return
    const pane = reader.current
    pane.scrollTop += mark.current.getBoundingClientRect().top - pane.getBoundingClientRect().top - pane.clientHeight / 3
    if (window.matchMedia('(max-width: 800px)').matches) pane.scrollIntoView({ block: 'center' })
  }, [citation])
  async function update(action, options = {}) {
    setSaving(true); setError('')
    try {
      const path = action === 'save' ? '' : '/analyze' + (options.reanalyze ? '?reanalyze=1' : '')
      await api('/documents/' + row.id + path, action === 'save'
        ? { method: 'PUT', body: JSON.stringify({ family, kind }) } : { method: 'POST' })
      await onRefresh()
    } catch (err) { setError(err.message) }
    finally { setSaving(false) }
  }
  /* 按原件重抽原文：段落会重排，总结先清空，随后由用户点「生成总结」。 */
  async function retextSource() {
    setRetexting(true); setError('')
    try {
      await api('/documents/' + row.id + '/retext', { method: 'POST' })
      setRetext(false)
      await onRefresh()
      setReloadKey(k => k + 1)
    } catch (err) { setError(err.message); setRetext(false) }
    finally { setRetexting(false) }
  }
  const withSuggestions = (value, onChange, list) => h('input', { value, list, maxLength: 80, placeholder: '选择或输入名称', onChange: e => onChange(e.target.value) })
  const location = c => (doc?.pages?.[c.p-1] ? '第 ' + doc.pages[c.p-1] + ' 页 · ' : '') + '第 ' + c.p + (c.to > c.p ? '–' + c.to : '') + ' 段'
  const sections = doc?.status === 'done' ? doc.sections : (liveSummary?.sections || doc?.sections || [])
  /* 旧总结没有句子位置：不猜，提示重新分析。编号按全文档顺序，并跟着句末位置由前到后。 */
  const legacy = sections.some(section => section.citations.some(c => c.at === undefined))
  let number = 0
  const numbered = sections.map((section, index) => {
    const placed = section.citations
      .map(c => ({ ...c, to: Number.isInteger(c.to) ? Math.max(c.p, c.to) : c.p, at: Number.isInteger(c.at) ? Math.min(section.body.length, c.at) : section.body.length }))
      .sort((a, b) => a.at - b.at)
    return { ...section, index, citations: placed.map(c => ({ ...c, no: ++number })) }
  })
  const refs = (body, list) => {
    const parts = []
    let cursor = 0
    for (const target of list) {
      parts.push(body.slice(cursor, target.at))
      parts.push(h('button', {
        key: 'ref' + target.no, type: 'button', className: 'pw-ref',
        title: location(target) + (target.quote ? '：' + target.quote : ''),
        'aria-label': '出处 ' + target.no + '，' + location(target),
        'aria-pressed': citation?.no === target.no,
        onClick: () => {
          setPage(Math.floor((target.p - 1) / pageSize))
          setCitation(target)
          if (pdf && !pdfFailed) {
            setViewMode('page')
            setPdfPage(doc?.pages?.[target.p - 1] ?? 1)
          }
        },
      }, '[' + target.no + ']'))
      cursor = target.at
    }
    parts.push(body.slice(cursor))
    return parts
  }
  const markdown = row.format === 'md'
  const pageLines = doc ? doc.paragraphs.slice(page*pageSize, (page+1)*pageSize) : []
  const speakers = speakerNames(doc?.paragraphs)
  const toneOf = name => SPEAKER_TONES[Math.max(0, speakers.indexOf(name)) % SPEAKER_TONES.length]
  const styled = (segment, value, key) => {
    if (!value) return null
    if (segment.code) return h('code', { key }, value)
    if (segment.strong) return h('strong', { key }, value)
    if (segment.em) return h('em', { key }, value)
    if (segment.href) return h('a', { key, href: segment.href, target: '_blank', rel: 'noreferrer noopener' }, value)
    return value
  }
  /* 引文按段号对回这一行：先用原文逐字核对偏移，过期偏移退回按内容查找。 */
  const inlineNodes = (content, offset, p, raw) => {
    const active = citation?.p === p ? citation : null
    let from = -1, to = -1, marked = false
    if (active) {
      const line = raw ?? content
      let start = active.offset
      if (line.slice(start, start + active.quote.length) !== active.quote) {
        const found = line.indexOf(active.quote)
        start = found >= 0 ? found : -1
      }
      // 引文落在说话人名字上时不再高亮：名字已经由胶囊承载。
      if (start >= offset) {
        from = start - offset
        to = Math.min(content.length, from + active.quote.length)
        if (to <= from) from = to = -1
      }
    }
    const nodes = []
    inlineSegments(content).forEach((segment, index) => {
      const key = 's' + index
      if (!segment.text) return
      if (from < 0) { nodes.push(styled(segment, segment.text, key)); return }
      const innerStart = segment.innerStart
      const overlapStart = Math.max(from, innerStart)
      const overlapEnd = Math.min(to, innerStart + segment.text.length)
      if (overlapEnd <= overlapStart) { nodes.push(styled(segment, segment.text, key)); return }
      const left = overlapStart - innerStart, right = overlapEnd - innerStart
      if (left > 0) nodes.push(styled(segment, segment.text.slice(0, left), key + 'a'))
      nodes.push(h('mark', { key: key + 'm', ref: marked ? undefined : mark }, styled(segment, segment.text.slice(left, right), key + 'b')))
      marked = true
      if (overlapEnd >= to) nodes.push(h('span', { key: key + 'n', className: 'pw-source-ref' }, '[' + active.no + ']'))
      if (right < segment.text.length) nodes.push(styled(segment, segment.text.slice(right), key + 'c'))
    })
    return nodes
  }
  /* 被当前引文覆盖的连续段落：浅底 + 左线，引文本身另有高亮。 */
  const inRange = p => Boolean(citation) && Number.isInteger(p) && p >= citation.p && p <= (Number.isInteger(citation.to) ? citation.to : citation.p)
  const citedClass = p => inRange(p) ? ' is-cited' : ''
  const sourceNodes = blocks => blocks.map((block, index) => {
    const key = 'b' + index
    const blockClass = citedClass(block.p).trim() || undefined
    if (block.kind === 'code') return h('pre', { key, className: blockClass }, h('code', null, block.lines.join('\n')))
    if (block.kind === 'rule') return h('hr', { key })
    if (block.kind === 'speaker') {
      const tone = toneOf(block.name)
      return h('p', { key, className: 'pw-turn' + citedClass(block.p) },
        h('span', { className: 'pw-speaker', style: { color: tone.color, background: tone.background, borderColor: tone.border } }, block.name),
        inlineNodes(block.text, block.offset, block.p, block.raw))
    }
    if (block.kind === 'heading') return h('h' + Math.min(6, block.level + 3), { key, className: blockClass }, inlineNodes(block.text, block.offset, block.p, block.raw))
    if (block.kind === 'quote') return h('blockquote', { key, className: blockClass }, inlineNodes(block.text, block.offset, block.p, block.raw))
    if (block.kind === 'ul' || block.kind === 'ol') return h(block.kind, { key }, block.items.map((item, i) =>
      h('li', { key: 'i' + i, className: citedClass(item.p).trim() || undefined }, inlineNodes(item.text, item.offset, item.p, item.raw))))
    return h('p', { key, className: blockClass }, inlineNodes(block.text, block.offset, block.p, block.raw))
  })
  /* 原文栏两种形态：PDF 原页面（图 + 坐标高亮）或 Markdown 文字。 */
  const sourceBody = pdf && viewMode === 'page' && !pdfFailed
    ? [
        h('div', { key: 'nav', className: 'pw-tools pw-page-nav' },
          h(Button, { size:'sm', disabled: pdfPage <= 1, onClick: () => { setPdfPage(pdfPage - 1); setHits(null) } }, '上一页'),
          h('small', null, '第 ' + pdfPage + ' / ' + totalPages + ' 页'),
          h(Button, { size:'sm', disabled: pdfPage >= totalPages, onClick: () => { setPdfPage(pdfPage + 1); setHits(null) } }, '下一页')),
        h('div', { key:'page', ref: reader, className:'pw-pdf', tabIndex:0, 'aria-label':'文档原页面' },
          h('div', { className:'pw-pdf-frame' },
            h('img', {
              src: '/parable-api/documents/' + row.id + '/page/' + pdfPage + '.png',
              alt: '原文第 ' + pdfPage + ' 页',
              onError: () => setPdfFailed(true),
            }),
            hits && hits.page === pdfPage && hits.rects.map((rect, index) => h('span', {
              key: 'hit' + index, className: 'pw-pdf-hit',
              style: { left: (rect.x * 100) + '%', top: (rect.y * 100) + '%', width: (rect.w * 100) + '%', height: (rect.h * 100) + '%' },
            })))),
      ]
    : [
        doc && doc.paragraphs.length > pageSize && h('div', { key:'tools', className:'pw-tools' },
          h(Button, { size:'sm', disabled: page === 0, onClick: () => { setPage(page - 1); reader.current.scrollTop = 0 } }, '上一组'),
          h('small', null, (page + 1) + ' / ' + Math.ceil(doc.paragraphs.length / pageSize)),
          h(Button, { size:'sm', disabled: (page + 1) * pageSize >= doc.paragraphs.length, onClick: () => { setPage(page + 1); reader.current.scrollTop = 0 } }, '下一组')),
        h('div', { key:'text', ref: reader, className:'pw-source-pane', tabIndex:0, 'aria-label':'文档原文' },
          !doc && h('p', null, '正在读取原文…'),
          doc && sourceNodes(sourceBlocks(pageLines, page * pageSize, { heuristic: !markdown, speakers }))),
      ]
  return h('section', { className: 'pw-docs pw-fade' },
    h(PageHead, { eyebrow: 'Document', title: row.name, compact: true },
      h(Button, { onClick: onBack, size:'sm' }, '返回文档')),
    h(OrnamentRule, { style: { margin: '16px 0 20px' } }),
    h('div', { className: 'pw-doc-filters' },
      docField('家族', withSuggestions(family,setFamily,'pw-families')), docField('内容种类', withSuggestions(kind,setKind,'pw-kinds')),
      h('datalist', {id:'pw-families'}, families.map(k=>h('option',{key:k,value:k}))),
      h('datalist', {id:'pw-kinds'}, kinds.map(k=>h('option',{key:k,value:k}))),
      h(Button,{size:'sm',disabled:saving || (row.family === family && row.kind === kind),onClick:()=>update('save')},'保存分类'),
      h(Button,{size:'sm',onClick:()=>onImport(row)},'导入为访谈记录'),
      h(Button,{size:'sm',title:'按保存的原件重新抽取原文：PDF 的断行会接回段落，现有总结会清空',onClick:()=>setRetext(true)},'重新整理原文'),
      h(Button,{size:'sm',variant:'danger',onClick:()=>onDelete(row)},'删除')),
    docError(error), error && !doc && h(Button,{onClick:()=>setReloadKey(k=>k+1)},'重新读取'),
    h('div', {className:'pw-doc-spread'},
      h('section', {className:'pw-doc-panel'},
        h('div', { className:'pw-doc-panel-head' },
          h('h3', null, '文档总结'),
          row.status === 'done' && h(Button, {
            size:'sm', disabled:saving, title:'按当前规则重跑总结，会重新调用模型',
            onClick:()=>update('analyze',{reanalyze:true}),
          }, '重新分析')),
        row.status !== 'done' && h('p', {role:'status'}, row.error || docStatus[row.status]),
        ['pending','failed'].includes(row.status) && row.total > 0 && h('small', null,
          '已核对 ' + row.completed + ' / ' + row.total + ' 块' +
          (row.status === 'failed' && row.completed > 0 ? '，重试会复用已核对的部分。' : '')),
        ['idle','failed'].includes(row.status) && h(Button,{disabled:saving,onClick:()=>update('analyze')},row.status === 'idle' ? '生成总结' : '重试分析'),
        legacy && row.status === 'done' && h('div', { className:'pw-legacy' },
          h('p', null, '这份总结生成于旧版本，出处还没有落到句末；点右上角「重新分析」按新规则重跑。')),
        numbered.map(section => h('article', { key: section.index },
          h('h4', null, section.title),
          h('p', null, legacy ? section.body : refs(section.body, section.citations)))),
        row.status === 'pending' && liveSummary?.draft && h('article',null,h('small',null,'正在生成 · 引文待核对'),
          h('p',{style:{whiteSpace:'pre-wrap'}},liveSummary.draft.replace(/\s*[\[【]\s*\d{1,3}\s*[\]】]/g,'')))),
      h('section', {className:'pw-doc-panel'},
        h('div', { className:'pw-doc-panel-head' },
          h('h3', null, '原文'),
          pdf && h('div', { className:'pw-tools' },
            h(Button, { size:'sm', variant: viewMode === 'page' ? 'accent' : 'ghost', 'aria-pressed': viewMode === 'page', onClick:()=>{setViewMode('page')} }, '原页面'),
            h(Button, { size:'sm', variant: viewMode === 'text' ? 'accent' : 'ghost', 'aria-pressed': viewMode === 'text', onClick:()=>{setViewMode('text')} }, '文字'))),
        sourceBody)),
    h(ConfirmDialog, {
      open: retext,
      title: '重新整理原文？',
      body: `按保存的原件重新抽取「${row.name}」：PDF 的断行会接回段落。现有总结会清空，需要重新生成。`,
      confirmLabel: '重新整理',
      busy: retexting,
      onCancel: () => setRetext(false),
      onConfirm: retextSource,
    }))
}

function Documents({ onImport, onDelete, revision }) {
  const {rows, reload, loading, error} = useDocuments(revision)
  const [selected, setSelected] = useState('')
  const [query, setQuery] = useState('')
  const [family, setFamily] = useState('*')
  const [kind, setKind] = useState('*')
  const [format, setFormat] = useState('*')
  const [uploading, setUploading] = useState(false)
  const [failures, setFailures] = useState([])
  const picker = useRef(null)
  const unique = key => [...new Set(rows.map(row => row[key]).filter(Boolean))].sort((a,b)=>a.localeCompare(b,'zh'))
  const current = rows.find(row=>row.id === selected)
  useEffect(() => { if (selected && !current) setSelected('') }, [selected, current])
  const families = unique('family'), kinds = unique('kind')
  async function upload(files) {
    setUploading(true); setFailures([])
    for (const file of files) {
      try {
        const response = await fetch('/parable-api/documents?name='+encodeURIComponent(file.name), {method:'POST',body:file})
        if (!response.ok) throw new Error((await response.json()).error || '上传失败')
        await reload()
      } catch (err) { setFailures(list=>[...list,file.name+' · '+err.message]) }
    }
    setUploading(false)
  }
  if (current) return h(DocumentReader,{key:current.id,row:current,families,kinds:[...new Set([...contentKinds,...kinds])],onRefresh:reload,onImport,onDelete,onBack:()=>setSelected('')})
  const filter = (label,value,set,values,formatLabel = s=>s) => docField(label,h('select',{'aria-label':label,value,onChange:e=>set(e.target.value)},
    h('option',{value:'*'},'全部'),values.map(k=>h('option',{value:k,key:k},formatLabel(k) || '未分类'))))
  const filtered = rows.filter(row => matchingName(row.name,query) && (family === '*' || row.family === family)
    && (kind === '*' || row.kind === kind) && (format === '*' || row.format === format))
  return h('section',{className:'pw-docs pw-fade'},
    h(PageHead, { eyebrow:'Archive', title:'文档' },
      h(Button,{size:'sm',variant:'primary',disabled:uploading,onClick:()=>picker.current.click()},uploading?'正在上传…':'上传文档'),
      h('input',{ref:picker,type:'file',multiple:true,hidden:true,accept:'.docx,.pdf,.md,.markdown,.txt',onChange:e=>{const files=Array.from(e.target.files);e.target.value='';void upload(files)}})),
    h(OrnamentRule, { style: { margin: '16px 0 20px' } }),
    h('p',{className:'pw-doc-hint'},'支持 Word、文字版 PDF、TXT 和 Markdown，单份上限 15 MB。上传后由当前 DSH 模型生成带出处的总结。'),
    h('div',{className:'pw-doc-filters'},docField('按名称搜索',h('input',{type:'search',placeholder:'输入文件名',value:query,onChange:e=>setQuery(e.target.value)})),
      filter('家族',family,setFamily,['',...families]),filter('内容种类',kind,setKind,['',...kinds]),filter('文件格式',format,setFormat,unique('format'),formatName)),
    docError([error,...failures].filter(Boolean).join('\n')), error && h(Button,{onClick:reload},'重新读取'),
    h('div',{className:'pw-doc-list'},filtered.map(row=>h('div',{key:row.id,className:'pw-doc-item'},
      h('button',{className:'pw-doc-row',type:'button',onClick:()=>setSelected(row.id)},
        h('strong',null,row.name),h('span',null,[row.family || '未归档家族',row.kind || '未分类',formatName(row.format)].join(' · ')),h('small',null,docStatus[row.status])),
      h(Button,{size:'sm',variant:'danger',title:'删除 '+row.name,onClick:()=>onDelete(row)},'删除')))),
    !filtered.length && !error && h('p',null,loading?'正在读取文档…':rows.length?'没有符合条件的文档。':'文档库中还没有文件。'))
}

/** 选择结果由父表单持有。搜索、切换窗口或关闭窗口均会保留已勾选的资料。 */
function SourcePicker({ title, rows, selected, toggle, onClose, loading, error, retry }) {
  const [query,setQuery] = useState('')
  const panel = useRef(null)
  useEffect(()=>{
    const previous=document.activeElement
    panel.current.querySelector('input').focus({preventScroll:true})
    return ()=>previous?.focus({preventScroll:true})
  },[])
  const visible = rows.filter(row=>matchingName(row.name,query))
  function keydown(event) {
    if (event.key === 'Escape') onClose()
    if (event.key !== 'Tab') return
    const controls=panel.current.querySelectorAll('input,button')
    const first=controls[0], last=controls[controls.length-1]
    if (event.shiftKey && document.activeElement===first) {event.preventDefault(); last.focus()}
    if (!event.shiftKey && document.activeElement===last) {event.preventDefault(); first.focus()}
  }
  return h(Overlay,{className:'pw-source-overlay',onClick:e=>{if(e.target===e.currentTarget)onClose()}},
    h('section',{className:'pw-source-picker',ref:panel,role:'dialog','aria-modal':true,'aria-label':title,onKeyDown:keydown},
      h('h3',null,title),h('input',{type:'search','aria-label':'搜索名称',placeholder:'按名称搜索',value:query,onChange:e=>setQuery(e.target.value)}),
      h('div',{className:'pw-pick-list'},visible.map(row=>h('label',{key:row.id},
        h('input',{type:'checkbox',checked:selected.some(s=>s.id===row.id && s.archive===row.archive),onChange:()=>toggle(row)}),
        h('span',null,row.name,row.info && h('small',null,row.info))))),
      docError(error),error && h(Button,{onClick:retry},'重新读取'),
      !visible.length && !error && h('p',null,loading?'正在读取…':query?'没有匹配的资料。':'暂无可选资料。'),
      h(Button,{variant:'primary',onClick:onClose},'完成选择')))
}

/* A network read can end inside a Chinese character or a JSON line. Only the explicit
 * terminal frame denotes success; a cut connection must never commit provisional content. */
async function requestStream(path, init, onEvent) {
  const response = await fetch('/parable-api' + path, { ...init,
    headers:{'content-type':'application/json', accept:'application/x-ndjson'} })
  if (!response.headers.get('content-type')?.includes('application/x-ndjson')) {
    const data = await response.json().catch(() => null)
    if (!response.ok) throw Object.assign(new Error(data?.error || '请求失败（HTTP '+response.status+'）'), {status:response.status})
    if (data === null) throw new Error('服务端未返回可读取的处理结果。')
    return data
  }
  const reader = response.body.getReader(), decoder = new TextDecoder()
  let buffer = ''
  try {
    for (;;) {
      const {value, done} = await reader.read()
      buffer += decoder.decode(value, {stream:!done})
      const lines = buffer.split('\n')
      buffer = lines.pop()
      for (const line of lines) {
        if (!line.trim()) continue
        const event = JSON.parse(line)
        if (event.stage === 'error') throw Object.assign(new Error(event.message), {status:event.status, code:event.code})
        if (event.stage === 'ready') return event.value ?? event
        onEvent?.(event)
      }
      if (done) throw new Error('生成连接已中断，请重新打开查看已保存的结果。')
    }
  } finally { await reader.cancel().catch(()=>{}); reader.releaseLock() }
}

function generate(path, body, onText, signal) {
  return requestStream(path, {method:'POST', body:JSON.stringify(body), signal},
    event => { if (event.stage === 'preview') onText(event.value) })
}

async function requestPreparation(sources, onProgress) {
  const result = await requestStream('/preparations', {method:'POST', body:JSON.stringify({person:'本次受访者', sources})}, onProgress)
  if (!result.id) throw new Error('准备访谈失败')
  return result.id
}

function preparationProgress(event) {
  if (!event) return '正在读取所选资料…'
  if (event.stage === 'brief') return '线索已核对，正在生成访前简报…'
  if (event.stage === 'start') return '简报已就绪，正在打开访谈…'
  const prefix = '资料 ' + event.index + ' / ' + event.total + ' · ' + event.name
  return prefix + (event.stage === 'reuse' ? ' · 已复用文档总结' : ' · 正在核对第 '+event.chunk+' 块')
}

function PreparationForm({ interviews, busy, sources, setSources }) {
  const { rows, loading, error, reload } = useDocuments()
  const [picker,setPicker] = useState('')
  const toggle = row => setSources(prev => prev.some(s=>s.id===row.id && s.archive===row.archive)
    ? prev.filter(s=>s.id!==row.id || s.archive!==row.archive) : [...prev,row])
  const records = interviews.filter(r=>r.mode!=='simulation').map(r=>({id:r.id,name:r.title,archive:true,kind:'旧访谈',info:fmtTime(r.createdAt)}))
  const files = rows.map(r=>({id:r.id,name:r.name,archive:false,kind:r.kind || '文档',info:[r.family,r.kind,formatName(r.format)].filter(Boolean).join(' · ')}))
  return h('div',{className:'pw-prep-picks'},
    h('div',{className:'pw-tools'},...['file','record'].map(type=>h(Button,{key:type,disabled:busy,onClick:()=>setPicker(type)},
      (type==='file'?'选择文件':'选择已有记录')+'（'+sources.filter(s=>s.archive===(type==='record')).length+'）'))),
    sources.length>0
      ? h('ul',{className:'pw-prep-list'},sources.map(s=>h('li',{key:(s.archive?'r:':'f:')+s.id},
        h('span',{className:'pw-prep-name',title:s.name},s.name),
        h('button',{type:'button',className:'pw-prep-remove',title:'不再引用', 'aria-label':'不再引用 '+s.name,onClick:()=>toggle(s)},'✕'))))
      : h('p',{className:'pw-doc-hint'},'选择要引用的文件或记录后，再点「开始访谈」。'),
    picker && h(SourcePicker,{title:picker==='file'?'选择文件':'选择已有记录',rows:picker==='file'?files:records,selected:sources,toggle,onClose:()=>setPicker(''),
      loading:picker==='file' && loading,error:picker==='file' && error,retry:reload}))
}

function InterviewLanding({ onStart, busy, respondents, interviews }) {
  const [title, setTitle] = useState('')
  const [mode, setMode] = useState('human')
  const [references, setReferences] = useState(false)
  // 已选资料由新建页持有：反复开合「引用文件」不会丢选择。
  const [sources, setSources] = useState([])
  const [progress, setProgress] = useState(null)
  // 第一次展开后才挂载资料面板，首页初始不多打一次文档列表请求。
  const [panelReady, setPanelReady] = useState(false)
  const [respondentId, setRespondentId] = useState(respondents[0]?.id ?? '')
  const panelRef = useRef(null)

  React.useLayoutEffect(() => {
    if (panelRef.current) panelRef.current.inert = !references
  }, [references, panelReady])

  const toggleReferences = () => {
    setPanelReady(true)
    setReferences(open => !open)
  }

  /* 引用资料和直接开场共用这一个按钮，位置不随面板开合移动。 */
  const start = (autoCall = false) => {
    if (mode === 'human' && sources.length) {
      setProgress(null)
      onStart({ title, mode:'human', autoCall: Boolean(autoCall), sources: sources.map(({id,archive,kind}) => ({id,archive,kind,access:'use'})) }, setProgress)
      return
    }
    onStart({ title, mode, respondentId, autoCall: mode === 'human' && Boolean(autoCall) })
  }
  const startingWithSources = mode === 'human' && sources.length > 0 && busy
  /* 展开面板却没选资料时按钮置灰：此时没有资料可带，也避免误开一场空访谈。 */
  const missingSources = mode === 'human' && references && !sources.length

  const modeCard = (value, index, name, desc, disabled) => {
    const active = mode === value
    return h('button', {
      type: 'button', disabled,
      onClick: () => !disabled && setMode(value),
      className: 'pw-card',
      style: {
        flex: 1, textAlign: 'left', cursor: disabled ? 'not-allowed' : 'pointer',
        background: active ? T.accentMist : T.card,
        border: `1px solid ${active ? '#bc858f' : T.line}`,
        borderRadius: T.cardRadius, padding: '26px 24px 24px',
        display: 'flex', flexDirection: 'column', gap: 12, opacity: disabled ? .55 : 1,
        boxShadow: active
          ? 'inset 0 0 0 4px ' + T.accentMist + ', inset 0 0 0 5px #e3bcc3'
          : 'inset 0 0 0 4px #ffffff, inset 0 0 0 5px #dee1e5',
      },
    },
      h('div', { style: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', height: 26 } },
        h('span', { style: { fontFamily: T.sans, fontSize: 12, color: T.accent, letterSpacing: '.18em' } }, index),
        h('div', {
          style: {
            display: 'flex', alignItems: 'center',
            opacity: active || disabled ? 1 : 0,
            transform: active || disabled ? 'translateX(0)' : 'translateX(8px)',
            transition: 'opacity .26s ease, transform .3s cubic-bezier(.22,1,.36,1)',
          },
        }, h(Pill, { tone: active ? 'accent' : 'neutral', children: disabled ? '下一版' : '已选择' })),
      ),
      h('div', { style: { fontFamily: T.sans, fontSize: 19, fontWeight: 600, color: T.ink, letterSpacing: '.01em' } }, name),
      h('div', { style: { fontFamily: T.sans, fontSize: 14, color: T.muted, lineHeight: 1.8 } }, desc),
    )
  }

  const card = (children, padding = '30px 26px') => h('div', {
    style: { background: T.card, border: `1px solid ${T.line}`, borderRadius: T.cardRadius, padding },
  }, children)

  const eyebrow = (text) => h('div', {
    style: { fontFamily: T.sans, fontSize: 11, letterSpacing: '.24em', color: T.accent, marginBottom: 14 },
  }, text)

  const belief = (index, title, text) => h('div', {
    key: index,
    style: { padding: '16px 0', borderTop: `1px solid ${T.lineSoft}` },
  },
    h('div', { style: { display: 'flex', alignItems: 'baseline', gap: 12 } },
      h('span', { style: { fontFamily: T.sans, fontSize: 12.5, color: T.accent, letterSpacing: '.1em' } }, index),
      h('span', { style: { fontFamily: T.sans, fontSize: 14, fontWeight: 600, color: T.inkSoft } }, title),
    ),
    h('div', { style: { fontFamily: T.sans, fontSize: 12.5, lineHeight: 1.9, color: T.muted, margin: '6px 0 0 26px' } }, text),
  )

  const guide = h('aside', { style: { display: 'flex', flexDirection: 'column', gap: 20 } },
    h('div', {
      style: {
        background: T.night, color: '#ede9e3', borderRadius: T.cardRadius, padding: '32px 28px',
        boxShadow: '0 24px 48px -34px rgba(27,29,33,.8)',
        border: '1px solid rgba(125,48,59,.35)',
      },
    },
      h('div', {
        style: { fontFamily: T.sans, fontSize: 11, letterSpacing: '.24em', color: '#b9b2a9', marginBottom: 16 },
      }, '什么是 parable'),
      h('div', { style: { fontFamily: T.sans, fontSize: 19, lineHeight: 1.95, letterSpacing: '.03em', marginBottom: 14 } },
        h('strong', { style: { fontFamily: T.brand, fontWeight: 600 } }, 'parable，家族寓言'),
        h('br'),
        '通过经历传承智慧。'),
      h('div', { style: { fontFamily: T.sans, fontSize: 13.5, lineHeight: 1.95, color: 'rgba(237,233,227,.72)' } },
        '企业可以继承，财富可以安排；塑造一位创始人的经历与判断，只有被讲述，才能传下去。'),
    ),
    // 右栏按自身内容排列，展开资料选择不会改变两张卡片之间的距离。
    h('div', null,
      card([
        eyebrow('我们期待'),
        belief('01', '重新发现创始人的智慧', '从具体经历里，发现传承愿景的本质。'),
        belief('02', '让故事承担教化', '保留困境、犹豫与教训，不把故事标签化。'),
        belief('03', '走向家族共同的未来', '让「为什么珍视这些原则」成为家族对话与治理的起点。'),
      ], '26px 26px 22px')),
  )

  return h('div', {
    className: 'pw-fade pw-landing',
    style: { flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', padding: '8px 0' },
  },
    h('div', { style: { width: '100%', maxWidth: 1160 } },
    h('div', { className: 'pw-landing-grid' },
      h('div', { style: { minWidth: 0, display: 'flex', flexDirection: 'column' } },
        h('div', { style: { fontFamily: T.sans, fontSize: 11.5, letterSpacing: '.28em', color: T.accent, textTransform: 'uppercase', marginBottom: 14 } }, 'Pre-Interview'),
        h('h2', { style: { fontFamily: T.sans, fontSize: 33, fontWeight: 600, margin: '0 0 16px', color: T.ink, letterSpacing: '.02em' } }, '开始一场预访谈'),
        h('p', { style: { fontFamily: T.sans, fontSize: 15.5, color: T.muted, lineHeight: 2, margin: 0, maxWidth: 560 } },
          '陪家族企业创始人回望走过的路，把一生积累的经验、判断与精神，留给下一代。'),
        h(OrnamentRule, { style: { margin: '20px 0 24px' } }),
        h('div', { style: { display: 'flex', gap: 18, marginBottom: 30 } },
          modeCard('human', '01', '真人访谈', '由采访者提问，您本人作答。'),
          modeCard('simulation', '02', '模拟访谈', '由本地人物或 Jobs 语料扮演受访者，用来检验采访者。'),
        ),
        h('div', {
          className: 'pw-reveal' + (mode === 'simulation' ? ' is-open' : ''),
          'aria-hidden': mode !== 'simulation',
        },
          h('div', null,
            h('div', { style: { display: 'flex', alignItems: 'center', gap: 14, paddingBottom: 24 } },
              h('span', {
                style: { fontFamily: T.sans, fontSize: 13, color: T.muted, whiteSpace: 'nowrap' },
                title: '模拟回答由模型生成，不代表本人观点',
              }, '模拟受访者'),
              h('select', {
                className: 'pw-input', value: respondentId,
                onChange: (event) => setRespondentId(event.target.value),
                style: {
                  flex: 1, minWidth: 0, fontFamily: T.sans, fontSize: 15, color: T.ink,
                  background: T.card, border: `1px solid ${T.line}`, borderRadius: T.controlRadius,
                  padding: '11px 14px', transition: 'border-color .18s ease, box-shadow .18s ease',
                },
              }, respondents.map((item) => h('option', { key: item.id, value: item.id }, item.name))),
            ),
          ),
        ),
        h('div', null,
          h(Label, { hint: '可留空' }, '访谈名称'),
          h('input', {
            className: 'pw-input', value: title, maxLength: 120,
            onChange: (event) => setTitle(event.target.value),
            placeholder: '例如：我的创业经历与传承期待',
            style: {
              width: '100%', fontFamily: T.sans, fontSize: 16, color: T.ink,
              background: T.card, border: `1px solid ${T.line}`, borderRadius: 12,
              padding: '14px 16px', transition: 'border-color .18s ease, box-shadow .18s ease',
            },
          }),
        ),
        h('div', { className:'pw-start-actions' },
          mode === 'human' && h(Button, {
            variant: 'ghost',
            'aria-expanded': references, 'aria-controls': 'pw-references',
            title: '引用文档库里的文件或过往访谈，作为这次访前的材料',
            onClick: toggleReferences,
            // 次要动作也用红色系：未展开是红字红边，展开后填成淡红，和右侧主按钮拉开层次。
            style: references
              ? { background: T.accentWash, color: T.accentDeep, borderColor: '#bc858f' }
              : { background: T.card, color: T.accent, borderColor: '#bc858f' },
          }, sources.length ? `引用文件（${sources.length}）` : '引用文件'),
          h('div', { style: { marginLeft: 'auto', display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' } },
            mode === 'human' && h(Button, {
              variant: 'accent',
              disabled: busy || missingSources,
              title: missingSources ? '先选择要引用的文件或记录' : '创建访谈并直接进入免手点电话语音模式',
              onClick: () => start(true),
            }, '电话访谈 ↗'),
            h(Button, {
              variant: 'primary', disabled: busy || missingSources, onClick: () => start(false),
              title: missingSources ? '先选择要引用的文件或记录' : undefined,
            },
              startingWithSources ? '正在准备访谈…' : busy ? '正在创建…' : '开始访谈', h('span', { 'aria-hidden': true }, '↗')),
          ),
        ),
        startingWithSources && h('p', { role:'status', className:'pw-doc-hint' }, preparationProgress(progress)),
        startingWithSources && progress?.stage === 'brief' && progress.text && h('p', { style:{ whiteSpace:'pre-wrap' } }, progress.text),
        mode === 'human' && h('div', {
          id: 'pw-references', ref: panelRef, 'aria-hidden': !references,
          className: 'pw-reveal' + (references ? ' is-open' : ''),
        }, h('div', null, panelReady && h(PreparationForm, { interviews, busy, sources, setSources }))),
      ),
      guide,
    ),
    ),
  )
}

function MessageBubble({ interviewId, message, animate, streaming, index, questionNo, respondentName }) {
  const text = message.content
  const [visible, setVisible] = useState(0)
  const [skip, setSkip] = useState(() => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false)
  useEffect(() => {
    if (!animate || skip || visible >= text.length) return
    const timer = setTimeout(() => setVisible(visible + 1), 1000 / 15)
    return () => clearTimeout(timer)
  }, [animate, skip, visible, text.length])
  const revealing = animate && !skip && visible < text.length
  const isUnknown = message.actor === 'unknown'
  const isInterviewer = message.actor === 'interviewer'
  return h('article', {
    id: message.id ? `msg-${message.id}` : undefined,
    className: animate ? undefined : 'pw-fade',
    title: revealing ? '双击立即显示全文' : undefined,
    onDoubleClick: revealing ? () => setSkip(true) : undefined,
    style: { display: 'flex', gap: 14, alignItems: 'flex-start', marginBottom: 26, scrollMarginTop: 12 },
  },
    h('div', {
      style: {
        flex: '0 0 auto', width: 34, height: 34, borderRadius: 12,
        display: 'flex', alignItems: 'center', justifyContent: 'center',
        fontFamily: T.sans, fontSize: 14, fontWeight: 600,
        background: isUnknown ? '#eceef0' : isInterviewer ? T.accent : T.accentMist,
        color: isUnknown ? '#5f656e' : isInterviewer ? '#ffffff' : '#5e2029',
        border: `1px solid ${isUnknown ? '#eceef0' : isInterviewer ? T.accent : '#e3bcc3'}`,
      },
    }, isUnknown ? '记' : isInterviewer ? '问' : '答'),
    h('div', { style: { flex: 1, minWidth: 0 } },
      h('div', { style: { display: 'flex', alignItems: 'baseline', gap: 10, marginBottom: 7 } },
        h('span', { style: { fontFamily: T.sans, fontSize: 12.5, fontWeight: 600, color: T.inkSoft } },
          isUnknown ? '原始记录' : isInterviewer ? `采访者 · 第 ${questionNo} 轮` : (respondentName || '受访者')),
        h('span', { style: { fontFamily: T.sans, fontSize: 11.5, color: T.faint } }, streaming ? '正在生成…' : fmtTime(message.at)),
      ),
      h('div', {
        style: {
          background: isUnknown ? '#fafafb' : isInterviewer ? T.card : '#f7f8f9',
          border: `1px solid ${isUnknown ? T.lineSoft : isInterviewer ? T.line : T.lineSoft}`,
          borderRadius: T.cardRadius, padding: '18px 20px',
          fontFamily: T.sans, fontSize: 14.5, lineHeight: 1.95, color: T.ink,
          whiteSpace: 'pre-wrap', wordBreak: 'break-word',
        },
      }, revealing ? text.slice(0,visible) : text,
      (revealing || streaming) ? h('span', {className:'pw-caret','aria-hidden':true}) : null,
      interviewId && message.audio?.id
        ? h(AudioReplayBar, { interviewId, audio: message.audio })
        : null),
      message.visionStale === true
        ? h('p', {style:{fontSize:12,color:T.inkSoft}}, '本轮愿景状态未更新，访谈正文已保存。')
        : null,
    ),
  )
}

const STAGE_TONE = { 经历探询: 'slate', 张力挑战: 'warning', 实践取舍: 'green' }
/** 旧记录里的阶段名，只做显示兼容。 */
const STAGE_ALIAS = { 陈述: '经历探询', 张力: '张力挑战', 实践: '实践取舍' }
const stageName = (value) => STAGE_ALIAS[value] ?? value
const ACTION_LABEL = {
  summarize: '小结',
  switch: '收束转向',
  pause: '暂停',
  end: '结束',
}
/** action 缺失时用 action 反推阶段，兼容旧记录或标记解析失败后补回的数据。 */
const ACTION_STAGE = { experience: '经历探询', major_question: '张力挑战', rule: '实践取舍' }
const SKILL_LABEL = {
  core_vision_sensing: '愿景察觉',
  experience_probing: '经历追问',
  contradiction_testing: '张力检验',
  rule_formulation: '规则探索',
  switch: '收束转向',
  clarify: '澄清', // 仅为旧记录显示；action 已取消，新对话不会再产生
  pause: '暂停',
  end: '结束',
}

const STATUS_LABEL = { pending: '待谈', discussing: '在谈', clear: '清晰', paused: '暂停', withdrawn: '撤回' }
const IMPACT_LABEL = {
  adds: '补充', changes: '修正', clarifies: '澄清', no_change: '无变化', new_vision: '新主线', pause: '暂停',
}

/** 本场聚焦与愿景，逐条展开查看理解和来源。 */
function VisionPanel({ state, stage }) {
  const [open, setOpen] = useState(false)
  const [expanded, setExpanded] = useState(null)

  const visions = Array.isArray(state?.visions) ? state.visions.filter((item) => item.status !== 'withdrawn') : []
  const active = visions.find((item) => item.id === state?.activeVisionId)
  const dot = (status) => ({
    display: 'inline-block', width: 6, height: 6, borderRadius: 999, marginTop: 8, flex: '0 0 auto',
    background: status === 'clear' ? T.green : status === 'discussing' ? T.accent : '#6e747d',
  })

  return h('div', null,
    h('div', {
      style: {
        display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10,
        border: `1px solid ${T.line}`, borderRadius: 12, background: '#fafafb', padding: '10px 14px',
      },
    },
      h('div', { style: { display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 } },
        h('span', { style: { fontFamily: T.sans, fontSize: 10, letterSpacing: '.22em', color: T.accent, textTransform: 'uppercase', whiteSpace: 'nowrap' } }, '采访者'),
        stage ? h(Pill, { tone: STAGE_TONE[stageName(stage)] ?? 'neutral', children: stageName(stage) }) : null,
        h('span', {
          style: {
            fontFamily: T.sans, fontSize: 11.5, color: T.muted, minWidth: 0,
            overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
          },
        }, active ? `当前聚焦：${active.keyword}` : '当前聚焦：未定'),
      ),
      h('button', {
        type: 'button',
        onClick: () => setOpen(!open), 'aria-expanded':open,
        style: {
          background: 'transparent', border: 'none', padding: 0, cursor: 'pointer',
          fontFamily: T.sans, fontSize: 11, color: open ? T.faint : T.accent, whiteSpace: 'nowrap',
        },
      }, open ? '收起' : `愿景 ${visions.length}`),
    ),
    open
      ? h('div', {
        style: {
          marginTop: 8,
          border: `1px solid ${T.line}`, borderRadius: 12, background: '#fafafb',
          padding: '12px 14px',
        },
      },
        h('div', { style: { fontFamily: T.sans, fontSize: 10, letterSpacing: '.24em', color: T.muted, marginBottom: 6 } }, '传承愿景'),
        visions.length
          ? visions.map((vision) => {
            const isOpen = expanded === vision.id
            const count = (vision.understanding ?? []).length
            const edits = (vision.history ?? []).length
            return h('div', {
              key: vision.id,
              style: {
                borderTop: `1px solid ${T.lineSoft}`,
                ...(vision.id === state?.activeVisionId ? { boxShadow: `inset 2px 0 0 ${T.accent}`, paddingLeft: 8 } : {}),
              },
            },
              h('button', {
                type: 'button',
                onClick: () => setExpanded(isOpen ? null : vision.id),
                style: {
                  display: 'flex', alignItems: 'baseline', gap: 8, width: '100%',
                  background: 'transparent', border: 'none', padding: '8px 0', cursor: 'pointer', textAlign: 'left',
                },
              },
                h('span', { style: dot(vision.status) }),
                h('span', { style: { fontFamily: T.sans, fontSize: 13.5, color: T.ink } }, vision.keyword),
                h('span', { style: { fontFamily: T.sans, fontSize: 10.5, color: T.faint } }, STATUS_LABEL[vision.status] ?? vision.status),
                h('span', { style: { fontFamily: T.sans, fontSize: 10.5, color: T.faint, marginLeft: 'auto' } },
                  `${count} 理解 · 改 ${edits}`),
                h('span', { style: { fontFamily: T.sans, fontSize: 11, color: T.accent } }, isOpen ? '−' : '+'),
              ),
              isOpen
                ? h('div', { style: { padding: '0 0 10px 14px' } },
                  vision.tension
                    ? h('div', { style: { fontFamily: T.sans, fontSize: 11.5, color: T.muted, lineHeight: 1.7, marginBottom: 8 } }, `张力：${vision.tension}`)
                    : null,
                  count
                    ? (vision.understanding ?? []).map((entry) => h('div', { key: entry.id, style: { marginBottom: 8 } },
                      h('div', { style: { fontFamily: T.sans, fontSize: 11.5, lineHeight: 1.75, color: T.inkSoft } }, entry.text),
                      h('div', { style: { fontFamily: T.sans, fontSize: 10, color: T.faint, marginTop: 3 } },
                        `来源 ${(entry.sources ?? []).length} 条 · ${entry.kind === 'explicit' ? '他明确说过' : '采访者推断'}`),
                    ))
                    : h('div', { style: { fontFamily: T.sans, fontSize: 11, color: T.faint } }, '还没有成形理解。'),
                )
                : null,
            )
          })
          : h('div', { style: { fontFamily: T.sans, fontSize: 12, color: T.faint, lineHeight: 1.7 } }, '还没有识别出传承愿景。'),
      )
      : null,
  )
}

/** 已保存的当轮采访者小结。 */
function TraceCard({ item }) {
  const [open, setOpen] = useState(false)
  const trace = item.trace

  if (!trace) {
    return h('div', {
      style: {
        border: `1px dashed ${T.lineSoft}`, borderRadius: T.controlRadius, padding: '10px 12px',
        fontFamily: T.sans, fontSize: 11.5, color: T.faint, lineHeight: 1.7,
      },
    }, '这一轮暂无可查看的小结。')
  }

  const relation = trace.relation
  const state = item.message?.visionState
  const keywordOf = (id) => (state?.visions ?? []).find((vision) => vision.id === id)?.keyword ?? ''
  const focus = keywordOf(state?.activeVisionId)
  const offFocus = (trace.changed ?? [])
    .filter((id) => id !== state?.activeVisionId)
    .map(keywordOf)
    .filter(Boolean)

  const stageLabel = stageName(trace.stage) || ACTION_STAGE[trace.action] || ''
  return h('div', {
    style: { border: `1px solid ${T.line}`, borderRadius: T.controlRadius, background: T.card, padding: '10px 12px' },
  },
    h('div', { style: { display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap', marginBottom: 6 } },
      h('span', { style: { fontFamily: T.sans, fontSize: 11, color: T.faint } }, `第 ${item.round} 轮`),
      stageLabel ? h(Pill, { tone: STAGE_TONE[stageLabel] ?? 'neutral', children: stageLabel }) : null,
      !stageLabel && ACTION_LABEL[trace.action]
        ? h(Pill, { tone: 'neutral', children: ACTION_LABEL[trace.action] })
        : null,
      !stageLabel && !ACTION_LABEL[trace.action] && ['switch', 'pause', 'end'].includes(trace.skill)
        ? h(Pill, { tone: 'neutral', children: SKILL_LABEL[trace.skill] })
        : null,
      !stageLabel && !ACTION_LABEL[trace.action] && !['switch', 'pause', 'end'].includes(trace.skill)
        && (trace.skill && trace.skill !== 'core_vision_sensing')
        ? h('span', {
          style: { fontFamily: T.sans, fontSize: 11, color: T.muted },
        }, `方法：${SKILL_LABEL[trace.skill] ?? trace.skill}`)
        : null,
      trace.coreVisionSensing
        ? h('span', {
          title: trace.visionAdded ? '本轮新识别或加深了愿景' : '本轮顺带更新了愿景理解',
          style: {
            fontFamily: T.sans, fontSize: 10.5, letterSpacing: '.04em',
            color: trace.visionAdded ? T.accent : '#6e747d',
          },
        }, trace.visionAdded ? '◈ 愿景察觉' : '◇ 愿景察觉')
        : null,
      trace.stale
        ? h('span', { style: { fontFamily: T.sans, fontSize: 10.5, color: T.faint, marginLeft: 'auto' } }, '待更新')
        : null,
    ),
    focus
      ? h('div', { style: { fontFamily: T.sans, fontSize: 11.5, color: T.muted, lineHeight: 1.6, marginBottom: 4 } },
        `聚焦：${focus}`)
      : null,
    offFocus.length
      ? h('div', { style: { fontFamily: T.sans, fontSize: 11, color: '#7d303b', lineHeight: 1.6, marginBottom: 4 } },
        `顺带更新：${offFocus.join('、')}`)
      : null,
    relation?.summary
      ? h('div', { style: { fontFamily: T.sans, fontSize: 11.5, color: T.muted, lineHeight: 1.6, marginBottom: 6 } },
        `${IMPACT_LABEL[relation.impact] ?? '变化'}：${relation.summary}`)
      : null,
    trace.thinking
      ? h('div', null,
        h('button', {
          type: 'button',
          onClick: () => setOpen(!open),
          style: {
            background: 'transparent', border: 'none', padding: 0, cursor: 'pointer',
            fontFamily: T.sans, fontSize: 11, color: open ? T.faint : T.accent,
          },
        }, open ? '收起思考' : '展开思考'),
        open
          ? h('div', {
            style: {
              fontFamily: T.sans, fontSize: 12, lineHeight: 1.85, color: T.muted,
              marginTop: 6, whiteSpace: 'pre-wrap', borderTop: `1px dashed ${T.lineSoft}`, paddingTop: 8,
            },
          }, trace.thinking)
          : null,
      )
      : null,
  )
}

function speechError(code, detail) {
  return ({
    NotAllowedError:'麦克风权限被拒绝，请检查系统和浏览器权限。',
    NotReadableError:'无法读取麦克风，请检查设备连接和占用情况。',
    NotFoundError:'没有找到麦克风。',
  })[code] ?? detail ?? '语音输入失败，可重试或使用键盘。'
}

// DSH speech.transcribe accepts 16 kHz mono PCM16 WAV.
async function recordingAsWave(blob, seconds) {
  const decoder = new AudioContext()
  let audio
  try { audio = await decoder.decodeAudioData(await blob.arrayBuffer()) }
  finally { await decoder.close() }
  const offline = new OfflineAudioContext(1, Math.max(1, Math.floor(Math.min(audio.duration, seconds) * 16000)), 16000)
  const source = offline.createBufferSource()
  source.buffer = audio
  source.connect(offline.destination)
  source.start()
  const samples = (await offline.startRendering()).getChannelData(0)
  const wave = new DataView(new ArrayBuffer(44 + samples.length * 2))
  const tag = (offset, text) => [...text].forEach((char,i) => wave.setUint8(offset+i,char.charCodeAt(0)))
  tag(0,'RIFF')
  wave.setUint32(4,wave.byteLength-8,true)
  tag(8,'WAVE')
  tag(12,'fmt ')
  wave.setUint32(16,16,true)
  wave.setUint16(20,1,true)
  wave.setUint16(22,1,true)
  wave.setUint32(24,16000,true)
  wave.setUint32(28,32000,true)
  wave.setUint16(32,2,true)
  wave.setUint16(34,16,true)
  tag(36,'data')
  wave.setUint32(40,samples.length*2,true)
  for (let i=0;i<samples.length;i++) {
    const value = Math.max(-1,Math.min(1,samples[i]))
    wave.setInt16(44+i*2,value*(value<0?32768:32767),true)
  }
  return wave.buffer
}

function useLocalVoice(onText, sessionKey) {
  const [voicePhase, setVoicePhase] = useState('')
  const [voiceNote, setVoiceNote] = useState('')
  const recorder = useRef(null)

  function finishVoice(run, note = '') {
    if (recorder.current !== run) return false
    recorder.current = null
    clearTimeout(run.timer)
    setVoicePhase('')
    setVoiceNote(note)
    return true
  }

  async function startLocalVoice(run) {
    if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder)
      throw new Error('当前页面无法录音，请检查麦克风权限，或使用 DSH 桌面端、本机回环地址或 HTTPS。')
    const {maxDurationSeconds, maxAudioBytes} = await api('/voice', {signal:run.abort.signal})
    if (recorder.current !== run) return
    const stream = await navigator.mediaDevices.getUserMedia({audio:true})
    const stopTracks = () => stream.getTracks().forEach(track => track.stop())
    run.release = stopTracks
    if (recorder.current !== run) { stopTracks(); return }
    const chunks = []
    const media = new MediaRecorder(stream)
    const seconds = Math.min(maxDurationSeconds, Math.floor((maxAudioBytes - 44) / 32000))
    if (seconds < 1) throw new Error('本地转写服务的录音上限过低。')
    run.stop = () => { if (media.state === 'recording') media.stop() }
    media.ondataavailable = event => { if (event.data.size) chunks.push(event.data) }
    media.onerror = () => { stopTracks(); finishVoice(run, '录音中断，请重新录制。') }
    media.onstop = async () => {
      stopTracks()
      if (recorder.current !== run) return
      clearTimeout(run.timer)
      setVoicePhase('finishing')
      try {
        if (!chunks.length) throw new Error('录音为空，请重试。')
        const audio = await recordingAsWave(new Blob(chunks, {type:media.mimeType}), seconds)
        if (recorder.current !== run) return
        const result = await api('/voice', {method:'POST', body:audio, headers:{'content-type':'audio/wav'}, signal:run.abort.signal})
        if (recorder.current !== run) return
        const text = result.text?.trim()
        if (text) run.onText(text)
        finishVoice(run, text ? '已在本机转写，可编辑后再保存。' : '没有识别到语音。')
      } catch (error) {
        finishVoice(run, error.message)
      }
    }
    media.start()
    setVoicePhase('recording')
    run.timer = setTimeout(stopListening, seconds * 1000)
  }

  function stopListening() {
    const run = recorder.current
    if (!run?.stop || run.stopping) return
    run.stopping = true
    setVoicePhase('finishing')
    try { run.stop() } catch {
      run.release?.()
      finishVoice(run, '录音已中断，已保留识别到的文字。')
    }
  }

  async function startListening() {
    if (recorder.current) return
    const run = {abort:new AbortController(), onText}
    recorder.current = run
    setVoicePhase('starting')
    setVoiceNote('')
    try {
      await startLocalVoice(run)
    } catch (error) {
      try { run.release?.() } catch { /* 已关闭 */ }
      finishVoice(run, speechError(error.name, error.message))
    }
  }

  useEffect(() => () => {
    const run = recorder.current
    recorder.current = null
    clearTimeout(run?.timer)
    run?.abort.abort()
    try { run?.release?.() } catch { /* 页面已离开 */ }
  }, [sessionKey])

  return {voicePhase, voiceNote, setVoiceNote, startListening, stopListening, recorder}
}

function LocalVoiceButton({voice, disabled, label = '语音输入'}) {
  const {voicePhase, startListening, stopListening} = voice
  const listening = voicePhase === 'recording'
  return h(Button, {
    size:'sm',
    title:listening ? '停止录音并转写' : '本地 SenseVoice 转写',
    onClick:listening ? stopListening : startListening,
    disabled:!listening && (disabled || Boolean(voicePhase)),
  }, listening ? '停止并转写' : voicePhase === 'starting' ? '准备录音…' : voicePhase === 'finishing' ? '转写中…' : label)
}

/* ------------------------------------------------------------------ *
 * 电话语音访谈（流式首句播报 · 5–10s 回忆停顿保护 · 防回声打断 · 原声归档）
 * ------------------------------------------------------------------ */

const CALL_EOU_DEFAULTS = {
  segmentSilenceMs: 950,
  completeSilenceMs: 2600,
  thinkingSilenceMs: 9500,
  graceMs: 1400,
  bargeInHoldMs: 580,
  headsetBargeInHoldMs: 320,
  generatingBargeInHoldMs: 760,
  echoGuardWindowMs: 550,
}

const CALL_EXPLICIT_FINISH = /(?:我说完了|就说这么多|大概就是这样|基本上就是这样|没有别的了|就这些吧?|你继续问吧?|问下一个吧?|下一个问题)[。！？!?.…\s]*$/
const CALL_SHORT_COMPLETE = /^(?:对|是的|对的|没错|好|好的|可以|可以的|行|没问题|没有|没有了|不清楚|记不清了|不记得了|忘了|算了|不想谈|先跳过)[呀啊吧呢啦嘛。！？!?.…\s]*$/
const CALL_OPEN_PUNCT = /[，、：；——…~,\-:;]$|\.{2,}$/
const CALL_TRAILING_FILLER = /(?:嗯+|啊+|呃+|哦+|唉+|诶+|那个|这个|就是|就是说|怎么说呢?|怎么讲呢?|其实|说白了|坦白讲|老实说|说实话|你想想?)$/
const CALL_TRAILING_CONJ = /(?:因为|所以|但是|可是|不过|然而|而且|并且|或者|还是|如果|要是|假如|既然|虽然|尽管|哪怕|只要|只有|除非|不论|不管|后来|当时|那时候|那一年|当年|起初|一开始|结果|首先|第一|第二|第三|一方面|另一方面|比如|例如|就像|包括)$/
const CALL_TRAILING_DANGLING = /(?:地|得|着|把|被|给|在|向|往|从|对于|关于|按照|根据|跟|和|与|同|让|叫|使|觉得|认为|希望|担心|害怕|记得|想起|想到|决定|打算|准备|开始|继续)$/

function formatAudioDuration(ms) {
  const totalSec = Math.max(1, Math.round((Number(ms) || 0) / 1000))
  const min = Math.floor(totalSec / 60)
  const sec = totalSec % 60
  return `${String(min).padStart(2, '0')}:${String(sec).padStart(2, '0')}`
}

function countClientContentChars(text) {
  return (String(text ?? '').match(/[\u4e00-\u9fffA-Za-z0-9]/g) ?? []).length
}

function splitClientSentences(rawText, flushAll = false) {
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
    if (countClientContentChars(piece) >= 8) {
      sentences.push(piece.trim())
      carry = ''
      consumedLength = endPos
    } else {
      carry = piece
    }
  }

  if (flushAll) {
    const rest = source.slice(consumedLength).trim()
    if (rest) {
      if (sentences.length > 0 && countClientContentChars(rest) < 4) {
        sentences[sentences.length - 1] = `${sentences[sentences.length - 1]} ${rest}`.trim()
      } else {
        sentences.push(rest)
      }
    }
    consumedLength = source.length
  }

  return { sentences: sentences.filter(Boolean), consumedLength }
}

function AudioReplayBar({ interviewId, audio }) {
  if (!interviewId || !audio?.id) return null
  const src = `/parable-api/interviews/${encodeURIComponent(interviewId)}/audio/${encodeURIComponent(audio.id)}`
  return h('div', { className: 'pw-audio-bar' },
    h('span', {
      style: { fontFamily: T.sans, fontSize: 11.5, color: T.accentDeep, fontWeight: 500 },
    }, `原声录音 · ${formatAudioDuration(audio.durationMs)}${audio.segments > 1 ? `（${audio.segments} 段连录）` : ''}`),
    h('audio', {
      controls: true,
      preload: 'none',
      src,
      'aria-label': '播放本轮受访者原声录音',
    }),
  )
}

function evaluateClientTurnEou(rawText, silenceMs, transcribingCount, customConfig) {
  const cfg = { ...CALL_EOU_DEFAULTS, ...(customConfig ?? {}) }
  const text = String(rawText ?? '').trim()
  if (transcribingCount > 0) {
    const total = cfg.thinkingSilenceMs + cfg.graceMs
    return { status: 'transcribing', isThinkingPause: true, inGrace: false, shouldCommit: false, requiredSilenceMs: cfg.thinkingSilenceMs, graceMs: cfg.graceMs, remainingMs: total, progress: 0, reason: '正在后台转写刚说出的片段…' }
  }
  if (!text) {
    const total = cfg.thinkingSilenceMs + cfg.graceMs
    return { status: 'empty', isThinkingPause: false, inGrace: false, shouldCommit: false, requiredSilenceMs: cfg.thinkingSilenceMs, graceMs: cfg.graceMs, remainingMs: total, progress: 0, reason: '请直接开口讲述，停顿回忆时不会抢答' }
  }

  let isThinkingPause = false
  let requiredSilenceMs = cfg.completeSilenceMs
  let reason = '语义已完整'

  if (CALL_EXPLICIT_FINISH.test(text)) {
    requiredSilenceMs = 1100
    reason = '识别到结束提示语'
  } else if (CALL_OPEN_PUNCT.test(text)) {
    isThinkingPause = true
    requiredSilenceMs = cfg.thinkingSilenceMs
    reason = '句末未闭合，保护回忆停顿'
  } else {
    const core = text.replace(/[。！？!?.…\s]+$/g, '')
    const chars = countClientContentChars(core)
    if (CALL_TRAILING_FILLER.test(core)) {
      isThinkingPause = true
      requiredSilenceMs = cfg.thinkingSilenceMs
      reason = '检测到思考语气词，请慢慢回忆'
    } else if (CALL_TRAILING_CONJ.test(core)) {
      isThinkingPause = true
      requiredSilenceMs = cfg.thinkingSilenceMs
      reason = '检测到转折或时间引出词，等待下文'
    } else if (CALL_TRAILING_DANGLING.test(core)) {
      isThinkingPause = true
      requiredSilenceMs = cfg.thinkingSilenceMs
      reason = '半句尚未说完，保留长停顿窗口'
    } else if (chars < 8 && !CALL_SHORT_COMPLETE.test(text)) {
      isThinkingPause = true
      requiredSilenceMs = cfg.thinkingSilenceMs
      reason = '话头刚展开，等待继续讲述'
    }
  }

  const total = requiredSilenceMs + cfg.graceMs
  const shouldCommit = silenceMs >= total
  const inGrace = !shouldCommit && silenceMs >= requiredSilenceMs
  const remainingMs = Math.max(0, total - silenceMs)
  const progress = inGrace ? Math.min(1, Math.max(0, (silenceMs - requiredSilenceMs) / Math.max(1, cfg.graceMs))) : 0

  return {
    status: isThinkingPause ? 'thinking_pause' : 'complete',
    isThinkingPause,
    inGrace,
    shouldCommit,
    requiredSilenceMs,
    graceMs: cfg.graceMs,
    remainingMs,
    progress,
    reason,
  }
}

function float32ChunksToWav16k(chunks, inputSampleRate) {
  let totalInput = 0
  for (const chunk of chunks) totalInput += chunk.length
  if (!totalInput) return null

  const merged = new Float32Array(totalInput)
  let offset = 0
  for (const chunk of chunks) {
    merged.set(chunk, offset)
    offset += chunk.length
  }

  const targetRate = 16000
  let pcmSamples
  if (!inputSampleRate || inputSampleRate === targetRate) {
    pcmSamples = merged
  } else {
    const ratio = inputSampleRate / targetRate
    const outLen = Math.max(1, Math.floor(merged.length / ratio))
    pcmSamples = new Float32Array(outLen)
    for (let i = 0; i < outLen; i++) {
      const start = Math.floor(i * ratio)
      const end = Math.min(merged.length, Math.max(start + 1, Math.floor((i + 1) * ratio)))
      let sum = 0
      for (let j = start; j < end; j++) sum += merged[j]
      pcmSamples[i] = sum / (end - start)
    }
  }

  const buffer = new ArrayBuffer(44 + pcmSamples.length * 2)
  const view = new DataView(buffer)
  const writeAscii = (pos, str) => {
    for (let i = 0; i < str.length; i++) view.setUint8(pos + i, str.charCodeAt(i))
  }
  writeAscii(0, 'RIFF')
  view.setUint32(4, buffer.byteLength - 8, true)
  writeAscii(8, 'WAVE')
  writeAscii(12, 'fmt ')
  view.setUint32(16, 16, true)
  view.setUint16(20, 1, true)
  view.setUint16(22, 1, true)
  view.setUint32(24, targetRate, true)
  view.setUint32(28, targetRate * 2, true)
  view.setUint16(32, 2, true)
  view.setUint16(34, 16, true)
  writeAscii(36, 'data')
  view.setUint32(40, pcmSamples.length * 2, true)
  for (let i = 0; i < pcmSamples.length; i++) {
    const clamped = Math.max(-1, Math.min(1, pcmSamples[i]))
    view.setInt16(44 + i * 2, clamped < 0 ? clamped * 32768 : clamped * 32767, true)
  }
  return buffer
}

const WORKLET_CODE = [
  'class ParableVoiceCapture extends AudioWorkletProcessor {',
  '  process(inputs) {',
  '    const ch = inputs[0] && inputs[0][0];',
  '    if (ch && ch.length) this.port.postMessage(ch.slice());',
  '    return true;',
  '  }',
  '}',
  'registerProcessor("parable-voice-capture", ParableVoiceCapture);',
].join('\n')

function usePhoneCallSession({ interview, active, busy, streamingQuestionText = '', streamingTurnKey = '', onCommitTurn, onBargeInAbortStep, onResumeStep }) {
  const [phase, setPhase] = useState('idle')
  const [note, setNote] = useState('')
  const [error, setError] = useState('')
  const [turnText, setTurnText] = useState('')
  const [segmentCount, setSegmentCount] = useState(0)
  const [transcribingCount, setTranscribingCount] = useState(0)
  const [eouView, setEouView] = useState(null)
  const [voiceConfig, setVoiceConfig] = useState(null)
  const [echoGuard, setEchoGuard] = useState(true)

  const orbRef = useRef(null)
  const phaseRef = useRef('idle')
  const busyRef = useRef(busy)
  const echoGuardRef = useRef(true)
  const turnTextRef = useRef('')
  const transcribingRef = useRef(0)
  const mergeNextRef = useRef(false)
  const commitingRef = useRef(false)
  const lastSpokenIdRef = useRef('')
  const lastSpeechEndRef = useRef(Date.now())
  const audioOutRef = useRef(null)
  const isSpeakerPlayingRef = useRef(false)
  const speakerStartedAtRef = useRef(0)
  const ttsQueueRef = useRef(null)
  const ttsStreamStateRef = useRef({ turnKey: '', consumedSource: '' })
  const sessionAbortRef = useRef(null)
  const uploadChainRef = useRef(Promise.resolve())
  const captureRef = useRef(null)
  const browserAsrRef = useRef({ recognition: null, buffer: '', networkBlocked: false })

  useEffect(() => { echoGuardRef.current = echoGuard }, [echoGuard])

  const syncPhase = useCallback((next) => {
    phaseRef.current = next
    setPhase(next)
  }, [])

  const syncTurnText = useCallback((next) => {
    turnTextRef.current = next
    setTurnText(next)
  }, [])

  const stopSpeakerOutput = useCallback(() => {
    if (ttsQueueRef.current) {
      ttsQueueRef.current.aborted = true
      ttsQueueRef.current.abort?.abort()
      ttsQueueRef.current = null
    }
    ttsStreamStateRef.current = { turnKey: '', consumedSource: '' }
    isSpeakerPlayingRef.current = false
    if (audioOutRef.current) {
      try {
        audioOutRef.current.pause()
        if (audioOutRef.current.dataset?.blobUrl) URL.revokeObjectURL(audioOutRef.current.dataset.blobUrl)
      } catch {}
      audioOutRef.current = null
    }
    try { window.speechSynthesis?.cancel() } catch {}
  }, [])

  const enqueueSentences = useCallback((sentences, { reset = false } = {}) => {
    const cleanList = (sentences ?? []).map(s => String(s ?? '').trim()).filter(Boolean)
    if (!active) return
    if (reset) stopSpeakerOutput()
    if (!cleanList.length) return

    let q = ttsQueueRef.current
    if (!q || q.aborted) {
      q = { abort: new AbortController(), items: [], running: false, aborted: false }
      ttsQueueRef.current = q
    }

    for (const sentence of cleanList) {
      q.items.push({ text: sentence, fetchPromise: null })
    }

    const startPrefetch = (item) => {
      if (!item || item.fetchPromise || q.aborted) return
      item.fetchPromise = fetch('/parable-api/tts', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ text: item.text }),
        signal: q.abort.signal,
      }).then(async (res) => {
        if (!res.ok) return null
        const blob = await res.blob()
        return blob.size > 0 ? blob : null
      }).catch(() => null)
    }

    startPrefetch(q.items[0])

    if (!q.running) {
      q.running = true
      syncPhase('speaking')
      setNote('采访者正在语音提问（随时连续开口或点「跳过播报」即可打断）')

      ;(async () => {
        while (!q.aborted && q.items.length > 0) {
          const currentItem = q.items.shift()
          startPrefetch(q.items[0])
          const blob = await currentItem.fetchPromise
          if (q.aborted) break

          if (blob) {
            const played = await new Promise((resolve) => {
              const blobUrl = URL.createObjectURL(blob)
              const player = new Audio(blobUrl)
              player.dataset.blobUrl = blobUrl
              audioOutRef.current = player
              isSpeakerPlayingRef.current = true
              speakerStartedAtRef.current = Date.now()
              const done = (ok) => {
                URL.revokeObjectURL(blobUrl)
                if (audioOutRef.current === player) audioOutRef.current = null
                isSpeakerPlayingRef.current = false
                resolve(ok)
              }
              player.onended = () => done(true)
              player.onerror = () => done(false)
              player.play().catch(() => done(false))
            })
            if (q.aborted) break
            if (played) continue
          }

          // 浏览器本地语音合成兜底（适配未配云端 TTS 的非 Windows 环境）
          if (typeof window !== 'undefined' && window.speechSynthesis && typeof SpeechSynthesisUtterance !== 'undefined') {
            await new Promise((resolve) => {
              try {
                const utter = new SpeechSynthesisUtterance(currentItem.text)
                utter.lang = 'zh-CN'
                const voices = window.speechSynthesis.getVoices?.() ?? []
                const zhNatural = voices.find(v => /zh/i.test(v.lang) && /natural|xiaoxiao|yunxi/i.test(v.name))
                  || voices.find(v => /zh/i.test(v.lang))
                if (zhNatural) utter.voice = zhNatural
                isSpeakerPlayingRef.current = true
                speakerStartedAtRef.current = Date.now()
                const done = () => {
                  isSpeakerPlayingRef.current = false
                  resolve()
                }
                utter.onend = done
                utter.onerror = done
                window.speechSynthesis.speak(utter)
              } catch {
                isSpeakerPlayingRef.current = false
                resolve()
              }
            })
          }
        }

        if (ttsQueueRef.current === q && !q.aborted) {
          q.running = false
          if (busyRef.current) {
            syncPhase('generating')
            setNote('采访者正在继续组织下一句…')
          } else {
            ttsQueueRef.current = null
            lastSpeechEndRef.current = Date.now()
            if (phaseRef.current === 'speaking' || phaseRef.current === 'generating') {
              syncPhase('listening')
              setNote('请直接开口讲述；回忆停顿 5–10 秒不会被抢答')
            }
          }
        }
      })()
    }
  }, [active, stopSpeakerOutput, syncPhase])

  const speakQuestion = useCallback((questionText) => {
    const clean = String(questionText ?? '').trim()
    if (!clean || !active) return
    const { sentences } = splitClientSentences(clean, true)
    enqueueSentences(sentences, { reset: true })
  }, [active, enqueueSentences])

  useEffect(() => {
    busyRef.current = busy
    if (active && busy && phaseRef.current !== 'listening' && phaseRef.current !== 'speaking') {
      syncPhase('generating')
    }
    if (active && !busy && ttsQueueRef.current && !ttsQueueRef.current.running && !ttsQueueRef.current.items.length) {
      ttsQueueRef.current = null
      lastSpeechEndRef.current = Date.now()
      if (phaseRef.current === 'speaking' || phaseRef.current === 'generating') {
        syncPhase('listening')
        setNote('请直接开口讲述；回忆停顿 5–10 秒不会被抢答')
      }
    }
  }, [busy, active, syncPhase])

  // 流式首句抢先播报：模型流式产出完整首句时立即开始语音合成与播报，无需等待整段生成完毕。
  useEffect(() => {
    if (!active || !busy || interview.status === 'ended') return
    if (phaseRef.current === 'idle' || phaseRef.current === 'connecting' || phaseRef.current === 'paused') return
    if (turnTextRef.current.trim()) return
    const normalized = String(streamingQuestionText ?? '').trimStart()
    if (!normalized || !streamingTurnKey) return

    const st = ttsStreamStateRef.current
    if (st.turnKey !== streamingTurnKey) {
      st.turnKey = streamingTurnKey
      st.consumedSource = ''
    }
    if (!normalized.startsWith(st.consumedSource)) return

    const unconsumed = normalized.slice(st.consumedSource.length)
    const { sentences, consumedLength } = splitClientSentences(unconsumed, false)
    if (sentences.length > 0 && consumedLength > 0) {
      st.consumedSource = normalized.slice(0, st.consumedSource.length + consumedLength)
      enqueueSentences(sentences, { reset: false })
    }
  }, [active, busy, enqueueSentences, interview.status, streamingQuestionText, streamingTurnKey])

  // 当新一轮采访者消息落库时：若已流式播报过前缀则仅无缝补齐尾句，否则按分句队列播报全文。
  useEffect(() => {
    if (!active || interview.status === 'ended') return
    const last = interview.messages.at(-1)
    if (!last || last.actor !== 'interviewer' || !last.id) return
    if (lastSpokenIdRef.current === last.id) return
    if (phaseRef.current === 'idle' || phaseRef.current === 'connecting') return
    if (turnTextRef.current.trim()) return

    lastSpokenIdRef.current = last.id
    const prevMsg = interview.messages.length >= 2 ? interview.messages[interview.messages.length - 2] : null
    const st = ttsStreamStateRef.current
    const fullTrimmed = String(last.content ?? '').trimStart()

    if (st.turnKey && prevMsg?.id === st.turnKey && st.consumedSource && fullTrimmed.startsWith(st.consumedSource)) {
      const tail = fullTrimmed.slice(st.consumedSource.length).trim()
      ttsStreamStateRef.current = { turnKey: '', consumedSource: '' }
      if (tail) {
        const { sentences } = splitClientSentences(tail, true)
        enqueueSentences(sentences, { reset: false })
      } else if (!ttsQueueRef.current?.running && !ttsQueueRef.current?.items?.length) {
        ttsQueueRef.current = null
        lastSpeechEndRef.current = Date.now()
        syncPhase('listening')
        setNote('请直接开口讲述；回忆停顿 5–10 秒不会被抢答')
      }
      return
    }

    ttsStreamStateRef.current = { turnKey: '', consumedSource: '' }
    speakQuestion(last.content)
  }, [active, enqueueSentences, interview.messages, interview.status, speakQuestion, syncPhase])

  const uploadSegmentBuffer = useCallback((wavBuffer, fallbackText = '') => {
    const interviewId = interview.id
    const signal = sessionAbortRef.current?.signal
    transcribingRef.current += 1
    setTranscribingCount(transcribingRef.current)

    uploadChainRef.current = uploadChainRef.current.then(async () => {
      if (signal?.aborted) return
      const query = fallbackText ? `?fallbackText=${encodeURIComponent(fallbackText)}` : ''
      const res = await fetch(`/parable-api/interviews/${encodeURIComponent(interviewId)}/voice-segments${query}`, {
        method: 'POST',
        headers: { 'content-type': 'audio/wav', accept: 'application/json' },
        body: wavBuffer,
        signal,
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) {
        throw new Error(data?.error || `语音分片转写失败（HTTP ${res.status}）`)
      }
      if (data?.saved && data?.text) {
        const prev = turnTextRef.current.trimEnd()
        const combined = prev ? `${prev} ${data.text}` : data.text
        syncTurnText(combined)
        setSegmentCount(data.draft?.segmentCount ?? 1)
        lastSpeechEndRef.current = Date.now()
      }
      setError('')
    }).catch((err) => {
      if (!signal?.aborted) setError(String(err?.message || err))
    }).finally(() => {
      transcribingRef.current = Math.max(0, transcribingRef.current - 1)
      setTranscribingCount(transcribingRef.current)
    })

    return uploadChainRef.current
  }, [interview.id, syncTurnText])

  const flushActiveSpeech = useCallback(() => {
    const cap = captureRef.current
    if (!cap || !cap.segmentChunks.length) return Promise.resolve()
    const chunks = cap.segmentChunks
    const voicedMs = cap.voicedMs
    cap.segmentChunks = []
    cap.segmentSamples = 0
    cap.voicedMs = 0
    cap.speaking = false
    if (voicedMs < 200) return Promise.resolve()
    const wav = float32ChunksToWav16k(chunks, cap.sampleRate)
    const fb = browserAsrRef.current.buffer.trim()
    browserAsrRef.current.buffer = ''
    if (!wav) return Promise.resolve()
    return uploadSegmentBuffer(wav, fb)
  }, [uploadSegmentBuffer])

  const commitTurnNow = useCallback(async () => {
    if (commitingRef.current || busyRef.current) return
    commitingRef.current = true
    try {
      await flushActiveSpeech()
      await uploadChainRef.current
      const content = turnTextRef.current.trim()
      if (!content) {
        commitingRef.current = false
        return
      }
      const mergeLastRespondent = mergeNextRef.current || interview.messages.at(-1)?.actor === 'respondent'
      mergeNextRef.current = false
      syncPhase('generating')
      setEouView(null)
      setNote('已提交本轮回答，采访者正在思考下一问（连续开口可补充刚才的话）')
      await onCommitTurn({ content, mergeLastRespondent }, () => {
        syncTurnText('')
        setSegmentCount(0)
      })
    } catch (err) {
      if (err?.code !== 'BARGE_IN_ABORTED' && err?.name !== 'AbortError') {
        setError(String(err?.message || err))
        syncPhase('listening')
      }
    } finally {
      commitingRef.current = false
    }
  }, [flushActiveSpeech, interview.messages, onCommitTurn, syncPhase, syncTurnText])

  // 建立全双工麦克风采集、防回声 VAD 分片与断线草稿恢复。
  useEffect(() => {
    if (!active || interview.status === 'ended') return undefined
    let cancelled = false
    const sessionAbort = new AbortController()
    sessionAbortRef.current = sessionAbort
    syncPhase('connecting')
    setError('')
    setNote('正在连接电话语音通道并检查未完成录音…')

    let stream = null
    let audioCtx = null
    let workletNode = null
    let workletUrl = ''
    let tickTimer = null

    const teardown = () => {
      cancelled = true
      clearInterval(tickTimer)
      stopSpeakerOutput()
      sessionAbort.abort()
      try { browserAsrRef.current.recognition?.stop() } catch {}
      browserAsrRef.current = { recognition: null, buffer: '', networkBlocked: false }
      try { workletNode?.disconnect() } catch {}
      if (workletUrl) URL.revokeObjectURL(workletUrl)
      if (audioCtx && audioCtx.state !== 'closed') {
        audioCtx.close().catch(() => {})
      }
      stream?.getTracks().forEach(track => track.stop())
      captureRef.current = null
      syncPhase('idle')
    }

    ;(async () => {
      try {
        const [cfg, vState] = await Promise.all([
          api('/voice/config', { signal: sessionAbort.signal }),
          api(`/interviews/${encodeURIComponent(interview.id)}/voice-state`, { signal: sessionAbort.signal }),
        ])
        if (cancelled) return
        setVoiceConfig(cfg)

        const recoveredText = vState?.draft?.combinedText?.trim() ?? ''
        if (recoveredText) {
          syncTurnText(recoveredText)
          setSegmentCount(vState.draft.segmentCount || 0)
        }

        if (!navigator.mediaDevices?.getUserMedia) {
          throw new Error('当前环境不支持麦克风访问，请使用 DSH 桌面端、localhost 或 HTTPS 打开。')
        }
        stream = await navigator.mediaDevices.getUserMedia({
          audio: {
            echoCancellation: true,
            noiseSuppression: true,
            autoGainControl: true,
            channelCount: 1,
          },
        })
        if (cancelled) {
          stream.getTracks().forEach(t => t.stop())
          return
        }

        // 若未启用本地 SenseVoice 且未配置云端 ASR，则挂载浏览器原生连续语音识别兜底并显式监控网络可用性。
        const SpeechRec = !cfg.asrReady && (window.SpeechRecognition || window.webkitSpeechRecognition)
        if (SpeechRec) {
          try {
            const rec = new SpeechRec()
            rec.lang = 'zh-CN'
            rec.continuous = true
            rec.interimResults = false
            rec.onresult = (ev) => {
              browserAsrRef.current.networkBlocked = false
              for (let i = ev.resultIndex; i < ev.results.length; i++) {
                if (ev.results[i].isFinal) {
                  browserAsrRef.current.buffer += ' ' + ev.results[i][0].transcript
                }
              }
            }
            rec.onerror = (ev) => {
              if (ev?.error === 'network' || ev?.error === 'service-not-allowed') {
                browserAsrRef.current.networkBlocked = true
                setError('当前浏览器原生语音识别网络受阻；建议在 DSH 启用离线 SenseVoice，或在 parable-preview.env 配置 PARABLE_ASR_URL（当前仍可听语音并直接在下方框内打字回应）。')
              }
            }
            rec.onend = () => {
              if (!cancelled && phaseRef.current !== 'paused' && !browserAsrRef.current.networkBlocked) {
                try { rec.start() } catch {}
              }
            }
            rec.start()
            browserAsrRef.current.recognition = rec
          } catch {}
        } else if (!cfg.asrReady) {
          setError('提示：尚未启用离线 SenseVoice 或配置 PARABLE_ASR_URL；您仍可收听语音提问并在下方文本框输入。')
        }

        const AudioCtx = window.AudioContext || window.webkitAudioContext
        audioCtx = new AudioCtx()
        const sampleRate = audioCtx.sampleRate || 48000
        const maxSegMs = Math.min(12000, Math.max(4000, (cfg.maxDurationSeconds || 15) * 800))
        // 预留 950ms 环形预卷缓冲，确保 580–760ms 防误触打断确认后也不会丢失受访者起首第一个字。
        const preRollMaxSamples = Math.round(sampleRate * 0.95)
        const eouCfg = { ...CALL_EOU_DEFAULTS, ...(cfg.eou ?? {}) }

        const cap = {
          sampleRate,
          noiseFloor: 0.006,
          preRollChunks: [],
          preRollSamples: 0,
          segmentChunks: [],
          segmentSamples: 0,
          speaking: false,
          voicedMs: 0,
          silenceMsInSeg: 0,
          bargeInMs: 0,
        }
        captureRef.current = cap

        const handlePcmFrame = (samples) => {
          if (cancelled || phaseRef.current === 'paused') return
          let sumSq = 0
          for (let i = 0; i < samples.length; i++) sumSq += samples[i] * samples[i]
          const rms = Math.sqrt(sumSq / samples.length)
          const frameMs = (samples.length / sampleRate) * 1000
          const level = Math.min(1, rms * 14)
          orbRef.current?.style.setProperty('--pw-mic-level', level.toFixed(2))

          const currentPhase = phaseRef.current
          // 采访者播报或生成下一问期间：区分扬声器外放防回声与思考态防咳嗽误取消。
          if (currentPhase === 'speaking' || currentPhase === 'generating' || busyRef.current) {
            cap.preRollChunks.push(samples)
            cap.preRollSamples += samples.length
            while (cap.preRollSamples > preRollMaxSamples && cap.preRollChunks.length > 1) {
              cap.preRollSamples -= cap.preRollChunks.shift().length
            }

            const speakerActive = isSpeakerPlayingRef.current || currentPhase === 'speaking'
            if (speakerActive && echoGuardRef.current && Date.now() - speakerStartedAtRef.current < eouCfg.echoGuardWindowMs) {
              cap.bargeInMs = 0
              return
            }

            const bargeThreshold = speakerActive
              ? (echoGuardRef.current ? Math.max(cap.noiseFloor * 6.5, 0.058) : Math.max(cap.noiseFloor * 4.0, 0.028))
              : Math.max(cap.noiseFloor * 3.8, 0.028)
            const requiredHoldMs = speakerActive
              ? (echoGuardRef.current ? eouCfg.bargeInHoldMs : eouCfg.headsetBargeInHoldMs)
              : eouCfg.generatingBargeInHoldMs

            if (rms >= bargeThreshold) {
              cap.bargeInMs += frameMs
              if (cap.bargeInMs >= requiredHoldMs) {
                cap.bargeInMs = 0
                const wasGenerating = currentPhase === 'generating' || busyRef.current
                stopSpeakerOutput()
                if (wasGenerating) {
                  mergeNextRef.current = true
                  onBargeInAbortStep?.()
                }
                cap.segmentChunks = [...cap.preRollChunks]
                cap.segmentSamples = cap.preRollSamples
                cap.preRollChunks = []
                cap.preRollSamples = 0
                cap.speaking = true
                cap.voicedMs = requiredHoldMs
                cap.silenceMsInSeg = 0
                lastSpeechEndRef.current = Date.now()
                syncPhase('listening')
                setEouView(null)
                setNote(wasGenerating ? '已暂停追问生成，请继续补充您刚才的话…' : '已打断播报，正在倾听您讲述…')
              }
            } else {
              cap.bargeInMs = Math.max(0, cap.bargeInMs - frameMs * 0.65)
            }
            return
          }

          const onset = Math.max(cap.noiseFloor * 3.0, 0.015)
          const sustain = Math.max(cap.noiseFloor * 2.1, 0.010)
          const isSpeech = cap.speaking ? rms >= sustain : rms >= onset

          if (!isSpeech && !cap.speaking) {
            cap.noiseFloor = Math.max(0.003, Math.min(0.022, cap.noiseFloor * 0.992 + rms * 0.008))
            cap.preRollChunks.push(samples)
            cap.preRollSamples += samples.length
            while (cap.preRollSamples > preRollMaxSamples && cap.preRollChunks.length > 1) {
              cap.preRollSamples -= cap.preRollChunks.shift().length
            }
            return
          }

          if (isSpeech) {
            if (!cap.speaking) {
              cap.speaking = true
              cap.segmentChunks = [...cap.preRollChunks]
              cap.segmentSamples = cap.preRollSamples
              cap.preRollChunks = []
              cap.preRollSamples = 0
              cap.silenceMsInSeg = 0
              if (phaseRef.current === 'thinking_pause' || phaseRef.current === 'commit_grace') {
                syncPhase('listening')
                setEouView(null)
                setNote('正在倾听您继续讲述…')
              }
            }
            cap.segmentChunks.push(samples)
            cap.segmentSamples += samples.length
            cap.voicedMs += frameMs
            cap.silenceMsInSeg = 0
            lastSpeechEndRef.current = Date.now()

            const segDurationMs = (cap.segmentSamples / sampleRate) * 1000
            if (segDurationMs >= maxSegMs) {
              void flushActiveSpeech()
            }
          } else {
            cap.segmentChunks.push(samples)
            cap.segmentSamples += samples.length
            cap.silenceMsInSeg += frameMs
            if (cap.silenceMsInSeg >= eouCfg.segmentSilenceMs) {
              void flushActiveSpeech()
            }
          }
        }

        const source = audioCtx.createMediaStreamSource(stream)
        if (audioCtx.audioWorklet) {
          workletUrl = URL.createObjectURL(new Blob([WORKLET_CODE], { type: 'application/javascript' }))
          await audioCtx.audioWorklet.addModule(workletUrl)
          workletNode = new AudioWorkletNode(audioCtx, 'parable-voice-capture')
          workletNode.port.onmessage = (ev) => handlePcmFrame(ev.data)
          source.connect(workletNode)
        } else {
          const proc = audioCtx.createScriptProcessor(2048, 1, 1)
          proc.onaudioprocess = (ev) => handlePcmFrame(new Float32Array(ev.inputBuffer.getChannelData(0)))
          const mute = audioCtx.createGain()
          mute.gain.value = 0
          source.connect(proc)
          proc.connect(mute)
          mute.connect(audioCtx.destination)
          workletNode = proc
        }

        lastSpeechEndRef.current = Date.now()
        const lastMsg = interview.messages.at(-1)
        if (recoveredText) {
          syncPhase('listening')
          setNote(`已恢复上次未提交的 ${vState.draft.segmentCount} 段语音讲述，可继续补充或直接发送。`)
          if (lastMsg?.actor === 'interviewer') lastSpokenIdRef.current = lastMsg.id
        } else if (vState?.needsInterviewerStep && !busyRef.current) {
          syncPhase('generating')
          setNote('检测到上一轮回答尚未获得提问回应，正在为您续接…')
          onResumeStep?.()
        } else if (lastMsg?.actor === 'interviewer' && lastMsg.id) {
          lastSpokenIdRef.current = lastMsg.id
          speakQuestion(lastMsg.content)
        } else {
          syncPhase('listening')
          setNote('电话语音已就绪，请直接开口讲述。')
        }

        tickTimer = setInterval(() => {
          if (cancelled || commitingRef.current || busyRef.current) return
          const p = phaseRef.current
          if (p !== 'listening' && p !== 'thinking_pause' && p !== 'commit_grace') return
          if (cap.speaking) {
            setEouView(null)
            return
          }
          const silenceMs = Date.now() - lastSpeechEndRef.current
          const eou = evaluateClientTurnEou(turnTextRef.current, silenceMs, transcribingRef.current, eouCfg)
          setEouView(eou)
          if (!turnTextRef.current.trim()) return

          if (eou.shouldCommit) {
            void commitTurnNow()
          } else if (eou.inGrace) {
            if (p !== 'commit_grace') syncPhase('commit_grace')
            setNote(`即将回应您的讲述（继续开口可随时补充 · ${(eou.remainingMs / 1000).toFixed(1)}s）`)
          } else if (eou.isThinkingPause && silenceMs >= 1100) {
            if (p !== 'thinking_pause') syncPhase('thinking_pause')
            setNote(`${eou.reason} · 停顿保护剩余 ${Math.ceil(eou.remainingMs / 1000)} 秒`)
          } else if (p !== 'listening') {
            syncPhase('listening')
          }
        }, 150)
      } catch (err) {
        if (!cancelled) {
          setError(speechError(err?.name, err?.message))
          syncPhase('paused')
          setNote('语音采集未启动，请检查权限后重试，或切回文字模式。')
        }
      }
    })()

    return teardown
  }, [active, interview.id, interview.status])

  const togglePause = useCallback(async () => {
    if (phaseRef.current === 'paused') {
      lastSpeechEndRef.current = Date.now()
      syncPhase('listening')
      setNote('已恢复收音，请继续讲述。')
    } else {
      stopSpeakerOutput()
      await flushActiveSpeech()
      syncPhase('paused')
      setEouView(null)
      setNote('已暂停收音，您可以慢慢思考或修改下方文字，准备好再继续。')
    }
  }, [flushActiveSpeech, stopSpeakerOutput, syncPhase])

  const skipSpeaking = useCallback(() => {
    stopSpeakerOutput()
    lastSpeechEndRef.current = Date.now()
    syncPhase('listening')
    setNote('已跳过语音播报，请直接开口讲述。')
  }, [stopSpeakerOutput, syncPhase])

  const replayQuestion = useCallback(() => {
    const lastInterviewer = [...interview.messages].reverse().find(m => m.actor === 'interviewer')
    if (lastInterviewer?.content) speakQuestion(lastInterviewer.content)
  }, [interview.messages, speakQuestion])

  const discardDraft = useCallback(async () => {
    syncTurnText('')
    setSegmentCount(0)
    setEouView(null)
    lastSpeechEndRef.current = Date.now()
    try {
      await api(`/interviews/${encodeURIComponent(interview.id)}/voice-state`, { method: 'DELETE' })
    } catch {}
    setNote('已清空本轮未发送语音草稿，可重新讲述。')
  }, [interview.id, syncTurnText])

  const editTurnText = useCallback((nextValue) => {
    syncTurnText(nextValue)
    lastSpeechEndRef.current = Date.now() + 2000
  }, [syncTurnText])

  const toggleEchoGuard = useCallback(() => {
    setEchoGuard(prev => !prev)
  }, [])

  return {
    phase,
    note,
    error,
    turnText,
    segmentCount,
    transcribingCount,
    eouView,
    voiceConfig,
    echoGuard,
    orbRef,
    editTurnText,
    toggleEchoGuard,
    togglePause,
    skipSpeaking,
    replayQuestion,
    discardDraft,
    commitTurnNow,
  }
}

const CALL_PHASE_META = {
  connecting: { label: '正在接通', tone: 'neutral', orb: '' },
  speaking: { label: '采访者提问中 · 开口可打断', tone: 'accent', orb: 'is-speaking' },
  listening: { label: '正在聆听 · 边说边转', tone: 'green', orb: 'is-listening' },
  thinking_pause: { label: '回忆停顿保护（不抢答）', tone: 'warning', orb: 'is-thinking-pause' },
  commit_grace: { label: '即将回应 · 开口可补充', tone: 'accent', orb: 'is-speaking' },
  generating: { label: '采访者思考中 · 连续开口可追补', tone: 'accent', orb: 'is-generating' },
  paused: { label: '已暂停收音', tone: 'neutral', orb: 'is-paused' },
  idle: { label: '未接通', tone: 'neutral', orb: 'is-paused' },
}

function VoiceCallDock({ call, busy, onFinish, onExit }) {
  const meta = CALL_PHASE_META[call.phase] ?? CALL_PHASE_META.listening
  const showGraceBar = call.phase === 'commit_grace' && call.eouView
  return h('div', { className: 'pw-call-dock', role: 'region', 'aria-label': '电话语音访谈控台' },
    h('div', { className: 'pw-call-head' },
      h('div', { className: 'pw-call-status' },
        h('span', { ref: call.orbRef, className: `pw-call-orb ${meta.orb}`, 'aria-hidden': true }),
        h(Pill, { tone: meta.tone, children: meta.label }),
        call.segmentCount > 0
          ? h('span', { style: { fontFamily: T.sans, fontSize: 12, color: T.muted } },
            `本轮已存原声 ${call.segmentCount} 段${call.transcribingCount > 0 ? ` · 转写中(${call.transcribingCount})` : ''}`)
          : call.transcribingCount > 0
            ? h('span', { style: { fontFamily: T.sans, fontSize: 12, color: T.muted } }, '正在后台转写语音…')
            : null,
      ),
      h('div', { style: { display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' } },
        h(Button, {
          size: 'sm',
          variant: 'ghost',
          onClick: call.toggleEchoGuard,
          title: call.echoGuard
            ? '当前为笔记本外放防回声模式（抑制扬声器自打断）；佩戴耳机时可切换为灵敏打断'
            : '当前为耳机灵敏打断模式；若使用扬声器外放建议切回防回声模式',
        }, call.echoGuard ? '外放防回声' : '耳机灵敏模式'),
        call.phase === 'speaking'
          ? h(Button, { size: 'sm', variant: 'accent', onClick: call.skipSpeaking }, '跳过播报 · 直接说')
          : h(Button, { size: 'sm', variant: 'ghost', disabled: busy, onClick: call.replayQuestion }, '重播问题'),
        h(Button, {
          size: 'sm',
          variant: call.phase === 'paused' ? 'accent' : 'ghost',
          disabled: busy,
          onClick: call.togglePause,
        }, call.phase === 'paused' ? '继续收音' : '暂停慢慢想'),
        h(Button, { size: 'sm', variant: 'ghost', onClick: onExit }, '切回文字模式'),
      ),
    ),
    showGraceBar
      ? h('div', { className: 'pw-call-progress', 'aria-hidden': true },
        h('div', { className: 'pw-call-progress-bar', style: { width: `${Math.round((call.eouView.progress || 0) * 100)}%` } }))
      : null,
    h('textarea', {
      className: 'pw-call-transcript pw-input',
      rows: 2,
      value: call.turnText,
      readOnly: busy,
      onChange: (ev) => call.editTurnText(ev.target.value),
      placeholder: '您说出的话会实时分段转写到这里；回忆停顿 5–10 秒不会被 AI 打断，也可直接打字或微调文字。',
      'aria-label': '本轮实时语音转写草稿',
    }),
    call.note
      ? h('div', { role: 'status', style: { fontFamily: T.sans, fontSize: 12, color: T.muted } }, call.note)
      : null,
    call.error
      ? h('div', { role: 'alert', style: { fontFamily: T.sans, fontSize: 12, color: T.red } }, call.error)
      : null,
    h('div', { style: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' } },
      h('div', { style: { display: 'flex', alignItems: 'center', gap: 8 } },
        h(Button, { variant: 'danger', size: 'sm', disabled: busy, onClick: onFinish }, '结束访谈'),
        call.turnText.trim()
          ? h(Button, { variant: 'quiet', size: 'sm', disabled: busy, onClick: call.discardDraft }, '清空本轮草稿')
          : null,
      ),
      h(Button, {
        variant: 'primary',
        disabled: busy || (!call.turnText.trim() && call.transcribingCount === 0),
        onClick: call.commitTurnNow,
      }, busy ? '采访者思考中…' : '说完回应 ↗'),
    ),
  )
}

/** 每个原文片段紧跟对应按钮。切换引文或访谈时丢弃过期响应，防止出处串行显示错误。 */
function Passage({ id, item, onClose }) {
  const [lines,setLines] = useState(null)
  const [error,setError] = useState('')
  const [attempt,setAttempt] = useState(0)
  useEffect(() => {
    let active = true
    setError('')
    api('/preparations/'+id+'/sources/'+item.source+'?p='+item.p).then(data=>{
      if (active) setLines(data)
    }, err=>{ if (active) setError(err.message) })
    return ()=>{active=false}
  },[id,item,attempt])
  return h('div',{className:'pw-passage'},
    h('div',{className:'pw-passage-head'},h('strong',null,'引用原文'),h(Button,{size:'sm',onClick:onClose},'收起')),
    error ? h('div',{role:'alert'},error,h(Button,{size:'sm',onClick:()=>setAttempt(n=>n+1)},'重试'))
      : !lines ? h('p',{role:'status'},'正在读取原文…') : lines.map(line=>{
        const hit = line.p === item.p
        const offset = hit && line.text.slice(item.offset,item.offset+item.quote.length) === item.quote
          ? item.offset : hit ? line.text.indexOf(item.quote) : -1
        return h('p',{key:line.p},h('small',null,'第 '+line.p+' 段'), offset < 0 ? line.text :
          [line.text.slice(0,offset),h('mark',{key:'quote'},item.quote),line.text.slice(offset+item.quote.length)])
      }))
}

function SessionSources({ id, opening }) {
  const [prep,setPrep] = useState(null)
  const [error,setError] = useState('')
  const [attempt,setAttempt] = useState(0)
  const [active,setActive] = useState('')
  useEffect(()=>{
    let live=true
    setError('')
    api('/preparations/'+id).then(data=>{if(live)setPrep(data)},err=>{if(live)setError(err.message)})
    return ()=>{live=false}
  },[id,attempt])
  // 同一小节可能有多段证据。按来源和要点归组，保留每条引文的独立段号和偏移。
  const groups=useMemo(()=>{
    const files=new Map()
    for(const [index,item] of (prep?.evidence || []).entries()) {
      if(!files.has(item.source)) files.set(item.source,{name:item.name,points:new Map()})
      const points=files.get(item.source).points
      if(!points.has(item.point)) points.set(item.point,[])
      points.get(item.point).push({index,item})
    }
    return [...files.values()]
  },[prep])
  const openingIndex = opening ? prep?.evidence.findIndex(item=>item.question===opening) : -1
  const citation=(i,section,label)=>{
    const item=prep.evidence[i], key=section+'-'+i
    return h('div',{className:'pw-cite-row',key},
      h('button',{type:'button',className:'pw-cite-link','aria-expanded':active===key,
        title:item.quote,onClick:()=>setActive(prev=>prev===key?'':key)},(i===openingIndex?'首问出处 · ':'')+label+' · 第 '+item.p+' 段'),
      active===key && h(Passage,{key,id,item,onClose:()=>setActive('')}))
  }
  return h(React.Fragment,null,
    error && h('div',{role:'alert'},error,h(Button,{onClick:()=>setAttempt(n=>n+1)},'重新读取')),
    !prep && !error && h('p',{role:'status'},'正在读取简报…'),
    prep && h(React.Fragment,null,
      prep.briefItems?.length ? h('ul',{className:'pw-brief-points'},prep.briefItems.map(i=>{
        const item=prep.evidence[i]
        return h('li',{key:i},h('p',null,item.point),citation(i,'brief',item.name))
      })) : h('div',{className:'pw-brief-prose'},renderSummaryText(prep.brief),
        openingIndex>=0 && citation(openingIndex,'opening',prep.evidence[openingIndex].name)),
      groups.length>0 && h('section',{className:'pw-evidence'},h('h4',null,'资料出处'),
        groups.map((file,n)=>h('details',{key:n},h('summary',null,file.name),
          [...file.points].map(([point,refs])=>h('div',{className:'pw-evidence-point',key:point},
            h('p',null,point),refs.map(({index})=>citation(index,'file','查看原文')))))))))
}

function InterviewSidebar({ tabs, active, onTab, onClose, panelRef }) {
  function switchByKey(event, index) {
    const destinations = {ArrowLeft:(index+tabs.length-1)%tabs.length,ArrowRight:(index+1)%tabs.length,Home:0,End:tabs.length-1}
    if (!Object.hasOwn(destinations,event.key)) return
    event.preventDefault()
    const next = destinations[event.key]
    onTab(tabs[next].id)
    event.currentTarget.parentElement.children[next]?.focus()
  }
  return h('aside',{id:'pw-interview-sidebar',ref:panelRef,className:'pw-session-aside','aria-label':'访谈侧栏',hidden:!active,tabIndex:-1,
    onKeyDown:event=>{ if (event.key === 'Escape') { event.stopPropagation(); onClose() } }},
    h('div',{className:'pw-sidebar-head'},
      h('div',{className:'pw-sidebar-tabs',role:'tablist','aria-label':'访谈侧栏内容'},tabs.map(({id,label},index)=>h('button',{
        key:id,id:`pw-tab-${id}`,type:'button',className:'pw-sidebar-tab',role:'tab',tabIndex:active===id?0:-1,
        'aria-selected':active===id,'aria-controls':`pw-panel-${id}`,onClick:()=>onTab(id),onKeyDown:event=>switchByKey(event,index),
      },label))),
      h(Button,{size:'sm',onClick:onClose},'收起侧栏')),
    tabs.map(({id,content})=>h('div',{key:id,id:`pw-panel-${id}`,className:'pw-sidebar-page pw-scroll',
      role:'tabpanel','aria-labelledby':`pw-tab-${id}`,hidden:active!==id,tabIndex:0},content)))
}

function InterviewDock({ available, resizable, children }) {
  const [preferred, setPreferred] = useState(184)
  const drag = useRef(null)
  const max = Math.floor(Math.min(available * .55, available - Math.min(156, available / 2)))
  const min = Math.min(132, max)
  const clamp = value => Math.max(min, Math.min(max, value))
  const height = clamp(preferred)

  return h('div', {className: resizable ? 'pw-session-dock is-resizable' : 'pw-session-dock', style:resizable ? {height} : undefined},
    resizable && h('div', {
      className:'pw-dock-handle', role:'separator', tabIndex:0,
      'aria-label':'调整回答区高度', 'aria-orientation':'horizontal', 'aria-controls':'pw-answer-pane',
      'aria-valuemin':min, 'aria-valuemax':max, 'aria-valuenow':height, 'aria-valuetext':`${height} 像素`,
      onPointerDown:event=>{
        if (event.button !== 0 || !event.isPrimary) return
        event.preventDefault()
        event.currentTarget.focus({preventScroll:true})
        event.currentTarget.setPointerCapture(event.pointerId)
        drag.current = {y:event.clientY,height}
      },
      onPointerMove:event=>{
        if (drag.current) setPreferred(clamp(drag.current.height+drag.current.y-event.clientY))
      },
      onLostPointerCapture:()=>{ drag.current = null },
      onKeyDown:event=>{
        const sizes = {ArrowUp:height+16,ArrowDown:height-16,Home:min,End:max}
        if (!Object.hasOwn(sizes,event.key)) return
        event.preventDefault()
        setPreferred(clamp(sizes[event.key]))
      },
    }), children)
}

function Conversation({ interview, preview, animation, busy, running, autoCall = false, onConsumeAutoCall, onAnswer, onVoiceAnswer, onBargeInAbortStep, onSimulate, onStop, onFinish, onExport, onBack, onSummary }) {
  const draftKey = `parable-draft:${interview.id}`
  const [draft, setDraft] = useState(() => {
    try { return localStorage.getItem(draftKey) ?? '' } catch { return '' }
  })
  const [callMode, setCallMode] = useState(() => Boolean(autoCall && interview.mode === 'human' && interview.status !== 'ended' && interview.source !== 'import'))
  const [recoverableVoiceDraft, setRecoverableVoiceDraft] = useState(null)
  useEffect(() => {
    if (autoCall) {
      if (interview.mode === 'human' && interview.status !== 'ended' && interview.source !== 'import') setCallMode(true)
      onConsumeAutoCall?.()
    }
  }, [autoCall, interview.mode, interview.status, interview.source, onConsumeAutoCall])

  // 文字模式下检查是否存在上次中断遗留的电话语音草稿，提示一键恢复进入通话。
  useEffect(() => {
    if (callMode || interview.mode !== 'human' || interview.status === 'ended' || interview.source === 'import') {
      setRecoverableVoiceDraft(null)
      return undefined
    }
    let alive = true
    api(`/interviews/${encodeURIComponent(interview.id)}/voice-state`).then(state => {
      if (alive && state?.draft?.combinedText?.trim()) setRecoverableVoiceDraft(state.draft)
      else if (alive) setRecoverableVoiceDraft(null)
    }).catch(() => {})
    return () => { alive = false }
  }, [callMode, interview.id, interview.mode, interview.status, interview.source])
  const [limit, setLimit] = useState(3)
  const [sidebarTab, setSidebarTab] = useState(null)
  const [roundSelection, setRoundSelection] = useState(null)
  const sidebar = useRef(null)
  const sidebarToggle = useRef(null)
  const sidebarOpener = useRef(null)
  const roundSection = useRef(null)
  const sidebarFocus = useRef(null)
  const openSidebar = (tab, opener, roundId) => {
    sidebarOpener.current = opener
    sidebarFocus.current = roundId ? 'round' : 'panel'
    if (roundId) setRoundSelection({id:roundId})
    setSidebarTab(tab)
  }
  const closeSidebar = () => {
    setSidebarTab(null)
    const opener = sidebarOpener.current
    const target = opener?.isConnected ? opener : sidebarToggle.current
    target?.focus({preventScroll:true})
  }
  React.useLayoutEffect(() => {
    if (!sidebarTab || !sidebarFocus.current) return
    if (sidebarFocus.current === 'round' && roundSection.current) {
      const section = roundSection.current
      const page = section.parentElement
      page.scrollTop += section.getBoundingClientRect().top - page.getBoundingClientRect().top - 10
      section.focus({preventScroll:true})
    } else sidebar.current?.focus({preventScroll:true})
    sidebarFocus.current = null
  }, [sidebarTab,roundSelection])
  const sessionRef = useRef(null)
  const bodyRef = useRef(null)
  const [available, setAvailable] = useState(400)
  const latestMessage = useRef(null)
  const followingLatest = useRef(true)
  const last = interview.messages.at(-1)
  const hasPreview = Boolean(preview?.text)

  React.useLayoutEffect(() => {
    const page = bodyRef.current
    const session = sessionRef.current
    if (!page || !session) return
    const measure = () => setAvailable(session.clientHeight)
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(session)
    page.scrollTop = interview.messages.length > 1 ? page.scrollHeight : 0
    const trackPosition = () => {
      followingLatest.current = page.scrollHeight - page.scrollTop - page.clientHeight < 96
    }
    trackPosition()
    page.addEventListener('scroll',trackPosition,{passive:true})
    return () => {
      observer.disconnect()
      page.removeEventListener('scroll',trackPosition)
    }
  }, [interview.id])

  React.useLayoutEffect(() => {
    if (!followingLatest.current || !latestMessage.current) return
    const page = bodyRef.current
    if (!page) return
    const message = latestMessage.current.getBoundingClientRect()
    const viewport = page.getBoundingClientRect()
    if (message.bottom > viewport.bottom) page.scrollTop += message.top - viewport.top - 8
  }, [last?.id, hasPreview])

  const ended = interview.status === 'ended'
  const simulation = interview.mode === 'simulation'
  const respondentName = interview.respondentName || interview.snapshot?.respondent?.name || ''
  const waiting = !ended && last?.actor === 'interviewer'
  const showAnswer = !ended && !simulation && (waiting || busy)

  const questionNumbers = useMemo(() => {
    let n = 0
    return interview.messages.map((message) => (message.actor === 'interviewer' ? ++n : n))
  }, [interview.messages])

  const rounds = useMemo(() => {
    if (interview.source === 'import') return new Map()
    return new Map(interview.messages.flatMap((message,index) => {
      const round = questionNumbers[index]
      if (message.actor !== 'interviewer' || !message.id) return []
      if (round === 1 && !message.trace && !message.visionState) return []
      return [[message.id,{message,round,trace:message.trace}]]
    }))
  }, [interview.messages,interview.source,questionNumbers])
  const roundItems = [...rounds.values()].reverse()
  const selectedRound = rounds.get(roundSelection?.id) ?? roundItems[0]
  const showProgress = rounds.size > 0 || simulation || interview.source !== 'import'
  const visibleSidebarTab = sidebarTab === 'progress' && !showProgress ? null : sidebarTab
  useEffect(() => {
    if (sidebarTab && !visibleSidebarTab) setSidebarTab(null)
  }, [sidebarTab,visibleSidebarTab])

  // 每次进入一场访谈都展开「访谈进展」；窄屏时侧栏会盖住对话，保持收起。
  React.useLayoutEffect(() => {
    if (!showProgress) return
    if ((sessionRef.current?.clientWidth ?? 0) <= 850) return
    setSidebarTab(prev => prev ?? 'progress')
    // 侧栏占去宽度后对话会重新折行，留在底部时才补一次滚动。
    const frame = requestAnimationFrame(() => {
      const page = bodyRef.current
      if (page && followingLatest.current) page.scrollTop = page.scrollHeight
    })
    return () => cancelAnimationFrame(frame)
  }, [interview.id])

  const visionState = useMemo(() => {
    for (let index = interview.messages.length - 1; index >= 0; index -= 1) {
      const state = interview.messages[index]?.visionState
      if (state && Array.isArray(state.visions)) return state
    }
    return null
  }, [interview.messages])

  const stage = useMemo(() => {
    for (let index = interview.messages.length - 1; index >= 0; index -= 1) {
      const trace = interview.messages[index]?.trace
      const value = trace?.stage || ACTION_STAGE[trace?.action]
      if (value) return value
    }
    return ''
  }, [interview.messages])

  const submit = async () => {
    const content = draft.trim()
    if (!content || busy || recorder.current || polishRun.current) return
    followingLatest.current = true
    await onAnswer(content, () => {
      polishRun.current?.abort()
      updateDraft('')
      setVoiceNote('')
      setPolished(false)
      rawSnapshot.current = ''
    })
  }

  // 草稿按场次存在本地，刷新或误关页面都不会丢。
  useEffect(() => {
    try {
      if (draft) localStorage.setItem(draftKey, draft)
      else localStorage.removeItem(draftKey)
    } catch {
      // 隐私模式下 localStorage 不可用，忽略即可。
    }
  }, [draft, draftKey])

  /* ---------------- 语音输入与润色 ---------------- */

  const [polishing, setPolishing] = useState(false)
  const [polished, setPolished] = useState(false)
  const rawSnapshot = useRef('')
  const draftRef = useRef(draft)
  const polishRun = useRef(null)

  const updateDraft = value => {
    draftRef.current = value
    setDraft(value)
  }
  const voice = useLocalVoice(text => {
    updateDraft([draftRef.current.trimEnd(), text].filter(Boolean).join(' '))
    setPolished(false)
  }, ended)
  const {recorder, voicePhase, voiceNote, setVoiceNote} = voice
  const listening = voicePhase === 'recording'
  const canPhoneCall = !ended && !simulation && interview.source !== 'import'
  const phoneCall = usePhoneCallSession({
    interview,
    active: canPhoneCall && callMode,
    busy,
    streamingQuestionText: preview?.action === 'step' ? preview.text : '',
    streamingTurnKey: preview?.action === 'step' ? String(preview.previousMessageId ?? 'turn') : '',
    onCommitTurn: (payload, onSaved) => onVoiceAnswer(payload, onSaved),
    onBargeInAbortStep,
    onResumeStep: () => onAnswer(''),
  })
  const exitCallMode = () => {
    if (phoneCall.turnText.trim() && !draftRef.current.trim()) {
      updateDraft(phoneCall.turnText.trim())
    }
    setCallMode(false)
  }
  useEffect(() => () => {
    polishRun.current?.abort()
    polishRun.current = null
  }, [ended])

  const polishDraft = async () => {
    if (polishRun.current) return
    const before = draftRef.current
    const text = before.trim()
    if (!text) {
      setVoiceNote('先输入或说点什么，再润色。')
      return
    }
    const run = new AbortController()
    polishRun.current = run
    setPolishing(true)
    setVoiceNote('正在润色草稿…')
    try {
      const result = await api('/polish', { method:'POST', body:JSON.stringify({text}), signal:run.signal })
      if (run.signal.aborted || !result?.text) return
      if (draftRef.current !== before) {
        setVoiceNote('草稿有新修改，已保留当前内容。')
        return
      }
      rawSnapshot.current = before
      updateDraft(result.text)
      setPolished(true)
      setVoiceNote('已润色，可继续修改。')
    } catch (error) {
      if (!run.signal.aborted) setVoiceNote(`润色失败：${error.message}。已保留原草稿。`)
    } finally {
      if (polishRun.current === run) {
        polishRun.current = null
        setPolishing(false)
      }
    }
  }

  const pending = preview?.text ? {actor:preview.action === 'simulate' ? 'respondent' : 'interviewer', content:preview.text} : null
  const displayMessages = pending ? [...interview.messages, pending] : interview.messages
  const isAnimatedQuestion = message => message.actor === 'interviewer' && (message === pending || message.id === animation?.messageId)
  const messageKey = message => {
    if (message === pending) return message.actor === 'interviewer' ? `question:${preview.previousMessageId}` : 'simulated-preview'
    if (animation && message.id === animation.messageId) return `question:${animation.previousMessageId}`
    return message.id
  }
  const header = h('div', { className:'pw-session-head',
      style: {
        display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between',
        gap: 16, paddingBottom: 16, borderBottom: `1px solid ${T.line}`,
      },
    },
      h('div', null,
        h('div', { style: { display: 'flex', alignItems: 'center', gap: 8, marginBottom: 7 } },
          h(Pill, { tone: ended ? 'neutral' : 'green', children: ended ? '已结束' : '进行中' }),
          interview.source === 'import' ? h(Pill, { tone: 'navy', children: '导入记录' }) : null,
          h(Pill, { children: interview.source === 'import' ? '外部记录' : interview.mode === 'human' ? '真人访谈' : '模拟访谈' }),
          h(Pill, { tone: 'accent', children: `v${interview.snapshot?.interviewer?.version ?? ''}` }),
        ),
        h('h2', { style: { fontFamily: T.sans, fontSize: 21, fontWeight: 600, margin: 0, color: T.ink } }, interview.title),
      ),
      h('div', { style: { display: 'flex', gap: 8, alignItems: 'center' } },
        canPhoneCall && h(Button, {
          size: 'sm',
          variant: callMode ? 'primary' : 'accent',
          onClick: () => (callMode ? exitCallMode() : setCallMode(true)),
          title: callMode ? '退出电话语音模式，回到文字输入' : '开启免手点连续电话语音访谈（支持思考停顿保护与语音打断）',
        }, callMode ? '通话中 · 回文字' : '电话访谈'),
        (interview.preparationId || showProgress) && h(Button, {
          buttonRef:sidebarToggle, size:'sm', variant:visibleSidebarTab ? 'accent' : 'ghost',
          'aria-expanded':Boolean(visibleSidebarTab), 'aria-controls':'pw-interview-sidebar',
          onClick:event=>visibleSidebarTab ? closeSidebar() : openSidebar(showProgress ? 'progress' : 'brief',event.currentTarget),
        }, visibleSidebarTab ? '收起侧栏' : showProgress ? '访谈进展' : '访前简报'),
        h(Button, { size: 'sm', onClick: () => onExport('md') }, '导出'),
        h(Button, {
          size: 'sm',
          disabled: !ended,
          title: ended ? '查看访谈纪要与采访者总结' : '访谈结束后可以生成总结',
          onClick: () => onSummary?.(interview.id),
        }, '总结'),
        h(Button, {
          size: 'sm',
          onClick: () => {
            const link = document.createElement('a')
            link.href = `/parable-api/interviews/${interview.id}/debug`
            link.download = `parable-${interview.id}.debug.jsonl`
            document.body.appendChild(link)
            link.click()
            link.remove()
          },
        }, '调试记录'),
        h(Button, {
          size: 'sm',
          onClick: onBack,
          title: '回到新建页，开一场新访谈',
          style: { background: '#faf1f2', borderColor: '#e3bcc3', color: '#5e2029' },
        }, '新建访谈'),
      ),
    )
  const history = h('div', {className:'pw-session-history',role:'region','aria-label':'访谈对话'},
    h('div', { className: 'pw-thread' }),
    h('div', { className: 'pw-thread-top' }),
    displayMessages.map((message, index) => h('div', {
      key: messageKey(message),
      ref: index === displayMessages.length - 1 ? latestMessage : undefined,
    },
      h(MessageBubble, {
          interviewId: interview.id,
          message,
          animate: isAnimatedQuestion(message),
          streaming: message === pending,
          index,
          questionNo: questionNumbers[index] ?? ((questionNumbers.at(-1) ?? 0) + 1),
          respondentName,
      }),
      rounds.has(message.id) && h('div',{className:'pw-round-summary'},h(Button,{
        size:'sm',variant:'quiet','aria-label':`第 ${questionNumbers[index]} 轮小结`,
        onClick:event=>openSidebar('progress',event.currentTarget,message.id),
      },'本轮小结')),
    )),
    !pending && busy ? h('div', {
      style: { display: 'flex', alignItems: 'center', gap: 10, color: T.muted, fontFamily: T.sans, fontSize: 12.5, paddingLeft: 48 },
    },
      h('span', { className: 'pw-dot' }, '●'),
      h('span', null, simulation && waiting
        ? `${respondentName || '受访者'}正在作答…`
        : '采访者正在想下一个问题…'),
    ) : null,
  )
  const tabs = []
  if (interview.preparationId) tabs.push({id:'brief',label:'访前简报',content:h(SessionSources,{
    key:interview.preparationId,id:interview.preparationId,
    opening:interview.messages[0]?.actor==='interviewer' ? interview.messages[0].content : interview.proposedOpening,
  })})
  if (showProgress) tabs.push({id:'progress',label:'访谈进展',content:h(React.Fragment,null,
    h(VisionPanel,{state:visionState,stage}),
    h('section',{ref:roundSection,className:'pw-progress-round',tabIndex:-1,'aria-label':'逐轮小结'},
      selectedRound ? h(React.Fragment,null,
        h('label',{className:'pw-round-select'},'逐轮小结',h('select',{
          value:selectedRound.message.id,onChange:event=>setRoundSelection({id:event.target.value}),
        },roundItems.map(({message,round})=>h('option',{key:message.id,value:message.id},`第 ${round} 轮`)))),
        h(TraceCard,{key:selectedRound.message.id,item:selectedRound}))
        : h('p',{className:'pw-doc-hint'},'访谈继续后，可在这里查看已保存的逐轮小结。')),
  )})
  const composer = ended
      ? h('div', {
        style: {
          marginTop: 12, padding: '13px 16px', borderRadius: 12,
          background: '#fafafb', border: `1px solid ${T.line}`,
          fontFamily: T.sans, fontSize: 12.5, color: T.muted,
        },
      }, interview.source === 'import'
        ? '这是一份导入的访谈记录，只读；可以在「记录」里查看或导出。'
        : '这场访谈已经结束。你可以在「访谈记录」里回看或导出。')
      : h('div', showAnswer ? {className:'pw-answer-pane',id:'pw-answer-pane'} : null,
        simulation && waiting
          ? h('div', null,
            h(Label, { hint: `模拟受访者：${respondentName || '未指定'}` }, '模拟运行'),
            h('div', { style: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' } },
              h('div', { style: { display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' } },
                h(Button, { variant: 'primary', disabled: busy || running, onClick: () => onSimulate(1) }, busy || running ? '生成中…' : '模拟回答', h('span', { 'aria-hidden': true }, '↗')),
                h('div', {
                  style: { display: 'flex', alignItems: 'center', gap: 8, fontFamily: T.sans, fontSize: 12.5, color: T.muted },
                },
                  '连续',
                  h('input', {
                    type: 'number', min: 1, max: 20, value: limit,
                    onChange: (event) => setLimit(Math.max(1, Math.min(20, Number(event.target.value) || 1))),
                    style: {
                      width: 56, fontFamily: T.sans, fontSize: 13, color: T.ink, textAlign: 'center',
                      background: T.card, border: `1px solid ${T.line}`, borderRadius: T.controlRadius, padding: '7px 8px',
                    },
                  }),
                  '轮',
                ),
                h(Button, { variant: 'accent', disabled: busy || running, onClick: () => onSimulate(limit) }, running ? '模拟进行中…' : '连续模拟'),
                running ? h(Button, { variant: 'danger', size: 'sm', onClick: onStop }, '暂停') : null,
              ),
              h(Button, { variant: 'danger', size: 'sm', disabled: busy, onClick: onFinish }, '结束访谈'),
            ),
          )
          : canPhoneCall && callMode
            ? h(VoiceCallDock, {
              call: phoneCall,
              busy,
              onFinish,
              onExit: exitCallMode,
            })
          : showAnswer
            ? h(React.Fragment, null,
              recoverableVoiceDraft
                ? h('div', {
                  style: {
                    display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10,
                    padding: '8px 12px', borderRadius: 8, background: T.accentMist, border: '1px solid #e3bcc3',
                    fontFamily: T.sans, fontSize: 12.5, color: T.accentDeep, marginBottom: 6,
                  },
                },
                  h('span', null, `检测到上次未发送的 ${recoverableVoiceDraft.segmentCount} 段电话语音草稿`),
                  h(Button, { size: 'sm', variant: 'accent', onClick: () => setCallMode(true) }, '恢复电话访谈'),
                )
                : null,
              h('div', {className:'pw-answer-bar'},
                h(Label, { hint: 'Ctrl + Enter 发送' }, '您的回答'),
                h('div', { style: { display: 'flex', alignItems: 'center', gap: 8 } },
                  h(Button, { size: 'sm', variant: 'accent', disabled: busy || polishing || Boolean(voicePhase), onClick: () => setCallMode(true) }, '电话访谈'),
                  h(LocalVoiceButton,{voice,disabled:busy || polishing}),
                  h(Button, {
                    size: 'sm', variant: 'accent', disabled: busy || Boolean(voicePhase) || polishing || !draft.trim(), onClick: polishDraft,
                  }, polishing ? '润色中…' : '润色'),
                  polished
                    ? h('button', {
                      type: 'button',
                      onClick: () => { updateDraft(rawSnapshot.current || draft); setPolished(false); setVoiceNote('已还原为原始转写。') },
                      className: 'pw-link',
                      style: { background: 'none', border: 'none', cursor: 'pointer', fontFamily: T.sans, fontSize: 12, color: T.faint, padding: 0 },
                    }, '还原')
                    : null,
                ),
              ),
              h('textarea', {
                className: 'pw-textarea pw-input pw-answer-text', 'aria-label':'您的回答', value: draft, readOnly:busy, rows: 3,
                onChange: (event) => { updateDraft(event.target.value); setPolished(false) },
                onKeyDown: (event) => {
                  if ((event.ctrlKey || event.metaKey) && event.key === 'Enter') submit()
                },
                placeholder: '想说就说，也可以直接写；不确定的地方之后还能改。',
                style: {
                  width: '100%', fontFamily: T.sans, fontSize: 14, lineHeight: 1.9, color: T.ink,
                  background: T.card, border: `1px solid ${listening ? '#efd5cf' : T.line}`, borderRadius: 12,
                  padding: '8px 12px', transition: 'border-color .18s ease, box-shadow .18s ease',
                },
              }),
              voiceNote
                ? h('div', {role:'status', style: { fontFamily: T.sans, fontSize: 12, color: T.muted } }, voiceNote)
                : null,
              h('div', {className:'pw-answer-actions'},
                h(Button, { variant: 'danger', size: 'sm', disabled: busy, onClick: onFinish }, '结束访谈'),
                h(Button, { variant: 'primary', disabled: busy || Boolean(voicePhase) || polishing || !draft.trim(), onClick: submit }, busy ? '正在生成…' : '发送回答', h('span', { 'aria-hidden': true }, '↗')),
              ),
            )
            : h('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center' } },
              h(Button, { variant: 'danger', size: 'sm', disabled: busy, onClick: onFinish }, '结束访谈'),
              h(Button, { variant: 'primary', disabled: busy, onClick: () => onAnswer('') }, busy ? '正在生成…' : '让采访者继续', h('span', { 'aria-hidden': true }, '↗')),
            ),
      )

  return h('section',{className:'pw-fade pw-session',ref:sessionRef},
    header,
    h('div',{className:'pw-session-body pw-scroll',ref:bodyRef},
      h('div',{className:visibleSidebarTab ? 'pw-session-grid has-sidebar' : 'pw-session-grid'},
        h('div',{className:'pw-session-main'},history),
        tabs.length>0 && h(InterviewSidebar,{tabs,active:visibleSidebarTab,onTab:setSidebarTab,onClose:closeSidebar,panelRef:sidebar}))),
    // 电话控台使用自适应完整高度展示全部通话控件，避免在默认 184px 固定高度内截断底部按钮。
    h(InterviewDock,{available,resizable:showAnswer && !(canPhoneCall && callMode)},composer))
}

/* ------------------------------------------------------------------ *
 * 访谈记录
 * ------------------------------------------------------------------ */

/** 一个弹窗只处理当前页面的条目。恢复使用原编号，关联访谈继续通过原来的出处打开。 */
function ConfirmDialog({ open, title, body, confirmLabel = '确认', busy, onCancel, onConfirm }) {
  if (!open) return null
  return h(Overlay, { className: 'pw-overlay', onClick: (event) => { if (event.target === event.currentTarget) onCancel() } },
    h('div', { className: 'pw-dialog', role: 'dialog', 'aria-modal': 'true' },
      h('div', { style: { fontFamily: T.sans, fontSize: 18, fontWeight: 600, color: T.ink, marginBottom: 10 } }, title),
      h('div', { style: { fontFamily: T.sans, fontSize: 13, color: T.muted, lineHeight: 1.8 } }, body),
      h('div', { style: { display: 'flex', justifyContent: 'flex-end', gap: 10, marginTop: 22 } },
        h(Button, { size: 'sm', disabled: busy, onClick: onCancel }, '取消'),
        h(Button, { size: 'sm', variant: 'danger', disabled: busy, onClick: onConfirm }, busy ? '正在结束…' : confirmLabel),
      ),
    ),
  )
}

function Records({ interviews, folders, onDelete, onOpen, onExport, onEnd, onSummary, onMove, onCreateFolder, onDeleteFolder }) {
  const [collapsed, setCollapsed] = useState(false)
  const [filter, setFilter] = useState('all')
  const [creating, setCreating] = useState(false)
  const [draftName, setDraftName] = useState('')

  // 当前筛选的文件夹被删除后回到「全部」。
  useEffect(() => {
    if (filter === 'all' || filter === 'none') return
    if (!folders.some((folder) => folder.id === filter)) setFilter('all')
  }, [folders, filter])

  const count = (id) => interviews.filter((item) => id === 'all'
    ? true
    : id === 'none'
      ? !item.folder
      : item.folder === id).length
  const visible = interviews.filter((item) => filter === 'all'
    ? true
    : filter === 'none'
      ? !item.folder
      : item.folder === filter)

  const submitFolder = () => {
    const name = draftName.trim()
    if (!name) return
    onCreateFolder(name)
    setDraftName('')
    setCreating(false)
  }

  const header = h(PageHead, { eyebrow: 'Archive', title: '访谈记录' },
    h('span', { className: 'pw-page-meta' }, `共 ${interviews.length} 场`),
  )

  if (interviews.length === 0) {
    return h('div', { className: 'pw-fade' },
      header,
      h(OrnamentRule, { style: { margin: '16px 0 20px' } }),
      h('div', { style: { textAlign: 'center', padding: '56px 0', color: T.muted } },
        h('div', { style: { display: 'flex', justifyContent: 'center' } }, h(Seal, { children: '藏', size: 92 })),
        h('div', { style: { fontFamily: T.sans, fontSize: 17, color: T.inkSoft, marginTop: 22 } }, '还没有访谈记录'),
        h('div', { style: { fontFamily: T.sans, fontSize: 12.5, color: T.faint, marginTop: 8 } }, '从「访谈」开始第一场对话，或导入一份外部记录。'),
        h(OrnamentRule, { style: { width: 220, margin: '26px auto 0' } }),
      ),
    )
  }

  const rail = collapsed
    ? h('button', {
      type: 'button',
      title: '展开文件夹',
      onClick: () => setCollapsed(false),
      style: {
        width: 34, flex: '0 0 34px', alignSelf: 'flex-start', cursor: 'pointer', writingMode: 'vertical-rl',
        fontFamily: T.sans, fontSize: 11.5, letterSpacing: '.18em', color: T.muted,
        background: T.card, border: `1px solid ${T.line}`, borderRadius: T.controlRadius, padding: '12px 0',
      },
    }, '文件夹')
    : h('div', { style: { width: 172, flex: '0 0 172px' } },
      h('div', { style: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 } },
        h('span', { style: { fontFamily: T.sans, fontSize: 10, letterSpacing: '.22em', color: T.faint, textTransform: 'uppercase' } }, '文件夹'),
        h('button', {
          type: 'button', title: '收起', className: 'pw-link',
          onClick: () => setCollapsed(true),
          style: { background: 'none', border: 'none', cursor: 'pointer', fontFamily: T.sans, fontSize: 12, color: T.faint, padding: 0 },
        }, '‹'),
      ),
      h('div', { style: { display: 'flex', flexDirection: 'column', gap: 4 } },
        [['all', '全部'], ['none', '未分类'], ...folders.map((folder) => [folder.id, folder.name])]
          .map(([id, label]) => h('button', {
            key: id, type: 'button',
            onClick: () => setFilter(id),
            style: {
              display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8,
              fontFamily: T.sans, fontSize: 13, textAlign: 'left', cursor: 'pointer',
              padding: '8px 10px', borderRadius: T.controlRadius,
              border: `1px solid ${filter === id ? '#e3bcc3' : 'transparent'}`,
              background: filter === id ? T.accentMist : 'transparent',
              color: filter === id ? '#5e2029' : T.inkSoft,
            },
          },
            h('span', { style: { overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } }, label),
            h('span', { style: { fontFamily: T.sans, fontSize: 11, color: T.faint } }, String(count(id))),
            id !== 'all' && id !== 'none' && onDeleteFolder
              ? h('span', {
                title: '删除文件夹（记录退回未分类）',
                onClick: (event) => { event.stopPropagation(); onDeleteFolder(id) },
                style: { color: T.faint, padding: '0 2px' },
              }, '×')
              : null)),
      ),
      creating
        ? h('div', { style: { display: 'flex', gap: 6, marginTop: 10 } },
          h('input', {
            className: 'pw-input', value: draftName, autoFocus: true,
            onChange: (event) => setDraftName(event.target.value),
            onKeyDown: (event) => { if (event.key === 'Enter') submitFolder(); if (event.key === 'Escape') setCreating(false) },
            placeholder: '文件夹名称',
            style: {
              width: '100%', fontFamily: T.sans, fontSize: 12.5, padding: '7px 9px',
              border: `1px solid ${T.line}`, borderRadius: 8, background: '#ffffff', color: T.ink,
            },
          }),
          h(Button, { size: 'sm', title: '新建文件夹', onClick: submitFolder }, '✓'))
        : h('button', {
          type: 'button', className: 'pw-link',
          onClick: () => setCreating(true),
          style: { background: 'none', border: 'none', cursor: 'pointer', fontFamily: T.sans, fontSize: 12.5, color: T.muted, padding: '10px 10px 0', textAlign: 'left' },
        }, '+ 新建文件夹'))

  const rows = visible.length
    ? visible.map((item) => h('div', {
      key: item.id, className: 'pw-row',
      style: {
        display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 12,
        background: T.card, border: `1px solid ${T.line}`, borderRadius: T.cardRadius, padding: '18px 20px',
      },
    },
      h('div', {
        style: {
          width: 38, height: 38, borderRadius: 12, display: 'flex', alignItems: 'center', justifyContent: 'center',
          background: item.source === 'import' ? '#eceef0' : item.mode === 'human' ? '#f7f8f9' : T.accentMist,
          color: item.source === 'import' ? '#5f656e' : item.mode === 'human' ? '#4a4f57' : '#5e2029',
          fontFamily: T.sans, fontSize: 15,
        },
      }, item.source === 'import' ? '记' : item.mode === 'human' ? '◌' : '⟡'),
      h('div', { style: { flex: '1 1 150px', minWidth: 0 } },
        h('div', { style: { fontFamily: T.sans, fontSize: 16, fontWeight: 600, color: T.ink, marginBottom: 5, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } }, item.title),
        h('div', { style: { fontFamily: T.sans, fontSize: 12, color: T.muted } },
          `${fmtTime(item.createdAt)} · ${item.source === 'import' ? `${item.segments} 段` : `${item.questions} 次提问 / ${item.answers} 次回答`} · ${item.source === 'import' ? '导入' : `v${item.interviewerVersion}`}`),
      ),
      folders.length
        ? h('select', {
          value: item.folder || '',
          title: '移动到文件夹',
          onChange: (event) => onMove(item.id, event.target.value),
          style: {
            fontFamily: T.sans, fontSize: 11.5, color: T.muted, maxWidth: 110,
            background: T.card, border: `1px solid ${T.line}`, borderRadius: 8, padding: '5px 6px',
          },
        },
          h('option', { value: '' }, '未分类'),
          folders.map((folder) => h('option', { key: folder.id, value: folder.id }, folder.name)))
        : null,
      item.status === 'ended'
        ? h(Pill, { tone: 'neutral', children: '已结束' })
        : h('button', {
          type: 'button',
          className: 'pw-end-chip',
          title: '结束这场访谈',
          onClick: () => onEnd(item),
        },
          h('span', { className: 'pw-end-chip-idle' }, '进行中'),
          h('span', { className: 'pw-end-chip-hover' }, '结束'),
        ),
      h(Button, { size: 'sm', onClick: () => onExport(item.id) }, '导出'),
      h(Button, {
        size: 'sm',
        disabled: item.status !== 'ended',
        title: item.status === 'ended' ? '查看访谈纪要' : '访谈结束后可以生成总结',
        onClick: () => onSummary?.(item.id),
      }, '总结'),
      h(Button, { size: 'sm', variant: 'accent', onClick: () => onOpen(item.id) }, '打开 ↗'),
      h(Button, { size: 'sm', variant: 'danger', title: '删除 '+item.title, onClick: () => onDelete(item) }, '删除'),
    ))
    : h('div', { style: { textAlign: 'center', padding: '48px 0', fontFamily: T.sans, fontSize: 13, color: T.faint } }, '这个文件夹里还没有记录。')

  return h('div', { className: 'pw-fade' },
    header,
    h(OrnamentRule, { style: { margin: '16px 0 20px' } }),
    h('div', { style: { display: 'flex', gap: 22, alignItems: 'flex-start' } },
      rail,
      h('div', { style: { flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 12 } }, rows)),
  )
}

/* ------------------------------------------------------------------ *
 * Agent 设置
 * ------------------------------------------------------------------ */

function Settings({ config }) {
  const interviewer = config?.interviewer ?? { name: '', persona: '', skills: '', version: '' }
  const respondents = config?.respondents ?? []

  const block = (label, hint, text, maxHeight) => h('div', { style: { marginBottom: 30 } },
    h(Label, { hint }, label),
    h('div', {
      className: 'pw-scroll',
      style: {
        maxHeight, overflowY: 'auto', whiteSpace: 'pre-wrap', wordBreak: 'break-word',
        fontFamily: T.sans, fontSize: 13.5, lineHeight: 2, color: T.inkSoft,
        background: T.card, border: `1px solid ${T.line}`, borderRadius: 12, padding: '18px 20px',
      },
    }, text || '（未填写）'),
  )

  return h('div', { className: 'pw-fade', style: { padding: '0 0 30px' } },
    h(PageHead, { eyebrow: 'Interviewer', title: '采访者设置' },
      h(Pill, { tone: 'accent', children: `采访者 v${interviewer.version ?? ''}` }),
      h(Pill, { children: '只读' }),
    ),
    h(OrnamentRule, { style: { margin: '16px 0 20px' } }),
    h('p', { style: { fontFamily: T.sans, fontSize: 12.5, color: T.muted, lineHeight: 1.9, margin: '0 0 26px' } },
      '当前版本的人设与方法由产品方维护，界面仅供查看。已经开始的访谈会保留开始时的配置快照。'),
    h('div', { className: 'pw-settings-grid' },
      h('div', { style: { minWidth: 0 } },
        block('人设 / Persona', `${(interviewer.persona ?? '').length} 字`, interviewer.persona, 520),
      ),
      h('div', { style: { minWidth: 0 } },
        block('访谈方法 / Skills', `${(interviewer.skills ?? '').length} 字`, interviewer.skills, 520),
      ),
    ),
    h('div', { style: { marginTop: 36, paddingTop: 26, borderTop: `1px solid ${T.line}` } },
      h('div', { style: { fontFamily: T.sans, fontSize: 10, letterSpacing: '.3em', color: T.accent, textTransform: 'uppercase', marginBottom: 10 } }, 'Respondents'),
      h('h3', { style: { fontFamily: T.sans, fontSize: 22, fontWeight: 600, color: T.ink, margin: '0 0 18px', letterSpacing: '.02em' } }, '模拟受访者'),
      h('div', { style: { display: 'flex', flexWrap: 'wrap', gap: 14 } },
        respondents.map((item) => h('div', {
          key: item.id,
          style: {
            display: 'flex', alignItems: 'center', gap: 14, padding: '16px 20px',
            background: T.card, border: `1px solid ${T.line}`, borderRadius: 12,
          },
        },
          h('span', { style: { fontFamily: T.sans, fontSize: 16.5, color: T.ink, letterSpacing: '.01em' } }, item.name),
          h(Pill, { tone: item.corpus ? 'navy' : 'neutral', children: item.corpus ? '本地语料' : '虚构人物' }),
        )),
      ),
      h('div', { style: { fontFamily: T.sans, fontSize: 12, color: T.faint, marginTop: 14, lineHeight: 1.85 } },
        '带本地语料的受访者按资料作答；模拟回答由模型生成，不代表本人观点。'),
    ),
  )
}

/* ------------------------------------------------------------------ *
 * 说明页：定位与访谈方法（静态，不依赖服务端）
 * ------------------------------------------------------------------ */

/** 一段双向流向：上行走线朝 dir，下行反向。 */
function BridgeLane({ items }) {
  return h('div', { className: 'pw-lane', 'aria-hidden': true },
    items.map((item, index) => h(React.Fragment, { key: index },
      h('div', { className: 'pw-lane-label' }, item.label),
      h('div', { className: `pw-lane-track is-${item.dir}` }),
    )),
  )
}

// 卡片摘要沿用案例库交付说明页预览；slug 对应 cases/reports/<slug>.html。
const ABOUT_CASES = [
  { slug: 'shanshan', name: '杉杉', years: '1989—2026', kind: '创始人突然离世 · 任职与继承脱节', line: '指定谁来任职，不等于说清谁来继承。', end: '上市公司控制权转入国资' },
  { slug: 'yungkee', name: '镛记', years: '1942—2021', kind: '兄弟共同经营 · 合作基础破裂', line: '法院认定被破坏的，是一份没写进文件的共同理解。', end: '终审下令清盘控股公司，家族分流' },
  { slug: 'haixin', name: '海鑫', years: '1987—2016', kind: '创始人遇害 · 应急接班', line: '权力交到下一代，不等于经验、授权与风险应对也一起交接。', end: '停产重整，转入建龙体系后复产' },
  { slug: 'zhengbang', name: '正邦', years: '1985—2026', kind: '父子交接 · 周期高位扩张', line: '职位交接是一件事，控制权与治理能力的传承是长期过程。', end: '重整后家族失去上市公司控制权', pdf: true },
  { slug: 'leekumkee', name: '李锦记', years: '1888—2026', kind: '三次分家后立家族宪法', line: '条文遇到没写到的情况，要回到当初为什么这样定。', end: '延续五代；酱料业务首任外姓主席' },
  { slug: 'sabis', name: 'SABIS', years: '1886 起', kind: '两个家族共有 · 用人政策制度化', line: '原则保留弹性，同时指定由谁来判断。', end: '政策十余稿获全体股东同意' },
  { slug: 'newhope', name: '新希望', years: '1982—2026', kind: '兄弟分业 · 父女组合式接班', line: '放权要拆成事项、额度和期限，才知道放到了哪一步。', end: '交接进行中' },
  { slug: 'anta', name: '安踏', years: '1991—2026', kind: '兄弟共创 · 信托持股 · 下一代历练', line: '一次分配可以按贡献解释，下一代没参与那段创业。', end: '交接进行中' },
]

function CaseStrip() {
  const track = useRef(null)
  const range = useRef(null)
  const frame = useRef(0)
  const [scrollable, setScrollable] = useState(false)
  const [openCase, setOpenCase] = useState(null)

  // 直接写 input 的 value 和填充比例，不走 setState：每帧重渲染会让拖拽发涩。
  const sync = () => {
    const node = track.current
    const input = range.current
    if (!node || !input) return
    const max = node.scrollWidth - node.clientWidth
    const ratio = max > 4 ? Math.min(1, Math.max(0, node.scrollLeft / max)) : 0
    input.value = String(Math.round(ratio * 1000))
    input.style.setProperty('--pw-fill', `${(ratio * 100).toFixed(1)}%`)
    setScrollable(max > 4)
  }

  useEffect(() => {
    const node = track.current
    if (!node) return
    sync()
    const observer = new ResizeObserver(sync)
    observer.observe(node)
    const onScroll = () => {
      cancelAnimationFrame(frame.current)
      frame.current = requestAnimationFrame(sync)
    }
    node.addEventListener('scroll', onScroll, { passive: true })
    return () => {
      observer.disconnect()
      node.removeEventListener('scroll', onScroll)
      cancelAnimationFrame(frame.current)
    }
  }, [])

  // 拖动底部进度条：0–1000 映射到可滚动距离。
  const seek = (event) => {
    const node = track.current
    if (!node) return
    const max = node.scrollWidth - node.clientWidth
    node.scrollLeft = (Number(event.target.value) / 1000) * max
  }

  const navigate = (event) => {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return
    event.preventDefault()
    const node = track.current
    const [first, second] = node.children
    const stride = second ? second.offsetLeft - first.offsetLeft : node.clientWidth * 0.8
    node.scrollBy({ left: (event.key === 'ArrowLeft' ? -1 : 1) * stride, behavior: 'smooth' })
  }

  return h('section', { className: 'pw-about-sec pw-cases-section', 'aria-labelledby': 'pw-case-title' },
    h('div', { className: 'pw-cases-heading' },
      h('h3', {
        id: 'pw-case-title',
        style: { fontFamily: T.sans, fontSize: 14, fontWeight: 600, color: T.ink, margin: '0 0 5px' },
      }, '专业管理经验'),
      h('p', null, '八个家族案例，呈现接班、放权和制度延续中的不同取舍。点开卡片可看完整调研。')),
    h('ul', { id: 'pw-case-list', className: 'pw-cases-list', ref: track, tabIndex: 0,
      'aria-label': '八个家族传承案例', onKeyDown: navigate },
      ABOUT_CASES.map((item) => h('li', { key: item.slug, className: 'pw-case-item' },
        h('a', {
          className: 'pw-case',
          href: `/parable-api/cases/${item.slug}`,
          title: `打开「${item.name}」完整调研`,
          onClick: (event) => {
            if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button) return
            event.preventDefault()
            setOpenCase(item)
          },
        },
          h('div', { className: 'pw-case-head' }, h('h4', null, item.name), h('span', { className: 'pw-case-years' }, item.years)),
          h('div', { className: 'pw-case-kind' }, item.kind),
          h('p', { className: 'pw-case-line' }, item.line),
          h('p', { className: 'pw-case-result' }, item.end),
          h('span', { className: 'pw-case-more' }, item.pdf ? '阅读完整调研（PDF）↗' : '阅读完整调研 ↗'))))),
    h('div', { className: 'pw-cases-rail' },
      h('input', {
        ref: range,
        className: 'pw-cases-range',
        type: 'range',
        min: 0,
        max: 1000,
        step: 1,
        defaultValue: 0,
        style: { '--pw-fill': '0%' },
        disabled: !scrollable,
        'aria-label': '案例浏览进度',
        onChange: seek,
      }),
      h('span', { className: 'pw-cases-count', 'aria-hidden': true }, '拖动浏览')),
    h('p', { className: 'pw-cases-footnote' }, '案例依据公开报道、公司公告与法院判决整理。卡片中的经验为研究归纳，末行记录案例整理时的进展。'),
    openCase && h(CaseReportModal, { item: openCase, onClose: () => setOpenCase(null) }),
  )
}

/**
 * 案例完整调研：在工作台里用遮罩阅读。
 * 不新开标签页——独立标签页拿不到工作台的连接凭据，会被拦成 401。
 */
function CaseReportModal({ item, onClose }) {
  const [state, setState] = useState({ status: 'loading', value: '' })
  const [error, setError] = useState('')

  useEffect(() => {
    let alive = true
    let objectUrl = ''
    const load = async () => {
      try {
        const response = await fetch(`/parable-api/cases/${item.slug}`)
        if (!response.ok) throw new Error(response.status === 404 ? '没有找到这份调研' : `读取失败（${response.status}）`)
        if (item.pdf) {
          const blob = await response.blob()
          objectUrl = URL.createObjectURL(blob)
          if (alive) setState({ status: 'ready', value: objectUrl, pdf: true })
        } else {
          const text = await response.text()
          if (alive) setState({ status: 'ready', value: text, pdf: false })
        }
      } catch (cause) {
        if (alive) setError(String(cause?.message ?? cause))
      }
    }
    load()
    return () => {
      alive = false
      if (objectUrl) URL.revokeObjectURL(objectUrl)
    }
  }, [item.slug])

  useEffect(() => {
    const onKey = (event) => { if (event.key === 'Escape') onClose() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  const body = error
    ? h('div', { className: 'pw-case-report-loading' }, error)
    : state.status !== 'ready'
      ? h('div', { className: 'pw-case-report-loading' }, '正在打开完整调研…')
      : h('iframe', {
          className: 'pw-case-report-frame',
          title: `${item.name}完整调研`,
          sandbox: state.pdf ? undefined : 'allow-scripts allow-popups allow-popups-to-escape-sandbox allow-modals',
          srcDoc: state.pdf ? undefined : state.value,
          src: state.pdf ? state.value : undefined,
        })

  return h(Overlay, { className: 'pw-overlay', onClick: (event) => { if (event.target === event.currentTarget) onClose() } },
    h('div', { className: 'pw-case-report', role: 'dialog', 'aria-modal': 'true', 'aria-label': `${item.name}完整调研` },
      h('div', { className: 'pw-case-report-head' },
        h('div', null,
          h('div', { className: 'pw-case-report-title' }, item.name),
          h('div', { className: 'pw-case-report-sub' }, `${item.years} · ${item.kind}`)),
        h('button', { type: 'button', className: 'pw-case-report-close', 'aria-label': '关闭', onClick: onClose }, '×')),
      body))
}

function About() {
  const eyebrow = (text) => h('div', { className: 'pw-about-eyebrow' }, text)

  const role = (name, line) => h('div', { className: 'pw-role' },
    h('div', { className: 'pw-role-name' }, name),
    h('div', { className: 'pw-role-line' }, line),
  )

  const method = (name, line) => h('div', { className: 'pw-method' },
    h('h4', null, name),
    h('p', null, line),
  )

  const rule = (index, title, line) => h('div', { className: 'pw-rule' },
    h('div', { className: 'pw-rule-num' }, index),
    h('div', { className: 'pw-rule-title' }, title),
    h('div', { className: 'pw-rule-line' }, line),
  )

  return h('div', { className: 'pw-about pw-fade' },
    h('div', null,
      eyebrow('About / 说明'),
      h('h2', {
        style: {
          fontFamily: T.sans, fontSize: 31, fontWeight: 600, color: T.ink,
          letterSpacing: '.02em', margin: '0 0 14px',
        },
      }, 'parable，家族寓言'),
      h('p', {
        style: { fontFamily: T.sans, fontSize: 14.5, color: T.muted, lineHeight: 2, margin: 0, maxWidth: 760 },
      }, '连接家族成员与律师：不只保存规则的结论，更保留它的制定依据 —— 让规则在新的家族情境下仍能被理解、讨论和完善。'),
    ),

    h('section', { className: 'pw-about-sec' },
      h('div', { className: 'pw-bridge' },
        h('div', { className: 'pw-side' },
          h('div', { className: 'pw-side-tag' }, '家族'),
          role('创始人', '在讲述中重新审视自己的意愿'),
          role('家族后代', '受规则约束，也保留商议的空间'),
        ),
        h(BridgeLane, {
          items: [
            { label: '经历 · 期待', dir: 'right' },
            { label: '追问 · 澄清', dir: 'left' },
          ],
        }),
        h('div', { className: 'pw-bridge-bar' }, h('span', null, 'PARABLE')),
        h(BridgeLane, {
          items: [
            { label: '记录 · 未决', dir: 'right' },
            { label: '框架 · 草案', dir: 'left' },
          ],
        }),
        h('div', { className: 'pw-side' },
          h('div', { className: 'pw-side-tag' }, '专业方'),
          role('律师事务所', '输入框架与草案，取回记录、证据与未决'),
        ),
      ),
      h('div', { className: 'pw-about-note' },
        '个人表达 ≠ 家族共识；法律判断与定稿由律师与有权主体负责。'),
    ),

    h('section', { className: 'pw-about-sec' },
      eyebrow('Charter / 活的宪章'),
      h('h3', {
        style: { fontFamily: T.sans, fontSize: 23, fontWeight: 600, color: T.ink, letterSpacing: '.02em', margin: '0 0 10px' },
      }, '宪章不只是一组条款'),
      h('p', { style: { fontFamily: T.sans, fontSize: 13.5, color: T.muted, lineHeight: 1.95, margin: '0 0 14px', maxWidth: 780 } },
        '一份还能继续生长的宪章，除了写下「怎么做」，还要留下「为什么这样做」：这些安排从哪些经历里长出来、当时在哪些代价之间做了取舍、哪些地方其实还没有想清楚。'),
      h('p', { style: { fontFamily: T.sans, fontSize: 13.5, color: T.muted, lineHeight: 1.95, margin: 0, maxWidth: 780 } },
        '这样下一代遇到新情况时，能理解规则而不是照抄；要改的时候，也知道改的是什么、为什么改。'),
      h('div', { className: 'pw-rules' },
        rule('01 / BASIS', '每条规则有来由', '能回到具体的事与当时的判断，而不是只剩一句结论。'),
        rule('02 / OPEN', '未决就标未决', '还没想清楚的地方如实保留，不替家族提前拍板。'),
        rule('03 / REVISE', '允许被修订', '把条件、代价与依据一起留下，下一代才知道从哪里改起。'),
      ),
      h('div', { className: 'pw-about-note' },
        'parable 提供的是理解、依据与未决；条款起草、法律判断与定稿仍由律师和有权主体完成。'),
    ),

    h('section', { className: 'pw-about-sec' },
      eyebrow('Method / 访谈方法'),
      h('h3', {
        style: { fontFamily: T.sans, fontSize: 23, fontWeight: 600, color: T.ink, letterSpacing: '.02em', margin: '0 0 10px' },
      }, '围绕核心愿景，动态决定下一问'),
      h('p', { style: { fontFamily: T.sans, fontSize: 13.5, color: T.muted, lineHeight: 1.95, margin: 0 } },
        '不是按清单逐项打勾，而是在对话中不断识别「还缺哪一项关键理解」。'),
      h('div', { className: 'pw-method-card' },
        h('div', { className: 'pw-core' },
          h('strong', null, '发现核心愿景'),
          h('span', null, '首次回答后，形成可修订的主要关切'),
        ),
        h('div', { className: 'pw-stroke' }),
        h('div', { className: 'pw-sense' },
          h('strong', null, '每轮愿景察觉'),
          h('p', null, '理解回答 → 关联愿景 → 识别理解缺口 → 决定下一问'),
        ),
        h('div', { className: 'pw-branch' },
          method('经历与认识', '为什么在意？判断如何形成？'),
          method('张力挑战', '何时成立？有哪些重要取舍？'),
          method('规则探索', h('span', null, '什么样的规则能保留创始人的意思？', h('br'), '自由度与约束度的平衡')),
        ),
        h('div', { className: 'pw-loop' },
          h('span', null, '↶'),
          h('span', null, '方法可相互切换；新的认识回到下一轮愿景察觉'),
        ),
        h('div', { className: 'pw-memory' },
          '持续保留：愿景理解 / 回答证据 / 未决问题 / 阶段性规则设想'),
      ),
      h('div', { className: 'pw-rules' },
        rule('01 / ORIENT', '始终围绕重要关切', '不因一个好追问的细节，偏离他真正想留下的东西。'),
        rule('02 / ADAPT', '允许纠正与拒绝', '理解可以修正；坚持、犹豫与暂时未决也是有效结果。'),
        rule('03 / CLOSE', '规则不是必经终点', '可小结、转向、暂停；合适时才探索粗略规则。'),
      ),
    ),

    h('section', { className: 'pw-about-sec' },
      eyebrow('Status / 功能开发中'),
      h('div', null,
        h('div', { style: { fontFamily: T.sans, fontSize: 14, fontWeight: 600, color: T.ink, marginBottom: 5 } }, '家族内部上下文'),
        h('div', { style: { fontFamily: T.sans, fontSize: 13, color: T.muted, lineHeight: 1.95 } },
          '把同一个人的多轮访谈接续起来，也把不同家族成员的理解放在一起对照：哪些判断一致、哪些有分歧、分歧来自处境还是立场。')),
    ),

    h(CaseStrip),
  )
}

/* ------------------------------------------------------------------ *
 * 页面外壳
 * ------------------------------------------------------------------ */

const TABS = [
  { id: 'interview', label: '访谈', index: '01' },
  { id: 'records', label: '记录', index: '02' },
  { id: 'documents', label: '文档', index: '03' },
  { id: 'settings', label: '设置', index: '04' },
  { id: 'about', label: '说明' },
]

/**
 * 封面图说明：悬停时问号收进卡片，卡片右上角落在问号原来的位置。
 * 点击钉住，Esc 或点击别处收起；只在有壁画的页面渲染。
 */
function CoverNote() {
  const [hovered, setHovered] = useState(false)
  const [focused, setFocused] = useState(false)
  const [pinned, setPinned] = useState(false)
  const boxRef = useRef(null)
  const open = hovered || focused || pinned

  useEffect(() => {
    if (!pinned) return undefined
    const onKey = (event) => { if (event.key === 'Escape') setPinned(false) }
    const onDown = (event) => { if (boxRef.current && !boxRef.current.contains(event.target)) setPinned(false) }
    document.addEventListener('keydown', onKey)
    document.addEventListener('mousedown', onDown)
    return () => {
      document.removeEventListener('keydown', onKey)
      document.removeEventListener('mousedown', onDown)
    }
  }, [pinned])

  return h('div', {
    className: open ? 'pw-note is-open' : 'pw-note',
    ref: boxRef,
    onMouseEnter: () => setHovered(true),
    onMouseLeave: () => setHovered(false),
  },
    h('button', {
      type: 'button',
      className: 'pw-note-btn',
      'aria-label': '关于封面图',
      'aria-expanded': open ? 'true' : 'false',
      onFocus: () => setFocused(true),
      onBlur: () => setFocused(false),
      onClick: () => setPinned((value) => !value),
    }, '?'),
    h('div', { className: 'pw-note-card' },
      h('div', { className: 'pw-note-title' }, '鹿王本生图 · 北魏'),
      h('p', { className: 'pw-note-body' }, '佛教的本生故事，讲述佛陀前世的修行与善行。慈悲、信义与人生的智慧，被寄托在一个个故事之中，供世人领悟，代代传述。'),
      h('p', { className: 'pw-note-body' }, '九色鹿救人，却遭背弃。它在国王面前陈情，令其醒悟。古人将这段故事绘于敦煌石壁，使其中的教诲穿越千年，至今仍能启迪观者。'),
      h('div', { className: 'pw-note-foot' }, '敦煌莫高窟第257窟 · 北魏 · 画面为局部'),
    ),
  )
}

function Shell({ children, tab, onTab, status, version, wall = false, conversation = false }) {
  const walled = wall
  return h('div', {
    className: conversation ? 'pw-root pw-conversation-page' : walled ? 'pw-root pw-walled' : 'pw-root',
    style: {
      display: 'flex', flexDirection: 'column', height: '100%', minHeight: conversation ? 0 : 560,
      color: T.ink, fontFamily: T.sans,
    },
  },
    h('div', { className: walled ? 'pw-wall' : 'pw-wall is-off' },
      h('div', { className: 'pw-wall-img' }),
      h('div', { className: 'pw-wall-fade' }),
    ),
    h('div', { className: 'pw-topline' }),
    h('header', {
      style: {
        display: 'flex', alignItems: 'center', justifyContent: 'space-between',
        gap: 20, padding: '26px 44px 0',
      },
    },
      h('div', { style: { display: 'flex', alignItems: 'center', gap: 18 } },
        h('div', {
          style: {
            width: 44, height: 44, borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center',
            background: T.accent, color: '#ffffff', fontFamily: T.brand, fontSize: 19, fontWeight: 600,
            letterSpacing: '.02em',
            boxShadow: '0 0 0 1px rgba(125,48,59,.55), 0 0 0 5px #fafafb, 0 0 0 6px rgba(125,48,59,.3), 0 12px 26px -18px rgba(27,29,33,.9)',
          },
        }, 'P'),
        h('div', null,
          h('div', { style: { display: 'flex', alignItems: 'baseline', gap: 12 } },
            h('span', { style: { fontFamily: T.brand, fontSize: 19, fontWeight: 600, letterSpacing: '.14em' } }, 'parable'),
            h('span', {
              style: {
                fontFamily: T.brand, fontSize: 13.5, fontWeight: 600,
                color: walled ? '#4a4f57' : T.inkSoft, letterSpacing: '.16em',
              },
            }, '家族寓言'),
          ),
          h('div', { style: { fontFamily: T.sans, fontSize: 10.5, color: walled ? '#4a4f57' : T.muted, letterSpacing: '.2em', marginTop: 3 } }, '一生的故事 · 世代的智慧'),
        ),
      ),
      h('div', { style: { display: 'flex', alignItems: 'center', gap: 10 } },
        walled ? h(CoverNote) : null,
        h(Pill, { tone: status === 'ok' ? 'green' : 'neutral', children: status === 'ok' ? '服务端已连接' : status === 'error' ? '服务端未响应' : '连接中' }),
        h(Pill, { children: `插件 v${version}` }),
      ),
    ),
    h('nav', {
      style: {
        display: 'flex', gap: 4, padding: '22px 44px 0', borderBottom: `1px solid ${walled ? 'rgba(222,225,229,.85)' : T.line}`, marginTop: 18,
      },
    },
      TABS.map((item) => h('button', {
        key: item.id, type: 'button', onClick: () => onTab(item.id),
        className: 'pw-btn pw-nav-tab', 'aria-current':tab === item.id ? 'page' : undefined,
        style: {
          cursor: 'pointer',
          background: tab === item.id ? T.accentMist : 'transparent', border: 'none',
          boxShadow: tab === item.id ? `inset 0 -2px 0 ${T.accent}` : undefined,
          borderRadius: '8px 8px 0 0',
          fontFamily: T.sans, fontSize: 13.5,
          fontWeight: tab === item.id ? 600 : 500, color: tab === item.id ? T.accentDeep : T.muted,
          marginBottom: -1,
        },
      },
        h('span',{className:'pw-nav-label'},
          tab === item.id && h('span',{className:'pw-nav-dot','aria-hidden':true}),
          item.index && h('span',{style:{fontSize:10.5,color:tab === item.id ? T.accent : (walled ? '#4a4f57' : T.faint),letterSpacing:'.1em'}},item.index),
          item.label),
      )),
    ),
    h('main', {
      className: conversation ? 'pw-main' : 'pw-scroll pw-main',
    }, children),
    h('div', { className: 'pw-colophon' },
      h('span', null, 'parable 家族寓言'),
      h('span', { style: { color: '#8b9199' } }, '·'),
      h('span', null, '一生的故事，世代的智慧'),
      h('span', { style: { color: '#8b9199' } }, '·'),
      h('span', null, `v${version}`),
    ),
  )
}

/* ------------------------------------------------------------------ *
 * 总结页
 * ------------------------------------------------------------------ */

const SUMMARY_TABS = [
  { id: 'record', label: '访谈纪要', hint: '按访谈内容自主整理，可以独立阅读' },
  { id: 'interviewer', label: '采访者总结', hint: '按访谈框架复盘提问与理解' },
]

/** 极简 Markdown：标题、列表、表格、粗体、段落。 */
function renderSummaryText(text) {
  const inline = (value) => String(value).split(/(\*\*[^*]+\*\*)/g).filter(Boolean).map((part, index) =>
    part.startsWith('**') && part.endsWith('**')
      ? h('strong', { key: index, style: { fontWeight: 600, color: T.ink } }, part.slice(2, -2))
      : part)

  const splitRow = (line) => line.trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map((cell) => cell.trim())

  const nodes = []
  let items = []
  const flush = () => {
    if (!items.length) return
    nodes.push(h('ul', {
      key: `ul-${nodes.length}`,
      style: { margin: '2px 0 14px', paddingLeft: 22, fontFamily: T.sans, fontSize: 14.5, lineHeight: 2, color: T.inkSoft },
    }, items.map((item, index) => h('li', { key: index, style: { marginBottom: 5 } }, inline(item)))))
    items = []
  }

  const lines = String(text ?? '').split('\n')
  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index].replace(/\s+$/, '')
    if (!line.trim()) { flush(); continue }

    // 表格：表头行 + |---|---| 分隔行，后面连续的行都是表格行。
    if (/^\|/.test(line.trim())) {
      const next = (lines[index + 1] ?? '').trim()
      if (/^\|?[\s:|-]+\|?$/.test(next) && next.includes('-')) {
        flush()
        const header = splitRow(line)
        index += 2
        const rows = []
        while (index < lines.length && /^\|/.test(lines[index].trim())) {
          rows.push(splitRow(lines[index]))
          index += 1
        }
        index -= 1
        nodes.push(h('div', {
          key: `table-${index}`,
          style: { overflowX: 'auto', margin: '4px 0 18px' },
        },
          h('table', {
            style: { width: '100%', borderCollapse: 'collapse', fontFamily: T.sans, fontSize: 13, lineHeight: 1.7, color: T.inkSoft },
          },
            h('thead', null, h('tr', null, header.map((cell, cellIndex) => h('th', {
              key: cellIndex,
              style: {
                textAlign: 'left', padding: '8px 10px', borderBottom: `1px solid ${T.line}`,
                color: T.muted, fontWeight: 600, whiteSpace: 'nowrap',
              },
            }, inline(cell))))),
            h('tbody', null, rows.map((row, rowIndex) => h('tr', { key: rowIndex },
              row.map((cell, cellIndex) => h('td', {
                key: cellIndex,
                style: { padding: '9px 10px', borderBottom: `1px solid ${T.lineSoft}`, verticalAlign: 'top' },
              }, inline(cell))))))))
        )
        continue
      }
    }

    const heading = /^(#{1,4})\s+(.*)$/.exec(line)
    if (heading) {
      flush()
      const level = heading[1].length
      nodes.push(h('div', {
        key: `h-${index}`,
        style: {
          fontFamily: T.sans, fontWeight: 600, color: T.ink, letterSpacing: '.02em',
          fontSize: level <= 1 ? 20 : level === 2 ? 17 : 15,
          margin: index === 0 ? '0 0 10px' : '24px 0 8px',
        },
      }, heading[2]))
      continue
    }

    const item = /^[-*]\s+(.*)$/.exec(line)
    if (item) { items.push(item[1]); continue }
    flush()
    nodes.push(h('p', {
      key: `p-${index}`,
      style: { margin: '0 0 13px', fontFamily: T.sans, fontSize: 14.5, lineHeight: 2.05, color: T.inkSoft },
    }, inline(line)))
  }
  flush()
  return nodes
}

/** 家属用稿只从本人勾选的发言生成，排除内部笔记、未采用建议及调试信息。 */
function FamilyReview({ interview }) {
  const [selected, setSelected] = useState([])
  const [recipient, setRecipient] = useState('')
  const answers = interview.messages.filter(m => m.actor === 'respondent')
  const exportFile = () => {
    const paragraphs = answers.filter(m => selected.includes(m.id)).map(m => m.content)
    const text = ['# 价值观传承记录', interview.title, recipient.trim() ? '留给：' + recipient.trim() : '', ...paragraphs].filter(Boolean).join('\n\n')
    const url = URL.createObjectURL(new Blob([text], {type:'text/markdown;charset=utf-8'}))
    const link = document.createElement('a')
    link.href = url; link.download = '传承记录-' + interview.id + '.md'; link.click()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  }
  return h('details',{className:'pw-materials'},h('summary',null,'本人审阅 · 选择留给家人的段落'),
    h('input',{'aria-label':'留给谁',value:recipient,placeholder:'留给谁（可选）',onChange:e=>setRecipient(e.target.value)}),
    answers.map(m=>h('label',{key:m.id},h('input',{type:'checkbox',checked:selected.includes(m.id),onChange:e=>setSelected(ids=>e.target.checked?[...ids,m.id]:ids.filter(id=>id!==m.id))}),m.content)),
    h(Button,{disabled:!selected.length,onClick:exportFile},'导出所选段落'))
}

function SummaryView({ interview, tab, preview, busy, onTab, onBack, onGenerate, onSave }) {
  const active = SUMMARY_TABS.find((item) => item.id === tab) ?? SUMMARY_TABS[0]
  const tabs = interview.source === 'import' ? SUMMARY_TABS.filter((item) => item.id === 'record') : SUMMARY_TABS
  const summary = interview.summaries?.[active.id]
  const ended = interview.status === 'ended'
  const status = !summary ? null : summary.status ?? (summary.text ? 'done' : null)
  const runningStale = status === 'running' && summary?.at && Date.now() - Date.parse(summary.at) > 10 * 60 * 1000
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState('')

  useEffect(() => { setEditing(false) }, [active.id, summary?.at])

  const meta = [
    interview.snapshot?.respondent?.name,
    fmtTime(interview.createdAt),
    `${interview.messages.filter((m) => m.actor === 'interviewer').length} 轮`,
    `v${interview.snapshot?.interviewer?.version ?? ''}`,
  ].filter(Boolean).join(' · ')

  const card = (children) => h('div', {
    style: { background: T.card, border: `1px solid ${T.line}`, borderRadius: T.cardRadius, padding: '26px 30px' },
  }, children)

  const body = !ended
    ? h('div', { style: { fontFamily: T.sans, fontSize: 13.5, color: T.muted, lineHeight: 2 } },
      '访谈结束后才能生成总结。可以先回到访谈，把它谈完。')
    : preview?.type === active.id ? h('div',null,h('small',null,'正在生成'+active.label+'…'),renderSummaryText(preview.text))
    : status === 'running' && !runningStale
      ? h('div', null,
        h('div', { style: { display: 'flex', alignItems: 'center', gap: 10, marginBottom: 10 } },
          h('span', { className: 'pw-dot', style: { width: 7, height: 7, borderRadius: 999, background: T.accent, display: 'inline-block' } }),
          h('span', { style: { fontFamily: T.sans, fontSize: 14, color: T.inkSoft } }, `正在生成${active.label}…`)),
        h('div', { style: { fontFamily: T.sans, fontSize: 12.5, color: T.muted, lineHeight: 2 } },
          '可以离开这个页面，生成会在后台继续；回来时会自动显示结果。'),
        h('div', { style: { fontFamily: T.sans, fontSize: 11.5, color: T.faint, marginTop: 10 } },
          `开始于 ${fmtTime(summary.at)}`))
      : status === 'failed'
        ? h('div', null,
          h('div', { style: { fontFamily: T.sans, fontSize: 13.5, color: '#9e3b22', lineHeight: 2, marginBottom: 6 } },
            `上一次生成没有完成：${summary.error || '未知原因'}`),
          h('div', { style: { fontFamily: T.sans, fontSize: 12, color: T.faint, lineHeight: 2, marginBottom: 18 } },
            '可以重新生成。'),
          h(Button, { variant: 'primary', disabled: busy, onClick: () => onGenerate(active.id) }, '重新生成'))
        : !summary?.text
          ? h('div', null,
            h('div', { style: { fontFamily: T.sans, fontSize: 13.5, color: T.muted, lineHeight: 2, marginBottom: 8 } }, active.hint),
            runningStale
              ? h('div', { style: { fontFamily: T.sans, fontSize: 12, color: T.faint, lineHeight: 2, marginBottom: 18 } },
                '上一次生成似乎中断了，可以重新生成。')
              : null,
            h(Button, { variant: 'primary', disabled: busy, onClick: () => onGenerate(active.id) },
              busy ? '正在整理…' : `生成${active.label}`))
          : editing
            ? h('div', null,
          h('textarea', {
            className: 'pw-input pw-textarea', value: draft, rows: 18,
            onChange: (event) => setDraft(event.target.value),
            style: {
              width: '100%', fontFamily: T.sans, fontSize: 14, lineHeight: 1.95, color: T.inkSoft,
              background: '#ffffff', border: `1px solid ${T.line}`, borderRadius: T.controlRadius, padding: '14px 16px', resize: 'vertical',
            },
          }),
          h('div', { style: { display: 'flex', gap: 10, marginTop: 14 } },
            h(Button, { variant: 'primary', disabled: busy, onClick: async () => { if (await onSave(active.id, draft) !== false) setEditing(false) } }, '保存'),
            h(Button, { disabled: busy, onClick: () => setEditing(false) }, '取消')))
        : h('div', null,
          renderSummaryText(summary.text),
          h('div', {
            style: {
              display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap',
              marginTop: 26, paddingTop: 16, borderTop: `1px solid ${T.lineSoft}`,
            },
          },
            h('span', { style: { fontFamily: T.sans, fontSize: 11.5, color: T.faint, marginRight: 'auto' } },
              `生成于 ${fmtTime(summary.at)}${summary.editedAt ? ` · 编辑于 ${fmtTime(summary.editedAt)}` : ''}`),
            h(Button, { size: 'sm', disabled: busy, onClick: () => { setDraft(summary.text); setEditing(true) } }, '编辑'),
            h(Button, { size: 'sm', disabled: busy, onClick: () => onGenerate(active.id) }, '重新生成'),
            h(Button, {
              size: 'sm',
              onClick: () => window.open(`/parable-api/interviews/${interview.id}/export?format=md&summary=${active.id}`, '_blank'),
            }, '导出'),
          ))

  return h('div', { className: 'pw-fade', style: { width: '100%', maxWidth: 880, margin: '0 auto', padding: '4px 0 28px' } },
    h('div', { style: { display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 20, marginBottom: 20 } },
      h('div', { style: { minWidth: 0 } },
        h('div', { style: { display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8 } },
          h(Pill, { tone: 'accent', children: '总结' }),
          h(Pill, { tone: ended ? 'neutral' : 'green', children: ended ? '已结束' : '进行中' }),
        ),
        h('h2', { style: { fontFamily: T.sans, fontSize: 25, fontWeight: 600, margin: 0, color: T.ink, letterSpacing: '.02em' } }, interview.title),
        h('div', { style: { fontFamily: T.sans, fontSize: 12, color: T.muted, marginTop: 9 } }, meta),
      ),
      h(Button, { size: 'sm', onClick: onBack }, '← 返回'),
    ),
    h('div', { style: { display: 'flex', gap: 8, marginBottom: 18 } },
      tabs.map((item) => h('button', {
        key: item.id,
        type: 'button',
        onClick: () => onTab(item.id),
        style: {
          fontFamily: T.sans, fontSize: 13, padding: '8px 16px', borderRadius: 999, cursor: 'pointer',
          border: `1px solid ${item.id === active.id ? '#bc858f' : T.line}`,
          background: item.id === active.id ? T.accentMist : T.card,
          color: item.id === active.id ? '#5e2029' : T.muted,
          fontWeight: item.id === active.id ? 600 : 400,
        },
      }, item.label))),
    card(body),
    interview.mode === 'human' && interview.status === 'ended' && h(FamilyReview,{interview}),
  )
}

/* ------------------------------------------------------------------ *
 * 导入外部记录
 * ------------------------------------------------------------------ */

function ImportDialog({ document, folders, onClose, onDone }) {
  const [preview, setPreview] = useState(null)
  const fileName = document.name
  const [title, setTitle] = useState('')
  const [respondentName, setRespondentName] = useState('')
  const [folder, setFolder] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  useEffect(() => {
    let active = true
    api('/documents/' + document.id + '/transcript').then(data => {
      if (active) { setPreview(data); setTitle(data.title) }
    }).catch(err => { if (active) setError(err.message) })
    return () => { active = false }
  }, [document.id])

  const submit = async () => {
    if (!preview) return
    setBusy(true)
    setError('')
    try {
      const data = await api('/interviews/import', {
        method: 'POST',
        body: JSON.stringify({
          documentId: document.id,
          title,
          respondentName,
          folder,
          originalName: fileName,
        }),
      })
      onDone(data)
    } catch (err) {
      setError(String(err?.message || err))
    } finally {
      setBusy(false)
    }
  }

  const field = (label, node) => h('div', { style: { marginBottom: 14 } },
    h('div', { style: { fontFamily: T.sans, fontSize: 11.5, color: T.muted, marginBottom: 6 } }, label),
    node)

  const input = (props) => h('input', {
    className: 'pw-input',
    ...props,
    style: {
      width: '100%', fontFamily: T.sans, fontSize: 13.5, color: T.ink,
      background: '#ffffff', border: `1px solid ${T.line}`, borderRadius: T.controlRadius, padding: '9px 11px',
      ...(props?.style ?? {}),
    },
  })

  return h(Overlay, { className: 'pw-overlay', onClick: (event) => { if (event.target === event.currentTarget) onClose() } },
    h('div', {
      style: {
        width: 640, maxWidth: '92vw', maxHeight: '86vh', overflow: 'auto',
        background: T.card, border: `1px solid ${T.line}`, borderRadius: T.cardRadius, padding: '26px 28px',
        boxShadow: '0 24px 60px rgba(30,30,30,.16)',
      },
    },
      h('div', { style: { display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', marginBottom: 6 } },
        h('h3', { style: { fontFamily: T.sans, fontSize: 21, fontWeight: 600, margin: 0, color: T.ink } }, '导入访谈记录'),
        h('button', {
          type: 'button', className: 'pw-link', onClick: onClose,
          style: { background: 'none', border: 'none', cursor: 'pointer', fontFamily: T.sans, fontSize: 20, color: T.faint, lineHeight: 1 },
        }, '×')),
      h('div', { style: { fontFamily: T.sans, fontSize: 12.5, color: T.muted, lineHeight: 1.9, marginBottom: 18 } },
        '从归档文档「' + fileName + '」识别说话人并生成访谈记录。'),
      !preview && !error && h('p',null,'正在识别记录…'),
      error ? h('div', { style: { fontFamily: T.sans, fontSize: 12.5, color: '#9e3b22', background: '#f7eff1', border: '1px solid #efd5cf', borderRadius: T.controlRadius, padding: '9px 11px', marginBottom: 14 } }, error) : null,

      preview ? h('div', null,
        h('div', {
          style: {
            background: '#fafafb', border: `1px solid ${T.line}`, borderRadius: T.controlRadius, padding: '13px 15px',
            fontFamily: T.sans, fontSize: 12.5, color: T.inkSoft, lineHeight: 1.9, marginBottom: 16,
          },
        },
          h('div', null, `识别结果：${formatName(preview.format)} · ${preview.turns} 段 · ${preview.chars} 字`),
          preview.speakers?.length
            ? h('div', null, `说话人：${preview.speakers.map((s) => `${s.label}${s.role === 'interviewer' ? '（采访者）' : s.role === 'respondent' ? '（受访者）' : '（未识别）'}`).join('、')}`)
            : h('div', null, '没有识别出说话人，将作为一份原始记录导入。'),
          preview.sample?.length
            ? h('div', { style: { marginTop: 8, paddingTop: 8, borderTop: `1px solid ${T.line}`, color: T.muted, whiteSpace: 'pre-wrap', maxHeight: 130, overflow: 'auto' } },
              preview.sample.map((m, i) => `${m.actor === 'interviewer' ? '采访者' : m.actor === 'respondent' ? '受访者' : '原始记录'}：${m.content.slice(0, 90)}${m.content.length > 90 ? '…' : ''}`).join('\n'))
            : null),

        field('标题', input({ value: title, onChange: (event) => setTitle(event.target.value), maxLength: 120 })),
        field('受访者（可选）', input({ value: respondentName, onChange: (event) => setRespondentName(event.target.value), maxLength: 40, placeholder: '例如：父亲' })),
        folders.length
          ? field('文件夹', h('select', {
            className: 'pw-input', value: folder, onChange: (event) => setFolder(event.target.value),
            style: {
              width: '100%', fontFamily: T.sans, fontSize: 13.5, color: T.ink,
              background: '#ffffff', border: `1px solid ${T.line}`, borderRadius: T.controlRadius, padding: '9px 11px',
            },
          },
            h('option', { value: '' }, '未分类'),
            folders.map((item) => h('option', { key: item.id, value: item.id }, item.name))))
          : null,
      ) : null,

      h('div', { style: { display: 'flex', justifyContent: 'flex-end', gap: 10, marginTop: 20 } },
        h(Button, { disabled: busy, onClick: onClose }, '取消'),
        h(Button, { variant: 'primary', disabled: busy || !preview, onClick: submit }, busy ? '处理中…' : '导入')),
    ),
  )
}

/* ------------------------------------------------------------------ *
 * 主页面
 * ------------------------------------------------------------------ */

function WorkbenchPage() {
  ensureStyle()
  const [tab, setTab] = useState('interview')
  const [status, setStatus] = useState('checking')
  const [version, setVersion] = useState('0.0.2')
  const [config, setConfig] = useState(null)
  const [interviews, setInterviews] = useState([])
  const [folders, setFolders] = useState([])
  const [current, setCurrent] = useState(null)
  const [animatedQuestion, setAnimatedQuestion] = useState(null)
  const [summaryView, setSummaryView] = useState(null)
  const [importOpen, setImportOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const [running, setRunning] = useState(false)
  const stopRef = useRef(false)
  const epochRef = useRef(0)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [pendingDelete, setPendingDelete] = useState(null)
  const [deleting, setDeleting] = useState(false)
  const [docRevision, setDocRevision] = useState(0)
  const [pendingEnd, setPendingEnd] = useState(null)
  const [summaryBusy, setSummaryBusy] = useState(false)
  const [turnPreview, setTurnPreview] = useState(null)
  const [summaryPreview, setSummaryPreview] = useState(null)
  const [autoCallId, setAutoCallId] = useState('')
  const stepAbortRef = useRef(null)
  // Keep transient text tied to its interview and epoch. A final response can only update its owner.
  async function streamTurn(id, action, epoch, previousMessageId, signal) {
    try {
      const result = await generate('/interviews/'+id+'/'+action, {}, text => {
        if (epoch === epochRef.current) setTurnPreview({ id, action, epoch, text, previousMessageId })
      }, signal)
      if (epoch !== epochRef.current) return null
      const lastMessage = result.messages.at(-1)
      if (action === 'step' && lastMessage?.actor === 'interviewer' && lastMessage.id !== previousMessageId) {
        setAnimatedQuestion({id, epoch, messageId:lastMessage.id, previousMessageId})
      }
      setCurrent(result)
      return result
    } finally {
      setTurnPreview(current => current?.id === id && current.epoch === epoch ? null : current)
    }
  }

  const currentRef = useRef(null)
  useEffect(() => { currentRef.current = current }, [current])

  const refresh = useCallback(async () => {
    try {
      const data = await api('/state')
      const list = data.interviews ?? []
      setConfig(data.config)
      setInterviews(list)
      setFolders(data.folders ?? [])
      setVersion(data.version ?? version)
      setStatus('ok')
      if (data.version && data.version !== CLIENT_VERSION) {
        setNotice(`服务端仍在 v${data.version}，页面是 v${CLIENT_VERSION}；重启 DSH 后新接口才会生效。`)
      }
      // 记录被删除或清理后，浏览器里可能还留着上一场的状态。
      if (currentRef.current && !list.some((item) => item.id === currentRef.current.id)) {
        setCurrent(null)
        setError('这场访谈的记录已不存在，可能已被删除。已为你返回新建页。')
      }
    } catch (err) {
      setStatus('error')
      setError(err.message)
    }
  }, [])

  useEffect(() => { refresh() }, [refresh])

  /* 取消回收站：删除不可恢复，先确认再一次删掉。 */
  async function confirmDelete() {
    const target = pendingDelete
    if (!target || deleting) return
    setDeleting(true); setError('')
    try {
      await api('/' + target.type + '/' + target.item.id, { method: 'DELETE' })
      if (target.type === 'documents') setDocRevision(n => n + 1)
      else {
        if (currentRef.current?.id === target.item.id) {
          epochRef.current++
          stopRef.current = true
          currentRef.current = null
          setCurrent(null)
        }
        await refresh()
      }
      setPendingDelete(null)
      setNotice('「' + (target.item.name || target.item.title) + '」已删除。')
    } catch (err) { setError(err.message) }
    finally { setDeleting(false) }
  }

  useEffect(() => {
    if (!notice) return undefined
    const timer = setTimeout(() => setNotice(''), 5000)
    return () => clearTimeout(timer)
  }, [notice])

  // 总结在后台生成时，回到页面会自动轮询，直到状态变成完成或失败。
  useEffect(() => {
    if (!summaryView) return undefined
    const summaries = summaryView.interview.summaries ?? {}
    const running = Object.values(summaries).some((item) => item?.status === 'running')
    if (!running) return undefined
    const id = summaryView.interview.id
    const timer = setInterval(async () => {
      try {
        const interview = await api(`/interviews/${id}`)
        setSummaryView((view) => (view && view.interview.id === id ? { ...view, interview } : view))
        await refresh()
      } catch {
        // 网络抖动时等下一轮；超过 TTL 会显示为中断。
      }
    }, 3000)
    return () => clearInterval(timer)
  }, [summaryView, refresh])

  // 同步锁：同一 tick 内的重复点击不会各自发起请求（setBusy 是异步的，拦不住连点）。
  const inFlightRef = useRef(false)
  const guard = async (fn) => {
    if (inFlightRef.current) return
    inFlightRef.current = true
    setError(''); setNotice('')
    setBusy(true)
    try {
      await fn()
    } catch (err) {
      if (err?.status === 404) {
        // 当前访谈的记录已经不在了（被删除或清理）：退回新建页，而不是停在一个空壳上。
        setCurrent(null)
        setError('这场访谈的记录已不存在，可能已被删除。已为你返回新建页，可以重新开始一场。')
        await refresh()
      } else {
        setError(String(err.message || err))
      }
    } finally {
      inFlightRef.current = false
      setBusy(false)
    }
  }

  const leave = () => {
    setAnimatedQuestion(null)
    epochRef.current += 1
    setCurrent(null)
    setError('')
    setNotice('')
  }

  const start = (input, onProgress) => guard(async () => {
    epochRef.current += 1
    const wantAutoCall = Boolean(input.autoCall)
    if (input.sources?.length) {
      const preparationId = await requestPreparation(input.sources,onProgress)
      onProgress({stage:'start'})
      input = { mode: input.mode, title: input.title || '一次关于传承的对话', preparationId }
    }
    const interview = await api('/interviews', { method: 'POST', body: JSON.stringify(input) })
    setAutoCallId(wantAutoCall ? interview.id : '')
    setCurrent(interview)
    setTab('interview')
    await refresh()
  })

  const bargeInAbortStep = useCallback(() => {
    stepAbortRef.current?.abort()
    stepAbortRef.current = null
  }, [])

  const voiceAnswer = ({ content, mergeLastRespondent }, received) => guard(async () => {
    if (!current) return
    const epoch = epochRef.current
    const id = current.id
    let updated = current
    if (content) {
      updated = await api('/interviews/' + id + '/answer', {
        method: 'POST',
        body: JSON.stringify({
          content,
          commitVoiceDraft: true,
          mergeLastRespondent: Boolean(mergeLastRespondent),
          channel: 'voice-call',
        }),
      })
    }
    if (epoch !== epochRef.current) return
    if (content) received?.()
    setCurrent(updated)
    const stepAbort = new AbortController()
    stepAbortRef.current = stepAbort
    try {
      await streamTurn(id, 'step', epoch, updated.messages.at(-1)?.id, stepAbort.signal)
    } catch (err) {
      if (stepAbort.signal.aborted || err?.code === 'BARGE_IN_ABORTED' || err?.name === 'AbortError') return
      throw err
    } finally {
      if (stepAbortRef.current === stepAbort) stepAbortRef.current = null
    }
    if (epoch !== epochRef.current) return
    await refresh()
  })

  const answer = (content, received) => guard(async () => {
    if (!current) return
    const epoch = epochRef.current
    const id = current.id
    let updated = current
    if (content) {
      updated = await api('/interviews/'+id+'/answer', {method:'POST',body:JSON.stringify({content})})
    }
    if (epoch !== epochRef.current) return
    if (content) received?.()
    setCurrent(updated)
    await streamTurn(id, 'step', epoch, updated.messages.at(-1)?.id)
    if (epoch !== epochRef.current) return
    await refresh()
  })

  const simulate = (count) => guard(async () => {
    if (!current) return
    const epoch = epochRef.current
    const id = current.id
    setRunning(true)
    stopRef.current = false
    try {
      for (let i = 0; i < count; i += 1) {
        if (stopRef.current || epoch !== epochRef.current) break
        const answered = await streamTurn(id, 'simulate', epoch)
        if (!answered || stopRef.current) break
        const stepped = await streamTurn(id, 'step', epoch, answered.messages.at(-1)?.id)
        if (!stepped || stepped.status === 'ended') break
      }
    } finally {
      setRunning(false)
      stopRef.current = false
    }
    await refresh()
  })

  const finish = () => guard(async () => {
    if (!current) return
    const epoch = epochRef.current
    await api(`/interviews/${current.id}/finish`, { method: 'POST', body: '{}' })
    const latest = await api(`/interviews/${current.id}`)
    if (epoch !== epochRef.current) return
    setCurrent(latest)
    await refresh()
  })

  // 打开记录/总结页只读，不能被生成任务或单飞锁挡住。
  const loadInterview = async (id) => {
    setError(''); setNotice('')
    try {
      return await api(`/interviews/${id}`)
    } catch (err) {
      setError(String(err?.message || err))
      return null
    }
  }

  const openRecord = async (id) => {
    setAnimatedQuestion(null)
    epochRef.current += 1
    const interview = await loadInterview(id)
    if (!interview) return
    setCurrent(interview)
    setSummaryView(null)
    setTab('interview')
  }

  const openSummary = async (id) => {
    const interview = await loadInterview(id)
    if (!interview) return
    setSummaryView({ interview, tab: 'record' })
  }

  const closeSummary = () => setSummaryView(null)

  const generateSummary = async (type) => {
    if (!summaryView || summaryBusy) return
    setError(''); setNotice('')
    setSummaryBusy(true)
    try {
      const id = summaryView.interview.id
      setSummaryPreview({ id, type, text:'' })
      const data = await generate('/interviews/'+id+'/summary', {type}, text => setSummaryPreview({ id, type, text }))
      setSummaryView(view => view?.interview.id === id ? { ...view, interview:{ ...view.interview, summaries:data.summaries } } : view)
      setNotice('总结已生成。')
      await refresh()
    } catch (err) {
      setError(String(err?.message || err))
    } finally {
      setSummaryPreview(null)
      setSummaryBusy(false)
    }
  }

  const saveSummary = async (type, text) => {
    if (!summaryView || summaryBusy) return
    setError(''); setNotice('')
    setSummaryBusy(true)
    try {
      const data = await api(`/interviews/${summaryView.interview.id}/summary`, {
        method: 'PUT',
        body: JSON.stringify({ type, text }),
      })
      setSummaryView((view) => (view ? { ...view, interview: { ...view.interview, summaries: data.summaries ?? {} } } : view))
      setNotice('总结已保存。')
      return true
    } catch (err) {
      setError(String(err?.message || err))
      return false
    } finally {
      setSummaryBusy(false)
    }
  }

  const confirmEnd = () => guard(async () => {
    if (!pendingEnd) return
    const target = pendingEnd
    await api(`/interviews/${target.id}/finish`, { method: 'POST', body: '{}' })
    setPendingEnd(null)
    if (current?.id === target.id) {
      const latest = await api(`/interviews/${target.id}`)
      setCurrent(latest)
    }
    setNotice(`「${target.title}」已结束，记录仍可查看与导出。`)
    await refresh()
  })

  const exportRecord = (id) => {
    const target = typeof id === 'string' ? id : current?.id
    if (target) window.open(`/parable-api/interviews/${target}/export?format=md`, '_blank')
  }

  const saveConfig = (draft) => guard(async () => {
    const saved = await api('/config', { method: 'PUT', body: JSON.stringify(draft) })
    setConfig(saved)
    setNotice('配置已保存，新访谈将使用这份配置。')
  })

  const createFolder = async (name) => {
    setError(''); setNotice('')
    try {
      const data = await api('/folders', { method: 'POST', body: JSON.stringify({ name }) })
      setFolders(data.folders ?? [])
      setNotice(`已新建文件夹「${data.folder?.name ?? name}」。`)
    } catch (err) {
      setError(err?.status === 404
        ? '服务端还没有加载文件夹接口，请重启 DSH（不是刷新页面）后再试。'
        : String(err?.message || err))
    }
  }

  const deleteFolder = async (id) => {
    const target = folders.find((folder) => folder.id === id)
    if (!target) return
    if (!window.confirm(`删除文件夹「${target.name}」？里面的记录会退回「未分类」，记录本身不会删除。`)) return
    setError(''); setNotice('')
    try {
      const data = await api(`/folders/${encodeURIComponent(id)}`, { method: 'DELETE' })
      setFolders(data.folders ?? [])
      await refresh()
      setNotice(`已删除文件夹「${target.name}」。`)
    } catch (err) {
      setError(String(err?.message || err))
    }
  }

  const moveRecord = async (id, folder) => {
    setError(''); setNotice('')
    try {
      await api(`/interviews/${encodeURIComponent(id)}/folder`, { method: 'PUT', body: JSON.stringify({ folder }) })
      await refresh()
    } catch (err) {
      setError(String(err?.message || err))
    }
  }

  const importDone = async (interview) => {
    setImportOpen(false)
    setNotice(`已导入「${interview.title}」。`)
    epochRef.current += 1
    setCurrent(interview)
    setSummaryView(null)
    setTab('interview')
    await refresh()
  }

  let body
  if (summaryView) {
    body = h(SummaryView, {
      interview: summaryView.interview,
      tab: summaryView.tab,
      busy: summaryBusy, preview:summaryPreview?.id === summaryView.interview.id ? summaryPreview : null,
      onTab: (next) => setSummaryView((view) => (view ? { ...view, tab: next } : view)),
      onBack: closeSummary,
      onGenerate: generateSummary,
      onSave: saveSummary,
    })
  } else if (tab === 'about') {
    body = h(About)
  } else if (tab === 'settings') {
    body = config
      ? h(Settings, { config, onSave: saveConfig, busy, saved: Boolean(notice) })
      : h('div', { style: { color: T.muted, fontFamily: T.sans, fontSize: 13 } }, '正在读取配置…')
  } else if (tab === 'documents') {
    body = h(Documents, { onImport: setImportOpen, revision:docRevision,
      onDelete:item=>setPendingDelete({type:'documents',item}) })
  } else if (tab === 'records') {
    body = h(Records, {
      onDelete:item=>setPendingDelete({type:'interviews',item}),
      interviews,
      folders,
      onOpen: openRecord,
      onExport: exportRecord,
      onEnd: setPendingEnd,
      onSummary: openSummary,
      onMove: moveRecord,
      onCreateFolder: createFolder,
      onDeleteFolder: deleteFolder,
    })
  } else {
    body = current
      ? h(Conversation, {
        key: current.id, interview: current, busy, running,
        autoCall: autoCallId === current.id,
        onConsumeAutoCall: () => setAutoCallId(''),
        preview:turnPreview?.id === current.id && turnPreview.epoch === epochRef.current ? turnPreview : null,
        animation:animatedQuestion?.id === current.id && animatedQuestion.epoch === epochRef.current ? animatedQuestion : null,
        onAnswer: answer,
        onVoiceAnswer: voiceAnswer,
        onBargeInAbortStep: bargeInAbortStep,
        onSimulate: simulate,
        onStop: () => { stopRef.current = true },
        onFinish: finish,
        onExport: exportRecord,
        onBack: leave,
        onSummary: openSummary,
      })
      : h(InterviewLanding, {
        busy, interviews,
        respondents: config?.respondents ?? [],
        onStart: start,
      })
  }

  return h(Shell, {
    tab,
    conversation: tab === 'interview' && Boolean(current) && !summaryView,
    wall: tab === 'interview' && !current && !summaryView,
    onTab: (next) => { setError(''); setNotice(''); setSummaryView(null); setTab(next) },
    status,
    version,
  },
    h(Toast, {
      error,
      notice,
      action: error ? { label: '刷新', onClick: () => { refresh() } } : undefined,
      onClose: () => { setError(''); setNotice('') },
    }),
    h(ConfirmDialog, {
      open: Boolean(pendingDelete),
      title: pendingDelete?.type === 'documents' ? '删除这份文档？' : '删除这条记录？',
      body: pendingDelete
        ? `「${pendingDelete.item.name || pendingDelete.item.title}」删除后不可恢复，` + (pendingDelete.type === 'documents'
          ? '原件、原文和总结一并删除。'
          : '这场访谈的问答、原声录音、总结与导入的原件一并删除。')
        : '',
      confirmLabel: '删除',
      busy: deleting,
      onCancel: () => setPendingDelete(null),
      onConfirm: confirmDelete,
    }),
    h(ConfirmDialog, {
      open: Boolean(pendingEnd),
      title: '结束这场访谈？',
      body: pendingEnd ? `「${pendingEnd.title}」结束后不能再继续问答，已有记录仍可查看和导出。` : '',
      confirmLabel: '结束访谈',
      busy,
      onCancel: () => setPendingEnd(null),
      onConfirm: confirmEnd,
    }),
    importOpen
      ? h(ImportDialog, {
        document: importOpen, folders,
        onClose: () => setImportOpen(false),
        onDone: importDone,
      })
      : null,
    body,
  )
}

/* ------------------------------------------------------------------ *
 * 侧栏图标
 * ------------------------------------------------------------------ */

function ParableIcon({ size = 18, active = false }) {
  const stroke = active ? T.accent : 'currentColor'
  return h('svg', {
    width: size, height: size, viewBox: '0 0 24 24', fill: 'none',
    stroke, strokeWidth: 1.6, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true,
  },
    h('path', { d: 'M6 3.5h9.5a2 2 0 0 1 2 2V21l-5.75-3.2L6 21V3.5Z' }),
    h('path', { d: 'M9 8.2h5.2M9 11.6h3.4', opacity: active ? .9 : .55 }),
  )
}

/* ------------------------------------------------------------------ *
 * 注册
 * ------------------------------------------------------------------ */

exports.inject = ['slots']

exports.apply = function apply(ctx) {
  ctx.slots.inject('main', () => ctx.slots.register({
    name: 'main',
    key: 'parable',
  }, WorkbenchPage))

  ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({
    name: 'sidebar.panellist',
    id: 'parable',
    order: 20,
    label: 'parable',
  }, ParableIcon))
}

return module.exports; } });
