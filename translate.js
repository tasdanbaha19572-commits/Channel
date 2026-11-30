// Cloudflare Pages Function: POST /api/translate
// Uses Workers AI (m2m100) – requires a Workers AI binding named "AI".

const LANGS = new Set(['en', 'de', 'tr', 'nl', 'fr', 'es', 'ja']);

const json = (obj, status = 200) =>
  new Response(
    JSON.stringify(obj),
    {
      status,
      headers: {
        'Content-Type': 'application/json',
        'Cache-Control': 'no-store'
      }
    }
  );

function detectSourceLang(text, hint = 'en') {
  const s = String(text || '');

  // Japanese: Hiragana, Katakana, or common Kanji.
  if (/[ぁ-ゖァ-ヺ一-龯々〆〄]/.test(s)) {
    return 'ja';
  }

  const lower = s.toLowerCase();

  // Turkish
  if (/[çğıöşüİı]/i.test(s) ||
      /\b(ve|bir|için|olan|ile|ama|çok|bu|şu|değil|olarak)\b/i.test(lower)) {
    return 'tr';
  }

  // German
  if (/[äöüß]/i.test(s) ||
      /\b(und|der|die|das|ein|eine|ist|nicht|mit|von|für|auf)\b/i.test(lower)) {
    return 'de';
  }

  // Dutch
  if (/\b(en|het|een|van|voor|met|niet|zijn|deze|dat)\b/i.test(lower)) {
    return 'nl';
  }

  // French
  if (/[àâçéèêëîïôùûüÿœæ]/i.test(s) ||
      /\b(le|la|les|des|une|un|avec|pour|dans|est|pas|sur)\b/i.test(lower)) {
    return 'fr';
  }

  // Spanish
  if (/[áéíóúüñ¿¡]/i.test(s) ||
      /\b(el|la|los|las|una|un|con|para|que|del|por|está|son)\b/i.test(lower)) {
    return 'es';
  }

  // Fall back to the supplied hint if valid.
  return LANGS.has(hint) ? hint : 'en';
}

export async function onRequestPost({ request, env }) {
  // Only allow calls from the app itself.
  const origin = request.headers.get('Origin');

  if (
    origin &&
    new URL(origin).host !== new URL(request.url).host
  ) {
    return json({ error: 'forbidden' }, 403);
  }

  if (!env.AI) {
    return json(
      { error: 'Workers AI binding "AI" is missing' },
      501
    );
  }

  let body;

  try {
    body = await request.json();
  } catch {
    return json({ error: 'invalid json' }, 400);
  }

  const { texts, source, target } = body || {};

  // Target must always be an actual supported language.
  if (
    !Array.isArray(texts) ||
    !texts.length ||
    texts.length > 30 ||
    !LANGS.has(target)
  ) {
    return json({ error: 'bad request' }, 400);
  }

  // Translate each text independently so that source language
  // detection is based on the actual article text.
  try {
    const translations = await Promise.all(
      texts.map(async (raw) => {
        const text = String(raw).slice(0, 2000);

        if (!text.trim()) {
          return text;
        }

        // Detect the real language from the article text.
        // The supplied source is only used as a fallback hint.
        const actualSource = detectSourceLang(text, source);

        if (actualSource === target) {
          return text;
        }

        const r = await env.AI.run(
          '@cf/meta/m2m100-1.2b',
          {
            text,
            source_lang: actualSource,
            target_lang: target
          }
        );

        return (r && r.translated_text) || text;
      })
    );

    return json({ translations });
  } catch (e) {
    return json({ error: 'translation failed' }, 502);
  }
}