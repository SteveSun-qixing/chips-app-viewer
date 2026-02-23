# chips-app-viewer

`chips-app-viewer` 是阶段11重构后的卡片查看器应用插件。

## 本阶段范围
- 完整支持 `.card` 文件查看（对话框、拖拽、启动参数三路径）。
- `.box` 文件进入 Viewer 时显示“当前阶段不支持 .box 查看”。
- 不包含独立视频窗口能力。

## 技术基线
- React + TypeScript(strict)
- Vite
- `@chips/component-library`
- `@chips/sdk`
- Vitest + Testing Library

## 开发命令
```bash
pnpm install
pnpm type-check
pnpm test
pnpm lint
pnpm build
```
