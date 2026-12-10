/* Vercel Serverless 函数：转发 Photon 地名请求并固定中文，部署在 Vercel 时启用 */
export default async function handler(req, res) {
  const q = String((req.query && req.query.q) || '').trim();
  if (!q) {
    res.status(400).json({ error: 'missing q' });
    return;
  }
  try {
    const upstream = await fetch(
      'https://photon.komoot.io/api/?q=' + encodeURIComponent(q) + '&limit=10',
      {
        headers: {
          'Accept-Language': 'zh-CN,zh;q=0.9',
          'User-Agent': 'global-weather-site/1.0'
        }
      }
    );
    if (!upstream.ok) {
      res.status(502).json({ error: 'upstream ' + upstream.status });
      return;
    }
    const data = await upstream.json();
    res.setHeader('Cache-Control', 's-maxage=300, stale-while-revalidate=60');
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.status(200).json(data);
  } catch (err) {
    res.status(502).json({ error: 'upstream unavailable' });
  }
}
