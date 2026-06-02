/**
 * Copilot Token Monitor — OpenCode 插件入口
 *
 * 提供 CLI 命令和 OpenCode 插件集成
 */

import type { Plugin, Hooks } from "@opencode-ai/plugin";
import { tool } from "@opencode-ai/plugin";

import { queryMessages, aggregateByModel, findDbPath } from "./lib/opencode-db.js";
import { generateCostReport, formatCostReport, type CostReport } from "./lib/cost-calculator.js";
import { formatCreditReport } from "./lib/credit-tracker.js";

// ── 报告生成 ──

export interface ReportOptions {
  sinceMs?: number;
  untilMs?: number;
  sessionID?: string;
}

export interface FullReport {
  costReport: CostReport;
  title: string;
  generatedAt: Date;
}

export function generateReport(title: string, options?: ReportOptions): FullReport | null {
  const dbPath = findDbPath();
  if (!dbPath) return null;

  const messages = queryMessages(options);
  if (messages.length === 0) return null;

  const aggregates = aggregateByModel(messages);
  const costReport = generateCostReport(aggregates);

  return { costReport, title, generatedAt: new Date() };
}

export function formatFullReport(report: FullReport): string {
  const lines: string[] = [];
  lines.push(formatCostReport(report.costReport, report.title));
  lines.push("");
  lines.push(formatCreditReport(report.costReport.total.credits));
  lines.push("");
  lines.push(`生成时间: ${report.generatedAt.toISOString()}`);
  return lines.join("\n");
}

// ── 时间范围工具 ──

export function startOfDay(date: Date = new Date()): number {
  const d = new Date(date);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}

export function startOfMonth(date: Date = new Date()): number {
  const d = new Date(date);
  d.setDate(1);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}

// ── OpenCode 插件 ──

const CopilotTokenMonitorPlugin: Plugin = async ({ client }) => {
  return {
    // 注册斜杠命令
    config: async (input: unknown) => {
      const cfg = input as { command?: Record<string, { template: string; description: string }> };
      cfg.command ??= {};

      cfg.command["tokens_today"] = {
        template: "/tokens_today",
        description: "显示今日 GitHub Copilot Token 用量和费用估算",
      };
      cfg.command["tokens_month"] = {
        template: "/tokens_month",
        description: "显示本月 GitHub Copilot Token 用量和费用估算",
      };
      cfg.command["tokens_total"] = {
        template: "/tokens_total",
        description: "显示所有时间 GitHub Copilot Token 用量和费用估算",
      };
    },

    // 处理斜杠命令
    "command.execute.before": async (input: { command: string; sessionID: string }) => {
      const { command } = input;

      let title: string;
      let options: ReportOptions;

      switch (command) {
        case "tokens_today":
          title = "今日 Token 用量";
          options = { sinceMs: startOfDay() };
          break;
        case "tokens_month":
          title = "本月 Token 用量";
          options = { sinceMs: startOfMonth() };
          break;
        case "tokens_total":
          title = "全部 Token 用量";
          options = {};
          break;
        default:
          return;
      }

      const report = generateReport(title, options);
      if (!report) {
        const dbPath = findDbPath();
        // 使用 console 输出结果
        console.log(
          dbPath
            ? "暂无 token 使用数据。"
            : "未找到 OpenCode 数据库 (opencode.db)。请确认 OpenCode 已安装且使用过。"
        );
        return;
      }

      console.log(formatFullReport(report));
    },

    // 注册自定义工具
    tool: {
      copilot_usage: tool({
        description: "查询 GitHub Copilot Token 用量和费用估算",
        args: {
          period: tool.schema
            .enum(["today", "month", "all"])
            .optional()
            .describe("查询时间范围: today(今日), month(本月), all(全部)"),
        },
        async execute(args, context) {
          let title: string;
          let options: ReportOptions;

          switch (args.period ?? "all") {
            case "today":
              title = "今日 Token 用量";
              options = { sinceMs: startOfDay() };
              break;
            case "month":
              title = "本月 Token 用量";
              options = { sinceMs: startOfMonth() };
              break;
            default:
              title = "全部 Token 用量";
              options = {};
              break;
          }

          const report = generateReport(title, options);
          if (!report) {
            const dbPath = findDbPath();
            return dbPath
              ? "暂无 token 使用数据。"
              : "未找到 OpenCode 数据库 (opencode.db)。";
          }

          context.metadata({ title });
          return formatFullReport(report);
        },
      }),
    },
  } satisfies Hooks;
};

// V1 插件格式导出
export default {
  id: "copilot-token-monitor",
  server: CopilotTokenMonitorPlugin,
};

export { CopilotTokenMonitorPlugin };

// ── 重新导出子模块 ──

export { findDbPath, queryMessages, aggregateByModel } from "./lib/opencode-db.js";
export { COPILOT_PLANS, MODEL_PRICING, findModelPricing, fuzzyFindModelPricing } from "./data/copilot-pricing.js";
export { generateCostReport, calculateCost, formatUsd, formatTokens } from "./lib/cost-calculator.js";
export { calculateCreditStatus, formatCreditReport } from "./lib/credit-tracker.js";

// TUI 模块由 OpenCode 通过 ./tui export 单独加载，不在此处导入
