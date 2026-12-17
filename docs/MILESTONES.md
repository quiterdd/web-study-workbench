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

- [ ] 在 Shadow DOM 内实现划词悬浮工具栏（重点/疑问/待深挖/已掌握四态标记、批注输入、桌面与移动触控适配）
- [ ] 在 Shadow DOM 内实现学习工作台（Chrome 桌面端右侧抽屉 / Firefox 手机端底部抽屉），支持当前页笔记浏览、原文定位、状态切换与标签编辑
- [ ] 在 `entrypoints/content.tsx` 中串联 `core/storage.ts`、`core/anchor.ts` 与动态 SPA 监听器
- [ ] 样式隔离验收：在亮色/暗黑模式站点及非标准 `rem` 基准站点下不污染原网页、不被原网页破坏
- [ ] 单元测试与交互验证：验证 UI 状态流转与孤立笔记降级展示

---

## M3：学习状态流转与全局知识管理

**目标**：提供跨页面的知识整理、状态检索与本地备份能力。

- [ ] 实现全局知识管理视图与 Popup 快捷入口（按状态筛选：重点 / 疑问 / 待深挖 / 已掌握；按标签、站点、关键词搜索）
- [ ] 支持笔记状态批量流转与页面维度学习进度统计
- [ ] 支持本地数据完整导入/导出（JSON 完整备份与 Markdown 学习笔记导出）
- [ ] 单元测试：覆盖多维筛选查询、导入合并去重与 Markdown 格式化

---

## M4：Anki 复习闭环

**目标**：将网页学习沉淀转化为可复习的间隔重复卡片。

- [ ] 在笔记编辑器中集成 `ankiCard`（`front` / `back`）编辑与预览，支持从 `quote` + `comment` 一键生成卡片初稿
- [ ] 支持筛选待制卡/已制卡笔记，导出为 Anki 可直接导入的 TSV（含标签、原文来源链接与安全转义）
- [ ] （可选扩展）通过 `entrypoints/background.ts` 代理对接本地 AnkiConnect 一键推送卡片
- [ ] 单元测试：覆盖 TSV 特殊字符转义、标签清洗与来源溯源字段生成

---

## M5：可选 WebDAV 多端同步

**目标**：实现无中心服务器的多端增量同步与冲突收敛。

- [ ] 在 `entrypoints/background.ts` 中实现 WebDAV 网络请求代理（规避 CORS）
- [ ] 实现遵循 `SyncAdapter` 接口的 `WebDAVAdapter`（连通性测试、拉取与推送）
- [ ] 实现基于 `updatedAt` 的 LWW 合并算法与 `deleted: true` 软删除墓碑防复活机制
- [ ] 严格隔离本地凭证，确保 WebDAV 密码与 AI Key 不进入同步文件
- [ ] 单元测试：覆盖 LWW 并发冲突收敛、墓碑防复活与同步幂等性

---

## M6：可选 BYOK AI 助教

**目标**：在用户主动开启并配置自有 Key 的前提下，提供非侵入式 AI 释疑与辅助制卡能力。

- [ ] 在 `entrypoints/background.ts` 中实现 AI API 请求代理与凭证隔离（规避 CORS）
- [ ] 实现遵循 `AIProvider` 接口的 OpenAI 兼容适配器（支持自定义 `baseUrl`、`apiKey`、`model`，默认关闭）
- [ ] 支持针对“疑问 / 待深挖”笔记触发概念解析、追问及自动生成 `ankiCard` 草案
- [ ] 提供明确的数据外发隐私说明与一键关闭开关
- [ ] 单元测试：覆盖关闭态拦截、Prompt 组装与异常响应容错解析
