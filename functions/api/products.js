// API do catálogo — Cloudflare Pages Functions + KV.
// Binding esperado: LOOTBOX_KV (KV namespace). Variável secreta: ADMIN_PASSWORD.
// GET  /api/products  -> lista pública (ou 404 se o KV ainda não foi populado,
//                        fazendo o site cair para data/products.json)
// POST /api/products  -> salva a lista inteira; exige header x-admin-password.

const KEY = "products";
const json = (data, status = 200) =>
  new Response(JSON.stringify(data), {
    status,
    headers: {"content-type": "application/json; charset=utf-8", "cache-control": "no-store"}
  });

export async function onRequestGet({env}) {
  if (!env.LOOTBOX_KV) return json({error: "KV não configurado (binding LOOTBOX_KV)."}, 503);
  const stored = await env.LOOTBOX_KV.get(KEY, {type: "json"});
  if (!Array.isArray(stored)) return json({error: "Catálogo ainda não populado no KV."}, 404);
  return json({products: stored});
}

export async function onRequestAuth({request, env}) {
  if (!env.ADMIN_PASSWORD) return json({error: "ADMIN_PASSWORD não definida."}, 503);
  const given = request.headers.get("x-admin-password") || "";
  if (!timingSafeEqual(given, env.ADMIN_PASSWORD)) return json({error: "Senha incorreta."}, 401);
  return json({ok: true});
}

export async function onRequestPost({request, env}) {
  if (!env.LOOTBOX_KV) return json({error: "KV não configurado (binding LOOTBOX_KV)."}, 503);
  if (!env.ADMIN_PASSWORD) return json({error: "ADMIN_PASSWORD não definida no Pages."}, 503);
  const given = request.headers.get("x-admin-password") || "";
  if (!timingSafeEqual(given, env.ADMIN_PASSWORD)) {
    return json({error: "Senha do admin incorreta."}, 401);
  }
  let body;
  try { body = await request.json(); } catch { return json({error: "JSON inválido."}, 400); }
  const list = Array.isArray(body) ? body : body.products;
  if (!Array.isArray(list)) return json({error: "Envie {products: [...]}."}, 400);
  const clean = list.slice(0, 500).map(sanitize).filter(Boolean);
  await env.LOOTBOX_KV.put(KEY, JSON.stringify(clean));
  return json({ok: true, count: clean.length});
}

function sanitize(p) {
  if (!p || typeof p.name !== "string" || !p.name.trim()) return null;
  const str = (v, max) => typeof v === "string" ? v.slice(0, max) : "";
  const price = (p.price === null || p.price === "" || p.price == null)
    ? null : Math.max(0, Number(p.price) || 0);
  return {
    id: str(p.id, 80) || "item-" + Math.random().toString(36).slice(2, 9),
    name: str(p.name, 120).trim(),
    category: str(p.category, 80).trim() || "Colecionáveis",
    price,
    priceFrom: !!p.priceFrom,
    description: typeof p.description === "string"
      ? p.description.replace(/\r\n?/g, "\n").slice(0, 600) : "",
    image: /^https?:\/\//.test(p.image || "") ? str(p.image, 500) : "",
    featured: !!p.featured,
    active: p.active !== false,
    instagramUrl: /^https:\/\/(www\.)?instagram\.com\//.test(p.instagramUrl || "")
      ? str(p.instagramUrl, 500) : "",
    color: /^#[0-9a-f]{6}$/i.test(p.color || "") ? p.color : "#7C3AED"
  };
}

function timingSafeEqual(a, b) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}
