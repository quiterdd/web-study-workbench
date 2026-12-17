# Web Study Workbench

一个开源的跨平台浏览器网页学习工作台插件，兼容 **Chrome 桌面端** 与 **Firefox 桌面/手机端（Firefox for Android）**。

> **核心定位**：本地优先（Local-First） + 学习状态流转 + 可选 WebDAV 同步 + Anki 复习闭环 + 可选 BYOK AI 助教

## 技术栈

- **框架**：[WXT](https://wxt.dev) + React + TypeScript
- **样式与图标**：Tailwind CSS（Shadow DOM 隔离）+ Lucide Icons
- **测试**：Vitest + happy-dom

## 文档索引

- [架构与开发规范（docs/SPEC.md）](./docs/SPEC.md)
- [里程碑任务清单（docs/MILESTONES.md）](./docs/MILESTONES.md)

## 快速开始

```bash
# 安装依赖
pnpm install

# 开发模式（Chrome / Firefox）
npm run dev
npm run dev:firefox

# 类型检查
npm run typecheck

# 单元测试
npm test

# 生产构建（Chrome MV3 / Firefox）
npm run build
npm run build:firefox
```

## 当前进度

- **M0（项目初始化与规范文档）**：已完成脚手架、规范文档、核心类型契约、双端构建配置与测试护栏。后续功能将严格按 [MILESTONES.md](./docs/MILESTONES.md) 分里程碑推进。

## License

MIT
