// Parser de Server-Sent Events (SSE) tolerante a frames parciais.
//
// O streaming do Hermes (POST /api/sessions/{id}/chat/stream e /v1/runs/{id}/events)
// chega em pedaços arbitrários pela rede. Este parser acumula um buffer e extrai
// apenas os eventos COMPLETOS (terminados em linha em branco), devolvendo o resto
// não-consumido pra ser concatenado com o próximo chunk.

export interface SSEEvent {
  /** Campo "event:" (nome do evento). Pode ser indefinido (evento default "message"). */
  event?: string;
  /** Campos "data:" concatenados por \n (spec SSE). */
  data: string;
  /** Campo "id:" se presente. */
  id?: string;
}

/**
 * Extrai eventos completos de um buffer acumulado.
 * @returns `events` prontos + `rest` (frame incompleto a reusar no próximo chunk).
 */
export function parseSSEBuffer(buffer: string): { events: SSEEvent[]; rest: string } {
  const events: SSEEvent[] = [];
  // Normaliza CRLF/CR pra LF antes de separar por linha em branco.
  const normalized = buffer.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  const parts = normalized.split('\n\n');
  // O último pedaço pode ser um frame ainda incompleto → vira o "rest".
  const rest = parts.pop() ?? '';
  for (const part of parts) {
    const ev = parseSSEChunk(part);
    if (ev) events.push(ev);
  }
  return { events, rest };
}

/** Parseia um único frame SSE (já delimitado) em {event, data, id}. */
export function parseSSEChunk(chunk: string): SSEEvent | null {
  if (!chunk.trim()) return null;
  let event: string | undefined;
  let id: string | undefined;
  const dataLines: string[] = [];

  for (const line of chunk.split('\n')) {
    if (line === '' || line.startsWith(':')) continue; // linha vazia ou comentário/heartbeat
    const idx = line.indexOf(':');
    const field = idx === -1 ? line : line.slice(0, idx);
    let value = idx === -1 ? '' : line.slice(idx + 1);
    if (value.startsWith(' ')) value = value.slice(1); // remove 1 espaço após ":" (spec)
    if (field === 'event') event = value;
    else if (field === 'data') dataLines.push(value);
    else if (field === 'id') id = value;
  }

  if (dataLines.length === 0 && event === undefined && id === undefined) return null;
  return { event, data: dataLines.join('\n'), id };
}
