# Etapa 5 — pagamentos e estornos

Aplicar somente `migrations/202610080004_finance_credit_payments_refunds.sql` após as três migrations de crédito existentes. Elas permanecem intactas. Esta etapa não aplica SQL ao projeto remoto.

## Arquivos desta etapa

Criados:

- `backend/supabase/migrations/202610080004_finance_credit_payments_refunds.sql`
- `backend/supabase/finance-credit-stage5.md`
- `web/src/features/finance/FinanceCreditSettlements.tsx`
- `web/src/features/finance/FinanceCreditInvoiceHistory.tsx`
- `web/scripts/finance-credit-settlements-db-checks.cjs`
- `web/scripts/finance-credit-settlements-ui-checks.cjs`

Alterados:

- `backend/src/controllers/financeCreditController.ts`
- `backend/src/domain/financeCredit.ts`
- `backend/src/models/financeCreditModel.ts`
- `backend/src/models/financeModel.ts`
- `backend/src/services/financeCreditService.ts`
- `backend/src/types/financeCredit.ts`
- `backend/src/types/finance.ts`
- `backend/src/routes/financeRoutes.ts`
- `web/src/features/finance/FinancePage.tsx`
- `web/src/features/finance/FinanceCreditArea.tsx`
- `web/src/features/finance/FinanceCreditCommitments.tsx`
- `web/src/features/finance/FinanceCreditStore.ts`
- `web/src/features/finance/FinanceCreditSummaryCard.tsx`
- `web/src/features/finance/financeMonth.ts`
- `web/src/features/finance/financeCredit.css`
- `web/src/services/finance.ts`
- `web/src/types/domain.ts`
- `web/scripts/finance-credit-ui-checks.cjs`

## Fonte financeira

`finance_credit_allocations` registra quanto de cada parcela foi liquidado por pagamento, cancelado por estorno ou liquidado com crédito de estorno. O principal comprometido é a soma das parcelas originais menos essas alocações. Essa mesma fonte alimenta limites, saldo devido, resumo, próximas faturas e validação de novas compras/edição de limite. O crédito não consumido fica em cada registro de estorno (`credit_cents` menos alocações de crédito) e aparece separadamente do limite.

Pagamentos integrais e estornos totais recebem apenas identidade do recurso e chave de tentativa. Ambos bloqueiam o cartão e têm unicidade por usuário/chave. O pagamento também bloqueia a conta da Caixinha; escritas de caixa comuns e gastos fixos usam esse mesmo lock. O saldo autorizado é o cálculo existente do Meu: entradas menos saídas do usuário/room no mês real da operação, incluindo linhas próprias do casal, menos saldo guardado na Caixinha. Outra moeda bloqueia a operação.

Um pagamento cria uma saída pessoal BRL de origem interna `credit_invoice_payment`, sem categoria, e aloca seu valor às parcelas devidas da fatura. Ela compõe caixa, saldo e saídas; os relatórios por categoria a ignoram pela origem. Clientes comuns não podem forjar essa origem, editar ou excluir a saída vinculada. Todo o conjunto é uma única transação PostgreSQL.

As datas financeiras de pagamento e estorno usam `America/Manaus`. O status é derivado: ciclo aberto enquanto fechamento >= hoje; ciclo fechado sem dívida = paga; com dívida = fechada/vencida conforme vencimento. Pagar um ciclo aberto não impede novas cobranças. Nenhuma data ou linha histórica de fatura é reescrita.

## Estorno e crédito

Existe no máximo um estorno total por compra. O principal restante é cancelado por alocações de estorno; a parte já liquidada vira crédito do cartão. Isso também devolve crédito anteriormente usado para liquidar uma parcela posteriormente estornada. Nunca é criada entrada bancária. Créditos são consumidos por ordem de data/id do estorno, aplicados primeiro às parcelas dos ciclos com vencimento mais antigo, depois fechamento, id de fatura e registro/id da parcela. Cobranças futuras já existentes podem receber crédito. O excedente permanece disponível para compras posteriores e continua separado do limite.

## Convenção analítica

Compras e parcelas originais permanecem nos relatórios por competência do fechamento. Cada parcela recebe um ajuste negativo auditável ligado ao estorno, na competência **maior entre mês do estorno e competência original**. Assim, despesas de meses anteriores não mudam; sua compensação aparece no mês do estorno. Parcelas futuras e seus ajustes se compensam na própria competência, sem produzir novos gastos líquidos. A soma dos ajustes é exatamente o total estornado. Pagamentos nunca mudam os valores analíticos.

## Contratos e verificação

Novos POSTs: `/finance/card-invoices/:invoiceId/pay` e `/finance/card-purchases/:purchaseId/refund`, corpo `{ idempotency_key }`. Novos GETs paginados: `/finance/cards/:cardId/invoices` e `/finance/card-invoices/:invoiceId`. Leituras de cartão, resumo, parcelas analíticas e próximas faturas incluem a situação efetiva. Histórico de pagamentos no detalhe é limitado aos 20 mais recentes.

Checks locais, sem conta real: `node web/scripts/finance-credit-settlements-db-checks.cjs` e `node web/scripts/finance-credit-settlements-ui-checks.cjs`. PGlite executa SQL PostgreSQL em uma conexão; as chamadas simultâneas validam retries e invariantes na fila dessa conexão. Locks por cartão/conta e constraints também foram revisados para concorrência entre sessões; o harness não simula duas sessões independentes de um Supabase remoto.

No checkout ligado ao projeto Supabase, a partir da raiz: `npx supabase db push --workdir backend --linked`. Esse comando aplica migrations locais pendentes; verifique a lista exibida antes de confirmar. Alternativamente, execute o conteúdo integral da nova migration no SQL Editor do projeto.
