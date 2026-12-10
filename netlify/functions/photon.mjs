/* Netlify Functions（v2）：/api/photon 中文地名代理 */
export default async (request) => {
  const q = (new URL(request.url).searchParams.get('q') || '').trim();
  if (!q) return Response.json({ error: 'missing q' }, { status: 400 });
  try {
    const r = await fetch('https://photon.komoot.io/api/?q=' + encodeURIComponent(q) + '&limit=10', {
      headers: {
        'Accept-Language': 'zh-CN,zh;q=0.9',
        'User-Agent': 'global-weather-site/1.0'
      }
    });
    if (!r.ok) return Response.json({ error: 'upstream ' + r.status }, { status: 502 });
    const data = await r.json();
    return new Response(JSON.stringify(data), {
      status: 200,
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'public, max-age=300'
      }
    });
  } catch (e) {
    return Response.json({ error: 'upstream unavailable' }, { status: 502 });
  }
};

export const config = { path: '/api/photon' };
