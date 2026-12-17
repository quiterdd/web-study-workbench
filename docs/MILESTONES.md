# 里程碑任务清单（MILESTONES）

本项目严格遵循**文档驱动开发（Documentation-Driven Development）**，每个里程碑必须聚焦当前目标，并通过类型检查、`npm test`、`npm run build`（Chrome）与 `npm run build:firefox`（Firefox）验收后再进入下一阶段。

---

## M0：项目初始化与规范文档

**目标**：建立完整的架构规范、核心类型契约、双端构建管线与测试护栏，不编写后续业务代码。

- [x] 初始化 WXT + React + TypeScript + Tailwind CSS + Lucide Icons + Vitest (`happy-dom`) 项目环境
- [x] 编写架构与开发规范 [docs/SPEC.md](./SPEC.md)
- [x] 编写里程碑任务清单 [docs/MILESTONES.md](./MILESTONES.md)
- [x] 创建核心类型定义 [types/schema.ts](../types/schema.ts) 及适配器/消息契约（`types/adapters.ts`、`types/messages.ts`）
- [x] 配置 `wxt.config.ts` 同时支持 Chrome MV3 与 Firefox（含 `browser_specific_settings.gecko` / `gecko_android` 与 `storage`、`unlimitedStorage`、`host_permissions`）
- [x] 搭建 `entrypoints/content.tsx`（`cssInjectionMode: 'ui'` + `createShadowRootUi`）与 `entrypoints/background.ts` 最小骨架
- [x] 验证 `npm run build`、`npm run build:firefox`、`npm test`、`npm run typecheck` 全部通过

---

## M1：本地优先存储引擎与高精度跨节点高亮引擎

**目标**：实现可靠、可测试的本地数据层与高精度跨节点高亮锚点引擎（不涉及复杂 UI）。

- [x] 实现 `core/url.ts`：URL 标准化算法（去除 `#hash`、`utm_*`、`spm` 等常见追踪参数、查询参数字典序排序与尾部斜杠规范化）
- [x] 实现 `core/storage.ts`：基于 `chrome.storage.local`（`browser.storage.local`）的分键存储与按标准化 URL 分组按需查询、新增、更新、软删除（`deleted: true` 并更新 `updatedAt`）与本地配置存储
- [x] 实现 `core/anchor.ts`：安全跨节点高亮（遍历切分 `TextNode` 并用带 `data-study-note-id` 与状态样式的 `<mark>` 包裹，不破坏宿主 DOM 结构与点击事件）
- [x] 实现 `core/anchor.ts`：安全卸载高亮（无损还原 `<mark>` 回原文本节点并调用 `normalize()`）
- [x] 实现 `core/anchor.ts`：高精度语境还原（提取 `quote` 及前后各 32 字符 `prefix`/`suffix`，结合语境消歧与空白容错定位）与动态 SPA 监听（`pushState`/`replaceState`/`popstate` + 防抖自过滤 `MutationObserver`）
- [x] 单元测试：使用 Vitest + `happy-dom` 覆盖 `core/url.ts`、`core/storage.ts`、`core/anchor.ts`（跨多层标签选区、页面重复词精准匹配、撤销高亮还原 DOM、边界空选区、SPA 动态监听）

---

## M2：Shadow DOM 工作台 UI 与划词交互闭环

**目标**：接入 M1 存储与高亮引擎，打通跨端 Shadow DOM 隔离工作台与划词交互闭环。

- [x] 在 `entrypoints/content/` 下基于 `createShadowRootUi` + `cssInjectionMode: 'ui'` 与 `px` 级 Tailwind v4 令牌隔离构建全量网页内 UI，支持独立浅色/深色主题切换
- [x] 实现 `Toolbar.tsx`：桌面端 `mouseup` 智能上下防溢出定位；移动端防抖 `selectionchange`（300ms）底部安全区固定栏，支持 4 态一键高亮与快速写批注
- [x] 实现 `NotePopover.tsx`：点击已有 `<mark>` 高亮弹出轻量化气泡卡片，支持批注编辑、四态流转（如疑问一键转已掌握）、标签增删与软删除
- [x] 实现 `Drawer.tsx`：边缘可收起悬浮入口按钮（显示未解决“疑问”徽标）、桌面端右侧滑出 / 手机端底部半屏抽屉、状态筛选及点击平滑滚动 + 闪烁强调动画
- [x] 实现 `entrypoints/popup/` 与轻量 `entrypoints/dashboard/`：展示当前页统计、一键开启/隐藏当前页高亮、打开侧边抽屉与跳转全量管理页
- [x] 单元测试与双端打包验收：新增定位/响应式单测，验证 `npm run typecheck`、`npm test`、`npm run build`、`npm run build:firefox` 全部通过

---

## M3：Options 全量笔记管理页与多格式导出引擎

**目标**：提供跨页面的知识整理、状态检索、Anki 制卡编辑、本地 JSON 备份合并与多格式导出能力。

- [x] 实现 `core/exporter.ts`：JSON 全量备份导出与按 `id` + `updatedAt`（LWW）智能合并导入（防旧备份覆盖或复活软删除墓碑）
- [x] 实现 `core/exporter.ts`：Markdown 导出（支持按网页标题分组或按学习状态分组）
- [x] 实现 `core/exporter.ts`：Anki `.tsv` 导出（`正面\t背面\t标签`，转义内部制表符与换行符；优先 `ankiCard`，缺省回退至原文引用+网页标题 / 批注内容）
- [x] 实现 `core/query.ts` 与 `entrypoints/options/` 全量知识库管理页：左侧按状态/域名/标签筛选，顶部实时全文搜索、批量导出（JSON / Markdown / Anki TSV）与 JSON 导入，卡片支持直接编辑批注、`ankiCard` 正反面、切换状态、跳转原网页与软删除（含撤销）
- [x] 串联 `entrypoints/popup/` 一键打开 `entrypoints/options/` 全量管理页
- [x] 单元测试：使用 Vitest 覆盖 `core/exporter.ts` 与 `core/query.ts`（LWW 合并、Markdown 分组、Anki TSV 转义与回退、多维筛选）

---

## M4：WebDAV 双向云同步引擎

**目标**：实现无中心服务器、可插拔的 WebDAV 双向云同步、同步前防丢快照回滚与坚果云防限流机制。

- [x] 定义 `core/sync/types.ts`（`SyncAdapter` 抽象接口与结构化错误类型，预留 GitHub Gist 等扩展能力）
- [x] 实现 `core/sync/merge.ts`（纯函数 LWW 双端合并引擎：按 `id` 对齐、`updatedAt` 较新胜出、精确传递 `deleted: true` 软删除墓碑）
- [x] 实现 `core/sync/webdav.ts` 与 `core/sync/engine.ts` 并挂载至 `entrypoints/background.ts` 代理执行（规避 CORS）：UTF-8 Basic Auth、友好中文连接诊断（401/404/429/超时）、`MKCOL` 自动建目录保存 `notes.json`、同步前自动保留本地快照支持一键回滚、429 指数退避 + 可选 15 秒防抖自动同步
- [x] 在 `entrypoints/options/` 与 `entrypoints/popup/` 完善 WebDAV 配置页（含坚果云默认地址一键填充、快照一键回滚）及同步状态指示器，保持“不填配置即纯本地游客模式”的零门槛体验
- [x] 单元测试：使用 Vitest 覆盖 `core/sync/merge.ts`、`core/sync/webdav.ts` 与 `core/sync/engine.ts`（双端并发修改、单端编辑+单端软删除、首次空云端/空本地、MKCOL、快照回滚、429 退避）

---

## M5：可选内嵌 AI 学习助教（BYOK 模式）

**目标**：在用户主动开启并配置自有 Key 的前提下，提供非侵入式、基于 Background 长连接 SSE 流式响应的 AI 释疑、批量清障与一键制卡能力。

- [x] 在 `entrypoints/options/` 新增「AI 学习助教」设置面板（默认关闭，关闭状态下网页端不展示任何多余 AI 按钮）：支持配置 OpenAI 兼容 `Base URL`、`API Key`、`Model Name`（内置 DeepSeek / OpenAI / Gemini 兼容预设）、测试连接，以及三套可自定义提示词模板（含恢复默认）
- [x] 实现 `core/ai/provider.ts` 与 `core/ai/client.ts`，并在 `entrypoints/background.ts` 中通过 `chrome.runtime.connect`（`browser.runtime.onConnect`）长连接推送 SSE 流式响应，规避 CORS 并隔离 API Key
- [x] 网页端解锁【拦路虎】极速快答（`Toolbar.tsx` 流式两句大白话解释 + 一键存为批注）
- [x] 网页端解锁【本页清障】批量解惑（`Drawer.tsx` 顶部打包当前页全部 `question` 状态笔记逐条极简拆解）
- [x] 网页端与管理页解锁【一键制卡】（`NotePopover.tsx` / `Drawer.tsx` / `NoteCard.tsx` 自动提炼极简正面问题与背面一句话答案并写入 `ankiCard`，无缝衔接 M3 `.tsv` 导出）
- [x] 单元测试：使用 Vitest 覆盖 `core/ai/provider.ts`（关闭态严格拦截、SSE 分片解析、Anki 卡片多格式容错解析、401/404/429 诊断与三套模板构建）

---

## M6：双端适配检查与开源发布准备

**目标**：完成 Chrome MV3 与 Firefox（桌面 + Android）无警告打包验证、中英双语国际化、GitHub Actions CI/Release 自动化与开源仓库文档。

- [x] **双端打包验证**：核验 `wxt.config.ts` 权限与 Firefox `gecko`/`gecko_android`/`data_collection_permissions`，确认 `npm run build`、`npm run build:firefox`、`npm run zip`、`npm run zip:firefox` 均无警告与权限冲突
- [x] **国际化（i18n）**：实现 `core/i18n.ts`（简体中文默认 + English 双语字典与参数插值），覆盖划词工具栏、气泡卡片、抽屉、Popup、Options 知识库、WebDAV 与 AI 设置页，并支持一键实时切换与持久化
- [x] **GitHub Actions CI/CD**：配置 `.github/workflows/release.yml`，每次 push/PR 自动运行类型检查、单元测试与双端构建；推送 `v*` Tag 时自动打包 Chrome & Firefox 双端 ZIP 并发布 GitHub Release
- [x] **开源仓库文档**：添加 MIT [LICENSE](../LICENSE) 与完整 [README.md](../README.md)（功能亮点、Chrome 桌面与 Firefox 手机安装指南、坚果云 WebDAV 配置、AnkiDroid 导入教程与本地开发命令）
- [x] **全量测试与发布门禁**：新增 `tests/i18n.test.ts` 字典完整性单测，全部测试、双端构建与打包验证通过
