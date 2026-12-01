export const config = { runtime: 'edge' };

export default async function handler(req: Request) {
  const url = new URL(req.url);
  const subPath = url.pathname.replace(/^\/supabase-api/, '') + url.search;
  const target = `https://supabase.co${subPath}`;
  const headers = new Headers(req.headers);
  headers.set('host', 'llkbwwlgredoulnrdxho.supabase.co');
  headers.delete('x-forwarded-host');
  const res = await fetch(target, {
    method: req.method,
    headers,
    body: req.method === 'GET' || req.method === 'HEAD' ? undefined : req.body,
  });
  return new Response(res.body, { status: res.status, headers: res.headers });
}
