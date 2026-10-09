# Etapa 6 — resumo atual/futuro e refinamento final

Implementada somente a Etapa 6. Nenhuma Etapa 7 iniciada. Não houve aplicação remota.

## Migration e contrato

Nova migration: `migrations/202610090001_finance_credit_summary_current_future.sql`.
Altera apenas `public.get_finance_credit_summary(text)` e seus grants. Não altera
schema de tabelas, constraints, funções de escrita, migrations anteriores ou registros.
Executa em transação. Acesso continua limitado ao usuário autenticado e membro da sala.

Campos novos do summary, com valores monetários em strings de centavos:

| Campo | Significado |
| --- | --- |
| `current_invoices_due_cents` | Saldo efetivo das competências atuais e anteriores ainda devidas |
| `future_installments_cents` | Saldo efetivo das parcelas persistidas de competências posteriores |
| `available_cash_cents` | Saldo disponível atual, usando a função existente que já desconta a Caixinha |
| `as_of` | Data financeira do servidor em America/Manaus |

Mantidos: `active_count`, `total_outstanding_cents` e `next_due_on`.
`total_outstanding_cents` continua representando todo o compromisso confirmado para
compatibilidade, mas não alimenta “em faturas” nem “Após compromissos”.

Para cada cartão, o mês de corte é o mês de fechamento do ciclo retornado por
`finance_credit_cycle(finance_credit_today(), closing_day, due_day, 0)`.
Faturas com mês de fechamento até esse corte entram na dívida atual, incluindo
atrasadas e ciclos históricos com datas diferentes no mesmo mês. Faturas posteriores
entram nas parcelas futuras. A convenção de referência pelo fechamento permanece.
Ao avançar o ciclo, as competências avançam de futuro para atual apenas na leitura.

O saldo de cada fatura é a soma de `finance_credit_remaining`, mantendo pagamentos,
créditos e cancelamentos/estornos do ledger existente. `is_active` limita novas compras
e o carrossel; não elimina dívida arquivada. Próximo vencimento é o menor vencimento
entre faturas persistidas com saldo efetivo positivo. Projeções de recorrência não
participam desse agregado.

Exemplo validado: R$600/6x → R$100 atuais e R$500 futuras. Saldo disponível R$1500
→ R$1400 após compromissos. Sem subtrair novamente a Caixinha ou os R$500 futuros.
Pagamentos e estornos já retornam o summary atualizado por suas funções existentes.

## Interface, leituras e caches

“Após compromissos” fica no resumo compacto e se oculta sem dívida atual. Negativos
usam o tratamento visual existente do Finance. No mês financeiro atual usa o saldo
disponível da tela, atualizado imediatamente por caixa/Caixinha; em outro mês usa o
saldo atual informado pelo servidor, sem subtrair dívidas atuais de saldo histórico.

Hierarquia: cartão físico, fatura/status/datas, ações, limites, compras, próximas,
recorrências e histórico. Somente cartões ativos ficam no carrossel. Arquivados têm
acesso separado a faturas, pagamentos e histórico, com novas compras desabilitadas.
Datas de compra, pagamento, estorno e materialização respeitam America/Manaus.

Histórico sob demanda: API entrega seis faturas por página, recentes primeiro;
detail mostra competência, estado, fechamento, vencimento, original, pago, créditos,
estornos, restante, compras e pagamentos. Reutiliza a RPC aplicada, limitada a 50
faturas por leitura SQL, e transmite apenas seis; não carrega anos no cliente.
Pagamentos listados pela RPC existente são os 20 mais recentes, indicados quando
atingem esse limite. Totais do relatório usam todas as allocations daquela invoice,
em lotes de 200 via SELECT/RLS, preservando o saldo efetivo da RPC. Se uma liquidação
ocorre entre as leituras, repete uma vez; persistindo mudança, apresenta retry local.

Nenhum endpoint novo. Refinados os contratos de:

- `GET /finance/cards/summary`: campos atual/futuro, saldo atual e data financeira.
- `GET /finance/cards/:cardId/invoices?offset=...`: seis itens e próximo offset.
- `GET /finance/card-invoices/:invoiceId?offset=...`: `breakdown` com `paid_cents`,
  `credit_cents` e `refunded_cents`.

Caches de summary, lista, cartão/data, período, futuras, regras, histórico e invoice
continuam separados. Compra/pagamento/estorno afetam somente o cartão envolvido e
períodos pertinentes; os detalhes dos outros cartões permanecem quentes. Edição de
regra invalida projeções e regra, preservando histórico. Mudanças de caixa atualizam
apenas o summary. Edição de metadados mantém o detalhe válido; mudança de ciclo limpa
o detalhe correspondente para não mostrar a invoice antiga como ciclo novo.

Skeletons específicos e pequenos, dados válidos preservados durante refresh/erro,
retry local, status textual, alvos de pelo menos 44px, carrossel com snap e exclusão
do swipe de navegação. Sheets têm safe-area, scroll interno, cabeçalho fixo, altura
ajustada pelo visualViewport e reduced motion. Ação secundária mantém contraste
no tema escuro. Nenhuma dependência de produção adicionada. Área e composer mantêm
chunks lazy separados.

## Arquivos desta etapa

Cinco criados:

- `backend/supabase/migrations/202610090001_finance_credit_summary_current_future.sql`
- `backend/supabase/finance-credit-stage6.md`
- `web/src/features/finance/FinanceCreditFeedback.tsx`
- `web/scripts/finance-credit-summary-db-checks.cjs`
- `web/scripts/finance-credit-refinement-ui-checks.cjs`

Dezessete alterados em relação ao final da Etapa 5:

- `backend/src/controllers/financeCreditController.ts`
- `backend/src/models/financeCreditModel.ts`
- `backend/src/types/financeCredit.ts`
- `web/src/features/finance/FinancePage.tsx`
- `web/src/features/finance/FinanceTransactionSheet.tsx`
- `web/src/features/finance/FinanceCreditSummaryCard.tsx`
- `web/src/features/finance/FinanceCreditArea.tsx`
- `web/src/features/finance/FinanceCreditCommitments.tsx`
- `web/src/features/finance/FinanceCreditInvoiceHistory.tsx`
- `web/src/features/finance/FinanceCreditSettlements.tsx`
- `web/src/features/finance/FinanceCreditStore.ts`
- `web/src/features/finance/financeCredit.css`
- `web/scripts/finance-credit-ui-checks.cjs`
- `web/scripts/finance-credit-read-fixture.cjs`
- `web/scripts/finance-credit-purchase-ui-checks.cjs`
- `web/scripts/finance-credit-settlements-ui-checks.cjs`
- `web/scripts/finance-savings-checks.cjs`

As alterações anteriores das Etapas 1–5 no workspace foram preservadas.

## Checks

Os testes usam PostgreSQL/PGlite local, navegador Chromium e dados sintéticos;
nenhuma conta real, credencial, alteração remota ou aplicação no Supabase.

`node web/scripts/finance-credit-summary-db-checks.cjs` valida:

1. R$600/6x: R$100 atuais e R$500 futuras.
2. R$1500 disponíveis após Caixinha → R$1400 após compromissos.
3. Compra 1x de R$600: R$600 atuais e nenhuma futura.
4. Compras em competências diferentes; ciclos 08→25 do mesmo mês diferenciados.
5. Pagamento da atual e antecipação de futura reduzem somente o saldo pertinente.
6. Ledger histórico parcial: R$300 − R$100 pagos − R$50 crédito = R$150.
7. Estorno cancela atuais/futuras; crédito restante permanece separado.
8. Faturas zeradas não geram dívida consolidada.
9. Cartão arquivado continua contado e admite consulta/pagamento.
10. Projeções recorrentes ficam fora das parcelas persistidas futuras.
11. Próximo vencimento avança após pagamento e vira null sem saldo devido.
12. Upgrade e leituras repetidas preservam todos os registros, incluindo histórico
    com pagamentos, estornos, aplicações de crédito e versões de recorrência.

Também valida privacidade com outro membro, IDs explícitos e sala externa e um
pagamento entre as leituras do relatório, evitando mistura de snapshots.

`node web/scripts/finance-credit-refinement-ui-checks.cjs` valida API/React/SQL reais:
exemplo R$100/R$500/R$1400, caixa/Caixinha, valores negativos, vencida→paga,
histórico 6/página, erro local/retry, arquivados, privacidade, cache/SWR, nomes longos,
valores R$9999,99/R$99999,99/R$999999,99, 320/375/393/768px, claro/escuro,
contraste da ação principal secundária, alvos de toque, teclado com viewport
reduzida e reduced motion, sem erros de console.

Regressões: ciclo, fundação, compras, gestão, recorrência e liquidações SQL das
Etapas 1–5; UI das Etapas 2–5; entrada/mês financeiro, gastos fixos e Caixinha.
Typecheck/build backend e web passaram. Build web mantém o aviso existente do
bundle principal acima de 500kB; área de cartões continua em chunk lazy de cerca
de 28,27kB e composer de 6,94kB. `git diff --check` sem erros de whitespace.

Validação física em iPhone/Android pendente. Emulação de viewport/teclado e Chromium
não substitui testes de Safari/WebView ou comportamento nativo em aparelhos reais.

## Aplicação manual

Aplicar somente a nova migration após as quatro migrations já aplicadas. Não
reexecutar as migrations anteriores. A interface nova requer o contrato novo do
summary antes do uso em produção.

Na raiz do repositório, para copiar o SQL exato e executar no Supabase SQL Editor:

```powershell
Get-Content -LiteralPath .\backend\supabase\migrations\202610090001_finance_credit_summary_current_future.sql -Raw | Set-Clipboard
```

Colar no SQL Editor do projeto correto e executar esse SQL uma vez.

Se o projeto já estiver vinculado pelo CLI e as migrations anteriores estiverem
registradas no histórico remoto do CLI, o comando de aplicação é:

```powershell
npx supabase db push --workdir backend --linked
```

Esse comando deve indicar apenas a nova migration como pendente. A aplicação foi
deixada para o usuário; nenhum desses comandos remotos foi executado nesta etapa.
