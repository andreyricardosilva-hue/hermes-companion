// Pareamento por QR / deep link.
//
// O instalador (lado do cliente) liga o API server do Hermes, sobe um túnel e
// mostra um QR contendo este deep link. O app escaneia (ou o SO abre via deep
// link) e extrai {baseUrl, key}. Sem login, sem servidor nosso: a chave É a auth.
//
// Formato: hermes-agent://pair?v=1&u=<urlenc(baseUrl)>&k=<urlenc(key)>&d=<urlenc(dashUrl)?>&dk=<urlenc(dashToken)?>&fp=<sha256?>&n=<urlenc(name)?>
// Usa percent-encoding (sempre disponível em RN e Node) em vez de base64 — sem
// dependência de btoa/atob.
//
// d/dk (dashboard) habilitam a aba Arquivos: origem do dashboard do Hermes
// (:9119) + o HERMES_DASHBOARD_SESSION_TOKEN gerado pelo instalador pra essa
// sessão. Campos opcionais — QR de instalador antigo (sem d/dk) segue parenado
// normalmente, só a aba Arquivos fica indisponível.

export const PAIR_SCHEME = 'hermes-agent';
export const PAIR_HOST = 'pair';

export interface PairPayload {
  /** Origem do túnel → API server (:8642). Ex: https://x.trycloudflare.com */
  baseUrl: string;
  /** API_SERVER_KEY (segredo). */
  key: string;
  /** Origem opcional do dashboard (:9119) pra Arquivos. */
  dashUrl?: string;
  /** HERMES_DASHBOARD_SESSION_TOKEN (segredo) — exigido em toda rota /api/* do dashboard. */
  dashToken?: string;
  /** Fingerprint do cert pra pinning (fase 2 / M6). */
  fingerprint?: string;
  /** Nome sugerido pro perfil. */
  name?: string;
}

/** Monta o deep link de pareamento. */
export function encodePairLink(p: PairPayload): string {
  const parts = [
    'v=1',
    `u=${encodeURIComponent(p.baseUrl)}`,
    `k=${encodeURIComponent(p.key)}`,
  ];
  if (p.dashUrl) parts.push(`d=${encodeURIComponent(p.dashUrl)}`);
  if (p.dashToken) parts.push(`dk=${encodeURIComponent(p.dashToken)}`);
  if (p.fingerprint) parts.push(`fp=${encodeURIComponent(p.fingerprint)}`);
  if (p.name) parts.push(`n=${encodeURIComponent(p.name)}`);
  return `${PAIR_SCHEME}://${PAIR_HOST}?${parts.join('&')}`;
}

/**
 * Decodifica o conteúdo de um QR. Aceita:
 *  - o deep link completo (`hermes-agent://pair?...`)
 *  - apenas a query string (`u=...&k=...`)
 *  - um JSON cru (`{"baseUrl":...,"key":...}`) — tolerância extra
 * Retorna null se faltar baseUrl ou key.
 */
export function decodePairLink(input: string): PairPayload | null {
  if (!input) return null;
  const raw = input.trim();

  // Tolerância: QR com JSON puro.
  if (raw.startsWith('{')) {
    try {
      const obj = JSON.parse(raw);
      const baseUrl = obj.baseUrl ?? obj.u ?? obj.url;
      const key = obj.key ?? obj.k ?? obj.token;
      if (!baseUrl || !key) return null;
      return {
        baseUrl: String(baseUrl),
        key: String(key),
        dashUrl: obj.dashUrl ?? obj.d,
        dashToken: obj.dashToken ?? obj.dk,
        fingerprint: obj.fingerprint ?? obj.fp,
        name: obj.name ?? obj.n,
      };
    } catch {
      return null;
    }
  }

  // Pega tudo após o primeiro "?". Se não houver "?", trata a string toda como query.
  const qIdx = raw.indexOf('?');
  const query = qIdx === -1 ? raw : raw.slice(qIdx + 1);

  const map: Record<string, string> = {};
  for (const pair of query.split('&')) {
    if (!pair) continue;
    const eq = pair.indexOf('=');
    const k = eq === -1 ? pair : pair.slice(0, eq);
    const v = eq === -1 ? '' : pair.slice(eq + 1);
    try {
      map[k] = decodeURIComponent(v);
    } catch {
      map[k] = v;
    }
  }

  if (!map.u || !map.k) return null;
  return {
    baseUrl: map.u,
    key: map.k,
    dashUrl: map.d || undefined,
    dashToken: map.dk || undefined,
    fingerprint: map.fp || undefined,
    name: map.n || undefined,
  };
}

/** True se a string parece um deep link de pareamento (pra filtrar deep links do SO). */
export function isPairLink(url: string): boolean {
  return typeof url === 'string' && url.includes(`${PAIR_SCHEME}://${PAIR_HOST}`);
}
