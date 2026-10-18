# Correção urgente — Agenda e Finanças pelo menu +

## 1. Estado inicial do Git

Branch `main`, com 17 arquivos rastreados modificados e oito arquivos não
rastreados antes desta correção. Incluem as etapas anteriores do Design System,
a implementação inicial da transição e seus documentos. Não houve reset,
checkout, descarte, staging ou commit. Capturados hashes SHA-256 de 212 arquivos
de `web/src` e `docs` antes da edição para identificar o escopo desta execução.

## 2. Agenda: evidência da falha

`AppRouter` preserva a página de origem enquanto `CreationRouteOverlay` monta
outra `AgendaPage` com `initialComposerOpen=true`. O `AppShell` também mantém abas
anteriores em `tabSlots`: estar em Home não garante que Agenda esteja desmontada.
`active=false` fecha seus diálogos, mas não desliga suas inscrições Realtime.

As duas instâncias usavam os mesmos nomes:

- `AgendaPage`: `love-jt-agenda`, para eventos.
- `useAgendaMemories`: `love-jt-agenda-memories`, para memórias, quando habilitado.

`services/realtime.ts` cria o canal por `${name}-${roomId}`, adiciona listeners
com `.on('postgres_changes', ...)` e chama `.subscribe()`.
Na versão instalada e registrada no lockfile, `@supabase/realtime-js` 2.115.0:

- `RealtimeClient.channel()` devolve o canal existente quando o tópico coincide.
- `RealtimeChannel.on()` lança erro se forem adicionados listeners de mudanças
  a um canal que já está entrando ou entrou: `cannot add 'postgres_changes'
  callbacks ... after 'subscribe()'.`

Assim, montar a segunda Agenda enquanto a primeira está inscrita pode lançar
uma exceção no efeito de montagem, interrompendo a apresentação. Não é uma
espera necessária por dados nem uma flag de abertura ausente: a prop já chegava
como true e o compositor não depende do status de carregamento da lista.

**Limite da conclusão:** a colisão e o caminho de exceção são verificáveis no
fonte local. Não foi recebido stack trace nem identificada a origem exata da
sessão relatada. Não se afirma que essa seja a única causa possível da tela
preta, especialmente numa sessão sem Agenda montada. A correspondência com o
incidente concreto e o resultado da correção precisam de verificação manual.

## 3. Finanças: evidência da falha

`CreationRouteOverlay` passa `initialComposerOpen=true` para `FinancePage`.
Seu `useState` abria o compositor, mas o `useLayoutEffect` de reset por
`room.room_id`/`userId` também executa na montagem e fazia
`setComposerOpen(false)`. A nova apresentação não usa `state.financeOpen`;
portanto o efeito seguinte de navegação não o reabria.

Além disso, o observador de fechamento pode registrar o primeiro estado aberto
e, no render seguinte, interpretar o reset como fechamento, chamando
`onComposerClosed`. Isso explica o compositor suprimido e a apresentação
encerrada sem ação do usuário. O reset antes da exibição é confirmado em fonte;
nenhuma reprodução foi executada.

## 4. Fluxo antes e depois

Trecho comum preservado: botão Adicionar em `BottomNavigation` →
`AppShell.openQuickCreate` → push da origem com `quick-create=1` → portal
`QuickCreateSheet` em `CreateTogetherPage` → `onAction` →
`AppShell.selectQuickCreateAction` → guarda síncrona contra repetição → replace
para o destino com `backgroundLocation`, `quickCreateAction` e
`quickCreateMenuBehind` → `AppRouter.creationOverlayMode` → camada acima da origem.

Antes da correção:

- Agenda recebia a intenção e montava seu compositor, mas os efeitos da segunda
  página podiam colidir com as inscrições da Agenda preservada e lançar erro.
- Finanças recebia a intenção, mas seu reset de montagem a sobrescrevia com false.

Depois da correção, no código:

- Agenda mantém o mesmo `initialComposerOpen`, `active=true`, evento novo/null,
  sessão e hook de lembretes. Apenas os nomes dos dois canais da apresentação
  recebem um identificador React estável por instância (`useId`). Os canais da
  aba normal mantêm os nomes existentes. Filtros, callbacks, carregamento,
  cache e persistência não foram reescritos.
- Finanças aplica `initialComposerOpen` também no reset de montagem. Fora da
  apresentação do +, o valor padrão continua false. `quickCreateEntry` continua
  true nesse fluxo. Os campos e stores recebidos pelo sheet permanecem os mesmos.
- A entrada da camada continua imediatamente. O descarte do menu e o retorno
  continuam pelo mecanismo existente, descrito abaixo.

## 5. Arquivos modificados nesta correção

- `web/src/features/agenda/AgendaPage.tsx`: identidade dos canais da apresentação;
  encaminhamento ao hook de memórias e dependência do efeito correspondente.
- `web/src/features/agenda/useAgendaMemories.ts`: parâmetro opcional de nome da
  inscrição, com o nome anterior como padrão. Mesmos callbacks/filtros/cleanup.
- `web/src/features/finance/FinancePage.tsx`: reset de montagem preserva a prop de
  abertura; dependência explícita dessa prop.
- `docs/design-system-stage-5-part-2-plus-menu.md`: aviso de regressão posterior.
- Este documento.

AppShell, AppRouter, CreationRouteOverlay, CreateTogetherPage, Memória, Recado,
Perfil, hooks globais, Modal, BottomSheet, CSS, tokens, dependências/lockfile,
serviços/Supabase, autenticação, PWA/SW, backend e `/frontend` não foram editados
nesta correção. O módulo Realtime instalado foi somente lido como evidência.

## 6–7. Inicialização dos compositores

Agenda continua usando `EventComposerModal`, seu efeito de inicialização e seus
defaults de data/hora, escopo, categoria, recorrência e status. A correção remove
a disputa entre inscrições que podia interromper a montagem; não cria outro
compositor nem espera pela consulta de eventos.

Finanças continua usando `FinanceTransactionSheet`, seu efeito de inicialização,
`quickCreateEntry` e todos os parâmetros anteriores. O estado aberto deixa de ser
cancelado pelo reset. Ações normais de salvar/cancelar continuam podendo fechar
o sheet; o reset não depende de `composerOpen`, logo não o reabre ao cancelar.

## 8. Ciclo de vida do menu

Sem alteração nesta correção: ao selecionar, a ref síncrona bloqueia escolhas
repetidas. O menu coberto fica inert/aria-hidden e libera seu trap. A camada
opaca entra por cima. Seu próprio `animationend` informa cobertura e o portal
do menu é descartado diretamente, sem saída visível. Reduced motion usa layout
effect. Fechamento antecipado também descarta o menu. Nenhum delay foi adicionado.

## 9–10. Memória, Recado, foco, scroll e histórico

Os caminhos de Memória e Recado que passaram no teste manual do usuário foram
preservados byte a byte nesta execução, assim como sua orquestração compartilhada.
O relato anterior é evidência do teste do usuário, não um novo teste desta correção.

O histórico continua origem A → menu B (push) → destino C (replace de B) → A ao
fechar, com o fallback existente para entrada direta sem predecessor SPA.
Não há replace adicional para limpar intenção depois de registrar o diálogo.
O retorno continua aguardando restaurações pendentes de histórico de diálogos.

O compositor superior mantém o foco/Escape/backdrop/back pelos hooks existentes;
a camada de página não adiciona outro trap modal. A página original permanece
montada, o lock da camada continua ativo durante a cobertura, e o launcher/scroll
são restaurados pelo mecanismo existente. Nenhum código desses mecanismos mudou.

## 11–12. Transição e fallback

A abertura imediata continua implementada para as quatro ações. Não foi
introduzido fallback temporário nem reativada a espera pela saída do menu.
Não se afirma que a aparência tenha sido verificada nesta execução.

## 13. Conferências estáticas

- `git status --short`, branch atual e diff não commitado inspecionados.
- Rastreio dos quatro destinos, props, flags consumidas, reset de montagem,
  efeito de fechamento, inscrição/cleanup e descarte do menu.
- Leitura do cliente Realtime instalado e versão do lockfile, sem execução.
- Comparação por hashes de todos os fontes/documentos anteriores ao trabalho.
- Reversão somente em memória das substituições listadas nos três fontes:
  SHA-256 resultante idêntico ao snapshot inicial em cada arquivo. Nenhum fonte
  foi revertido em disco; confirma que o restante do conteúdo foi preservado.
- Inspeção do diff das três alterações de fonte; handlers de salvar e validação
  permanecem intactos, assim como filtros, consultas e cálculos.
- `git diff --check`, sem erros de whitespace; os avisos LF/CRLF são do Git.

## 14–15. Não executado e riscos a validar

Não foram executados builds, typechecks, testes, servidores, browsers ou
emuladores. Não há aprovação dos critérios funcionais/visuais em runtime.

Validação manual necessária, priorizando Agenda e Finanças:

1. Abrir os dois compositores desde Home recém-aberta, desde a própria aba e
   desde Home/outra aba após visitar Agenda/Finanças. Conferir console da Agenda.
2. Criar/salvar/cancelar evento, incluindo escopo, datas/horas, categoria,
   recorrência e seletor aninhado. Conferir atualização da Agenda de origem.
3. Criar/salvar/cancelar gasto; conferir receita, escopo pessoal/casal, categorias,
   valores, forma de pagamento, cartão/fatura e datas, sem alterar suas regras.
4. Toques repetidos, fechar durante entrada, Escape, backdrop, Back/Forward e
   entrada direta; menu não reaparece, foco/scroll/locks retornam corretamente.
5. Confirmar ausência de flash/tela vazia, reduced motion, repetidas aberturas e
   desmontagens. Conferir cleanup dos dois canais da Agenda e ausência de erros
   de inscrição, inclusive no ciclo de efeitos do StrictMode em desenvolvimento.
6. Revalidar Memória e Recado como proteção contra regressão, embora seus fontes
   e a orquestração não tenham sido alterados nesta correção.

A preservação de duas árvores de página continua sendo o contrato anterior;
não houve profiling de custo nem mudança no gerenciador global de inscrições.
Se a Agenda falhar sem outra Agenda montada, o erro/stack trace desse cenário é
necessário para identificar uma causa adicional em vez de atribuí-la à colisão.

## 16. Operações não realizadas

Nenhum commit, push, deploy, instalação, migração ou operação Git destrutiva.
Nenhum trabalho de Stage 6 ou melhoria adicional do Design System.
