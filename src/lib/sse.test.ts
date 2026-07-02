import { parseSSEBuffer, parseSSEChunk } from './sse';

describe('parseSSEChunk', () => {
  it('parseia um data simples', () => {
    expect(parseSSEChunk('data: hello')).toEqual({ event: undefined, data: 'hello', id: undefined });
  });

  it('parseia event + data', () => {
    expect(parseSSEChunk('event: assistant.delta\ndata: {"delta":"hi"}')).toEqual({
      event: 'assistant.delta',
      data: '{"delta":"hi"}',
      id: undefined,
    });
  });

  it('concatena multiplas linhas data com \\n', () => {
    expect(parseSSEChunk('data: a\ndata: b')!.data).toBe('a\nb');
  });

  it('ignora comentarios/heartbeat (linha iniciando com :)', () => {
    expect(parseSSEChunk(': ping')).toBeNull();
  });

  it('ignora chunk em branco', () => {
    expect(parseSSEChunk('   ')).toBeNull();
  });
});

describe('parseSSEBuffer', () => {
  it('extrai eventos completos e mantem o frame parcial como rest', () => {
    const { events, rest } = parseSSEBuffer('data: a\n\ndata: b'); // 1 completo + 1 parcial
    expect(events.map((e) => e.data)).toEqual(['a']);
    expect(rest).toBe('data: b');
  });

  it('normaliza CRLF', () => {
    const { events } = parseSSEBuffer('data: x\r\n\r\n');
    expect(events[0].data).toBe('x');
  });

  it('preserva o sentinel [DONE]', () => {
    const { events } = parseSSEBuffer('data: [DONE]\n\n');
    expect(events[0].data).toBe('[DONE]');
  });

  it('remonta um evento partido entre dois chunks', () => {
    const r1 = parseSSEBuffer('event: tool.started\nda');
    expect(r1.events).toHaveLength(0);
    const r2 = parseSSEBuffer(r1.rest + 'ta: {"name":"bash"}\n\n');
    expect(r2.events).toHaveLength(1);
    expect(r2.events[0].event).toBe('tool.started');
    expect(r2.events[0].data).toBe('{"name":"bash"}');
  });

  it('extrai multiplos eventos de um unico chunk', () => {
    const { events } = parseSSEBuffer('data: 1\n\ndata: 2\n\n');
    expect(events.map((e) => e.data)).toEqual(['1', '2']);
  });
});
