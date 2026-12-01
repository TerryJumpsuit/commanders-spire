export const config = { runtime: 'edge' };

export default async function handler(req: Request) {
  const url = new URL(req.url);
  const subPath = '/' + (url.searchParams.get('p') || '').replace(/^\/+/, '');
  url.searchParams.delete('p');
  const qs = url.searchParams.toString();
  const target = `https://supabase.co${subPath}${qs ? `?${qs}` : ''}`;
  const headers = new Headers(req.headers);
  headers.set('host', 'llkbwwlgredoulnrdxho.supabase.co');
  headers.delete('x-forwarded-host');
  headers.delete('content-length');
  const body = req.method === 'GET' || req.method === 'HEAD' ? undefined : await req.arrayBuffer();
  const res = await fetch(target, { method: req.method, headers, body });
  return new Response(res.body, { status: res.status, headers: res.headers });
}
