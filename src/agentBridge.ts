import type { WireframeHostApi } from './host';

export type AgentBridgeState = 'off' | 'connecting' | 'connected' | 'disconnected' | 'busy' | 'unauthorized';

export interface AgentBridgeStatus {
  state: AgentBridgeState;
  message: string;
}

export interface AgentBridgeConfig {
  url?: string;
  key?: string;
}

declare global {
  interface Window {
    wireframeAgentBridgeConfig?: AgentBridgeConfig;
    lofiAgentBridgeConfig?: AgentBridgeConfig;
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
  implementationHandoff: 'preparing implementation handoff',
  intentNotes: 'reading intent notes',
  pendingIntentNotes: 'reading pending intent notes'
};

export type AgentBridgeEventSender = (event: string, payload: Record<string, unknown>) => boolean;

interface ConnectAgentBridgeOptions {
  getApi: () => WireframeHostApi;
  onStatus: (status: AgentBridgeStatus) => void;
  onActivity: (activity: string) => void;
  onEventChannel?: (sender: AgentBridgeEventSender | null) => void;
}

const textEncoder = new TextEncoder();

function randomNonce(): string {
  const bytes = new Uint8Array(24);
  window.crypto.getRandomValues(bytes);
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return window.btoa(binary).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/g, '');
}

function hexEncode(buffer: ArrayBuffer): string {
  return Array.from(new Uint8Array(buffer), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

async function hmacSha256Hex(secret: string, message: string): Promise<string> {
  const key = await window.crypto.subtle.importKey(
    'raw',
    textEncoder.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  return hexEncode(await window.crypto.subtle.sign('HMAC', key, textEncoder.encode(message)));
}

function serverProofInput(clientNonce: string, serverNonce: string): string {
  return `wireframe-canvas-server/v2\n${clientNonce}\n${serverNonce}`;
}

function clientProofInput(serverNonce: string, clientNonce: string): string {
  return `wireframe-canvas-client/v2\n${serverNonce}\n${clientNonce}`;
}

function validNonce(value: unknown): value is string {
  return typeof value === 'string' && /^[A-Za-z0-9_-]{24,128}$/.test(value);
}

export function connectAgentBridge({ getApi, onStatus, onActivity, onEventChannel }: ConnectAgentBridgeOptions): () => void {
  const config = window.wireframeAgentBridgeConfig ?? window.lofiAgentBridgeConfig;
  const bridgeUrl = config?.url;
  const accessKey = config?.key;
  if (!bridgeUrl) {
    onStatus({ state: 'off', message: 'Agent bridge off' });
    return () => {};
  }
  if (!accessKey) {
    onStatus({ state: 'unauthorized', message: 'Agent bridge key missing; reload from the keyed canvas URL' });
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
    let current: WebSocket;
    try {
      current = new WebSocket(bridgeUrl);
      socket = current;
    } catch {
      onStatus({ state: 'disconnected', message: 'Agent bridge unavailable' });
      return;
    }

    let authenticated = false;
    let authenticationFailed = false;
    let clientNonce = '';
    let serverNonce = '';
    const authenticationTimer = window.setTimeout(() => {
      if (!authenticated) {
        authenticationFailed = true;
        onStatus({ state: 'unauthorized', message: 'Agent bridge authentication timed out' });
        current.close();
      }
    }, 7500);

    const failAuthentication = (message: string): void => {
      authenticationFailed = true;
      window.clearTimeout(authenticationTimer);
      onStatus({ state: 'unauthorized', message });
      current.close();
    };

    const finishAuthentication = async (proof: unknown): Promise<void> => {
      try {
        if (!clientNonce || !serverNonce) throw new Error('missing authentication nonce');
        const expectedServerProof = await hmacSha256Hex(accessKey, serverProofInput(clientNonce, serverNonce));
        if (proof !== expectedServerProof) throw new Error('server key proof mismatch');
        const proofOfKey = await hmacSha256Hex(accessKey, clientProofInput(serverNonce, clientNonce));
        if (closed || current.readyState !== WebSocket.OPEN || socket !== current) return;
        authenticated = true;
        window.clearTimeout(authenticationTimer);
        current.send(JSON.stringify({
          type: 'ready',
          format: 'wireframe-canvas-bridge/v2',
          api: 'wireframe-host-api/v1',
          proof: proofOfKey
        }));
        onStatus({ state: 'connected', message: 'Agent bridge connected' });
        onEventChannel?.(sendEvent);
      } catch {
        failAuthentication('Agent bridge authentication failed; reload from the keyed canvas URL');
      }
    };

    current.onmessage = (event) => {
      if (typeof event.data !== 'string') return;
      let message: {
        type?: unknown;
        format?: unknown;
        nonce?: unknown;
        proof?: unknown;
        id?: unknown;
        method?: unknown;
        args?: unknown;
      };
      try {
        message = JSON.parse(event.data);
      } catch {
        return;
      }

      if (!authenticated) {
        if (message.type === 'hello' && message.format === 'wireframe-agent-space/v2' && validNonce(message.nonce) && !serverNonce) {
          serverNonce = message.nonce;
          clientNonce = randomNonce();
          current.send(JSON.stringify({
            type: 'client-hello',
            format: 'wireframe-canvas-bridge/v2',
            api: 'wireframe-host-api/v1',
            nonce: clientNonce
          }));
          return;
        }
        if (message.type === 'server-auth' && message.format === 'wireframe-canvas-bridge/v2' && serverNonce) {
          void finishAuthentication(message.proof);
          return;
        }
        // A fake or stale server receives no key material and cannot make the
        // canvas execute invokes before both proof directions have succeeded.
        return;
      }

      if (message.type === 'invoke') void handleInvoke(message);
    };

    current.onclose = (event) => {
      window.clearTimeout(authenticationTimer);
      if (socket === current) socket = null;
      onEventChannel?.(null);
      if (closed || authenticationFailed) return;
      if (event.code === 4009) {
        onStatus({ state: 'busy', message: 'Another canvas is using this agent bridge' });
        return;
      }
      if (event.code === 4003 || event.code === 4001 || event.code === 4008) {
        onStatus({ state: 'unauthorized', message: 'Agent bridge authentication expired; reload from the keyed canvas URL' });
        return;
      }
      onStatus({ state: 'disconnected', message: 'Agent bridge disconnected; retrying' });
      reconnectTimer = window.setTimeout(connect, 1500);
    };

    current.onerror = () => {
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
