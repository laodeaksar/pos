/**
 * Perlindungan WAF ringan tingkat aplikasi untuk Cloudflare Workers & Hono.
 * Dirancang sebagai pertahanan berlapis (defense-in-depth) di belakang Cloudflare WAF Free,
 * memakai Web Standard API saja (tanpa dependensi eksternal & tanpa layanan berbayar).
 */

const ALLOWED_HTTP_METHODS = new Set([
  'GET',
  'POST',
  'PUT',
  'PATCH',
  'DELETE',
  'HEAD',
  'OPTIONS',
]);

const BLOCKED_PROBE_PREFIXES = [
  '/wp-admin',
  '/wp-login',
  '/wp-content',
  '/wp-includes',
  '/xmlrpc.php',
  '/phpmyadmin',
  '/pma',
  '/adminer',
  '/cgi-bin',
  '/vendor/',
  '/actuator',
  '/server-status',
  '/boaform',
  '/autodiscover',
];

const BLOCKED_PROBE_EXTENSIONS = [
  '.php',
  '.phtml',
  '.asp',
  '.aspx',
  '.jsp',
  '.jspx',
  '.cgi',
  '.sql',
  '.bak',
  '.old',
  '.orig',
  '.swp',
  '.ini',
  '.conf',
  '.log',
  '.zip',
  '.tar',
  '.gz',
  '.rar',
  '.7z',
];

const BLOCKED_SCANNER_UA_SIGNATURES = [
  'sqlmap',
  'nikto',
  'wpscan',
  'nuclei',
  'masscan',
  'zgrab',
  'gobuster',
  'dirbuster',
  'feroxbuster',
  'ffuf',
  'acunetix',
  'nessus',
  'openvas',
  'havij',
  'morpheus',
  'netsparker',
  'appscan',
  'burpsuite',
  'w3af',
  'arachni',
  'nmap',
];

export type WafBlockReason = 'method_not_allowed' | 'probe_path' | 'blocked_user_agent';

export interface WafDecision {
  blocked: boolean;
  status?: 403 | 405;
  reason?: WafBlockReason;
  message?: string;
}

export function isAllowedHttpMethod(method: string): boolean {
  return ALLOWED_HTTP_METHODS.has(method.toUpperCase());
}

/**
 * Mendeteksi jalur pemindaian berbahaya seperti /.env, /.git, /wp-admin, *.php, *.sql,
 * atau path traversal (..). Jalur sah seperti /.well-known/*, /sw.js, /api/* tetap lolos.
 */
export function isBlockedProbePath(rawPathname: string): boolean {
  const lowerRaw = rawPathname.toLowerCase();
  if (
    lowerRaw.includes('..') ||
    lowerRaw.includes('%2e%2e') ||
    lowerRaw.includes('\\') ||
    lowerRaw.includes('%5c') ||
    lowerRaw.includes('%00')
  ) {
    return true;
  }

  let decoded = lowerRaw;
  try {
    decoded = decodeURIComponent(lowerRaw);
  } catch {
    // Biarkan memakai bentuk mentah bila encoding tidak valid.
  }

  if (decoded.includes('..') || decoded.includes('\\') || decoded.includes('\0')) {
    return true;
  }

  const segments = decoded.split('/').filter(Boolean);
  for (const seg of segments) {
    if (seg.startsWith('.') && seg !== '.well-known') {
      return true;
    }
  }

  for (const prefix of BLOCKED_PROBE_PREFIXES) {
    if (decoded === prefix || decoded.startsWith(`${prefix}/`) || decoded.startsWith(prefix)) {
      // Prefix berakhiran '/' sudah spesifik; prefix tanpa '/' cocok tepat atau diikuti '/' atau '.'
      if (
        prefix.endsWith('/') ||
        decoded === prefix ||
        decoded.startsWith(`${prefix}/`) ||
        decoded.startsWith(`${prefix}.`)
      ) {
        return true;
      }
    }
  }

  for (const ext of BLOCKED_PROBE_EXTENSIONS) {
    if (decoded.endsWith(ext)) {
      return true;
    }
  }

  return false;
}

/**
 * Menandai apakah permintaan melewati edge Cloudflare produksi.
 * Dipakai agar aturan User-Agent kosong tidak mengganggu pengujian lokal / localhost.
 */
export function isEdgeCloudflareRequest(request: Request): boolean {
  return request.headers.has('cf-ray') || request.headers.has('cf-connecting-ip');
}

/**
 * Memblokir User-Agent alat pemindai berbahaya dan (khusus di edge Cloudflare)
 * permintaan dengan User-Agent kosong.
 */
export function isBlockedUserAgent(userAgent: string | null, isEdgeRequest: boolean): boolean {
  const normalized = (userAgent ?? '').trim().toLowerCase();
  if (!normalized) {
    return isEdgeRequest;
  }
  return BLOCKED_SCANNER_UA_SIGNATURES.some((sig) => normalized.includes(sig));
}

export function inspectRequestWaf(request: Request): WafDecision {
  if (!isAllowedHttpMethod(request.method)) {
    return {
      blocked: true,
      status: 405,
      reason: 'method_not_allowed',
      message: 'Metode permintaan tidak diizinkan.',
    };
  }

  const url = new URL(request.url);
  if (isBlockedProbePath(url.pathname)) {
    return {
      blocked: true,
      status: 403,
      reason: 'probe_path',
      message: 'Akses ke jalur ini ditolak.',
    };
  }

  if (isBlockedUserAgent(request.headers.get('user-agent'), isEdgeCloudflareRequest(request))) {
    return {
      blocked: true,
      status: 403,
      reason: 'blocked_user_agent',
      message: 'Permintaan ditolak oleh kebijakan keamanan.',
    };
  }

  return { blocked: false };
}

function buildWafBlockResponse(request: Request, decision: Required<Pick<WafDecision, 'status' | 'message'>>): Response {
  const url = new URL(request.url);
  const isApi = url.pathname.startsWith('/api/');
  const headers = new Headers({
    'Cache-Control': 'no-store, max-age=0',
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'Referrer-Policy': 'same-origin',
    'Content-Security-Policy': "default-src 'none'; frame-ancestors 'none'",
  });

  if (decision.status === 405) {
    headers.set('Allow', Array.from(ALLOWED_HTTP_METHODS).join(', '));
  }
  if (url.protocol === 'https:') {
    headers.set('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  }

  if (isApi) {
    headers.set('Content-Type', 'application/json; charset=utf-8');
    return new Response(JSON.stringify({ ok: false, message: decision.message }), {
      status: decision.status,
      headers,
    });
  }

  headers.set('Content-Type', 'text/plain; charset=utf-8');
  return new Response(decision.message, {
    status: decision.status,
    headers,
  });
}

/**
 * Mengevaluasi permintaan terhadap aturan WAF ringan Worker.
 * Mengembalikan Response blokir (403/405) bila melanggar, atau null bila aman dilanjutkan.
 */
export function evaluateWorkerWaf(request: Request): Response | null {
  const decision = inspectRequestWaf(request);
  if (!decision.blocked || !decision.status || !decision.message) {
    return null;
  }
  return buildWafBlockResponse(request, {
    status: decision.status,
    message: decision.message,
  });
}

export interface SyncRateLimiterOptions {
  /** Maksimum permintaan per IP dalam satu jendela waktu (bawaan: 30). */
  maxRequests?: number;
  /** Durasi jendela waktu dalam milidetik (bawaan: 60.000 ms / 1 menit). */
  windowMs?: number;
  /** Sumber waktu kustom untuk pengujian unit. */
  now?: () => number;
}

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  retryAfterSeconds: number;
}

export interface SyncRateLimiter {
  check(request: Request): RateLimitResult;
  reset(): void;
}

export function extractClientIp(request: Request): string {
  const cfIp = request.headers.get('cf-connecting-ip')?.trim();
  if (cfIp) return cfIp;
  const forwarded = request.headers.get('x-forwarded-for');
  if (forwarded) {
    const first = forwarded.split(',')[0]?.trim();
    if (first) return first;
  }
  return 'unknown';
}

/**
 * Pembatas laju ringan per-isolate Worker untuk endpoint `/api/sync/*`.
 * Melengkapi Rate Limiting Rule di Cloudflare Edge dan login rate-limit di Supabase.
 */
export function createSyncRateLimiter(options: SyncRateLimiterOptions = {}): SyncRateLimiter {
  const maxRequests = Math.max(1, options.maxRequests ?? 30);
  const windowMs = Math.max(1_000, options.windowMs ?? 60_000);
  const nowFn = options.now ?? (() => Date.now());
  const buckets = new Map<string, { count: number; resetAt: number }>();

  const pruneExpired = (now: number) => {
    if (buckets.size <= 500) return;
    for (const [key, entry] of buckets.entries()) {
      if (entry.resetAt <= now) {
        buckets.delete(key);
      }
    }
  };

  return {
    check(request: Request): RateLimitResult {
      const now = nowFn();
      pruneExpired(now);

      const ip = extractClientIp(request);
      const current = buckets.get(ip);

      if (!current || current.resetAt <= now) {
        buckets.set(ip, { count: 1, resetAt: now + windowMs });
        return {
          allowed: true,
          remaining: Math.max(0, maxRequests - 1),
          retryAfterSeconds: 0,
        };
      }

      if (current.count >= maxRequests) {
        const retryAfterSeconds = Math.max(1, Math.ceil((current.resetAt - now) / 1000));
        return {
          allowed: false,
          remaining: 0,
          retryAfterSeconds,
        };
      }

      current.count += 1;
      return {
        allowed: true,
        remaining: Math.max(0, maxRequests - current.count),
        retryAfterSeconds: 0,
      };
    },
    reset() {
      buckets.clear();
    },
  };
}
