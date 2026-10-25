# Arquitetura atual

[Índice](index.md) · [Contexto para IAs](ai-project-context.md)

Inspeção estática do commit `92dda43`, em 17/10/2026. Este documento descreve código/configuração locais; não certifica schema, secrets ou serviços remotos.

## Componentes e fluxo

```mermaid
flowchart TD
  Pages[Cloudflare Pages - hospedagem relatada] --> Web[web - React / Vite / PWA]
  Web -->|login e sessao| Auth[Supabase Auth]
  Web -->|Bearer / HTTP| API[backend - Express / Node]
  Render[Render - hospedagem relatada] --> API
  API -->|cliente autenticado / RLS / RPC| DB[(Supabase PostgreSQL)]
  DB --> RT[Supabase Realtime]
  RT --> Web
  API -->|assinatura e registro de asset| Media[Cloudinary]
  Web -->|upload autorizado| Media
  API -->|token do editor / note-updates| Edge[Supabase Edge Functions]
  Cron[pg_cron / pg_net - SQL versionado] -->|x-cron-secret| Edge
  Edge -->|consulta administrativa delimitada| DB
  Edge -->|Web Push / VAPID| Push[Servico de push do navegador]
  Push --> SW[Workbox + push-sw.js]
  SW --> Web
```

As caixas de hospedagem registram o modelo relatado nos históricos. Não há configuração Cloudflare/Render versionada suficiente para provar os painéis atuais. Socket.IO também existe no backend, mas não substitui o Supabase Realtime consumido pela PWA.

## Frontend e bootstrap

[`main.tsx`](../web/src/main.tsx) importa tokens, estilos e o guard de pinch nativo. Configuração obrigatória ausente mostra `ConfigurationScreen`. Em desenvolvimento, há cleanup específico de SW/cache Workbox; não reproduza esse cleanup em produção.

[`App.tsx`](../web/src/App.tsx) organiza BrowserRouter, tema, atualização/instalação PWA, Supabase Auth, serviços e bootstrap. [`SessionBootstrapProvider`](../web/src/features/auth/SessionBootstrapProvider.tsx) distingue sessão, perfil, pareamento e estado pronto. Boot/wake usam `BootstrapScreen`, `LoveLoadingExperience`, `BootPresentationContext`, Router e readiness da Home.

[`AppServicesProvider`](../web/src/services/AppServicesProvider.tsx) monta os serviços HTTP com token de sessão. [`ApiClient`](../web/src/services/http.ts) trata JSON, erros, blobs e SSE. Não é fila offline; escrita depende do serviço remoto.

Cache de sessão em `utils/sessionDataCache.ts` evita leituras repetidas e é acompanhado por Realtime/refresh nos consumidores. Stores financeiros têm escopos/revisões próprios. Cache do navegador ou localStorage não substitui a autoridade do banco.

Na rodada local de [cache/desempenho](love-jt-cache-performance-and-card-sheet.md), esse cache passa a ter frescor de 30s, retenção consultável de 15min e LRU de até 96 entradas concluídas; requests pendentes não são expulsos para produzir duplicatas. Perfil usa esse mesmo mecanismo, e feed de perfil preserva cache de serviço próprio, limitado a 32 páginas, frescor de 5min e retenção de 15min. GETs JSON idênticos simultâneos são deduplicados no `ApiClient` por URL e credencial exata; não há cache de respostas concluídas nessa camada nem retry de escrita.

Serviços são recriados na mudança de conta. Auth limpa o cache na saída/troca de identidade; bootstrap invalida sessão/feed e avança uma geração quando sala/membros mudam. Essa geração também integra o contexto do registry de crédito. A árvore privada do Router usa chave de conta/sala/membros, sem remontagem por edições ordinárias de perfil ou retorno entre abas. Bootstrap coalesce refreshs concorrentes, lê perfil/sala em paralelo no caminho sem cleanup pendente e mantém a validação remota de membership. Dados privados não foram persistidos: reload completo continua exigindo leituras autorizadas. [Política e limites](security-and-privacy.md).

## Rotas e apresentação

[`AppRouter`](../web/src/router/AppRouter.tsx) contém rotas de autenticação/onboarding e `/app/home`, `/app/memories`, `/app/agenda`, `/app/finance`, `/app/profile`, `/app/note`, `/app/monthly-goal`, além de criação, feeds e subpáginas de Configurações.

[`AppShell`](../web/src/layouts/AppShell.tsx) mantém slots de abas e scroll, navegação inferior e menu `+`. A flag `MAIN_TAB_SWIPE_ENABLED` está `false`. Não confundir o código de suporte ao swipe com uma capacidade atualmente habilitada.

O `+` troca a entrada do menu pela rota escolhida com estado de background e ação. [`CreationRouteOverlay`](../web/src/router/CreationRouteOverlay.tsx) preserva o fundo e sinaliza cobertura para descarte do menu. Foco/histórico são compartilhados com `useDialogFocus`, `nativeDialogHistory` e `useAnimatedRouteBack`. Veja o [contrato protegido](modules/agenda.md) e os [relatos da correção](plus-menu-agenda-finance-regression.md).

## Backend, identidade e banco

[`server.ts`](../backend/src/server.ts) monta rotas autenticadas, CORS e Socket.IO. [`auth.ts`](../backend/src/middleware/auth.ts) valida `Authorization: Bearer` com `supabaseAuth.auth.getUser`, deriva usuário e instala cliente Supabase por requisição.

[`utils/supabase.ts`](../backend/utils/supabase.ts) usa `AsyncLocalStorage` para resolver o cliente autenticado nos modelos. `getServiceRoleSupabaseClient` é separado e exclusivo do servidor; não transforme o cliente comum em administrativo para contornar uma política.

Camadas: **route → controller → service/domain → model → SQL/RPC/RLS**. A separação exata varia com módulos históricos. Autoridade sobre sorteio de meta, crédito, pagamentos, confirmações e ownership frequentemente está nas RPCs. SQL em [`migrations`](../backend/supabase/migrations/) descreve contratos locais, sem provar aplicação remota.

## Mapa de APIs da PWA

| Prefixo | Responsabilidade / arquivos de entrada |
| --- | --- |
| `/users`, `/rooms` | Perfil, aparência, pareamento e associação; `userRoutes.ts`, `roomRoutes.ts` |
| `/posts` | Listagem, publicação, feed, interações e pedidos de exclusão; `postsRoutes.ts` |
| `/notes/:roomId` | Recado atual; `notesRoutes.ts`, `notesService.ts` |
| `/calendar` | Eventos, CRUD, disponibilidade e stream de invalidação; `calendarRoutes.ts` |
| `/monthly-goals` | Mês atual, histórico, opções, sorteio, conclusão, fotos e interações |
| `/finance` | Transações, categorias, cartões, parcelas, faturas, fixos, Caixinha e checklist; [guia](modules/finance.md) |
| `/notifications` | Chave pública Web Push e subscriptions do usuário |
| `/cloudinary-assets` | Sign/complete/discard de assets gerenciados |
| `/cloudinary-sign` | Assinatura do upload genérico; não substitui o protocolo de ownership de Memórias |
| `/media-download` | Tickets e entrega de mídia; autorização e segredo específicos |

Há endpoints adicionais de chat, biblioteca, OAuth Spotify, YouTube e playback. Sua presença não prova integração ativa no frontend web. Não reutilize rotas legadas sem auditar autorização e consumidores.

## Dados e propriedade

As migrations incluem `users`, `room`, `events`, `couple_posts`/mídias/interações/pedidos de exclusão, `couple_notes`, metas/fotos/interações, assets Cloudinary, subscriptions/deliveries e famílias `finance_*`. Não mantenha contagem fixa de tabelas como contrato.

Leia [privacidade](security-and-privacy.md), [Finanças](modules/finance.md), [Agenda](modules/agenda.md) e [notificações](modules/notifications.md) antes de alterar fronteiras. Para mídia e metas, consulte [produto](modules/product.md); para build/SW, [PWA](modules/pwa.md).

## Fontes e limites

Verificados: manifests, Vite, providers, HTTP/Auth, montagem de rotas, Realtime, SQL e funções citados. Históricos e decisões reconciliados em [fontes históricas](historical-sources.md). Não foram consultados schema vivo, dashboards, contas privadas ou saúde dos deployments. Documentação não substitui nova leitura dos fontes afetados.
