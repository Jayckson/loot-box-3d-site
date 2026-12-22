// Acompanhamento público do trabalho — Loot Box 3D.
// GET /api/track?c=CODIGO: dados públicos de um trabalho pelo código aleatório.
import {json} from "./auth.js";

export async function onTrackGet({request, env}) {
  if (!env.LOOTBOX_KV) return json({error: "KV não configurado."}, 503);
  const code = (new URL(request.url).searchParams.get("c") || "").trim();
  if (!/^[A-Za-z0-9_-]{6,40}$/.test(code)) return json({error: "Código inválido."}, 400);
  const stored = await env.LOOTBOX_KV.get("jobs", {type: "json"});
  const jobs = Array.isArray(stored) ? stored : [];
  const j = jobs.find(x => x && x.codigo === code);
  if (!j) return json({error: "Pedido não encontrado."}, 404);
  const primeiroNome = String(j.cliente || "").trim().split(/\s+/)[0] || "";
  return json({
    cliente: primeiroNome,
    produto: j.produto,
    quantidade: j.quantidade,
    material: j.material || "",
    cor: j.cor || "",
    status: j.status,
    prazo: j.prazo || null,
    valorTotalCents: j.valorTotalCents || 0,
    valorPagoCents: j.valorPagoCents || 0,
    updatedAt: j.updatedAt || null
  });
}
