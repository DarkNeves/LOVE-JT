# Gasto fixo no cartão — confirmação mensal

Implementação local autorizada em 12/10/2026. Nova migration: `backend/supabase/migrations/202610120003_finance_credit_fixed_confirmation.sql`. Nenhuma migration anterior foi editada; nenhuma aplicação remota foi executada.

## Comportamento

- Cadastro cria regra, versão, vínculo com o cartão e primeiro tracking pendente com `purchase_id = NULL`. Nenhuma compra, parcela, fatura, transação financeira ou uso de limite nessa etapa.
- Programados cria somente a ocorrência do mês consultado, com snapshot da versão efetiva e clamp do dia da cobrança. Regras canceladas não criam novas ocorrências.
- `Já foi pago?` aparece a partir da data de cobrança para o dono. Uma RPC bloqueia cartão → regra → tracking, cria a compra em 1x pela RPC existente, vincula e confirma; qualquer falha desfaz tudo. Compras antigas já materializadas são reutilizadas, inclusive retries após confirmação, pagamento ou estorno.
- Locks de confirmação, chave estável `recurring:<rule>:<month>` e uniques existentes de regra/mês, purchase e tracking impedem duplicação. Locks internos de versão serializam a criação de snapshots com a atualização das versões futuras.
- O materializador automático retorna zero para regras em `finance_credit_fixed_schedules`; a recorrência comum mantém o motor automático anterior.
- Edição atualiza somente snapshots pendentes sem compra de competências futuras. Cancelamento impede novas compras e novos Programados; todos os registros anteriores permanecem.
- Confirmar atualiza as leituras financeiras. Reutilizar compra antiga revalida a leitura analítica sem projetar novamente o valor original sobre um estorno. Programados não participa dos totais realizados. Fatura paga continua sendo movimento de caixa.
- Não houve alteração na agregação multicartão, no cálculo de ciclos nem nas políticas RLS. Cartões e compras privados continuam owner-only; Programados do casal continua sanitizado.

## Diagnóstico objetivo de uma compra

Endpoint autenticado e somente leitura:

`GET /finance/card-purchases/:purchaseId/diagnostic?room_id=...&from=YYYY-MM-01&to=YYYY-MM-01`

Retorna card_id, purchase_id, purchase_date, closing_day, due_day e, por parcela, referência/datas persistidas de fatura, competence_date, status efetivo, amount_cents e inclusão na leitura consultada. Os dias do cartão são os ajustes atuais; as datas persistidas de fatura são a referência histórica. Usa leituras em lote e a mesma RPC mensal de Meu, sem filtro de instituição/cartão frontal; não chama materializadores, não escreve dados e não retorna título, nome, últimos dígitos ou tokens.

Runner opcional, com `FINANCE_API_URL` (base da API) e `FINANCE_ACCESS_TOKEN` definidos no ambiente local, sem passar o token por argumento:

```powershell
node web/scripts/finance-credit-purchase-diagnostic.cjs <purchase_id> <room_id> 2026-10
```

Conta real Nubank: diagnóstico não executado por ausência de sessão autenticada e identificador/dados da compra real. Não é possível atribuir o relato real a uma competência seguinte ou a um bug. O teste isolado comprovou que uma compra no dia do fechamento pertence à competência atual e uma compra no dia seguinte pertence à próxima. A fixture PicPay + Nubank continua passando; nenhuma exclusão específica da instituição foi reproduzida.

## Arquivos desta implementação

Migration e backend:

- `backend/supabase/migrations/202610120003_finance_credit_fixed_confirmation.sql`
- `backend/src/types/finance.ts`
- `backend/src/types/financeCredit.ts`
- `backend/src/models/financeCreditModel.ts`
- `backend/src/services/financeCreditService.ts`
- `backend/src/controllers/financeCreditController.ts`
- `backend/src/routes/financeRoutes.ts`

Web:

- `web/src/types/domain.ts`
- `web/src/services/finance.ts`
- `web/src/features/finance/FinanceScheduledCard.tsx`
- `web/src/features/finance/FinanceCreditStore.ts`
- `web/src/features/finance/FinancePage.tsx`
- `web/src/features/finance/FinanceTransactionSheet.tsx`
- `web/src/features/finance/FinanceDateField.tsx`
- `web/src/features/create/CreateTogetherPage.tsx`

Checks e documentação:

- `web/scripts/finance-credit-fixed-confirmation-db-checks.cjs`
- `web/scripts/finance-credit-purchase-diagnostic-checks.cjs`
- `web/scripts/finance-credit-purchase-diagnostic.cjs`
- `web/scripts/finance-credit-ui-checks.cjs`
- `web/scripts/finance-credit-ui-navigation.cjs`
- `web/scripts/finance-credit-read-fixture.cjs`
- `web/scripts/finance-credit-integrations-ui-checks.cjs`
- `web/scripts/finance-credit-refresh-ui-checks.cjs`
- `web/scripts/finance-credit-purchase-ui-checks.cjs`
- `docs/finance-fixed-credit-confirmation-proposal.md`
- `docs/finance-fixed-credit-confirmation-validation.md`

Outras alterações que já estavam no workspace pertencem às rodadas anteriores.

## Validações locais

PostgreSQL isolado/PGlite, sem credenciais remotas: upgrade de 002 para 003 com ledger e RLS idênticos; pendente sem efeitos financeiros; data da cobrança/ownership; confirmação/retry/unique por mês; compras antigas; próximo mês pendente; recorrência comum automática; versão futura e snapshot atual; cancelamento; compartilhamento sanitizado; pagamento/estorno; rollback por limite e falha downstream; clamp em fevereiro normal/bissexto. O diagnóstico lê compra/competência/status e verifica inclusão real no retorno da RPC mensal, sem materializar ou alterar registros. O PGlite serializa requisições; as garantias de concorrência de produção são os locks PostgreSQL e constraints, além dos retries testados.

Checks executados: finance-entry, finance-fixed, finance-fixed-db, finance-month, finance-month-summary, finance-calendar, finance-payer, finance-payer-db, finance-savings, finance-savings-db; credit-cycle, credit-db, credit-management-db, credit-purchase, credit-recurring-db, credit-settlements-db, credit-summary-db, credit-individual-db, credit-integrations-db (baseline da migration 002), credit-refresh, credit-fixed-confirmation-db e credit-purchase-diagnostic.

Interface React + API do projeto + PostgreSQL isolado: credit-integrations (pending/confirmation/lost responses/categories/due gating), credit-refresh, credit-multicard, finance-ledger, finance-month-summary, credit-installments, credit-purchase e credit-settlements. Verificação responsiva em temas claro/escuro incluída nas suites existentes.

Typecheck backend (`tsc --noEmit`), typecheck web (`npm run typecheck`) e builds backend/web passaram. O Vite conserva os avisos existentes de chunk grande e importação estática/dinâmica de FinanceCreditComposer.

## Aplicação pelo usuário

Com as migrations anteriores já aplicadas e `DATABASE_URL` configurada localmente:

```powershell
psql "$env:DATABASE_URL" -v ON_ERROR_STOP=1 -f "C:/Users/israe/Desktop/LOVE-JT/backend/supabase/migrations/202610120003_finance_credit_fixed_confirmation.sql"
```

Aplicar a migration antes de disponibilizar o backend/web que usa o novo contrato de confirmação.
