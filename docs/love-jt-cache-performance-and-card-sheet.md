# Cache, desempenho e altura do detalhe da fatura

Implementação local de 25/10/2026. Evidência desta rodada: leitura de fontes/configuração, revisão estática e diff; nenhum runtime, perfil de rede ou dado de produção.

## Pedidos e resultado

1. **Detalhe de fatura: IMPLEMENTED no fonte.** A superfície estabelece altura do viewport ao abrir; acordeões mudam somente o conteúdo interno.
2. **Cache/desempenho global: PARTIALLY IMPLEMENTED.** Implementados reaproveitamento seletivo em memória, validade/limites, deduplicação de GETs, bootstrap paralelo/coalescido e retorno com reconciliação. A auditoria cobre as áreas abaixo. Não foi implementada persistência de dados privados para abrir o app inteiro após um reinício completo sem rede/verificação; essa expansão não foi considerada justificável no modelo atual de privacidade. Shell e aparência conservam a persistência existente. Ganho real de tempo continua sem medição.

## Git e limites operacionais

- Inicial: `main`, HEAD `9b6a522de1bd071b67f6724f2d557c31964c8c5b`; 45 pendentes = 40 rastreados modificados + 5 não rastreados, staging vazio.
- Final: mesma branch/HEAD; 72 pendentes = 65 rastreados modificados + 7 não rastreados. As alterações anteriores permanecem; 38 caminhos foram editados/criados nesta rodada, alguns já modificados anteriormente.
- Novos desta rodada: este relatório e `web/src/features/finance/financeCreditInvoiceSheet.css`. Os outros cinco não rastreados pertencem às rodadas anteriores.
- Sem stage, commit, push, deploy, migration, instalação, servidor, browser, emulador ou operação em dados de produção. Backend e legado não foram editados nesta rodada.

## Inventário inicial e decisão por conjunto

| Área / fontes principais | Mecanismo encontrado e problema/decisão |
| --- | --- |
| Bootstrap — `SessionBootstrapProvider` | Perfil → sala → parceiro em sequência; Home e provider chamavam refresh no foco, sem coalescer o bootstrap inteiro. Agora perfil/sala são paralelos no caminho sem cleanup e chamadas simultâneas compartilham a operação |
| Auth — `SupabaseAuthProvider`, `services/supabase.ts` | Sessão Supabase já persistida/renovada pelo SDK. Não persistir outra credencial nem liberar dados antes de resolver identidade/contexto |
| Sala/membership — bootstrap, `services/rooms.ts` | Membership remoto e Realtime existentes. Agora invalida memória/feed/transporte ao mudar sala/membros; não se persiste membership como autorização |
| Home — `useHomeData`, `HomePage` | Quatro consultas de conteúdo já paralelas e cache por sala/usuário; foco forçava todas. Retorno normal agora respeita frescor, mantendo refresh manual/Realtime |
| Resumo inteligente/relacionamento — `HomeAgendaSmartCards`, cards e bootstrap | Derivados de eventos e dados do bootstrap; disponibilidade tem cache/SSE próprios. Sem cópia persistente nem prefetch global; invalidações de disponibilidade continuam específicas |
| Perfil próprio — `profiles.ts`, `UserProfilePage` | Map de bundle sem TTL; abertura forçava GET. Migrado ao cache de sessão existente; cache fresco evita GET, antigo reconcilia |
| Perfil parceiro/feed — `ProfileFeedPage`, `posts.ts` | Feed já tinha seed, TTL de 5min e dedupe em voo. Preservado, com limite de 32 páginas, retenção de leitura de 15min e limpeza de contexto/negação |
| Memórias — `useMemories`, `MemoryComposerPage` | Cache de metadados por sala/usuário; foco e histórico de metas repetiam leituras. Retorno usa frescor e meta atual/histórico compartilham chaves com Home/Meta |
| Fotos/metadados — `imageLoading.ts`, `posts.ts`, viewers | Variantes Cloudinary existentes, até 256 URLs prontas, dois preloads concorrentes e descarte por dono. Preservados qualidade, decoding/gestos e cache HTTP do navegador; nenhum binário privado novo em storage/SW |
| Recado — `SharedNotePage`, `useHomeData` | Chave comum, save manual e proteção de draft. Continua em memória; leitura negada remove apresentação; versões evitam aplicar leitura antiga |
| Agenda — `AgendaPage`, `agendaData.ts` | Dataset compartilhado Home/Agenda; chave primária não incluía janela. Agora inclui `window.key`; retorno/ativação reconcilia sem forçar leitura fresca |
| Finanças comuns — `useFinanceMonth`, `FinanceMonthStore` | Store por apresentação, revisão e confirmação privada de writes entre apresentações. Preservados períodos, soma inteira e refresh específico; sem persistir saldos |
| Cartões — `useFinanceCreditCards`, `FinanceCreditStore` | Registry compartilhado por sessão/contexto, TTL/dedupe/CRUD já existentes. Contexto ganha geração de invalidação para não reviver store anterior ao sair/reingressar no casal |
| Faturas/parcelas — store, `FinanceCreditArea`, histórico/commitments | Cache de domínio por cartão/ciclo/fatura, revisões e validação owner/ID. Preservado; só a apresentação do detalhe muda de altura |
| Resumo mensal/categorias — `financeMonth`, `useFinanceCategories` | Ledger derivado, categorias em cache de sessão. Totais não mudam; categorias antigas passam a reconciliar em vez de ficarem indefinidamente sem leitura |
| Metas — `MonthlyGoalPage`, `monthlyGoals.ts` | Meta atual já compartilhada, histórico direto a cada abertura. Histórico agora usa chave comum; mutações confirmadas invalidam meta atual/histórico/projeção de Memórias da sala |
| Notificações — `useAgendaReminders`, `notifications.ts` | Permissão/subscription no navegador/worker; chave pública via API. Não se persiste subscription em cache novo nem se altera push/worker; GET simultâneo pode compartilhar transporte |
| Aparência/Configurações — `LoveThemeProvider`, `AppearanceAccountSync` | Preferências locais e por conta já persistidas, com normalização/fallback; mantidas. Não é cache de perfil/finanças e não é criptografia |
| Hooks compartilhados — `sessionDataCache.ts`, providers | Cache global do documento tinha dedupe, mas não TTL/limite nem limpeza explícita de logout. Melhorado no próprio mecanismo; serviços recriados na troca de conta |
| Realtime — `services/realtime.ts`, consumidores | Canais/cleanup e proteção de apresentações da Agenda já existentes. Preservados; retorno após background consulta novamente quando necessário, sem supor entrega de eventos com app fechado |

Não havia IndexedDB de negócio nem regra Workbox genérica para APIs privadas. Abas principais já eram preservadas por `AppShell`; não se substituiu essa navegação. O overlay de boot espera readiness da Home e não foi removido/encurtado por timer artificial.

## Causas e mudanças de dados

### Cache existente, sem camada concorrente

`sessionDataCache` continua dono das leituras de sessão: Map em memória, com `load/read/write`, dedupe e invalidação por prefixo. Bundles de perfil passam a usá-lo, removendo o Map paralelo do serviço. Consumidores continuam donos do estado de UI, erro, draft e Realtime; não foi criado provider universal de payloads nem biblioteca de queries.

- **Frescor:** 30s desde a leitura/escrita aceita. Loader normal reutiliza snapshot fresco; snapshot antigo pode aparecer enquanto o consumidor faz a leitura autoritativa.
- **Retenção consultável:** 15min. Expiração é preguiçosa na consulta, sem timer de varredura; um valor expirado não é devolvido por `read`. Isso não zera imediatamente bytes antigos na memória/estado de uma tela ainda montada.
- **Limite:** LRU de até 96 entradas concluídas. Requests pendentes não são expulsos para iniciar duplicatas; pode haver excesso temporário enquanto vários pedidos estão em voo. O limite é de entradas, não um orçamento de bytes.
- **Corridas:** `writeSessionData` substitui a leitura pendente. Resposta cujo request já não pertence à entrada não a repovoa; devolve o valor mais novo já confirmado ou rejeita a leitura invalidada. Home/Agenda/Memórias/Recado/Meta/Perfil também usam versões de leitura/cleanup.
- **Falhas:** erro transitório mantém snapshot ainda consultável no cache; estado visual segue o consumidor. 401/403 remove a entrada pertinente e os consumidores modificados limpam/quarentenam a apresentação correspondente. Loading frio, vazio após sucesso e retry continuam distintos.

O cache próprio de feed mantém frescor de 5min, agora limitado a 32 páginas e com peek expirando após 15min. Stores financeiros conservam as revisões/TTL específicos existentes; não se afirma que todo Map do app ganhou a política geral.

### Transporte e bootstrap

`ApiClient.get` compartilha somente GET JSON simultâneo da mesma URL completa e credencial exata, dentro da instância. A entrada é removida ao finalizar; não existe retenção de resposta concluída nessa camada. SSE, blobs e writes não usam esse dedupe. Escritas rompem a associação de leituras no início/fim e não são repetidas automaticamente. Mudança de contexto rompe também as associações do transporte, evitando que a nova apresentação entre no request do contexto anterior.

Bootstrap coalesce refreshs concorrentes por geração. O caminho comum lê perfil e sala em paralelo; parceiro continua dependendo da sala validada. Cleanup pendente conserva sua ordem anterior e a conferência do request. Erro de perfil incompleto continua levando ao onboarding; não se exige sala válida para mostrar essa etapa. Rejeição de identidade/membership não mantém a árvore privada pronta. Uma leitura remota de membership continua necessária ao retomar: não foi substituída por TTL local.

### Chaves e contexto

| Conjunto | Identidade da chave/fronteira |
| --- | --- |
| Home, Recado, Memórias | Dataset + sala + usuário; seleções específicas conservam seus parâmetros |
| Agenda primária | `agenda:<room>:<user>:primary:<window.key>`; janela contém início/fim e política fixa de limite/recorrência |
| Agenda estendida/Memórias da Agenda | Chave primária ou prefixo da sala/usuário + tipo/intervalo consultado |
| Perfil | `profile:<targetUser>` dentro do namespace de sessão/membership, limpo na troca do viewer/contexto |
| Meta | `monthly-goal:<room>:<user>` para atual; `monthly-goal-history:<room>:<user>` para histórico; servidor continua escolhendo mês atual |
| Categorias | JSON com dataset/sala/usuário |
| Finanças | Chaves existentes de usuário/sala/visão/mês e cartão/fatura/ciclo; registry de crédito inclui sessão/serviço/membros/geração |
| Feed | Sala, autor, âncora, offset e limite; serviço atual pertence à conta e é limpo na mudança de membership |

Logout/troca de conta limpam `sessionDataCache`; serviços são recriados. Sala/membros alterados limpam cache/feed, rompem dedupe de transporte e avançam a geração usada pelo registry de crédito. Router remonta a árvore privada nesses limites, removendo estado/scroll/overlays do contexto anterior. Edits comuns de nome/bio/data de relacionamento não mudam essa chave. Readiness de conta anterior fica oculta enquanto o bootstrap atual não resolve. Dados inacessíveis não reaparecem em login; nenhuma dessas proteções substitui RLS.

### Mutações e Realtime

- Criação/edição/exclusão de eventos conserva projeção confirmada e invalida o prefixo de Agenda da conta/sala. Criação pelo `+` conserva o seed da janela primária atual.
- Recado mantém escrita confirmada no cache comum; memória/interação/exclusão conserva os handlers existentes de projeção e invalidação.
- Atualização/onboarding de usuário invalida seu bundle de perfil após confirmação; troca/remoção de imagem conserva a invalidação do serviço de perfil. Assim, voltar de Configurações não reutiliza nome/bio antigos como snapshot fresco.
- Serviço de metas invalida meta atual, histórico e projeção em Memórias somente após HTTP bem-sucedido; os componentes continuam projetando o retorno confirmado.
- Cadastro/edição/exclusão/arquivo de cartões e compras/pagamentos/estornos continuam nos métodos `accept*` e revisões anteriores do store. Não há fila offline nem retry novo de write financeiro.
- Realtime continua com os nomes/cleanup existentes, inclusive IDs independentes nas apresentações da Agenda. Eventos pertinentes continuam forçando leitura/invalidação; foco/visibilidade/online do caminho normal usam validade do cache. Não há assinatura adicional de cartões ou garantia de eventos entregues com o documento fechado.

## Persistência, reabertura e offline

**Memória apenas:** perfil, membership, recado, metas, eventos, metadados privados de mídia, categorias autorizadas e dados financeiros. Não se gravou JSON privado em localStorage/IndexedDB, não se criou criptografia com chave ao lado do conteúdo e não se ampliou cache de URLs/tickets assinados. A política é conservadora porque o projeto não tem desenho de proteção/consentimento/expiração para esses snapshots em disco.

**Persistência mantida:** shell JS/CSS/HTML/fontes/ícones via Workbox; aparência/cores/layout por mecanismos existentes de localStorage e sincronização de conta. Sessão Supabase continua com o SDK, sem cópia adicional de token. `sessionStorage` existente de atividade da Home, guards de reload e framing local não virou banco de negócio. Storage indisponível conserva os fallbacks existentes; memória não depende de storage nem precisa de migration/versionamento serializado.

**Fechar/reabrir:** se o documento continua vivo em background, abas, stores e dados recentes são reutilizados, com reconciliação ao retornar. Se o sistema encerra o processo ou a página recarrega, esses dados privados desaparecem e há bootstrap/leitura remotos. O caminho frio ficou mais concorrente, mas não recebe snapshot privado de outra sessão.

**Workbox mantido:** precache de assets do build; `version.json` NetworkOnly/excluído do precache; sem runtime cache de Supabase/API/fotos privadas, sem auth callback em cache e sem worker concorrente. Registro, worker alvo, aviso/readiness, guards de reload, push e limpeza de desenvolvimento não mudaram. Offline pode conservar dados já montados com aviso de rede; início frio não promete abrir negócio privado nem salvar. Não se implementou novo modo offline ou etiqueta de saldo persistido, pois não há saldo persistido novo.

Imagens mantêm variantes e limites existentes. Cache HTTP de navegador/CDN não é promessa de acesso offline, confidencialidade ou validade de uma URL; tickets de download e recursos com prazo não foram adicionados ao cache. Não houve download/prefetch de coleção inteira para acelerar navegação hipotética.

## Detalhe da fatura

**Causa:** detalhe usava `roomy`, que estabelecia somente min-height de até 540px e max-height do viewport. A altura restante seguia o conteúdo de `<details>`; expansão/colapso alterava a altura exterior. Não foi encontrada animação de altura necessária para preservar esse comportamento.

**Novo contrato:** `FinanceCreditSheet.stableHeight` é opt-in, independente do preset `credit`. Usa a altura disponível de `useFinanceSheetViewport` desde a abertura, com fallback `100dvh` menos safe top. Orientação/viewport real podem adaptar essa altura; estados dos acordeões não participam do cálculo.

- Região A: alça independente e header existente com nome, Info, menu, Fechar/Voltar.
- Região B: `fixedContent` recebe status, valor, ações, limites, datas e breakdown existentes.
- Região C: corpo flex com `min-height: 0`, `overflow-y: auto` e overflow-anchor desabilitado; Compras, Próximas faturas, Recorrentes e Histórico mantêm componentes/estado e rolam nesse corpo.
- Em altura extrema/fonte ampliada, o header/resumo também pode rolar para não esconder controles; normalmente só o corpo precisa rolar. Padding de safe area continua no corpo existente.
- Alça, Back/Escape/backdrop, guards de busy, foco e motion continuam na base. Rolagem não ganha gesto de dismiss; nenhum cálculo ou handler financeiro mudou.

CSS novo é separado. `FinanceCreditCardStack.tsx` e `financeCredit.css` conservam os hashes do início da rodada, preservando a restauração anterior do carrossel.

## Arquivos desta rodada

Código existente (24):

- `web/src/utils/sessionDataCache.ts`.
- `web/src/services/http.ts`, `AppServicesProvider.tsx`, `profiles.ts`, `posts.ts`, `monthlyGoals.ts`, `users.ts`.
- `web/src/features/auth/SupabaseAuthProvider.tsx`, `SessionBootstrapProvider.tsx`.
- `web/src/router/AppRouter.tsx`.
- `web/src/features/home/useHomeData.ts`.
- `web/src/features/memories/useMemories.ts`.
- `web/src/features/agenda/AgendaPage.tsx`, `agendaData.ts`, `useAgendaMemories.ts`.
- `web/src/features/create/CreateTogetherPage.tsx`.
- `web/src/features/monthlyGoals/MonthlyGoalPage.tsx`.
- `web/src/features/notes/SharedNotePage.tsx`.
- `web/src/features/profile/UserProfilePage.tsx`, `ProfileFeedPage.tsx`.
- `web/src/features/finance/FinanceCreditArea.tsx`, `FinanceCreditSheet.tsx`, `useFinanceCategories.ts`, `useFinanceCreditCards.ts`.

Código novo: `web/src/features/finance/financeCreditInvoiceSheet.css`.

Documentação existente (12): `README.md`, `CHANGELOG.md`, `docs/ai-project-context.md`, `docs/architecture.md`, `docs/development-workflow.md`, `docs/security-and-privacy.md`, `docs/design-system-usage-guide.md`, `docs/index.md`, `docs/modules/finance.md`, `docs/modules/agenda.md`, `docs/modules/product.md`, `docs/modules/pwa.md`. Novo: este relatório. `docs/deployment.md` foi lido; nenhum contrato de publicação mudou, portanto permaneceu intacto.

## Revisão, riscos e próximos passos

`git diff --check` sem erros. Revisados chaves/imports/consumidores, validade/evicção, invalidação, concorrência, contexto auth/membership, cleanup de listeners e layout/overflow. Não há novas dependências, backend, schema ou configuração de host necessária para esta rodada. A projeção de vínculo de fatura do backend pendente no workspace continua pertencendo à rodada anterior e conserva seu requisito de publicação coordenada.

**Não executados:** build, typecheck, scripts/checks automatizados, browser, emulador, perfil de requests, Android/PWA, orientação, fonte ampliada e tema em dispositivo. PASS históricos não cobrem estes fontes. O relatório não certifica execução, RLS remoto, economia de tráfego medida, latência, FPS ou segurança contra script malicioso na mesma origem.

Limites: nem todos os stores financeiros foram unificados; histórico de metas ainda usa a API existente sem paginação nova; dados de um documento retido podem necessitar refresh; permissões remotas só são conhecidas após leitura/evento; memória não protege contra código da mesma origem; GC/evicção não equivalem a apagamento forense de navegador. A validade de 30s e os limites devem ser medidos em uso real. Se o usuário desejar conteúdo privado após reinício completo, requer desenho específico de privacidade/consentimento/retenção antes de persistir.

Próximos passos recomendados: executar checks técnicos autorizados, medir waterfall fria/quente e duplicatas em Android/PWA, validar concorrência com Realtime e só então ajustar TTL por conjunto. Evitar prefetch global ou persistência de saldos/fotos para mascarar gargalo de serviço remoto.

## Checklist manual

### Evidência posterior informada na preparação da entrega Git

Após as quatro correções finais de TypeScript em `sessionDataCache.ts` e `useMemories.ts`, o usuário informou `npm run typecheck` e `npm run build` web aprovados (Vite 6.4.5, PWA gerada), além do último npm audit com zero vulnerabilidades. O agente não reexecutou esses comandos; a preparação da entrega só revisou fonte/Git e documentação, sem nova mudança de código. Essa informação complementa a inspeção estática original acima, sem transformar os testes de dispositivo, o backend isolado ou os deployments em validação aprovada. Commit/push foram autorizados nesta etapa posterior; o registro de ausência de commit na rodada de implementação continua histórico.

### Roteiro de dispositivo e integração ainda pendente

1. **Fatura:** abrir dois cartões, expandir/fechar cada seção e várias simultâneas; conferir altura externa constante e acesso ao final de listas longas. Testar viewport baixo/paisagem, safe areas e fonte ampliada; header/resumo deve rolar apenas quando necessário.
2. **Gestos:** testar alça deliberada, gesto curto, rolagem da lista, Fechar, Back/Escape, backdrop, Info/menu, adicionar compra e pagamento. Conferir bloqueio durante operações e carrossel original.
3. **Navegação:** primeira abertura e retorno entre Home, Memórias, Agenda, Meu/Nós, perfil próprio/parceiro e Meta. Observar reutilização abaixo de 30s, refresh acima disso e ausência de vazio/skeleton falso. Não confundir processo retido com reinício completo.
4. **Retorno:** background breve/longo, foco/visibilidade, desconexão/reconexão, reload e fechamento total da PWA. Confirmar bootstrap remoto no caminho frio e reconciliação sem supor entrega de Realtime no período fechado.
5. **Cache e concorrência:** com painel de rede, observar GETs idênticos simultâneos, abertura de apresentações concorrentes e requests atrasados durante edição/remoção. Confirmar que resposta anterior não desfaz a confirmação mais nova. Repetir em rede lenta/erro/retry e com 401/403 controlado.
6. **Mutações intencionais:** em ambiente apropriado, editar campo permitido de perfil, criar/excluir memória pelo fluxo autorizado, editar evento/Recado/Meta e cartão. Conferir projeção imediata, retorno à tela e reconciliação. Não criar registros financeiros para testes sem decisão do usuário.
7. **Finanças:** verificar totais, parcelas, estornos, faturas pagas, competências, rótulos pessoais/compartilhados e ordenação. Se criar transação intencionalmente, conferir uma única ocorrência, ID correto do cartão e propagação para a aba preservada.
8. **Privacidade:** logout/login da mesma conta, outra conta autorizada, mudança de sala/membros, saída/reentrada no mesmo casal e rejeição de acesso. Não deve aparecer conteúdo anterior; overlays/viewers anteriores devem sair com a árvore privada.
9. **Persistência/evicção:** reiniciar completamente, testar storage indisponível e cache frio/evicto. Tema/shell mantêm fallback; dados privados exigem leitura autorizada. Inspecionar que nenhuma nova base IndexedDB/localStorage ou cache Workbox privado foi criada.
10. **PWA/visual:** Android Chrome/PWA instalada, claro/escuro/acento customizado, teclado, reduced motion e atualização com worker anterior/novo. Conferir ausência de loops, telas pretas ou regressão do `+` e canais concorrentes da Agenda.

Todos os passos de execução acima permanecem pendentes do usuário nesta rodada.
