# Nubank — imagem e recorrências existentes

Orientação posterior: o usuário pediu que somente Nubank use o mês da compra. A reprodução e a implementação atualizadas estão em [finance-nubank-purchase-month.md](finance-nubank-purchase-month.md); o texto abaixo documenta o diagnóstico anterior à mudança de critério.

O usuário confirmou em 12/10/2026: apenas Academia e YouTube Premium são fixos; a migration 003 foi aplicada, mas o app ainda não foi publicado com as alterações. Nenhuma migration anterior foi editada nesta rodada e nenhuma aplicação remota foi executada.

## O que a imagem permite conferir

Compras não estornadas: R$48,00 + R$89,90 + R$16,90 + R$15,32 + R$8,88 = R$179,00. A tela mostra fechamento em 02/11/2026, vencimento em 09/11/2026 e compras entre 08 e 12/10. A regra existente atribui competência ao mês do fechamento da fatura; a reprodução desses dados resultou em novembro, não outubro. O lançamento de R$153,45 está marcado como estornado e não deve aumentar o total líquido.

Foi reproduzida a imagem em PostgreSQL isolado e na interface React/API do projeto, incluindo o estorno. Nubank resultou em R$179 em novembro; PicPay R$50 em outubro. Não houve evidência de exclusão por instituição ou cartão frontal. Isso é uma reprodução dos dados visíveis, sem leitura da conta real. As datas das faturas persistidas continuam sendo a referência histórica; nenhum cálculo de competência ou agregação foi alterado.

## Fixos antigos que não aparecem em Programados

Recorrências comuns criadas antes do fluxo integrado têm regra e compras, mas não possuem necessariamente um registro em `finance_credit_fixed_schedules`. A migration 003 preservou essa distinção e não converteu todas as recorrências automaticamente.

A nova migration `202610120004_finance_credit_schedule_existing_recurring.sql` adiciona somente uma RPC owner-only, sem novas tabelas/colunas/índices nem alteração em políticas RLS. A ação explícita `Acompanhar em Programados`, em Cartão → Recorrentes, vincula a regra escolhida. A UI informa que as compras existentes serão mantidas e as cobranças seguintes aguardarão confirmação.

A RPC trava cartão → regra, insere o vínculo pessoal uma única vez, cria o tracking das compras antigas com seus próprios snapshots e gera o pendente do mês atual se necessário. Não cria nem edita compras, parcelas, faturas, pagamentos ou estornos. Confirmar uma ocorrência que já possui compra reutiliza aquela compra. As próximas competências sem compra passam a esperar `Já foi pago?`, pelo motor da migration 003. Recorrências não escolhidas continuam automáticas.

Somente Academia e YouTube devem ser vinculados. MilkShake e os dois Supermercados permanecem compras avulsas.

## Interface

- Recorrentes distingue `Recorrência automática` de `Gasto fixo · confirmação em Programados`.
- Cada recorrência ativa ainda não vinculada oferece `Acompanhar em Programados`.
- Detalhes do cartão mostra o mês do Resumo correspondente à fatura, com `Ver este mês em Finanças`. O atalho consulta todos os cartões pelo mês escolhido, sem filtrar pela instituição/cartão frontal.
- O texto diferencia limite usado (dívida de todas as faturas) e despesas por competência.

## Arquivos da rodada

- `backend/supabase/migrations/202610120004_finance_credit_schedule_existing_recurring.sql`
- `backend/src/models/financeCreditModel.ts`
- `backend/src/services/financeCreditService.ts`
- `backend/src/controllers/financeCreditController.ts`
- `backend/src/routes/financeRoutes.ts`
- `web/src/services/finance.ts`
- `web/src/features/finance/FinanceCreditCommitments.tsx`
- `web/src/features/finance/FinanceCreditArea.tsx`
- `web/src/features/finance/FinanceCreditSummaryCard.tsx`
- `web/src/features/finance/FinancePage.tsx`
- `web/scripts/finance-credit-ui-checks.cjs`
- `web/scripts/finance-credit-installments-ui-checks.cjs`
- `web/scripts/finance-credit-existing-fixed-db-checks.cjs`
- `web/scripts/finance-credit-nubank-image-db-checks.cjs`
- `web/scripts/finance-credit-nubank-image-ui-checks.cjs`
- `docs/finance-nubank-image-followup.md`

## Validação e disponibilização

Checks de banco: reprodução dos valores e fechamento da imagem; RPC de vínculo explícito/idempotência/ownership; snapshots com data inicial diferente do dia recorrente; rollback downstream; faturas/parcelas/estornos/RLS preservados; recorrência comum não selecionada continua automática; próximos meses pendentes sem compras.

Interface: imagem em React/API/PostgreSQL isolado; mês da fatura e atalho; Academia/YouTube em Programados; retry após resposta perdida sem duplicação; confirmação reutiliza compras; novembro fonte pendente coexistindo com despesas de outubro na fatura de novembro; versões 320/375/393/768 nos dois temas. Regressões de fixos, multicard e compras/recorrências comuns verificadas. Typechecks e builds backend/web passam; permanecem os avisos existentes do Vite.

Como a 003 já foi aplicada, a etapa de banco restante para esta ação nova é:

```powershell
psql "$env:DATABASE_URL" -v ON_ERROR_STOP=1 -f "C:/Users/israe/Desktop/LOVE-JT/backend/supabase/migrations/202610120004_finance_credit_schedule_existing_recurring.sql"
```

Depois é necessário publicar backend e web atualizados. As alterações não estão disponíveis no app antigo apenas por aplicar a migration. Esta rodada preparou e validou os arquivos localmente, sem publicação ou alteração remota.
