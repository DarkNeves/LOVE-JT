# Design System — Stage 6, parte 8: apresentação da listagem de Finanças

## Estado inicial e referências

Branch `main`, com 21 arquivos rastreados modificados e 16 não rastreados.
Todo o trabalho acumulado foi preservado. Capturados hashes SHA-256 de 220
arquivos em `web/src` e `docs` antes das edições. O diff contra HEAD inclui
etapas anteriores; não representa somente esta execução.

Consultados os relatórios Stage 2 Parts 1–2, Stage 5 Part 2/plus-menu,
regressão de Agenda/Finanças e Stage 6 Parts 5–7, confrontados com o fonte atual.
O pedido informa teste manual anterior bem-sucedido do usuário para as ações
do +. Isso é contexto de preservação, não validação nova desta execução.

## 1–4. Arquitetura, componentes e classificação da auditoria

FinancePage compõe cabeçalho, período, visão Meu/Nós, resumo mensal, cartões,
Programados, categorias, Contas anotadas e Movimentações. FinanceMovementsList
é reutilizada na prévia de cinco movimentos e no sheet Ver todos. A apresentação
do resumo detalhado tem lista própria, sem as mesmas ações das linhas principais.

| Elemento auditado | Classificação | Decisão |
| --- | --- | --- |
| PageHeader e Button de adicionar em FinancePage | Já padronizado | Manter h1, nome Adicionar movimentação, ícone oculto, disabled e handler |
| FinancePeriodHeader e visão Meu/Nós | Já padronizado nas bases aplicáveis / especializado | Icon buttons nomeados, chevrons ocultos, mês com live region e radiogroup com teclado; preservar datas, limites e seleção |
| HomeSection | Já reutilizado | Cabeçalhos h2, ícones ocultos, action slot, altura e motion existentes mantidos |
| EmptyState e ErrorState | Já padronizado | Reutilizados em movimentos, resumo, categorias e Programados; manter mensagens, condições e retry |
| Loading e refresh | Especializado e preservado | Textos role=status nas áreas de resumo/listagem; MonthFigures já usa aria-busy={!ready}; não criar flag de refresh |
| ContentSkeleton | Adiado por incompatibilidade | Não usado no recorte; não há variante específica de Finanças. Trocar textos/skeletons especializados alteraria a apresentação |
| FinanceMovementsList | Especializado e preservado | Linhas button/div conforme ação, nomes acessíveis e ícone em span aria-hidden; sem wrappers ou mudanças em click/valores/origem/datas |
| Gap entre movimentos e margem de Ver todos | Seguro consolidar | Dois literais de 6px equivalentes ao token existente --space-6 |
| FinanceMonthSummary | Especializado e preservado | Totais, sinais, formato monetário, layout adaptativo, filtro e sheet próprios; não generalizar |
| FinanceCategoryTotalsCard | Especializado e preservado | Valores e participação com progressbar nomeada; ícones decorativos já ocultos |
| FinanceCreditSummaryCard | Especializado e preservado | Carteira, skeleton/status, nomes e ações de cartão próprios; não impor EmptyState/PageHeader |
| FinanceScheduledCard | Especializado e preservado | Pagamentos, confirmação, status, ícones e loading por item; Button já expõe busy durante isLoading |
| Contas anotadas e Caixinha | Adiado para recorte próprio | Contas inclui CRUD/competência/diálogos; Caixinha está desativada por flag na página e tem fluxo próprio. Nenhuma migração de formulário, ícone interno ou feedback |

As listas principal e do resumo repetem parte da estrutura visual, mas já
compartilham classes finance-transactions/finance-transaction. Seus contratos
de ação, metadados e apresentação diferem. Não justificar extração pela aparência.
Estados compactos e feedback financeiro também não são intercambiáveis apenas
por conterem texto de loading/erro. Nenhum componente ou variante criado.

Não existe botão geral .refresh-button nesse recorte de FinancePage. retrySummary
atualiza dados e período analítico; summaryReady é prontidão combinada, não uma
flag nova de todas as atualizações. Não acrescentado aria-busy mecanicamente a
retry ou à página inteira. O busy existente não foi reinterpretado ou alterado.

## 5–6. Alterações efetivas e arquivos

Modificado somente `web/src/features/finance/financeInteraction.css`:

- `.finance-movement-list`: gap 6px → var(--space-6).
- `.finance-movements-all`: margin-top 6px → var(--space-6).

Criado `docs/design-system-stage-6-part-8.md`.
Nenhum TS/TSX foi editado. Nenhum CSS global, de resumo, crédito ou checklist
foi alterado. Os demais seletores do arquivo local, inclusive calendário,
formulários e opções, permanecem idênticos.

O primeiro seletor atende à prévia e à lista completa via FinanceMovementsList;
o segundo atende ao botão Ver todos da prévia. Foram preservados consumidores,
estrutura das linhas, limites, ordem, callbacks e lifecycle do sheet.

## 7–9. Tokens, acessibilidade e equivalência visual

--space-6 já está definido em :root como 6px; não foi encontrada redefinição
desse token no fonte de web/src. Nenhum token foi adicionado ou modificado.
Os dois valores de espaçamento permanecem equivalentes por inspeção do fonte.
Seletores, especificidade, ordem e demais declarações não mudaram.

Não houve alteração acessível nesta execução. No recorte principal inspecionado,
ações icon-only já têm aria-label; ícones decorativos de período, cabeçalhos,
resumo e movimentos já estão ocultos. Ver todos é nomeado por texto visível.
Preservados headings, elementos nativos, foco, tabulação, hit targets, disabled,
aria-haspopup, radiogroup, role=status/alert e progressbar existentes.
Isso não equivale a uma certificação de acessibilidade do módulo completo.

Sem mudança em moeda, sinais/cores de valores, tipografia, raios, sombras,
bordas, cards, responsividade, safe areas, temas/acento ou animações.
Equivalência de literais e fonte não comprova valores computados ou renderização;
nenhum browser ou dispositivo foi executado.

## 10–11. Performance e proteção financeira

Somente duas referências CSS substituem literais; nenhum estado, efeito, timer,
assinatura, requisição, contexto, dependência, wrapper ou animação adicionado.
Memoização, seletores e renderização React preservados. Sem profiling ou promessa
de melhoria de desempenho.

FinancePage permanece byte a byte igual ao início, incluindo useState com
initialComposerOpen e useLayoutEffect com setComposerOpen(initialComposerOpen),
dependência dessa prop e demais resets. quickCreateEntry, onComposerClosed,
abertura pela navegação e FinanceTransactionSheet permanecem intactos.

Criação/edição/exclusão, parsing/formatação monetária, saldos, competência,
parcelas, cartões, limites, faturas/pagamentos, categorias, transferências,
escopos, filtros/sorting, datas/fusos, validação e persistência não foram alterados.
Hooks, stores, serviços, consultas, Realtime e confirmações não foram editados.

AppShell, AppRouter, CreationRouteOverlay, CreateTogetherPage, AgendaPage e
useAgendaMemories permanecem iguais ao snapshot inicial. Identidades distintas
dos canais da Agenda e intenção inicial de abertura de Finanças preservadas.
O fluxo do menu + não foi modificado nem reexecutado.

## 12. Conferências estáticas e validações pendentes

- Git inicial, referências, JSX/APIs, CSS, tokens e consumidores inspecionados.
- Comparação SHA-256 dos fontes/documentos com snapshot anterior às edições.
- Expandir apenas as duas novas referências no CSS em memória reproduz o hash
  inicial do arquivo, sem reversão em disco.
- `git diff --check` e inspeção de whitespace do documento novo.

Não executados build, typecheck, testes automatizados, servidor, browser,
emulador, dispositivo ou leitor de tela. Nenhuma validação nova de runtime,
performance, aparência ou comportamento financeiro.

Validação posterior: espaçamento da prévia/lista completa e botão Ver todos,
viewport estreito, temas/acento e estados vazio/erro/loading. Conferir teclado,
foco, abrir/fechar Ver todos e retorno das ações existentes. Como proteção
acumulada, revalidar Lançar um gasto e Planejar algo junto pelo +, cancelar,
salvar e voltar. Esses fluxos não foram executados nesta etapa.

## 13. Oportunidades e próximo alvo recomendado

Não se migrou Finanças inteira. Resumos, linhas, carteira e estados financeiros
continuam especializados ou já padronizados; sua unificação não é necessária
para este recorte. Contas anotadas pode ter auditoria isolada de ícones decorativos
em seus controles nomeados, após confirmar seus consumidores e fronteiras de
diálogos; não foi iniciada aqui. Formulários e fluxos de pagamento seguem fora.

Após validar as etapas acumuladas, recomenda-se auditar a apresentação de Metas,
somente cabeçalhos, ações simples e feedback, preservando progresso, cálculos,
persistência e compositor. É recomendação, não implementação.

Execução encerrada no Stage 6 Part 8. Todas as alterações anteriores do Design
System preservadas. Demais telas, backend/Supabase, notificações, PWA/SW e
`/frontend` não foram editados. Nenhum commit, push, deploy, instalação de
dependência, migração ou operação Git destrutiva realizado.
