#!/usr/bin/env node
/**
 * Copilot Token Monitor CLI
 *
 * 用法:
 *   copilot-token-monitor today   — 今日用量
 *   copilot-token-monitor month   — 本月用量
 *   copilot-token-monitor total   — 全部用量
 *   copilot-token-monitor credits — Credits 额度对比
 */

import { generateReport, formatFullReport, startOfDay, startOfMonth } from "../index.js";
import { formatCreditReport } from "../lib/credit-tracker.js";
import { findDbPath } from "../lib/opencode-db.js";

const command = process.argv[2] ?? "total";

function main(): void {
  const dbPath = findDbPath();

  if (!dbPath) {
    console.error("错误: 未找到 OpenCode 数据库 (opencode.db)");
    console.error("请确认 OpenCode 已安装并且至少使用过一次。");
    console.error("");
    console.error("搜索路径:");
    const home = process.env.HOME ?? "~";
    console.error(`  ${home}/.local/share/opencode/opencode.db`);
    if (process.platform === "darwin") {
      console.error(`  ${home}/Library/Application Support/opencode/opencode.db`);
    }
    process.exit(1);
  }

  console.log(`数据库: ${dbPath}`);
  console.log("");

  switch (command) {
    case "today": {
      const report = generateReport("今日 Token 用量", { sinceMs: startOfDay() });
      if (!report) {
        console.log("今日暂无 token 使用数据。");
        break;
      }
      console.log(formatFullReport(report));
      break;
    }

    case "month": {
      const report = generateReport("本月 Token 用量", { sinceMs: startOfMonth() });
      if (!report) {
        console.log("本月暂无 token 使用数据。");
        break;
      }
      console.log(formatFullReport(report));
      break;
    }

    case "total": {
      const report = generateReport("全部 Token 用量");
      if (!report) {
        console.log("暂无 token 使用数据。");
        break;
      }
      console.log(formatFullReport(report));
      break;
    }

    case "credits": {
      // 估算全部使用的 credits
      const report = generateReport("Credits 估算");
      const usedCredits = report?.costReport.total.credits ?? 0;
      console.log(formatCreditReport(usedCredits));
      break;
    }

    case "help":
    case "--help":
    case "-h": {
      console.log("Copilot Token Monitor — GitHub Copilot Token 用量监控");
      console.log("");
      console.log("用法:");
      console.log("  copilot-token-monitor today   今日用量");
      console.log("  copilot-token-monitor month   本月用量");
      console.log("  copilot-token-monitor total   全部用量");
      console.log("  copilot-token-monitor credits Credits 额度对比");
      console.log("  copilot-token-monitor help    显示帮助");
      break;
    }

    default:
      console.error(`未知命令: ${command}`);
      console.error("使用 --help 查看可用命令");
      process.exit(1);
  }
}

main();
