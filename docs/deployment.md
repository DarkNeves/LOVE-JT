# Entrega, ambientes e confirmação de versão

[Índice](index.md) · [Workflow](development-workflow.md) · [PWA](modules/pwa.md)

## O que está confirmado

O commit `92dda4386ab7aa893bc428154e29ad272946dd05` foi entregue em `origin/main`, com Design System e sete melhorias. Essa evidência é de Git. Os históricos descrevem Cloudflare Pages, Render e Supabase; esta tarefa não acessou seus painéis, logs atuais, secrets ou schema remoto.

Não há `render.yaml`, configuração Wrangler/Pages ou workflow Actions versionado que certifique o vínculo/configuração atuais das hospedagens. Não invente uma pipeline CI/CD a partir da presença do repositório.

## Fronteiras de publicação

| Destino | Configuração relatada / fonte | Verificação necessária |
| --- | --- | --- |
| GitHub | `main`, remoto `DarkNeves/LOVE-JT` | Commit local, push normal e hash remoto |
| Cloudflare Pages | Raiz `web`, build `npm run build`, output `dist`; Vite lê `CF_PAGES_COMMIT_SHA` | Painel, variáveis públicas, deployment aprovado, buildId servido e SPA fallback |
| Render | Raiz `backend`, `npm ci --include=dev && npm run build`, start `npm start`, `NODE_ENV=production` | Painel, secrets/CORS, build, serviço Live e contrato da API |
| Supabase DB | SQL em `backend/supabase/migrations` | Histórico/schema reais, dependências e revisão de SQL |
| Edge Functions | `agenda-reminders`, `note-updates` | Código publicado, secrets, gateway/Auth e logs sanitizados |
| Cron/Vault | Migrations de Agenda, `pg_cron`/`pg_net` | Job ativo, URL correta, header/secret consistentes |

Integrações Git dos hosts podem disparar deploy automático quando configuradas. É necessário confirmar esse vínculo no painel. Não dispare deploy manual sem autorização e não trate uma resposta de push como prova de serviço disponível.

## Frontend/PWA

O build emite assets estáticos, worker e `version.json`. A configuração pública `VITE_*` é incorporada no bundle: alterar variável só no painel sem rebuild não atualiza o bundle já publicado.

`web/public/_redirects` fornece fallback SPA para `index.html`; `_headers` declara no-store para `version.json`. Verifique comportamento no host e caminhos de login/reset e deep links, sem cachear respostas privadas da API como assets.

Na verificação autorizada de release, compare SHA do deployment, `buildId` de `version.json`, bundle carregado e worker que responde `GET_APP_BUILD_ID`. Teste entrada fria, Home pronta, “Depois”, atualização explícita e falha/offline. O fluxo não deve recarregar continuamente nem aceitar worker de build diferente da atualização pretendida.

## Backend

O start usa `dist/src/server.js`, não o source TypeScript. As devDependencies são necessárias para compilar. O histórico registra falha por tipos ausentes no build do Render; a solução relatada foi instalar com `--include=dev`, sem fabricar declarações de tipos.

O boot testa conectividade e colunas de `users` com cliente administrativo antes de escutar a porta. Serviço suspenso/iniciando pode afetar latência; a web possui boot/wake, mas isso não certifica plano Free ou disponibilidade atual do Render. Confira status real e erros sanitizados.

Mudanças de contrato podem exigir coordenar API, web e DB. Evite publicar consumidor de coluna/RPC nova antes da existência do contrato remoto.

Para publicar o encerramento do acesso público e preservar uma sala existente, confirme no catálogo de produção as referências e ações de exclusão de `auth.users`, `public.users` e da sala. Confirme a conta remanescente pelo vínculo e confira a contagem de publicações. Atribua `app_metadata.love_jt_private_access = true` somente à conta autorizada e verifique a leitura do marcador antes de publicar a API. Publique as migrations de sala e Memórias antes do código que usa o novo contrato. O endpoint público `/project-access` informa a política de acesso publicada e o identificador de build do Render quando disponível. Antes de desvincular contas, verifique a entrada reservada e o aviso de encerramento. A desvinculação e revogação de sessões têm seu próprio procedimento administrativo. A ativação das migrations não apaga fotos nem publicações.

## Banco, seeds e funções

### Publicar a página de encerramento e o acesso por ID

1. Confirme a conta ativa marcada, o vínculo com a sala preservada e a ausência de um hook PostgREST preexistente. A migration `20261225051657_restrict_love_jt_to_owner.sql` fixa o ID e instala as proteções do banco sem regravar conta, sala ou conteúdo.
2. Em **Authentication → General**, desative **Allow new users to sign up** e **Allow anonymous sign-ins**. Em **Auth Hooks**, habilite **Before User Created** com `love_jt_private.reject_new_account` e **Custom Access Token** com `love_jt_private.only_owner_access_token`. Preserve o provider de e-mail e a URL de recuperação já configurada.
3. Confira que a sessão existente do titular continua consultando a API e que o Auth consegue renovar seu token. Valide a recusa de outro ID e de cadastros. Confira se o projeto já tem hooks configurados antes de alterar as opções.
4. Publique a web, a API e a Edge Function `note-updates` depois da migration. Verifique a página pública sem sessão, a rota reservada, as rotas internas e a PWA.

Os ajustes de Auth também podem ser aplicados pelo endpoint `PATCH /v1/projects/{ref}/config/auth`, com `disable_signup: true`, `external_anonymous_users_enabled: false`, os campos `hook_before_user_created_enabled` e `hook_custom_access_token_enabled` em `true` e os respectivos campos `_uri` no formato `pg-functions://postgres/love_jt_private/<função>`. [Configuração de Auth](https://supabase.com/docs/reference/api/v1-update-auth-service-config) · [Auth Hooks](https://supabase.com/docs/guides/auth/auth-hooks)

### Procedimentos gerais

Push de Git não executa SQL nem publica Edge Functions. Não há inventário remoto verificado nesta tarefa; migrations locais não equivalem a migrations aplicadas. Os históricos divergem, inclusive sobre Agenda e a confirmação financeira `202610120003`; não reutilize um status antigo como estado atual.

Para disponibilizar a exclusão manual de metas, aplique somente `20261225042500_monthly_goal_deletion.sql` antes da publicação da API e da web. A migration cria o plano de exclusão e as permissões, sem apagar registros ou arquivos. O catálogo de produção consultado para esta entrega ainda não tem a coluna de vínculo da Agenda. A publicação da exclusão de metas não aplica a migration histórica da Agenda nem modifica os eventos existentes.

Para uma futura operação autorizada: identifique o projeto vinculado, confira o histórico remoto, revise o SQL exato e dependências, faça a verificação/dry-run pertinente e só aplique com autorização. Não edite SQL já aplicado para “sincronizar” ambientes e não execute reset de banco remoto. O seed Uber é opcional e sua aplicação não foi confirmada.

As funções devem ser publicadas individualmente quando alteradas. `note-updates` valida a identidade real do editor; `agenda-reminders` valida `x-cron-secret`. Não troque a autenticação de uma pela outra. A configuração do gateway para esse header e os secrets do Vault/Edge precisam ser conferidos no ambiente autorizado.

## Checklist de confirmação de release

1. Fontes corretos e validação pertinente à versão, com origem da evidência explícita.
2. Revisão README/CHANGELOG/guias e staging, sem credenciais/outputs.
3. Commit/push autorizados, sem força e sem descartar trabalho remoto.
4. DB/funções compatíveis, sem presumir aplicação pela existência dos arquivos.
5. API e web no commit esperado, status final do host, CORS/Auth e links funcionais.
6. PWA/worker no build esperado e fluxos críticos autorizados verificados.
7. Registro do que foi publicado e do que continua pendente, sem dados pessoais.

Nenhuma dessas operações de publicação, banco ou execução do app foi iniciada na tarefa documental.
