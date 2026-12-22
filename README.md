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
| `functions/api/products.js` | API do catálogo (Worker + KV) |
| `functions/api/orders.js` | API de pedidos + aviso por e-mail |
| `functions/api/jobs.js` | API do controle de impressões |
| `functions/api/auth.js` | Login do admin por e-mail + código (sessão em cookie) |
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

### Ativar a área administrativa no servidor (KV + login)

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
   - `ADMIN_EMAILS` = e-mails autorizados a entrar no admin, separados
     por vírgula (tipo *Secret*). Se ela não existir, o login usa os
     e-mails de `NOTIFY_EMAILS`.
   - `BREVO_API_KEY` + `NOTIFY_FROM` = provedor que envia o código de
     acesso (mesma configuração do aviso de pedidos, abaixo).
   - `ADMIN_PASSWORD` = senha forte de **emergência** (tipo *Secret*),
     plano B se o login por e-mail falhar. **Nunca** coloque senhas,
     chaves ou e-mails no código ou neste README.
4. Faça um novo deploy (**Deployments → Retry deployment** ou um push
   qualquer) para o binding e as variáveis entrarem em vigor.
5. Abra `https://SEU-SITE/admin.html`, entre com seu e-mail e o código
   recebido, cadastre os itens e salve. Na primeira gravação o catálogo
   passa a vir do KV; para voltar ao seed, basta apagar a chave
   `products` do namespace.

### Login do admin (e-mail + código)

- Na tela do admin, informe seu e-mail: o sistema envia um **código de
  6 dígitos** (válido por **10 minutos**, máx. 5 tentativas) para os
  e-mails autorizados em `ADMIN_EMAILS` (ou `NOTIFY_EMAILS`).
- A resposta é sempre genérica — quem não tem acesso não descobre quais
  e-mails estão autorizados. Há limite de envios (cooldown de 60s e
  teto por hora, por e-mail e por IP).
- Ao confirmar o código, a **sessão fica ativa por 7 dias** neste
  aparelho (cookie `HttpOnly`/`Secure`; no servidor fica só o hash do
  token). O botão **Sair** invalida a sessão no servidor na hora.
- **Acesso de emergência:** em "Entrar com a senha de emergência", a
  senha antiga (`ADMIN_PASSWORD`) continua funcionando — use só se o
  e-mail não chegar ou o provedor estiver fora do ar.

## Como usar o admin

- **Cadastrar:** preencha nome, categoria, preço (vazio = “sob consulta”),
  descrição, URL de imagem (opcional; sem foto, o card usa a cor escolhida),
  URL do post no Instagram (opcional; vira “Ver no Instagram” no card),
  marque “a partir de” e/ou “destaque” e clique em **Salvar item**.
- **Desativar sem excluir:** desmarque “Ativo — exibir no site” e salve: o
  item some do site público (catálogo, busca e pedido), mas continua no
  admin, marcado como desativado, pronto para reativar.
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
  Também dá para **colar o link de compartilhamento do Google Drive** no
  campo “Imagem (URL)”: o admin converte automaticamente para o link
  direto (`lh3.googleusercontent.com/d/…`) e mostra uma prévia. A imagem
  precisa estar compartilhada no Drive como “Qualquer pessoa com o link”.
- **Categorias e preços de referência:** Chaveiros Geek R$ 15–25 ·
  Miniaturas & Colecionáveis R$ 40–90 · Action Figures R$ 80–180 ·
  Organizadores Temáticos R$ 50–120 · Loot Box Surpresa R$ 60–100.

## Pedidos pelo site + notificação por e-mail

Cada card do catálogo tem **Solicitar pedido** (e há botões para peça
personalizada). O cliente deixa nome, WhatsApp, produto, quantidade e
observação; o pedido é gravado no KV (chave `orders`) e aparece na aba
**Pedidos** do admin, onde dá para filtrar por status, chamar no WhatsApp,
mudar o status, excluir ou **virar trabalho de impressão** (o pedido passa
automaticamente para “aprovado”). A lista de pedidos nunca é
pública: só o admin logado lê.

**Busca e paginação:** catálogo público com 8 cards por página; no
admin, Catálogo, Pedidos e Impressões têm campo de busca (insensível a
maiúsculas e acentos; WhatsApp pode ser buscado só pelos dígitos) e
20 itens por página (anterior/próxima + “Página X de Y”). Buscar ou
trocar o filtro volta para a página 1; o selo de pedidos novos e o
resumo das Impressões contam o total, não só a página exibida.

### Ativar o aviso por e-mail (Jayckson + Elba)

Sem provedor configurado, o pedido é salvo normalmente e fica só no admin.
Para receber e-mail a cada pedido novo, o caminho gratuito recomendado é a
**Brevo** (plano gratuito, não exige domínio próprio):

1. Crie uma conta gratuita em https://www.brevo.com e confirme o e-mail.
2. Em **Senders & IP**, adicione e verifique o e-mail remetente
   (o mesmo que vai em `NOTIFY_FROM`).
3. Em **SMTP & API → API Keys**, gere uma chave.
4. No painel da Cloudflare (**Workers & Pages → loot-box-3d-site →
   Settings → Variables and secrets**), adicione:
   - `NOTIFY_EMAILS` = e-mails que recebem o aviso, separados por vírgula
   - `NOTIFY_FROM` = e-mail remetente verificado na Brevo
   - `BREVO_API_KEY` = a chave gerada (tipo *Secret*)
5. Faça um novo deploy e envie um pedido de teste pelo site.

Alternativa: **Resend** (`RESEND_API_KEY`, opcionalmente `NOTIFY_FROM` com
domínio verificado; sem domínio, o remetente de teste só entrega para o
e-mail dono da conta Resend).

## Controle de impressões no admin

A aba **Impressões** do admin substitui o app antigo de controle:
cliente, WhatsApp, produto, quantidade, material, cor, valor total/pago,
status (orçamento → fila → imprimindo → pronto → entregue), prazo e link
de cobrança, com resumo (a receber, recebido, em produção, prontos),
botão **Cobrar** no WhatsApp (mensagem padrão Loot Box 3D com link do
Nubank), copiar cobrança e marcar pago. Os dados ficam no KV (chave
`jobs`), protegidos pelo login do admin.

**Migração dos trabalhos antigos:** na aba Impressões, use
*Importar JSON* (arquivo) ou cole o JSON de migração no campo próprio.
Os telefones dos clientes não ficam neste repositório (ele é público);
o JSON de migração é entregue separadamente ao dono.

## Orçamentos no admin

A aba **📄 Orçamentos** guarda orçamentos livres (sem depender dos
anúncios do catálogo), com número sequencial (#001, #002…), cliente,
WhatsApp opcional, um ou mais itens (produto, tamanho L × C × A,
material e resolução escolhidos em lista — tipos de filamento e alturas
de camada padrão, com opção “Outro…” para digitar um valor novo, que fica
salvo no servidor em `/api/settings` para os próximos orçamentos —,
quantidade, valor unitário e imagem opcional — link do Drive é
convertido como no catálogo), desconto, validade em
dias ou data, observações e status (rascunho → enviado → aprovado /
recusado). Os dados ficam no KV (chave `orcamentos`), protegidos pelo
login do admin; nada é público.

**Gerar PDF:** na lista, o botão abre a impressão do navegador com um
documento A4 no padrão da marca (logo, número/data, cliente, tabela de
itens com imagem, total, validade e contatos) — escolha “Salvar como
PDF” para enviar ao cliente. Também dá para duplicar um orçamento
(novo número, volta a rascunho), excluir com confirmação e abrir o
WhatsApp do cliente com mensagem pronta citando número e total.
**Virar trabalho:** cria um trabalho por item na aba Impressões (cliente,
WhatsApp, produto, quantidade e material vêm do orçamento; desconto
rateado entre os itens, fechando no total), já na fila, marca o orçamento
como aprovado e trava o botão para não duplicar — duplicar o orçamento
libera de novo.
