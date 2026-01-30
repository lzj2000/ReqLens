# 项目规则

适用范围：本仓库的 MV3 Chrome 扩展（Vite + TS + React + Tailwind + crxjs）。目标是保持一致性与可扩展性。

## 工程与包管理（pnpm）

- 统一使用 pnpm；锁文件以 `pnpm-lock.yaml` 为准。
- `dependencies` 放运行时依赖；构建/类型/检查工具放 `devDependencies`。
- 不引入重复能力的依赖；能用浏览器/Chrome API 或现有封装解决优先。
- 当由 AI/智能代理生成的代码涉及多个文件改动时，必须本地执行 `pnpm lint` 与 `pnpm typecheck`，并修复其中的报错后再继续开发或提交。

## 目录规范（入口点优先）

原则：按运行环境拆分入口点，跨入口复用放 `shared`，入口层只能依赖 shared，禁止反向依赖。

```
src/
  background/          # MV3 service worker
  devtools/            # devtools 入口与面板
    panel/             # React UI
  shared/              # messaging/storage/utils 等公共能力
```

## TypeScript 规范

- 源码只用 TS/TSX。
- 禁止滥用 `any` 与 `as unknown as`；确需使用必须把影响范围限制到最小。
- `unknown` 仅允许出现在边界层（如消息、storage、网络响应的原始入参），必须在最小作用域内通过类型守卫或运行时校验收窄为具体类型，禁止在业务层向下传播。
- 优先通过类型别名、接口和泛型（包括对消息、storage 的泛型封装）表达数据结构，不用 `unknown`/`any` 代替缺失的建模。
- 复杂分支禁止嵌套三元表达式；使用 if/else 或策略映射实现。
- Chrome API 使用 `@types/chrome`，不要手写 `declare const chrome: any`。
- shared 层优先提供 Promise 化封装（避免回调散落全项目）。

## 命名规范

- React 组件：`PascalCase.tsx`，组件名与文件名一致。
- 入口文件：脚本入口用 `index.ts`，React 渲染入口用 `main.tsx`。
- 变量/函数：`camelCase`；布尔值 `is/has/can/shouldXxx`；事件处理 `handleXxx`。
- 类型/接口：`PascalCase`；常量：只对真正常量用 `UPPER_SNAKE_CASE`。
- 消息类型：`namespace:action`（例如 `devtools:requestList`），避免冲突。

## React 最佳实践

- 组件分层：容器组件负责数据与组合；展示组件只依赖 props。
- 避免巨型组件；列表渲染必须用稳定 key（默认禁止用 index 作为 key）。
- 不在渲染阶段做副作用（storage/消息/网络等放 effect 或事件处理）。
- 状态优先用 React 自带能力。

## Chrome 扩展（MV3）最佳实践

- 权限最小化：只申请必要的 `permissions/host_permissions`，新增权限必须说明原因。
- service worker 不保证常驻：需要持久化的一律进 `chrome.storage`。
- DevTools 面板解耦：采集/监听放 DevTools 页，面板只展示；通过消息转发数据。
- 不记录/打印敏感信息（URL query、cookie、token、响应体默认敏感）。

## 样式与设计（Tailwind）

- 优先使用 Tailwind token 与工具类，减少随意全局 CSS。
- 重复的 class 组合提取为组件/基础 UI（后续可放 `src/shared/ui`）。
- 交互态必须齐全：hover/active/focus，保证基本可访问性。
- 暗色主题建议使用中性灰体系，透明度优先于大量不同纯色值。

## 注释规范

- 注释解释“为什么/边界/约束”，不要复述代码“做什么”。
- 反直觉实现、MV3 限制、安全隐私相关必须写清楚动机。
- 每个函数和变量都需要注释
- 避免过期注释；逻辑变更时必须同步更新注释。
- 注释优先使用中文；必要时可使用英文，但描述性内容优先中文。
- 超过两行的函数注释必须使用 `/** ... */`，不要使用 `//`
- 函数外变量使用 `/** ... */` 注释；函数内变量使用 `//` 注释
- 单行注释末尾不需要加句号或句点
