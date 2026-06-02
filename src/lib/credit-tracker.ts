/**
 * AI Credits 追踪器
 *
 * 追踪 AI Credits 消耗和计划额度对比
 */

import { COPILOT_PLANS, type CopilotPlan } from "../data/copilot-pricing.js";

export interface CreditStatus {
  plan: CopilotPlan;
  usedCredits: number;
  usedUsd: number;
  remainingCredits: number;
  remainingUsd: number;
  usagePercent: number;
  isUnlimited: boolean;
}

/**
 * 根据 credits 消耗量计算各计划的额度状态
 */
export function calculateCreditStatus(usedCredits: number): CreditStatus[] {
  return COPILOT_PLANS.map((plan) => {
    const isUnlimited = plan.totalCredits === 0;
    const usedUsd = creditsToUsd(usedCredits);
    const remainingCredits = isUnlimited ? Infinity : Math.max(0, plan.totalCredits - usedCredits);
    const remainingUsd = creditsToUsd(remainingCredits);
    const usagePercent = isUnlimited
      ? 0
      : Math.min(100, (usedCredits / plan.totalCredits) * 100);

    return {
      plan,
      usedCredits,
      usedUsd,
      remainingCredits,
      remainingUsd,
      usagePercent,
      isUnlimited,
    };
  });
}

/**
 * 找到最适合当前使用量的计划
 */
export function findBestFitPlan(usedCredits: number): CopilotPlan | null {
  // 按 totalCredits 升序排列，找到第一个能覆盖使用量的计划
  const sorted = [...COPILOT_PLANS]
    .filter((p) => p.totalCredits > 0)
    .sort((a, b) => a.totalCredits - b.totalCredits);

  for (const plan of sorted) {
    if (usedCredits <= plan.totalCredits) {
      return plan;
    }
  }

  // 如果所有计划都不够，返回最大的
  return sorted[sorted.length - 1] ?? null;
}

/**
 * 生成额度对比报告
 */
export function formatCreditReport(usedCredits: number): string {
  const lines: string[] = [];
  const usedUsd = creditsToUsd(usedCredits);

  lines.push("=== Copilot 计划额度对比 ===");
  lines.push("");
  lines.push(`已消耗: ${usedCredits.toFixed(1)} credits (${formatUsd(usedUsd)})`);
  lines.push("");

  const statuses = calculateCreditStatus(usedCredits);

  for (const status of statuses) {
    const plan = status.plan;
    const name = padRight(plan.name, 18);
    const total = status.isUnlimited ? "  有限" : `${plan.totalCredits} credits`;

    let remaining: string;
    let bar: string;

    if (status.isUnlimited) {
      remaining = "N/A";
      bar = "N/A";
    } else {
      remaining = `${status.remainingCredits.toFixed(0)} credits`;
      const filled = Math.round(status.usagePercent / 5);
      bar = "[" + "#".repeat(filled) + " ".repeat(20 - filled) + `] ${status.usagePercent.toFixed(1)}%`;
    }

    lines.push(`${name} ${padRight(`(${total})`, 20)} ${bar}`);
    if (!status.isUnlimited) {
      lines.push(`${" ".repeat(18)} ${" ".repeat(20)} 剩余: ${remaining}`);
    }
    lines.push("");
  }

  // 推荐
  const bestFit = findBestFitPlan(usedCredits);
  if (bestFit) {
    lines.push(`推荐计划: ${bestFit.name} ($${bestFit.pricePerMonth}/月)`);
  }

  return lines.join("\n");
}

function creditsToUsd(credits: number): number {
  return credits * 0.01;
}

function formatUsd(usd: number): string {
  if (!isFinite(usd)) return "N/A";
  if (usd < 0.01) return "$0.00";
  return `$${usd.toFixed(2)}`;
}

function padRight(s: string, len: number): string {
  if (s.length >= len) return s.slice(0, len);
  return s + " ".repeat(len - s.length);
}
