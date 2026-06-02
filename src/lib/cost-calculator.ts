/**
 * Token 费用计算器
 *
 * 根据模型定价和 token 用量计算 USD 费用和 AI Credits
 */

import { type ModelPricing, fuzzyFindModelPricing } from "../data/copilot-pricing.js";
import { type Message, type UsageAggregate } from "./opencode-db.js";

export interface CostBreakdown {
  inputCost: number;
  outputCost: number;
  cacheReadCost: number;
  cacheWriteCost: number;
  reasoningCost: number;
  totalCost: number;
  credits: number;
}

export interface ModelCostReport {
  modelID: string;
  pricing: ModelPricing | undefined;
  aggregate: UsageAggregate;
  cost: CostBreakdown;
}

export interface CostReport {
  models: ModelCostReport[];
  total: CostBreakdown;
  totalMessages: number;
  unknownModels: string[];
}

// ── 计算函数 ──

function perToken(usdPer1M: number): number {
  return usdPer1M / 1_000_000;
}

/**
 * 计算单个聚合数据的费用
 */
export function calculateCost(
  pricing: ModelPricing | undefined,
  aggregate: UsageAggregate,
): CostBreakdown {
  if (!pricing) {
    return {
      inputCost: 0,
      outputCost: 0,
      cacheReadCost: 0,
      cacheWriteCost: 0,
      reasoningCost: 0,
      totalCost: 0,
      credits: 0,
    };
  }

  const inputCost = aggregate.inputTokens * perToken(pricing.input);
  const outputCost = aggregate.outputTokens * perToken(pricing.output);
  const cacheReadCost = aggregate.cacheReadTokens * perToken(pricing.cache_read);
  const cacheWriteCost = aggregate.cacheWriteTokens * perToken(pricing.cache_write ?? pricing.input);
  const reasoningCost = aggregate.reasoningTokens * perToken(pricing.output);
  const totalCost = inputCost + outputCost + cacheReadCost + cacheWriteCost + reasoningCost;

  return {
    inputCost,
    outputCost,
    cacheReadCost,
    cacheWriteCost,
    reasoningCost,
    totalCost,
    credits: usdToCredits(totalCost),
  };
}

/**
 * 计算单条消息的费用
 */
export function calculateMessageCost(msg: Message): CostBreakdown & { pricing: ModelPricing | undefined } {
  const pricing = msg.modelID ? fuzzyFindModelPricing(msg.modelID) : undefined;

  if (!pricing || !msg.tokens) {
    return {
      inputCost: 0,
      outputCost: 0,
      cacheReadCost: 0,
      cacheWriteCost: 0,
      reasoningCost: 0,
      totalCost: 0,
      credits: 0,
      pricing: undefined,
    };
  }

  const agg: UsageAggregate = {
    modelID: msg.modelID ?? "unknown",
    modelName: msg.modelID ?? "unknown",
    inputTokens: msg.tokens.input,
    outputTokens: msg.tokens.output,
    cacheReadTokens: msg.tokens.cache.read,
    cacheWriteTokens: msg.tokens.cache.write,
    reasoningTokens: msg.tokens.reasoning ?? 0,
    messageCount: 1,
    totalTokens: 0,
  };

  return { ...calculateCost(pricing, agg), pricing };
}

/**
 * 生成完整的费用报告
 */
export function generateCostReport(aggregates: UsageAggregate[]): CostReport {
  const models: ModelCostReport[] = [];
  const unknownModels: string[] = [];
  let totalCost = 0;
  let totalMessages = 0;

  for (const agg of aggregates) {
    const pricing = fuzzyFindModelPricing(agg.modelID);
    if (!pricing) {
      unknownModels.push(agg.modelID);
    }

    const cost = calculateCost(pricing, agg);
    totalCost += cost.totalCost;
    totalMessages += agg.messageCount;

    models.push({ modelID: agg.modelID, pricing, aggregate: agg, cost });
  }

  return {
    models,
    total: {
      inputCost: models.reduce((s, m) => s + m.cost.inputCost, 0),
      outputCost: models.reduce((s, m) => s + m.cost.outputCost, 0),
      cacheReadCost: models.reduce((s, m) => s + m.cost.cacheReadCost, 0),
      cacheWriteCost: models.reduce((s, m) => s + m.cost.cacheWriteCost, 0),
      reasoningCost: models.reduce((s, m) => s + m.cost.reasoningCost, 0),
      totalCost,
      credits: usdToCredits(totalCost),
    },
    totalMessages,
    unknownModels,
  };
}

// ── 格式化 ──

/**
 * USD 转 AI Credits
 * 1 AI credit = $0.01
 */
export function usdToCredits(usd: number): number {
  return usd / 0.01;
}

/**
 * 格式化 USD 金额
 */
export function formatUsd(usd: number): string {
  if (usd < 0.001) return "$0.00";
  if (usd < 0.01) return `$${usd.toFixed(4)}`;
  if (usd < 1) return `$${usd.toFixed(3)}`;
  return `$${usd.toFixed(2)}`;
}

/**
 * 格式化 token 数量
 */
export function formatTokens(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}K`;
  return String(n);
}

/**
 * 格式化 credits 数量
 */
export function formatCredits(credits: number): string {
  if (credits < 1) return credits.toFixed(2);
  if (credits >= 1000) return `${(credits / 1000).toFixed(1)}K`;
  return credits.toFixed(1);
}

/**
 * 生成文本格式报告
 */
export function formatCostReport(report: CostReport, title: string): string {
  const lines: string[] = [];

  lines.push(`=== ${title} ===`);
  lines.push("");

  if (report.models.length === 0) {
    lines.push("暂无 token 使用数据。");
    return lines.join("\n");
  }

  // 表头
  lines.push(
    padRight("模型", 28) +
    padRight("Input", 10) +
    padRight("Output", 10) +
    padRight("Cache R", 10) +
    padRight("Cache W", 10) +
    padRight("费用(USD)", 12) +
    "Credits",
  );
  lines.push("-".repeat(90));

  for (const model of report.models) {
    const name = model.pricing?.name ?? model.modelID;
    const agg = model.aggregate;

    lines.push(
      padRight(name, 28) +
      padRight(formatTokens(agg.inputTokens), 10) +
      padRight(formatTokens(agg.outputTokens), 10) +
      padRight(formatTokens(agg.cacheReadTokens), 10) +
      padRight(formatTokens(agg.cacheWriteTokens), 10) +
      padRight(formatUsd(model.cost.totalCost), 12) +
      formatCredits(model.cost.credits),
    );
  }

  lines.push("-".repeat(90));
  lines.push(
    padRight("合计", 28) +
    padRight(formatTokens(report.models.reduce((s, m) => s + m.aggregate.inputTokens, 0)), 10) +
    padRight(formatTokens(report.models.reduce((s, m) => s + m.aggregate.outputTokens, 0)), 10) +
    padRight(formatTokens(report.models.reduce((s, m) => s + m.aggregate.cacheReadTokens, 0)), 10) +
    padRight(formatTokens(report.models.reduce((s, m) => s + m.aggregate.cacheWriteTokens, 0)), 10) +
    padRight(formatUsd(report.total.totalCost), 12) +
    formatCredits(report.total.credits),
  );

  lines.push("");
  lines.push(`总消息数: ${report.totalMessages}`);

  if (report.unknownModels.length > 0) {
    lines.push(`未知模型: ${report.unknownModels.join(", ")} (未计入费用)`);
  }

  return lines.join("\n");
}

function padRight(s: string, len: number): string {
  if (s.length >= len) return s.slice(0, len);
  return s + " ".repeat(len - s.length);
}
