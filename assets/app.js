// Catálogo público da Loot Box 3D.
// Ordem de leitura: 1) API (/api/products, Cloudflare Pages + KV)
// 2) data/products.json  3) seed embutido abaixo (funciona até abrindo o arquivo local).
const SEED = [
  {id:"arvore-porta-retrato",name:"Árvore de Natal Porta-Retrato",category:"Miniaturas & Colecionáveis",price:18,priceFrom:false,description:"Árvore de Natal impressa em 3D com espaço para foto — o presente que vira decoração todo ano.",image:"",featured:true,color:"#16A34A"},
  {id:"robo-articulado",name:"Robô Articulado",category:"Miniaturas & Colecionáveis",price:39.9,priceFrom:true,description:"Robozinho com articulações móveis, impresso em PLA. Diversão garantida na prateleira e na mão.",image:"",featured:true,color:"#06B6D4"},
  {id:"porta-papel-pernas",name:"Porta-Papel Higiênico com Pernas Articuladas",category:"Organizadores Temáticos",price:34.1,priceFrom:true,description:"O organizador mais divertido do banheiro: perninhas articuladas que abraçam o rolo.",image:"",featured:false,color:"#7C3AED"},
  {id:"mini-arvore-personalizada",name:"Mini Árvore de Natal Personalizada",category:"Miniaturas & Colecionáveis",price:null,priceFrom:true,description:"Mini árvore decorativa e personalizada — o queridinho do nosso Instagram. Consulte cores e tamanhos.",image:"",featured:true,color:"#DC2626"},
  {id:"chaveiro-geek",name:"Chaveiro Geek Personalizado",category:"Chaveiros Geek",price:15,priceFrom:true,description:"Seu personagem, logo ou símbolo favorito em chaveiro impresso em 3D, em até 4 cores.",image:"",featured:false,color:"#F59E0B"},
  {id:"miniatura-rpg",name:"Miniatura de RPG / Colecionável",category:"Miniaturas & Colecionáveis",price:40,priceFrom:true,description:"Miniaturas para mesa de RPG e coleção, com acabamento manual e opção de pintura.",image:"",featured:false,color:"#7C3AED"},
  {id:"action-figure",name:"Action Figure Sob Encomenda",category:"Action Figures",price:80,priceFrom:true,description:"Seu herói ou vilão favorito em figura colecionável, feita sob demanda no tamanho que você escolher.",image:"",featured:false,color:"#DB2777"},
  {id:"organizador-tematico",name:"Organizador Temático",category:"Organizadores Temáticos",price:50,priceFrom:true,description:"Suportes e organizadores com a cara do seu setup: controles, fones, cartas e muito mais.",image:"",featured:false,color:"#0891B2"},
  {id:"kit-surpresa",name:"Kit Surpresa",category:"Kit Surpresa",price:60,priceFrom:true,description:"Um kit surpresa de peças geek, montado no seu tema favorito.",image:"",featured:true,color:"#7C3AED"}
];
const INSTAGRAM = "https://www.instagram.com/lootbox3d_/";
// CONFIGURÁVEL: quando houver WhatsApp comercial oficial, troque INSTAGRAM pelo link wa.me do negócio.
let products = SEED, activeCategory = "Todas", query = "";
const PAGE_SIZE = 8; // cards de produtos por página
let catalogPage = 1;
const visibleProducts = () => products.filter(p => p.active !== false);

const $ = s => document.querySelector(s);
const money = v => v == null ? "Sob consulta" :
  v.toLocaleString("pt-BR", {style:"currency", currency:"BRL"});
const esc = s => String(s ?? "").replace(/[&<>"']/g, c =>
  ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));

async function loadProducts(){
  for (const url of ["/api/products", "data/products.json"]) {
    try {
      const r = await fetch(url, {headers:{accept:"application/json"}});
      if (!r.ok) continue;
      const data = await r.json();
      const list = Array.isArray(data) ? data : data.products;
      if (Array.isArray(list) && list.length) return list;
    } catch(e) { /* tenta a próxima fonte */ }
  }
  return SEED;
}

function renderFilters(){
  const cats = ["Todas", ...new Set(visibleProducts().map(p => p.category).filter(Boolean))];
  $("#filters").innerHTML = cats.map(c =>
    `<button type="button" class="chip ${c===activeCategory?"active":""}" data-cat="${esc(c)}">${esc(c)}</button>`).join("");
  document.querySelectorAll(".chip").forEach(b => b.onclick = () => {
    activeCategory = b.dataset.cat; catalogPage = 1; renderFilters(); renderGrid();
  });
}

function card(p){
  const color = /^#[0-9a-f]{6}$/i.test(p.color||"") ? p.color : "#7C3AED";
  const priceLabel = (p.priceFrom && p.price!=null ? "a partir de " : "") + money(p.price);
  const media = p.image
    ? `<button type="button" class="card-media-btn" data-lightbox data-src="${esc(p.image)}"
         data-name="${esc(p.name)}" data-price="${esc(priceLabel)}"
         data-description="${esc(encodeURIComponent(p.description || ""))}"
         data-instagram="${/^https:\/\/(www\.)?instagram\.com\//.test(p.instagramUrl||"") ? esc(p.instagramUrl) : ""}"
         aria-label="Ampliar imagem de ${esc(p.name)}">
         <img src="${esc(p.image)}" alt="${esc(p.name)}" loading="lazy">
       </button>`
    : `<span class="initial" aria-hidden="true">${esc((p.name||"?").trim()[0])}</span>`;
  return `<article class="card">
    <div class="card-media" style="background:linear-gradient(135deg,${color},#0F172A 130%)">
      ${media}${p.featured ? '<span class="badge">Destaque</span>' : ""}
    </div>
    <div class="card-body">
      <span class="card-cat">${esc(p.category)}</span>
      <h3>${esc(p.name)}</h3>
      <p class="product-description">${esc(p.description)}</p>
      <div class="price">${p.priceFrom && p.price!=null ? "<small>a partir de</small> " : ""}${money(p.price)}</div>
      ${/^https:\/\/(www\.)?instagram\.com\//.test(p.instagramUrl||"") ? `<a class="card-insta" href="${esc(p.instagramUrl)}" target="_blank" rel="noopener">📷 Ver no Instagram</a>` : ""}
      <button type="button" class="btn" data-order="${esc(p.name)}">Solicitar pedido</button>
    </div>
  </article>`;
}

function renderGrid(){
  const q = query.trim().toLowerCase();
  const list = visibleProducts().filter(p =>
    (activeCategory==="Todas" || p.category===activeCategory) &&
    (!q || `${p.name} ${p.category} ${p.description}`.toLowerCase().includes(q)));
  // Destaques primeiro, mantendo a ordem cadastrada.
  list.sort((a,b) => (b.featured?1:0) - (a.featured?1:0));
  // Paginação: 8 cards por página, recuando se a página atual esvaziar.
  const totalPages = Math.max(1, Math.ceil(list.length / PAGE_SIZE));
  catalogPage = Math.min(Math.max(1, catalogPage), totalPages);
  const start = (catalogPage - 1) * PAGE_SIZE;
  $("#grid").innerHTML = list.slice(start, start + PAGE_SIZE).map(card).join("");
  $("#empty").hidden = list.length > 0;
  $("#catalog-status").textContent =
    `${list.length} ${list.length===1 ? "item" : "itens"} no catálogo` +
    (activeCategory!=="Todas" ? ` em ${activeCategory}` : "");
  renderCatalogPagination(list.length, totalPages);
}

function renderCatalogPagination(total, totalPages){
  const nav = $("#catalog-pagination");
  nav.hidden = totalPages <= 1;
  if (nav.hidden) { nav.innerHTML = ""; return; }
  nav.innerHTML =
    `<button type="button" class="page-btn" data-page="prev" ${catalogPage<=1?"disabled":""}
       aria-label="Página anterior do catálogo">← Anterior</button>
     <span class="page-info" role="status">Página <strong>${catalogPage}</strong> de ${totalPages} · ${total} ${total===1?"item":"itens"}</span>
     <button type="button" class="page-btn" data-page="next" ${catalogPage>=totalPages?"disabled":""}
       aria-label="Próxima página do catálogo">Próxima →</button>`;
  nav.querySelectorAll("[data-page]").forEach(b => b.onclick = () => {
    catalogPage += b.dataset.page === "next" ? 1 : -1;
    renderGrid();
    $("#catalogo").scrollIntoView({behavior:"smooth"});
  });
}

$("#search").addEventListener("input", e => { query = e.target.value; catalogPage = 1; renderGrid(); });
loadProducts().then(list => { products = list; renderFilters(); renderGrid(); });
renderFilters(); renderGrid();

// Lightbox: clique na foto do card amplia; fecha no X, fora da imagem ou com Esc.
const lightbox = $("#lightbox");
let lastFocused = null;
function openLightbox(btn){
  lastFocused = btn;
  const img = $("#lightbox-img");
  img.src = btn.dataset.src;
  img.alt = btn.dataset.name || "";
  $("#lightbox-title").textContent = btn.dataset.name || "";
  $("#lightbox-price").textContent = btn.dataset.price || "";
  let description = "";
  try { description = decodeURIComponent(btn.dataset.description || ""); }
  catch(e) { description = btn.dataset.description || ""; }
  const descriptionEl = $("#lightbox-description");
  descriptionEl.textContent = description;
  descriptionEl.hidden = !description;
  const instaEl = $("#lightbox-insta");
  if (/^https:\/\/(www\.)?instagram\.com\//.test(btn.dataset.instagram || "")) {
    instaEl.href = btn.dataset.instagram;
    instaEl.hidden = false;
  } else {
    instaEl.removeAttribute("href");
    instaEl.hidden = true;
  }
  lightbox.hidden = false;
  document.body.classList.add("no-scroll");
  $("#lightbox-close").focus();
}
function closeLightbox(){
  lightbox.hidden = true;
  $("#lightbox-img").removeAttribute("src");
  $("#lightbox-description").textContent = "";
  $("#lightbox-description").hidden = true;
  $("#lightbox-insta").removeAttribute("href");
  $("#lightbox-insta").hidden = true;
  document.body.classList.remove("no-scroll");
  if (lastFocused) lastFocused.focus();
}
$("#grid").addEventListener("click", e => {
  const btn = e.target.closest("[data-lightbox]");
  if (btn) openLightbox(btn);
});
$("#lightbox-close").addEventListener("click", closeLightbox);
lightbox.addEventListener("click", e => { if (e.target === lightbox) closeLightbox(); });
document.addEventListener("keydown", e => {
  if (e.key === "Escape" && !lightbox.hidden) closeLightbox();
});

// --- Solicitar pedido (modal) ---
function fillOrderProducts(selected){
  const names = [...new Set(visibleProducts().map(p => p.name).filter(Boolean))];
  if (!names.includes("Peça personalizada")) names.push("Peça personalizada");
  $("#o-product").innerHTML = names.map(n =>
    `<option value="${esc(n)}" ${n===selected?"selected":""}>${esc(n)}</option>`).join("");
}
let orderLastFocused = null;
let orderSucceeded = false;
function openOrder(productName, btn){
  orderLastFocused = btn || null;
  fillOrderProducts(productName || "Peça personalizada");
  // Estado limpo: título/subtítulo do formulário voltam (sem resíduo da
  // confirmação) e, se o pedido anterior foi enviado, os campos zeram.
  if (orderSucceeded) { $("#order-form").reset(); orderSucceeded = false; }
  $("#order-title").textContent = "Solicitar pedido";
  $("#order-subtitle").hidden = false;
  $("#order-form").hidden = false;
  $("#order-success").hidden = true;
  $("#order-feedback").textContent = "";
  $("#order-modal").hidden = false;
  document.body.classList.add("no-scroll");
  $("#o-name").focus();
}
function closeOrder(){
  $("#order-modal").hidden = true;
  document.body.classList.remove("no-scroll");
  if (orderLastFocused) orderLastFocused.focus();
}
document.addEventListener("click", e => {
  const btn = e.target.closest("[data-order]");
  if (btn) openOrder(btn.dataset.order, btn);
});
$("#order-close").addEventListener("click", closeOrder);
$("#order-done").addEventListener("click", closeOrder);
$("#order-modal").addEventListener("click", e => { if (e.target.id === "order-modal") closeOrder(); });
document.addEventListener("keydown", e => {
  if (e.key === "Escape" && !$("#order-modal").hidden) closeOrder();
});
// Máscara simples (85) 99999-9999
$("#o-whats").addEventListener("input", e => {
  let d = e.target.value.replace(/\D/g, "");
  if (d.startsWith("55") && d.length > 11) d = d.slice(2);
  d = d.slice(0, 11);
  e.target.value = d.length > 6 ? `(${d.slice(0,2)}) ${d.slice(2,7)}-${d.slice(7)}`
    : d.length > 2 ? `(${d.slice(0,2)}) ${d.slice(2)}`
    : d.length ? `(${d}` : "";
});
$("#order-form").addEventListener("submit", async e => {
  e.preventDefault();
  const name = $("#o-name").value.trim();
  const whatsDigits = $("#o-whats").value.replace(/\D/g, "");
  const fb = $("#order-feedback");
  if (!name) { fb.textContent = "Conta pra gente seu nome 🙂"; $("#o-name").focus(); return; }
  if (whatsDigits.length !== 11 || whatsDigits[2] !== "9") {
    fb.textContent = "Confira o WhatsApp: DDD + 9 dígitos, ex.: (85) 99999-9999.";
    $("#o-whats").focus(); return;
  }
  const btn = $("#order-submit");
  btn.disabled = true; fb.textContent = "Enviando…";
  try {
    const r = await fetch("/api/orders", {
      method: "POST",
      headers: {"content-type": "application/json"},
      body: JSON.stringify({
        name,
        whatsapp: whatsDigits,
        product: $("#o-product").value,
        quantity: Number($("#o-qty").value) || 1,
        notes: $("#o-notes").value.trim(),
        website: $("#o-website").value
      })
    });
    const data = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(data.error || "Não consegui enviar. Tente de novo.");
    // Confirmação: o título vira "Pedido recebido! 🎮" e o subtítulo do
    // formulário some (não faz sentido nessa tela).
    orderSucceeded = true;
    $("#order-title").textContent = "Pedido recebido! 🎮";
    $("#order-subtitle").hidden = true;
    $("#order-form").hidden = true;
    $("#order-success").hidden = false;
    $("#order-done").focus();
  } catch(err) {
    fb.textContent = err.message + " Se preferir, chama a gente no Instagram @lootbox3d_.";
  } finally { btn.disabled = false; }
});
