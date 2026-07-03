import * as SecureStore from 'expo-secure-store';
import React from 'react';

import { useHermesClient } from '@/hooks/use-hermes-client';

// Cliente do dashboard do Hermes (:9119) — usado SÓ pela aba Arquivos.
// Rotas /api/fs/* exigem HERMES_DASHBOARD_SESSION_TOKEN (Bearer) mesmo com o
// dashboard em loopback local (ver install.sh/install.ps1 do instalador: o
// token é gerado por instalação e nunca sai da máquina do usuário, só viaja
// dentro do payload do QR de pareamento). Sem dashboardUrl no perfil ativo,
// a aba fica "em breve" (perfil pareado antes dessa versão, ou --no-files).

export interface FsEntry {
  name: string;
  path: string;
  isDirectory: boolean;
}

export interface FsListResult {
  entries: FsEntry[];
  error?: string;
}

export interface FsReadTextResult {
  binary: boolean;
  byteSize: number;
  language: string;
  mimeType: string;
  path: string;
  text: string;
  truncated: boolean;
}

export interface FsDefaultCwdResult {
  cwd: string;
  branch: string | null;
}

export class HermesFilesError extends Error {
  constructor(
    message: string,
    public status?: number,
  ) {
    super(message);
  }
}

export function useHermesFiles() {
  const { activeProfile } = useHermesClient();
  const dashboardUrl = activeProfile?.dashboardUrl;
  const dashboardTokenKey = activeProfile?.dashboardTokenKey;
  const available = Boolean(dashboardUrl && dashboardTokenKey);

  const request = React.useCallback(
    async (method: string, path: string, body?: unknown): Promise<any> => {
      if (!dashboardUrl || !dashboardTokenKey) {
        throw new HermesFilesError('Aba Arquivos indisponivel neste perfil (reescaneie o QR do instalador).');
      }
      const token = await SecureStore.getItemAsync(dashboardTokenKey);
      const resp = await fetch(`${dashboardUrl}${path}`, {
        method,
        headers: {
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
          ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
        },
        body: body !== undefined ? JSON.stringify(body) : undefined,
      });
      const text = await resp.text();
      let data: any;
      try {
        data = JSON.parse(text);
      } catch {
        data = text;
      }
      if (!resp.ok) {
        const detail = data && typeof data === 'object' ? data.detail || data.error : null;
        throw new HermesFilesError(typeof detail === 'string' ? detail : `Erro HTTP ${resp.status}`, resp.status);
      }
      return data;
    },
    [dashboardUrl, dashboardTokenKey],
  );

  const listDir = React.useCallback(
    (path: string): Promise<FsListResult> => request('GET', `/api/fs/list?path=${encodeURIComponent(path)}`),
    [request],
  );

  const readText = React.useCallback(
    (path: string): Promise<FsReadTextResult> =>
      request('GET', `/api/fs/read-text?path=${encodeURIComponent(path)}`),
    [request],
  );

  const writeText = React.useCallback(
    (path: string, content: string): Promise<{ ok: boolean; path: string; byteSize: number }> =>
      request('POST', '/api/fs/write-text', { path, content }),
    [request],
  );

  const readDataUrl = React.useCallback(
    (path: string): Promise<{ dataUrl: string }> =>
      request('GET', `/api/fs/read-data-url?path=${encodeURIComponent(path)}`),
    [request],
  );

  const getDefaultCwd = React.useCallback((): Promise<FsDefaultCwdResult> => request('GET', '/api/fs/default-cwd'), [
    request,
  ]);

  return { available, listDir, readText, writeText, readDataUrl, getDefaultCwd };
}
