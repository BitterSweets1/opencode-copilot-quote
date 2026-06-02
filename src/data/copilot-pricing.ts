/**
 * GitHub Copilot 模型定价数据
 *
 * 价格单位: USD per 1M tokens
 * 1 AI credit = $0.01 USD
 */

export type ModelCategory = "versatile" | "powerful" | "lightweight";

export interface ModelPricing {
  id: string;
  name: string;
  provider: "openai" | "anthropic" | "google" | "github";
  category: ModelCategory;
  input: number;
  output: number;
  cache_read: number;
  cache_write?: number;
}

export interface CopilotPlan {
  id: string;
  name: string;
  pricePerMonth: number;
  baseCredits: number;
  flexCredits: number;
  totalCredits: number;
}

// ── 计划额度 ──

export const COPILOT_PLANS: CopilotPlan[] = [
  {
    id: "free",
    name: "Copilot Free",
    pricePerMonth: 0,
    baseCredits: 0,
    flexCredits: 0,
    totalCredits: 0,
  },
  {
    id: "pro",
    name: "Copilot Pro",
    pricePerMonth: 10,
    baseCredits: 1_000,
    flexCredits: 500,
    totalCredits: 1_500,
  },
  {
    id: "pro_plus",
    name: "Copilot Pro+",
    pricePerMonth: 39,
    baseCredits: 3_900,
    flexCredits: 3_100,
    totalCredits: 7_000,
  },
  {
    id: "max",
    name: "Copilot Max",
    pricePerMonth: 100,
    baseCredits: 10_000,
    flexCredits: 10_000,
    totalCredits: 20_000,
  },
];

// ── 模型定价 ──

export const MODEL_PRICING: ModelPricing[] = [
  // OpenAI
  { id: "gpt-4.1", name: "GPT-4.1", provider: "openai", category: "versatile", input: 2.00, output: 8.00, cache_read: 0.50 },
  { id: "gpt-5-mini", name: "GPT-5 mini", provider: "openai", category: "lightweight", input: 0.25, output: 2.00, cache_read: 0.025 },
  { id: "gpt-5.2", name: "GPT-5.2", provider: "openai", category: "versatile", input: 1.75, output: 14.00, cache_read: 0.175 },
  { id: "gpt-5.2-codex", name: "GPT-5.2-Codex", provider: "openai", category: "powerful", input: 1.75, output: 14.00, cache_read: 0.175 },
  { id: "gpt-5.3-codex", name: "GPT-5.3-Codex", provider: "openai", category: "powerful", input: 1.75, output: 14.00, cache_read: 0.175 },
  { id: "gpt-5.4", name: "GPT-5.4", provider: "openai", category: "versatile", input: 2.50, output: 15.00, cache_read: 0.25 },
  { id: "gpt-5.4-mini", name: "GPT-5.4 mini", provider: "openai", category: "lightweight", input: 0.75, output: 4.50, cache_read: 0.075 },
  { id: "gpt-5.4-nano", name: "GPT-5.4 nano", provider: "openai", category: "lightweight", input: 0.20, output: 1.25, cache_read: 0.02 },
  { id: "gpt-5.5", name: "GPT-5.5", provider: "openai", category: "powerful", input: 5.00, output: 30.00, cache_read: 0.50 },

  // Anthropic
  { id: "claude-haiku-4.5", name: "Claude Haiku 4.5", provider: "anthropic", category: "versatile", input: 1.00, output: 5.00, cache_read: 0.10, cache_write: 1.25 },
  { id: "claude-sonnet-4", name: "Claude Sonnet 4", provider: "anthropic", category: "versatile", input: 3.00, output: 15.00, cache_read: 0.30, cache_write: 3.75 },
  { id: "claude-sonnet-4.5", name: "Claude Sonnet 4.5", provider: "anthropic", category: "versatile", input: 3.00, output: 15.00, cache_read: 0.30, cache_write: 3.75 },
  { id: "claude-sonnet-4.6", name: "Claude Sonnet 4.6", provider: "anthropic", category: "versatile", input: 3.00, output: 15.00, cache_read: 0.30, cache_write: 3.75 },
  { id: "claude-opus-4.5", name: "Claude Opus 4.5", provider: "anthropic", category: "powerful", input: 5.00, output: 25.00, cache_read: 0.50, cache_write: 6.25 },
  { id: "claude-opus-4.6", name: "Claude Opus 4.6", provider: "anthropic", category: "powerful", input: 5.00, output: 25.00, cache_read: 0.50, cache_write: 6.25 },
  { id: "claude-opus-4.7", name: "Claude Opus 4.7", provider: "anthropic", category: "powerful", input: 5.00, output: 25.00, cache_read: 0.50, cache_write: 6.25 },
  { id: "claude-opus-4.8", name: "Claude Opus 4.8", provider: "anthropic", category: "powerful", input: 5.00, output: 25.00, cache_read: 0.50, cache_write: 6.25 },

  // Google
  { id: "gemini-2.5-pro", name: "Gemini 2.5 Pro", provider: "google", category: "powerful", input: 1.25, output: 10.00, cache_read: 0.125 },
  { id: "gemini-3-flash", name: "Gemini 3 Flash", provider: "google", category: "lightweight", input: 0.50, output: 3.00, cache_read: 0.05 },
  { id: "gemini-3.1-pro", name: "Gemini 3.1 Pro", provider: "google", category: "powerful", input: 2.00, output: 12.00, cache_read: 0.20 },
  { id: "gemini-3.5-flash", name: "Gemini 3.5 Flash", provider: "google", category: "lightweight", input: 1.50, output: 9.00, cache_read: 0.15 },

  // GitHub Fine-tuned
  { id: "raptor-mini", name: "Raptor mini", provider: "github", category: "versatile", input: 0.25, output: 2.00, cache_read: 0.025 },
];

// 按 id 建立查找索引
const pricingById = new Map(MODEL_PRICING.map((p) => [p.id, p]));

/**
 * 模型 ID 别名映射
 * OpenCode 的 modelID 可能使用不同命名格式
 */
const MODEL_ALIASES: Record<string, string> = {
  "gpt-4.1": "gpt-4.1",
  "gpt-5-mini": "gpt-5-mini",
  "gpt4.1": "gpt-4.1",
  "gpt5-mini": "gpt-5-mini",
  "gpt5.2": "gpt-5.2",
  "gpt5.2-codex": "gpt-5.2-codex",
  "gpt5.3-codex": "gpt-5.3-codex",
  "gpt5.4": "gpt-5.4",
  "gpt5.4-mini": "gpt-5.4-mini",
  "gpt5.4-nano": "gpt-5.4-nano",
  "gpt5.5": "gpt-5.5",
  "claude-haiku-4.5": "claude-haiku-4.5",
  "claude-sonnet-4": "claude-sonnet-4",
  "claude-sonnet-4.5": "claude-sonnet-4.5",
  "claude-sonnet-4.6": "claude-sonnet-4.6",
  "claude-opus-4.5": "claude-opus-4.5",
  "claude-opus-4.6": "claude-opus-4.6",
  "claude-opus-4.7": "claude-opus-4.7",
  "claude-opus-4.8": "claude-opus-4.8",
  "gemini-2.5-pro": "gemini-2.5-pro",
  "gemini-3-flash": "gemini-3-flash",
  "gemini-3.1-pro": "gemini-3.1-pro",
  "gemini-3.5-flash": "gemini-3.5-flash",
  "raptor-mini": "raptor-mini",
  // Copilot API 可能的名称格式
  "gpt-4.1-2025-04-14": "gpt-4.1",
  "claude-sonnet-4-20250514": "claude-sonnet-4",
  "claude-sonnet-4-5-20250514": "claude-sonnet-4.5",
  "claude-sonnet-4-6-20250827": "claude-sonnet-4.6",
  "claude-3-5-haiku-20241022": "claude-haiku-4.5",
  "claude-3-5-sonnet-20241022": "claude-sonnet-4.5",
  "claude-3.5-sonnet": "claude-sonnet-4.5",
  "claude-3.5-haiku": "claude-haiku-4.5",
};

function normalizeModelId(modelId: string): string {
  const lower = modelId.toLowerCase().replace(/[\s._]/g, "-");
  return MODEL_ALIASES[lower] ?? MODEL_ALIASES[modelId] ?? lower;
}

/**
 * 根据模型 ID 查找定价
 */
export function findModelPricing(modelId: string): ModelPricing | undefined {
  if (!modelId) return undefined;
  const normalized = normalizeModelId(modelId);
  return pricingById.get(normalized);
}

/**
 * 模糊匹配模型名称
 */
export function fuzzyFindModelPricing(modelId: string): ModelPricing | undefined {
  const direct = findModelPricing(modelId);
  if (direct) return direct;

  const lower = modelId.toLowerCase();

  // 按关键词匹配
  for (const pricing of MODEL_PRICING) {
    const parts = pricing.id.split("-");
    if (parts.some((p) => lower.includes(p) && p.length > 2)) {
      return pricing;
    }
  }

  // 按提供商前缀匹配
  if (lower.includes("gpt")) {
    if (lower.includes("5.5")) return findModelPricing("gpt-5.5");
    if (lower.includes("5.4") && lower.includes("nano")) return findModelPricing("gpt-5.4-nano");
    if (lower.includes("5.4") && lower.includes("mini")) return findModelPricing("gpt-5.4-mini");
    if (lower.includes("5.4")) return findModelPricing("gpt-5.4");
    if (lower.includes("5.3")) return findModelPricing("gpt-5.3-codex");
    if (lower.includes("5.2") && lower.includes("codex")) return findModelPricing("gpt-5.2-codex");
    if (lower.includes("5.2")) return findModelPricing("gpt-5.2");
    if (lower.includes("5") && lower.includes("mini")) return findModelPricing("gpt-5-mini");
    if (lower.includes("4.1")) return findModelPricing("gpt-4.1");
  }

  if (lower.includes("claude")) {
    if (lower.includes("opus")) {
      if (lower.includes("4.8")) return findModelPricing("claude-opus-4.8");
      if (lower.includes("4.7")) return findModelPricing("claude-opus-4.7");
      if (lower.includes("4.6")) return findModelPricing("claude-opus-4.6");
      return findModelPricing("claude-opus-4.5");
    }
    if (lower.includes("sonnet")) {
      if (lower.includes("4.6")) return findModelPricing("claude-sonnet-4.6");
      if (lower.includes("4.5")) return findModelPricing("claude-sonnet-4.5");
      if (lower.includes("4")) return findModelPricing("claude-sonnet-4");
    }
    if (lower.includes("haiku")) return findModelPricing("claude-haiku-4.5");
  }

  if (lower.includes("gemini")) {
    if (lower.includes("3.5") && lower.includes("flash")) return findModelPricing("gemini-3.5-flash");
    if (lower.includes("3.1") && lower.includes("pro")) return findModelPricing("gemini-3.1-pro");
    if (lower.includes("3") && lower.includes("flash")) return findModelPricing("gemini-3-flash");
    if (lower.includes("2.5") && lower.includes("pro")) return findModelPricing("gemini-2.5-pro");
  }

  if (lower.includes("raptor")) return findModelPricing("raptor-mini");

  return undefined;
}
