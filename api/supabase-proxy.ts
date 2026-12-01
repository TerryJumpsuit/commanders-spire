export const config = { runtime: 'edge' };

export default async function handler(req: Request) {
  const target = req.headers.get('x-target-url') || '';
  if (!target.startsWith('https://supabase.co')) {
    return new Response(JSON.stringify({ error: 'Invalid target' }), { status: 400 });
  }
  const headers = new Headers(req.headers);
  headers.delete('x-target-url');
  headers.set('host', 'llkbwwlgredoulnrdxho.supabase.co');
  headers.delete('x-forwarded-host');
  headers.delete('content-length');
  const body = req.method === 'GET' || req.method === 'HEAD' ? undefined : await req.arrayBuffer();
  const res = await fetch(target, { method: req.method, headers, body });
  return new Response(res.body, { status: res.status, headers: res.headers });
}
