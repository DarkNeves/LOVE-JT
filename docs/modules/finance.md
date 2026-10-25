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
- Crédito revela cartões ativos do próprio usuário, limite disponível, data e parcelas existentes. O compositor elegível antecipa `ensureCards()` ao abrir, antes de selecionar Crédito; não é necessário entrar em um cartão primeiro.
- Trocar modo usa o mesmo draft/handlers, sem submissão. Mudanças de escopo/tipo/recorrência continuam com as regras existentes de compatibilidade.
- A compra pessoal confirmada seleciona Meu e a competência retornada. No casal permanece o contrato de pagador descrito acima.

## Refinamentos locais de interface — oito melhorias

O [relatório da rodada](../love-jt-eight-finance-ux-improvements.md) substitui as afirmações anteriores de suficiência do ajuste de categorias. Os fluxos de Entrada/Saída, crédito, fixos e recorrências continuam usando `FinanceTransactionSheet` e `FinanceCategorySheet`. O compositor agora usa `autoFocusAmount=false`, com foco inicial em Fechar; validação ainda pode focar o campo inválido após envio. Geometria do teclado/backdrop não foi alterada.

Categorias usam o preset opt-in `selection` de `BottomSheet`: deslocamento de 48px, independente da altura que varia com o teclado, e fade do backdrop. A árvore de opções é memorizada durante atualizações de `visualViewport`; o foco inicial explícito evita enumerar todos os controles da grade para localizar seu alvo. Reduced motion, radiogroup, histórico, draft, cache e compatibilidade de escopo permanecem. Fluidez real depende de validação Android.

Na [correção posterior do engasgo móvel](../love-jt-mobile-selector-animation-performance.md), `selection` e `finance-summary` usam transform completo elegível a WAAPI e scrim independente. Ordenar movimentações, selecionar Cartão e Parcelas optam por `credit-selection`, que conserva o movimento de crédito. A alça sincroniza a cor do scrim sem disputar o transform da entrada. O viewport continua sendo medido para teclado/orientação; não foi congelado. A mudança não altera cálculos, datas, opções, filtros, ordenação, saves ou queries. O caminho JS de `y` foi identificado no motor local, mas a contribuição dominante ao FPS exige profiling Android; aprovação de build anterior não valida esta rodada.

Movimentações e Ver todos usam `sortFinanceMovements` sobre cópia do mesmo ledger e um único estado em `FinancePage`. Padrão recentes; antigas inverte a data civil ISO; valores usam magnitude absoluta em `BigInt`, depois data decrescente e ID decrescente. Para crédito, `date` continua sendo a competência do ledger, sem trocar pela data da compra. A preferência dura enquanto a página está montada, inclusive entre lista compacta/completa, meses e visões; não é salva na conta nem em banco.

`FinanceAnalyticMovement.reversed` é metadado visual. O original é estornado quando `refunded===true && !adjustment`; ajustes continuam contribuindo com seus valores e sinais existentes. A leitura compartilhada atual omite `refunded`: um ajuste ligado pelo ID da compra no período também confirma o estorno do original, mas um estorno em outro mês não pode ser inferido nessa leitura. A UI não inventa status nem consulta histórico inteiro para suprir a lacuna. O risco/texto Estornada aparece nas listas, resumo e compras de fatura quando existe evidência. Programados/Pagos representa confirmação de ocorrência, não status de estorno da compra.

Resumo mensal ocupa a altura disponível do viewport, independente do filtro. `FinanceCreditSheet.fixedContent` mantém totais/filtros no cabeçalho; apenas `FinanceMonthFilterPanel` rola e volta ao topo ao trocar filtro. Em viewport extremo/fonte ampliada, a região superior tem fallback rolável para não tornar controles inacessíveis. Não existe animação de altura por filtro.

Os atalhos de mês foram removidos somente do contexto da fatura. As legendas de quantidade foram removidas da prévia/carteira, mantendo contagens funcionais. Após regressão de tamanho e movimento informada pelo usuário, a tentativa de corrigir o carrossel foi revertida seletivamente. `FinanceCreditCardStack` e suas regras de geometria/motion em `financeCredit.css` voltaram ao conteúdo de `9b6a522`: largura 100%, proporção 1.586, posição left/bottom zero, empilhamento com peek de 48px, arraste direto com rotação até ±3°, snap de 260ms e easing cubic-bezier(.22, 1, .36, 1). Permanecem limiares, reduced motion, sombras, captura horizontal, rolagem vertical e ações originais. O clipping original está pendente; não foram adicionados novos recortes, gutters ou limites de movimento. O CSS do contador removido permanece removido.

Nesta rodada: revisão estática e `git diff --check`; build/typecheck/testes não executados e dispositivos **NOT TESTED**. Nenhuma alteração de API, SQL ou configuração necessária. Valores, competência, caixa, pagamentos, parcelas, ownership e idempotência permanecem nos contratos existentes.

## Cinco melhorias seguintes — contratos locais

Detalhes e inventário completo no [relatório](../love-jt-five-finance-bottomsheet-improvements.md). Este trecho complementa a rodada anterior, sem transformar resultados históricos em testes atuais.

**Entradas e apresentações simultâneas:** `useFinanceMonth` ainda possui store por apresentação. A criação pelo `+` podia atualizar somente seu store temporário, enquanto `AppShell` mantinha a aba com dados e escopo anteriores. `createFinanceService.subscribeTransactions` agora emite o registro retornado por create/update somente depois de HTTP bem-sucedido, em `EventTarget` privado da instância do serviço. Hooks filtram sala/owner, chamam `acceptSaved` e sinalizam a confirmação à página para selecionar o mês civil e Meu/Nós do registro. Dedupe continua por ID; a mesma confirmação por referência não incrementa duas vezes a revisão. Foco/visibilidade e ativação da aba revalidam o mês selecionado; não há histórico inteiro, novo POST, persistência local ou BroadcastChannel. Não foi identificada mudança necessária de banco/backend para esse defeito de cache. Não foi possível afirmar se a entrada relatada existia no banco: nenhum dado real foi consultado. Erro HTTP não emite evento e preserva o tratamento de draft/erro existente. Resposta ambígua de POST comum continua sem nova garantia de idempotência no servidor; não há retry automático nesta correção.

**Vínculo de fatura:** `CreditAnalyticInstallment.invoice_id?` é projeção adicional de `financeCreditModel`: uma consulta autenticada à tabela de parcelas para IDs presentes na página, com RLS owner-only existente. Para estorno, o ID canônico é a parcela no final do identificador composto; nunca o mês do ajuste. Só linhas com `card_id` visível recebem vínculo e a correspondência de cartão é conferida. Cartão privado do parceiro permanece mascarado. `financeAnalyticMovements` preserva a data analítica para listas/sort e passa `invoiceId` separadamente. `FinancePage` → SummaryCard → Area abre `getCreditInvoice(id)` diretamente; o store verifica ID/card/owner do retorno. Sem vínculo, a linha não inventa destino; contas comuns mantêm suas opções existentes. Após compra, o vínculo também vem da parcela confirmada em `acceptPurchase`. API antiga sem a projeção terá fallback de vínculo indisponível até atualização autorizada do backend. Não exige migration e nenhum ambiente foi publicado.

**Valores e informação:** detalhe associado usa ciclo persistido e `due_cents`, sem recalcular competência/fechamento; mostra original/pago/créditos/estornos/restante quando aberto por movimento. Compras continuam paginadas em 50 itens. O botão Info abre outro `FinanceCreditSheet`, com o texto dinâmico existente e `analytic_months` quando fornecido; não há parágrafo permanente entre datas e Compras. Fechar retorna à fatura. Funciona genericamente por cartão, sem IDs fixos.

**Compositor:** `useFinanceTransactionViewport` define height=maxHeight disponível também sem teclado; tipo, título e footer não dependem do conteúdo condicional. `BottomSheet.footer` contém submit com atributo `form` ligado a `useId`; apenas os campos rolam. A geometria do backdrop fixo e do inset medido permanece. `openFinanceComposer` monta sem focar Valor; usuário toca para abrir teclado. Erros ainda podem focar campos após tentativa de envio. Em viewport extremo/fonte ampliada, header tem fallback rolável. Nenhum ramo de submissão/classificação foi alterado.

**Alça:** a base habilita `swipeToDismiss=true`, com `dismissDisabled` em operações financeiras ocupadas. Só toque/caneta iniciado na alça de 44px captura ponteiro; scroll interno e carrosséis não iniciam o gesto. Distância/velocidade decidem fechar; retorno usa Web Animations, respeitando reduced motion. Ações passam pelo mesmo onClose, sem esconder DOM por fora do estado. Hooks de foco, Back, scroll lock, drafts e onExitComplete continuam donos do ciclo. Caixinha continua oculta por flag e seu sheet herda o contrato se reativado.

Revisão desta rodada exclusivamente estática e `git diff --check`; todos os testes manuais, inclusive reload e comparação com banco, permanecem NOT TESTED. SQL, policies, lançamentos reais, cálculos e carrossel não foram alterados.

## Rótulos de movimentos e reutilização dos cartões

`FinanceAnalyticMovement.scope?` é metadado de apresentação: caixa conserva `row.scope`; parcelas recebem escopo confirmado da leitura compartilhada ou de uma ponte `credit_purchase_id` presente no mês carregado. A leitura pessoal pode incluir compras compartilhadas, portanto não se presume `personal` por estar em Meu, nem `couple` por usar crédito ou ter cartão mascarado. Sem evidência, o escopo permanece ausente. `financeMovementScopeLabel` retorna somente “Do casal” para escopo compartilhado confirmado. Preview, Ver todos e resumo filtrado aplicam essa regra sem “Só eu” ou separador sobrando; seleção de escopo, Programados e regras de acesso permanecem.

`useFinanceCreditCards` compartilha o próprio `FinanceCreditStore` por objeto de sessão Supabase, serviço, usuário, sala e membros atuais do bootstrap pronto. O registro em `WeakMap` mantém somente o contexto atual da sessão; não replica arrays nem persiste dados. Uma nova sessão (inclusive novo objeto após refresh de autenticação), mudança de conta/sala/membros ou bootstrap sem contexto autorizado entrega store vazio/isolado; contexto inválido também remove a entrada da sessão. Meu/Nós não muda a propriedade dos cartões: os selecionáveis continuam owner-only. Períodos pessoais e compartilhados conservam mapas e endpoints separados, com mascaramento do parceiro no backend.

O compositor antecipa `ensureCards()` na abertura de uma saída elegível ou quando o próprio usuário se torna o pagador compartilhado. Alternar apenas Débito/Crédito não remonta o store nem dispara esse efeito. Mantém-se deduplicação em voo e validade de 30 segundos; abertura/foco/visibilidade podem reconciliar a lista, mantendo cartões já carregados interativos durante refresh. Sem cache válido, há loading, erro/retry ou vazio somente após leitura concluída.

Confirmações existentes `acceptSaved`/`acceptDeleted` agora atingem todas as apresentações que usam o mesmo store: criar/editar substitui o cartão, excluir remove e arquivar sai de `read().cards`. Seleção desaparecida é limpa sem escolher outro ID. Validação de compra continua conferindo ID, ativo, owner e sala contra a lista atual; payloads e cálculos não mudaram. Erro de rede preserva lista válida com mensagem; 401/403 em `ensureCards` descarta cartões e caches de crédito, bloqueando reutilização até nova leitura autorizada. Não há nova assinatura Realtime para cartões: alterações externas/revogação desconhecida dependem de próxima leitura e validação do servidor ao salvar. Nenhum cache substitui RLS.

Esta rodada não altera backend/SQL, carrossel, CSS, animações, teclado ou sincronização de entradas. Apenas revisão estática e `git diff --check`; Android/PWA, requests e latência ainda não medidos. Causas, arquivos e roteiro manual no [relatório](../love-jt-movement-labels-credit-card-loading.md).

## Altura do detalhe da fatura e cache transversal — rodada local

`FinanceCreditSheet.stableHeight?` é opt-in usado pelo detalhe de qualquer cartão: altura vem de `useFinanceSheetViewport` desde a abertura, com fallback responsivo/safe top. Header/alça/Info/menu/Fechar preservam seus callbacks. `fixedContent` recebe status, valor, ações, limites, datas e breakdown; o corpo existente contém Compras, Próximas faturas, Recorrentes e Histórico. Acordeões não participam da altura externa. `financeCreditInvoiceSheet.css` define flex/min-height zero e scroll do corpo, com scroll superior de contingência em viewport baixo/fonte ampliada. Alça continua fora das regiões roláveis. Não há nova animação de altura nem mudança no carrossel/CSS original.

Categorias passam a reconciliar snapshot antigo do cache de sessão, preservando lista pronta durante a leitura. O registry compartilhado de crédito inclui a geração de autenticação/membership, para não reviver um contexto anterior após saída/reentrada. Stores de transações, fixos, Caixinha, parcelas, faturas e totais mantêm regras financeiras e invalidações específicas anteriores; somente GETs JSON simultâneos idênticos podem compartilhar transporte com a mesma credencial. Nenhum saldo/cartão/fatura passou a ser persistido ou tratado como confirmado offline. Detalhes no [relatório transversal](../love-jt-cache-performance-and-card-sheet.md); execução e dispositivo pendentes.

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
