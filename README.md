# Rumo Trip

Seu diário de bordo para planejar, viver e lembrar cada viagem. É um app web instalável (PWA) para uso pessoal, com:

- roteiro dia a dia, com mapa e fuso de cada cidade
- passagens, hospedagem, atividades e ingressos
- orçamento em várias moedas, com IOF e spread do cartão
- gastos da viagem, com divisão de contas entre os viajantes
- documentos, checklist e notas
- passaporte de carimbos virtuais: cada país visitado vira um carimbo, como na imigração do aeroporto, guardado num livreto com páginas que viram, junto com a validade e os 4 últimos dígitos do seu passaporte real (o app avisa quando estiver vencendo)
- compartilhamento com companheiros de viagem e link público só leitura do roteiro
- exportação em PDF, CSV (Excel) e calendário (.ics)
- uso offline, inclusive para lançar gastos sem internet

**No ar:** <https://rumotrip.com.br> (o endereço antigo `rumo-ashy.vercel.app` redireciona para ele), com deploy automático pela Vercel a cada push na `main`.

**Stack:** TanStack Start (React 19, SSR), Tailwind CSS v4, shadcn/ui e Supabase (Postgres, Auth e Storage).

**Identidade visual:** guia interativo em <https://israreis.github.io/Rumo/> (GitHub Pages, pasta `docs/`), e versão em texto em [`docs/identidade-visual.md`](docs/identidade-visual.md).

---

## 1. Rodar no seu computador

Você precisa do **Node.js 22 ou mais recente** ([nodejs.org](https://nodejs.org)).

```bash
npm install
cp .env.example .env      # no Windows: copy .env.example .env
# edite o .env com os dados do seu projeto Supabase (passo 2)
npm run dev
```

Depois abra <http://localhost:3000>.

| Comando | Para quê |
| --- | --- |
| `npm run dev` | servidor de desenvolvimento |
| `npm run build` e `npm run preview` | build de produção local (o modo offline/PWA só funciona aqui) |
| `npm test` | testes unitários (Vitest) |
| `npm run typecheck` | checagem de tipos |
| `npm run db:setup-sql` | regera `supabase/setup.sql` a partir das migrações |

## 2. Criar o banco no Supabase (uma vez)

1. Crie uma conta gratuita em [supabase.com](https://supabase.com) e um **novo projeto** (região sugerida: São Paulo).
2. Abra **SQL Editor → New query**, cole todo o conteúdo de [`supabase/setup.sql`](supabase/setup.sql) e clique em **Run**. Isso cria as tabelas, as regras de segurança (RLS), o bucket de arquivos e a viagem de exemplo que todo usuário novo recebe.
3. Em **Project Settings → API**, copie a **Project URL** e a **Publishable key** (ou a `anon` key) para o seu `.env`:
   ```
   VITE_SUPABASE_URL="https://xxxx.supabase.co"
   VITE_SUPABASE_PUBLISHABLE_KEY="sb_publishable_..."
   ```
   Use só o endereço do projeto. O painel também mostra a "URL da API REST" (`…/rest/v1/`); o app tolera esse sufixo, mas o certo é não usá-lo.
4. Em **Authentication → URL Configuration**:
   - **Site URL:** o endereço publicado (`https://rumotrip.com.br`). É para onde o Supabase manda depois do login com Google e nos e-mails de confirmação e de recuperação de senha. Se ficar `localhost`, o login pelo celular termina em "não é possível acessar esse site".
   - **Redirect URLs:** `https://rumotrip.com.br/**`, `https://www.rumotrip.com.br/**` e `http://localhost:3000/**`. Endereços fora dessa lista são ignorados, e o Supabase usa a Site URL no lugar.

### Login com Google (opcional)

1. No [Google Cloud Console](https://console.cloud.google.com), abra a **Google Auth Platform**:
   - **Branding:** nome do app ("Rumo Trip") e e-mail de suporte.
   - **Público-alvo:** *Externo*. Enquanto o app estiver no modo **Testando**, só os e-mails listados em **Usuários de teste** conseguem entrar (até 100). Adicione o seu e o de quem você for convidar para as viagens.
   - **Clientes → Criar cliente → Aplicativo da Web**:
     - *Origens JavaScript autorizadas:* `http://localhost:3000` e `https://rumotrip.com.br`.
     - *URIs de redirecionamento autorizados:* a callback que o Supabase mostra em **Authentication → Sign In / Providers → Google**, algo como `https://xxxx.supabase.co/auth/v1/callback`.
2. Guarde o *Client ID* e o *Client Secret*. O Google só mostra o segredo na criação; se perder, gere outro em **Clientes → Adicionar chave secreta**.
3. No Supabase, em **Authentication → Sign In / Providers → Google**, ative o provedor, cole o Client ID e o Client Secret e salve. Deixe *Skip nonce checks* e *Allow users without an email* desligados.

4. Para liberar o login a qualquer conta Google, em **Branding** preencha a página inicial (`https://rumotrip.com.br`), a Política de Privacidade (`/privacidade`), os Termos (`/termos`) e os domínios autorizados (`rumotrip.com.br` e o `xxxx.supabase.co`), e em **Público-alvo** clique em **Publicar app**.
5. **Verificação de marca (opcional):** com a marca aprovada, a tela do Google mostra "Prosseguir para Rumo Trip" e o logo, em vez de `xxxx.supabase.co`.
   - No [Search Console](https://search.google.com/search-console), com uma conta **Proprietária** do projeto no Google Cloud, adicione a propriedade do tipo **Domínio** `rumotrip.com.br`. O Google mostra um registro TXT (`google-site-verification=...`): crie-o no DNS da Hostinger (nome `@`) e clique em **Verificar**. Se falhar, espere até 1 h (cache de DNS) e tente de novo.
   - Depois, em **Google Auth Platform → Central de verificação**, envie a marca para análise. A aprovação leva de dias a semanas.
   - O arquivo `public/googleab7c6d15e38e0d9a.html` verificou o endereço antigo (`rumo-ashy.vercel.app`) — **não apague**.
   - Alternativa paga: domínio próprio no Supabase (ex.: `auth.rumotrip.com.br`, complemento de US$ 10/mês, exige plano pago).

Sem isso, o login por e-mail e senha continua funcionando normalmente.

### E-mails: código para recuperar a senha e excluir a conta

Recuperar senha (tela de login) e excluir a conta (Perfil) pedem um **código enviado por e-mail**. Para o e-mail trazer o código, os modelos precisam mostrar `{{ .Token }}`, e o Supabase só deixa editar modelos com **SMTP próprio**:

1. Numa conta Gmail do projeto, ative a verificação em duas etapas e crie uma senha de app em `myaccount.google.com/apppasswords`.
2. Em **Authentication → Emails → SMTP Settings**, ative *Custom SMTP*: host `smtp.gmail.com`, porta `465`, usuário e remetente = o Gmail do projeto, senha = a senha de app, nome `Rumo Trip`.
3. Em **Authentication → Emails**, troque o corpo (aba *Source*) de:
   - **Reset Password** (assunto "Redefinir sua senha do Rumo Trip"):
     ```html
     <h2>Redefinir senha</h2>
     <p>Seu código: <b style="font-size:24px;letter-spacing:4px">{{ .Token }}</b></p>
     <p>Ou toque no link para escolher a nova senha: <a href="{{ .ConfirmationURL }}">redefinir senha</a></p>
     <p>Se não foi você, ignore este e-mail.</p>
     ```
   - **Magic link or OTP** (assunto "Seu código do Rumo Trip"):
     ```html
     <h2>Código de confirmação</h2>
     <p>Use este código no Rumo Trip: <b style="font-size:24px;letter-spacing:4px">{{ .Token }}</b></p>
     <p>Ele vale por pouco tempo e só pode ser usado uma vez.</p>
     ```
   - **Confirm signup** pode continuar com link (`{{ .ConfirmationURL }}`), só traduzido. Aberto no navegador do cadastro, ele já entra; em outro aparelho, confirma o e-mail e pede o login.

A exclusão usa a função `delete_my_account()`, atualizada na migração `20261218000012`: rode no SQL Editor só as migrações que ainda faltam no seu projeto.

| Sintoma | Causa |
| --- | --- |
| `redirect_uri_mismatch` no Google | A URI de redirecionamento no Google não é idêntica à callback do Supabase. |
| "Acesso bloqueado" ou "app não verificado" | O e-mail não está em **Usuários de teste**. |
| Depois do Google, cai em `localhost` ou em página que não abre | O domínio não está em **Redirect URLs**, ou a **Site URL** ainda é `localhost`. |
| No iPhone, o app instalado abre com a barra do Safari | O ícone foi instalado pelo endereço antigo, que agora redireciona. Apague o ícone e adicione de novo pela **Tela de Início** a partir de `https://rumotrip.com.br`. Arquivos salvos offline e o login ficam por endereço: entre de novo e abra as viagens com internet. |
| `{"message":"No API key found in request"}` | `VITE_SUPABASE_URL` com `/rest/v1/` no final, em versões antigas do app. |

## 3. Publicar (deixar online)

O app está publicado na **Vercel** em <https://rumotrip.com.br> (domínio registrado na Hostinger; `www.rumotrip.com.br` e `rumo-ashy.vercel.app` redirecionam para ele). Cada push na `main` gera um deploy novo sozinho.

Para recriar o projeto do zero:

1. Em [vercel.com](https://vercel.com), clique em **Add New → Project**, conecte o GitHub e importe `israreis/Rumo`.
2. Deixe o preset **TanStack Start** e os campos de build sem alteração. O Nitro gera o formato que a Vercel espera, e a pasta de saída indicada ali é ignorada.
3. Em *Environment Variables*, adicione `VITE_SUPABASE_URL` e `VITE_SUPABASE_PUBLISHABLE_KEY` para **Production and Preview**. Não precisa da integração "Supabase" da Vercel: ela criaria outro banco.
4. Faça o deploy e cadastre o domínio gerado no Supabase (**Site URL** e **Redirect URLs**) e no Google (**Origens JavaScript autorizadas**).

### Domínio próprio (`rumotrip.com.br`)

1. **Vercel → projeto → Settings → Domains → Add Existing:**
   - `rumotrip.com.br`, ligado a **Production**, com *Redirect apex domains to www* **desmarcado** (o principal fica sem `www`);
   - `www.rumotrip.com.br`, com **Redirect to Another Domain → 308 Permanent Redirect → `rumotrip.com.br`**;
   - em `rumo-ashy.vercel.app`, **Edit → Redirect to Another Domain → 308 → `rumotrip.com.br`**.
2. **Hostinger → Domínios → rumotrip.com.br → DNS / Nameservers** (nameservers da Hostinger), com os valores que a Vercel mostrar em cada domínio:

   | Tipo | Nome | Valor |
   |---|---|---|
   | A | `@` | `216.198.79.1` |
   | CNAME | `www` | `f91c4cbf15b511ce.vercel-dns-017.com` |
   | TXT | `@` | `google-site-verification=...` (Search Console) |

   Os registros de e-mail que a Hostinger cria (`MX`, `v=spf1 -all`, `_dmarc`) podem ficar. Quando a Vercel mostrar *Valid Configuration*, o HTTPS é emitido sozinho.
3. Atualize **Supabase → URL Configuration** (Site URL e Redirect URLs) e **Google Auth Platform → Branding** (página inicial, Privacidade, Termos e domínio autorizado `rumotrip.com.br`). O cliente OAuth não muda: o login passa pela callback do Supabase.
4. Trocar de domínio muda a "origem" do app: login, cache offline e o PWA instalado ficam no endereço antigo. Reinstale o PWA pelo endereço novo.

As variáveis `VITE_*` entram no código no momento do build. Se mudar alguma na Vercel, faça um **Redeploy**.

Netlify e Cloudflare também funcionam. Em um servidor próprio, basta `npm run build` seguido de `node .output/server/index.mjs`.

## 4. Instalar no celular

Abra o endereço publicado:

- **iPhone (Safari):** Compartilhar → *Adicionar à Tela de Início*.
- **Android (Chrome):** menu ⋮ → *Instalar app*, ou aceite o convite que aparece na tela.

O Rumo Trip passa a abrir em tela cheia, com ícone próprio. Uma viagem aberta com internet fica disponível depois sem conexão. Gastos lançados offline aparecem como "pendentes" e são enviados quando a internet volta.

O app guarda arquivos no aparelho para funcionar offline. Se, depois de um deploy, a tela parecer de uma versão antiga, recarregue com **Ctrl+Shift+R** no computador, ou feche e reabra o app no celular.

---

## Estrutura

```
src/
  routes/            páginas (roteamento por arquivo do TanStack Router)
    _authenticated/  área logada: viagens, viagem, edição, impressão/PDF, perfil
    convite.$token   aceitar convite de viagem
    r.$token         roteiro público somente leitura
  components/
    plan/            abas da viagem (roteiro, transporte, orçamento, gastos…)
    trips/           cartões, formulário, compartilhar, exportar
    Logo.tsx         símbolo lente + bússola (estático e animado)
  lib/               regras puras (orçamento, câmbio, fusos, agenda, exportações, fila offline)
  integrations/supabase/  cliente e tipos do banco
supabase/
  migrations/        schema versionado (fonte da verdade)
  setup.sql          todas as migrações juntas, para colar no SQL Editor
docs/                GitHub Pages: guia interativo da marca
  index.html           página do design system
  identidade-visual.md guia da marca em texto
  brand/               logos em SVG
public/
  sw.js              service worker (offline)
  manifest.webmanifest, icons/, brand/   PWA e identidade visual
```

As regras de negócio e as convenções do projeto estão em [`AGENTS.md`](AGENTS.md).

### Identidade visual

O guia completo está em <https://israreis.github.io/Rumo/> (página `docs/index.html`, publicada pelo GitHub Pages a partir da pasta `docs/` da `main`) e em [`docs/identidade-visual.md`](docs/identidade-visual.md): conceito, logo e regras de uso, paleta clara e escura com contraste, tipografia, espaçamento, elementos gráficos, ícones, fotografia e voz. Os tokens ficam em `src/styles.css`, e os arquivos de logo em `public/brand/`.

### Moedas

São 30 moedas comuns em viagem (BRL, USD, EUR, GBP, ISK, CHF, CAD, JPY…), definidas em `src/lib/trip-utils.ts`. A cotação vem do Frankfurter (dados do BCE) e fica congelada no lançamento. ARS, CLP, COP, PEN e UYU não são cotadas pelo BCE, então a cotação delas é informada à mão.
