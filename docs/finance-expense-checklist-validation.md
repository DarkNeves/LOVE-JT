# Contas anotadas

Este relatório registra a primeira etapa (migration 006). A rodada seguinte adiciona competência mensal e reposiciona o card antes de Movimentações; veja [validação da rodada mensal e UX](finance-monthly-ux-validation.md). A migration 006 permanece intacta.

Checklist manual e pessoal no final de Finanças → Meu. Não depende do mês selecionado nem de room_id. Em Nós, o componente retorna null, sem elemento ou espaço no grid. Não cria, converte ou invalida movimentações, cartões, faturas, gastos fixos, Programados, categorias ou resumo mensal.

## Arquivos desta implementação

Criados:

- `backend/supabase/migrations/202610120006_finance_expense_checklist.sql`
- `backend/src/types/financeExpenseChecklist.ts`
- `backend/src/models/financeExpenseChecklistModel.ts`
- `backend/src/services/financeExpenseChecklistService.ts`
- `backend/src/controllers/financeExpenseChecklistController.ts`
- `web/src/features/finance/FinanceExpenseChecklistCard.tsx`
- `web/src/features/finance/FinanceExpenseChecklistStore.ts`
- `web/src/features/finance/useFinanceExpenseChecklist.ts`
- `web/src/features/finance/financeExpenseChecklist.css`
- `web/scripts/finance-expense-checklist-fixture.cjs`
- `web/scripts/finance-expense-checklist-checks.cjs`
- `web/scripts/finance-expense-checklist-ui-checks.cjs`
- `docs/finance-expense-checklist-validation.md`

Alterados:

- `backend/src/routes/financeRoutes.ts`
- `web/src/types/domain.ts`
- `web/src/services/finance.ts`
- `web/src/features/finance/FinancePage.tsx`
- `web/scripts/finance-credit-ui-checks.cjs` (migração e transporte local da checklist; fixture de identidade preservada no reload; novo cenário com cache próprio).

## Banco e API

Tabela `public.finance_expense_checklist`: UUID id; owner_user_id text com FK para users(user_id); title 2–160 caracteres; amount_cents bigint entre 1 e 9007199254740991; status pending/done; completed_at nullable; created_at/updated_at timestamptz. Índice owner/status/created_at/id. Trigger atualiza timestamps e preserva completed_at ao editar um item pago, limpando-o ao desmarcar.

RLS owner-only para todas as operações: owner_user_id = auth.uid()::text, com USING e WITH CHECK. Anon sem privilégios; authenticated só pode inserir id/title/amount_cents e atualizar title/amount_cents/status. Owner, timestamps e status inicial são derivados pelo banco. Modelo usa o cliente autenticado por requisição e filtro adicional de owner; nenhum cliente service-role. Não há room_id nem política de acesso pelo casal.

GET/POST `/finance/expense-checklist`; PATCH/DELETE `/finance/expense-checklist/:id`; PATCH `/finance/expense-checklist/:id/status`. Campos protegidos rejeitados. POST usa UUID estável para repetir a mesma tentativa sem duplicar após perda de resposta. PATCH status define o destino explicitamente. GET lê páginas de 500, incluindo todos os itens nos totais.

## Tela e estado

Compositor BottomSheet padrão: título e valor, parser BRL existente, teclado decimal. Edição preserva status. Toque no checkbox só marca/desmarca; toque na linha abre Editar/Excluir, e excluir exige confirmação. Pendentes antes de pagos, recentes antes dos antigos. Pagos continuam legíveis, riscados e com check. Seis linhas iniciais; Ver todas expande uma área de altura limitada. Valores muito grandes recebem disposição própria para leitura em telas estreitas.

Store independente, escopado ao usuário; nenhuma fonte principal em localStorage. Totais somados com bigint: total de todos, pago dos done, falta = total − pago. Toggle otimista, bloqueio de requisições simultâneas do mesmo item, reversão e feedback local em erro. Revisões impedem GET antigo de desfazer uma escrita. Skeleton inicial, erro de leitura e retry locais. Opacidade/transform/layout com 180 ms; reduced motion sem animação.

## Validação local

- `node web/scripts/finance-expense-checklist-checks.cjs`: migration em PostgreSQL em memória; CRUD real dos modelos/services; retries; título/centavos/campos protegidos; RLS de proprietário, parceiro, terceiro e anon; timestamps protegidos; persistência após nova leitura/login; fixture 18889 → pago1690/falta17199 → pago10689/falta8200 → pago8999/falta9890; agregação acima do limite seguro de Number; rollback, GET atrasado e toggles concorrentes; paginação acima de 1000 notas.
- Isolamento obrigatório: snapshots completos de TODAS as tabelas `finance_*` existentes, categorias e saldo com dados reais da fixture; criar e marcar R$100 mantém tudo idêntico.
- `node web/scripts/finance-expense-checklist-ui-checks.cjs`: FinancePage real + controllers/model e RLS reais no banco local; CRUD, cálculos, checkbox imediato, falha/reversão, erro/retry, refresh e identidades simulando logout/login, parceiro, Meu/Nós sem card, mês independente, 6/10 linhas, título longo, centavos máximos, temas claro/escuro em 320/375/393/768, reduced motion, toque de 44px, botão circular, sem overflow. Capturas em `web/node_modules/.cache/finance-credit-ui/preview-checklist/artifacts`.
- Regressões: finance-entry, finance-fixed, finance-month, finance-calendar; finance-credit-nubank-month-db, finance-credit-fixed-confirmation-db, finance-payer-db; finance-visual-ux-ui (AppShell real e Meu/Nós) e finance-credit-nubank-image-ui.
- Typecheck backend/web e build backend/web.
- Avisos existentes do Vite: importação estática/dinâmica de FinanceCreditComposer e chunk principal acima de 500 kB.

Nenhuma migration anterior editada. Nenhuma aplicação remota, publicação ou dado real usado nos testes. Para aplicar depois, a partir da raiz do projeto:

```powershell
npx supabase db push --workdir backend --linked
```
