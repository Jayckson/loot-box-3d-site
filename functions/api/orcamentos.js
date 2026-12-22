// API de orçamentos — Loot Box 3D (Worker + KV).
// GET /api/orcamentos  admin (sessão ou senha de emergência): lista orçamentos.
// PUT /api/orcamentos  admin: salva a lista inteira.
// Orçamentos são privados: nunca aparecem no site público.
import {json, requireAdmin} from "./auth.js";

const KEY = "orcamentos";
const STATUS = ["rascunho", "enviado", "aprovado", "recusado"];
const str = (v, max) => typeof v === "string" ? v.trim().slice(0, max) : "";
function cents(v) {
  const n = Number(v);
  return Number.isFinite(n) ? Math.min(100000000, Math.max(0, Math.round(n))) : 0;
}
function sanitizeItem(item) {
  if (!item || typeof item !== "object" || !str(item.produto, 200)) return null;
  const quantidade = Math.min(9999, Math.max(1, parseInt(item.quantidade, 10) || 1));
  const valorUnitarioCents = cents(item.valorUnitarioCents);
  return {
    produto: str(item.produto, 200),
    tamanho: str(item.tamanho, 80),
    material: str(item.material, 80),
    resolucao: str(item.resolucao, 40),
    quantidade,
    valorUnitarioCents,
    subtotalCents: quantidade * valorUnitarioCents,
    imagem: /^https:\/\//i.test(item.imagem || "") ? str(item.imagem, 800) : ""
  };
}
function sanitizeOrcamento(o) {
  if (!o || typeof o !== "object" || !str(o.cliente, 160)) return null;
  const itens = (Array.isArray(o.itens) ? o.itens : [])
    .slice(0, 50).map(sanitizeItem).filter(Boolean);
  if (!itens.length) return null;
  const subtotalCents = itens.reduce((s, i) => s + i.subtotalCents, 0);
  const descontoCents = Math.min(subtotalCents, cents(o.descontoCents));
  const validadeDias = Math.min(365, Math.max(0, parseInt(o.validadeDias, 10) || 0));
  return {
    id: str(o.id, 80) ||
      "orc-" + Date.now().toString(36) + Math.random().toString(36).slice(2, 7),
    // Número sequencial é atribuído no PUT (preservado em edições).
    numero: Number.isInteger(o.numero) && o.numero > 0 ? o.numero : null,
    cliente: str(o.cliente, 160),
    telefone: str(o.telefone, 30),
    status: STATUS.includes(o.status) ? o.status : "rascunho",
    itens,
    subtotalCents,
    descontoCents,
    totalCents: subtotalCents - descontoCents,
    validadeDias,
    validadeData: /^\d{4}-\d{2}-\d{2}$/.test(o.validadeData || "") ? o.validadeData : null,
    observacoes: str(o.observacoes, 1500),
    // Marcado quando o orçamento já virou trabalho(s) em Impressões,
    // para o botão não criar duplicado.
    trabalhosCriadosEm: /^\d{4}-\d{2}-\d{2}T/.test(o.trabalhosCriadosEm || "")
      ? str(o.trabalhosCriadosEm, 40) : null,
    createdAt: str(o.createdAt, 40) || new Date().toISOString(),
    updatedAt: new Date().toISOString()
  };
}
// Garante número único e estável: edição sem número (ou com número de
// outro orçamento) reaproveita o já salvo para o id; orçamento novo
// (inclusive duplicado) recebe o próximo número da sequência.
function assignNumbers(clean, stored) {
  const storedById = new Map(
    (Array.isArray(stored) ? stored : [])
      .filter(o => o && o.id && Number.isInteger(o.numero))
      .map(o => [String(o.id), o.numero]));
  let next = Math.max(0,
    ...[...storedById.values()],
    ...clean.map(o => o.numero || 0)) + 1;
  const used = new Set();
  for (const o of clean) {
    const storedNumero = storedById.get(o.id);
    if (storedNumero && !used.has(storedNumero)) o.numero = storedNumero;
    else if (!o.numero || used.has(o.numero) ||
             (storedNumero && o.numero !== storedNumero)) o.numero = next++;
    used.add(o.numero);
  }
  return clean;
}
export async function onOrcamentosGet({request, env}) {
  if (!env.LOOTBOX_KV) return json({error: "KV não configurado."}, 503);
  if (!(await requireAdmin(request, env)).ok) return json({error: "Não autorizado."}, 401);
  const stored = await env.LOOTBOX_KV.get(KEY, {type: "json"});
  return json({orcamentos: Array.isArray(stored) ? stored : []});
}
export async function onOrcamentosPut({request, env}) {
  if (!env.LOOTBOX_KV) return json({error: "KV não configurado."}, 503);
  if (!(await requireAdmin(request, env)).ok) return json({error: "Não autorizado."}, 401);
  let body;
  try { body = await request.json(); } catch { return json({error: "JSON inválido."}, 400); }
  const list = Array.isArray(body) ? body : body.orcamentos;
  if (!Array.isArray(list)) return json({error: "Envie {orcamentos: [...]}."}, 400);
  const stored = await env.LOOTBOX_KV.get(KEY, {type: "json"});
  const seenIds = new Set();
  const clean = assignNumbers(
    list.slice(0, 2000).map(sanitizeOrcamento).filter(o => {
      if (!o || seenIds.has(o.id)) return false;
      seenIds.add(o.id);
      return true;
    }),
    stored);
  await env.LOOTBOX_KV.put(KEY, JSON.stringify(clean));
  return json({ok: true, count: clean.length, orcamentos: clean});
}
