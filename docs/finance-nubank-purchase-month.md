# Nubank — despesas no mês da compra

Pedido de 12/10/2026: somente Nubank deve reconhecer em outubro as compras de outubro, mesmo quando a fatura fecha em 02/11. PicPay conserva o critério existente.

## Implementação

Nova migration `202610120005_finance_nubank_purchase_month.sql`, exclusivamente de leitura/reporting. Nenhuma migration antiga foi editada. Nenhum registro de compra, parcela, fatura, pagamento, estorno, Programados ou projeção compartilhada foi atualizado/backfilled.

- Instituição `nubank`: 1x entra no mês da compra. Em Nx, a parcela 1 entra no mês da compra e as seguintes nos meses subsequentes; o valor integral não é somado no primeiro mês.
- Outras instituições: `competence_date` persistida, definida pela fatura, continua determinando o mês da despesa.
- Fechamento, vencimento, fatura atual/futura, limite usado e pagamento mantêm o ledger original. Uma despesa reconhecida em outubro pode continuar na fatura que fecha em novembro.
- Resumo, Movimentações e categorias recebem a mesma data analítica do backend, em leitura mensal em lote com paginação. IDs originais impedem duplicação entre meses e entre compra/Programados.
- Estorno ajusta o maior mês entre a parcela analítica e a data do estorno. No mesmo mês, os dois eventos se anulam; em mês posterior, a despesa original permanece e o ajuste entra posteriormente.
- Meu e Nós usam o mesmo mês. A leitura compartilhada valida membership e mascara explicitamente o card_id do outro membro; não devolve instituição, nome nem dígitos do cartão. Políticas RLS e grants de tabelas não mudaram.
- O retorno de criação/confirmacão inclui `analytic_competence_date` para atualização e seleção imediatas do mês correto. O campo original da parcela continua sendo a competência da fatura.
- `basis=invoice` mantém os detalhes das próximas faturas no mês original, sem confundi-los com o novo critério do Resumo. Apenas consultas internas de fatura usam essa opção.
- O cartão informa a regra do Nubank e oferece atalhos para os meses analíticos efetivamente presentes na fatura, inclusive faturas com compras de dois meses. O diagnóstico distingue a competência persistida da competência da leitura consultada.

## Reprodução

Valores da imagem: 48 + 89,90 + 16,90 + 15,32 + 8,88 = R$179. Esses R$179 entram em outubro; não reaparecem em novembro. O lançamento de R$153,45 estornado zera no total líquido. A fatura continua fechando em 02/11 e vencendo em 09/11.

Fixture de comparação: Nubank179 + PicPay50 = despesas de outubro229. Outro PicPay também fecha no dia2, mas sua compra10 continua em novembro; a alteração depende exclusivamente da instituição. Isso é uma reprodução dos dados visíveis, sem acesso à conta remota.

Com os R$1.194,70 já mostrados no Resumo da imagem, acrescentar apenas os R$179 produz R$1.373,70 de despesas e resultado −R$1.373,70, se os demais lançamentos e entradas permanecerem iguais.

## Arquivos

- `backend/supabase/migrations/202610120005_finance_nubank_purchase_month.sql`
- `backend/src/types/financeCredit.ts`
- `backend/src/domain/financeCredit.ts`
- `backend/src/models/financeCreditModel.ts`
- `web/src/services/finance.ts`
- `web/src/features/finance/FinanceCreditStore.ts`
- `web/src/features/finance/FinancePage.tsx`
- `web/src/features/finance/FinanceCreditArea.tsx`
- `web/scripts/finance-credit-ui-checks.cjs`
- `web/scripts/finance-credit-nubank-image-ui-checks.cjs`
- `web/scripts/finance-credit-nubank-image-db-checks.cjs`
- `web/scripts/finance-credit-nubank-month-db-checks.cjs`
- `web/scripts/finance-credit-purchase-ui-checks.cjs`
- `docs/finance-nubank-image-followup.md`
- `docs/finance-nubank-purchase-month.md`

## Validação e aplicação

Checks locais de banco: upgrade sem alteração de ledger/RLS; PicPay/Inter e detalhes de faturas idênticos ao relatório anterior; Nubank no mês da compra; 3x com centavos exatos em três meses; estorno no mesmo mês e posterior; confirmação de fixo; owner-only e compartilhamento sanitizado; paginação; uma fatura com compras de dois meses; pagamento sem duplicar despesa.

Interface React/API/PostgreSQL isolado: valores da imagem, categorias/movimentações/resumo, atalho mensal, Programados e retries, PicPay com o mesmo fechamento, parcela/fatura/pagamento/estorno e responsividade nos dois temas. Typechecks/builds backend e web passam. O Vite mantém os avisos existentes sobre chunks/importação estática e dinâmica.

A migration é necessária antes de publicar esta versão do app e do backend. Não foi aplicada remotamente.

```powershell
psql "$env:DATABASE_URL" -v ON_ERROR_STOP=1 -f "C:/Users/israe/Desktop/LOVE-JT/backend/supabase/migrations/202610120005_finance_nubank_purchase_month.sql"
```

O vínculo de Academia/YouTube em Programados preparado na rodada anterior continua dependendo da migration004 e da ação explícita nas recorrências existentes.
