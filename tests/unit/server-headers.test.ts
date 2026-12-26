import { describe, expect, it } from 'vitest';
import { withDocumentSecurityHeaders } from '@/server';

describe('Header keamanan dokumen SSR', () => {
  it('memasang CSP, anti-iframe, nosniff, dan HSTS di HTTPS', () => {
    const res = withDocumentSecurityHeaders(
      new Response('<html></html>', { headers: { 'content-type': 'text/html' } }),
      'https://pos.example/login',
    );
    expect(res.headers.get('content-security-policy')).toContain("frame-ancestors 'none'");
    expect(res.headers.get('content-security-policy')).toContain('wasm-unsafe-eval');
    expect(res.headers.get('x-frame-options')).toBe('DENY');
    expect(res.headers.get('x-content-type-options')).toBe('nosniff');
    expect(res.headers.get('strict-transport-security')).toContain('max-age=31536000');
  });

  it('tidak memasang HSTS di HTTP lokal', () => {
    const res = withDocumentSecurityHeaders(
      new Response('ok'),
      'http://localhost:3000/login',
    );
    expect(res.headers.get('strict-transport-security')).toBeNull();
  });
});
