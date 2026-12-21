// Autenticação do admin — Loot Box 3D (Worker + KV binding LOOTBOX_KV).
//
// Login principal: e-mail + código de 6 dígitos enviado via Brevo (ou Resend).
//   POST /api/auth/request-code {email}      -> envia o código (resposta genérica)
//   POST /api/auth/verify       {email,code} -> cria sessão (cookie HttpOnly)
//   GET  /api/auth/me                        -> quem está logado
//   POST /api/auth/logout                    -> invalida a sessão no servidor
//
// E-mails autorizados: variável ADMIN_EMAILS (separados por vírgula);
// se ela não existir, usa NOTIFY_EMAILS (mesmas pessoas que recebem os
// avisos de pedido). Nenhum e-mail fica no código/repositório.
//
// Acesso de emergência: o header x-admin-password com ADMIN_PASSWORD
// continua aceito nas rotas admin (ver README). A tela principal é
// e-mail + código; a senha é só o plano B.
//
// Segurança: no KV ficam apenas HASHES (SHA-256) do código e do token de
// sessão, com expiração curta, limite de tentativas e rate limit por
// e-mail e por IP. Códigos e tokens nunca são logados.

const CODE_TTL_SECONDS = 600;          // código vale 10 minutos
const CODE_MAX_ATTEMPTS = 5;           // tentativas por código
const CODE_COOLDOWN_SECONDS = 60;      // espera entre envios
const CODE_MAX_PER_HOUR_EMAIL = 5;     // códigos por hora por e-mail
const CODE_MAX_PER_HOUR_IP = 20;       // pedidos de código por hora por IP
const VERIFY_MAX_PER_HOUR_IP = 30;     // tentativas de verificação por IP/hora
const SESSION_TTL_SECONDS = 7 * 24 * 3600; // sessão vale 7 dias
const COOKIE_NAME = "lootbox_admin_session";

export const json = (data, status = 200, extraHeaders = {}) =>
  new Response(JSON.stringify(data), {
    status,
    headers: {"content-type": "application/json; charset=utf-8",
              "cache-control": "no-store", ...extraHeaders}
  });

export function timingSafeEqual(a, b) {
  if (!a || !b || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

const encoder = new TextEncoder();
async function sha256Hex(text) {
  const digest = await crypto.subtle.digest("SHA-256", encoder.encode(text));
  return [...new Uint8Array(digest)].map(b => b.toString(16).padStart(2, "0")).join("");
}
function randomHex(bytes) {
  return [...crypto.getRandomValues(new Uint8Array(bytes))]
    .map(b => b.toString(16).padStart(2, "0")).join("");
}
function randomToken() {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  let bin = "";
  bytes.forEach(b => bin += String.fromCharCode(b));
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
function randomCode() {
  // Rejeição de viés: descarta valores fora do maior múltiplo de 1.000.000.
  const limit = Math.floor(0x100000000 / 1000000) * 1000000;
  const buf = new Uint32Array(1);
  do { crypto.getRandomValues(buf); } while (buf[0] >= limit);
  return String(buf[0] % 1000000).padStart(6, "0");
}

const normalizeEmail = v => String(v || "").trim().toLowerCase().slice(0, 254);
const isEmail = v => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v);

export function allowedEmails(env) {
  return String(env.ADMIN_EMAILS || env.NOTIFY_EMAILS || "")
    .split(",").map(normalizeEmail).filter(isEmail);
}

function sessionCookie(token, maxAge) {
  return `${COOKIE_NAME}=${token}; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=${maxAge}`;
}
function readCookie(request, name) {
  const header = request.headers.get("cookie") || "";
  for (const part of header.split(";")) {
    const [k, ...rest] = part.trim().split("=");
    if (k === name) return rest.join("=");
  }
  return "";
}
function bearerToken(request) {
  const header = request.headers.get("authorization") || "";
  return header.toLowerCase().startsWith("bearer ") ? header.slice(7).trim() : "";
}

// Sessão válida a partir do cookie ou do header Authorization: Bearer.
export async function getSession(request, env) {
  if (!env.LOOTBOX_KV) return null;
  const token = readCookie(request, COOKIE_NAME) || bearerToken(request);
  if (!token || token.length < 32) return null;
  const key = "auth:session:" + await sha256Hex(token);
  const stored = await env.LOOTBOX_KV.get(key, {type: "json"});
  if (!stored || !stored.email) return null;
  if (!stored.expiresAt || Date.now() > stored.expiresAt) {
    await env.LOOTBOX_KV.delete(key).catch(() => {});
    return null;
  }
  return {email: stored.email, expiresAt: stored.expiresAt, key};
}

function passwordOk(request, env) {
  return !!env.ADMIN_PASSWORD &&
    timingSafeEqual(request.headers.get("x-admin-password") || "", env.ADMIN_PASSWORD);
}

// Autorização das rotas admin: sessão (cookie/Bearer) OU senha de emergência.
// Com cookie, exige mesma origem nas escritas (proteção CSRF além do SameSite).
export async function requireAdmin(request, env) {
  if (passwordOk(request, env)) return {ok: true, method: "password", email: null};
  const viaCookie = !!readCookie(request, COOKIE_NAME);
  if (viaCookie && request.method !== "GET") {
    const origin = request.headers.get("origin");
    if (origin) {
      try {
        if (new URL(origin).host !== new URL(request.url).host) return {ok: false};
      } catch { return {ok: false}; }
    }
  }
  const session = await getSession(request, env);
  if (session) return {ok: true, method: "session", email: session.email};
  return {ok: false};
}

async function bumpCounter(env, key, ttlSeconds) {
  const count = (Number(await env.LOOTBOX_KV.get(key)) || 0) + 1;
  await env.LOOTBOX_KV.put(key, String(count), {expirationTtl: ttlSeconds});
  return count;
}
const hourBucket = () => new Date().toISOString().slice(0, 13);

async function sendCodeEmail(env, email, code) {
  const subject = `Seu código de acesso ao admin da Loot Box 3D: ${code}`;
  const text = [
    "Olá! 🎮",
    "",
    `Seu código para entrar na área administrativa da Loot Box 3D é: ${code}`,
    "",
    "Ele vale por 10 minutos. Se você não pediu esse código, ignore este e-mail.",
    "",
    "Loot Box 3D"
  ].join("\n");
  const senderName = "Loot Box 3D — Admin";
  const senderEmail = env.NOTIFY_FROM || allowedEmails(env)[0];
  if (env.BREVO_API_KEY && senderEmail) {
    const r = await fetch("https://api.brevo.com/v3/smtp/email", {
      method: "POST",
      headers: {"api-key": env.BREVO_API_KEY, "content-type": "application/json"},
      body: JSON.stringify({
        sender: {name: senderName, email: senderEmail},
        to: [{email}], subject, textContent: text
      })
    });
    return r.ok;
  }
  if (env.RESEND_API_KEY) {
    const r = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {authorization: `Bearer ${env.RESEND_API_KEY}`,
                "content-type": "application/json"},
      body: JSON.stringify({
        from: env.NOTIFY_FROM ? `${senderName} <${env.NOTIFY_FROM}>`
                              : "Loot Box 3D <onboarding@resend.dev>",
        to: [email], subject, text
      })
    });
    return r.ok;
  }
  return false;
}

const GENERIC = {ok: true,
  message: "Se o e-mail estiver autorizado, enviamos um código de 6 dígitos. " +
           "Confira sua caixa de entrada (e o spam).",
  retryAfterSeconds: CODE_COOLDOWN_SECONDS};

export async function onRequestCode({request, env, ctx}) {
  if (!env.LOOTBOX_KV) return json({error: "Login indisponível no momento."}, 503);
  if (!env.BREVO_API_KEY && !env.RESEND_API_KEY) {
    return json({error: "Login por e-mail ainda não configurado. " +
                        "Use a senha de emergência ou configure o provedor de e-mail."}, 503);
  }
  let body;
  try { body = await request.json(); } catch { return json(GENERIC); }
  const email = normalizeEmail(body && body.email);
  const ip = request.headers.get("cf-connecting-ip") || "sem-ip";
  const ipHash = await sha256Hex("ip:" + ip);

  // Rate limit por IP vale para qualquer e-mail (não revela quem tem acesso).
  try {
    const ipCount = await bumpCounter(env,
      `auth:rl:code:ip:${ipHash}:${hourBucket()}`, 3600);
    if (ipCount > CODE_MAX_PER_HOUR_IP) return json(GENERIC);
  } catch { /* best-effort */ }

  if (!isEmail(email) || !allowedEmails(env).includes(email)) return json(GENERIC);

  const emailHash = await sha256Hex("email:" + email);
  try {
    // Cooldown entre envios e teto por hora para este e-mail.
    if (await env.LOOTBOX_KV.get(`auth:cooldown:${emailHash}`)) return json(GENERIC);
    const sent = await bumpCounter(env,
      `auth:rl:code:email:${emailHash}:${hourBucket()}`, 3600);
    if (sent > CODE_MAX_PER_HOUR_EMAIL) return json(GENERIC);
    await env.LOOTBOX_KV.put(`auth:cooldown:${emailHash}`, "1",
      {expirationTtl: CODE_COOLDOWN_SECONDS});

    const code = randomCode();
    const salt = randomHex(16);
    const record = {
      hash: await sha256Hex(`${salt}:${email}:${code}`),
      salt, attempts: 0,
      expiresAt: Date.now() + CODE_TTL_SECONDS * 1000
    };
    await env.LOOTBOX_KV.put(`auth:code:${emailHash}`, JSON.stringify(record),
      {expirationTtl: CODE_TTL_SECONDS});
    const sending = sendCodeEmail(env, email, code).catch(() => false);
    if (ctx && ctx.waitUntil) ctx.waitUntil(sending); else await sending;
  } catch { /* resposta continua genérica */ }
  return json(GENERIC);
}

export async function onVerifyCode({request, env}) {
  if (!env.LOOTBOX_KV) return json({error: "Login indisponível no momento."}, 503);
  let body;
  try { body = await request.json(); } catch { body = {}; }
  const email = normalizeEmail(body && body.email);
  const code = String((body && body.code) || "").replace(/\D/g, "");
  const invalid = () => json({error: "Código inválido ou expirado. " +
                                     "Confira o e-mail ou peça um novo código."}, 401);
  if (!isEmail(email) || code.length !== 6) return invalid();

  const ip = request.headers.get("cf-connecting-ip") || "sem-ip";
  try {
    const ipHash = await sha256Hex("ip:" + ip);
    const tries = await bumpCounter(env,
      `auth:rl:verify:ip:${ipHash}:${hourBucket()}`, 3600);
    if (tries > VERIFY_MAX_PER_HOUR_IP) {
      return json({error: "Muitas tentativas. Aguarde um pouco e tente de novo."}, 429);
    }
  } catch { /* best-effort */ }

  const emailHash = await sha256Hex("email:" + email);
  const codeKey = `auth:code:${emailHash}`;
  const record = await env.LOOTBOX_KV.get(codeKey, {type: "json"});
  if (!record || !record.hash || Date.now() > record.expiresAt) {
    if (record) await env.LOOTBOX_KV.delete(codeKey).catch(() => {});
    return invalid();
  }
  if ((record.attempts || 0) >= CODE_MAX_ATTEMPTS) {
    await env.LOOTBOX_KV.delete(codeKey).catch(() => {});
    return invalid();
  }
  const candidate = await sha256Hex(`${record.salt}:${email}:${code}`);
  if (!timingSafeEqual(candidate, record.hash)) {
    record.attempts = (record.attempts || 0) + 1;
    if (record.attempts >= CODE_MAX_ATTEMPTS) {
      await env.LOOTBOX_KV.delete(codeKey).catch(() => {});
    } else {
      const ttl = Math.max(60, Math.ceil((record.expiresAt - Date.now()) / 1000));
      await env.LOOTBOX_KV.put(codeKey, JSON.stringify(record), {expirationTtl: ttl});
    }
    return invalid();
  }

  // Código certo: consome o código e cria a sessão.
  await env.LOOTBOX_KV.delete(codeKey).catch(() => {});
  const token = randomToken();
  const expiresAt = Date.now() + SESSION_TTL_SECONDS * 1000;
  await env.LOOTBOX_KV.put("auth:session:" + await sha256Hex(token),
    JSON.stringify({email, createdAt: Date.now(), expiresAt}),
    {expirationTtl: SESSION_TTL_SECONDS});
  return json({ok: true, email, expiresAt}, 200,
    {"set-cookie": sessionCookie(token, SESSION_TTL_SECONDS)});
}

export async function onAuthMe({request, env}) {
  const session = await getSession(request, env);
  if (session) {
    return json({ok: true, email: session.email,
                 expiresAt: session.expiresAt, method: "session"});
  }
  if (passwordOk(request, env)) {
    return json({ok: true, email: null, method: "password"});
  }
  return json({error: "Não autorizado."}, 401);
}

export async function onLogout({request, env}) {
  const session = await getSession(request, env);
  if (session) await env.LOOTBOX_KV.delete(session.key).catch(() => {});
  return json({ok: true}, 200, {"set-cookie": sessionCookie("", 0)});
}
