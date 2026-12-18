# Web Study Workbench

> 开源的跨平台浏览器网页学习工作台插件（兼容 **Chrome 桌面端** 与 **Firefox 桌面 / 手机端**）  
> **本地优先（Local-First） · 学习状态流转 · 高精度跨节点高亮 · 可选 WebDAV 同步 · Anki 复习闭环 · 可选 BYOK AI 助教**

---

## 核心功能亮点

- **绝对本地优先（Local-First）**：零账号注册、零云端绑定；全部笔记基于 `chrome.storage.local` 按标准化 URL 分键存储，打开网页 O(1) 按需加载。
- **高精度跨节点高亮引擎**：
  - 选区跨越 `<code>`、`<strong>`、`<a>`、`<p>` 等多层嵌套标签时安全切分 `TextNode` 包裹 `<mark>`，不破坏原网页 DOM 结构与链接点击。
  - 基于精确 `quote` + 前后各 32 字符 `prefix`/`suffix` 语境评分，在重复词和轻微网页变动下依然精准定位；删除笔记时无损还原 DOM 并执行 `normalize()`。
  - 原生适配 GitHub、VitePress 等 SPA 动态文档站（`pushState`/`replaceState`/`popstate` + 防抖自过滤 `MutationObserver`）。
- **Shadow DOM 绝对样式隔离与双端自适应**：
  - 全量网页内 UI 通过 WXT `createShadowRootUi` + `cssInjectionMode: 'ui'` 挂载，彻底隔绝宿主页面暗黑模式和 `rem` 字体缩放干扰，内置独立浅色/深色主题与**简体中文 / English 双语切换**。
  - 桌面端划词上方/下方防溢出浮窗 + 右侧滑出抽屉；手机端（Firefox Android）300ms 防抖底部安全区工具栏 + 底部半屏抽屉，彻底避开系统选区菜单。
- **学习状态流转与全量知识库**：
  - 四态学习闭环：**重点（黄）** / **疑问（橙）** / **待深挖（蓝）** / **已掌握（绿）**，边缘悬浮按钮实时展示当前页未解决「疑问」徽标。
  - Options 全量知识库支持按状态、域名、标签筛选与实时全文检索，支持 **JSON 智能 LWW 导入导出**、**Markdown（按网页/按状态分组）** 与 **Anki `.tsv`** 批量导出。
- **可选 WebDAV 双向云同步**：
  - 所有请求经由 Background 代理绕过 CORS；内置坚果云一键预设、自动 `MKCOL` 建目录、429 限流指数退避、可选 15 秒防抖自动同步，以及**同步前自动快照 + 一键回滚**防丢机制。
- **可选内嵌 BYOK AI 学习助教**：
  - **默认完全关闭**（关闭态不展示任何多余 AI 按钮，保持纯笔记界面干净）。
  - 启用后支持任意 OpenAI 兼容端点（DeepSeek / OpenAI / Gemini 等），通过 Background 长连接（`chrome.runtime.connect`）实现 SSE 流式响应，解锁 **【拦路虎】极速快答**、**【本页清障】批量解惑**、**【一键制卡】** 及三套可自定义提示词模板。

---

## 安装指南

### Release 产物对照表（该下哪个文件？）

前往本仓库 **Releases** 页面，按设备选择对应安装包即可：

| 文件名 | 适用平台 | 说明 |
| :--- | :--- | :--- |
| `web-study-workbench-*-firefox-signed.xpi`（或旧版随机前缀 `*.xpi`） | **Firefox Android 手机端 & Firefox 桌面端** | **推荐**：已通过 Mozilla 官方签名，手机和电脑火狐均可直接「从文件安装附加组件」 |
| `web-study-workbench-*-chrome.zip` | **Chrome / Edge 桌面端** | 解压后在 `chrome://extensions/` 开启「开发者模式」→「加载未打包的扩展程序」 |
| `web-study-workbench-*-firefox.zip` | Firefox 开发者临时调试 | 未签名包，仅用于桌面端 `about:debugging` 临时载入，**手机火狐请下载 `.xpi`** |

### 1. Chrome 桌面端安装

**方式 A：直接下载 GitHub Release 压缩包**
1. 前往本仓库 **Releases** 页面下载 `web-study-workbench-x.x.x-chrome.zip` 并解压到本地目录。
2. 在 Chrome 地址栏打开 `chrome://extensions/`，开启右上角 **开发者模式**。
3. 点击 **加载未打包的扩展程序**，选择解压后的文件夹即可。

**方式 B：从源码构建**
```bash
pnpm install
npm run build
```
在 `chrome://extensions/` 加载 `d:\web-study-workbench\.output\chrome-mv3`（或项目根目录下的 `.output/chrome-mv3`）。

---

### 2. Firefox 桌面端与 Firefox 手机端（Android）安装

**Firefox 桌面端（开发 / 临时测试）**
1. 运行 `npm run build:firefox`（或解压 Release 中的 `*-firefox.zip`）。
2. 地址栏打开 `about:debugging#/runtime/this-firefox`。
3. 点击 **临时载入附加组件**，选中 `.output/firefox-mv2/manifest.json`。

**Firefox 手机端（Firefox for Android）**
- **方式 A（最简单：直接下载 Release 中的 `.xpi`）**：
  1. 在本仓库 **Releases** 页面下载已签名的 `web-study-workbench-*-firefox-signed.xpi`（如 `v0.1.0` 中的 `.xpi` 文件）并保存到安卓手机。
  2. 打开手机版 **Firefox** → 进入 **设置 → 关于 Firefox**，连续点击 Firefox Logo 5 次开启调试选项。
  3. 返回设置页面 → 点击 **从文件安装附加组件**，选中刚下载的 `.xpi` 文件即可完成安装。
- **方式 B（开发者本地自行签名 `.xpi`）**：
  1. 前往 [Mozilla AMO API 密钥页](https://addons.mozilla.org/developers/addon/api/key/) 生成 `JWT issuer` 与 `JWT secret`。
  2. 复制 [.env.example](./.env.example) 为 `.env.local`（已被 `.gitignore` 忽略，不会上传仓库），填入上述两个密钥。
  3. 在终端执行 `npm run sign:firefox`，1~3 分钟后即可在 `.output/signed/` 下直接拿到 `web-study-workbench-*-firefox-signed.xpi`。
  - **GitHub Actions 自动发版签名**：在 GitHub 仓库的 `Settings → Secrets and variables → Actions` 中添加 `AMO_JWT_ISSUER` 与 `AMO_JWT_SECRET` 后，每次推送 `v*` Tag 时 CI 会自动签出规范命名的 `.xpi` 并附带下载说明表发布到 GitHub Release。
- **方式 C（桌面模拟验收）**：在桌面浏览器按 `F12` 开启设备模拟器（`Ctrl + Shift + M`，宽度 `< 640px`），即可体验底部安全区划词栏与底部半屏抽屉。

---

## 坚果云 WebDAV 云同步配置指南

> 不填写任何配置即默认处于**纯本地游客模式**，完全不影响离线使用。

1. 登录 [坚果云网页版](https://www.jianguoyun.com/) → 右上角点击头像进入 **账户信息** → 切换到 **安全选项**。
2. 在「第三方应用管理」中点击 **添加应用**（名称填 `Web Study Workbench`），生成并复制**第三方应用密码**（注意：**不是**坚果云登录密码）。
3. 点击扩展弹窗中的 **打开全量管理页** → 左侧切换到 **WebDAV 云同步**。
4. 点击 **一键填入坚果云默认地址**（自动填入 `https://dav.jianguoyun.com/dav/` 与远程目录 `/StudyHighlighter/`）。
5. 填入你的坚果云邮箱和刚生成的**应用密码**，勾选 **启用 WebDAV**，点击 **测试连接**。
6. 连接成功后点击 **立即双向同步**（首次同步将自动创建 `/StudyHighlighter/` 目录并写入 `notes.json`）。
7. **防限流与防丢建议**：
   - 如需自动同步，可勾选 **变更后 15 秒防抖自动同步**；若触发坚果云 `429` 限流，插件会自动指数退避。
   - 每次云端合并覆盖本地前，插件会自动保存最近 1 份本地快照，可在设置页底部随时 **一键回滚**。

---

## Anki / AnkiDroid 导入教程

1. 在网页气泡卡片、侧边抽屉或全量管理页中，可手动编辑每条笔记的 `Anki 卡片（正面 / 背面）`（若开启了 AI 助教，也可点击 **一键制卡** 自动提炼）。
   - 未单独填写 `ankiCard` 的笔记，导出时将自动以「**原文引用 + 网页标题**」作正面、「**批注内容**」作背面。
2. 在全量管理页（可先按状态/域名/标签筛选）点击顶部 **Anki TSV** 按钮，下载 `anki-cards-YYYY-MM-DD.tsv`。
3. **导入至 Anki 桌面端**：
   - 打开 Anki → 菜单 **文件 → 导入**，选择下载的 `.tsv` 文件。
   - 确认分隔符为 **制表符（Tab）**，勾选 **允许字段中使用 HTML**（用于正确渲染 `<br>` 换行）。
   - 字段映射：`字段 1 → 正面`、`字段 2 → 背面`、`字段 3 → 标签`，点击导入。
4. **导入至手机 AnkiDroid**：
   - 将 `.tsv` 文件传至手机（或通过云盘打开）→ 在 AnkiDroid 右上角菜单点击 **导入 → 文本文件（CSV/TSV）** → 选择该文件并映射 3 列即可直接开始复习。

---

## 可选 BYOK AI 助教配置

1. 打开 **全量管理页 → AI 学习助教**（默认关闭）。
2. 选择预设端点（**DeepSeek** / **OpenAI** / **Gemini 兼容**）或填入任意自建 OpenAI 兼容服务地址（如 Ollama / OpenRouter），粘贴你自己的 **API Key**。
3. 点击 **测试连接** 确认连通后，勾选 **启用 AI 助教** 并点击 **保存配置**。
4. 也可按需编辑三套内置学习提示词模板（【拦路虎】、【本页清障】、【一键制卡】）。API Key 仅保存在本机浏览器存储中，绝不上传至 WebDAV。

---

## 本地开发命令

```bash
# 安装依赖
pnpm install

# 开发模式（Chrome / Firefox）
npm run dev
npm run dev:firefox

# TypeScript 严格类型检查
npm run typecheck

# Vitest + happy-dom 单元测试
npm test

# 生产构建（Chrome MV3 / Firefox）
npm run build
npm run build:firefox

# 打包发布用 ZIP（输出至 .output/）
npm run zip
npm run zip:firefox

# 自动签名 Firefox .xpi（需配置 .env.local 中的 AMO_JWT_ISSUER / AMO_JWT_SECRET）
npm run sign:firefox
```

---

## 工程文档

- [架构与开发规范（docs/SPEC.md）](./docs/SPEC.md)
- [里程碑任务清单（docs/MILESTONES.md）](./docs/MILESTONES.md)

## License

本项目基于 [MIT License](./LICENSE) 开源。
