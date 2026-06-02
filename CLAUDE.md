# CLAUDE.md — Copilot Token Monitor

## 项目目标
为 OpenCode 构建 GitHub Copilot Token 用量监控和费用估算插件。

## 核心需求
1. 读取 OpenCode 本地数据库 `opencode.db` 的 messages 表，提取每个会话的 token 用量
2. 根据模型名称匹配 GitHub Copilot 的官方 token 定价
3. 计算 AI Credits 消耗和等值美元金额
4. 支持按会话、按天、按月的汇总统计
5. 显示各计划的 AI Credits 额度和剩余量估算

## 技术栈
- TypeScript + Node.js
- OpenCode 插件框架 (`@opencode-ai/plugin`)
- SQLite3 (读取 opencode.db)
- pnpm 包管理器

## 数据来源
- 定价数据：见 `/tmp/opencode-pricing-brief.md`
- Token 用量：OpenCode SQLite 数据库的 messages 表
- OpenCode 数据库路径：`{xdgData}/opencode/opencode.db`
- messages 表结构：每条消息的 `data` JSON 字段包含 `tokens` 对象

## Token 数据结构
```typescript
interface OpenCodeTokens {
  input: number;
  output: number;
  reasoning?: number;
  cache: {
    read: number;
    write: number;
  }
}
```

## 定价结构
```typescript
interface ModelPricing {
  input: number;       // USD per 1M tokens
  output: number;
  cache_read: number;
  cache_write?: number; // 仅 Anthropic 模型
}
```

## AI Credits 计算公式
- 1 AI credit = $0.01 USD
- 单次交互费用 = (input_tokens × input_price + output_tokens × output_price + cache_read × cache_read_price + cache_write × cache_write_price) / 1,000,000

## 计划额度
- Copilot Free: 有限
- Copilot Pro: 1,500 credits ($15 等值)
- Copilot Pro+: 7,000 credits ($70 等值)
- Copilot Max: 20,000 credits ($200 等值)

## 参考
- 参考项目 `/tmp/opencode-quota` 的架构模式
- 特别是 `src/lib/token-cost.ts` 和 `src/lib/modelsdev-pricing.ts`
- `src/lib/opencode-storage.ts` 中读取 opencode.db 的方式

## 代码规范
- 使用 ESM (`"type": "module"`)
- 2 空格缩进
- 中文注释
