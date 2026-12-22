// API do controle de impressões — Loot Box 3D (Worker + KV).
// GET /api/jobs  admin (sessão ou senha de emergência): lista trabalhos.
// PUT /api/jobs  admin: salva a lista inteira.
import {json, requireAdmin} from "./auth.js";

const KEY = "jobs";
const str = (v, max) => typeof v === "string" ? v.trim().slice(0, max) : "";
const STATUS = ["orçamento", "fila", "imprimindo", "pronto", "entregue"];
function cents(v) {
  const n = Number(v);
  return Number.isFinite(n) ? Math.max(0, Math.round(n)) : 0;
}
function sanitizeJob(j, storedCodigoById) {
  if (!j || typeof j !== "object" || !str(j.cliente, 160) || !str(j.produto, 200)) return null;
  return {
    id: str(j.id, 80) || "job-" + Date.now().toString(36) + Math.random().toString(36).slice(2, 7),
    // Código de acompanhamento nunca muda: se a edição não trouxer o código
    // (formulário antigo, outro aparelho), reaproveita o já salvo p/ este id.
    codigo: /^[A-Za-z0-9_-]{6,40}$/.test(j.codigo || "") ? j.codigo
      : (storedCodigoById && storedCodigoById.get(str(j.id, 80)))
        || Math.random().toString(36).slice(2, 8) + Math.random().toString(36).slice(2, 6),
    cliente: str(j.cliente, 160),
    telefone: str(j.telefone, 30),
    produto: str(j.produto, 200),
    quantidade: Math.min(9999, Math.max(1, parseInt(j.quantidade, 10) || 1)),
    material: str(j.material, 60),
    cor: str(j.cor, 80),
    valorTotalCents: cents(j.valorTotalCents),
    valorPagoCents: cents(j.valorPagoCents),
    status: STATUS.includes(j.status) ? j.status : "orçamento",
    prazo: /^\d{4}-\d{2}-\d{2}$/.test(j.prazo || "") ? j.prazo : null,
    linkCobranca: /^https:\/\//.test(j.linkCobranca || "") ? str(j.linkCobranca, 500) : "",
    observacoes: str(j.observacoes, 1000),
    createdAt: str(j.createdAt, 40) || new Date().toISOString(),
    updatedAt: new Date().toISOString()
  };
}
export async function onJobsGet({request, env}) {
  if (!env.LOOTBOX_KV) return json({error: "KV não configurado."}, 503);
  if (!(await requireAdmin(request, env)).ok) return json({error: "Não autorizado."}, 401);
  const stored = await env.LOOTBOX_KV.get(KEY, {type: "json"});
  return json({jobs: Array.isArray(stored) ? stored : []});
}
export async function onJobsPut({request, env}) {
  if (!env.LOOTBOX_KV) return json({error: "KV não configurado."}, 503);
  if (!(await requireAdmin(request, env)).ok) return json({error: "Não autorizado."}, 401);
  let body;
  try { body = await request.json(); } catch { return json({error: "JSON inválido."}, 400); }
  const list = Array.isArray(body) ? body : body.jobs;
  if (!Array.isArray(list)) return json({error: "Envie {jobs: [...]}."}, 400);
  const stored = await env.LOOTBOX_KV.get(KEY, {type: "json"});
  const storedCodigoById = new Map(
    (Array.isArray(stored) ? stored : [])
      .filter(j => j && j.id && j.codigo)
      .map(j => [String(j.id), j.codigo]));
  const clean = list.slice(0, 2000)
    .map(j => sanitizeJob(j, storedCodigoById)).filter(Boolean);
  await env.LOOTBOX_KV.put(KEY, JSON.stringify(clean));
  return json({ok: true, count: clean.length, jobs: clean});
}
