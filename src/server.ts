import {
  createServerEntry,
  createStartHandler,
  defaultStreamHandler,
} from '@tanstack/react-start/server';
import { evaluateWorkerWaf } from './server/waf';

/**
 * Header keamanan dokumen SSR.
 * public/_headers hanya berlaku untuk static assets Cloudflare,
 * jadi dokumen HTML dari Worker harus memasang headernya sendiri di sini.
 */
export const DOCUMENT_SECURITY_HEADERS: Record<string, string> = {
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'same-origin',
  'Permissions-Policy': 'camera=(self), microphone=(), geolocation=()',
  'Content-Security-Policy':
    "default-src 'self'; script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; img-src 'self' data: blob:; font-src 'self' data: https://fonts.gstatic.com; connect-src 'self'; worker-src 'self'; manifest-src 'self'; media-src 'self' blob:; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'",
};

export function withDocumentSecurityHeaders(
  response: Response,
  requestUrl: string,
): Response {
  const headers = new Headers(response.headers);
  for (const [name, value] of Object.entries(DOCUMENT_SECURITY_HEADERS)) {
    headers.set(name, value);
  }
  if (new URL(requestUrl).protocol === 'https:') {
    headers.set(
      'Strict-Transport-Security',
      'max-age=31536000; includeSubDomains',
    );
  }
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

const startFetch = createStartHandler(defaultStreamHandler);

export default createServerEntry({
  fetch: async (request, opts) => {
    const blocked = evaluateWorkerWaf(request);
    if (blocked) {
      return blocked;
    }
    const response = await startFetch(request, opts);
    // Respons API sudah memasang headernya sendiri di Hono.
    if (new URL(request.url).pathname.startsWith('/api/')) {
      return response;
    }
    return withDocumentSecurityHeaders(response, request.url);
  },
});
