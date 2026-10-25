# Oito melhorias de Finanças e UI — implementação local

[Índice](index.md) · [Finanças](modules/finance.md) · [Design System](design-system-usage-guide.md)

Data: 25/10/2026. Base inspecionada: branch `main`, HEAD `9b6a522de1bd071b67f6724f2d557c31964c8c5b`. `git status --short` inicial vazio. Pedido: implementar os oito refinamentos, com validação exclusivamente estática. Relatórios anteriores foram tratados como histórico; o usuário voltou a relatar engasgos de categorias.

## Entrega e evidência

| Pedido | Estado da implementação | Validação em dispositivo |
| --- | --- | --- |
| 01 — Seletores de categoria | IMPLEMENTED | NOT TESTED |
| 02 — Abrir gasto sem teclado | IMPLEMENTED | NOT TESTED |
| 03 — Ordenação de Movimentações/Ver todos | IMPLEMENTED | NOT TESTED |
| 04 — Remover atalho de mês da fatura | IMPLEMENTED | NOT TESTED |
| 05 — Originais estornados riscados | PARTIALLY IMPLEMENTED: cobertura limitada pelo contrato de Nós entre meses | NOT TESTED |
| 06 — Altura estável do resumo | IMPLEMENTED | NOT TESTED |
| 07 — Remover legenda de quantidade | IMPLEMENTED | NOT TESTED |
| 08 — Geometria e swipe dos cartões | PARTIALLY IMPLEMENTED: tentativa revertida após reprovação; original restaurado, clipping pendente | NOT TESTED após restauração; regressão anterior informada pelo usuário |

IMPLEMENTED descreve fontes alterados e revisados, sem afirmar aceitação visual, compilação ou desempenho medido. Não há medições de FPS nesta rodada. A lacuna do item 05 está descrita abaixo, sem inferência por título ou sinal monetário. No item 08, a tentativa foi reprovada pelo usuário e revertida; a restauração foi inspecionada estaticamente, enquanto o clipping original permanece pendente.

## Inventário completo de seleção de categorias na web ativa

Pesquisa em `web/src` por categorias, Category, category_id, seletores e consumidores:

| Interface/fluxo | Fonte | Apresentação e infraestrutura |
| --- | --- | --- |
| Entrada/Saída pessoal ou casal; criação rápida pelo `+`; edição de movimentação | `web/src/features/finance/FinanceTransactionSheet.tsx` → `FinanceCategorySheet.tsx` | Um seletor compartilhado em portal `BottomSheet`; `useDialogFocus`, histórico nativo, radiogroup, `useFinanceSheetViewport` |
| Compra no crédito pessoal/compartilhada, fixo e recorrência, inclusive edição | Os mesmos `FinanceTransactionSheet.tsx` e `FinanceCategorySheet.tsx` | Mesma lista; compatibilidade por tipo/escopo/sala; callbacks e lista compatível já eram memorizados |
| Evento pessoal/casal e edição de evento na Agenda | `web/src/features/agenda/EventComposerModal.tsx` | `categoryOptions` memorizado, grade inline de botões; o formulário envolve `Modal` ou `BottomSheet` pelo `+`. Não existe sheet adicional de categoria |
| Gastos por categoria | `web/src/features/finance/FinanceCategoryTotalsCard.tsx` | Exibição agregada, sem seleção/diálogo |
| Listas, resumo, faturas, Programados, compromissos, calendários e cards da Home | `FinanceMovementsList`, `FinanceMonthSummary`, `FinanceCreditSettlements`, `FinanceScheduledCard`, `FinanceCreditCommitments`, `FinanceCreditInvoiceHistory`, `AgendaEventVisual`, `AgendaEventCard`, `AgendaTimelineViews`, `CalendarMonth`, `AgendaDomainSections`, `HomeAgendaSmartCards` | Exibição de categoria/ícone; não são pickers |

Não foram encontrados outros seletores ativos de categoria em Memórias, Perfil, Recado, Meta ou componentes comuns. Seletores de cartão, parcelas, datas e cores são interfaces distintas; não receberam indiscriminadamente o novo preset. O legado `frontend` não foi alterado.

## 01 — Seletores de categoria — IMPLEMENTED

**Causas verificadas no fonte:** `focusInside` enumerava os controles e consultava retângulos/estilo de todos os candidatos focáveis antes de procurar o alvo marcado. Categorias usavam deslocamento percentual de 100% da altura enquanto `useFinanceSheetViewport` podia alterar a geometria a cada evento de teclado/viewport. O hook atualiza o estado local do próprio seletor: `memo` externo não evitava recriar/mapear a árvore de opções nessas atualizações. O par formulário/seletor tem listeners próprios de viewport. Blur já estava removido; a lista compatível e os callbacks já eram estáveis, portanto não foram apresentados como nova correção.

Na grade financeira, `tabIndex=-1` já excluía as opções não selecionadas das consultas de retângulos/estilo: a enumeração era de toda a lista, as medições eram somente dos candidatos focáveis. A otimização do foco é complementar, sem evidência de que fosse a causa dominante do engasgo.

**Antes/depois:** o alvo explícito é consultado e validado diretamente, mantendo o fallback original; o preset opt-in `selection` usa percurso de 48px, independente da altura, em entrada/saída. O backdrop conserva fade, a superfície anima transform com promoção local por `will-change`, e opções/JSX são memorizados durante atualizações de viewport. Mantém 260/240ms da superfície e duração zero em reduced motion. A adaptação ao viewport continua necessária para o teclado e orientação.

**Arquivos:** `web/src/components/common/BottomSheet.tsx`, `web/src/components/common/useDialogFocus.ts`, `web/src/features/finance/FinanceCategorySheet.tsx`, `web/src/features/finance/financeInteraction.css`.

**Compartilhamento/proteções:** todos os fluxos financeiros do inventário usam a mesma alteração. A otimização do foco também beneficia formulários com alvo explícito, incluindo Agenda por sheet; trap por Tab, foco superior, histórico, cleanup e scroll lock não foram substituídos. Agenda permanece com categorias inline e animação própria do formulário. Cache, dados, seleção e draft permanecem no pai.

**Risco/limite:** o custo de cada mecanismo e sua contribuição ao engasgo não foram perfilados. Paint da sombra, montagem inicial, trabalho do formulário de fundo e comportamento Android continuam hipóteses a observar. A mudança de viewport ainda pode provocar layout necessário; não há promessa de FPS ou garantia de ausência de flash sem execução. Verificar aberturas/saídas repetidas com teclado aberto/fechado, Back, setas e reduced motion, em todos os fluxos do inventário.

## 02 — Gasto sem teclado inicial — IMPLEMENTED

**Causa:** `FinanceTransactionSheet` tinha `autoFocusAmount=true` por padrão e `FinancePage` passava `!editingFixed`. Valor recebia `autoFocus` e `data-dialog-initial-focus`; não era uma imposição universal do BottomSheet.

**Antes/depois:** padrão e chamada explícita passam a false. Fechar usa a marca inicial já existente. Valor só recebe edição por ação do usuário; validação após envio conserva foco no campo inválido.

**Arquivos:** `web/src/features/finance/FinanceTransactionSheet.tsx`, `web/src/features/finance/FinancePage.tsx`.

**Proteções/risco:** parsing, inputMode decimal, formatação ao blur, submissão e hooks de geometria/backdrop permanecem. Não há blur recorrente, timer ou desativação global de foco. Conferir pelo `+` e pela página, em débito/crédito, com teclado de outros campos e restauração ao fechar. Teclado Android/PWA: NOT TESTED.

## 03 — Ordenação — IMPLEMENTED

**Causa:** o ledger retornava data decrescente fixa; preview fazia slice dessa ordem e a lista completa a consumia diretamente. Não havia controle ou preferência de ordenação.

**Antes/depois:** botão compacto acessível nos dois cabeçalhos abre `FinanceCreditSheet` com quatro radios e marca de seleção. Estado único em `FinancePage`, padrão recentes, é mantido entre preview/Ver todos e trocas de mês/visão enquanto a página está montada. Não foi encontrada necessidade de persistência de conta; não foi introduzido armazenamento novo.

**Arquivos:** novo `web/src/features/finance/FinanceMovementSortControl.tsx`; `web/src/features/finance/FinancePage.tsx`, `web/src/features/finance/financeMonth.ts`, `web/src/features/finance/financeInteraction.css`.

**Contratos/proteções:** `sortFinanceMovements` ordena cópia do ledger memorizado. `date` usa `occurred_at` para conta e `competence_date` para crédito, conforme o modelo existente, em ISO civil; não usa texto localizado. Magnitude absoluta em `BigInt`; empate por data decrescente e ID decrescente, sem converter dinheiro para float. Mesmo array ordenado para preview de cinco itens e lista completa. Totais, filtros e período não mudam. O wrapper mantém foco, Back e reduced motion.

**Risco/verificação:** conferir empates, despesas/receitas, ajustes negativos, estados vazio/erro e muitos movimentos. Preferência reinicia ao remontar a página/recarregar a aplicação; não é persistente entre sessões. Dispositivo: NOT TESTED.

## 04 — Atalho de mês da fatura — IMPLEMENTED

**Causa:** `FinanceCreditArea` renderizava botões por `analyticMonths` abaixo da explicação de competência. O callback atravessava SummaryCard e Page exclusivamente para essa ação.

**Antes/depois:** removidos os botões desse contexto, inclusive sua variante para várias competências, e a cadeia sem consumidores de `onShowMonth`. O contexto continua em layout natural, sem placeholder.

**Arquivos:** `web/src/features/finance/FinanceCreditArea.tsx`, `web/src/features/finance/FinanceCreditSummaryCard.tsx`, `web/src/features/finance/FinancePage.tsx`.

**Proteções/risco:** explicações, meses pertinentes, compras, datas de fechamento/vencimento, faturas e outras ações permanecem. Verificar faturas Nubank/outros emissores com uma ou várias competências e ausência de gap. Dispositivo: NOT TESTED.

## 05 — Estornada com risco — PARTIALLY IMPLEMENTED

**Causa:** a compra de fatura mostrava somente texto Estornada; `financeAnalyticMovements` descartava `refunded` recebido na leitura pessoal. O SQL local de crédito devolve `refunded=true` também para o ajuste compensatório, com `adjustment=true`, então riscar todo refunded seria incorreto. O fluxo atual é estorno total, não um editor de reembolso parcial.

**Antes/depois:** `isFinanceReversedOriginal` exige `refunded===true && !adjustment`. Metadado `reversed` acompanha o movimento original. Classe compartilhada risca título e valor, mantém contraste e texto Estornada, inclusive no nome acessível de botões. Preview, Ver todos, resumo mensal, compras da fatura atual e histórico de faturas reutilizam a regra/classe. Crédito compensatório continua ativo, com sinais, datas e contribuição ao total existentes. Transação comum cujo título contém Estorno não é cancelada por isso.

**Arquivos:** `web/src/features/finance/financeMonth.ts`, `web/src/features/finance/FinanceMovementsList.tsx`, `web/src/features/finance/FinanceMonthSummary.tsx`, `web/src/features/finance/FinanceCreditSettlements.tsx`, `web/src/features/finance/financeInteraction.css`.

**Limitação real:** `list_finance_shared_credit` no SQL local omite o status `refunded` do original. Quando existe ajuste do mesmo `purchase_id` entre as parcelas do período carregado, esse vínculo também confirma o estorno, sem analisar texto. Se o ajuste estiver em outro mês e nenhum status for fornecido, não há sinal suficiente nessa leitura para riscar o original em Nós. Cobrir integralmente esse caso exige alteração separada do contrato de leitura, vedada pelo pedido que proíbe mudanças de API/banco. Não foi introduzida leitura de histórico inteiro ou inferência por sinal. SQL local não comprova aplicação remota.

**Proteções/risco:** nenhuma linha é removida da soma nem tem valor reescrito. Programados/Pagos conserva semântica de confirmação da ocorrência, pois não oferece status de estorno da compra. Conferir compra normal, original estornado, ajuste compensatório, recorrência e estorno após pagamento; comparar Meu/Nós, meses e parcelas. Dispositivo e dados reais: NOT TESTED.

## 06 — Resumo estável — IMPLEMENTED

**Causa:** min-height em vez de altura definida; figuras, filtros e lista no mesmo corpo rolável; conteúdo de altura natural. Filtros com quantidades diferentes mudavam o tamanho total e a região rolável.

**Antes/depois:** o preset de domínio `finance-summary` ocupa a altura disponível calculada pelo viewport (com limite/safe area existentes), sem depender do filtro. `FinanceCreditSheet.fixedContent` coloca figuras/estado/filtros sob o título, na região superior. O corpo usa flex de base zero e o painel da lista recebe o espaço restante/scroll próprio. Trocar filtro volta a lista ao topo sem remount de árvore animada ou animação de altura; vazio mantém espaço.

**Arquivos:** `web/src/features/finance/FinanceCreditSheet.tsx`, `web/src/features/finance/FinanceMonthSummary.tsx`, `web/src/features/finance/FinanceMonthFilterPanel.tsx`, `web/src/features/finance/financeMonthSummary.css`.

**Proteções/risco:** cálculos, resultado negativo, filtro, fechar e histórico permanecem. A altura responde a mudanças reais de viewport/orientação. Em viewport extremo ou fonte muito ampliada, o cabeçalho tem overflow rolável de contingência, reservando espaço para a lista para evitar controles inacessíveis. Em dimensões usuais, só a lista rola. Verificar longas/vazias, fonte ampliada, landscape, safe areas e Back. Dispositivo: NOT TESTED.

## 07 — Quantidade de cartões — IMPLEMENTED

**Causa:** legenda na prévia da página e legenda equivalente no deck da carteira; ambas eram calculadas para qualquer quantidade.

**Antes/depois:** removidos os elementos e CSS exclusivo do footer; caption do deck existe somente para o controle Escolher cartão, com espaçamento menor. Sem caso especial para dois cartões.

**Arquivos:** `web/src/features/finance/FinanceCreditSummaryCard.tsx`, `web/src/features/finance/FinanceCreditDeck.tsx`, `web/src/features/finance/financeCredit.css`.

**Proteções/risco:** contagens internas/empty state/arquivados permanecem. Conferir zero, um e vários cartões na página/carteira, sem espaços residuais. Dispositivo: NOT TESTED.

## 08 — Tentativa de corrigir clipping — revertida após regressão

**Estado atual:** restauração do carrossel original IMPLEMENTED no fonte; correção do clipping não entregue. O usuário reprovou a tentativa abaixo por cartões menores e animação descaracterizada. O registro da tentativa é histórico e foi supersedido pela correção seletiva nesta seção. A restauração ainda não foi testada em dispositivo.

**Causa:** cards ocupavam 100% do stack e podiam viajar até 100% da largura durante o gesto, com rotação; o stack recortava overflow com margem de somente 12px. O snap ainda projetava pico de pelo menos 28% da largura. Sombras/transformações excediam a área reservada, inclusive nos ancestrais roláveis.

**Tentativa anterior, agora revertida:** o stack recebeu gutters laterais de 20–32px, responsivos por 6vw, e folga vertical. A largura passou de 100% para `calc(100% - var(--stack-gutter) * 2)`, reduzindo também a altura derivada da proporção. O movimento recebeu resistência com limite de 4%, perdeu a rotação e teve pico/elevação/escala alterados. A duração permaneceu 260ms, mas o percurso original foi significativamente descaracterizado. Portanto, a afirmação anterior de preservação do movimento era insuficiente.

**Arquivos:** `web/src/features/finance/FinanceCreditCardStack.tsx`, `web/src/features/finance/financeCredit.css`.

**Restauração seletiva em 25/10/2026:** comparação com `git show 9b6a522:<arquivo>` e reversão somente dos trechos do item 08, sem reset/restore de arquivos compartilhados. `FinanceCreditCardStack.tsx` voltou integralmente ao conteúdo de `9b6a522` porque todas as diferenças nele pertenciam ao item 08. Em `financeCredit.css`, somente as três regras de stack/cartão/arraste foram restauradas; remoção do footer e apresentação da ação Escolher cartão do item 07 permanecem.

| Contrato restaurado/conferido | Valor original |
| --- | --- |
| Card | `width: 100%`, `left: 0`, `bottom: 0`; proporção `1.586` e raio `20px` originais |
| Container | Somente padding superior de backs × peek; sem gutters/padding inferior novos; `overflow: clip` e `overflow-clip-margin: 12px` originais |
| Pilha | Peek `48px`, deslocamento vertical por profundidade e escala `1 - depth × .025` |
| Arraste | Deslocamento direto do ponteiro, limitado à largura como antes; rotação proporcional até ±3° |
| Snap | Pico `max(abs(offset), width × .28)` no sentido do gesto; elevação `-12px`, escala `.98` |
| Keyframes | Troca de z-index nos offsets `.38/.42`, retorno atrás da pilha e alinhamento originais |
| Duração/easing | `260ms`, `cubic-bezier(.22, 1, .36, 1)` em CSS e Web Animations; não havia spring a substituir |
| Gestos | Detecção a partir de 8px, razão horizontal `1.15`, limiar `min(104, max(56, width × .24))`, captura/cleanup originais |

**Proteções/verificação estática:** diff de `FinanceCreditCardStack.tsx` contra `9b6a522` vazio e 13 regras CSS do stack comparadas sem diferenças. Não foram alterados outros presets de entrada/saída, cores, sombras, cantos, largura máxima de deck/prévia, seleção por ID, ações, rolagem vertical, teclado, reduced motion ou dados. Não foi introduzido novo contêiner de clipping. Os demais 17 fontes web da rodada, incluindo o novo controle de ordenação, foram preservados por comparação de hashes antes/depois desta correção. As melhorias 01–07 não foram revertidas; a limitação de estornos em Nós permanece como documentada.

**Pendência:** o clipping original permanece sem correção. Não foi identificado nesta inspeção um ajuste mínimo demonstravelmente seguro sem alterar aparência/movimento. Prioridade cumprida no fonte: restaurar exatamente o carrossel anterior, sem novo redesenho. Android Chrome/PWA: conferir largura/altura originais, sobreposição, rotação, percurso e snap nos dois sentidos, toque versus swipe, rolagem vertical, um/dois/três ou mais cartões e contador ausente. Após restauração: NOT TESTED.

**Escopo desta correção:** sete arquivos: `web/src/features/finance/FinanceCreditCardStack.tsx`, `web/src/features/finance/financeCredit.css`, `README.md`, `CHANGELOG.md`, `docs/ai-project-context.md`, `docs/modules/finance.md` e este relatório. Sem novos arquivos nesta correção; sem build, typecheck, navegador, emulador, testes, staging, commit, push ou deploy.

## Contratos protegidos e revisão estática

Somente web e documentação foram alteradas. Backend, SQL, policies, schemas, dependências/lockfiles, `frontend`, roteamento, `initialComposerOpen`, coordenação do `+`, Realtime e Workbox permanecem intocados. Sem instalação, servidor, navegador, emulador, testes automatizados, build, typecheck, migration ou operação remota. Não houve staging, commit, push ou deploy.

Revisados imports/consumidores dos props alterados, exclusividade da cadeia `onShowMonth`, reutilização de seletores, fallback de foco, regras CSS/flex, semântica SQL de estorno e preservação das somas. As modificações em `financeMonth.ts` são metadados e ordenação de cópia; não alteram o ledger monetário. Não houve leitura de segredos ou uso de dados pessoais em documentação/fixtures/logs.

Documentação atualizada: `README.md`, `CHANGELOG.md`, `docs/ai-project-context.md`, `docs/modules/finance.md`, `docs/design-system-usage-guide.md`, `docs/index.md` e este relatório. Registros históricos de PASS não validam esta rodada.

Na entrega inicial anterior à correção do carrossel: **24 arquivos rastreados modificados e 2 novos, total 26**, sem staging. Na correção, esse trabalho prévio foi preservado, exceto pelos trechos do item 08 explicitamente revertidos. Estado após restauração: **23 rastreados modificados e 2 novos, total 25**, pois `FinanceCreditCardStack.tsx` voltou a coincidir com HEAD. Novos da rodada inicial: este relatório e `web/src/features/finance/FinanceMovementSortControl.tsx`. HEAD `9b6a522`/branch `main` mantidos. `git diff --check`: aprovado após a restauração, sem erro de whitespace; arquivos novos também conferidos separadamente. Nenhum resultado de dispositivo foi presumido.

## Checklist manual para o usuário — todos NOT TESTED

Executar no Android Chrome e PWA instalada, repetir desktop com teclado; registrar ambiente, resultado e observações sem compartilhar dados financeiros reais.

1. Categorias: abrir/fechar várias vezes nos fluxos pessoal/casal, Entrada/Saída, crédito, fixo e recorrência/edição; com teclado aberto e fechado. Conferir animação, seleção, draft, backdrop, saída e ausência de duplicação/flash. Na Agenda, conferir grade no modal e no sheet pelo `+`.
2. Pelo `+` → Lançar um gasto e pelo botão da página, conferir foco em Fechar e teclado fechado.
3. Tocar Valor, digitar centavos, alternar campo, dispensar/reabrir teclado; conferir formatação e ausência do gap anterior. Submeter somente um lançamento de verificação autorizado e conferir duplicidade/validação.
4. Selecionar Mais recentes primeiro; conferir datas ISO do domínio, incluindo competência de crédito.
5. Selecionar Mais antigas primeiro e conferir inversão de datas, inclusive empates previsíveis.
6. Selecionar Maior valor primeiro; comparar magnitudes de receitas, despesas e ajustes.
7. Selecionar Menor valor primeiro; conferir centavos, empates e atualização imediata.
8. Com mais de cinco movimentos, abrir Ver todos, mudar ordem ali e voltar: preview deve usar a mesma escolha. Trocar mês/visão, voltar e conferir manutenção enquanto a página permanece montada.
9. Original com status de estorno confirmado: título e valor riscados, texto Estornada em preview, lista completa, resumo, compras e histórico da fatura. Conferir limite documentado em Nós entre meses.
10. Compra comum e transação com palavra Estorno no título: sem risco indevido.
11. Ajuste/crédito de estorno: ativo, sem risco, sinal e competência corretos, inclusive após fatura paga.
12. Fatura: atalho de mês ausente; explicação, compras, fechamento e vencimento presentes sem gap.
13. Resumo: Tudo → Entradas → Despesas → Tudo; título, mês, resultado, totais e filtros estáveis. Lista longa deve rolar separadamente.
14. Resumo com filtro vazio: mesmo tamanho e empty state visível. Repetir portrait/landscape e fonte ampliada; controles continuam acessíveis.
15. Zero/um/dois/vários cartões: nenhuma legenda N cartões na carteira; empty state e arquivados preservados.
16. Prévia e carteira: swipe esquerdo/direito, curto que cancela, longo que confirma, cancelamento do ponteiro e mudanças repetidas; seleção correta, sem clique acidental em detalhes.
17. Tela estreita (incluindo 320px): comparar tamanho, proporção, pilha e movimento com o carrossel original de `9b6a522`; arraste vertical continua rolando. Testar um, dois e três ou mais cartões, setas e toque. O clipping original continua como pendência separada; a tentativa de corrigi-lo foi revertida.
18. Conferir saldos, valores da fatura, parcelas, competência, estorno, recorrências e separação Meu/Nós com a referência autoritativa; a ordenação/estilo não deve mudar totais.
19. Repetir claro/escuro/sistema/acento customizado e reduced motion; leitura/contraste/estados selecionados continuam distinguíveis.
20. Tab/Shift+Tab, setas dos radios, leitor de tela, Escape/Fechar/backdrop e Back do navegador/Android: somente a camada superior fecha; draft, foco e scroll restauram corretamente; repetir após abrir pelo `+`.

Se ainda houver engasgo de categorias, registrar trace de Performance no aparelho com teclado aberto/fechado, distinguindo scripting, layout e paint. Somente um perfil real permitirá atribuir custo dominante e quantificar fluidez; nenhum trace foi coletado pelo agente.
