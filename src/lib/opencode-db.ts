/**
 * OpenCode SQLite 数据库读取
 *
 * 读取 opencode.db 中 messages 表的 token 用量数据
 */

import { join } from "path";
import { existsSync } from "fs";
import { homedir } from "os";
import { createRequire } from "node:module";
import { xdgData } from "xdg-basedir";

// ── 类型定义 ──

export interface TokenCache {
  read: number;
  write: number;
}

export interface Tokens {
  input: number;
  output: number;
  reasoning?: number;
  cache: TokenCache;
}

export interface Message {
  id: string;
  sessionID: string;
  role: string;
  modelID?: string;
  providerID?: string;
  tokens?: Tokens;
  createdAt: number;
}

export interface SessionInfo {
  id: string;
  title?: string;
  parentID?: string;
  createdAt?: number;
  updatedAt?: number;
}

export interface UsageAggregate {
  modelID: string;
  modelName: string;
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens: number;
  cacheWriteTokens: number;
  reasoningTokens: number;
  messageCount: number;
  totalTokens: number;
}

export interface SessionUsage {
  sessionID: string;
  sessionTitle?: string;
  messages: number;
  inputTokens: number;
  outputTokens: number;
  totalTokens: number;
  cost: number;
}

// ── 数据库路径解析 ──

function getDataDir(): string {
  const base = process.env.XDG_DATA_HOME?.trim() || xdgData || join(homedir(), ".local", "share");
  return join(base, "opencode");
}

export function getDbPath(): string {
  return join(getDataDir(), "opencode.db");
}

export function getDbPathCandidates(): string[] {
  const home = homedir();
  const dirs = [
    getDataDir(),
    join(home, ".local", "share", "opencode"),
  ];

  // macOS 额外路径
  if (process.platform === "darwin") {
    dirs.push(join(home, "Library", "Application Support", "opencode"));
  }

  return [...new Set(dirs)].map((d) => join(d, "opencode.db"));
}

export function findDbPath(): string | null {
  for (const p of getDbPathCandidates()) {
    if (existsSync(p)) return p;
  }
  return null;
}

// ── 数据库查询 ──

type SqliteRow = Record<string, unknown>;

interface Database {
  prepare(sql: string): {
    all(...params: unknown[]): SqliteRow[];
    get(...params: unknown[]): SqliteRow | undefined;
  };
  close(): void;
}

// ESM 兼容：使用 createRequire 加载 CJS 模块
const req = createRequire(import.meta.url);

function openDatabase(dbPath: string): Database {
  const DatabaseConstructor = req("better-sqlite3") as unknown as new (
    path: string,
    options: { readonly: boolean },
  ) => Database;
  const db = new DatabaseConstructor(dbPath, { readonly: true });
  return db;
}

function safeJsonParse(raw: unknown): Record<string, unknown> | null {
  if (typeof raw !== "string") return null;
  try {
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" ? (parsed as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

function mapRowToMessage(row: SqliteRow): Message | null {
  const id = row.id;
  const sessionID = row.session_id;
  if (typeof id !== "string" || typeof sessionID !== "string") return null;

  const timeCreated = row.time_created;
  if (typeof timeCreated !== "number") return null;

  const payload = safeJsonParse(row.data);
  if (!payload) return null;

  const role = typeof payload.role === "string" ? payload.role : "unknown";
  const modelID = typeof payload.modelID === "string" ? payload.modelID : undefined;
  const providerID = typeof payload.providerID === "string" ? payload.providerID : undefined;

  let tokens: Tokens | undefined;
  if (payload.tokens && typeof payload.tokens === "object") {
    const t = payload.tokens as Record<string, unknown>;
    tokens = {
      input: typeof t.input === "number" ? t.input : 0,
      output: typeof t.output === "number" ? t.output : 0,
      reasoning: typeof t.reasoning === "number" ? t.reasoning : undefined,
      cache: {
        read: typeof (t.cache as Record<string, unknown>)?.read === "number"
          ? (t.cache as Record<string, unknown>).read as number
          : 0,
        write: typeof (t.cache as Record<string, unknown>)?.write === "number"
          ? (t.cache as Record<string, unknown>).write as number
          : 0,
      },
    };
  }

  return { id, sessionID, role, modelID, providerID, tokens, createdAt: timeCreated };
}

/**
 * 查询 assistant 消息（带可选时间范围）
 */
export function queryMessages(params?: {
  sinceMs?: number;
  untilMs?: number;
  sessionID?: string;
}): Message[] {
  const dbPath = findDbPath();
  if (!dbPath) return [];

  const db = openDatabase(dbPath);
  try {
    const conditions: string[] = [];
    const args: unknown[] = [];

    if (params?.sessionID) {
      conditions.push("session_id = ?");
      args.push(params.sessionID);
    }

    if (params?.sinceMs != null) {
      conditions.push("time_created >= ?");
      args.push(params.sinceMs);
    }

    if (params?.untilMs != null) {
      conditions.push("time_created <= ?");
      args.push(params.untilMs);
    }

    const where = conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";
    const sql = `SELECT id, session_id, time_created, data FROM "message" ${where} ORDER BY time_created ASC`;

    const stmt = db.prepare(sql);
    const rows = args.length > 0 ? stmt.all(...args) : stmt.all();

    const messages: Message[] = [];
    for (const row of rows) {
      const msg = mapRowToMessage(row);
      if (msg && msg.role === "assistant") {
        messages.push(msg);
      }
    }
    return messages;
  } finally {
    db.close();
  }
}

/**
 * 读取所有会话信息
 */
export function querySessions(): Map<string, SessionInfo> {
  const dbPath = findDbPath();
  const result = new Map<string, SessionInfo>();
  if (!dbPath) return result;

  const db = openDatabase(dbPath);
  try {
    const stmt = db.prepare(
      `SELECT id, title, parent_id, time_created, time_updated FROM "session" ORDER BY time_created ASC`,
    );
    const rows = stmt.all();

    for (const row of rows) {
      const id = row.id;
      if (typeof id !== "string" || !id.startsWith("ses_")) continue;

      result.set(id, {
        id,
        title: typeof row.title === "string" && row.title.trim() ? row.title : undefined,
        parentID: typeof row.parent_id === "string" ? row.parent_id : undefined,
        createdAt: typeof row.time_created === "number" ? row.time_created : undefined,
        updatedAt: typeof row.time_updated === "number" ? row.time_updated : undefined,
      });
    }
    return result;
  } finally {
    db.close();
  }
}

/**
 * 按模型聚合 token 用量
 */
export function aggregateByModel(messages: Message[]): UsageAggregate[] {
  const byModel = new Map<string, UsageAggregate>();

  for (const msg of messages) {
    if (!msg.tokens) continue;

    const modelKey = msg.modelID || "unknown";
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

  return [...byModel.values()].sort((a, b) => b.totalTokens - a.totalTokens);
}

/**
 * 按会话聚合 token 用量
 */
export function aggregateBySession(
  messages: Message[],
  sessions: Map<string, SessionInfo>,
): SessionUsage[] {
  const bySession = new Map<string, { messages: number; input: number; output: number; cost: number }>();

  for (const msg of messages) {
    if (!msg.tokens) continue;

    let entry = bySession.get(msg.sessionID);
    if (!entry) {
      entry = { messages: 0, input: 0, output: 0, cost: 0 };
      bySession.set(msg.sessionID, entry);
    }

    entry.messages += 1;
    entry.input += msg.tokens.input;
    entry.output += msg.tokens.output;
  }

  return [...bySession.entries()]
    .map(([sessionID, data]) => ({
      sessionID,
      sessionTitle: sessions.get(sessionID)?.title,
      messages: data.messages,
      inputTokens: data.input,
      outputTokens: data.output,
      totalTokens: data.input + data.output,
      cost: data.cost,
    }))
    .sort((a, b) => b.totalTokens - a.totalTokens);
}
