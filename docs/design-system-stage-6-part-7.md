# Design System — Stage 6, parte 7: apresentação da listagem da Agenda

## Estado inicial e referências

Branch `main`, com 21 arquivos rastreados modificados e 15 arquivos não rastreados.
Todo o trabalho acumulado foi preservado. Capturados hashes SHA-256 de 219 arquivos
de `web/src` e `docs` antes das edições. O diff contra HEAD inclui etapas anteriores.

Revisados nesta conversa os relatórios do Design System, especialmente Stage 4,
Stage 5 Part 2/plus-menu, regressão de Agenda/Finanças e Stage 6 Parts 4–6,
confrontando as decisões com o fonte atual.

O pedido atual informa que as duas regressões do + foram corrigidas e passaram
no teste manual do usuário. Essa informação foi tratada como restrição de
preservação, não como validação nova realizada por esta execução.

## 1–4. Arquitetura, reuso e classificação

Inspecionados AgendaPage, AgendaShell, AgendaListView, AgendaEventCard, contratos
de apresentação/calendário, estados e CSS local. As dependências de dados,
compositor e lembretes foram consultadas somente para identificar as fronteiras.

| Elemento / consumidor | Reuso ou especialização encontrada | Classificação / decisão |
| --- | --- | --- |
| AgendaPage | Estado de modos/datas/eventos, dados/cache, compositor, lembretes e composição das visões | Alterar somente três atributos no JSX da listagem; todo o restante preservado |
| AgendaShell | h1 próprio, Button Novo, icon-button de retorno, modos/tablist, teclado e filtro contextual | Já padronizado onde equivalente; não impor PageHeader ou mudar interação |
| Loading/erro da lista e períodos | ContentSkeleton variant agenda e ErrorState com callbacks existentes | Já padronizado; manter condições, labels e retries |
| Loading/erro mensal | Texto inline role=status e botão .agenda-period-state de retry | Especializado; substituir pelo status de página mudaria dimensões/layout |
| Vazio do bloco Próximos momentos/Planos deste dia | EmptyState com textos dinâmicos e Button Planejar existentes | Já padronizado; não editar ação nem abertura do compositor |
| AgendaListView | Grupos Hoje/Amanhã/Esta semana/Próximos, memoização, filtros, contagens e vazio compacto próprio | Especializado e preservado; EmptyState alteraria estrutura/heading/apresentação |
| AgendaEventCard | Botão memorizado com data/fuso, categoria, escopo, recorrência/status, nome acessível e ícones decorativos já ocultos | Especializado e preservado; nenhuma reescrita ou novo wrapper |
| Ver todos | Botão textual .text-button, X decorativo e handler de data selecionada | Seguro ocultar somente o ícone; texto e handler intactos |
| Refresh | Botão .refresh-button, texto/disabled/spin com isRefreshing e refreshAgenda existente | Seguro expor aria-busy desse estado e ocultar ícone; não trocar por Button |
| Header de agenda-list-section | Gap 12px e margem inferior 15px com tokens existentes equivalentes | Seguro consolidar apenas essas duas declarações |
| CalendarMonth, AgendaDayView/WeekView e datas | Calendário/linhas do tempo de eventos, seleção, gestos e cálculos de domínio | Preservados; não são campos genéricos de seleção de data |
| LoveDatePicker | Base reutilizada indiretamente pelo seletor de data do compositor | Fora da migração da listagem; sem alteração em picker/compositor |
| Datas especiais, memórias e notificações | Seções de domínio, handlers e estado próprios | Preservados; nenhum ajuste de conteúdo, ação ou infraestrutura |

Home/Memórias/Agenda compartilham .refresh-button, mas o JSX de cada refresh
pertence ao consumidor. A classe já concentra os estilos. Não foi criada uma
abstração para remover apenas algumas linhas nem reaplicado Button com spinner
de 18px sobre o refresh atual de 16px. A maior parte da repetição visual simples
já está compartilhada; sem novos componentes.

## 5–6. Alterações efetivas e arquivos

`web/src/features/agenda/AgendaPage.tsx`, somente JSX da apresentação da listagem:

- X de Ver todos recebe aria-hidden=true.
- Botão Atualizar agenda recebe aria-busy=isRefreshing.
- RefreshCw desse botão recebe aria-hidden=true.

Mantidos exatamente handlers, texto, condições de renderização, disabled,
classes, type e tamanhos 15/16px. Nenhuma alteração em onCreate/openCreateComposer,
EventComposerModal, diálogo de detalhes/exclusão ou botão Planejar/Novo.

`web/src/styles/pages.css`, somente `.agenda-list-section > header`:

- gap 12px → var(--space-12).
- margin-bottom 15px → var(--space-15).

Criado: `docs/design-system-stage-6-part-7.md`.
Nenhum outro fonte/documento anterior foi editado nesta execução.

## 7–9. Tokens, acessibilidade e aparência

--space-12 já vale 12px e --space-15 já vale 15px; não há outro valor definido
para esses tokens no fonte inspecionado. Nenhum token criado ou modificado.
Seletores, especificidade, ordem e todos os demais valores CSS foram mantidos.
Não se alteraram cards, calendário, tipografia, cores, dimensões, raios, sombras,
motion, responsividade ou safe areas. Modos de tema/acento customizado permanecem
sob os tokens semânticos existentes. Sem edição de CSS global ou componentes-base.

Ver todos já é nomeado pelo texto visível; X não adiciona informação exclusiva.
Atualizar agenda mantém nome textual, disabled nativo e o spinner existente;
o ícone é decorativo. aria-busy acompanha a flag real que já comanda esse texto/
disabled: load(true) ativa isRefreshing no carregamento principal, e o finally
correspondente a libera. refreshAgenda também atualiza outras fontes/períodos;
não se mudou nem se ampliou a agregação dessa flag para todas as operações.

Não se marcou a página ou o calendário inteiro como busy. Sem live region nova,
IDs, interceptação de teclado, foco automático ou novos handlers. Headings h1/h2,
foco, labels dos cards, tablist/filtros e estados role=status/alert foram preservados.
Não se promete anúncio novo de ocupado em todas as combinações de leitor/browser.

Equivalência de fonte/literais não comprova renderização visual, valores computados
ou acessibilidade em dispositivo. Nenhuma dessas validações foi executada.

## 10–11. Performance e proteção das regressões

Três atributos e duas variáveis CSS, sem estado, efeitos, timers, memoização,
rede, contexto, dependências, assinaturas, wrappers ou animações adicionais.
Impacto esperado mínimo; não houve profiling.

Proteções preservadas em fonte:

- presentationId/useId, subscriptionName e memoriesSubscriptionName de AgendaPage,
  separando as inscrições das apresentações concorrentes, permanecem idênticos.
- A chamada de useAgendaMemories, os efeitos de subscribeToRoomChanges, nomes de
  canais, listeners, consultas, callbacks e dependências não foram editados.
- initialComposerOpen, estados/refs de compositor, consumo de navegação,
  onComposerClosed e criação/edição/exclusão/validação de eventos intactos.
- FinancePage e a correção do reset de abertura inicial permanecem intactos.
- AppShell, AppRouter, CreationRouteOverlay e CreateTogetherPage não foram editados.

Datas/fusos, recorrência, escopo/categorias, filtros/sorting, sincronização,
lembretes, notificações e persistência não foram modificados. useAgendaMemories.ts,
EventComposerModal e todos os componentes especializados permanecem byte a byte
iguais ao início da execução, assim como os demais módulos protegidos.

## 12. Conferências estáticas e validações pendentes

- Estado inicial, docs, JSX/listagem, APIs/estilos, refresh e fronteiras auditados.
- Comparação textual em memória: remover somente os três atributos novos de
  AgendaPage e expandir somente os dois tokens locais de pages.css reproduz os
  respectivos hashes SHA-256 iniciais. Nenhum arquivo revertido em disco.
- Hashes dos demais fontes/documentos comparados ao snapshot, preservando todo o
  Stage 6 anterior e os fontes das correções do menu +.
- `git diff --check` e inspeção de whitespace do documento novo.

Não foram executados build, typecheck, testes, servidor, browser, emulador,
dispositivo, instalação ou migração. Não há validação nova de runtime, visual,
performance ou leitor de tela. A confirmação desta execução é estática.

Validação posterior: refresh normal/ocupado, Ver todos com data selecionada,
foco/Tab, header/lista, loading/erro/vazio, temas e viewport móvel. Revalidar
Planejar algo junto e Lançar um gasto como proteção contra regressões, incluindo
Agenda normal/em cache e cancelar/salvar/voltar. Esses fluxos não foram executados
nem alterados nesta etapa; o relato de teste anterior é do usuário.

## 13. Pendências e próximo alvo recomendado

Não se migrou a Agenda inteira. Cards, listagem agrupada, calendários, seleção,
compositor e mensagens de domínio permanecem especializados ou já padronizados.
Não há justificativa demonstrada para novo wrapper ou migração de PageHeader.

Após validar os recortes acumulados, próximo grupo recomendado: auditoria da
apresentação da listagem de Finanças, limitada a headings/ações/feedback simples,
sem valores, cálculos, competência, cartões/faturas, compositor ou fluxo do +.
É apenas recomendação; nenhum trabalho nesse grupo foi iniciado.

Execução encerrada no Stage 6 Part 7. Demais partes do Design System preservadas.
Nenhum commit, push, deploy, instalação de dependência, migração ou comando Git
destrutivo realizado. Backend/Supabase, PWA/SW, infraestrutura de notificações,
outros módulos e `/frontend` intactos.
