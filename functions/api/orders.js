// API de pedidos — Loot Box 3D (Worker + KV binding LOOTBOX_KV).
// POST /api/orders  público: cliente solicita pedido (nome + WhatsApp).
// GET  /api/orders  admin (sessão ou senha de emergência): lista pedidos.
// PUT  /api/orders  admin: salva a lista inteira (status/exclusões).
// Notificação por e-mail configurável: NOTIFY_EMAILS (separados por vírgula)
// + BREVO_API_KEY (recomendado, plano gratuito) ou RESEND_API_KEY.
// Sem provedor configurado, o pedido é salvo normalmente e aparece no admin.

import {json, requireAdmin} from "./auth.js";

const KEY = "orders";
const str = (v, max) => typeof v === "string" ? v.trim().slice(0, max) : "";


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
  if (!(await requireAdmin(request, env)).ok) return json({error: "Não autorizado."}, 401);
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
  if (!(await requireAdmin(request, env)).ok) return json({error: "Não autorizado."}, 401);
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

// Escape para interpolar dados do cliente no HTML do e-mail.
const escHtml = s => String(s ?? "").replace(/[&<>"']/g,
  c => ({"&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"}[c]));

// "5585999999999" -> "(85) 99999-9999"
function formatWhats(digits) {
  const d = String(digits || "").replace(/\D/g, "").replace(/^55/, "");
  return d.length === 11 ? `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}` : digits;
}

// Assunto + versões texto puro e HTML (identidade da marca) do aviso de pedido.
// HTML em tabelas com estilos inline (compatível com Gmail/Outlook); todo dado
// do cliente vai escapado. Exportado para teste local sem enviar e-mail real.
export function orderEmailContent(order, origin) {
  const when = new Date(order.createdAt).toLocaleString("pt-BR", {timeZone: "America/Fortaleza"});
  const waMsg = encodeURIComponent(
    `Olá, ${order.name}! Recebemos seu pedido de ${order.product} pelo site da Loot Box 3D 🎮`);
  const wa = `https://wa.me/${order.whatsapp}?text=${waMsg}`;
  const adminUrl = `${origin}/admin.html`;
  const cleanSubject = s => s.replace(/[\r\n<>]+/g, " ").replace(/\s+/g, " ").trim();
  const subject = `🎮 Novo pedido: ${cleanSubject(order.product.slice(0, 80))} — ${cleanSubject(order.name.slice(0, 60))}`;
  const text = [
    "Novo pedido pelo site da Loot Box 3D! 🎮",
    "",
    `Nome: ${order.name}`,
    `WhatsApp: ${formatWhats(order.whatsapp)} (${wa})`,
    `Produto: ${order.product}`,
    `Quantidade: ${order.quantity}`,
    order.notes ? `Observação: ${order.notes}` : null,
    `Data/hora: ${when}`,
    "",
    `Gerenciar no admin: ${adminUrl}`
  ].filter(Boolean).join("\n");

  const row = (label, valueHtml) => `
              <tr>
                <td style="padding:10px 16px;border-bottom:1px solid #334155;color:#94A3B8;font-size:13px;font-weight:bold;text-transform:uppercase;letter-spacing:.04em;white-space:nowrap;vertical-align:top">${label}</td>
                <td style="padding:10px 16px;border-bottom:1px solid #334155;color:#F1F5F9;font-size:16px;vertical-align:top">${valueHtml}</td>
              </tr>`;
  const notesHtml = order.notes
    ? row("Observação", escHtml(order.notes).replace(/\n/g, "<br>")) : "";
  const html = `<!DOCTYPE html>
<html lang="pt-BR">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Novo pedido Loot Box 3D</title></head>
<body style="margin:0;padding:0;background-color:#0F172A">
<div style="display:none;max-height:0;overflow:hidden">Novo pedido de ${escHtml(order.name)}: ${escHtml(order.product)} (x${order.quantity})</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background-color:#0F172A;padding:24px 12px">
  <tr><td align="center">
    <table role="presentation" width="560" cellpadding="0" cellspacing="0" style="max-width:560px;width:100%;background-color:#1E293B;border-radius:16px;overflow:hidden;font-family:'Segoe UI',Arial,Helvetica,sans-serif">
      <tr>
        <td align="center" bgcolor="#7C3AED" style="background-color:#7C3AED;background-image:linear-gradient(135deg,#7C3AED,#06B6D4);padding:28px 24px 22px">
          <table role="presentation" cellpadding="0" cellspacing="0"><tr>
            <td align="center" bgcolor="#F8FAFC" style="background-color:#F8FAFC;border-radius:14px;padding:10px 18px">
              <img src="${escHtml(origin)}/assets/logo-email.png" width="150" alt="Loot Box 3D" style="display:block;width:150px;max-width:100%;height:auto;color:#0F172A;font-size:22px;font-weight:bold">
            </td>
          </tr></table>
          <h1 style="margin:18px 0 4px;color:#FFFFFF;font-size:26px;line-height:1.2">Novo pedido Loot Box 3D 🎮</h1>
          <p style="margin:0;color:#E0F2FE;font-size:15px">Chegou um pedido pelo site — bora chamar o cliente!</p>
        </td>
      </tr>
      <tr><td style="padding:8px 8px 0">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0">
          ${row("Nome", `<strong>${escHtml(order.name)}</strong>`)}
          ${row("WhatsApp", `${escHtml(formatWhats(order.whatsapp))}<br>
            <a href="${escHtml(wa)}" target="_blank" style="display:inline-block;margin-top:8px;background-color:#25D366;color:#052E16;font-weight:bold;font-size:15px;text-decoration:none;padding:10px 18px;border-radius:999px">💬 Chamar no WhatsApp</a>`)}
          ${row("Produto", escHtml(order.product))}
          ${row("Quantidade", String(order.quantity))}
          ${notesHtml}
          ${row("Data/hora", escHtml(when))}
        </table>
      </td></tr>
      <tr><td align="center" style="padding:24px">
        <a href="${escHtml(adminUrl)}" target="_blank" style="display:inline-block;background-color:#FACC15;color:#0F172A;font-weight:bold;font-size:16px;text-decoration:none;padding:14px 28px;border-radius:999px">Abrir painel de pedidos</a>
      </td></tr>
      <tr><td align="center" style="padding:0 24px 24px;color:#64748B;font-size:13px">
        Peças geek colecionáveis impressas em 3D · Fortaleza/CE<br>
        Aviso automático do site da Loot Box 3D
      </td></tr>
    </table>
  </td></tr>
</table>
</body>
</html>`;
  return {subject, text, html};
}

async function notifyByEmail(env, order, origin) {
  const recipients = String(env.NOTIFY_EMAILS || "")
    .split(",").map(s => s.trim()).filter(s => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(s));
  if (!recipients.length) return false;
  const {subject, text, html} = orderEmailContent(order, origin);
  const senderEmail = env.NOTIFY_FROM || recipients[0];
  const senderName = "Loot Box 3D — Site";

  if (env.BREVO_API_KEY) {
    const r = await fetch("https://api.brevo.com/v3/smtp/email", {
      method: "POST",
      headers: {"api-key": env.BREVO_API_KEY, "content-type": "application/json"},
      body: JSON.stringify({
        sender: {name: senderName, email: senderEmail},
        to: recipients.map(email => ({email})),
        subject, textContent: text, htmlContent: html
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
        to: recipients, subject, text, html
      })
    });
    return r.ok;
  }
  return false; // nenhum provedor configurado: pedido fica só no admin
}
