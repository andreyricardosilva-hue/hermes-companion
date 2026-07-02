import { decodePairLink, encodePairLink, isPairLink, type PairPayload } from './pairing';

describe('encode/decode round-trip', () => {
  it('preserva todos os campos', () => {
    const p: PairPayload = {
      baseUrl: 'https://abc-def.trycloudflare.com',
      key: 'k3y-with_url-safe',
      name: 'Hermes Casa',
      dashUrl: 'https://dash.example.com',
      fingerprint: 'AB:CD:EF',
    };
    const link = encodePairLink(p);
    expect(isPairLink(link)).toBe(true);
    expect(decodePairLink(link)).toEqual(p);
  });

  it('funciona com os campos minimos (u + k)', () => {
    const link = encodePairLink({ baseUrl: 'https://x.trycloudflare.com', key: 'abc' });
    const out = decodePairLink(link);
    expect(out?.baseUrl).toBe('https://x.trycloudflare.com');
    expect(out?.key).toBe('abc');
    expect(out?.dashUrl).toBeUndefined();
  });
});

describe('decode tolerante', () => {
  it('aceita apenas a query string', () => {
    const out = decodePairLink('u=' + encodeURIComponent('https://x.com') + '&k=abc');
    expect(out?.baseUrl).toBe('https://x.com');
    expect(out?.key).toBe('abc');
  });

  it('aceita JSON puro', () => {
    const out = decodePairLink('{"baseUrl":"https://y.com","key":"zzz"}');
    expect(out?.baseUrl).toBe('https://y.com');
    expect(out?.key).toBe('zzz');
  });

  it('rejeita quando falta a chave', () => {
    expect(decodePairLink('hermes-agent://pair?u=' + encodeURIComponent('https://x.com'))).toBeNull();
  });

  it('rejeita lixo e string vazia', () => {
    expect(decodePairLink('lol')).toBeNull();
    expect(decodePairLink('')).toBeNull();
  });
});

describe('isPairLink', () => {
  it('reconhece o deep link de pareamento', () => {
    expect(isPairLink('hermes-agent://pair?u=a&k=b')).toBe(true);
    expect(isPairLink('hermes-agent://other')).toBe(false);
    expect(isPairLink('https://example.com')).toBe(false);
  });
});
