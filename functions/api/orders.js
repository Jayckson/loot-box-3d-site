// API de pedidos — Loot Box 3D (Worker + KV binding LOOTBOX_KV).
// POST /api/orders  público: cliente solicita pedido (nome + WhatsApp).
// GET  /api/orders  admin (x-admin-password): lista pedidos.
// PUT  /api/orders  admin: salva a lista inteira (status/exclusões).
// Notificação por e-mail configurável: NOTIFY_EMAILS (separados por vírgula)
// + BREVO_API_KEY (recomendado, plano gratuito) ou RESEND_API_KEY.
// Sem provedor configurado, o pedido é salvo normalmente e aparece no admin.

const KEY = "orders";
const json = (data, status = 200) =>
  new Response(JSON.stringify(data), {
    status,
    headers: {"content-type": "application/json; charset=utf-8", "cache-control": "no-store"}
  });
const str = (v, max) => typeof v === "string" ? v.trim().slice(0, max) : "";

function timingSafeEqual(a, b) {
  if (!a || !b || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}
function isAdmin(request, env) {
  return !!env.ADMIN_PASSWORD &&
    timingSafeEqual(request.headers.get("x-admin-password") || "", env.ADMIN_PASSWORD);
}

// Normaliza WhatsApp brasileiro: retorna "55DDD9XXXXXXXX" ou null.
export function normalizeWhats(raw) {
  let d = String(raw || "").replace(/\D/g, "");
  if (d.startsWith("55") && d.length > 11) d = d.slice(2);
  if (d.length !== 11) return null;
  const ddd = Number(d.slice(0, 2));
  if (ddd < 11 || ddd > 99 || d[2] !== "9") return null;
  return "55" + d;
}

async function readOrders(env) {
  const stored = await env.LOOTBOX_KV.get(KEY, {type: "json"});
  return Array.isArray(stored) ? stored : [];
}

export async function onOrdersGet({request, env}) {
  if (!env.LOOTBOX_KV) return json({error: "KV não configurado."}, 503);
  if (!isAdmin(request, env)) return json({error: "Não autorizado."}, 401);
  return json({orders: await readOrders(env)});
}

const ORDER_STATUS = ["novo", "em conversa", "aprovado", "recusado", "concluído"];
function sanitizeOrder(o) {
  if (!o || typeof o !== "object") return null;
  const whatsapp = normalizeWhats(o.whatsapp);
  if (!str(o.name, 120) || !whatsapp) return null;
  return {
    id: str(o.id, 80) || "ped-" + Date.now().toString(36),
    createdAt: str(o.createdAt, 40) || new Date().toISOString(),
    name: str(o.name, 120),
    whatsapp,
    product: str(o.product, 160) || "Peça personalizada",
    quantity: Math.min(999, Math.max(1, parseInt(o.quantity, 10) || 1)),
    notes: str(o.notes, 1000),
    status: ORDER_STATUS.includes(o.status) ? o.status : "novo"
  };
}

export async function onOrdersPut({request, env}) {
  if (!env.LOOTBOX_KV) return json({error: "KV não configurado."}, 503);
  if (!isAdmin(request, env)) return json({error: "Não autorizado."}, 401);
  let body;
  try { body = await request.json(); } catch { return json({error: "JSON inválido."}, 400); }
  const list = Array.isArray(body) ? body : body.orders;
  if (!Array.isArray(list)) return json({error: "Envie {orders: [...]}."}, 400);
  const clean = list.slice(0, 1000).map(sanitizeOrder).filter(Boolean);
  await env.LOOTBOX_KV.put(KEY, JSON.stringify(clean));
  return json({ok: true, count: clean.length});
}

export async function onOrdersPost({request, env, ctx}) {
  if (!env.LOOTBOX_KV) return json({error: "Pedidos temporariamente indisponíveis."}, 503);
  let body;
  try { body = await request.json(); } catch { return json({error: "JSON inválido."}, 400); }
  // Honeypot anti-spam: campo invisível que só robô preenche.
  if (body && typeof body.website === "string" && body.website.trim()) {
    return json({ok: true}); // finge sucesso, não grava nada
  }
  const order = sanitizeOrder({...body, id: undefined, createdAt: undefined, status: "novo"});
  if (!order) {
    return json({error: "Confira nome e WhatsApp (DDD + 9 dígitos, ex.: 85 99999-9999)."}, 400);
  }
  order.id = "ped-" + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  order.createdAt = new Date().toISOString();

  // Rate limit simples por IP: máx. 10 pedidos/hora.
  const ip = request.headers.get("cf-connecting-ip") || "sem-ip";
  const rlKey = `rl:orders:${ip}:${new Date().toISOString().slice(0, 13)}`;
  try {
    const count = Number(await env.LOOTBOX_KV.get(rlKey)) || 0;
    if (count >= 10) return json({error: "Muitos pedidos seguidos. Tente de novo mais tarde."}, 429);
    await env.LOOTBOX_KV.put(rlKey, String(count + 1), {expirationTtl: 3600});
  } catch(e) { /* rate limit é best-effort */ }

  const orders = await readOrders(env);
  orders.unshift(order);
  await env.LOOTBOX_KV.put(KEY, JSON.stringify(orders.slice(0, 1000)));

  const notify = notifyByEmail(env, order, new URL(request.url).origin)
    .catch(() => false);
  if (ctx && ctx.waitUntil) ctx.waitUntil(notify); else await notify;
  return json({ok: true, id: order.id});
}

async function notifyByEmail(env, order, origin) {
  const recipients = String(env.NOTIFY_EMAILS || "")
    .split(",").map(s => s.trim()).filter(s => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(s));
  if (!recipients.length) return false;
  const when = new Date(order.createdAt).toLocaleString("pt-BR", {timeZone: "America/Fortaleza"});
  const wa = `https://wa.me/${order.whatsapp}`;
  const subject = `Novo pedido Loot Box 3D: ${order.product} (${order.name})`;
  const text = [
    "Novo pedido pelo site da Loot Box 3D! 🎮",
    "",
    `Nome: ${order.name}`,
    `WhatsApp: ${order.whatsapp} (${wa})`,
    `Produto: ${order.product}`,
    `Quantidade: ${order.quantity}`,
    order.notes ? `Observação: ${order.notes}` : null,
    `Data/hora: ${when}`,
    "",
    `Gerenciar no admin: ${origin}/admin.html`
  ].filter(Boolean).join("\n");
  const senderEmail = env.NOTIFY_FROM || recipients[0];
  const senderName = "Loot Box 3D — Site";

  if (env.BREVO_API_KEY) {
    const r = await fetch("https://api.brevo.com/v3/smtp/email", {
      method: "POST",
      headers: {"api-key": env.BREVO_API_KEY, "content-type": "application/json"},
      body: JSON.stringify({
        sender: {name: senderName, email: senderEmail},
        to: recipients.map(email => ({email})),
        subject, textContent: text
      })
    });
    return r.ok;
  }
  if (env.RESEND_API_KEY) {
    const r = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {authorization: `Bearer ${env.RESEND_API_KEY}`, "content-type": "application/json"},
      body: JSON.stringify({
        from: env.NOTIFY_FROM ? `${senderName} <${env.NOTIFY_FROM}>` : "Loot Box 3D <onboarding@resend.dev>",
        to: recipients, subject, text
      })
    });
    return r.ok;
  }
  return false; // nenhum provedor configurado: pedido fica só no admin
}
