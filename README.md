# Loot Box 3D — Site do catálogo

Site de divulgação do catálogo de impressões 3D da **Loot Box 3D** (Fortaleza),
com área administrativa para cadastrar, editar e excluir itens.
Feito em HTML/CSS/JS puro (sem build), pronto para **Cloudflare Pages**.

> Peças geek colecionáveis e personalizadas impressas em 3D — do digital para a sua prateleira.
> Instagram: [@lootbox3d_](https://www.instagram.com/lootbox3d_/)

## Estrutura

| Arquivo | O que é |
|---|---|
| `index.html` | Página pública: hero, catálogo com busca e filtro por categoria, sobre, como funciona e contato |
| `admin.html` | Área administrativa do catálogo |
| `assets/styles.css` | Estilos (identidade: Roxo Neon `#7C3AED`, Ciano `#06B6D4`, Amarelo Loot `#FACC15`, fundo `#0F172A`) |
| `assets/app.js` | Catálogo público (lê da API, cai para `data/products.json`, depois para o seed embutido) |
| `assets/admin.js` | Lógica do admin (servidor ou modo local) |
| `data/products.json` | Catálogo inicial (seed) |
| `functions/api/products.js` | API do Cloudflare Pages (Functions + KV) |
| `wrangler.toml` | Configuração do Pages (sem segredos) |

## Rodar localmente

Qualquer servidor estático serve. Exemplos:

```bash
# Python
python3 -m http.server 8000
# ou Node
npx serve .
```

Abra `http://localhost:8000` (site) e `http://localhost:8000/admin.html` (admin).
Localmente o admin roda em **modo local** (salva no navegador), porque a API
só existe no Cloudflare Pages. Para testar a API localmente:
`npx wrangler pages dev .` (com KV local e `.dev.vars` contendo
`ADMIN_PASSWORD=...` — esse arquivo está no `.gitignore`, nunca commite).

## Publicar no Cloudflare Pages

1. Acesse o painel: https://dash.cloudflare.com → **Workers & Pages** →
   **Create** → aba **Pages** → **Connect to Git**.
2. Autorize o **GitHub App da Cloudflare** na conta do GitHub e selecione
   este repositório (`loot-box-3d-site`). Essa autorização é manual, feita
   uma única vez pelo dono das contas.
3. Configuração de build (site estático, sem build):
   - **Framework preset:** None
   - **Build command:** *(deixe vazio)*
   - **Build output directory:** `/` (raiz)
4. Clique em **Save and Deploy**. O site ganha uma URL `*.pages.dev`;
   domínio próprio pode ser ligado depois em **Custom domains**.
5. A cada `git push` na branch `main`, o Pages publica automaticamente.

### Ativar a área administrativa no servidor (KV + senha)

Sem isso o site funciona normalmente com o catálogo de `data/products.json`
e o admin em modo local. Para o admin salvar de verdade (valendo para todos
os visitantes):

1. O KV namespace **`lootbox3d-catalogo`** já foi criado na conta
   (id `860a0fb4c866495cb72881ff00414fef`, também no `wrangler.toml`).
   Se um dia precisar recriar: **Workers & Pages → KV → Create namespace**.
2. No projeto Pages criado: **Settings → Bindings → Add → KV namespace**:
   - **Variable name:** `LOOTBOX_KV`
   - **KV namespace:** o que você acabou de criar
3. Em **Settings → Variables and secrets** do projeto, adicione:
   - **Nome:** `ADMIN_PASSWORD`
   - **Valor:** uma senha forte, só sua (tipo *Secret*). **Nunca** coloque
     essa senha no código ou neste README.
4. Faça um novo deploy (**Deployments → Retry deployment** ou um push
   qualquer) para o binding e a variável entrarem em vigor.
5. Abra `https://SEU-SITE.pages.dev/admin.html`, digite a senha, cadastre
   os itens e salve. Na primeira gravação o catálogo passa a vir do KV;
   para voltar ao seed, basta apagar a chave `products` do namespace.

## Como usar o admin

- **Cadastrar:** preencha nome, categoria, preço (vazio = “sob consulta”),
  descrição, URL de imagem (opcional; sem foto, o card usa a cor escolhida),
  marque “a partir de” e/ou “destaque” e clique em **Salvar item**.
- **Editar/Excluir:** botões na tabela de itens.
- **Exportar JSON:** baixa uma cópia do catálogo (backup / migração).
- **Importar JSON:** carrega um catálogo exportado antes.
- **Modo local** (sem API): as alterações ficam só naquele navegador —
  exporte o JSON para não perder nada e, se quiser publicar manualmente,
  substitua `data/products.json` no repositório pelo arquivo exportado.

## Personalizar

- **Botão de encomenda:** hoje aponta para o Instagram `@lootbox3d_`.
  Quando houver um WhatsApp **comercial** oficial, troque a constante
  `INSTAGRAM` em `assets/app.js` (e os links em `index.html`) pelo
  `https://wa.me/55DDDNUMERO`. Não use número pessoal.
- **Fotos dos produtos:** cadastre a URL da imagem no admin (pode ser uma
  foto hospedada no próprio repositório, ex.: `assets/fotos/robo.jpg`).
- **Categorias e preços de referência:** Chaveiros Geek R$ 15–25 ·
  Miniaturas & Colecionáveis R$ 40–90 · Action Figures R$ 80–180 ·
  Organizadores Temáticos R$ 50–120 · Loot Box Surpresa R$ 60–100.
