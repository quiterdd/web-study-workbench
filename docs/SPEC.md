# Web Study Workbench 技术架构与开发规范（SPEC）

> **文档状态**：M0 基线定稿（文档驱动开发强制规范）  
> **适用范围**：本项目所有里程碑（M0 ~ M6）的架构设计、编码实现、跨端适配与测试验收。

---

## 1. 项目定位与核心原则

**Web Study Workbench** 是一款开源的跨平台浏览器网页学习工作台插件，同时兼容 **Chrome 桌面端** 与 **Firefox 桌面/手机端（Firefox for Android）**。

核心产品定位：
- **本地优先（Local-First）**：所有笔记、状态与配置默认离线保存在浏览器扩展本地存储中，零账号依赖、零后端锁定，开箱即用。
- **学习状态流转**：不仅记录“划词高亮”，更围绕学习生命周期管理知识点状态（重点 → 疑问 → 待深挖 → 已掌握）。
- **可选 WebDAV 同步**：不强制云服务；用户可按需配置自有 WebDAV 服务实现多端增量同步。
- **Anki 复习闭环**：支持为知识点构建问答卡片（Front / Back）并导出至 Anki 形成长期记忆闭环。
- **可选 BYOK AI 助教**：默认关闭；用户可自带 API Key（Bring Your Own Key）接入兼容 OpenAI 协议的模型服务，辅助释疑与制卡。

---

## 2. 强制技术栈

| 层次 | 选型 | 约束说明 |
| :--- | :--- | :--- |
| 扩展构建框架 | **WXT** (`https://wxt.dev`) | 统一构建 Chrome MV3 与 Firefox 目标产物，使用标准 WXT Entrypoints |
| UI 框架 | **React + TypeScript** | 开启 TypeScript `strict` 模式，禁止未经验证的 `any` 扩散 |
| 样式方案 | **Tailwind CSS** | 与 Shadow DOM 严格配合，仅作用于插件 UI 内部 |
| 图标库 | **Lucide Icons** (`lucide-react`) | 统一矢量图标体系，按需引入 |
| 单元测试 | **Vitest + happy-dom** | 核心算法、存储引擎、同步合并与导出模块强制附带单元测试 |
| 包管理器 | **pnpm** | 锁文件纳入版本管理，保证构建可复现 |

---

## 3. 样式绝对隔离规范（Shadow DOM）

网页插件注入的 UI 最易受宿主页面 CSS 重置、暗黑模式滤镜（如 Dark Reader / `color-scheme`）以及根字体缩放（如 `html { font-size: 62.5% }`）破坏。本项目强制执行以下隔离规则：

1. **强制 Shadow DOM 渲染**：
   - 所有注入宿主网页的交互式 UI（划词悬浮工具栏、状态切换浮层、学习工作台侧边栏/移动端底部抽屉、快捷制卡面板等）**必须**通过 WXT 提供的 `createShadowRootUi` 挂载。
   - 禁止直接向宿主页面 `document.body` 注入未隔离的 React 组件或全局样式表。
2. **强制 `cssInjectionMode: 'ui'`**：
   - 所有包含注入 UI 的 Content Script 必须在 `defineContentScript` 中显式声明 `cssInjectionMode: 'ui'`。
   - 样式文件通过 Content Script 导入并由 WXT 自动注入 Shadow Root 内部，**严禁**出现在生成的 `manifest.json` 的 `content_scripts[].css` 字段中（避免污染原网页）。
3. **字号与主题防渗透护栏**：
   - 在 Shadow Root 宿主样式（`:host`）中重置基础样式并显式锁定基础字号、字体与 `color-scheme`，防止宿主页面的 `color`、`font-family`、暗黑模式样式渗透。
   - 插件自身的明暗主题完全由 Shadow Root 内部容器状态（如 `data-wsw-theme="light" | "dark"`）控制，不依赖宿主页面的 `.dark` 或 `html` 属性。
   - 需注意 Tailwind CSS 在 Shadow DOM 中的 `rem` 单位仍以宿主 `<html>` 为计算基准；后续 UI 实现中需采用标准 Shadow DOM 隔离策略（统一缩放基准或像素转换方案），并在复杂站点（如 `html { font-size: 62.5% }` 站点）回归验证。
4. **宿主页面高亮标记最小侵入原则**：
   - 原文文本高亮通过安全切分 `TextNode` 并用带 `data-study-note-id` 与 `data-study-note-status` 属性的轻量 `<mark>` 逐段包裹，绝不破坏宿主父元素结构与事件监听；删除时无损解包并执行 `normalize()` 还原 DOM。
   - 所有高亮样式仅作用于带专属属性的目标节点，禁止使用通用标签选择器。

---

## 4. 本地优先存储架构

### 4.1 存储介质约束
- **强制使用 `chrome.storage.local`**（代码中统一通过 WXT 提供的跨浏览器 `browser.storage.local` 访问）。
- `manifest` 中必须声明 `storage` 与 `unlimitedStorage` 权限，避免笔记量增长后触发默认配额上限。
- **明确禁止**：严禁在 Content Script 中直接使用 `window.indexedDB` 或 `window.localStorage` 存储业务数据（因其绑定原网页 Origin，无法跨站点汇聚且易被站点清理或触发同源隔离问题）。

### 4.2 URL 标准化规则
为确保同一学习页面在不同追踪来源、锚点跳转下命中同一组笔记，必须先对 URL 执行确定性标准化（`normalizeUrl`）：
1. 去除 URL Hash（`#section`）。
2. 协议与主机名转小写，移除默认端口（HTTP `80`、HTTPS `443`）。
3. 移除常见营销与追踪查询参数：
   - 所有 `utm_*` 前缀参数
   - 常见追踪参数：`fbclid`、`gclid`、`dclid`、`msclkid`、`mc_cid`、`mc_eid`、`spm`、`from`、`vd_source`、`ref`、`ref_src`、`igshid`、`si`
4. 保留具有内容区分意义的查询参数（如 `?id=123`、`?v=abc`、`?page=2`），并按键名升序稳定排序。
5. 规范化尾部斜杠（非根路径移除多余尾部 `/`）。

### 4.3 按需读取索引设计
为保证用户打开任意网页时以极低开销按需读取当前页笔记（不加载全量笔记库），`chrome.storage.local` 采用**分键索引结构**：

| Storage Key | 数据结构 | 用途与读取特征 |
| :--- | :--- | :--- |
| `wsw:page:<normalizedUrl>` | `string[]`（`StudyNote.id` 列表） | 按标准化 URL 分组索引；打开网页时仅查 1 个 Key，无记录直接返回 |
| `wsw:note:<id>` | `StudyNote` | 单条笔记实体；更新单条笔记写放大为 O(1)，页面加载时按 `noteIds` 批量单次 `get` |
| `wsw:index:pages` | `Record<string, PageIndexEntry>` | 页面级轻量摘要（URL、标题、有效笔记数、最后更新时间），供 Popup/工作台列表快速展示 |
| `wsw:settings` | `UserSettings` | 本地配置（主题、WebDAV 配置、BYOK AI 配置等）；**严禁同步至远端** |
| `wsw:sync:state` | `SyncState` | 同步游标、设备 ID、上次同步时间与脏记录集合 |

**打开网页时的读取路径**：
1. 计算当前页面 `normalizedUrl`。
2. `storage.local.get('wsw:page:' + normalizedUrl)`：若为空，结束流程（零额外 I/O）。
3. 若存在 `noteIds`，执行单次批量 `storage.local.get(noteIds.map(id => 'wsw:note:' + id))`，过滤 `deleted === false` 的记录交由页面锚点引擎恢复高亮。

---

## 5. 核心数据结构（`types/schema.ts`）

所有持久化与跨模块通信数据以 `types/schema.ts` 为唯一真相来源（Single Source of Truth）：

```ts
export type NoteStatus = 'highlight' | 'question' | 'deep_dive' | 'resolved';

export interface StudyNote {
  id: string;                // UUID v4
  url: string;               // 标准化 URL
  pageTitle: string;
  anchor: {
    quote: string;           // 选中精确文本
    prefix: string;          // 前 32 字符语境
    suffix: string;          // 后 32 字符语境
    startOffset?: number;
  };
  status: NoteStatus;        // 重点(黄) / 疑问(橙) / 待深挖(蓝) / 已掌握(绿)
  comment: string;
  tags: string[];
  ankiCard?: { front: string; back: string };
  createdAt: number;
  updatedAt: number;
  deleted: boolean;          // 软删除标记，防止多端同步复活旧数据
}
```

### 5.1 状态颜色与流转语义

| 状态值 (`NoteStatus`) | 中文含义 | 视觉语义色 | 典型学习场景 |
| :--- | :--- | :--- | :--- |
| `highlight` | 重点 | 黄色（Amber / Yellow） | 初读标记核心结论、定义、公式 |
| `question` | 疑问 | 橙色（Orange） | 阅读遇阻、概念模糊，待查证或向 AI 追问 |
| `deep_dive` | 待深挖 | 蓝色（Blue） | 需要延伸阅读、动手验证或整理成专题 |
| `resolved` | 已掌握 | 绿色（Emerald / Green） | 已理解消化，或已完成制卡进入 Anki 复习 |

### 5.2 文本锚点定位契约（`TextAnchor`）
- `quote`：用户选中的精确文本。
- `prefix` / `suffix`：选区前后各最多 32 个字符的上下文语境，用于网页微调后仍可精确定位。
- `startOffset`（可选）：辅助定位偏移提示，不作为唯一依据。
- 网页内容发生较大变更导致无法匹配原文时，笔记必须优雅降级为“孤立笔记（Orphaned Note）”，仍在工作台侧边栏可见且可编辑，绝不静默丢弃。

---

## 6. 网络代理与可扩展抽象层

### 6.1 Background 网络代理（CORS 规避）
- **强制规则**：所有外部网络请求（WebDAV 读写/探活、AI API 对话/流式或非流式补全、未来可选的 AnkiConnect 本地调用）**必须**经由 `entrypoints/background.ts` 代理发出。
- Content Script 与 Popup 仅通过类型化的运行时消息协议（`types/messages.ts`）向 Background 发送指令，**严禁**在 Content Script 内直接请求第三方域名。
- 凭证隔离：WebDAV 密码与 AI API Key 仅由 Background 在需要发起请求时从本地存储读取，尽量减少在页面 Content Script 上下文中的暴露面。

### 6.2 同步层抽象（`SyncAdapter`）
定义位于 `types/adapters.ts`：
- 核心方法：`testConnection()`、`pull(cursor?)`、`push(changes, cursor?)`。
- 首版实现（M5）：`WebDAVAdapter`（兼容坚果云、Nextcloud、自建 WebDAV 等标准协议）。
- 冲突解决与删除策略：
  - 基于 `StudyNote.updatedAt` 的 **LWW（Last-Write-Wins）** 字段级/记录级合并。
  - 删除操作必须写入 `deleted: true` 并刷新 `updatedAt` 作为墓碑（Tombstone），防止离线设备同步后复活已删除笔记。
  - 同步内容仅包含学习数据（`StudyNote`），**严禁**将 `UserSettings` 中的 API Key、WebDAV 密码同步到远端。

### 6.3 AI 层抽象（`AIProvider`）
定义位于 `types/adapters.ts`：
- 核心能力：`testConnection()`、`complete(request)`（支持概念解释、疑问解答、生成 `ankiCard` 草案）。
- **默认关闭**：`settings.ai.enabled` 默认为 `false`，未开启时不展示侵入式 AI 入口、不发起任何外部请求。
- **BYOK 与协议兼容**：首版实现 OpenAI 兼容协议适配器（`OpenAICompatibleProvider`），支持用户自定义 `baseUrl`、`apiKey`、`model`（兼容 OpenAI、DeepSeek、OpenRouter、本地 Ollama 等）。

---

## 7. 双端兼容策略（Chrome 桌面端 & Firefox 桌面/移动端）

### 7.1 Manifest 与构建目标
- 在 `wxt.config.ts` 中统一维护跨浏览器清单：
  - 通用权限：`permissions: ['storage', 'unlimitedStorage']`
  - 网络代理权限：通过 `host_permissions`（MV3）/ 对应权限声明支持用户配置的任意 WebDAV 与 AI 端点（后续里程碑评估按需最小化或可选权限策略）。
  - Firefox 专属配置：显式声明 `browser_specific_settings.gecko`（含固定插件 `id` 与 `strict_min_version`）以及 `browser_specific_settings.gecko_android`（确保 Firefox for Android 可正常安装与运行）。
- 构建命令双端齐备：
  - Chrome：`pnpm build` / `pnpm dev`
  - Firefox：`pnpm build:firefox` / `pnpm dev:firefox`

### 7.2 桌面端与移动端交互兼容
- **禁止强依赖 Chrome 独占 API**：不以 `chrome.sidePanel` 作为唯一核心界面（Firefox Android 不支持）。核心学习工作台由 Content Script Shadow DOM 提供，双端体验一致。
- **触控与小屏适配**：
  - 桌面端工作台采用右侧抽屉（Side Drawer），移动端（`< 640px`）自动切换为底部抽屉（Bottom Sheet）。
  - 划词触发兼容桌面 `mouseup` 与移动端 `selectionchange`（带防抖），悬浮工具栏自动避让屏幕边缘与系统选区菜单，触控热区不小于 `40px × 40px`。

---

## 8. 工程目录规划

> 注：M0 阶段仅初始化骨架、规范文档与核心类型契约，**不提前实现 M1+ 业务代码**。

```text
web-study-workbench/
├── docs/
│   ├── SPEC.md                 # 强制技术栈与架构规范（本文件）
│   └── MILESTONES.md           # M0 ~ M6 里程碑可勾选任务清单与验收标准
├── assets/
│   └── tailwind.css            # Tailwind CSS 入口与 Shadow DOM 隔离基础样式
├── entrypoints/
│   ├── background.ts           # Service Worker / Event Page（网络代理与后台任务）
│   ├── content/                # 注入脚本与 Shadow DOM UI（index.tsx, App, Toolbar, NotePopover, Drawer）
│   ├── popup/                  # 扩展图标弹窗入口（当前页统计、高亮开关、打开全量管理页）
│   └── options/                # 全量知识库管理页（筛选、搜索、Anki 制卡编辑、JSON/MD/TSV 导入导出）
├── types/
│   ├── schema.ts               # 核心数据模型（NoteStatus, StudyNote 等）
│   ├── adapters.ts             # SyncAdapter 与 AIProvider 接口契约
│   ├── messages.ts             # Content / Popup <-> Background 消息协议契约
│   └── index.ts                # 类型统一导出
├── core/                       # [M1+] 纯核心逻辑与引擎模块（url、storage、anchor、exporter、query、sync/、ai/）
├── components/                 # [M2+] Shadow DOM 与 Popup 共用 React 组件
├── tests/                      # Vitest + happy-dom 单元测试目录
├── public/
│   └── icon/                   # 扩展图标（16 / 32 / 48 / 96 / 128 px PNG）
├── wxt.config.ts               # WXT 跨端构建配置（Chrome MV3 + Firefox）
├── vitest.config.ts            # Vitest + happy-dom 测试配置
├── tsconfig.json               # TypeScript 严格配置
└── package.json
```

---

## 9. 测试与质量护栏

1. **测试框架**：统一使用 **Vitest + happy-dom**。
2. **强制单测范围**：自 M1 起，以下核心逻辑模块必须在同一里程碑内附带高覆盖率单元测试：
   - URL 标准化与追踪参数清洗（边界用例：hash、中文参数、重复参数、非标准 URL）。
   - 存储索引与 CRUD 引擎（基于 mock `storage.local`，验证按需读取、软删除与索引一致性）。
   - 文本锚点提取与模糊恢复算法（跨节点选区、重复词上下文消歧、文本变更降级）。
   - WebDAV 同步 LWW 合并算法（并发修改、墓碑防复活、幂等性）。
   - Anki 卡片导出与转义（TSV / CSV 特殊字符、换行、标签格式）。
   - AI 响应解析与容错处理（非法 JSON、超时、关闭状态拦截）。
3. **交付门禁**：每个里程碑交付前必须全部通过：
   - `npm run typecheck`（零 TypeScript 错误）
   - `npm test`（所有单元测试通过）
   - `npm run build`（Chrome MV3 构建通过）
   - `npm run build:firefox`（Firefox 构建通过）
