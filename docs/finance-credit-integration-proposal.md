# Integrações de crédito — implementação autorizada

Status: implementado na migration complementar `202610120002_finance_credit_integrations.sql`. Nenhuma migration anterior foi alterada; nenhum banco remoto foi modificado.

## Base preservada

- Compras, parcelas, cálculo de ciclo, limite, pagamentos e estornos continuam usando as RPCs financeiras existentes.
- `finance_transactions.credit_purchase_id` agora cria um vínculo único explícito com a compra. A transação mantém `owner_user_id`, `payer_user_id`, `payment_method`, escopo do casal e histórico; sua edição/exclusão genérica é bloqueada. Estornos usam o fluxo existente do cartão.
- Recorrências mantêm snapshots de versões e uma compra única por `(recurring_rule_id, recurring_month)`. As novas tabelas de vínculo e tracking acrescentam Programados sem criar outra regra de caixa.
- RLS de cartões, compras e recorrências é owner-only. O parceiro não deve receber acesso a essas tabelas para visualizar um gasto compartilhado.

## 1. Gasto do casal pago pelo cartão do usuário atual

Foi criada a tabela aditiva `finance_shared_credit_movements`, com:

- chave de origem estável e única `(source_kind, source_event_id)`: parcela real ou ajuste de estorno;
- FKs de compra/parcela e, para ajuste, referência ao estorno que gerou o evento;
- `room_id`, proprietário/criador, `payer_user_id`, `scope = 'couple'`;
- snapshot mínimo autorizado para compartilhamento: título, categoria, valor em centavos, competência e indicação de crédito;
- nenhum número, final, limite, fatura ou dado cadastral do cartão privado.

Essa tabela é uma projeção compartilhada de uma despesa existente, não uma segunda despesa. Valores e datas são copiados pelo backend da parcela real e nunca recalculados no frontend.

A RPC `create_finance_shared_credit_purchase` valida sala, pagador igual a `auth.uid()`, cartão próprio na mesma sala e categoria global/compartilhada. Ela chama `create_finance_credit_purchase`, que valida cartão ativo/limite/ciclo e cria faturas/parcelas, e grava o vínculo/transação/projeção na mesma transação PostgreSQL. Usa o mesmo advisory lock da compra, valida contexto em retries e rejeita reutilização de uma compra pessoal sem vínculo. Falhas revertem tudo.

`list_finance_shared_credit` lê a projeção em lote por competência sob RLS. Meu usa parcelas privadas; Nós usa parcelas compartilhadas. Resumo, categorias e Movimentações usam o mesmo ledger: excluem a transação vinculada e deduplicam parcelas/ajustes pela chave de origem, nunca por título/valor. Pagamentos de fatura continuam fora da análise de despesas, mas afetam caixa normalmente.

A projeção tem RLS própria: membros da sala leem somente despesas explicitamente compartilhadas; gravação acontece apenas pelas funções internas sem grants a clientes. Cartões/compras/regras/faturas mantêm RLS owner-only. O JOIN de compra no RPC security-invoker retorna `card_id = NULL` para o parceiro. O caso "Parceiro(a) + crédito" mantém a indicação genérica, sem listar ou criar compra em cartão alheio.

Um trigger de estorno publica ajustes sanitizados dentro da operação existente, com as mesmas chaves e competência `greatest(parcela, mês do estorno em Manaus)`.

## 2. Gasto fixo no cartão integrado a Programados

Foram criadas duas tabelas aditivas:

1. `finance_credit_fixed_schedules`: vínculo único com `finance_credit_recurring_rules`, sala, proprietário e contexto pessoal/compartilhado. A regra existente continua sendo o mecanismo de cobrança; não criar uma segunda regra de gasto fixo em saldo.
2. `finance_credit_fixed_tracking`: vínculo com a compra mensal já materializada, chave única `(recurring_rule_id, recurring_month)`, usuário e data/hora da confirmação de acompanhamento. O proprietário deve coincidir com o dono da regra/compra; conferir vínculos por FK composta ou trigger validado.

A RPC `create_finance_credit_fixed` registra a recorrência existente e seu vínculo atomicamente. O trigger de materialização da compra recorrente cria tracking único por regra/mês, com título/categoria/valor da compra e dia da versão histórica. Para escopo do casal, também cria o vínculo compartilhado. `list_finance_integrated_scheduled` une os programados de caixa às compras recorrentes materializadas; não contabiliza projeções futuras como despesa.

"Já foi pago?" chama `confirm_finance_credit_tracking`, que faz UPDATE idempotente de `pending` para `confirmed`, com usuário/hora da confirmação. Só o proprietário pode confirmar uma cobrança materializada até a data civil atual. Não cria compra, transação ou pagamento de fatura. A interface mostra "Acompanhado"; `transaction_id` e `paid_at` de caixa permanecem nulos.

O mês de acompanhamento é `recurring_month`; a competência analítica/fatura continua sendo `finance_credit_installments.competence_date`, calculada pelas regras backend atuais. Esses meses podem diferir por fechamento. Não forçar igualdade nem recalcular ciclo no frontend.

Edição/cancelamento reutiliza versões futuras da recorrência. Não reescrever compras, parcelas, faturas ou confirmações anteriores. Não converter automaticamente todas as recorrências existentes em gastos fixos acompanhados: o vínculo deve resultar de uma escolha explícita do usuário.

## 3. Categoria Uber

O seed `backend/supabase/seeds/finance_uber.sql` adiciona somente `code = 'uber'`, nome Uber, tipo despesa e ordem 31 ao catálogo global. É idempotente, não altera schema/RLS e não modifica categorias criadas por usuários. O ícone Car já está preparado, inclusive para categorias existentes chamadas Uber.

O seed foi validado no banco isolado dos checks. Sua aplicação no banco instalado depende da etapa de implantação; não foi executado contra um banco externo nesta rodada.

## Validação executada

- Meu/Nós e categorias reconhecem a mesma parcela exatamente uma vez, inclusive após pagamento da fatura e estorno.
- Cartão obrigatório apenas para Eu + crédito real; somente cartões próprios ativos; parceiro nunca recebe metadata privada.
- Retry, resposta perdida, gravação parcial e chamadas concorrentes não duplicam compra, projeção ou tracking.
- Uma cobrança por regra/mês; confirmar Programados não muda fatura, limite ou despesas.
- Fechamento, vencimento, dias 29–31, competência, pagamentos e snapshots anteriores preservados.
- Checks dedicados em PostgreSQL isolado e React/API/DB, regressões de Finance, typechecks backend/web e builds. Nenhuma migration aplicada foi editada.

## Aplicação manual

Com as migrations anteriores aplicadas, PostgreSQL/psql instalado e `DATABASE_URL` configurada, execute da raiz do projeto:

```powershell
psql "$env:DATABASE_URL" -v ON_ERROR_STOP=1 -f "backend/supabase/migrations/202610120002_finance_credit_integrations.sql"
psql "$env:DATABASE_URL" -v ON_ERROR_STOP=1 -f "backend/supabase/seeds/finance_uber.sql"
```

O seed permanece separado e idempotente. Os comandos acima não foram executados contra banco remoto.

## Arquivos desta integração

Migration nova: `backend/supabase/migrations/202610120002_finance_credit_integrations.sql`.

Backend (8): `src/controllers/financeCreditController.ts`, `src/domain/financeCredit.ts`,
`src/models/financeCreditModel.ts`, `src/models/financeModel.ts`, `src/routes/financeRoutes.ts`,
`src/services/financeCreditService.ts`, `src/types/finance.ts`, `src/types/financeCredit.ts`.

Web (10): `src/features/create/CreateTogetherPage.tsx`,
`src/features/finance/FinanceCreditStore.ts`, `src/features/finance/FinanceDeleteSheet.tsx`,
`src/features/finance/FinancePage.tsx`, `src/features/finance/FinanceScheduledCard.tsx`,
`src/features/finance/FinanceTransactionOptionsSheet.tsx`, `src/features/finance/FinanceTransactionSheet.tsx`,
`src/features/finance/financeMonth.ts`, `src/services/finance.ts`, `src/types/domain.ts`.

Checks/fixtures em `web/scripts` (7): `finance-credit-integrations-db-checks.cjs`,
`finance-credit-integrations-ui-checks.cjs`, `finance-credit-read-fixture.cjs`,
`finance-credit-ui-checks.cjs`, `finance-savings-checks.cjs`, `finance-payer-ui-checks.cjs`,
`finance-ledger-ui-checks.cjs`. Documentação: este arquivo.

O seed Uber e as migrations anteriores permanecem intactos nesta integração. Alterações de rodadas anteriores no workspace foram preservadas.

## Revisão estática

- RPCs externas validam usuário/sala/contexto; cartão sempre pertence ao usuário autenticado. O parceiro não recebe nome, número, limite ou fatura alheios.
- Funções internas têm `search_path=''` e execução revogada para clientes; projeção/tracking não têm grants de INSERT/UPDATE/DELETE.
- Advisory locks e UNIQUE usam as chaves atuais de compra/recorrência. Não há gravação parcial por duas chamadas HTTP.
- Transações vinculadas são imutáveis e não entram no ledger analítico. Parcelas e estornos compartilham os mesmos IDs de origem; fatura paga afeta só o caixa.
- Histórico existente e políticas RLS anteriores foram comparados antes/depois da nova migration no banco isolado.
- Edição/cancelamento usa as RPCs versionadas atuais; nenhuma compra, fatura ou snapshot de acompanhamento histórico é reescrito.
