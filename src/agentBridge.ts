import type { LofiHostApi } from './host';

export type AgentBridgeState = 'off' | 'connecting' | 'connected' | 'disconnected' | 'busy' | 'unauthorized';

export interface AgentBridgeStatus {
  state: AgentBridgeState;
  message: string;
}

export interface AgentBridgeConfig {
  url?: string;
}

declare global {
  interface Window {
    lofiAgentBridgeConfig?: AgentBridgeConfig;
    wireframeAgentBridgeConfig?: AgentBridgeConfig;
  }
}

const ALLOWED_METHODS = new Set([
  'summary',
  'scene',
  'sceneWf',
  'sceneDiff',
  'selection',
  'viewport',
  'packet',
  'generate',
  'importWebsite',
  'importScene',
  'importWf',
  'replaceWf',
  'refine',
  'stagePatch',
  'cancelPreview',
  'previousVersion',
  'nextVersion',
  'compare',
  'revert',
  'approve',
  'implementationHandoff',
  'intentNotes',
  'pendingIntentNotes'
]);

const ACTIVITY_LABELS: Record<string, string> = {
  summary: 'reading summary',
  scene: 'reading scene',
  sceneWf: 'reading .wf scene',
  sceneDiff: 'reading scene diff',
  selection: 'reading selection',
  viewport: 'reading viewport',
  packet: 'reading agent packet',
  generate: 'generating artifact',
  importWebsite: 'importing website',
  importScene: 'importing scene',
  importWf: 'importing .wf scene',
  replaceWf: 'staging edited .wf scene',
  refine: 'building refinement preview',
  stagePatch: 'staging patch preview',
  cancelPreview: 'discarding preview',
  previousVersion: 'opening previous version',
  nextVersion: 'opening next version',
  compare: 'changing compare view',
  revert: 'reverting version',
  approve: 'approving artifact',
  implementationHandoff: 'preparing implementation handoff',
  intentNotes: 'reading intent notes',
  pendingIntentNotes: 'reading pending intent notes'
};

export type AgentBridgeEventSender = (event: string, payload: Record<string, unknown>) => boolean;

interface ConnectAgentBridgeOptions {
  getApi: () => LofiHostApi;
  onStatus: (status: AgentBridgeStatus) => void;
  onActivity: (activity: string) => void;
  onEventChannel?: (sender: AgentBridgeEventSender | null) => void;
}

export function connectAgentBridge({ getApi, onStatus, onActivity, onEventChannel }: ConnectAgentBridgeOptions): () => void {
  const config = window.lofiAgentBridgeConfig ?? window.wireframeAgentBridgeConfig;
  const bridgeUrl = config?.url;
  if (!bridgeUrl) {
    onStatus({ state: 'off', message: 'Agent bridge off' });
    return () => {};
  }

  let closed = false;
  let socket: WebSocket | null = null;
  let reconnectTimer: number | undefined;

  const send = (value: unknown): boolean => {
    if (socket?.readyState !== WebSocket.OPEN) return false;
    socket.send(JSON.stringify(value));
    return true;
  };

  const sendEvent: AgentBridgeEventSender = (event, payload) => send({ type: 'event', event, payload });

  const handleInvoke = async (message: { id?: unknown; method?: unknown; args?: unknown }): Promise<void> => {
    const id = typeof message.id === 'string' ? message.id : '';
    const method = typeof message.method === 'string' ? message.method : '';
    const args = Array.isArray(message.args) ? message.args : [];
    if (!id || !method) return;

    onActivity(ACTIVITY_LABELS[method] ?? `running ${method}`);
    try {
      if (!ALLOWED_METHODS.has(method)) {
        throw new Error(`${method} is not available over the agent bridge; review and confirm previews in the canvas`);
      }
      const api = getApi();
      const fn = (api as unknown as Record<string, unknown>)[method];
      if (typeof fn !== 'function') throw new Error(`host method ${method} is not available`);
      const value = await (fn as (...input: unknown[]) => unknown)(...args);
      send({ type: 'result', id, ok: true, value });
    } catch (error) {
      send({ type: 'result', id, ok: false, error: error instanceof Error ? error.message : String(error) });
    } finally {
      onActivity('');
    }
  };

  const connect = (): void => {
    if (closed) return;
    onStatus({ state: 'connecting', message: 'Connecting agent bridge' });
    try {
      socket = new WebSocket(bridgeUrl);
    } catch {
      onStatus({ state: 'disconnected', message: 'Agent bridge unavailable' });
      return;
    }

    socket.onopen = () => {
      onStatus({ state: 'connected', message: 'Agent bridge connected' });
      send({ type: 'ready', format: 'lofi-canvas-bridge/v1', api: 'lofi-host-api/v1' });
      onEventChannel?.(sendEvent);
    };

    socket.onmessage = (event) => {
      if (typeof event.data !== 'string') return;
      let message: { type?: unknown; id?: unknown; method?: unknown; args?: unknown };
      try {
        message = JSON.parse(event.data);
      } catch {
        return;
      }
      if (message.type === 'invoke') void handleInvoke(message);
    };

    socket.onclose = (event) => {
      socket = null;
      if (closed) return;
      if (event.code === 4009) {
        onStatus({ state: 'busy', message: 'Another canvas is using this agent bridge' });
        return;
      }
      if (event.code === 4008) {
        onStatus({ state: 'unauthorized', message: 'Agent bridge token expired; reload from the bridge URL' });
        return;
      }
      onStatus({ state: 'disconnected', message: 'Agent bridge disconnected; retrying' });
      reconnectTimer = window.setTimeout(connect, 1500);
    };

    socket.onerror = () => {
      if (!closed) onStatus({ state: 'disconnected', message: 'Agent bridge connection error' });
    };
  };

  connect();

  return () => {
    closed = true;
    onEventChannel?.(null);
    if (reconnectTimer !== undefined) window.clearTimeout(reconnectTimer);
    socket?.close();
    socket = null;
  };
}
