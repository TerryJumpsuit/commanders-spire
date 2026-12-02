export const config = { runtime: 'edge' };

export default async function handler(req: Request) {
  const url = new URL(req.url);
  const path = url.pathname.replace(/^\/scryfall-api/, '');
  const target = `https://scryfall.com${path}${url.search}`;

  const res = await fetch(target, {
    headers: {
      'User-Agent': 'CommandersKeep/1.0 (https://vercel.app)',
      'Accept': 'application/json',
    },
  });

  return new Response(res.body, {
    status: res.status,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 's-maxage=300' },
  });
}
