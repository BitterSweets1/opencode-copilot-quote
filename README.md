# Copilot Token Monitor

> OpenCode 插件 · GitHub Copilot Token 用量监控和 AI Credits 费用估算

在 OpenCode TUI sidebar 中实时显示 Copilot 用量，按月追踪 AI Credits 消耗与计划额度占比。

## 功能特性

- 📊 **Sidebar 面板**：TUI 右侧可折叠面板，显示当前会话 + 月度累计
- 💰 **费用估算**：基于 GitHub Copilot 官方 token 定价（含 cache read / cache write）
- 📅 **月度累计**：自动从 `opencode.db` 汇总当月所有 session 用量
- 🔄 **计划切换**：Free / Pro / Pro+ / Max 动态切换分母
- 🤖 **CLI 命令**：`/tokens_today` / `/tokens_month` / `/tokens_total`
- 🛠 **AI 工具**：`copilot_usage` 工具让 AI 自己查询用量

## 安装

### 作为 OpenCode 插件

在 `~/.config/opencode/opencode.json` 中添加：

```jsonc
{
  "plugin": [
    "copilot-token-monitor"
  ]
}
```

TUI 插件需要在 `~/.config/opencode/tui.json` 中单独配置：

```json
{
  "$schema": "https://opencode.ai/tui.json",
  "plugin": [
    "copilot-token-monitor"
  ]
}
```

重启 OpenCode 即可在 sidebar 看到 Token Monitor 面板。

### 本地开发

```bash
pnpm install
pnpm run build
```

在 `opencode.json` 中引用本地路径：

```jsonc
{
  "plugin": ["/absolute/path/to/copilot-token-monitor"]
}
```

## 用法

### Sidebar 面板

点击 `▶ Token Monitor` 标题展开：

```
Claude Sonnet 4.5
  50.0K in  5.0K out  $0.28
  cache 1.2M read
GPT-5 mini
  12.0K in  1.2K out  $0.03
────────────
Total
  62.0K in  6.2K out
  $0.42  42 credits
  cache 1.2M read · 50K write

Copilot Pro 2.8%
42 / 1.5K credits
[####......]
```

折叠态显示当前 session 摘要：`$0.42 (42 credits)`。

### 切换计划

按 `Ctrl+P` 打开命令面板，搜索 `Token Monitor`，选择：

- `Token Monitor: Use Copilot Free`
- `Token Monitor: Use Copilot Pro`（默认）
- `Token Monitor: Use Copilot Pro+`
- `Token Monitor: Use Copilot Max`

切换后分母立即变化，已累计的 credits 数字保持不变。

### 斜杠命令

- `/tokens_today` — 今日用量
- `/tokens_month` — 本月用量
- `/tokens_total` — 全部时间用量

### AI 工具

模型可调用 `copilot_usage` 工具查询用量：

```typescript
copilot_usage({ period: "today" | "month" | "all" })
```

## 数据源

| 数据 | 来源 |
| --- | --- |
| Token 用量 | `{xdgData}/opencode/opencode.db` 的 `message` 表 |
| 模型定价 | `src/data/copilot-pricing.ts`（OpenAI / Anthropic / Google / GitHub） |
| 计划额度 | `src/data/copilot-pricing.ts`（Free / Pro / Pro+ / Max） |

## 月度累计与重置

- 每月 1 号 0:00（本地时区）自动重置累计
- plugin 启动时若发现当月 KV 为空，会从 `opencode.db` 一次性 bootstrap 当月所有 session
- 之后只增量更新当前 session 快照，避免重复 IO
- 当前 session 实时数据始终覆盖 db 读取结果

## AI Credits 计算

- 1 AI credit = $0.01 USD
- 单次交互费用：

  ```
  (input × input_price
   + output × output_price
   + cache_read × cache_read_price
   + cache_write × cache_write_price) / 1_000_000
  ```

## 计划额度

| 计划 | Credits | 美元等值 |
| --- | --- | --- |
| Copilot Free | 0 | $0 |
| Copilot Pro | 1,500 | $15 |
| Copilot Pro+ | 7,000 | $70 |
| Copilot Max | 20,000 | $200 |

## 开发

```bash
pnpm install
pnpm run dev          # tsc --watch
pnpm run typecheck    # tsc --noEmit
pnpm run build        # tsc + 复制 tui.tsx
pnpm run cli          # 本地跑 CLI
```

## License

[MIT](./LICENSE)
