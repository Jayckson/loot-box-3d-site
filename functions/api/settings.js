// Parâmetros salvos do admin — Loot Box 3D (Worker + KV).
// GET /api/settings  admin: lê calculadora, Pix e listas dos orçamentos.
// PUT /api/settings  admin: salva mesclando com o que já existe (salvar um
// grupo nunca apaga os outros).
import {json, requireAdmin} from "./auth.js";

const KEY = "calc-settings";
const FIELDS = ["filamento","margem","consumo","tarifa","impressora","manutencao","vidautil","horatecnica"];
function sanitize(body) {
  const out = {};
  for (const f of FIELDS) {
    // Campo ausente/vazio fica fora: Number("") é 0 e zeraria a calculadora
    // num PUT que só salva Pix ou as listas dos orçamentos.
    if (body?.[f] === undefined || body?.[f] === null || body?.[f] === "") continue;
    const n = Number(String(body[f]).replace(",", "."));
    if (Number.isFinite(n) && n >= 0 && n <= 10000000) out[f] = n;
  }
  for (const f of ["pixChave","pixNome","pixCidade"]) {
    if (typeof body?.[f] === "string") out[f] = body[f].trim().slice(0, 100);
  }
  // Listas customizadas dos orçamentos (materiais/resoluções acrescentados
  // pelo usuário): array de textos curtos, sem duplicados.
  for (const f of ["orcMateriais","orcResolucoes"]) {
    if (Array.isArray(body?.[f])) {
      const seen = new Set();
      out[f] = body[f]
        .filter(v => typeof v === "string")
        .map(v => v.trim().slice(0, 60))
        .filter(v => v && !seen.has(v.toLowerCase()) && seen.add(v.toLowerCase()))
        .slice(0, 60);
    }
  }
  return out;
}
export async function onSettingsGet({request, env}) {
  if (!env.LOOTBOX_KV) return json({error: "KV não configurado."}, 503);
  if (!(await requireAdmin(request, env)).ok) return json({error: "Não autorizado."}, 401);
  const stored = await env.LOOTBOX_KV.get(KEY, {type: "json"});
  return json({settings: stored && typeof stored === "object" ? sanitize(stored) : {}});
}
export async function onSettingsPut({request, env}) {
  if (!env.LOOTBOX_KV) return json({error: "KV não configurado."}, 503);
  if (!(await requireAdmin(request, env)).ok) return json({error: "Não autorizado."}, 401);
  let body;
  try { body = await request.json(); } catch { return json({error: "JSON inválido."}, 400); }
  const incoming = sanitize(body?.settings || body);
  const stored = await env.LOOTBOX_KV.get(KEY, {type: "json"});
  const settings = {...(stored && typeof stored === "object" ? sanitize(stored) : {}), ...incoming};
  await env.LOOTBOX_KV.put(KEY, JSON.stringify(settings));
  return json({ok: true, settings});
}
