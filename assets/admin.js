// Admin do catálogo Loot Box 3D.
// Com API (Cloudflare Pages Functions + KV): salva no servidor, protegido por ADMIN_PASSWORD.
// Sem API: modo local (localStorage) + exportar/importar JSON. Nunca fica travado.
const LS_KEY = "lootbox3d-products";
const $ = s => document.querySelector(s);
const esc = s => String(s ?? "").replace(/[&<>"']/g, c =>
  ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const money = v => v == null ? "Sob consulta" :
  v.toLocaleString("pt-BR", {style:"currency", currency:"BRL"});

let products = [];
let apiAvailable = false;

const passwordInput = $("#password");
passwordInput.value = sessionStorage.getItem("lootbox3d-admin-password") || "";
passwordInput.addEventListener("input", () =>
  sessionStorage.setItem("lootbox3d-admin-password", passwordInput.value));

function feedback(msg){ $("#feedback").textContent = msg; }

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
          "Ao salvar, informe a senha do admin — as alterações valem para todos os visitantes.";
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
        "Confira os itens, informe a senha do admin e salve qualquer item — essa primeira gravação " +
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
  const password = passwordInput.value;
  if (!password) { feedback("Informe a senha do admin para salvar no servidor. Cópia local guardada."); return; }
  try {
    const r = await fetch("/api/products", {
      method: "POST",
      headers: {"content-type":"application/json", "x-admin-password": password},
      body: JSON.stringify({products})
    });
    const data = await r.json().catch(() => ({}));
    if (r.ok) feedback("Salvo no servidor! O catálogo público já está atualizado.");
    else feedback("Servidor recusou: " + (data.error || r.status) + ". Cópia local guardada.");
  } catch(e) {
    feedback("Não consegui falar com a API. Cópia local guardada — tente de novo.");
  }
}

function render(){
  $("#count").textContent = products.length;
  $("#rows").innerHTML = products.map((p,i) => `<tr>
    <td><strong>${esc(p.name)}</strong>${p.featured ? " ⭐" : ""}</td>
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
  $("#f-color").value = /^#[0-9a-f]{6}$/i.test(p.color||"") ? p.color : "#7C3AED";
  $("#f-pricefrom").checked = !!p.priceFrom; $("#f-featured").checked = !!p.featured;
  $("#f-description").value = p.description || "";
  $("#form-title").textContent = "Editar: " + p.name;
  $("#cancel-edit").hidden = false;
  $("#form").scrollIntoView({behavior:"smooth"});
}

function resetForm(){
  $("#form").reset(); $("#f-id").value = ""; $("#f-color").value = "#7C3AED";
  $("#f-pricefrom").checked = true;
  $("#form-title").textContent = "Cadastrar nova impressão";
  $("#cancel-edit").hidden = true;
}
$("#cancel-edit").onclick = resetForm;

$("#form").addEventListener("submit", async e => {
  e.preventDefault();
  const priceRaw = $("#f-price").value.trim();
  const item = {
    id: $("#f-id").value || slug($("#f-name").value),
    name: $("#f-name").value.trim(),
    category: $("#f-category").value.trim(),
    price: priceRaw === "" ? null : Number(priceRaw),
    priceFrom: $("#f-pricefrom").checked,
    description: $("#f-description").value.trim(),
    image: $("#f-image").value.trim(),
    featured: $("#f-featured").checked,
    color: $("#f-color").value
  };
  const idx = products.findIndex(p => p.id === item.id);
  if (idx >= 0) products[idx] = item; else products.unshift(item);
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
    products = list; render(); await persist();
    feedback(`Importados ${list.length} itens.`);
  } catch(err) { feedback("Arquivo inválido: " + err.message); }
  e.target.value = "";
});

$("#reload").onclick = load;

// --- Tela de login: o formulário só aparece após validar a senha no servidor.
async function tryLogin(password) {
  const r = await fetch("api/auth", {method: "POST", headers: {"x-admin-password": password}});
  return r.ok;
}
async function enterAdmin() {
  $("#login-panel").hidden = true;
  $("#admin-area").hidden = false;
  await load();
}
$("#login-form").addEventListener("submit", async e => {
  e.preventDefault();
  const btn = $("#login-btn"); btn.disabled = true;
  $("#login-feedback").textContent = "Validando…";
  try {
    if (await tryLogin(passwordInput.value)) {
      sessionStorage.setItem("lootbox3d-admin-password", passwordInput.value);
      await enterAdmin();
    } else {
      $("#login-feedback").textContent = "Senha incorreta. Tente de novo.";
    }
  } catch(err) {
    $("#login-feedback").textContent = "Não consegui falar com o servidor. Tente de novo.";
  } finally { btn.disabled = false; }
});
$("#logout").onclick = () => {
  sessionStorage.removeItem("lootbox3d-admin-password");
  passwordInput.value = "";
  $("#admin-area").hidden = true;
  $("#login-panel").hidden = false;
  $("#login-feedback").textContent = "Você saiu do admin.";
};
// Sessão já autenticada nesta aba: entra direto, revalidando no servidor.
(async () => {
  const saved = sessionStorage.getItem("lootbox3d-admin-password");
  if (saved) {
    passwordInput.value = saved;
    try { if (await tryLogin(saved)) await enterAdmin(); } catch(e) {}
  }
})();
