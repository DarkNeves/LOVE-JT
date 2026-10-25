# Desenvolvimento e manutenção documental

[Índice](index.md) · [Regras obrigatórias](../AGENTS.md)

## Ambiente e scripts reais

Há manifests/lockfiles separados na raiz, `web` e `backend`. A raiz contém scripts e dependências nativas/legadas; não é um workspace npm que substitua a instalação da PWA/API. Não há pin de Node/npm por `engines`/arquivo de versão; históricos citam Node 24/npm 11, sem comprovar exigência atual.

Após clonar com acesso autorizado, na raiz:

```sh
npm --prefix web ci
npm --prefix backend ci --include=dev
```

Copie `web/.env.example` para `web/.env.local` e `backend/.env.example` para `backend/.env`. Preencha valores via canal privado; exemplos antigos não prevalecem sobre os nomes efetivamente consumidos no código.

| Comando existente | Efeito |
| --- | --- |
| `npm --prefix web run dev` | Vite, normalmente porta 5173 |
| `npm --prefix web run typecheck` | `tsc -b --pretty false` |
| `npm --prefix web run build` | `tsc -b && vite build`; gera bundle/PWA/version.json |
| `npm --prefix web run preview` | Preview local do build |
| `npm --prefix backend run dev` | `ts-node-dev src/server.ts` |
| `npm --prefix backend run build` | `tsc` |
| `npm --prefix backend start` | `node dist/src/server.js` |

A API carrega `.env` por `dotenv`. Ao executar por diretório/prefixo, confirme seu diretório de trabalho e configuração. O start depende do build anterior. No servidor, omitir devDependencies antes do build pode remover os tipos/compilador necessários; o histórico do Render registra uso de `--include=dev`.

## Variáveis confirmadas no fonte

Somente nomes e finalidades são documentados. Nunca grave valores reais aqui.

| Local | Nomes | Finalidade |
| --- | --- | --- |
| Web pública | `VITE_API_BASE_URL`, `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` | Configuração obrigatória validada em `web/src/config/env.ts` |
| Web pública | `VITE_CLOUDINARY_CLOUD_NAME`, `VITE_CLOUDINARY_API_KEY`, `VITE_CLOUDINARY_UPLOAD_PRESET` | Upload; Memórias gerenciadas exigem cloud name/API key, não apenas preset |
| Build | `CF_PAGES_COMMIT_SHA` | Primeira origem do buildId; fallback Git/development |
| Build web | `VITE_APP_VERSION`, `VITE_APP_BUILD_ID` | Definidas por Vite, não preencher secrets |
| API | `SUPABASE_URL`, `SUPABASE_ANON_KEY` | Auth e cliente comum; identidade da requisição passa no Bearer |
| API administrativa | `SUPABASE_SERVICE_ROLE_KEY` | Uso restrito no servidor, inclusive health check de início |
| API/CORS | `PORT`, `WEB_ORIGIN`, `LOCAL_URL`, `PUBLIC_URL`, `NODE_ENV`, `LOG_LEVEL` | Porta, allowlist explícita e comportamento de logs/erros |
| Mídia | `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET`, `CLOUDINARY_URL`, `MEDIA_DOWNLOAD_SECRET` | Configuração server-side de mídia/assinatura/tickets; conferir o fluxo afetado |
| Web Push | `WEB_PUSH_VAPID_PUBLIC_KEY` | Backend publica a chave pública ao navegador |
| Edge Functions | `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `WEB_PUSH_VAPID_PUBLIC_KEY`, `WEB_PUSH_VAPID_PRIVATE_KEY`, `WEB_PUSH_VAPID_SUBJECT` | Entrega de push; subject deve ter formato aceito pelo provedor |
| Cron da Agenda | `AGENDA_REMINDER_CRON_SECRET` | Comparado com header `x-cron-secret`; Vault tem nomes próprios no SQL |
| Integração histórica | `SPOTIFY_CLIENT_ID`, `SPOTIFY_CLIENT_SECRET`, `SPOTIFY_REDIRECT_URI` | Backend Spotify; não prova tela ativa na PWA |

Em produção configure `NODE_ENV=production`. CORS aceita as origens locais explícitas e variáveis listadas no `server.ts`; não substitua por `*` para resolver erro de integração. Configure também redirects de Auth/recuperação no serviço apropriado. O login web atual usa Supabase e-mail/senha, sem requisito Clerk/Google OAuth.

## Validação proporcional e evidência

Inspecione `web/scripts` antes de escolher checks. Existem fixtures de SQL/domínio e checks de UI/gestos/PWA; alguns usam dependências locais, Chromium ou banco em memória e não são scripts npm `test`. Não os execute indiscriminadamente nem suponha ausência de efeitos externos.

Para código, use os comandos/checks adequados quando autorizados. Para documentação, confira links/caminhos, comandos contra manifests, conteúdo sensível e `git diff --check`; não rode build apenas para uma troca de texto.

Registre **executado nesta versão**, **informado pelo usuário**, **histórico** e **não verificado** separadamente. Build anterior não cobre fontes posteriores. O usuário informou typecheck/build web aprovados após as sete melhorias entregues em `92dda43`; isso não prova todo runtime, banco ou deploy.

## Workflow obrigatório de cada mudança

**Inspecionar → Implementar → Revisar → Validar → Atualizar README → Atualizar CHANGELOG → Atualizar guias relevantes → Commit quando autorizado.**

1. Leia README, AGENTS, contexto mestre e guia da área; confira branch/diff e preserve trabalho local.
2. Localize responsabilidades e invariantes; implemente a menor mudança que resolve o requisito.
3. Revise comportamento, imports, arquivos novos, permissões e riscos. Execute apenas validações permitidas.
4. Atualize o README de modo proporcional: funcionalidade, limite, configuração ou nota de manutenção atual. Evite reescrever todo o arquivo ou mexer apenas em data sem significado.
5. Registre impacto real em **Não lançado** no CHANGELOG. Atualize o contrato no guia canônico; altere arquitetura/handoff/regras somente se afetados.
6. Confira links e consistência. Não transforme uma proposta em capacidade disponível.
7. Antes de todo commit autorizado, revise todos os arquivos, novos componentes, segredos e staging. Cada commit deve conter sua atualização de README e CHANGELOG.

| Mudança | Manutenção documental esperada |
| --- | --- |
| Funcionalidade | Resumo README + changelog + guia; arquitetura se cria fronteira nova |
| Correção | Efeito/cenário + proteção contra regressão no guia apropriado |
| Refatoração | Contrato técnico alterado; não anunciar nova funcionalidade |
| Remoção | Corrigir claims ativos e manter contexto útil no changelog |
| Só documentação | Nota de manutenção README/CHANGELOG e guias alterados |

## Validação de cache e retorno ao app

Para mudanças de cache, revisar chaves (usuário/sala/escopo/período), TTL, invalidação por mutação/Realtime, erro 401/403, geração de contexto e respostas tardias. Verificar primeiro acesso, retorno breve/longo, reconexão, logout/login da mesma conta e troca de conta/sala. A rodada de [cache e fatura](love-jt-cache-performance-and-card-sheet.md) foi limitada a fonte/diff: build, typecheck, scripts e Android/PWA aguardam execução autorizada pelo usuário; não herdar PASS históricos. Não gerar dados financeiros reais para medir performance automaticamente.

## Entrega Git

Autorização é específica para a tarefa; não herde a de `92dda43`. Verifique upstream/remoto, faça fetch normal quando autorizado, compare históricos e pare se houver trabalho remoto a integrar. Não faça merge/rebase/reset/force-push automaticamente.

Adicione caminhos revisados, não segredos ou outputs. Inspecione `git diff --cached --stat`, `--name-status`, `--check` e conteúdo. Commit não equivale a push; push não equivale a deploy. Confirme hash remoto e árvore final após entrega. [Deployment](deployment.md) trata cada ambiente separadamente.

## Automação: recomendação, não implementação

Neste checkout `.github` só possui template de PR, sem workflow Actions. AGENTS.md não obriga clientes que o ignoram. Um follow-up pode adicionar check sem dependências que confira README/CHANGELOG por commit e links locais, com revisão de renomes, commits de merge e múltiplos commits. Um check por diff agregado de PR não garante a política por commit. Branch protection exige configuração no GitHub, não comprovada aqui. Nenhum hook, CI ou configuração de proteção foi adicionado nesta tarefa.
