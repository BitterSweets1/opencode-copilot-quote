# TUI 面板需求补充

## 目标
在 OpenCode TUI 的 sidebar 中添加可折叠的 Token Monitor 面板，显示在 code 区域下方。

## 架构
- 使用 `@opentui/solid`（SolidJS）构建组件
- 使用 `@opencode-ai/plugin/tui` 的 `TuiPlugin` 接口注册
- 通过 `api.slots.register()` 注册 `sidebar_content` slot
- 可折叠面板，用 `api.kv` 持久化折叠状态

## 关键类型

### TuiPluginApi
```typescript
type TuiPluginApi = {
  theme: { current: { text: unknown; textMuted: unknown } };
  event: { on: (type: string, handler: (event: any) => void) => () => void };
  slots: {
    register: (plugin: {
      order?: number;
      slots: Record<string, (ctx: any, props: any) => JSX.Element | null>;
    }) => string;
  };
  kv: {
    get: <Value = unknown>(key: string, fallback?: Value) => Value;
    set: (key: string, value: unknown) => void;
  };
  state: {
    session: {
      messages: (sessionID: string) => ReadonlyArray<any>;
    };
  };
};
```

### TuiPluginModule
```typescript
type TuiPluginModule = {
  id?: string;
  tui: TuiPlugin;
  server?: never;
};
```

### JSX 组件
```typescript
// @opentui/solid 提供的组件
<box>, <text>, <b>, <span>, <scrollbox>
// solid-js 提供的响应式
createSignal, createEffect, onCleanup, Show
```

### 参考实现
opencode-quota 的 SidebarContentView 组件模式：
1. 用 `createSignal` 管理折叠状态
2. 用 `api.kv.get/set` 持久化折叠状态
3. 点击标题栏切换折叠
4. 折叠时显示 ▶，展开时显示 ▼
5. 监听 `message.updated` 事件刷新数据
6. 用 `api.theme.current.text` / `textMuted` 设置颜色

## 面板内容设计

### 折叠状态（一行）
```
▶ Token Monitor  ▲ $0.42 (42 credits)
```

### 展开状态
```
▼ Token Monitor
  Model          In      Out     Cost
  Claude Sonnet  50.0K   5.0K    $0.28
  GPT-5 mini     12.0K   1.2K    $0.03
  ─────────────────────────────────
  Total: 62.0K   6.2K    $0.42
  Credits: 42 / 1,500 (Pro) 2.8%
```

## 事件监听
- `message.updated` — 每次消息更新时刷新 token 数据
- `session.updated` — 会话切换时刷新
- `tui.session.select` — 选择新会话时刷新

## 文件结构
- `src/tui.tsx` — TUI 组件和插件入口
- `src/types/tui-runtime-shims.d.ts` — 类型声明（从 opencode-quota 复制）
- `src/lib/tui-panel-state.ts` — 面板状态管理
- `src/lib/tui-token-loader.ts` — 从 opencode.db 加载 token 数据

## order
使用 order=160，紧挨着 opencode-quota (order=150) 下面
