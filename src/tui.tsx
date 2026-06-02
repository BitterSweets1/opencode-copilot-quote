/** @jsxImportSource @opentui/solid */
import type { JSX } from "@opentui/solid";
import type { TuiPlugin, TuiPluginApi, TuiPluginModule } from "@opencode-ai/plugin/tui";
import { Show, createEffect, createSignal, onCleanup } from "solid-js";

import type { PanelState } from "./lib/tui-panel-state.js";
import {
  loadPanelState,
  formatCollapsedSummary,
  formatExpandedLines,
  getCurrentPlanID,
  setPlanID,
} from "./lib/tui-panel-state.js";

const SIDEBAR_ORDER = 160;
const EVENT_REFRESH_DELAYS_MS = [150, 600] as const;
const MOUNT_RECOVERY_DELAYS_MS = [500, 1_500, 4_000] as const;
const REFRESH_INTERVAL_MS = 60_000;
const KV_COLLAPSED_KEY = "token-monitor-sidebar-collapsed";

// ── 面板资源管理 ──

type PanelResource = {
  panel: () => PanelState;
  retain: () => PanelResource;
  release: () => void;
};

const panelResources = new WeakMap<TuiPluginApi, Map<string, PanelResource>>();

function getResourceMap(api: TuiPluginApi): Map<string, PanelResource> {
  const existing = panelResources.get(api);
  if (existing) return existing;
  const next = new Map<string, PanelResource>();
  panelResources.set(api, next);
  return next;
}

function createPanelResource(api: TuiPluginApi, sessionID: string): PanelResource {
  const [panel, setPanel] = createSignal<PanelState>({
    status: "loading",
    models: [],
    totalCost: 0,
    totalCredits: 0,
    totalInputTokens: 0,
    totalOutputTokens: 0,
    totalCacheReadTokens: 0,
    totalCacheWriteTokens: 0,
    plan: { id: "pro", name: "Copilot Pro", totalCredits: 1500 },
    monthlyTotalCost: 0,
    monthlyTotalCredits: 0,
    usagePercent: 0,
    sessionCount: 0,
  });

  let refCount = 0;
  let disposed = false;
  let loadVersion = 0;
  let inFlight = false;
  let queued = false;
  const timers = new Set<ReturnType<typeof setTimeout>>();

  const reload = () => {
    if (disposed) return;
    if (inFlight) {
      queued = true;
      loadVersion += 1;
      return;
    }
    inFlight = true;
    const currentVersion = ++loadVersion;
    try {
      if (disposed || currentVersion !== loadVersion) return;
      const next = loadPanelState(api, sessionID);
      setPanel(next);
    } catch {
      // 忽略加载失败
    } finally {
      if (disposed) return;
      inFlight = false;
      if (queued) {
        queued = false;
        reload();
      }
    }
  };

  const queueRefresh = (delay: number) => {
    if (disposed) return;
    const timer = setTimeout(() => {
      timers.delete(timer);
      reload();
    }, delay);
    timers.add(timer);
  };

  const scheduleRefresh = () => {
    for (const delay of EVENT_REFRESH_DELAYS_MS) queueRefresh(delay);
  };

  const scheduleMountRecovery = () => {
    for (const delay of MOUNT_RECOVERY_DELAYS_MS) queueRefresh(delay);
  };

  const interval = setInterval(reload, REFRESH_INTERVAL_MS);
  const unsubscribers = [
    api.event.on("session.updated", (event: any) => {
      if (event.properties?.info?.id === sessionID) scheduleRefresh();
    }),
    api.event.on("message.updated", (event: any) => {
      if (event.properties?.info?.sessionID === sessionID) scheduleRefresh();
    }),
    api.event.on("message.removed", (event: any) => {
      if (event.properties?.sessionID === sessionID) scheduleRefresh();
    }),
    api.event.on("tui.session.select", (event: any) => {
      if (event.properties?.sessionID === sessionID) scheduleRefresh();
    }),
  ];

  const dispose = () => {
    if (disposed) return;
    disposed = true;
    clearInterval(interval);
    for (const timer of timers) clearTimeout(timer);
    timers.clear();
    for (const unsubscribe of unsubscribers) unsubscribe();
    getResourceMap(api).delete(sessionID);
  };

  const resource: PanelResource = {
    panel,
    retain: () => {
      refCount += 1;
      return resource;
    },
    release: () => {
      refCount -= 1;
      if (refCount <= 0) dispose();
    },
  };

  reload();
  scheduleMountRecovery();

  return resource;
}

function acquirePanelResource(api: TuiPluginApi, sessionID: string): PanelResource {
  const resources = getResourceMap(api);
  const existing = resources.get(sessionID);
  if (existing) return existing.retain();
  const next = createPanelResource(api, sessionID).retain();
  resources.set(sessionID, next);
  return next;
}

function usePanelResource(
  api: TuiPluginApi,
  sessionID: () => string,
): () => PanelResource {
  let current = acquirePanelResource(api, sessionID());
  const [resource, setResource] = createSignal(current);

  createEffect(() => {
    const nextSessionID = sessionID();
    if (current.panel().status !== undefined) {
      // 检查 sessionID 是否变化
      const resMap = getResourceMap(api);
      const existing = resMap.get(nextSessionID);
      if (existing && existing === current) return;
    }
    const sid = nextSessionID;
    const previous = current;
    const next = acquirePanelResource(api, sid);
    if (next === previous) return;
    current = next;
    setResource(current);
    previous.release();
  });

  onCleanup(() => {
    current.release();
  });

  return resource;
}

// ── Sidebar 组件 ──

function SidebarContentView(props: { api: TuiPluginApi; sessionID: string }) {
  const resource = usePanelResource(props.api, () => props.sessionID);
  const panel = () => resource().panel();

  const [collapsed, setCollapsed] = createSignal(
    props.api.kv?.get(KV_COLLAPSED_KEY, true) ?? true,
  );

  const toggleCollapsed = () => {
    const next = !collapsed();
    setCollapsed(next);
    props.api.kv?.set(KV_COLLAPSED_KEY, next);
  };

  const toggleIcon = () => (collapsed() ? "▶" : "▼");
  const summary = () => formatCollapsedSummary(panel());
  const expandedLines = () => formatExpandedLines(panel());
  const hasData = () => panel().models.length > 0;

  return (
    <box gap={0}>
      <box flexDirection="row">
        <text fg={props.api.theme.current.text} onMouseDown={toggleCollapsed}>
          <b>{`${toggleIcon()} Token Monitor`}</b>
        </text>
        <Show when={collapsed() && hasData()}>
          <text fg={props.api.theme.current.textMuted}> {summary()}</text>
        </Show>
      </box>
      <Show when={!collapsed() && hasData()}>
        <box gap={0}>
          {expandedLines().map((line) => (
            <text fg={props.api.theme.current.textMuted} wrapMode="none">
              {line || " "}
            </text>
          ))}
        </box>
      </Show>
    </box>
  );
}

// ── 插件注册 ──

const tui: TuiPlugin = async (api) => {
  api.slots.register({
    order: SIDEBAR_ORDER,
    slots: {
      sidebar_content(_ctx, props: { session_id: string }) {
        return <SidebarContentView api={api} sessionID={props.session_id} />;
      },
    },
  });

  // 注册 plan 切换命令（v1 command API，OpenCode 仍支持）
  const commandApi = (api as unknown as { command?: { register: (cb: () => unknown[]) => () => void } }).command;
  commandApi?.register(() => {
    const current = getCurrentPlanID(api);
    const plans = [
      { id: "free", label: "Free" },
      { id: "pro", label: "Pro" },
      { id: "pro_plus", label: "Pro+" },
      { id: "max", label: "Max" },
    ];
    return plans.map((p) => ({
      title: `Token Monitor: Use Copilot ${p.label}${current === p.id ? " (active)" : ""}`,
      value: `token-monitor.plan.${p.id}`,
      category: "Token Monitor",
      onSelect: () => {
        setPlanID(api, p.id);
      },
    }));
  });
};

const pluginModule: TuiPluginModule & { id: string } = {
  id: "copilot-token-monitor",
  tui,
};

export default pluginModule;
