# ReqLens

在 Chrome DevTools 中实时采集网络请求，并按规则执行“解密脚本”展示明文。

## 功能

- DevTools 面板采集当前页面的 `fetch/xhr` 请求（URL、method、query、请求体、响应体、耗时、大小、状态码）
- 请求详情支持 Raw / Decrypted 对照展示
- 基于“域名正则”的解密规则（支持 Restricted/AES 模式与 Script 模式）
- `multipart/form-data` 请求体自动解析为更易读的结构化内容
- 可选：当脚本引用 `CryptoJS` 时，尝试向目标页面注入 CryptoJS 并自动重试一段时间（可能被 CSP 阻止）

## 快速开始

### 环境要求

- Node.js >= 18.18
- pnpm（仓库统一使用 pnpm）

### 安装与构建

```bash
pnpm install
pnpm build
```

### 加载扩展（Chrome）

1. 打开 `chrome://extensions/`，开启「开发者模式」
2. 点击「加载已解压的扩展程序」
3. 选择本项目的 `dist/` 目录
4. 打开任意网页 → 打开 DevTools → 进入「ReqLens」面板

## 使用说明

- 顶部输入框用于按 URL 过滤请求
- 点击左侧列表项查看详情
- 点击右上角「⚙️ Settings」管理解密规则
- 点击「🗑️ Clear」清空当前面板内的请求列表（不影响浏览器网络面板）

## 解密规则

### 规则匹配逻辑

- 仅对 `enabled = true` 的规则生效
- 用 `new RegExp(rule.domainRegex).test(request.url)` 判断是否匹配
- 若多个规则都匹配：按 `domainRegex` 字符串长度降序排序，取第一个（更“具体”的规则优先）

### 规则字段

- `mode`：`restricted | script`
  - `restricted`（推荐）：在扩展侧执行预定义 AES 解密
  - `script`（高级）：在 inspected page 上下文执行用户脚本（受 CSP/网络影响）
- `domainRegex`：用于匹配请求 URL 的正则字符串
- `enabled`：是否启用

`script` 模式字段：

- `requestScript`：对 Request Body 执行的脚本
- `responseScript`：对 Response Body 执行的脚本
- `queryScript`：对 Query 参数执行的脚本（可选）

`restricted` 模式字段：

- `restrictedConfig.request / response / query`：三段独立 AES 配置
- AES 配置项：`algorithm`、`cipherEncoding`、`key`、`keyEncoding`、`iv`、`ivEncoding`、`outputEncoding`
- 当前算法：`aes-cbc-pkcs7`、`aes-gcm`

> 说明：AES key 需要是 16/24/32 字节；GCM 推荐至少 12 字节 IV

默认规则位于 `rules.config.ts`，在设置面板中标记为 Default，默认不可编辑/不可删除。

## 脚本运行模型

### 执行位置

脚本不是在扩展环境执行，而是通过 `chrome.devtools.inspectedWindow.eval` 在“被调试页面（inspected page）上下文”执行：

- 能访问页面的 `window/document`
- 会受目标站点 CSP、网络、页面环境影响（尤其是外链脚本注入）

### 入参约定

脚本会被包装为：

```js
// 伪代码
const result = runUserScript(input, libraries, scriptText)
```

- `input`
  - Request/Response：`string | undefined`（来自 DevTools 的 `postData.text` / `request.getContent()`）
  - Query：`Array<{ name: string, value: string }>`（来自 DevTools 的 `request.request.queryString`）
- `libraries`
  - 默认是 `{}`（空对象）
  - 当脚本中出现 `CryptoJS` 关键字时，会尝试加载 CryptoJS，并在可用时提供 `libraries = { CryptoJS: window.CryptoJS }`

### 返回值约定

- Request/Response：返回 `string / object / array` 均可展示（非 string 会在面板内做 `JSON.stringify`）
- Query：必须返回数组才会展示“Decrypted”标签页，否则视为无解密结果
- 如果脚本抛错：面板会展示形如 `[Script Error]: ...` 的错误信息

## 关于 CryptoJS 注入

当前实现的注入方式是：在被调试页面里动态插入 `<script src="...">`，并轮询重试等待库可用。

注意事项：

- 可能被目标站点 CSP/网络/拦截器阻止，导致 `libraries.CryptoJS` 不存在
- 存在供应链风险（外链依赖）；不要在不信任的环境里依赖它做敏感逻辑
- 更稳妥的做法通常是：在脚本中自行实现所需解密逻辑，或使用 WebCrypto（若目标页面环境允许）

## 目录结构

```
src/
  background/          # MV3 service worker（目前仅占位）
  devtools/            # DevTools 入口：采集网络请求
    panel/             # DevTools 面板 React UI
  shared/              # messaging/storage/utils 等公共能力
```

## 开发与质量

```bash
pnpm dev
pnpm lint
pnpm typecheck
```

## License

本仓库暂未添加 License 文件。
