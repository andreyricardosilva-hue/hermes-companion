import AsyncStorage from '@react-native-async-storage/async-storage';
import { fetch as streamingFetch } from 'expo/fetch';
import * as SecureStore from 'expo-secure-store';
import React from 'react';

import { parseSSEBuffer } from '@/lib/sse';

// Cliente do Hermes via PROTOCOLO OFICIAL (API server OpenAI-compatível, :8642).
// O transporte é um túnel HTTPS levantado pelo instalador no lado do cliente —
// nada de WebRTC/signaling. A conexão é stateless (HTTP); "status" é um probe.

export interface HermesProfile {
  id: string;
  name: string;
  /** Origem do túnel → API server (:8642). Ex: https://x.trycloudflare.com */
  baseUrl: string;
  /** Chave no SecureStore que guarda a API_SERVER_KEY. */
  tokenKey: string;
  /** Origem opcional do túnel → dashboard (:9119), habilita a aba Arquivos. */
  dashboardUrl?: string;
  /** Chave no SecureStore que guarda o HERMES_DASHBOARD_SESSION_TOKEN (se dashboardUrl estiver presente). */
  dashboardTokenKey?: string;
  /** Fingerprint do cert pra pinning (fase 2 / M6). */
  fingerprint?: string;
}

export type ConnectionStatus = 'idle' | 'connecting' | 'connected' | 'error';

export interface ChatStreamEvent {
  /** Nome do evento: assistant.delta | tool.started | tool.completed | run.completed | ... */
  type: string;
  /** Payload JSON parseado (ou string crua se não for JSON). */
  data: any;
  /** Linha "data:" crua, pra debug/fallback. */
  raw: string;
}

export interface StreamHandlers {
  onEvent: (ev: ChatStreamEvent) => void;
  onDone?: () => void;
  onError?: (e: Error) => void;
}

const PROFILES_KEY = '@hermes_profiles';
const ACTIVE_PROFILE_KEY = '@hermes_active_profile_id';

// ───────────────────────────── store global ─────────────────────────────
// Compartilhado entre todas as telas (o hook é montado em várias). Substitui o
// "listener único" do código antigo (que só atualizava a última tela montada).

let gProfiles: HermesProfile[] = [];
let gActiveId: string | null = null;
let gStatus: ConnectionStatus = 'idle';
let gLastError: string | null = null;
let loadPromise: Promise<void> | null = null;
const listeners = new Set<() => void>();

// Snapshot imutável pro useSyncExternalStore. Ler variáveis module-level direto
// no render do hook quebra com o React Compiler (experiments.reactCompiler) —
// ele memoiza e não re-renderiza quando elas mudam. useSyncExternalStore é a
// forma correta/compiler-safe de assinar um store externo.
type HermesSnapshot = {
  profiles: HermesProfile[];
  activeProfile: HermesProfile | null;
  connectionStatus: ConnectionStatus;
  lastError: string | null;
};
let gSnapshot: HermesSnapshot = {
  profiles: gProfiles,
  activeProfile: null,
  connectionStatus: gStatus,
  lastError: gLastError,
};
function recompute() {
  gSnapshot = {
    profiles: gProfiles,
    activeProfile: getActive(),
    connectionStatus: gStatus,
    lastError: gLastError,
  };
}
function emit() {
  recompute();
  listeners.forEach((l) => l());
}
function subscribe(cb: () => void) {
  listeners.add(cb);
  return () => {
    listeners.delete(cb);
  };
}
function getSnapshot() {
  return gSnapshot;
}

function setStatus(s: ConnectionStatus) {
  gStatus = s;
  emit();
}

function getActive(): HermesProfile | null {
  return gProfiles.find((p) => p.id === gActiveId) ?? null;
}

function ensureLoaded(): Promise<void> {
  if (!loadPromise) loadPromise = doLoad();
  return loadPromise;
}

async function doLoad() {
  try {
    const stored = await AsyncStorage.getItem(PROFILES_KEY);
    gProfiles = stored ? JSON.parse(stored) : [];
    const storedActive = await AsyncStorage.getItem(ACTIVE_PROFILE_KEY);
    gActiveId = storedActive || gProfiles[0]?.id || null;
    emit();
    const active = getActive();
    if (active) probe(active);
  } catch (e) {
    console.error('[HermesClient] Falha ao carregar perfis', e);
  }
}

// ───────────────────────────── conexão (probe) ─────────────────────────────

async function probe(profile: HermesProfile) {
  if (gStatus === 'connecting') return;
  gLastError = null;
  setStatus('connecting');
  try {
    const token = await SecureStore.getItemAsync(profile.tokenKey);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 12000);
    let resp: Response;
    try {
      resp = await fetch(`${profile.baseUrl}/health`, {
        method: 'GET',
        headers: token ? { Authorization: `Bearer ${token}` } : {},
        signal: controller.signal,
      });
    } finally {
      clearTimeout(timer);
    }
    if (resp.ok) {
      gLastError = null;
      setStatus('connected');
    } else {
      gLastError = `HTTP ${resp.status} em ${profile.baseUrl}/health`;
      setStatus('error');
    }
  } catch (e: any) {
    gLastError = `${e?.name === 'AbortError' ? 'Timeout (12s)' : 'Falha de rede'}: ${e?.message || e}`;
    setStatus('error');
  }
}

// ───────────────────────────── requisições ─────────────────────────────

async function request(
  method: string,
  path: string,
  headers: Record<string, string> = {},
  body?: any,
): Promise<any> {
  const active = getActive();
  if (!active) throw new Error('Nenhuma instância Hermes configurada');

  const token = await SecureStore.getItemAsync(active.tokenKey);
  const h: Record<string, string> = { ...headers };
  if (token) h['Authorization'] = `Bearer ${token}`;
  if (body !== undefined && !h['Content-Type']) h['Content-Type'] = 'application/json';

  const resp = await fetch(`${active.baseUrl}${path}`, {
    method,
    headers: h,
    body: body !== undefined ? (typeof body === 'string' ? body : JSON.stringify(body)) : undefined,
  });

  const text = await resp.text();
  let data: any;
  try {
    data = JSON.parse(text);
  } catch {
    data = text;
  }

  if (!resp.ok) {
    const detail = data && typeof data === 'object' ? data.detail || data.error || data.message : null;
    throw new Error(typeof detail === 'string' ? detail : `Erro HTTP ${resp.status}`);
  }
  return data;
}

/**
 * Chat com streaming SSE. Tenta o streaming real (expo/fetch); se o body não for
 * legível em stream, degrada pra uma resposta única. Emite eventos genéricos pra
 * a tela decidir (assistant.delta, tool.*, run.completed...).
 */
async function streamChat(
  sessionId: string,
  message: string,
  handlers: StreamHandlers,
  signal?: AbortSignal,
): Promise<void> {
  const active = getActive();
  if (!active) {
    handlers.onError?.(new Error('Nenhuma instância Hermes configurada'));
    return;
  }
  const token = await SecureStore.getItemAsync(active.tokenKey);

  try {
    const resp = await streamingFetch(`${active.baseUrl}/api/sessions/${sessionId}/chat/stream`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'text/event-stream',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify({ message }),
      signal,
    });

    if (!resp.ok) {
      const t = await resp.text().catch(() => '');
      throw new Error(`Erro HTTP ${resp.status}${t ? `: ${t}` : ''}`);
    }

    const reader = resp.body?.getReader?.();
    if (!reader) {
      // Sem streaming disponível → emite a resposta inteira como um delta.
      const full = await resp.text();
      handlers.onEvent({ type: 'assistant.delta', data: full, raw: full });
      handlers.onDone?.();
      return;
    }

    const decoder = new TextDecoder();
    let buffer = '';
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const { events, rest } = parseSSEBuffer(buffer);
      buffer = rest;
      for (const ev of events) {
        if (ev.data === '[DONE]') {
          handlers.onDone?.();
          return;
        }
        let parsed: any = ev.data;
        try {
          parsed = JSON.parse(ev.data);
        } catch {
          /* mantém string crua */
        }
        const type =
          ev.event ||
          (parsed && typeof parsed === 'object' && typeof parsed.type === 'string' ? parsed.type : 'message');
        handlers.onEvent({ type, data: parsed, raw: ev.data });
      }
    }
    handlers.onDone?.();
  } catch (e: any) {
    if (e?.name === 'AbortError') {
      handlers.onDone?.();
      return;
    }
    handlers.onError?.(e instanceof Error ? e : new Error(String(e)));
  }
}

export type ApprovalChoice = 'once' | 'session' | 'always' | 'deny';

export interface RunHandlers extends StreamHandlers {
  /** Chamado com o run_id assim que o run é criado (pra aprovar/parar). */
  onRun?: (runId: string) => void;
}

/**
 * Chat AVANÇADO via /v1/runs — além do texto, traz tool progress e
 * approval.request (autorização estilo Claude: once/session/always/deny).
 * Cria o run e consome o SSE de eventos. O approval é respondido em paralelo
 * via respondApproval(); o mesmo SSE continua emitindo eventos depois.
 */
async function runChat(
  sessionId: string,
  message: string,
  handlers: RunHandlers,
  signal?: AbortSignal,
): Promise<void> {
  const active = getActive();
  if (!active) {
    handlers.onError?.(new Error('Nenhuma instância Hermes configurada'));
    return;
  }
  const token = await SecureStore.getItemAsync(active.tokenKey);
  const authH: Record<string, string> = token ? { Authorization: `Bearer ${token}` } : {};

  try {
    // 1. cria o run
    const createResp = await fetch(`${active.baseUrl}/v1/runs`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...authH },
      body: JSON.stringify({ input: message, session_id: sessionId }),
      signal,
    });
    if (!createResp.ok) {
      const t = await createResp.text().catch(() => '');
      throw new Error(`Erro HTTP ${createResp.status}${t ? `: ${t}` : ''}`);
    }
    const created = await createResp.json().catch(() => ({}));
    const runId = created.run_id || created.id || created.run?.id;
    if (!runId) throw new Error('run_id ausente na resposta de /v1/runs');
    handlers.onRun?.(runId);

    // 2. consome o SSE de eventos do run
    const evResp = await streamingFetch(`${active.baseUrl}/v1/runs/${runId}/events`, {
      method: 'GET',
      headers: { Accept: 'text/event-stream', ...authH },
      signal,
    });
    if (!evResp.ok) {
      const t = await evResp.text().catch(() => '');
      throw new Error(`Erro HTTP ${evResp.status}${t ? `: ${t}` : ''}`);
    }
    const reader = evResp.body?.getReader();
    if (!reader) {
      handlers.onDone?.();
      return;
    }
    const decoder = new TextDecoder();
    let buffer = '';
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const { events, rest } = parseSSEBuffer(buffer);
      buffer = rest;
      for (const ev of events) {
        let parsed: any = ev.data;
        try {
          parsed = JSON.parse(ev.data);
        } catch {
          /* mantém string crua */
        }
        const type =
          ev.event ||
          (parsed && typeof parsed === 'object' && typeof parsed.event === 'string' ? parsed.event : 'message');
        handlers.onEvent({ type, data: parsed, raw: ev.data });
        if (type === 'done' || type === 'run.completed' || type === 'run.failed') {
          handlers.onDone?.();
          return;
        }
      }
    }
    handlers.onDone?.();
  } catch (e: any) {
    if (e?.name === 'AbortError') {
      handlers.onDone?.();
      return;
    }
    handlers.onError?.(e instanceof Error ? e : new Error(String(e)));
  }
}

/** Resolve uma autorização pendente do run. */
async function respondApproval(runId: string, choice: ApprovalChoice): Promise<void> {
  await request('POST', `/v1/runs/${runId}/approval`, {}, { choice });
}

/** Interrompe um run em andamento. */
async function stopRun(runId: string): Promise<void> {
  await request('POST', `/v1/runs/${runId}/stop`, {}, {});
}

// ───────────────────────────── perfis (mutações) ─────────────────────────────

async function persistProfiles() {
  await AsyncStorage.setItem(PROFILES_KEY, JSON.stringify(gProfiles));
}

async function saveProfile(
  profile: Omit<HermesProfile, 'tokenKey' | 'dashboardTokenKey'>,
  token: string,
  dashboardToken?: string,
) {
  await ensureLoaded();
  const tokenKey = `token_${profile.id}`;
  if (token) await SecureStore.setItemAsync(tokenKey, token);

  let dashboardTokenKey: string | undefined;
  if (profile.dashboardUrl && dashboardToken) {
    dashboardTokenKey = `dashtoken_${profile.id}`;
    await SecureStore.setItemAsync(dashboardTokenKey, dashboardToken);
  }

  const full: HermesProfile = { ...profile, tokenKey, ...(dashboardTokenKey ? { dashboardTokenKey } : {}) };
  gProfiles = gProfiles.filter((p) => p.id !== profile.id).concat(full);
  gActiveId = full.id;
  await persistProfiles();
  await AsyncStorage.setItem(ACTIVE_PROFILE_KEY, full.id);
  emit();
  probe(full);
}

/**
 * Cria e salva um perfil a partir de um payload de pareamento (QR / deep link).
 * Reusado pela tela de scan e pelo handler de deep link do SO.
 */
export async function pairProfile(payload: {
  baseUrl: string;
  key: string;
  name?: string;
  fingerprint?: string;
  dashUrl?: string;
  dashToken?: string;
}): Promise<void> {
  await ensureLoaded();
  const baseUrl = payload.baseUrl.replace(/\/+$/, '');
  const dashboardUrl = payload.dashUrl?.replace(/\/+$/, '');
  const profile: Omit<HermesProfile, 'tokenKey' | 'dashboardTokenKey'> = {
    id: newProfileId(),
    name: payload.name?.trim() || baseUrl.replace(/^https?:\/\//, '').replace(/\/.*$/, ''),
    baseUrl,
    ...(payload.fingerprint ? { fingerprint: payload.fingerprint } : {}),
    ...(dashboardUrl ? { dashboardUrl } : {}),
  };
  await saveProfile(profile, payload.key, payload.dashToken);
}

async function selectProfile(id: string) {
  await ensureLoaded();
  const p = gProfiles.find((x) => x.id === id);
  if (!p) return;
  gActiveId = id;
  await AsyncStorage.setItem(ACTIVE_PROFILE_KEY, id);
  setStatus('idle');
  emit();
  probe(p);
}

async function removeProfile(id: string) {
  await ensureLoaded();
  const p = gProfiles.find((x) => x.id === id);
  if (p) {
    try {
      await SecureStore.deleteItemAsync(p.tokenKey);
      if (p.dashboardTokenKey) await SecureStore.deleteItemAsync(p.dashboardTokenKey);
    } catch {
      /* ignora */
    }
  }
  gProfiles = gProfiles.filter((x) => x.id !== id);
  await persistProfiles();
  if (gActiveId === id) {
    gActiveId = gProfiles[0]?.id ?? null;
    await AsyncStorage.setItem(ACTIVE_PROFILE_KEY, gActiveId ?? '');
    setStatus('idle');
  }
  emit();
  const next = getActive();
  if (next) probe(next);
}

function disconnect() {
  // Conexão é stateless; "desconectar" apenas reseta o status visual.
  setStatus('idle');
}

/** Gera um id curto pra novos perfis. */
export function newProfileId(): string {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
}

// ───────────────────────────── hook ─────────────────────────────

export function useHermesClient() {
  const snap = React.useSyncExternalStore(subscribe, getSnapshot, getSnapshot);

  React.useEffect(() => {
    ensureLoaded();
  }, []);

  return {
    profiles: snap.profiles,
    activeProfile: snap.activeProfile,
    connectionStatus: snap.connectionStatus,
    lastError: snap.lastError,
    saveProfile,
    selectProfile,
    removeProfile,
    disconnect,
    request,
    streamChat,
    runChat,
    respondApproval,
    stopRun,
    reconnect: () => {
      const a = getActive();
      if (a) probe(a);
    },
  };
}
