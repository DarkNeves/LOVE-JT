# Finanças — domínio e contratos de manutenção

[Índice](../index.md) · [Contexto mestre](../ai-project-context.md)

Estado confirmado no fonte de `92dda43`. SQL local e relatórios de testes não comprovam schema remoto ou resultado com dados reais. Os exemplos financeiros pessoais dos históricos foram deliberadamente omitidos.

## Conceitos que não podem ser misturados

| Conceito | Significado no sistema |
| --- | --- |
| Dinheiro disponível | Visão de caixa, considerando a leitura/escopo e reserva aplicáveis; não é resultado analítico nem limite do cartão |
| Entrada analítica | Receita do período civil selecionado |
| Despesa analítica | Gasto reconhecido na competência, incluindo parcelas/ajustes de crédito elegíveis |
| Compra no crédito | Compra vinculada a cartão, parcelas e faturas; não retira caixa no momento da compra |
| Dívida da fatura | Saldo ainda devido no ledger de parcelas menos liquidações/créditos aplicados |
| Pagamento da fatura | Liquidação da dívida e saída de caixa; não é uma segunda despesa analítica |
| Transferência/Caixinha | Movimento interno de reserva, sem nova receita/despesa analítica |
| Programado pendente | Compromisso futuro; não representa gasto realizado por existir |
| Conta anotada | Lembrete privado por mês; marcar como feita não movimenta caixa, cartão ou Programados |
| Despesa compartilhada | Registro do casal, com owner/payer e eventualmente vínculo de crédito; não autoriza expor cartão privado |

Não derive um conceito pela soma visual de outro. Antes de corrigir um valor, rastreie origem, competência, owner/payer, parcelas, estorno e vínculos.

## Mapa dos fontes

| Camada | Entradas principais |
| --- | --- |
| Página/formulário | [FinancePage](../../web/src/features/finance/FinancePage.tsx), [FinanceTransactionSheet](../../web/src/features/finance/FinanceTransactionSheet.tsx) |
| Resumo e ledger | [financeMonth.ts](../../web/src/features/finance/financeMonth.ts), `FinanceMonthSummary`, `FinanceMovementsList`, `FinanceCategoryTotalsCard` |
| Crédito | `FinanceCreditArea`, `FinanceCreditSheet`, `FinanceCreditPickers`, `FinanceCreditStore`, `financeCreditPurchase.ts` |
| Fixos | `FinanceScheduledCard`, `FinanceFixedStore`, `useFinanceFixed`, `financeFixed.ts` |
| Anotações/reserva | `FinanceExpenseChecklistStore`, `FinanceExpenseChecklistCard`, `FinanceSavingsStore`, `useFinanceSavings` |
| Serviço web | [services/finance.ts](../../web/src/services/finance.ts) |
| API | [financeRoutes](../../backend/src/routes/financeRoutes.ts), controllers/services/models de Finance e FinanceCredit |
| Validação | `backend/src/domain/finance.ts`, `financeCredit.ts`, `financeFixed.ts`, `financeSavings.ts`; `financeExpenseChecklistService.ts` |
| Autoridade financeira | [migrations financeiras](../../backend/supabase/migrations/), RPCs e policies |

## Valores, períodos e totais

Valores individuais são centavos inteiros positivos seguros nas entradas validadas; agregações usam `BigInt`/inteiros SQL, com alguns totais serializados como strings. Não converta todo total para `Number`, não use float como fonte monetária e não some moedas diferentes como BRL. Frações são usadas apenas em apresentação, como percentuais de categoria.

Períodos usam datas civis `YYYY-MM-DD`, de início inclusivo e fim exclusivo. Meses usam o primeiro dia. `financeMonthRange`, loaders paginados e stores preservam a competência e rejeitam páginas incoerentes. Não troque data civil por UTC de um `Date` sem compreender o domínio.

`financeAnalyticMovements` exclui `source === 'credit_invoice_payment'` e transações com `credit_purchase_id`, juntando as parcelas/ajustes por ID. `financeAnalyticTotals` e `financeCategoryTotals` derivam dessa base. `financeCashTotals` é outra leitura, filtrando crédito; `availableFinanceBalance` considera a reserva para a visão pertinente. Resumo, categorias, caixa e dívida não são o mesmo cálculo.

O cartão frontal do deck é seleção visual. Ele não limita a consolidação de todos os cartões relevantes. Não “corrija” total filtrando instituição/cartão ou adicionando um valor manual.

## Meu, Nós, proprietário e pagador

`personal`/`couple` são escopos; `mine`/`couple` são visões. `financeMovementUser` atribui despesa ao `payer_user_id` quando presente, com fallback de owner para registros legados; entrada continua no owner. Não faça backfill implícito por suposição.

Cartões, limites e faturas são pessoais. A leitura compartilhada de crédito valida membership e mascara o `card_id` do outro membro; não devolve seus dados privados de cartão. Gastos compartilhados pagos pelo próprio cartão usam operação integrada. Quando o pagador é parceiro, a indicação de crédito não autoriza acessar seus cartões nem criar compra no cartão do usuário atual.

Contas anotadas são owner-only e não dependem de membership para se tornarem públicas. Respostas `/finance` usam `Cache-Control: private, no-store` e variam por Authorization; não introduza cache compartilhado de HTTP ou broadcast de sala para dados pessoais.

## Lançar gasto pelo menu principal `+`

O usuário reprovou o primeiro ajuste de teclado em Entrada e Saída. No acompanhamento local, o compositor mantém o backdrop do `BottomSheet` com `inset: 0`; `useFinanceTransactionViewport` mede sua borda fixa real e desloca o conteúdo flex acima do limite do `visualViewport` somente com teclado detectado. Isso evita presumir que todo Android ancora `position: fixed` no mesmo viewport. A superfície/rodapé usam a mesma altura visível; o padding de safe area volta quando o teclado fecha. O seletor de Categoria conserva o comportamento já aprovado: backdrop sem blur, animação transform/opacity e categorias compatíveis memorizadas. A data de compra continua civil em `FinanceCalendar`, como sheet no móvel e popover no desktop. Nenhum cálculo financeiro mudou. Confirmar a nova geometria no Android Chrome e PWA instalada, além de iOS, foco/scroll e fechamento repetido; detalhes no [acompanhamento](../love-jt-keyboard-and-legacy-colors-fix.md).

Fluxo atual: `AppShell` → `CreationRouteOverlay` → `FinancePage initialComposerOpen` → `FinanceTransactionSheet`.

- `initialComposerOpen` inicializa o estado e é respeitado no reset por layout effect. Remover essa consideração reintroduz o formulário que some na abertura.
- `quickCreateEntry || !isCouple` permite crédito pessoal mesmo quando a página inicia na visão do casal.
- No seletor pessoal rápido, **Débito** corresponde ao valor existente `cash` e **Crédito** a `credit_card`. Não há método bancário novo ou integração com conta bancária real.
- Crédito revela cartões ativos do próprio usuário, limite disponível, data e parcelas existentes. `ensureCards()` já é chamado nesse modo; não é necessário entrar em um cartão primeiro.
- Trocar modo usa o mesmo draft/handlers, sem submissão. Mudanças de escopo/tipo/recorrência continuam com as regras existentes de compatibilidade.
- A compra pessoal confirmada seleciona Meu e a competência retornada. No casal permanece o contrato de pagador descrito acima.

## Compra, ciclo, parcelas e competência

`createCreditPurchaseFields` reutiliza validação de entrada e exige despesa pessoal, categoria, cartão ativo do usuário/sala, data real e 1–120 parcelas com ao menos um centavo cada. O backend/SQL continua sendo responsável por limites e autorização; o valor mostrado na UI não basta.

`finance_credit_cycle` calcula fechamento/vencimento por cartão: compra após o fechamento avança o ciclo; no dia do fechamento permanece naquele ciclo. Dias 29–31 são ajustados ao mês válido; vencimento que não fica após o fechamento avança para o mês seguinte. Não recalcular isso independentemente no componente nem reescrever ciclos antigos por mudança de configuração.

As parcelas somam exatamente o total, com resto em centavos distribuído deterministicamente. Limite depende do principal ainda em aberto e do ledger existente, sem soma paralela no frontend. Cartão com histórico tem regras próprias de archive/delete; não apague histórico para simplificar a UI.

**Competência analítica e da fatura são distintas.** Na migration [Nubank](../../backend/supabase/migrations/202610120005_finance_nubank_purchase_month.sql), `finance_credit_analytic_month` usa mês da compra mais `installment_number - 1` para `issuer_code='nubank'`. Outros emissores mantêm o mês de fatura persistido. `analytic_competence_date` permite atualizar a UI após criação sem alterar as datas originais. Estornos têm regra própria de mês no SQL. O contrato está implementado localmente; aplicação remota e resolução do caso real não foram confirmadas nesta tarefa.

## Faturas, pagamentos, estornos e recorrências

Compra/parcelas representam despesa analítica; pagamento integral de fatura é liquidação, com saída de caixa, allocations e atualização da dívida/limite. Preserve as RPCs de pagamento e suas chaves idempotentes. Não prometa pagamento parcial/juros rotativos como fluxo implementado só porque o ledger armazena allocations.

Estorno preserva a compra e o histórico, usa registros/allocations de compensação e pode gerar crédito conforme fatura paga/aberta. Não exclua a compra nem altere datas para produzir o total desejado.

Recorrência não é parcelamento: regra ativa gera cobranças por referência, cancelamento impede futuras, edição deve preservar materializações anteriores. Modelos/SQL já tratam locks, ownership e deduplicação. O materializador de recorrências comuns ignora as regras integradas a fixos que aguardam confirmação.

## Programados e Pagos

Fixo de saldo: definição → ocorrência mensal pendente → confirmação idempotente → transação real/ocorrência paga. Cadastrar pendência não deve afetar despesa realizada.

Fixo de cartão: `createCreditFixed` cria acompanhamento pendente, sem compra antecipada. `confirmCreditTracking` cria/reutiliza uma compra e liga regra/ocorrência; **“Já foi pago?” confirma a cobrança no cartão, não o pagamento da fatura**. `scheduleRecurring` acompanha regra existente, sem segunda assinatura/compra. Edição/cancelamento futuro preserva histórico.

`FinanceScheduledCard` mantém filtros/handlers e apresenta Pagos com botão acessível, altura `0`/`auto` em Framer Motion, duração de 240 ms e zero em reduced motion. Fechado, o conteúdo é `inert`/`aria-hidden`. Não derive status financeiro do estado expandido.

## Contas anotadas e Caixinha

Checklist usa `competence_month`, owner, título, centavos e `pending`/`done`; só aparece em Meu. Seu store é por usuário/mês, com revisão, retry e reversão de erro. Marcar não lança despesa. Adição usa o mês atual; edição histórica não move competência. A migration 007 complementa o relatório inicial da 006, que descrevia a primeira versão sem histórico mensal.

Caixinha permanece no domínio/API/store, mas `SHOW_FINANCE_SAVINGS_CARD=false` oculta seu card. Depósito/retirada são transferência interna de reserva; não são receita/despesa nova. Não elimine dados ou efeitos na leitura de disponível por causa da flag visual.

## Operações e proteção contra duplicidade

`FinanceTransactionSheet.submit` usa ramos mutuamente exclusivos: crédito, fixo ou transação regular. Não acrescente `finance.create` depois de salvar crédito. Preserve `submittingRef`, botões ocupados, `CreditPurchaseAttempt` (mesmo payload → mesma chave após falha ambígua), RPCs atômicas e `FinanceCreditStore.acceptPurchase` com compras confirmadas.

Endpoints relevantes: `/finance/transactions`, `/cards`, `/card-purchases`, `/card-shared-purchases`, `/card-fixed-schedules`, `/card-fixed-tracking/:trackingId/confirm`, `/card-invoices/:invoiceId/pay`, `/card-purchases/:purchaseId/refund`, `/card-recurring`, `/fixed-expenses`, `/expense-checklist` e `/savings`. Confira o router e os validators antes de alterar contrato.

## Migrations, testes e contexto histórico

Bases: foundation, fixed, savings, credit foundation/management/recurring/payments-refunds e summary current/future. Integrações recentes: `202610120001`–`007` (pagador, crédito compartilhado, confirmação, acompanhamento, Nubank, checklist/mês). A `008` trata meta/Agenda. Não execute migrations pela numeração abreviada: revise nome, dependências e estado remoto.

Há fixtures/checks de ledger, múltiplos cartões, compras, recorrências, liquidações, fixos e checklist em `web/scripts`. Relatórios de PASS antigos são evidência daquela rodada, não teste atual de produção. Permanecem sem confirmação atual: schema remoto, seed Uber, caso real Nubank, iPhone/Android e integração completa dos fluxos novos nos ambientes publicados.

Relatórios preservados: [ADR base](../../adr/FINANCE_STAGE1.md), [compras/parcelas](../../backend/supabase/finance-credit-stage5.md), [summary/cache](../../backend/supabase/finance-credit-stage6.md), [integrações](../finance-credit-integration-proposal.md), [fixos](../finance-fixed-credit-confirmation-validation.md), [Nubank](../finance-nubank-purchase-month.md), [checklist](../finance-expense-checklist-validation.md) e [sete melhorias](../love-jt-seven-improvements-report.md). O [índice](../index.md) reúne os demais. Eles são históricos; este guia descreve o contrato atual sem substituir o fonte.
