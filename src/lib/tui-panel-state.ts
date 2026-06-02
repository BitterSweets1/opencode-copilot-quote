/**
 * TUI 面板状态管理
 *
 * 从 TUI api 加载当前会话 token 数据，按模型聚合，计算费用，格式化为显示行
 *
 * 持久化（api.kv）：
 * - `token-monitor-plan-id`：当前 Copilot 计划 ID
 * - `token-monitor-monthly-YYYY-MM`：当月各 session 的累计快照（每月自动重置）
 */

import type { TuiPluginApi } from "@opencode-ai/plugin/tui";
import type { CopilotPlan } from "../data/copilot-pricing.js";
import { fuzzyFindModelPricing, COPILOT_PLANS } from "../data/copilot-pricing.js";
import {
  calculateCost,
  formatUsd,
  formatTokens,
  formatCredits,
} from "./cost-calculator.js";
import type { Tokens, UsageAggregate, Message } from "./opencode-db.js";
import { queryMessages, findDbPath, aggregateByModel } from "./opencode-db.js";

// ── 面板状态类型 ──

export type PanelStatus = "loading" | "ready";

/** 单个 session 的 token 快照（用于月度累计） */
export interface SessionSnapshot {
  totalCost: number;
  totalCredits: number;
  totalInputTokens: number;
  totalOutputTokens: number;
  totalCacheReadTokens: number;
  totalCacheWriteTokens: number;
}

/** 月度累计用量（按月分桶，月份变化即重置） */
export interface MonthlyUsage {
  planID: string;
  /** 各 session 上次看到的快照：sid -> snapshot */
  sessions: Record<string, SessionSnapshot>;
}

export interface PlanInfo {
  id: string;
  name: string;
  totalCredits: number;
}

export interface ModelRow {
  modelID: string;
  name: string;
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens: number;
  cacheWriteTokens: number;
  cost: number;
  credits: number;
}

export interface PanelState {
  status: PanelStatus;
  models: ModelRow[];
  totalCost: number;
  totalCredits: number;
  totalInputTokens: number;
  totalOutputTokens: number;
  totalCacheReadTokens: number;
  totalCacheWriteTokens: number;
  /** 当前 plan 信息 */
  plan: PlanInfo;
  /** 月度累计费用 (USD) */
  monthlyTotalCost: number;
  /** 月度累计 credits */
  monthlyTotalCredits: number;
  /** 月度使用百分比（基于当前 plan 的 totalCredits） */
  usagePercent: number;
  /** 累计涉及的 session 数 */
  sessionCount: number;
}

// ── TUI 消息解析 ──

interface TuiMessage {
  role?: string;
  modelID?: string;
  providerID?: string;
  model?: { providerID?: string; modelID?: string };
  tokens?: Tokens;
}

function parseTuiMessages(raw: ReadonlyArray<any>): TuiMessage[] {
  const result: TuiMessage[] = [];
  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const role = item.role;
    if (role !== "assistant") continue;
    result.push(item as TuiMessage);
  }
  return result;
}

// ── 数据加载 ──

function aggregateFromTuiMessages(messages: TuiMessage[]): Map<string, UsageAggregate> {
  const byModel = new Map<string, UsageAggregate>();

  for (const msg of messages) {
    if (!msg.tokens) continue;

    const modelKey = msg.modelID ?? msg.model?.modelID ?? "unknown";
    let agg = byModel.get(modelKey);
    if (!agg) {
      agg = {
        modelID: modelKey,
        modelName: modelKey,
        inputTokens: 0,
        outputTokens: 0,
        cacheReadTokens: 0,
        cacheWriteTokens: 0,
        reasoningTokens: 0,
        messageCount: 0,
        totalTokens: 0,
      };
      byModel.set(modelKey, agg);
    }

    agg.inputTokens += msg.tokens.input;
    agg.outputTokens += msg.tokens.output;
    agg.cacheReadTokens += msg.tokens.cache.read;
    agg.cacheWriteTokens += msg.tokens.cache.write;
    agg.reasoningTokens += msg.tokens.reasoning ?? 0;
    agg.messageCount += 1;
    agg.totalTokens =
      agg.inputTokens + agg.outputTokens + agg.cacheReadTokens + agg.cacheWriteTokens + agg.reasoningTokens;
  }

  return byModel;
}

function buildModelRows(aggregates: Map<string, UsageAggregate>): ModelRow[] {
  const rows: ModelRow[] = [];

  for (const agg of aggregates.values()) {
    const pricing = fuzzyFindModelPricing(agg.modelID);
    const cost = calculateCost(pricing, agg);

    rows.push({
      modelID: agg.modelID,
      name: pricing?.name ?? agg.modelID,
      inputTokens: agg.inputTokens,
      outputTokens: agg.outputTokens,
      cacheReadTokens: agg.cacheReadTokens,
      cacheWriteTokens: agg.cacheWriteTokens,
      cost: cost.totalCost,
      credits: cost.credits,
    });
  }

  // 按费用降序
  rows.sort((a, b) => b.cost - a.cost);
  return rows;
}

// ── DB bootstrap（按月补算历史 session） ──

/**
 * 把 "YYYY-MM" 转成当月 1 号 00:00 本地时区的毫秒时间戳
 */
function parseMonthStartMs(month: string): number | null {
  const match = /^(\d{4})-(\d{2})$/.exec(month);
  if (!match) return null;
  const year = Number(match[1]);
  const m = Number(match[2]) - 1;
  if (m < 0 || m > 11) return null;
  return new Date(year, m, 1).getTime();
}

/**
 * 从一组 message 计算 session 快照
 */
function computeSessionSnapshot(messages: Message[]): SessionSnapshot {
  let totalCost = 0;
  let totalCredits = 0;
  let totalInputTokens = 0;
  let totalOutputTokens = 0;
  let totalCacheReadTokens = 0;
  let totalCacheWriteTokens = 0;

  for (const agg of aggregateByModel(messages)) {
    const pricing = fuzzyFindModelPricing(agg.modelID);
    const cost = calculateCost(pricing, agg);
    totalCost += cost.totalCost;
    totalCredits += cost.credits;
    totalInputTokens += agg.inputTokens;
    totalOutputTokens += agg.outputTokens;
    totalCacheReadTokens += agg.cacheReadTokens;
    totalCacheWriteTokens += agg.cacheWriteTokens;
  }

  return {
    totalCost,
    totalCredits,
    totalInputTokens,
    totalOutputTokens,
    totalCacheReadTokens,
    totalCacheWriteTokens,
  };
}

function emptySnapshot(): SessionSnapshot {
  return {
    totalCost: 0,
    totalCredits: 0,
    totalInputTokens: 0,
    totalOutputTokens: 0,
    totalCacheReadTokens: 0,
    totalCacheWriteTokens: 0,
  };
}

/**
 * 从 opencode.db 读取当月所有 session 的累计
 * （补算 plugin 启动前已存在但 plugin 没见过的历史 session）
 */
function bootstrapMonthlyFromDb(planID: string, month: string): MonthlyUsage {
  const monthStart = parseMonthStartMs(month);
  if (monthStart == null) return { planID, sessions: {} };

  if (!findDbPath()) return { planID, sessions: {} };

  const messages = queryMessages({ sinceMs: monthStart });
  if (messages.length === 0) return { planID, sessions: {} };

  // 按 session 分组
  const bySession = new Map<string, Message[]>();
  for (const msg of messages) {
    let arr = bySession.get(msg.sessionID);
    if (!arr) {
      arr = [];
      bySession.set(msg.sessionID, arr);
    }
    arr.push(msg);
  }

  const sessions: Record<string, SessionSnapshot> = {};
  for (const [sid, msgs] of bySession) {
    sessions[sid] = computeSessionSnapshot(msgs);
  }

  return { planID, sessions };
}

// ── 持久化辅助（plan + 月度累计） ──

const KV_PLAN_KEY = "token-monitor-plan-id";
const MONTHLY_USAGE_KEY_PREFIX = "token-monitor-monthly-";
const DEFAULT_PLAN_ID = "pro";

/**
 * 当前月份标识（YYYY-MM，月份变化时月度累计自动重置）
 */
export function getCurrentMonth(now: Date = new Date()): string {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  return `${y}-${m}`;
}

function findPlan(id: string): CopilotPlan {
  return COPILOT_PLANS.find((p) => p.id === id) ?? COPILOT_PLANS.find((p) => p.id === DEFAULT_PLAN_ID)!;
}

/**
 * 读取当前 plan（默认 Pro）
 */
export function getCurrentPlanID(api: TuiPluginApi): string {
  return api.kv?.get<string>(KV_PLAN_KEY, DEFAULT_PLAN_ID) ?? DEFAULT_PLAN_ID;
}

/**
 * 切换 plan（持久化到 KV，立即生效）
 */
export function setPlanID(api: TuiPluginApi, planID: string): void {
  api.kv?.set(KV_PLAN_KEY, planID);
}

/**
 * 读取当月累计用量
 */
function readMonthlyUsage(api: TuiPluginApi, month: string, fallbackPlanID: string): MonthlyUsage {
  const key = MONTHLY_USAGE_KEY_PREFIX + month;
  const raw = api.kv?.get<MonthlyUsage | undefined>(key, undefined);
  if (raw && typeof raw === "object" && raw.sessions && typeof raw.sessions === "object") {
    return raw;
  }
  return { planID: fallbackPlanID, sessions: {} };
}

/**
 * 写当月累计用量
 */
function writeMonthlyUsage(api: TuiPluginApi, month: string, usage: MonthlyUsage): void {
  api.kv?.set(MONTHLY_USAGE_KEY_PREFIX + month, usage);
}

/**
 * 汇总各 session 快照为月度 totals
 */
function sumMonthly(monthly: MonthlyUsage): {
  totalCost: number;
  totalCredits: number;
  totalInputTokens: number;
  totalOutputTokens: number;
  totalCacheReadTokens: number;
  totalCacheWriteTokens: number;
  sessionCount: number;
} {
  let totalCost = 0,
    totalCredits = 0,
    totalInputTokens = 0,
    totalOutputTokens = 0,
    totalCacheReadTokens = 0,
    totalCacheWriteTokens = 0;
  for (const snap of Object.values(monthly.sessions)) {
    totalCost += snap.totalCost;
    totalCredits += snap.totalCredits;
    totalInputTokens += snap.totalInputTokens;
    totalOutputTokens += snap.totalOutputTokens;
    totalCacheReadTokens += snap.totalCacheReadTokens;
    totalCacheWriteTokens += snap.totalCacheWriteTokens;
  }
  return {
    totalCost,
    totalCredits,
    totalInputTokens,
    totalOutputTokens,
    totalCacheReadTokens,
    totalCacheWriteTokens,
    sessionCount: Object.keys(monthly.sessions).length,
  };
}

/**
 * 从 TUI API 加载当前会话的面板状态
 *
 * 数据流：
 * 1. 读 plan + monthly KV
 * 2. 读当前 session 实时 messages（`api.state.session.messages`）
 * 3. 若 monthly 为空 / plan 变化，从 opencode.db bootstrap 当月全量历史
 * 4. 用当前 session 实时快照覆盖 monthly.sessions[sessionID]
 * 5. 写回 monthly KV；汇总计算 usagePercent
 */
export function loadPanelState(api: TuiPluginApi, sessionID: string): PanelState {
  const planID = getCurrentPlanID(api);
  const plan = findPlan(planID);
  const month = getCurrentMonth();

  // 当前 session 实时数据
  const rawMessages = api.state.session.messages(sessionID);
  const tuiMessages = parseTuiMessages(rawMessages);
  const hasCurrentData = tuiMessages.length > 0;

  let models: ModelRow[] = [];
  let currentSnapshot: SessionSnapshot = emptySnapshot();

  if (hasCurrentData) {
    const aggregates = aggregateFromTuiMessages(tuiMessages);
    models = buildModelRows(aggregates);
    currentSnapshot = {
      totalCost: models.reduce((s, m) => s + m.cost, 0),
      totalCredits: models.reduce((s, m) => s + m.credits, 0),
      totalInputTokens: models.reduce((s, m) => s + m.inputTokens, 0),
      totalOutputTokens: models.reduce((s, m) => s + m.outputTokens, 0),
      totalCacheReadTokens: models.reduce((s, m) => s + m.cacheReadTokens, 0),
      totalCacheWriteTokens: models.reduce((s, m) => s + m.cacheWriteTokens, 0),
    };
  }

  // 月度累计：优先用 KV；若 KV 空或 plan 变更，从 db bootstrap
  let monthly = readMonthlyUsage(api, month, planID);
  const monthlyEmpty = Object.keys(monthly.sessions).length === 0;
  const planChanged = monthly.planID !== planID;

  if (monthlyEmpty || planChanged) {
    try {
      monthly = bootstrapMonthlyFromDb(planID, month);
    } catch {
      monthly = { planID, sessions: {} };
    }
  }

  // 当前 session 实时快照覆盖（可能比 db 里的更新）
  if (hasCurrentData) {
    monthly.sessions[sessionID] = currentSnapshot;
  } else if (!(sessionID in monthly.sessions)) {
    monthly.sessions[sessionID] = emptySnapshot();
  }
  monthly.planID = planID;

  writeMonthlyUsage(api, month, monthly);

  // 月度合计 + 百分比
  const monthlyTotals = sumMonthly(monthly);
  const usagePercent = plan.totalCredits > 0
    ? Math.min(100, (monthlyTotals.totalCredits / plan.totalCredits) * 100)
    : 0;

  return {
    status: hasCurrentData ? "ready" : "loading",
    models,
    totalCost: currentSnapshot.totalCost,
    totalCredits: currentSnapshot.totalCredits,
    totalInputTokens: currentSnapshot.totalInputTokens,
    totalOutputTokens: currentSnapshot.totalOutputTokens,
    totalCacheReadTokens: currentSnapshot.totalCacheReadTokens,
    totalCacheWriteTokens: currentSnapshot.totalCacheWriteTokens,
    plan: { id: plan.id, name: plan.name, totalCredits: plan.totalCredits },
    monthlyTotalCost: monthlyTotals.totalCost,
    monthlyTotalCredits: monthlyTotals.totalCredits,
    usagePercent,
    sessionCount: monthlyTotals.sessionCount,
  };
}

// ── 格式化显示行 ──

/**
 * 生成折叠状态摘要行
 * 例如: "$0.42 (42 credits)"
 */
export function formatCollapsedSummary(panel: PanelState): string {
  if (panel.status === "loading") return "Loading…";
  if (panel.models.length === 0) return "No data";
  return `${formatUsd(panel.totalCost)} (${formatCredits(panel.totalCredits)} credits)`;
}

/**
 * 模型名最大宽度（sidebar 兼容）
 */
const MODEL_NAME_MAX = 22;

/**
 * 截断模型名
 */
function truncateName(name: string): string {
  if (name.length <= MODEL_NAME_MAX) return name;
  return name.slice(0, MODEL_NAME_MAX - 1) + "~";
}

/**
 * 格式化 cache tokens 行（无 cache 时返回 null）
 * 示例: "cache 1.2M read" / "cache 50K write" / "cache 1.2M read · 50K write"
 */
function formatCacheLine(read: number, write: number): string | null {
  if (read === 0 && write === 0) return null;
  const parts: string[] = [];
  if (read > 0) parts.push(`${formatTokens(read)} read`);
  if (write > 0) parts.push(`${formatTokens(write)} write`);
  return `  cache ${parts.join(" · ")}`;
}

/**
 * 生成展开状态的显示行
 *
 * 紧凑垂直布局，避免窄 sidebar 溢出：
 *   Model Name
 *     50.0K in  5.0K out  $0.28
 *     cache 1.2M read
 *   Another Model
 *     12.0K in  1.2K out  $0.03
 *   ─────────
 *   Total
 *     62.0K in  6.2K out
 *     $0.42  42 credits
 *     cache 1.2M read · 50K write
 *   Copilot Pro 2.8%
 *   42 / 1.5K credits
 *   [####......]
 */
export function formatExpandedLines(panel: PanelState): string[] {
  if (panel.status !== "ready" || panel.models.length === 0) {
    return ["No token data yet"];
  }

  const lines: string[] = [];

  // 每个模型：名称 + tokens/cost 内联 + cache（若有）
  for (const model of panel.models) {
    lines.push(truncateName(model.name));
    lines.push(
      `  ${formatTokens(model.inputTokens)} in  ${formatTokens(model.outputTokens)} out  ${formatUsd(model.cost)}`,
    );
    const cacheLine = formatCacheLine(model.cacheReadTokens, model.cacheWriteTokens);
    if (cacheLine) lines.push(cacheLine);
  }

  // 分隔线
  lines.push("─".repeat(12));

  // 合计
  lines.push("Total");
  lines.push(
    `  ${formatTokens(panel.totalInputTokens)} in  ${formatTokens(panel.totalOutputTokens)} out`,
  );
  lines.push(`  ${formatUsd(panel.totalCost)}  ${formatCredits(panel.totalCredits)} credits`);
  const totalCacheLine = formatCacheLine(panel.totalCacheReadTokens, panel.totalCacheWriteTokens);
  if (totalCacheLine) lines.push(totalCacheLine);

  // Credits 进度条
  const filled = Math.round(panel.usagePercent / 5);
  const bar = "[" + "#".repeat(filled) + " ".repeat(20 - filled) + "]";
  lines.push("");
  lines.push(`${panel.plan.name} ${panel.usagePercent.toFixed(1)}%`);
  lines.push(`${formatCredits(panel.monthlyTotalCredits)} / ${formatCredits(panel.plan.totalCredits)} credits`);
  lines.push(bar);

  return lines;
}
