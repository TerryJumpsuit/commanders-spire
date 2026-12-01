export const config = { runtime: 'edge' };
export default async function handler(req: Request) {
  const target = req.headers.get('x-target-url') || '';
  if (!/^https:\/\/[a-z0-9-]+\.supabase\.co(\/|$)/i.test(target)) {
    return new Response(JSON.stringify({ error: 'Invalid target' }), { status: 400 });
  }
  const url = new URL(target);
  const headers = new Headers(req.headers);
  headers.delete('x-target-url');
  headers.delete('x-forwarded-host');
  headers.delete('content-length');
  headers.set('host', url.host);
  const body = req.method === 'GET' || req.method === 'HEAD' ? undefined : await req.arrayBuffer();
  const res = await fetch(url.toString(), { method: req.method, headers, body });
  return new Response(res.body, { status: res.status, headers: res.headers });
}