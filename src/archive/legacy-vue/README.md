# legacy-vue 归档说明

> 更新日期：2026-02-27
> 归档原因：viewer 主路径固定为 React 单入口，历史 Vue 模板退出运行态。

## 来源路径（迁移前）

- `chips-app-viewer/archive/template-vue/src/App.vue`
- `chips-app-viewer/archive/template-vue/src/main.ts`
- `chips-app-viewer/archive/template-vue/src/vite-env.d.ts`

## 关联工单

- 工单-2026-02-26-060（viewer cpx 布局契约缺失阻断，已修复）。

## 归档约束

1. 本目录仅用于历史追溯，不参与 `index.html -> src/main.tsx -> src/App.tsx` 主路径。
2. 禁止在主路径重新引入 `.vue`、`main.ts`、Vue 运行链路。
3. 如需恢复能力，必须先提新工单并完成架构裁决。
