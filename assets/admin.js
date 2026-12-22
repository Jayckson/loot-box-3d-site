// Admin do catálogo Loot Box 3D.
// Login por e-mail + código (sessão em cookie HttpOnly, 7 dias);
// senha de emergência (ADMIN_PASSWORD) como plano B.
// Sem API: modo local (localStorage) + exportar/importar JSON. Nunca fica travado.
const LS_KEY = "lootbox3d-products";
const $ = s => document.querySelector(s);
const esc = s => String(s ?? "").replace(/[&<>"']/g, c =>
  ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const money = v => v == null ? "Sob consulta" :
  v.toLocaleString("pt-BR", {style:"currency", currency:"BRL"});

let products = [];
let apiAvailable = false;
let catalogSearch = "", catalogPage = 1;

// --- Busca nas listas do admin: insensível a maiúsculas e acentos.
// Cada termo precisa aparecer em algum campo; termos de telefone
// (só dígitos e pontuação) comparam apenas os dígitos do WhatsApp.
const normalizeText = v => String(v ?? "").normalize("NFD")
  .replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
function matchesSearch(query, fields, phones = []){
  const q = normalizeText(query);
  if (!q) return true;
  const texts = fields.map(normalizeText);
  const phoneDigits = phones.map(v => String(v ?? "").replace(/\D/g, ""));
  return q.split(/\s+/).every(term => {
    if (texts.some(t => t.includes(term))) return true;
    const digits = term.replace(/\D/g, "");
    return digits.length >= 2 && /^[\d()+\-.]+$/.test(term) &&
      phoneDigits.some(d => d.includes(digits));
  });
}
function bindSearch(inputId, apply){
  const input = $(inputId), clear = $(inputId + "-clear");
  const sync = () => { clear.hidden = !input.value; apply(input.value.trim()); };
  input.addEventListener("input", sync);
  clear.onclick = () => { input.value = ""; sync(); input.focus(); };
}
function clearSearch(inputId){
  const input = $(inputId);
  if (input) input.value = "";
  const clear = $(inputId + "-clear");
  if (clear) clear.hidden = true;
}

// Paginação das listas do admin (20/página), mantendo o índice
// original de cada item para as ações agirem no registro certo.
const ADMIN_PAGE_SIZE = 20;
function paginate(visible, page){
  const totalPages = Math.max(1, Math.ceil(visible.length / ADMIN_PAGE_SIZE));
  const current = Math.min(Math.max(1, page), totalPages);
  const start = (current - 1) * ADMIN_PAGE_SIZE;
  return {items: visible.slice(start, start + ADMIN_PAGE_SIZE),
          page: current, totalPages, total: visible.length};
}
function renderPagination(navId, pg, label, onPage){
  const nav = $(navId);
  nav.hidden = pg.totalPages <= 1;
  if (nav.hidden) { nav.innerHTML = ""; return; }
  nav.innerHTML =
    `<button type="button" class="page-btn" data-page="prev" ${pg.page<=1?"disabled":""}
       aria-label="Página anterior ${label}">← Anterior</button>
     <span class="page-info" role="status">Página <strong>${pg.page}</strong> de ${pg.totalPages} · ${pg.total} ${pg.total===1?"item":"itens"}</span>
     <button type="button" class="page-btn" data-page="next" ${pg.page>=pg.totalPages?"disabled":""}
       aria-label="Próxima página ${label}">Próxima →</button>`;
  nav.querySelectorAll("[data-page]").forEach(b => b.onclick = () =>
    onPage(pg.page + (b.dataset.page === "next" ? 1 : -1)));
}

const passwordInput = $("#password");
// Cabeçalhos das chamadas admin: o cookie de sessão vai automático
// (mesma origem); a senha de emergência, se usada, vai no header.
const authHeaders = () => {
  const headers = {"content-type": "application/json"};
  if (passwordInput.value) headers["x-admin-password"] = passwordInput.value;
  return headers;
};
let sessionExpiredShown = false;
function sessionExpired(){
  if (sessionExpiredShown) return;
  sessionExpiredShown = true;
  $("#admin-area").hidden = true;
  $("#login-panel").hidden = false;
  $("#login-feedback").textContent =
    "Sua sessão expirou. Entre de novo para continuar — nada foi perdido.";
}

function feedback(msg){ $("#feedback").textContent = msg; }

// --- Conversor de link do Google Drive -> link direto da imagem (lh3).
// Aceita link de compartilhamento do Drive ou o ID puro; URLs comuns e
// links já convertidos (lh3.googleusercontent.com) ficam como estão.
function driveImageUrl(value){
  const v = String(value || "").trim();
  if (!v || /^https:\/\/lh3\.googleusercontent\.com\//i.test(v)) return null;
  let id = null;
  const byPath = v.match(/(?:drive|docs)\.google\.com\/file\/d\/([-\w]{25,})/i);
  if (byPath) id = byPath[1];
  else if (/^(?:https?:\/\/)?(?:drive|docs)\.google\.com\//i.test(v) ||
           /^(?:https?:\/\/)?drive\.usercontent\.google\.com\//i.test(v)) {
    const byQuery = v.match(/[?&]id=([-\w]{25,})/);
    if (byQuery) id = byQuery[1];
  }
  else if (/^(?=.*[A-Za-z])(?=.*[\d_-])[-\w]{25,}$/.test(v)) id = v; // ID puro
  return id ? `https://lh3.googleusercontent.com/d/${id}=w1200` : null;
}

const imageInput = $("#f-image");
function updateImagePreview(){
  const url = imageInput.value.trim();
  const box = $("#f-image-preview"), img = $("#f-image-preview-img");
  if (!/^https?:\/\//i.test(url)) { box.hidden = true; img.removeAttribute("src"); return; }
  $("#f-image-preview-warn").hidden = true;
  img.hidden = false;
  box.hidden = false;
  if (img.getAttribute("src") !== url) img.src = url;
}
$("#f-image-preview-img").addEventListener("error", () => {
  $("#f-image-preview-img").hidden = true;
  $("#f-image-preview-warn").hidden = false;
});
$("#f-image-preview-img").addEventListener("load", () => {
  $("#f-image-preview-img").hidden = false;
  $("#f-image-preview-warn").hidden = true;
});
function convertDriveImage(){
  const converted = driveImageUrl(imageInput.value);
  if (converted) {
    imageInput.value = converted;
    $("#f-image-feedback").textContent = "Link do Drive convertido ✓";
  }
  updateImagePreview();
}
imageInput.addEventListener("paste", () => setTimeout(convertDriveImage, 0));
imageInput.addEventListener("change", convertDriveImage);
imageInput.addEventListener("blur", convertDriveImage);
let imagePreviewTimer = null;
imageInput.addEventListener("input", () => {
  $("#f-image-feedback").textContent = "";
  clearTimeout(imagePreviewTimer);
  imagePreviewTimer = setTimeout(updateImagePreview, 600);
});


async function load(){
  // 1) API
  try {
    const r = await fetch("/api/products", {headers:{accept:"application/json"}});
    if (r.ok) {
      const data = await r.json();
      const list = Array.isArray(data) ? data : data.products;
      if (Array.isArray(list)) {
        products = list; apiAvailable = true;
        $("#mode").innerHTML = "<strong>Modo servidor:</strong> catálogo lido da API (KV). " +
          "Ao salvar, as alterações valem para todos os visitantes.";
        render(); return;
      }
    }
    if (r.status === 404) {
      // KV ainda vazio: a API existe, só não foi populada. Sem isto o admin
      // caía em modo local e a primeira gravação nunca chegava ao servidor.
      apiAvailable = true;
      const local = localStorage.getItem(LS_KEY);
      if (local) { try { products = JSON.parse(local); } catch(e) { products = []; } }
      if (!products.length) {
        try {
          const seed = await fetch("data/products.json");
          if (seed.ok) products = await seed.json();
        } catch(e) {}
      }
      $("#mode").innerHTML = "<strong>Modo servidor:</strong> o banco do catálogo ainda está vazio. " +
        "Confira os itens e salve qualquer item — essa primeira gravação " +
        "popula o banco e passa a valer para todos os visitantes.";
      render(); return;
    }
  } catch(e) {}
  // 2) localStorage
  apiAvailable = false;
  const local = localStorage.getItem(LS_KEY);
  if (local) { try { products = JSON.parse(local); } catch(e) { products = []; } }
  // 3) seed
  if (!products.length) {
    try {
      const r = await fetch("data/products.json");
      if (r.ok) products = await r.json();
    } catch(e) {}
  }
  $("#mode").innerHTML = "<strong>Modo local:</strong> a API/KV ainda não está configurada (ou você abriu o arquivo direto). " +
    "As alterações ficam salvas <strong>neste navegador</strong>. Use <strong>Exportar JSON</strong> para guardar uma cópia " +
    "e veja no README como ativar o modo servidor no Cloudflare Pages.";
  render();
}

async function persist(){
  localStorage.setItem(LS_KEY, JSON.stringify(products));
  if (!apiAvailable) { feedback("Salvo neste navegador (modo local)."); return; }
  try {
    const r = await fetch("/api/products", {
      method: "POST",
      headers: authHeaders(),
      body: JSON.stringify({products})
    });
    const data = await r.json().catch(() => ({}));
    if (r.ok) feedback("Salvo no servidor! O catálogo público já está atualizado.");
    else if (r.status === 401) { feedback("Sessão expirada. Cópia local guardada."); sessionExpired(); }
    else feedback("Servidor recusou: " + (data.error || r.status) + ". Cópia local guardada.");
  } catch(e) {
    feedback("Não consegui falar com a API. Cópia local guardada — tente de novo.");
  }
}

function render(){
  const visible = products.map((p,i) => ({p,i}))
    .filter(({p}) => matchesSearch(catalogSearch, [p.name, p.category, p.description]));
  $("#count").textContent = catalogSearch
    ? `${visible.length} de ${products.length}` : products.length;
  const empty = $("#catalog-empty");
  empty.hidden = visible.length > 0;
  empty.textContent = catalogSearch
    ? `Nenhum item encontrado para "${catalogSearch}".`
    : "Nenhum item no catálogo ainda.";
  const pg = paginate(visible, catalogPage);
  catalogPage = pg.page;
  renderPagination("#catalog-pagination", pg, "do catálogo",
    page => { catalogPage = page; render(); });
  $("#rows").innerHTML = pg.items.map(({p,i}) => `<tr class="${p.active===false ? "inactive" : ""}">
    <td><strong>${esc(p.name)}</strong>${p.featured ? " ⭐" : ""}${p.active===false ? '<span class="pill-off">Desativado</span>' : ""}${p.instagramUrl ? ` <a href="${esc(p.instagramUrl)}" target="_blank" rel="noopener" title="Ver post no Instagram">📷</a>` : ""}</td>
    <td>${esc(p.category)}</td>
    <td>${p.priceFrom && p.price!=null ? "a partir de " : ""}${money(p.price)}</td>
    <td><div class="row-actions">
      <button type="button" class="btn btn-secondary btn-small" data-edit="${i}">Editar</button>
      <button type="button" class="btn btn-danger btn-small" data-del="${i}">Excluir</button>
    </div></td></tr>`).join("");
  document.querySelectorAll("[data-edit]").forEach(b => b.onclick = () => edit(+b.dataset.edit));
  document.querySelectorAll("[data-del]").forEach(b => b.onclick = async () => {
    const p = products[+b.dataset.del];
    if (!confirm(`Excluir "${p.name}" do catálogo?`)) return;
    products.splice(+b.dataset.del, 1); render(); await persist();
  });
}

function slug(s){
  return s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g,"")
    .replace(/[^a-z0-9]+/g,"-").replace(/^-|-$/g,"") || "item-" + Date.now();
}

function edit(i){
  const p = products[i];
  $("#f-id").value = p.id; $("#f-name").value = p.name || "";
  $("#f-category").value = p.category || "";
  $("#f-price").value = p.price ?? ""; $("#f-image").value = p.image || "";
  $("#f-instagram").value = p.instagramUrl || "";
  $("#f-active").checked = p.active !== false;
  $("#f-color").value = /^#[0-9a-f]{6}$/i.test(p.color||"") ? p.color : "#7C3AED";
  $("#f-pricefrom").checked = !!p.priceFrom; $("#f-featured").checked = !!p.featured;
  $("#f-description").value = p.description || "";
  $("#f-image-feedback").textContent = ""; updateImagePreview();
  $("#form-title").textContent = "Editar: " + p.name;
  $("#cancel-edit").hidden = false;
  $("#form").scrollIntoView({behavior:"smooth"});
}

function resetForm(){
  $("#form").reset(); $("#f-id").value = ""; $("#f-color").value = "#7C3AED";
  $("#f-pricefrom").checked = true; $("#f-active").checked = true;
  $("#f-image-feedback").textContent = ""; updateImagePreview();
  $("#form-title").textContent = "Cadastrar nova impressão";
  $("#cancel-edit").hidden = true;
}
$("#cancel-edit").onclick = resetForm;

$("#form").addEventListener("submit", async e => {
  e.preventDefault();
  convertDriveImage();
  const insta = $("#f-instagram").value.trim();
  if (insta && !/^https:\/\/(www\.)?instagram\.com\//.test(insta)) {
    feedback("Link do Instagram inválido: use uma URL https://www.instagram.com/… ou deixe vazio.");
    $("#f-instagram").focus(); return;
  }
  const priceRaw = $("#f-price").value.trim();
  const item = {
    id: $("#f-id").value || slug($("#f-name").value),
    name: $("#f-name").value.trim(),
    category: $("#f-category").value.trim(),
    price: priceRaw === "" ? null : Number(priceRaw),
    priceFrom: $("#f-pricefrom").checked,
    description: $("#f-description").value.replace(/\r\n?/g, "\n"),
    image: $("#f-image").value.trim(),
    instagramUrl: $("#f-instagram").value.trim(),
    active: $("#f-active").checked,
    featured: $("#f-featured").checked,
    color: $("#f-color").value
  };
  const idx = products.findIndex(p => p.id === item.id);
  if (idx >= 0) products[idx] = item;
  else { products.unshift(item); catalogSearch = ""; catalogPage = 1; clearSearch("#catalog-search"); }
  resetForm(); render(); await persist();
});

$("#export").onclick = () => {
  const blob = new Blob([JSON.stringify(products, null, 2)], {type:"application/json"});
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob); a.download = "products.json"; a.click();
  URL.revokeObjectURL(a.href);
};

$("#import-file").addEventListener("change", async e => {
  const file = e.target.files[0]; if (!file) return;
  try {
    const data = JSON.parse(await file.text());
    const list = Array.isArray(data) ? data : data.products;
    if (!Array.isArray(list)) throw new Error("formato inválido");
    products = list; catalogSearch = ""; catalogPage = 1; clearSearch("#catalog-search");
    render(); await persist();
    feedback(`Importados ${list.length} itens.`);
  } catch(err) { feedback("Arquivo inválido: " + err.message); }
  e.target.value = "";
});

$("#reload").onclick = load;
bindSearch("#catalog-search", v => { catalogSearch = v; catalogPage = 1; render(); });

// --- Login: e-mail + código de 6 dígitos (sessão de 7 dias em cookie
// HttpOnly). A senha antiga continua como acesso de emergência.
const loginFeedback = msg => { $("#login-feedback").textContent = msg; };
let loginEmail = "";
let resendTimer = null;

function showLoginStep(step){
  $("#email-form").hidden = step !== "email";
  $("#code-form").hidden = step !== "code";
}
function startResendCooldown(seconds){
  const btn = $("#resend-btn");
  clearInterval(resendTimer);
  let left = seconds;
  const tick = () => {
    btn.disabled = left > 0;
    btn.textContent = left > 0 ? `Reenviar código (${left}s)` : "Reenviar código";
    if (left <= 0) clearInterval(resendTimer);
    left--;
  };
  tick();
  resendTimer = setInterval(tick, 1000);
}
async function requestCode(email){
  const r = await fetch("/api/auth/request-code", {
    method: "POST", headers: {"content-type": "application/json"},
    body: JSON.stringify({email})
  });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(data.error || "Não consegui enviar o código agora.");
  return data;
}
async function enterAdmin(label){
  sessionExpiredShown = false;
  $("#logged-user").textContent = label ? `Logado como ${label}` : "";
  $("#login-panel").hidden = true;
  $("#admin-area").hidden = false;
  await load();
  loadOrders();
  loadJobs();
  loadOrcamentos();
  loadOrcOptions();
  // Calculadora e Pix leem /api/settings: antes do login a leitura dá 401,
  // então relê agora que há sessão (senão aparelho novo mostra vazio/padrão
  // e o primeiro toque salvaria por cima do que já está no servidor).
  if (typeof window.loadCalcSettings === "function") window.loadCalcSettings();
  if (typeof loadPixSettings === "function") loadPixSettings();
}
$("#email-form").addEventListener("submit", async e => {
  e.preventDefault();
  const btn = $("#email-btn"); btn.disabled = true;
  loginFeedback("Enviando o código…");
  try {
    loginEmail = $("#login-email").value.trim().toLowerCase();
    const data = await requestCode(loginEmail);
    $("#code-email-label").textContent = loginEmail;
    $("#login-code").value = "";
    showLoginStep("code");
    startResendCooldown(data.retryAfterSeconds || 60);
    loginFeedback(data.message ||
      "Se o e-mail estiver autorizado, enviamos um código de 6 dígitos.");
    $("#login-code").focus();
  } catch(err) {
    loginFeedback(err.message || "Não consegui falar com o servidor. Tente de novo.");
  } finally { btn.disabled = false; }
});
$("#code-form").addEventListener("submit", async e => {
  e.preventDefault();
  const btn = $("#code-btn"); btn.disabled = true;
  loginFeedback("Conferindo o código…");
  try {
    const r = await fetch("/api/auth/verify", {
      method: "POST", headers: {"content-type": "application/json"},
      body: JSON.stringify({email: loginEmail, code: $("#login-code").value.trim()})
    });
    const data = await r.json().catch(() => ({}));
    if (r.ok) {
      localStorage.setItem("lootbox3d-admin-email", loginEmail);
      loginFeedback("");
      await enterAdmin(data.email || loginEmail);
    } else {
      loginFeedback(data.error || "Código inválido ou expirado. Peça um novo código.");
      $("#login-code").select();
    }
  } catch(err) {
    loginFeedback("Não consegui falar com o servidor. Tente de novo.");
  } finally { btn.disabled = false; }
});
$("#resend-btn").onclick = async () => {
  startResendCooldown(60);
  loginFeedback("Enviando um novo código…");
  try {
    const data = await requestCode(loginEmail);
    loginFeedback(data.message ||
      "Se o e-mail estiver autorizado, enviamos um novo código.");
  } catch(err) {
    loginFeedback(err.message || "Não consegui reenviar agora. Tente de novo.");
  }
};
$("#change-email-btn").onclick = () => {
  clearInterval(resendTimer);
  showLoginStep("email");
  loginFeedback("");
  $("#login-email").focus();
};

// Acesso de emergência com a senha antiga (ADMIN_PASSWORD).
async function tryPasswordLogin(password) {
  const r = await fetch("/api/auth", {method: "POST",
    headers: {"x-admin-password": password}});
  return r.ok;
}
$("#login-form").addEventListener("submit", async e => {
  e.preventDefault();
  const btn = $("#login-btn"); btn.disabled = true;
  loginFeedback("Validando…");
  try {
    if (await tryPasswordLogin(passwordInput.value)) {
      sessionStorage.setItem("lootbox3d-admin-password", passwordInput.value);
      loginFeedback("");
      await enterAdmin("admin (senha de emergência)");
    } else {
      loginFeedback("Senha incorreta. Tente de novo.");
    }
  } catch(err) {
    loginFeedback("Não consegui falar com o servidor. Tente de novo.");
  } finally { btn.disabled = false; }
});
$("#logout").onclick = async () => {
  try { await fetch("/api/auth/logout", {method: "POST"}); } catch(e) {}
  sessionStorage.removeItem("lootbox3d-admin-password");
  passwordInput.value = "";
  $("#admin-area").hidden = true;
  $("#login-panel").hidden = false;
  showLoginStep("email");
  loginFeedback("Você saiu do admin.");
};
// Ao abrir: se já há sessão válida neste aparelho, entra direto;
// senão, tenta a senha de emergência guardada nesta aba.
(async () => {
  const remembered = localStorage.getItem("lootbox3d-admin-email");
  if (remembered) $("#login-email").value = remembered;
  try {
    const r = await fetch("/api/auth/me", {headers: {accept: "application/json"}});
    if (r.ok) {
      const data = await r.json().catch(() => ({}));
      await enterAdmin(data.email || "admin");
      return;
    }
  } catch(e) {}
  const saved = sessionStorage.getItem("lootbox3d-admin-password");
  if (saved) {
    passwordInput.value = saved;
    try {
      if (await tryPasswordLogin(saved)) {
        await enterAdmin("admin (senha de emergência)");
      }
    } catch(e) {}
  }
})();

// ================= Pedidos + Controle de Impressões =================
let orders = [], jobs = [];
let ordersFilter = "", jobsFilter = "";
let ordersSearch = "", jobsSearch = "";
let ordersPage = 1, jobsPage = 1;
const waDigits = raw => {
  let d = String(raw || "").replace(/\D/g, "");
  if (d.length === 11) d = "55" + d;
  return d.length >= 12 ? d : "";
};
const fmtDate = iso => iso ? new Date(iso).toLocaleString("pt-BR",
  {day:"2-digit",month:"2-digit",hour:"2-digit",minute:"2-digit"}) : "";

// Abas
document.querySelectorAll(".tab").forEach(t => t.onclick = () => {
  document.querySelectorAll(".tab").forEach(x => x.classList.toggle("active", x === t));
  ["catalogo","pedidos","impressoes","orcamentos","calculadora"].forEach(name =>
    $("#tab-" + name).hidden = name !== t.dataset.tab);
});
function showTab(name){
  document.querySelector(`.tab[data-tab="${name}"]`)?.click();
}

// ---- Pedidos ----
async function loadOrders(){
  try {
    const r = await fetch("/api/orders", {headers: authHeaders()});
    if (r.status === 401) { sessionExpired(); orders = []; renderOrders(); return; }
    if (!r.ok) throw new Error(r.status);
    orders = (await r.json()).orders || [];
  } catch(e) {
    $("#orders-feedback").textContent = "Não consegui carregar os pedidos do servidor.";
    orders = [];
  }
  renderOrders();
}
async function persistOrders(){
  try {
    const r = await fetch("/api/orders", {method:"PUT", headers:authHeaders(),
      body: JSON.stringify({orders})});
    if (r.status === 401) { sessionExpired(); renderOrders(); return; }
    if (!r.ok) throw new Error(r.status);
    $("#orders-feedback").textContent = "Pedidos salvos no servidor.";
  } catch(e) {
    $("#orders-feedback").textContent = "Não consegui salvar os pedidos. Tente de novo.";
  }
  renderOrders();
}
const ORDER_STATUS = ["novo","em conversa","aprovado","recusado","concluído"];
function renderOrders(){
  const novos = orders.filter(o => o.status === "novo").length;
  const badge = $("#orders-count");
  badge.hidden = !novos; badge.textContent = novos;
  const visibleOrders = orders.map((o,i) => ({o,i}))
    .filter(({o}) => (!ordersFilter || o.status === ordersFilter) &&
      matchesSearch(ordersSearch, [o.name, o.product], [o.whatsapp]));
  $("#orders-total").textContent = (ordersFilter || ordersSearch)
    ? `${visibleOrders.length} de ${orders.length}` : orders.length;
  const ordersEmpty = $("#orders-empty");
  ordersEmpty.hidden = visibleOrders.length > 0;
  ordersEmpty.textContent = ordersSearch
    ? `Nenhum pedido encontrado para "${ordersSearch}".`
    : ordersFilter ? "Nenhum pedido com esse status." : "Nenhum pedido ainda.";
  const ordersPg = paginate(visibleOrders, ordersPage);
  ordersPage = ordersPg.page;
  renderPagination("#orders-pagination", ordersPg, "dos pedidos",
    p => { ordersPage = p; renderOrders(); });
  $("#orders-rows").innerHTML = ordersPg.items.map(({o,i}) => {
    const wa = waDigits(o.whatsapp);
    const msg = encodeURIComponent(
      `Oi, ${o.name}! Aqui é da Loot Box 3D 🎮 Recebemos seu pedido pelo site: ` +
      `${o.quantity}x ${o.product}. Vamos combinar pagamento e entrega?`);
    return `<tr>
      <td><strong>${esc(o.product)}</strong> × ${o.quantity}<br>
        <span class="muted">${fmtDate(o.createdAt)}</span>
        ${o.notes ? `<br><span class="muted">${esc(o.notes)}</span>` : ""}</td>
      <td><strong>${esc(o.name)}</strong><br><span class="muted">${esc(o.whatsapp)}</span></td>
      <td><select class="status-select" data-order-status="${i}" aria-label="Status do pedido">
        ${ORDER_STATUS.map(s => `<option ${s===o.status?"selected":""}>${s}</option>`).join("")}
      </select></td>
      <td><div class="row-actions">
        ${wa ? `<a class="btn btn-cta btn-small" target="_blank" rel="noopener"
          href="https://wa.me/${wa}?text=${msg}">WhatsApp</a>` : ""}
        <button type="button" class="btn btn-secondary btn-small" data-order-job="${i}">Virar trabalho</button>
        <button type="button" class="btn btn-danger btn-small" data-order-del="${i}">Excluir</button>
      </div></td></tr>`;
  }).join("");
  document.querySelectorAll("[data-order-status]").forEach(sel =>
    sel.onchange = async () => {
      orders[+sel.dataset.orderStatus].status = sel.value;
      await persistOrders();
    });
  document.querySelectorAll("[data-order-del]").forEach(b => b.onclick = async () => {
    const o = orders[+b.dataset.orderDel];
    if (!confirm(`Excluir o pedido de ${o.name} (${o.product})?`)) return;
    orders.splice(+b.dataset.orderDel, 1);
    await persistOrders();
  });
  document.querySelectorAll("[data-order-job]").forEach(b => b.onclick = async () => {
    const o = orders[+b.dataset.orderJob];
    jobs.unshift({
      id: "job-" + Date.now().toString(36),
      cliente: o.name, telefone: o.whatsapp, produto: o.product,
      quantidade: o.quantity, material: "", cor: "",
      valorTotalCents: 0, valorPagoCents: 0, status: "orçamento",
      prazo: null, linkCobranca: "", observacoes: o.notes || "",
    codigo: Math.random().toString(36).slice(2,8) + Math.random().toString(36).slice(2,6),
      createdAt: new Date().toISOString()
    });
    o.status = "aprovado";
    jobsPage = 1; jobsFilter = ""; $("#jobs-filter").value = "";
    jobsSearch = ""; clearSearch("#jobs-search");
    await persistJobs(); await persistOrders();
    showTab("impressoes");
    $("#jobs-feedback").textContent =
      `Trabalho criado a partir do pedido de ${o.name}. Complete valor, material e prazo.`;
    editJob(0);
  });
}
$("#orders-reload").onclick = loadOrders;
$("#orders-filter").onchange = e => { ordersFilter = e.target.value; ordersPage = 1; renderOrders(); };
bindSearch("#orders-search", v => { ordersSearch = v; ordersPage = 1; renderOrders(); });

// ---- Impressões (controle migrado) ----
async function loadJobs(){
  try {
    const r = await fetch("/api/jobs", {headers: authHeaders()});
    if (r.status === 401) { sessionExpired(); jobs = []; renderJobs(); return; }
    if (!r.ok) throw new Error(r.status);
    jobs = (await r.json()).jobs || [];
  } catch(e) {
    $("#jobs-feedback").textContent = "Não consegui carregar os trabalhos do servidor.";
    jobs = [];
  }
  renderJobs();
}
async function persistJobs(){
  let ok = false;
  try {
    const r = await fetch("/api/jobs", {method:"PUT", headers:authHeaders(),
      body: JSON.stringify({jobs})});
    if (r.status === 401) { sessionExpired(); renderJobs(); return false; }
    if (!r.ok) throw new Error(r.status);
    const data = await r.json().catch(() => null);
    if (data && Array.isArray(data.jobs)) jobs = data.jobs;
    $("#jobs-feedback").textContent = "Trabalhos salvos no servidor.";
    ok = true;
  } catch(e) {
    $("#jobs-feedback").textContent = "Não consegui salvar os trabalhos. Tente de novo.";
  }
  renderJobs();
  return ok;
}
const JOB_STATUS = ["orçamento","fila","imprimindo","pronto","entregue"];
function chargeMessage(j){
  const falta = Math.max(0, (j.valorTotalCents||0) - (j.valorPagoCents||0));
  const valor = money(falta/100);
  return "📦 *Loot Box 3D*\n===================\n" +
    `🎮 *${j.produto}*\n💰 *${valor}*\n===================\n` +
    (j.linkCobranca ? `🔗 ${j.linkCobranca}` : "");
}
function renderJobs(){
  const aReceber = jobs.reduce((s,j) =>
    s + Math.max(0,(j.valorTotalCents||0)-(j.valorPagoCents||0)), 0) / 100;
  const recebido = jobs.reduce((s,j) => s + (j.valorPagoCents||0), 0) / 100;
  const producao = jobs.filter(j => ["fila","imprimindo"].includes(j.status)).length;
  const prontos = jobs.filter(j => j.status === "pronto").length;
  $("#jobs-summary").innerHTML =
    `<div><span>A receber</span><strong>${money(aReceber)}</strong></div>` +
    `<div><span>Recebido</span><strong>${money(recebido)}</strong></div>` +
    `<div><span>Em produção</span><strong>${producao}</strong></div>` +
    `<div><span>Prontos</span><strong>${prontos}</strong></div>`;
  const visibleJobs = jobs.map((j,i) => ({j,i}))
    .filter(({j}) => (!jobsFilter || j.status === jobsFilter) &&
      matchesSearch(jobsSearch, [j.cliente, j.produto, j.material, j.cor], [j.telefone]));
  $("#jobs-count").textContent = (jobsFilter || jobsSearch)
    ? `${visibleJobs.length} de ${jobs.length}` : jobs.length;
  const jobsEmpty = $("#jobs-empty");
  jobsEmpty.hidden = visibleJobs.length > 0;
  jobsEmpty.textContent = jobsSearch
    ? `Nenhum trabalho encontrado para "${jobsSearch}".`
    : jobsFilter ? "Nenhum trabalho com esse status." : "Nenhum trabalho ainda.";
  const jobsPg = paginate(visibleJobs, jobsPage);
  jobsPage = jobsPg.page;
  renderPagination("#jobs-pagination", jobsPg, "dos trabalhos",
    p => { jobsPage = p; renderJobs(); });
  $("#jobs-rows").innerHTML = jobsPg.items.map(({j,i}) => {
    const falta = Math.max(0,(j.valorTotalCents||0)-(j.valorPagoCents||0)) / 100;
    const wa = waDigits(j.telefone);
    const cobrar = wa && falta > 0
      ? `<a class="btn btn-cta btn-small" target="_blank" rel="noopener"
           href="https://wa.me/${wa}?text=${encodeURIComponent(chargeMessage(j))}">Cobrar</a>` : "";
    return `<tr>
      <td><strong>${esc(j.cliente)}</strong><br>${esc(j.produto)} × ${j.quantidade}
        ${j.material || j.cor ? `<br><span class="muted">${esc([j.material,j.cor].filter(Boolean).join(" · "))}</span>` : ""}
        ${j.prazo ? `<br><span class="muted">Prazo: ${j.prazo.split("-").reverse().join("/")}</span>` : ""}
        ${j.observacoes ? `<br><span class="muted">${esc(j.observacoes)}</span>` : ""}</td>
      <td><select class="status-select" data-job-status="${i}" aria-label="Status do trabalho">
        ${JOB_STATUS.map(s => `<option ${s===j.status?"selected":""}>${s}</option>`).join("")}
      </select></td>
      <td>Total ${money((j.valorTotalCents||0)/100)}<br>
        <span class="muted">Pago ${money((j.valorPagoCents||0)/100)}</span>
        ${falta > 0 ? `<br><strong>Falta ${money(falta)}</strong>` : `<br><span class="status-pill">Quitado</span>`}</td>
      <td><div class="row-actions">
        ${cobrar}
        ${falta > 0 ? `<button type="button" class="btn btn-secondary btn-small" data-job-pix="${i}">💠 Pix QR</button>
        <button type="button" class="btn btn-secondary btn-small" data-job-copy="${i}">Copiar cobrança</button>
        <button type="button" class="btn btn-secondary btn-small" data-job-paid="${i}">Marcar pago</button>` : ""}
        <button type="button" class="btn btn-secondary btn-small" data-job-track="${i}">📍 Acompanhamento</button>
        <button type="button" class="btn btn-secondary btn-small" data-job-edit="${i}">Editar</button>
        <button type="button" class="btn btn-danger btn-small" data-job-del="${i}">Excluir</button>
      </div></td></tr>`;
  }).join("");
  document.querySelectorAll("[data-job-status]").forEach(sel =>
    sel.onchange = async () => {
      jobs[+sel.dataset.jobStatus].status = sel.value;
      await persistJobs();
    });
  document.querySelectorAll("[data-job-track]").forEach(b =>
    b.onclick = async () => {
      const j = jobs[+b.dataset.jobTrack];
      if (!j.codigo) {
        j.codigo = Math.random().toString(36).slice(2,8) + Math.random().toString(36).slice(2,6);
        await persistJobs();
      }
      const link = location.origin + "/acompanhar.html?c=" + j.codigo;
      const msg = `Oi, ${j.cliente.split(" ")[0]}! 🎮 Aqui é da Loot Box 3D.\n` +
        `Tu podes acompanhar teu pedido (${j.produto}) por este link:\n${link}`;
      const wa = waDigits(j.telefone);
      if (wa && confirm("Abrir o WhatsApp do cliente com o link de acompanhamento?\n\nCancelar copia o link.")) {
        window.open(`https://wa.me/${wa}?text=${encodeURIComponent(msg)}`, "_blank");
      } else {
        try { await navigator.clipboard.writeText(link); } catch (e) {}
        $("#jobs-feedback").textContent = "Link de acompanhamento copiado: " + link;
      }
    });
  document.querySelectorAll("[data-job-edit]").forEach(b =>
    b.onclick = () => editJob(+b.dataset.jobEdit));
  document.querySelectorAll("[data-job-del]").forEach(b => b.onclick = async () => {
    const j = jobs[+b.dataset.jobDel];
    if (!confirm(`Excluir o trabalho "${j.produto}" de ${j.cliente}?`)) return;
    jobs.splice(+b.dataset.jobDel, 1);
    await persistJobs();
  });
  document.querySelectorAll("[data-job-paid]").forEach(b => b.onclick = async () => {
    const j = jobs[+b.dataset.jobPaid];
    j.valorPagoCents = j.valorTotalCents;
    await persistJobs();
  });
  document.querySelectorAll("[data-job-pix]").forEach(b =>
    b.onclick = () => openPixModal(jobs[+b.dataset.jobPix]));
  document.querySelectorAll("[data-job-copy]").forEach(b => b.onclick = async () => {
    try {
      await navigator.clipboard.writeText(chargeMessage(jobs[+b.dataset.jobCopy]));
      $("#jobs-feedback").textContent = "Mensagem de cobrança copiada.";
    } catch(e) {
      $("#jobs-feedback").textContent = "Não consegui copiar automaticamente.";
    }
  });
}
function editJob(i){
  const j = jobs[i]; if (!j) return;
  $("#j-id").value = j.id || "";
  $("#j-cliente").value = j.cliente || "";
  $("#j-telefone").value = j.telefone || "";
  $("#j-produto").value = j.produto || "";
  $("#j-quantidade").value = j.quantidade || 1;
  $("#j-material").value = j.material || "";
  $("#j-cor").value = j.cor || "";
  $("#j-total").value = j.valorTotalCents ? (j.valorTotalCents/100).toFixed(2) : "";
  $("#j-pago").value = j.valorPagoCents ? (j.valorPagoCents/100).toFixed(2) : "";
  $("#j-status").value = j.status || "orçamento";
  $("#j-prazo").value = j.prazo || "";
  $("#j-link").value = j.linkCobranca || "";
  $("#j-obs").value = j.observacoes || "";
  $("#job-form-title").textContent = "Editar trabalho: " + j.produto;
  $("#job-cancel").hidden = false;
  $("#job-form").scrollIntoView({behavior:"smooth"});
}
function resetJobForm(){
  $("#job-form").reset(); $("#j-id").value = ""; $("#j-quantidade").value = 1;
  $("#job-form-title").textContent = "Novo trabalho de impressão";
  $("#job-cancel").hidden = true;
}
$("#job-cancel").onclick = resetJobForm;
$("#job-form").addEventListener("submit", async e => {
  e.preventDefault();
  const toCents = v => Math.round((Number(String(v).replace(",",".")) || 0) * 100);
  const job = {
    id: $("#j-id").value || "job-" + Date.now().toString(36),
    cliente: $("#j-cliente").value.trim(),
    telefone: $("#j-telefone").value.trim(),
    produto: $("#j-produto").value.trim(),
    quantidade: Number($("#j-quantidade").value) || 1,
    material: $("#j-material").value.trim(),
    cor: $("#j-cor").value.trim(),
    valorTotalCents: toCents($("#j-total").value),
    valorPagoCents: toCents($("#j-pago").value),
    status: $("#j-status").value,
    prazo: $("#j-prazo").value || null,
    linkCobranca: $("#j-link").value.trim(),
    observacoes: $("#j-obs").value.trim(),
    createdAt: new Date().toISOString()
  };
  const idx = jobs.findIndex(j => j.id === job.id);
  if (idx >= 0) { job.createdAt = jobs[idx].createdAt; job.codigo = jobs[idx].codigo; jobs[idx] = job; }
  else { job.codigo = Math.random().toString(36).slice(2,8) + Math.random().toString(36).slice(2,6);
    jobs.unshift(job); jobsPage = 1; jobsFilter = ""; $("#jobs-filter").value = "";
    jobsSearch = ""; clearSearch("#jobs-search"); }
  resetJobForm();
  await persistJobs();
});
$("#jobs-reload").onclick = loadJobs;
$("#jobs-filter").onchange = e => { jobsFilter = e.target.value; jobsPage = 1; renderJobs(); };
bindSearch("#jobs-search", v => { jobsSearch = v; jobsPage = 1; renderJobs(); });
$("#jobs-export").onclick = () => {
  const blob = new Blob([JSON.stringify(jobs, null, 2)], {type:"application/json"});
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob); a.download = "trabalhos-impressao.json"; a.click();
  URL.revokeObjectURL(a.href);
};
async function importJobsData(data){
  const list = Array.isArray(data) ? data : data.jobs;
  if (!Array.isArray(list) || !list.length) throw new Error("formato inválido");
  // Normaliza registros do app antigo (ids numéricos) e evita duplicar por id.
  const known = new Set(jobs.map(j => String(j.id)));
  let added = 0;
  for (const raw of list) {
    const job = {...raw, id: "mig-" + String(raw.id ?? Math.random().toString(36).slice(2,9))};
    if (known.has(job.id) || known.has(String(raw.id))) continue;
    jobs.push(job); known.add(job.id); added++;
  }
  await persistJobs();
  $("#jobs-backup-feedback").textContent = added
    ? `Importados ${added} trabalho(s) antigo(s).`
    : "Nada novo para importar (já estavam aqui).";
}
$("#jobs-import-btn").onclick = async () => {
  try { await importJobsData(JSON.parse($("#jobs-import-text").value)); }
  catch(e) { $("#jobs-backup-feedback").textContent = "JSON inválido: " + e.message; }
};
$("#jobs-import-file").addEventListener("change", async e => {
  const file = e.target.files[0]; if (!file) return;
  try { await importJobsData(JSON.parse(await file.text())); }
  catch(err) { $("#jobs-backup-feedback").textContent = "Arquivo inválido: " + err.message; }
  e.target.value = "";
});


// ---- Calculadora de preço 3D (mesma lógica do Painel Estratégico) ----
(function initCalculadora() {
  const ids = ["peso","filamento","horas","minutos","margem","consumo","tarifa",
               "impressora","manutencao","vidautil","manual","horatecnica"];
  const fixos = ["filamento","margem","consumo","tarifa","impressora","manutencao","vidautil","horatecnica"];
  const el = id => document.getElementById("c-" + id);
  if (!el("peso")) return;
  const brl = v => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
  const num = id => Math.max(0, parseFloat(String(el(id).value).replace(",", ".")) || 0);
  try {
    const saved = JSON.parse(localStorage.getItem("lootbox-calc") || "{}");
    fixos.forEach(id => { if (saved[id] != null) el(id).value = saved[id]; });
  } catch (e) { /* sem persistência, segue com padrões */ }
  let resumo = "";
  // Só salva no servidor depois de ler os parâmetros salvos (pós-login).
  let settingsLoaded = false;
  function calcular(saveToServer) {
    const tempoH = (num("horas") * 60 + num("minutos")) / 60;
    const material = (num("peso") / 1000) * num("filamento");
    const energia = (num("consumo") / 1000) * tempoH * num("tarifa");
    const vidaUtil = num("vidautil") || 1;
    const desgaste = ((num("impressora") + num("manutencao")) / vidaUtil) * tempoH;
    const custo = material + energia + desgaste;
    const lucro = custo * (num("margem") / 100);
    const mao = (num("manual") / 60) * num("horatecnica");
    const final = custo + lucro + mao;
    const set = (id, v) => { document.getElementById(id).textContent = brl(v); };
    set("r-filamento", material); set("r-energia", energia); set("r-desgaste", desgaste);
    set("r-custo", custo); set("r-lucro", lucro); set("r-mao", mao); set("r-final", final);
    resumo = "🧮 Orçamento Loot Box 3D\n" +
      "Filamento: " + brl(material) + "\nEnergia: " + brl(energia) +
      "\nDesgaste: " + brl(desgaste) + "\nCusto de produção: " + brl(custo) +
      "\nLucro: " + brl(lucro) + "\nMão de obra: " + brl(mao) +
      "\nPreço final sugerido: " + brl(final);
    try {
      const save = {};
      fixos.forEach(id => { save[id] = el(id).value; });
      localStorage.setItem("lootbox-calc", JSON.stringify(save));
      if (!saveToServer || !settingsLoaded) return;
      clearTimeout(window.__calcSaveTimer);
      window.__calcSaveTimer = setTimeout(() => {
        fetch("/api/settings", {method: "PUT",
          headers: {"Content-Type": "application/json", ...(typeof authHeaders === "function" ? authHeaders() : {})},
          body: JSON.stringify({settings: save})}).catch(() => {});
      }, 800);
    } catch (e) { /* ignora */ }
  }
  ids.forEach(id => el(id).addEventListener("input", () => calcular(fixos.includes(id))));
  document.getElementById("calc-reset").addEventListener("click", () => {
    ["peso","horas","minutos","manual"].forEach(id => { el(id).value = 0; });
    calcular(false);
  });
  document.getElementById("calc-copy").addEventListener("click", async () => {
    const fb = document.getElementById("calc-feedback");
    try { await navigator.clipboard.writeText(resumo); fb.textContent = "Resumo copiado ✓"; }
    catch (e) { fb.textContent = "Não consegui copiar automaticamente neste navegador."; }
  });
  calcular(false);
  // Chamado ao abrir (se já há sessão) e de novo após o login (enterAdmin).
  window.loadCalcSettings = function loadCalcSettings() {
    return fetch("/api/settings", {headers: typeof authHeaders === "function" ? authHeaders() : {}})
      .then(r => r.ok ? r.json() : null)
      .then(data => {
        if (!data) return;
        settingsLoaded = true;
        const st = data.settings;
        if (!st) return;
        let mudou = false;
        fixos.forEach(id => { if (st[id] != null && String(el(id).value) !== String(st[id])) { el(id).value = st[id]; mudou = true; } });
        if (mudou) calcular(false);
      }).catch(() => {});
  };
  window.loadCalcSettings();
})();

// ---- Cobrança Pix (copia e cola + QR) ----
const pixSettings = {chave: "", nome: "", cidade: ""};
function pixClean(str, max) {
  return (str || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .replace(/[^A-Za-z0-9 ]/g, "").trim().toUpperCase().slice(0, max) || "LOOT BOX 3D";
}
function pixField(id, value) {
  return id + String(value.length).padStart(2, "0") + value;
}
function pixCrc16(payload) {
  let crc = 0xFFFF;
  for (let i = 0; i < payload.length; i++) {
    crc ^= payload.charCodeAt(i) << 8;
    for (let b = 0; b < 8; b++)
      crc = (crc & 0x8000) ? ((crc << 1) ^ 0x1021) : (crc << 1);
    crc &= 0xFFFF;
  }
  return crc.toString(16).toUpperCase().padStart(4, "0");
}
function pixPayload(valorReais, descricao) {
  const chave = pixSettings.chave.trim();
  const merchant = pixField("00", "BR.GOV.BCB.PIX") + pixField("01", chave) +
    (descricao ? pixField("02", pixClean(descricao, 40)) : "");
  let payload = pixField("00", "01") + pixField("26", merchant) +
    pixField("52", "0000") + pixField("53", "986") +
    pixField("54", valorReais.toFixed(2)) + pixField("58", "BR") +
    pixField("59", pixClean(pixSettings.nome, 25)) +
    pixField("60", pixClean(pixSettings.cidade || "FORTALEZA", 15)) +
    pixField("62", pixField("05", "***")) + "6304";
  return payload + pixCrc16(payload);
}
let pixSettingsLoaded = false;
async function loadPixSettings() {
  try {
    const r = await fetch("/api/settings", {headers: authHeaders()});
    if (!r.ok) return;
    const st = (await r.json()).settings || {};
    // Preserva o que já foi digitado enquanto a leitura não voltava.
    pixSettings.chave = $("#pix-chave").value.trim() || st.pixChave || "";
    pixSettings.nome = $("#pix-nome").value.trim() || st.pixNome || "";
    pixSettings.cidade = $("#pix-cidade").value.trim() || st.pixCidade || "";
    $("#pix-chave").value = pixSettings.chave;
    $("#pix-nome").value = pixSettings.nome;
    $("#pix-cidade").value = pixSettings.cidade;
    pixSettingsLoaded = true;
    if (typeof renderJobs === "function") renderJobs();
  } catch (e) { /* ignora */ }
}
let pixSaveTimer;
function savePixSettings() {
  pixSettings.chave = $("#pix-chave").value.trim();
  pixSettings.nome = $("#pix-nome").value.trim();
  pixSettings.cidade = $("#pix-cidade").value.trim();
  clearTimeout(pixSaveTimer);
  pixSaveTimer = setTimeout(async () => {
    // Nunca salvar antes de ler o servidor: num aparelho novo os campos
    // vazios apagariam a chave/nome/cidade já salvos.
    if (!pixSettingsLoaded) await loadPixSettings();
    if (!pixSettingsLoaded) {
      $("#pix-feedback").textContent = "Não consegui ler os dados salvos; nada foi alterado.";
      return;
    }
    pixSettings.chave = $("#pix-chave").value.trim();
    pixSettings.nome = $("#pix-nome").value.trim();
    pixSettings.cidade = $("#pix-cidade").value.trim();
    try {
      const r = await fetch("/api/settings", {method: "PUT", headers: authHeaders(),
        body: JSON.stringify({settings: {pixChave: pixSettings.chave,
          pixNome: pixSettings.nome, pixCidade: pixSettings.cidade}})});
      $("#pix-feedback").textContent = r.ok
        ? "Chave Pix salva no servidor. ✅" : "Não consegui salvar a chave Pix.";
      if (r.ok && typeof renderJobs === "function") renderJobs();
    } catch (e) { $("#pix-feedback").textContent = "Não consegui salvar a chave Pix."; }
  }, 700);
}
["#pix-chave", "#pix-nome", "#pix-cidade"].forEach(sel => {
  const el = $(sel);
  if (el) el.addEventListener("input", savePixSettings);
});
async function openPixModal(j) {
  const falta = Math.max(0, (j.valorTotalCents || 0) - (j.valorPagoCents || 0)) / 100;
  if (!pixSettingsLoaded) await loadPixSettings();
  if (!pixSettings.chave) {
    alert("Cadastra tua chave Pix no painel Cobrança Pix, logo abaixo da lista de trabalhos.");
    $("#pix-chave")?.focus();
    return;
  }
  const code = pixPayload(falta, "Loot Box 3D " + j.produto);
  $("#pix-modal-info").textContent =
    `${j.produto} — ${j.cliente}: ${money(falta)}`;
  $("#pix-code").value = code;
  $("#pix-modal-feedback").textContent = "";
  try {
    const qr = qrcode(0, "M");
    qr.addData(code);
    qr.make();
    $("#pix-qr").innerHTML = qr.createSvgTag({cellSize: 6, margin: 12, scalable: true});
  } catch (e) { $("#pix-qr").innerHTML = ""; }
  const wa = waDigits(j.telefone);
  const waLink = $("#pix-wa");
  if (wa) {
    const msg = "📦 *Loot Box 3D*\n===================\n" +
      `🎮 *${j.produto}*\n💰 *${money(falta)}*\n===================\n` +
      `💠 Pix copia e cola:\n${code}`;
    waLink.href = `https://wa.me/${wa}?text=${encodeURIComponent(msg)}`;
    waLink.hidden = false;
  } else waLink.hidden = true;
  $("#pix-modal").hidden = false;
  $("#pix-copy").focus();
}
$("#pix-close")?.addEventListener("click", () => { $("#pix-modal").hidden = true; });
$("#pix-modal")?.addEventListener("click", e => {
  if (e.target.id === "pix-modal") $("#pix-modal").hidden = true;
});
$("#pix-copy")?.addEventListener("click", async () => {
  try {
    await navigator.clipboard.writeText($("#pix-code").value);
    $("#pix-modal-feedback").textContent = "Código Pix copiado. ✅";
  } catch (e) {
    $("#pix-code").select();
    document.execCommand("copy");
    $("#pix-modal-feedback").textContent = "Código Pix copiado. ✅";
  }
});
loadPixSettings();

// ---- Orçamentos (CRUD + PDF imprimível) ----
let orcamentos = [];
let orcFilter = "", orcSearch = "", orcPage = 1;
const ORC_STATUS = ["rascunho", "enviado", "aprovado", "recusado"];
// Listas padrão do item: select + "Outro…" (campo livre). Tipos digitados
// ficam salvos no servidor (/api/settings) para os próximos orçamentos,
// valendo para Jayckson e Elba. O valor salvo no item continua texto livre.
const ORC_MATERIAIS_PADRAO = ["PLA", "PLA Premium", "PLA Silk", "PLA Fosco (Matte)",
  "PLA Madeira (Wood)", "PETG", "ABS", "ASA", "TPU (Flexível)", "Nylon", "Resina"];
const ORC_RESOLUCOES_PADRAO = ["0,08 mm", "0,12 mm", "0,16 mm", "0,20 mm", "0,24 mm", "0,28 mm"];
let orcMateriaisCustom = [], orcResolucoesCustom = [];
let orcOptionsLoaded = false;
const orcOptKey = v => String(v || "").trim().toLowerCase()
  .normalize("NFD").replace(/[\u0300-\u036f]/g, "");
// "0,2mm" / "0.2 mm" equivalem ao padrão "0,20 mm".
function orcCanonicalResolucao(v){
  const m = String(v || "").trim().match(/^(\d+(?:[.,]\d+)?)\s*mm$/i);
  if (!m) return null;
  const n = parseFloat(m[1].replace(",", "."));
  return ORC_RESOLUCOES_PADRAO.find(d =>
    Math.abs(parseFloat(d.replace(",", ".")) - n) < 0.0001) || null;
}
function orcMergeOptions(list, values, defaults, canonicalFn){
  let changed = false;
  for (const raw of values || []) {
    const v = String(raw || "").trim().slice(0, 60);
    if (!v || defaults.some(d => orcOptKey(d) === orcOptKey(v))) continue;
    if (canonicalFn && canonicalFn(v)) continue;
    if (list.some(x => orcOptKey(x) === orcOptKey(v))) continue;
    list.push(v); changed = true;
  }
  return changed;
}
const orcMaterialOptions = () => [...ORC_MATERIAIS_PADRAO, ...orcMateriaisCustom];
const orcResolucaoOptions = () => [...ORC_RESOLUCOES_PADRAO, ...orcResolucoesCustom];
function buildOrcOptions(sel, options, placeholder){
  sel.innerHTML = "";
  const add = (value, text) => {
    const o = document.createElement("option");
    o.value = value; o.textContent = text; sel.appendChild(o);
  };
  add("", placeholder);
  options.forEach(v => add(v, v));
  add("__outro__", "Outro… (digitar)");
}
function setOrcField(div, kind, value){
  const sel = div.querySelector(`.oi-${kind}-select`);
  const input = div.querySelector(`.oi-${kind}-custom`);
  const options = kind === "material" ? orcMaterialOptions() : orcResolucaoOptions();
  const raw = String(value || "").trim();
  let match = options.find(o => orcOptKey(o) === orcOptKey(raw));
  if (!match && kind === "resolucao") match = orcCanonicalResolucao(raw);
  if (!raw) { sel.value = ""; input.value = ""; input.hidden = true; }
  else if (match) { sel.value = match; input.value = ""; input.hidden = true; }
  else { sel.value = "__outro__"; input.value = raw; input.hidden = false; }
}
function getOrcField(div, kind){
  const sel = div.querySelector(`.oi-${kind}-select`);
  return sel.value === "__outro__"
    ? div.querySelector(`.oi-${kind}-custom`).value.trim() : sel.value;
}
// Recarrega as opções dos itens já na tela preservando o que foi escolhido/digitado.
function refreshOrcOptionSelects(){
  document.querySelectorAll(".orc-item").forEach(div => {
    const material = getOrcField(div, "material");
    const resolucao = getOrcField(div, "resolucao");
    buildOrcOptions(div.querySelector(".oi-material-select"),
      orcMaterialOptions(), "Selecione o material");
    buildOrcOptions(div.querySelector(".oi-resolucao-select"),
      orcResolucaoOptions(), "Selecione a resolução");
    setOrcField(div, "material", material);
    setOrcField(div, "resolucao", resolucao);
  });
}
// Lê as listas customizadas do servidor. Chamado após o login (enterAdmin):
// antes disso a leitura daria 401 e a lista pareceria vazia.
async function loadOrcOptions(){
  try {
    const r = await fetch("/api/settings", {headers: authHeaders()});
    if (!r.ok) return false;
    const st = (await r.json()).settings || {};
    orcMergeOptions(orcMateriaisCustom,
      Array.isArray(st.orcMateriais) ? st.orcMateriais : [], ORC_MATERIAIS_PADRAO);
    orcMergeOptions(orcResolucoesCustom,
      Array.isArray(st.orcResolucoes) ? st.orcResolucoes : [],
      ORC_RESOLUCOES_PADRAO, orcCanonicalResolucao);
    orcOptionsLoaded = true;
    refreshOrcOptionSelects();
    return true;
  } catch (e) { return false; }
}
// Ao salvar um orçamento, tipos novos digitados entram na lista do servidor
// (PUT mescla: não apaga calculadora nem Pix). Relê antes de gravar para
// não sobrescrever tipos acrescentados no outro aparelho.
async function rememberOrcOptions(itens){
  let changed = false;
  changed = orcMergeOptions(orcMateriaisCustom,
    itens.map(i => i.material), ORC_MATERIAIS_PADRAO) || changed;
  changed = orcMergeOptions(orcResolucoesCustom,
    itens.map(i => i.resolucao), ORC_RESOLUCOES_PADRAO,
    orcCanonicalResolucao) || changed;
  if (!changed) return;
  refreshOrcOptionSelects();
  if (!(await loadOrcOptions())) return; // sem ler o servidor, não sobrescreve
  try {
    await fetch("/api/settings", {method: "PUT", headers: authHeaders(),
      body: JSON.stringify({settings: {orcMateriais: orcMateriaisCustom,
        orcResolucoes: orcResolucoesCustom}})});
  } catch (e) { /* fica na lista desta sessão; tenta de novo no próximo save */ }
}
const orcNumero = o => "#" + String(o.numero || 0).padStart(3, "0");
const orcToCents = v => Math.max(0, Math.round((Number(String(v ?? "").replace(",", ".")) || 0) * 100));
function orcTotals(o){
  const subtotal = (o.itens || []).reduce((s, i) =>
    s + (i.quantidade || 1) * (i.valorUnitarioCents || 0), 0);
  const desconto = Math.min(subtotal, o.descontoCents || 0);
  return {subtotal, desconto, total: subtotal - desconto};
}
function orcValidade(o){
  if (o.validadeData) return o.validadeData.split("-").reverse().join("/");
  if (o.validadeDias > 0 && o.createdAt) {
    const d = new Date(o.createdAt);
    d.setDate(d.getDate() + o.validadeDias);
    return d.toLocaleDateString("pt-BR");
  }
  return "";
}
// Orçamento aprovado vira trabalho(s) na aba Impressões, sem redigitar:
// um trabalho por item (cliente, WhatsApp, produto, quantidade e material
// vêm do orçamento), já na fila. O desconto é rateado entre os itens na
// proporção do subtotal, com os centavos restantes no último item, para a
// soma dos trabalhos fechar exatamente no total do orçamento.
function orcParaTrabalhos(o){
  const itens = (o.itens || []).filter(it => it && it.produto);
  const {subtotal, desconto} = orcTotals(o);
  let descontoRestante = desconto;
  return itens.map((it, idx) => {
    const itemSubtotal = (it.quantidade || 1) * (it.valorUnitarioCents || 0);
    const itemDesconto = idx === itens.length - 1
      ? descontoRestante
      : (subtotal > 0 ? Math.floor(desconto * itemSubtotal / subtotal) : 0);
    descontoRestante -= itemDesconto;
    const detalhes = [
      `Orçamento ${orcNumero(o)}`,
      it.tamanho ? `Tamanho: ${it.tamanho}` : "",
      it.resolucao ? `Resolução: ${it.resolucao}` : "",
      o.observacoes || ""
    ].filter(Boolean).join(" · ");
    return {
      id: "job-" + Date.now().toString(36) +
        Math.random().toString(36).slice(2, 7) + idx,
      cliente: o.cliente, telefone: o.telefone || "", produto: it.produto,
      quantidade: it.quantidade || 1, material: it.material || "", cor: "",
      valorTotalCents: Math.max(0, itemSubtotal - itemDesconto),
      valorPagoCents: 0, status: "fila",
      prazo: null, linkCobranca: "", observacoes: detalhes.slice(0, 1000),
      codigo: Math.random().toString(36).slice(2, 8) +
        Math.random().toString(36).slice(2, 6),
      createdAt: new Date().toISOString()
    };
  });
}
async function loadOrcamentos(){
  try {
    const r = await fetch("/api/orcamentos", {headers: authHeaders()});
    if (r.status === 401) { sessionExpired(); orcamentos = []; renderOrcamentos(); return; }
    if (!r.ok) throw new Error(r.status);
    orcamentos = (await r.json()).orcamentos || [];
    // Tipos já usados em orçamentos salvos também viram opção da lista.
    let optChanged = false;
    optChanged = orcMergeOptions(orcMateriaisCustom,
      orcamentos.flatMap(o => (o.itens || []).map(i => i.material)),
      ORC_MATERIAIS_PADRAO) || optChanged;
    optChanged = orcMergeOptions(orcResolucoesCustom,
      orcamentos.flatMap(o => (o.itens || []).map(i => i.resolucao)),
      ORC_RESOLUCOES_PADRAO, orcCanonicalResolucao) || optChanged;
    if (optChanged) refreshOrcOptionSelects();
  } catch(e) {
    $("#orc-feedback").textContent = "Não consegui carregar os orçamentos do servidor.";
    orcamentos = [];
  }
  renderOrcamentos();
}
async function persistOrcamentos(okMsg){
  try {
    const r = await fetch("/api/orcamentos", {method: "PUT", headers: authHeaders(),
      body: JSON.stringify({orcamentos})});
    if (r.status === 401) { sessionExpired(); renderOrcamentos(); return false; }
    if (!r.ok) throw new Error(r.status);
    const data = await r.json().catch(() => null);
    if (data && Array.isArray(data.orcamentos)) orcamentos = data.orcamentos;
    $("#orc-feedback").textContent = okMsg || "Orçamentos salvos no servidor.";
  } catch(e) {
    $("#orc-feedback").textContent = "Não consegui salvar os orçamentos. Tente de novo.";
    renderOrcamentos();
    return false;
  }
  renderOrcamentos();
  return true;
}
function orcItemRow(item = {}){
  const div = document.createElement("div");
  div.className = "orc-item";
  div.innerHTML = `
    <div class="orc-item-head"><strong>Item</strong>
      <span class="orc-item-subtotal">R$ 0,00</span></div>
    <div class="form-grid">
      <div class="field"><label>Produto *</label>
        <input class="oi-produto" required placeholder="Ex.: Árvore de Natal — Porta-retrato"></div>
      <div class="field"><label>Tamanho (L × C × A)</label>
        <input class="oi-tamanho" placeholder="Ex.: 80 × 60 × 100 mm"></div>
      <div class="field"><label>Material</label>
        <select class="oi-material-select" aria-label="Material de impressão"></select>
        <input class="oi-material-custom" placeholder="Digite o tipo de filamento" aria-label="Outro material" hidden>
        <small class="field-hint">Não achou na lista? Escolha “Outro…” e digite — fica salvo para os próximos orçamentos.</small></div>
      <div class="field"><label>Resolução</label>
        <select class="oi-resolucao-select" aria-label="Resolução de impressão"></select>
        <input class="oi-resolucao-custom" placeholder="Ex.: 0,10 mm" aria-label="Outra resolução" hidden>
        <small class="field-hint">Altura da camada. “Outro…” permite digitar outro valor.</small></div>
      <div class="field"><label>Quantidade</label>
        <input class="oi-quantidade" type="number" min="1" step="1" value="1"></div>
      <div class="field"><label>Valor unitário (R$)</label>
        <input class="oi-valor" type="number" min="0" step="0.01" placeholder="0,00"></div>
    </div>
    <div class="field"><label>Imagem do item (URL, opcional)</label>
      <input class="oi-imagem" type="url" placeholder="Cole o link da imagem ou do Google Drive">
      <small class="field-hint">Link do Drive é convertido automaticamente; a imagem precisa estar compartilhada como “Qualquer pessoa com o link”.</small>
      <small class="oi-imagem-feedback field-feedback" role="status"></small>
      <div class="image-preview oi-preview" hidden><img alt="Pré-visualização do item"></div>
    </div>
    <button type="button" class="btn btn-danger btn-small oi-remove">Remover item</button>`;
  div.querySelector(".oi-produto").value = item.produto || "";
  div.querySelector(".oi-tamanho").value = item.tamanho || "";
  buildOrcOptions(div.querySelector(".oi-material-select"),
    orcMaterialOptions(), "Selecione o material");
  buildOrcOptions(div.querySelector(".oi-resolucao-select"),
    orcResolucaoOptions(), "Selecione a resolução");
  setOrcField(div, "material", item.material);
  setOrcField(div, "resolucao", item.resolucao);
  ["material", "resolucao"].forEach(kind => {
    const sel = div.querySelector(`.oi-${kind}-select`);
    const input = div.querySelector(`.oi-${kind}-custom`);
    sel.addEventListener("change", () => {
      input.hidden = sel.value !== "__outro__";
      if (!input.hidden) input.focus();
    });
  });
  div.querySelector(".oi-quantidade").value = item.quantidade || 1;
  div.querySelector(".oi-valor").value =
    item.valorUnitarioCents ? (item.valorUnitarioCents / 100).toFixed(2) : "";
  div.querySelector(".oi-imagem").value = item.imagem || "";
  const imgInput = div.querySelector(".oi-imagem");
  const preview = () => {
    const url = imgInput.value.trim();
    const box = div.querySelector(".oi-preview");
    box.hidden = !/^https?:\/\//i.test(url);
    if (!box.hidden) box.querySelector("img").src = url;
  };
  const convert = () => {
    const converted = driveImageUrl(imgInput.value);
    if (converted) {
      imgInput.value = converted;
      div.querySelector(".oi-imagem-feedback").textContent = "Link do Drive convertido ✓";
    }
    preview();
  };
  imgInput.addEventListener("paste", () => setTimeout(convert, 0));
  imgInput.addEventListener("change", convert);
  imgInput.addEventListener("blur", convert);
  div.querySelector(".oi-remove").onclick = () => {
    if (document.querySelectorAll(".orc-item").length <= 1) {
      $("#orc-form-feedback").textContent = "O orçamento precisa de pelo menos um item.";
      return;
    }
    div.remove();
    renumberOrcItems();
    updateOrcTotals();
  };
  div.addEventListener("input", updateOrcTotals);
  preview();
  return div;
}
function renumberOrcItems(){
  document.querySelectorAll(".orc-item .orc-item-head strong")
    .forEach((el, i) => el.textContent = "Item " + (i + 1));
}
function readOrcItems(){
  return [...document.querySelectorAll(".orc-item")].map(div => ({
    produto: div.querySelector(".oi-produto").value.trim(),
    tamanho: div.querySelector(".oi-tamanho").value.trim(),
    material: getOrcField(div, "material"),
    resolucao: getOrcField(div, "resolucao"),
    quantidade: Math.max(1, parseInt(div.querySelector(".oi-quantidade").value, 10) || 1),
    valorUnitarioCents: orcToCents(div.querySelector(".oi-valor").value),
    imagem: driveImageUrl(div.querySelector(".oi-imagem").value) ||
      div.querySelector(".oi-imagem").value.trim()
  })).filter(i => i.produto);
}
function updateOrcTotals(){
  let subtotal = 0;
  document.querySelectorAll(".orc-item").forEach(div => {
    const qtd = Math.max(1, parseInt(div.querySelector(".oi-quantidade").value, 10) || 1);
    const sub = qtd * orcToCents(div.querySelector(".oi-valor").value);
    subtotal += sub;
    div.querySelector(".orc-item-subtotal").textContent = money(sub / 100);
  });
  const desconto = Math.min(subtotal, orcToCents($("#o-desconto").value));
  $("#o-subtotal").textContent = money(subtotal / 100);
  $("#o-desconto-view").textContent = desconto ? "− " + money(desconto / 100) : money(0);
  $("#o-total").textContent = money((subtotal - desconto) / 100);
}
function resetOrcForm(){
  $("#orc-form").reset();
  $("#o-id").value = "";
  $("#o-validade-dias").value = 7;
  $("#orc-itens").innerHTML = "";
  $("#orc-itens").appendChild(orcItemRow());
  renumberOrcItems();
  $("#orc-form-title").textContent = "Novo orçamento";
  $("#orc-cancel").hidden = true;
  $("#orc-form-feedback").textContent = "";
  updateOrcTotals();
}
function editOrcamento(i){
  const o = orcamentos[i]; if (!o) return;
  $("#o-id").value = o.id || "";
  $("#o-cliente").value = o.cliente || "";
  $("#o-telefone").value = o.telefone || "";
  $("#o-status").value = o.status || "rascunho";
  $("#o-validade-dias").value = o.validadeDias ?? 7;
  $("#o-validade-data").value = o.validadeData || "";
  $("#o-desconto").value = o.descontoCents ? (o.descontoCents / 100).toFixed(2) : "";
  $("#o-obs").value = o.observacoes || "";
  $("#orc-itens").innerHTML = "";
  (o.itens && o.itens.length ? o.itens : [{}])
    .forEach(item => $("#orc-itens").appendChild(orcItemRow(item)));
  renumberOrcItems();
  $("#orc-form-title").textContent = `Editar orçamento ${orcNumero(o)} — ${o.cliente}`;
  $("#orc-cancel").hidden = false;
  updateOrcTotals();
  $("#orc-form").scrollIntoView({behavior: "smooth"});
}
function renderOrcamentos(){
  const visible = orcamentos.map((o, i) => ({o, i}))
    .filter(({o}) => (!orcFilter || o.status === orcFilter) &&
      matchesSearch(orcSearch,
        [o.cliente, orcNumero(o), ...(o.itens || []).map(i => i.produto)],
        [o.telefone]));
  $("#orc-count").textContent = (orcFilter || orcSearch)
    ? `${visible.length} de ${orcamentos.length}` : orcamentos.length;
  const empty = $("#orc-empty");
  empty.hidden = visible.length > 0;
  empty.textContent = orcSearch
    ? `Nenhum orçamento encontrado para "${orcSearch}".`
    : orcFilter ? "Nenhum orçamento com esse status." : "Nenhum orçamento ainda.";
  const pg = paginate(visible, orcPage);
  orcPage = pg.page;
  renderPagination("#orc-pagination", pg, "dos orçamentos",
    p => { orcPage = p; renderOrcamentos(); });
  $("#orc-rows").innerHTML = pg.items.map(({o, i}) => {
    const {total} = orcTotals(o);
    const wa = waDigits(o.telefone);
    const validade = orcValidade(o);
    const msg = `Oi, ${String(o.cliente || "").split(" ")[0]}! 🎮 Aqui é da Loot Box 3D.\n` +
      `Segue o orçamento ${orcNumero(o)} no valor de ${money(total / 100)}.` +
      (validade ? `\nValidade: até ${validade}.` : "") +
      `\nQualquer dúvida, é só chamar!`;
    return `<tr>
      <td><strong>${orcNumero(o)} — ${esc(o.cliente)}</strong><br>
        <span class="muted">${(o.itens || []).map(it => esc(it.produto)).join(" · ")}</span>
        ${o.createdAt ? `<br><span class="muted">${fmtDate(o.createdAt)}</span>` : ""}
        ${validade ? `<br><span class="muted">Validade: ${validade}</span>` : ""}</td>
      <td><select class="status-select" data-orc-status="${i}" aria-label="Status do orçamento">
        ${ORC_STATUS.map(s => `<option ${s === o.status ? "selected" : ""}>${s}</option>`).join("")}
      </select></td>
      <td><strong>${money(total / 100)}</strong></td>
      <td><div class="row-actions">
        <button type="button" class="btn btn-cta btn-small" data-orc-pdf="${i}">📄 Gerar PDF</button>
        ${wa ? `<a class="btn btn-secondary btn-small" target="_blank" rel="noopener"
          href="https://wa.me/${wa}?text=${encodeURIComponent(msg)}">WhatsApp</a>` : ""}
        ${o.trabalhosCriadosEm
          ? `<button type="button" class="btn btn-secondary btn-small" disabled>Trabalho criado ✓</button>`
          : `<button type="button" class="btn btn-secondary btn-small" data-orc-job="${i}">Virar trabalho</button>`}
        <button type="button" class="btn btn-secondary btn-small" data-orc-edit="${i}">Editar</button>
        <button type="button" class="btn btn-secondary btn-small" data-orc-dup="${i}">Duplicar</button>
        <button type="button" class="btn btn-danger btn-small" data-orc-del="${i}">Excluir</button>
      </div></td></tr>`;
  }).join("");
  document.querySelectorAll("[data-orc-status]").forEach(sel =>
    sel.onchange = async () => {
      orcamentos[+sel.dataset.orcStatus].status = sel.value;
      await persistOrcamentos("Status do orçamento salvo.");
    });
  document.querySelectorAll("[data-orc-edit]").forEach(b =>
    b.onclick = () => editOrcamento(+b.dataset.orcEdit));
  document.querySelectorAll("[data-orc-pdf]").forEach(b =>
    b.onclick = () => printOrcamento(orcamentos[+b.dataset.orcPdf]));
  document.querySelectorAll("[data-orc-dup]").forEach(b => b.onclick = async () => {
    const o = orcamentos[+b.dataset.orcDup];
    const copy = JSON.parse(JSON.stringify(o));
    copy.id = "orc-" + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
    copy.numero = null; // servidor atribui o próximo número
    copy.status = "rascunho";
    copy.trabalhosCriadosEm = null;
    copy.createdAt = new Date().toISOString();
    orcamentos.unshift(copy);
    orcPage = 1;
    await persistOrcamentos("Orçamento duplicado como rascunho (novo número).");
  });
  document.querySelectorAll("[data-orc-job]").forEach(b => b.onclick = async () => {
    const o = orcamentos[+b.dataset.orcJob];
    if (!o || o.trabalhosCriadosEm) return;
    const novos = orcParaTrabalhos(o);
    if (!novos.length) return;
    const {total} = orcTotals(o);
    if (!confirm(`Criar ${novos.length === 1 ? "o trabalho" : novos.length + " trabalhos"} ` +
      `na aba Impressões a partir do orçamento ${orcNumero(o)} de ${o.cliente} ` +
      `(${money(total / 100)})? O orçamento fica como aprovado.`)) return;
    // Relê os trabalhos do servidor antes de gravar, para não sobrescrever
    // trabalho criado no outro aparelho; se a leitura falhar, não grava.
    try {
      const r = await fetch("/api/jobs", {headers: authHeaders()});
      if (!r.ok) throw new Error(r.status);
      jobs = (await r.json()).jobs || [];
    } catch(e) {
      $("#orc-feedback").textContent =
        "Não consegui ler os trabalhos do servidor; nada foi criado. Tente de novo.";
      return;
    }
    const jobsAntes = jobs;
    jobs = [...novos, ...jobs];
    if (!(await persistJobs())) { jobs = jobsAntes; renderJobs(); return; }
    o.status = "aprovado";
    o.trabalhosCriadosEm = new Date().toISOString();
    if (!(await persistOrcamentos(
        `Orçamento ${orcNumero(o)} aprovado e trabalho(s) criado(s) em Impressões.`))) {
      $("#orc-feedback").textContent =
        "Trabalho(s) criado(s) em Impressões, mas não consegui marcar o orçamento. " +
        "Confira lá antes de clicar de novo, para não duplicar.";
    }
    jobsPage = 1; jobsFilter = ""; $("#jobs-filter").value = "";
    jobsSearch = ""; clearSearch("#jobs-search");
    showTab("impressoes");
    $("#jobs-feedback").textContent =
      `${novos.length === 1 ? "Trabalho criado" : novos.length + " trabalhos criados"} ` +
      `do orçamento ${orcNumero(o)} de ${o.cliente}, já na fila. Complete cor e prazo.`;
    if (novos.length === 1) editJob(0);
  });
  document.querySelectorAll("[data-orc-del]").forEach(b => b.onclick = async () => {
    const o = orcamentos[+b.dataset.orcDel];
    if (!confirm(`Excluir o orçamento ${orcNumero(o)} de ${o.cliente}?`)) return;
    orcamentos.splice(+b.dataset.orcDel, 1);
    await persistOrcamentos("Orçamento excluído.");
  });
}
async function printOrcamento(o){
  if (!o) return;
  const {subtotal, desconto, total} = orcTotals(o);
  const validade = orcValidade(o);
  const data = o.createdAt
    ? new Date(o.createdAt).toLocaleDateString("pt-BR")
    : new Date().toLocaleDateString("pt-BR");
  const rows = (o.itens || []).map(it => {
    const detalhes = [
      it.tamanho ? `Tamanho: ${esc(it.tamanho)}` : "",
      it.material ? `Material: ${esc(it.material)}` : "",
      it.resolucao ? `Resolução: ${esc(it.resolucao)}` : ""
    ].filter(Boolean).join("<br>");
    return `<tr>
      <td><div class="orc-doc-item">
        ${it.imagem ? `<img src="${esc(it.imagem)}" alt="">` : ""}
        <div><strong>${esc(it.produto)}</strong>${detalhes ? `<small>${detalhes}</small>` : ""}</div>
      </div></td>
      <td class="num">${it.quantidade}</td>
      <td class="num">${money((it.valorUnitarioCents || 0) / 100)}</td>
      <td class="num"><strong>${money(((it.quantidade || 1) * (it.valorUnitarioCents || 0)) / 100)}</strong></td>
    </tr>`;
  }).join("");
  const box = $("#orcamento-print");
  box.innerHTML = `<article class="orc-doc">
    <header class="orc-doc-head">
      <div class="orc-doc-brand">
        <img src="assets/logo-header.svg" alt="Loot Box 3D">
        <div><h1>Loot Box 3D</h1><p>Orçamento de impressão 3D</p></div>
      </div>
      <div class="orc-doc-meta">Orçamento <strong>${orcNumero(o)}</strong><br>Data: ${data}
        ${validade ? `<br>Validade: até ${validade}` : ""}</div>
    </header>
    <div class="orc-doc-client"><span>Cliente</span><strong>${esc(o.cliente)}</strong></div>
    <table>
      <thead><tr><th>Produto</th><th class="num">Qtd.</th>
        <th class="num">Valor unit.</th><th class="num">Subtotal</th></tr></thead>
      <tbody>${rows}</tbody>
    </table>
    <div class="orc-doc-totals">
      <div><span>Subtotal</span><span>${money(subtotal / 100)}</span></div>
      ${desconto ? `<div><span>Desconto</span><span>− ${money(desconto / 100)}</span></div>` : ""}
      <div class="orc-doc-total"><span>Total</span><span>${money(total / 100)}</span></div>
    </div>
    ${o.observacoes ? `<div class="orc-doc-obs"><strong>Observações</strong><br>${esc(o.observacoes)}</div>` : ""}
    <footer class="orc-doc-foot">
      <span>📧 contato@lootbox3d.com.br</span>
      <span>📷 @lootbox3d_</span>
      <span>🌐 lootbox3d.com.br</span>
    </footer>
  </article>`;
  // Espera as imagens carregarem (máx. 3s) para não imprimir sem foto.
  await Promise.race([
    Promise.all([...box.querySelectorAll("img")].map(img =>
      img.complete ? Promise.resolve()
        : new Promise(res => { img.onload = img.onerror = res; }))),
    new Promise(res => setTimeout(res, 3000))
  ]);
  document.body.classList.add("printing-orcamento");
  box.hidden = false;
  // Nome padrão do PDF: [Produto]-[cliente] (o navegador usa o título da página).
  const tituloOriginal = document.title;
  const nomeArquivo = [(o.itens && o.itens[0] && o.itens[0].produto) || "Orcamento", o.cliente || ""]
    .map(t => String(t).trim().replace(/[\\/:*?"<>|]/g, ""))
    .filter(Boolean).join("-");
  document.title = nomeArquivo || tituloOriginal;
  const cleanup = () => {
    document.body.classList.remove("printing-orcamento");
    box.hidden = true;
    document.title = tituloOriginal;
    window.removeEventListener("afterprint", cleanup);
  };
  window.addEventListener("afterprint", cleanup);
  window.print();
}
$("#orc-add-item").onclick = () => {
  $("#orc-itens").appendChild(orcItemRow());
  renumberOrcItems();
  updateOrcTotals();
};
$("#o-desconto").addEventListener("input", updateOrcTotals);
$("#orc-cancel").onclick = resetOrcForm;
$("#orc-form").addEventListener("submit", async e => {
  e.preventDefault();
  const itens = readOrcItems();
  if (!itens.length) {
    $("#orc-form-feedback").textContent = "Adicione pelo menos um item com produto.";
    return;
  }
  const orc = {
    id: $("#o-id").value ||
      "orc-" + Date.now().toString(36) + Math.random().toString(36).slice(2, 7),
    cliente: $("#o-cliente").value.trim(),
    telefone: $("#o-telefone").value.trim(),
    status: $("#o-status").value,
    itens,
    descontoCents: orcToCents($("#o-desconto").value),
    validadeDias: Math.max(0, parseInt($("#o-validade-dias").value, 10) || 0),
    validadeData: $("#o-validade-data").value || null,
    observacoes: $("#o-obs").value.trim(),
    createdAt: new Date().toISOString()
  };
  const idx = orcamentos.findIndex(o => o.id === orc.id);
  if (idx >= 0) {
    orc.numero = orcamentos[idx].numero;
    orc.createdAt = orcamentos[idx].createdAt;
    orc.trabalhosCriadosEm = orcamentos[idx].trabalhosCriadosEm || null;
    orcamentos[idx] = orc;
  } else {
    orcamentos.unshift(orc);
    orcPage = 1; orcFilter = ""; $("#orc-filter").value = "";
    orcSearch = ""; clearSearch("#orc-search");
  }
  $("#orc-form-feedback").textContent = "Salvando…";
  if (await persistOrcamentos(idx >= 0
      ? `Orçamento ${orcNumero(orcamentos.find(o => o.id === orc.id) || orc)} atualizado.`
      : "Orçamento salvo no servidor.")) {
    await rememberOrcOptions(itens);
    resetOrcForm();
  } else {
    $("#orc-form-feedback").textContent = "Não consegui salvar. Confira a conexão e tente de novo.";
  }
});
$("#orc-reload").onclick = loadOrcamentos;
$("#orc-filter").onchange = e => { orcFilter = e.target.value; orcPage = 1; renderOrcamentos(); };
bindSearch("#orc-search", v => { orcSearch = v; orcPage = 1; renderOrcamentos(); });
resetOrcForm();
