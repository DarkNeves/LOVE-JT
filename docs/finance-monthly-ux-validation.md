# Finanças — checklist mensal, Movimentações e BottomSheets

## Arquivos desta rodada

Criados:

- `backend/supabase/migrations/202610120007_finance_expense_checklist_month.sql`
- `web/src/features/finance/financeChecklistMonth.ts`
- `web/src/features/finance/financeSheetViewport.ts`
- `web/src/features/finance/FinanceMovementsList.tsx`
- `web/scripts/finance-round-ui-checks.cjs`
- `docs/finance-monthly-ux-validation.md`

Alterados:

- Backend: `src/types/financeExpenseChecklist.ts`, `src/models/financeExpenseChecklistModel.ts`, `src/services/financeExpenseChecklistService.ts`, `src/controllers/financeExpenseChecklistController.ts`.
- Web: `src/services/finance.ts`, `src/components/common/BottomSheet.tsx`, `src/features/create/CreateTogetherPage.tsx`, `src/styles/pages.css`.
- Em `web/src/features/finance`: `FinanceExpenseChecklistCard.tsx`, `FinanceExpenseChecklistStore.ts`, `useFinanceExpenseChecklist.ts`, `financeExpenseChecklist.css`, `FinancePage.tsx`, `FinanceTransactionSheet.tsx`, `FinanceCreditFeedback.tsx`, `FinanceCreditSheet.tsx`, `financeCredit.css`, `financeInteraction.css`, `FinanceMonthSummary.tsx`, `FinanceMonthFilterPanel.tsx`, `financeMonthSummary.css`.
- Checks: `web/scripts/finance-credit-ui-checks.cjs`, `finance-entry-checks.cjs`, `finance-expense-checklist-fixture.cjs`, `finance-expense-checklist-checks.cjs`, `finance-expense-checklist-ui-checks.cjs`, `finance-credit-nubank-image-ui-checks.cjs`.
- `docs/finance-expense-checklist-validation.md`: link para esta evolução, mantendo o registro da primeira etapa.

## Checklist mensal

Card somente em Meu, antes de Movimentações. Navegação própria, independente do período do Finance real; inicia no mês civil atual de America/Manaus. Anterior/próximo e Mês atual. Meses passados permanecem consultáveis/editáveis; o + sempre volta ao mês atual antes de adicionar. A competência de uma conta nunca muda por edição. Compositor prende sua operação ao store/mês de abertura, inclusive em viradas de mês.

Migration 007 adiciona competence_month DATE normalizada para dia 01, NOT NULL, índice owner/mês/criação/id, grant de INSERT apenas para a nova coluna e trigger de imutabilidade. GET filtra usuário autenticado e mês validado; POST recebe a competência; PATCH não aceita mover o mês. RLS owner-only permanece a mesma.

Backfill pelo created_at at time zone America/Manaus. Apenas o trigger de auditoria da checklist é desativado dentro da transação durante o backfill e reativado antes do commit; todos os demais campos, inclusive updated_at/completed_at/status, ficam idênticos. Não edita migrations anteriores, não duplica e não apaga registros. Não escreve nas tabelas financeiras reais.

Cada store contém somente o usuário/mês escolhido, com cache por competência. Totais bigint, toggle otimista e rollback existentes. Ao retomar o app depois da virada (ou pela verificação leve de 30s), a competência atual avança para uma lista nova sem apagar o histórico; consulta histórica explícita é preservada.

## Movimentações

Cinco movimentos recentes na página. Ver todos apenas quando existem mais de cinco. BottomSheet completo, com período e Meu/Nós identificados; fecha por X, backdrop e voltar nativo com saída. Usa exatamente o array de financeAnalyticMovements, com todas as origens, estornos, compartilhadas, recorrentes, 1x e parcelas, mesma ordem/deduplicação e exclusão analítica de pagamentos de fatura. Preview e lista completa preservam as ações de edição/exclusão de lançamentos próprios e abertura dos cartões. Na lista completa, a sheet sai antes de abrir a ação, preservando a pilha de voltar nativo.

## Teclado e animações

Os hooks anteriores calculavam o inset separadamente e limitavam maxHeight; o rodapé e a body somavam paddings inferiores/safe-area. Unificados no hook financeSheetViewport: compara layout viewport com visualViewport.height/offsetTop; conserva altura sem teclado para detectar Android em modo resize; atualiza por RAF e eventos resize/scroll/foco. Com teclado, usa a altura visível, uma única margem para o inset, padding inferior de 12px e CTA sticky no fim do formulário. Fora do teclado, aplica safe-area uma única vez na body. O conteúdo continua rolável e o campo focado é trazido acima do CTA. Safe-area superior maior que 40px também é considerada.

Resumo: filtro sem ResizeObserver nem animação de height, sem translate inicial dos filhos. Uma subida transform/opacity de 260ms, saída 240ms. Fundo sem blur de fato: aumentada a especificidade da regra que era sobrescrita pelo CSS global. Sombra da sheet reduzida. Card principal economiza 29px somente nos espaçamentos internos comparados no teste, sem diminuir fontes; valores extremos recebem totais empilhados para manter os valores inteiros legíveis.

+ global e abertura financeira: detecção iOS já existente (inclui iPad), entrada 300ms com cubic-bezier(.24,.68,.22,1), sem overshoot; Android mantém 360ms nas ações rápidas e 260ms no compositor. Resumo tem preset próprio de 260ms em ambas as plataformas. Saída e reduced motion preservados.

## Resultados locais

- finance-expense-checklist-checks: 006 + 007 em PostgreSQL em memória; backfill de meia-noite brasileira, preservação exata dos campos, RLS/CRUD/retry/rollback/GET atrasado/paginação e isolamento financeiro passaram. Outubro 98,90/pago16,90/falta82,00 e novembro89,99/pago0/falta89,99 separados; novo mês vazio e proibição de mudança da competência.
- finance-expense-checklist-ui: histórico mensal, virada, mês atual, + seguro, card antes de Movimentações, Meu/Nós, persistência e privacidade; valores/extensão/CRUD/320/375/393/768 claro/escuro/reduced motion passaram.
- finance-round-ui: AppShell real, preview5 e lista completa20, todas as origens e mesma ordem/IDs, pagamento de fatura excluído, voltar nativo; dez cenários de teclado (adicionar/editar/fixo/cartão/checklist em Android resize e iOS overlay com offsetTop), CTA a até25px do viewport visível, scroll/campo/retorno; + global e handoff; resumo sem height/blur/translate duplicado; fonte preservada, 29px menores, valores máximos/320/375/393/768/claro/escuro.
- Regressões: finance-entry, finance-fixed, finance-month, finance-month-summary, finance-calendar; finance-visual-ux-ui (Meu/Nós, calendário, categorias, cartões/cabeçalhos); finance-credit-nubank-image-ui; finance-credit-nubank-month-db, finance-credit-fixed-confirmation-db, finance-payer-db e bottom-navigation passaram.
- Typechecks e builds backend/web. Vite mantém os avisos existentes de import estático/dinâmico de FinanceCreditComposer e chunk principal >500kB.

Testes de teclado/plataforma foram simulações no Chrome local; não executados em aparelhos físicos nem em WebKit. A versão de Chrome disponível não ofereceu Emulation.setSafeAreaInsets: cálculo superior de 59px coberto por contrato e padding único validado no navegador, sem simular env de um aparelho. Nenhuma migration foi aplicada remotamente; nenhum dado real, deploy ou publicação usados.

Capturas locais ignoradas pelo Git: `web/node_modules/.cache/finance-credit-ui/preview-round/artifacts` e `preview-checklist/artifacts`.

Na raiz do projeto, quando quiser aplicar:

```powershell
npx supabase db push --workdir backend --linked
```
