import { handler } from '@/server/http';
import { ApiError } from '@/server/errors';
import { sapLibRepo } from '@/lib/saplib';
import { saplibAuth } from '@/server/saplib/http';

const TYPES: Record<string, string> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  svg: 'image/svg+xml',
  webp: 'image/webp',
};

/**
 * GET /saplib/img?r=<repo>&p=<path> — an image of an open documentation page,
 * read from GitHub (raw.githubusercontent.com) for the app's own CSP; only the
 * configured repositories, only image files, never stored on the server.
 */
export const GET = handler(async (req) => {
  await saplibAuth();
  const r = req.nextUrl.searchParams.get('r') ?? '';
  const p = req.nextUrl.searchParams.get('p') ?? '';
  const ext = (p.split('.').pop() ?? '').toLowerCase();
  if (!sapLibRepo(r) || !/^[\w@ .()+,-]+(\/[\w@ .()+,-]+)*$/.test(p) || p.includes('..') || !TYPES[ext])
    throw new ApiError(404, 'not_found');
  const res = await fetch(
    `https://raw.githubusercontent.com/${r}/main/${p.split('/').map(encodeURIComponent).join('/')}`,
    {
      signal: AbortSignal.timeout(20_000),
    },
  );
  if (!res.ok) throw new ApiError(404, 'not_found');
  const buf = await res.arrayBuffer();
  if (buf.byteLength > 8 * 1024 * 1024) throw new ApiError(404, 'not_found');
  return new Response(buf, {
    headers: {
      'Content-Type': TYPES[ext]!,
      'Cache-Control': 'private, max-age=604800',
      'X-Content-Type-Options': 'nosniff',
      'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; sandbox",
    },
  });
});
