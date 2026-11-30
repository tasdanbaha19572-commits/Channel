// Cloudflare Pages Function: POST /api/translate
// Uses Workers AI (m2m100) – requires a Workers AI binding named "AI".

const LANGS = new Set(['en', 'de', 'tr', 'nl', 'fr', 'es', 'ja']);

const json = (obj, status = 200) =>
  new Response(JSON.stringify(obj), {
    status,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }
  });

export async function onRequestPost({ request, env }) {
  // Only allow calls from the app itself
  const origin = request.headers.get('Origin');
  if (origin && new URL(origin).host !== new URL(request.url).host) {
    return json({ error: 'forbidden' }, 403);
  }
  if (!env.AI) return json({ error: 'Workers AI binding "AI" is missing' }, 501);

  let body;
  try { body = await request.json(); } catch { return json({ error: 'invalid json' }, 400); }

  const { texts, source, target } = body || {};
  if (!Array.isArray(texts) || !texts.length || texts.length > 30 ||
      !LANGS.has(source) || !LANGS.has(target)) {
    return json({ error: 'bad request' }, 400);
  }
  if (source === target) return json({ translations: texts });

  try {
    const translations = await Promise.all(
      texts.map(async (raw) => {
        const text = String(raw).slice(0, 2000);
        if (!text.trim()) return text;
        const r = await env.AI.run('@cf/meta/m2m100-1.2b', {
          text, source_lang: source, target_lang: target
        });
        return (r && r.translated_text) || text;
      })
    );
    return json({ translations });
  } catch (e) {
    return json({ error: 'translation failed' }, 502);
  }
}
