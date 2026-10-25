# Cinco melhorias de Finanças e BottomSheets

[Índice](index.md) · [Finanças](modules/finance.md) · [Design System](design-system-usage-guide.md)

Implementação local em 25/10/2026. Branch `main`, HEAD `9b6a522de1bd071b67f6724f2d557c31964c8c5b`. Árvore inicial já continha 23 arquivos rastreados modificados e dois novos (25), das oito melhorias e da restauração do carrossel. Esse trabalho foi mantido e integrado seletivamente; não houve reset, restore, clean ou staging.

## Estados e limites de evidência

| Item | Implementação no fonte | Execução/dispositivo |
| --- | --- | --- |
| 01 — Informação da fatura no cabeçalho | IMPLEMENTED | NOT TESTED |
| 02 — Movimento → fatura correta | IMPLEMENTED; depende da projeção adicional da API incluída nesta entrega local | NOT TESTED |
| 03 — Compositor com altura estável | IMPLEMENTED | NOT TESTED |
| 04 — Arraste pela alça | IMPLEMENTED na base e no menu `+`, com exclusões por tipo de superfície abaixo | NOT TESTED |
| 05 — Entradas ausentes por cache entre apresentações | IMPLEMENTED para o defeito de atualização confirmado no fonte; persistência do caso real não verificada | NOT TESTED |

Nenhum estado acima significa compilação, testes aprovados ou aceitação em Android. Foram permitidos somente inspeção estática, comparação de fontes/diffs e `git diff --check`. Não foram consultados registros do usuário, schema vivo, credenciais ou serviços remotos. Não há medição de FPS. Não foi demonstrado que toda entrada relatada tenha a mesma causa; persistência/RLS do caso real permanece sem evidência.

## 05 — Entradas: caminho de gravação e lacuna confirmada

### Auditoria ponta a ponta

1. `FinanceTransactionSheet` representa Entrada por `income`, separada de `expense`. `changeClassification` mantém valor/título, descarta categoria incompatível e desativa fixo para Entrada. Crédito é elegível apenas para despesa.
2. `createFinanceEntryInput` valida centavos inteiros, título, sala e categoria compatível; envia explicitamente type/scope. A data de conta é civil do dispositivo por `localDateInputValue(now)`, diferente da data Manaus usada na compra de crédito. Não houve mudança de timezone ou de registros históricos; a confirmação seleciona o mês efetivamente retornado.
3. Entrada comum segue somente `finance.create`, nunca create de compra, estorno, pagamento ou fixo. Em edição, preserva data/notes existentes. `submittingRef` impede envios simultâneos.
4. Serviço web faz POST `/finance/transactions`. Parser da API valida `income|expense`, scope, valor e data; model insere uma vez, sob cliente autenticado, pede `.select(...).single()` e propaga erros. Owner/source vêm do contrato do banco, não da tela.
5. SQL local permite `income`; RLS de leitura limita pessoal ao owner e casal aos membros. `list_finance_transactions` usa sala, período civil inclusivo/exclusivo e visão. Em Meu, receita é atribuída ao owner; pagador só altera atribuição de despesa. Não há filtro que transforme receita comum em estorno ou compra de cartão.
6. `financeAnalyticMovements` inclui entradas comuns, excluindo apenas liquidação de fatura e pontes explícitas de compra; a constraint local impede que renda comum tenha essa ponte. Ordenação atua sobre cópia e não filtra entradas. `FinanceMonthSummary` usa esse ledger e o filtro `income`.
7. **Primeira lacuna comprovada no fonte:** `CreationRouteOverlay` monta outra `FinancePage` com outro `FinanceMonthStore`. O callback de sucesso atualizava somente essa apresentação. Ao fechar, a aba mantida por `AppShell` podia continuar com store, mês e visão anteriores. `useFinanceMonth` não revalidava em ativação/foco e não havia assinatura Realtime de transações nesse hook. O sucesso local da criação não atualizava obrigatoriamente o leitor preservado.

### Correção

`createFinanceService` mantém um EventTarget privado da instância do serviço. Somente após POST/PATCH comum bem-sucedido emite o registro confirmado. Não usa evento global do window, storage, BroadcastChannel, transmissão entre contas/abas ou segunda gravação. Listeners montados em `useFinanceMonth` filtram `room_id` e owner, aplicam `acceptSaved` e sinalizam o registro à página. A página segue seu mês civil e escopo (Meu ou Nós), sem ocultá-lo atrás de uma visão anterior. Na ativação da aba e no foco/retorno à visibilidade há revalidação do mês selecionado. Não se carrega histórico inteiro.

O store mescla por ID e evita incremento repetido de revisão para a mesma confirmação por referência. O callback de sucesso existente continua válido; não foi adicionado POST em listener, reload ou efeito. A confirmação permanece mesclada com GETs concorrentes pelo mecanismo existente. Resposta HTTP com erro não emite evento; o formulário mantém draft e apresenta seu erro original, sem sucesso/fechamento por esse caminho.

**Persistência real:** não sabemos se a entrada relatada faltava no banco ou foi rejeitada. O caminho estático solicita confirmação de insert e propaga erro; isso não comprova aplicação remota de SQL/RLS nem resposta real. A falha corrigida é cache/seleção da UI após sucesso confirmado, afetando apresentações pessoais e compartilhadas. Entrada pessoal seleciona Meu; compartilhada seleciona Nós, conservando autorização de leitura. Ao recarregar, a fonte volta a ser o GET autenticado, não o evento em memória.

**Backend/banco para este item:** nenhuma mudança necessária foi identificada para a lacuna de cache. A mudança de backend desta rodada pertence ao item 02. Se os testes do usuário mostrarem erro de insert/RLS ou ausência no GET após reload, investigar resposta/status e ambiente de modo autorizado; não criar/backfill de registros por suposição. POST comum continua sem garantia nova de idempotência após resposta de rede ambígua: não há retry automático nesta correção, e esse limite não foi resolvido inventando campos no banco.

**Arquivos:** `web/src/services/finance.ts`, `web/src/features/finance/useFinanceMonth.ts`, `FinanceMonthStore.ts`, `FinancePage.tsx`.

## 02 — Navegação de movimentos por vínculo persistido

**Causa:** o click enviava `movement.date`, que em crédito corresponde à competência analítica. A Area usava essa data no endpoint de detalhe de cartão para recalcular/selecionar um ciclo. No Nubank, competência analítica é mês da compra + parcela, e não necessariamente a fatura; no estorno, a data do ajuste também pode diferir. O destino podia ser outro ciclo, inclusive sem fatura. R$ 0,00 isoladamente não prova erro: o model de detalhe já usava `due_cents`, restante após liquidações, não valor original.

**Correção de leitura:** `CreditAnalyticInstallment.invoice_id?` é um campo opcional adicional, preenchido em `listInstallments` e `listSharedInstallments` por `withInvoiceLinks`. Uma consulta autenticada à tabela de parcelas busca somente IDs da página (até 200), sob a policy owner-only existente. O ID de ajuste composto termina na parcela original; a extração é validada como UUID. O retorno só associa `invoice_id` quando o cartão coincide; linhas com cartão mascarado não recebem vínculo. Não se faz consulta por linha, busca por nome, recálculo de fechamento ou varredura de faturas históricas. O model continua usando o mesmo cliente autenticado, sem service role.

**Caminho corrigido:** RPC analítica → projeção opcional → `financeAnalyticMovements.invoiceId` → `FinanceMovementsList.onCard` → `FinancePage.requestedCard`/ação pendente de Ver todos → `FinanceCreditSummaryCard` → `FinanceCreditArea.initialInvoiceId` → `store.ensureInvoice` → GET `/finance/card-invoices/:id`. O store confere ID da fatura, card e owner da resposta. O cartão inicial em detailsOnly vem diretamente do alvo, evitando apresentação intermediária com seleção anterior. Compras recém-confirmadas também preservam `invoice_id` já retornado na parcela.

O detalhe usa as datas persistidas da fatura e o saldo devido autoritativo. Mostra valor original, pago, créditos aplicados, estornos e restante separadamente quando aberto por movimento. Fatura paga pode continuar com devido zero e compras no histórico. Paginação da fatura continua em 50 compras por página; uma compra antiga pode exigir Ver mais, sem carregar todo o histórico automaticamente. Mudanças de versão do cartão revalidam o detalhe.

**Fallback/privacidade:** sem cartão próprio/vínculo autorizado, não se abre ciclo presumido. Linha própria de crédito sem projeção mostra vínculo indisponível; movimentação de conta comum conserva seu fluxo de opções. Cartão privado do parceiro continua sem destino privado. ID de invoice não substitui autorização de API/RLS.

**Contrato de entrega:** alteração adicional da API e tipagem local, sem novo endpoint, migration, schema ou policy. O frontend funciona com API antiga usando o fallback; navegação por vínculo exige publicar a versão de backend correspondente numa entrega autorizada. Nenhum deploy ocorreu.

**Arquivos:** `backend/src/models/financeCreditModel.ts`, `backend/src/types/financeCredit.ts`; `web/src/features/finance/financeMonth.ts`, `FinanceMovementsList.tsx`, `FinancePage.tsx`, `FinanceCreditSummaryCard.tsx`, `FinanceCreditArea.tsx`, `FinanceCreditStore.ts`.

## 01 — Informação de fatura no cabeçalho

**Causa:** o texto era renderizado permanentemente em `finance-credit-month-context` entre as datas e Compras. Agora Info fica antes do menu de três pontos e Fechar. É botão com nome acessível, aria-haspopup/expanded e alvo de 44px; não depende de hover. Desabilitado enquanto não há dados ou há operação ocupada.

O botão abre um `FinanceCreditSheet` compacto com o texto existente, mês derivado do fechamento da fatura selecionada, regra explicativa Nubank e `analytic_months` quando fornecido. O campo já existia no SQL local de detalhe e agora tem tipagem opcional em `CreditInvoiceDetails`. Serve para qualquer cartão; não contém IDs/nomes fixos. Fechar ou arrastar a informação retorna à fatura pelo mesmo stack de foco/histórico. Desktop usa o mesmo diálogo compacto acessível, sem novo popover.

Removido o bloco permanente e seu espaço natural; fechamento/vencimento, compras, opções e ações financeiras permanecem. O valor de limite segue a leitura existente de todas as faturas pertinentes, sem cálculo novo.

**Arquivos:** `web/src/features/finance/FinanceCreditArea.tsx`, `financeInteraction.css`; `backend/src/types/financeCredit.ts` (tipagem do metadado já existente).

## 03 — Compositor estável entre Entrada e Saída

**Causa:** sem teclado, `useFinanceTransactionViewport` deixava height indefinido e o formulário/rodapé compartilhavam scroll natural; os campos condicionais alteravam a altura total. Também restava `.focus()` em Valor dentro de `openFinanceComposer`, mesmo após desativar autoFocus no formulário na rodada anterior.

**Correção:** altura disponível calculada pelo viewport também no estado sem teclado; header e seletor de tipo fora do corpo rolável; footer em `BottomSheet.footer`, separado. O submit usa `form={useId()}` associado ao formulário do corpo, preservando validação, Enter e handler único. Corpo flex com min-height zero; só os campos dependem do conteúdo/rolagem. Fonte ampliada/viewport extremo pode rolar o header para manter acesso aos controles.

O hook continua medindo a borda do backdrop fixo e aplicando inset real de teclado; apenas a superfície se adapta ao viewport/teclado, não ao tipo. O cálculo de foco visível usa o corpo já descontado do footer. Removido foco remanescente em `openFinanceComposer`; Fechar continua alvo inicial. Validação após envio ainda pode focar erro. Campos, regras de compatibilidade de categoria, resets de classificação já existentes e ramos de gravação não foram refeitos.

**Arquivos:** `web/src/components/common/BottomSheet.tsx`; `web/src/features/finance/FinanceTransactionSheet.tsx`, `financeSheetViewport.ts`, `openFinanceComposer.ts`, `financeInteraction.css`.

## 04 — Alça global: mecanismo, cobertura e exceções

**Causa:** handles eram spans/pseudo-elementos decorativos; não tinham gesto de fechamento. O menu principal `+` usa section/portal/animações CSS próprios e não uma instância da base compartilhada.

**Implementação:** novo `SheetDragHandle` reutilizado pela base e menu `+`. Alvo de 44px; captura só toque/caneta iniciado nele, nunca scroll do conteúdo. Usa refs e writes de translate/cor do backdrop durante o gesto, sem setState por frame nem consultas de layout repetidas. Mede altura/cor inicial ao começar. `translate` individual compõe com transform dos presets/CSS, conservando entrada/saída. Não anima blur ou sombra. Distância de 22% da altura, limitada a 56–144px, ou velocidade >.65px/ms após 24px decide fechar. Gesto insuficiente/cancelado retorna em 220ms com easing existente, imediato em reduced motion. Clique/Enter/Espaço na alça também usa o fechamento normal.

**Lifecycle:** chama onClose original; não oculta DOM por fora do estado. `isTopDialog` impede o pai de iniciar/concluir fechamento quando filho é dono do foco. `[inert]` e estado covered impedem gesto em menu coberto. Ponteiro perdido/cancelado retorna. Se busy surgir durante gesto, ele é cancelado; consumidores podem bloquear antes com `dismissDisabled`. Se o callback recusar fechamento ou apenas fechar etapa local, o painel retorna. Cleanup cancela animações/frame e restaura propriedades inline. Presença/onExitComplete, foco, Back e scroll lock continuam nos donos existentes.

**API:** `BottomSheet.swipeToDismiss` padrão true; false remove o controle e mantém a apresentação especializada sem gesto. `dismissDisabled` padrão false bloqueia alça/backdrop/Escape/Back via callback da base. Botões de domínio mantêm seus guards próprios. `footer` é opcional e não incorpora lógica de formulário. Handles antigos ficam ocultos somente sob a classe da nova alça.

### Inventário de consumidores

| Fonte/superfície ativa | Cobertura de alça | Guard/observação |
| --- | --- | --- |
| `components/common/BottomSheet.tsx` | Sim, por padrão | Apenas diálogo superior; opt-out disponível |
| `DatePickerSurface` móvel: seletores de dia/hora de Perfil, onboarding, Memórias, Meta, Agenda e `FinanceDateField` | Sim, por herança | Desktop popover excluído; sem roubar grade/scroll |
| `LoveColorPicker` em panelPresentation=bottom-sheet, inclusive Aparência/Perfil/Recado e cartão | Sim | Mesmo closeOverlay; paleta/editor mantêm semântica de draft existente |
| `EventComposerModal` em presentation=bottom-sheet | Sim | Bloqueado por isSaving; picker filho continua camada superior; modal desktop excluído |
| `FinanceTransactionSheet` | Sim | Bloqueado por isSaving/cardBusy; usa requestClose existente |
| `FinanceCategorySheet` | Sim | Mesmo onClose e seleção no draft do pai; preset selection preservado |
| `FinanceCreditSheet` | Sim | busy vira dismissDisabled, fechamento guardado |
| Consumidores de `FinanceCreditSheet`: `FinanceCreditArea` (carteira/detalhe/menu/cadastro/arquivo/exclusão/Info), `FinanceCreditSummaryCard`, `FinanceCreditPickers`, `FinanceCreditInvoiceHistory`, `FinanceCreditSettlements`, `FinanceCreditCommitments`, `FinanceExpenseChecklistCard`, `FinanceMonthSummary`, `FinanceMovementSortControl`, `FinancePage` (Ver todos), `FinanceTransactionSheet` (subseleções/cadastro), `FinanceTransactionOptionsSheet` | Sim, por herança | Todos mantêm callbacks/guards busy existentes, com bloqueio direto no wrapper |
| `FinanceDeleteSheet` (exclusão de movimento) | Sim | saving bloqueia; modais de fixos desse arquivo permanecem fora |
| `FinanceSavingsCard` | Sim se habilitado | saving bloqueia; card segue oculto por flag |
| `MemoriesPage`: opções da memória e conquista | Sim | Conquista bloqueia isWorking; download comum conserva contrato de fechar já existente |
| `GalleryPhotoViewer`: menu de opções da foto | Sim | Usa onExitComplete de navegação existente; viewer completo excluído |
| `MemoryComposerPage`: selecionar foto e editor/enquadramento/crop | Sim | Usa cancelPhotoSelection/closePhotoEditor; crop interno pode voltar etapa, sem descartar draft pai |
| `PartnerProfileSheet` | Sim | closeSheet/photoOpen mantêm lógica; avatar filho tem próprio sheet |
| `AvatarZoomSheet` | Sim na alça | Pinch/pan no viewport não capturado pelo handle |
| `CoverAdjustSheet` | Sim na alça | Mesmo onCancel; pan/pinch de enquadramento preservados |
| `UserProfilePage`: editar perfil | Sim | isSaving bloqueia; closeEditor e fluxo de capa preservados |
| `QuickCreateSheet` em `CreateTogetherPage` | Sim, reutilização direta | Covered/isClosing bloqueiam; nativeBack=false e transição/exit/handoff originais preservados |

### Exclusões justificadas e drafts

Não são BottomSheets elegíveis: `Modal` e diálogos desktop, `DatePopover`, popovers/seletores inline, páginas/route layers em tela inteira, viewers de mídia completos com gestos próprios, overlays críticos de publicação/salvamento, atualização da PWA e sorteio da Meta. Não receberam gesto por semântica e contratos de interação distintos. Seus menus que usam a base, porém, estão cobertos na tabela. Não houve opt-out permanente novo em um consumidor real de BottomSheet; operações ocupadas ficam temporariamente bloqueadas.

Swipe segue exatamente o cancelamento normal. Alguns formulários já descartam edição não salva ao Fechar; essa semântica continua, sem nova confirmação inventada. Onde o callback conserva o draft pai ou apenas fecha uma etapa, swipe faz o mesmo. Não há promessa de persistência de draft que a tela não possuía. Operações assíncronas guardadas em Finanças, Agenda, edição de perfil e conquista não podem ser encerradas pela alça durante o estado ocupado.

**Arquivos do mecanismo/integração:** novo `web/src/components/common/SheetDragHandle.tsx`; `BottomSheet.tsx`, `useDialogFocus.ts`, `web/src/styles/components.css`, `features/create/CreateTogetherPage.tsx`, `features/agenda/EventComposerModal.tsx`, `features/finance/FinanceCreditSheet.tsx`, `FinanceTransactionSheet.tsx`, `FinanceDeleteSheet.tsx`, `FinanceSavingsCard.tsx`, `financeInteraction.css`, `features/profile/UserProfilePage.tsx`, `features/memories/MemoriesPage.tsx`.

## Riscos, contratos protegidos e entrega

Preservados centavos/BigInt, sinais/estornos, competência, owner/payer, RPCs financeiras, idempotência de crédito, sorting, cache/compatibilidade de categorias, `initialComposerOpen`, seleção imediata do `+`, identidades Realtime, Workbox e carrossel restaurado. `FinanceCreditCardStack.tsx` continua sem diff contra `9b6a522`; suas regras CSS de pilha não receberam nova correção de clipping. O clipping original e o limite de status de estorno compartilhado entre meses permanecem documentados na rodada anterior.

Backend alterado apenas em modelo de projeção de leitura e tipos. Sem schema, policy, migration, segredo, dados pessoais, API externa ou alteração de registros reais. Nenhum servidor, navegador, emulador, teste, typecheck, build, instalação, commit, push ou deploy executado. Não há comprovação de que o ambiente remoto já satisfaça todos os contratos SQL versionados. O novo campo opcional precisa da versão de API desta entrega; rollout fica para autorização separada.

Riscos de execução: gesto/WAAPI/translate em Android e Safari, alinhamento acima do teclado em modos diferentes de viewport, foco/restauração de camadas em Back, densidade com fonte ampliada e muitas ações de cabeçalho, campos/paginação em fatura paga/estornada e comportamento real do insert/GET/reload. Os requisitos visuais e de dados reais permanecem NOT TESTED.

O fixture offline existente `web/scripts/finance-entry-checks.cjs` foi alinhado estaticamente aos slots header/footer, às primitivas EventTarget/CustomEvent do serviço e à expectativa de não focar Valor por padrão. Não foi executado. Scripts históricos de navegador não foram usados como evidência desta entrega e podem conter premissas anteriores de altura/teclado; devem ser revisados antes de execução autorizada.

Documentos atualizados: README, CHANGELOG, contexto mestre, guia financeiro, guia DS, índice e este relatório. Estado inicial: 25 arquivos já pendentes. Estado final acumulado reconferido: 39 rastreados modificados e 4 novos (43), sem staging; dois novos desta tarefa: `SheetDragHandle.tsx` e este relatório. Os outros dois novos são da rodada anterior. HEAD/branch mantidos. `git diff --check` aprovado, sem erros de whitespace. Checks de arquivos novos usam `--no-index --check` contra `/dev/null`: saída vazia indica ausência de whitespace inválido; exit 1 pode apenas indicar a diferença do arquivo novo.

## Roteiro manual — todos NOT TESTED

1. **Entradas primeiro:** no ambiente apropriado, o usuário cria intencionalmente uma pequena Entrada pessoal pela página e pelo `+`, inclusive após já visitar Finanças e voltar à Home. Conferir Meu, filtro Entradas do resumo, Movimentações, total uma vez e data/mês retornados. Repetir com compartilhada: Nós, autorização do parceiro e ausência de vazamento pessoal. Sair/voltar e recarregar; confirmar persistência no GET. Não compartilhar valores/dados reais no relatório de teste.
2. **Erros de gravação:** simular falha de forma controlada; conferir mensagem, draft e ausência de sucesso/fechamento falso; duplo clique não gera POST paralelo. Não repetir automaticamente um POST com resposta ambígua. Conferir despesa, fixo e crédito normais.
3. **Faturas:** tocar movimento atual/histórico, parcela perto do fechamento e Nubank; conferir cartão e invoice ID/período persistidos. Testar estorno cujo mês do ajuste difere da fatura, recorrência e fatura paga/creditada. Saldo devido zero legítimo continua zero; original/pago/crédito/estorno e compras permanecem distinguíveis. Ver todos usa a mesma navegação e ordenação. Testar fallback sem invoice_id/API antiga e cartão privado do parceiro.
4. **Info:** abrir cada cartão/fatura; conferir ordem Info/menu/Fechar, texto dinâmico e meses pertinentes, ausência do parágrafo permanente, fechar/arrastar Info volta à mesma fatura. Testar opções, compra, pagamento, histórico e paginação de 50 itens.
5. **Altura:** abrir compositor por todos os launchers, sem teclado automático. Alternar Saída/Entrada várias vezes; comparar header/tipo/footer. Tocar Valor/campos, abrir/fechar teclado e rolar formulário; sem gap, botão acessível, valores/draft preservados pelas regras existentes. Repetir landscape, PWA, fonte ampliada e safe areas.
6. **Gesto:** em cada linha do inventário, arrastar a alça curto (retorna), longo e rápido (fecha), cancelar ponteiro, repetir/reabrir. Testar todos os estados ocupados. Gesto no conteúdo/lista/card/grade/imagem continua sendo scroll, swipe horizontal ou pinch, sem fechar o sheet.
7. **Camadas e criação:** filho de categoria/data/cor/Info aberto: alça fecha só o filho. Conferir pai utilizável, draft, foco, scroll desbloqueado, Back/Escape/backdrop/botões e Enter/Espaço na alça. Menu `+`: gesto curto, fechar, seleção rápida única e destino imediato; menu coberto não reage; Agenda/Finanças pelo `+` não somem.
8. **Matriz:** Android Chrome, PWA instalada e desktop; claro/escuro/sistema/acento customizado, reduced motion e leitor de tela. Confirmar carrossel original, contador removido e sorting/estornos das melhorias anteriores. Registrar ambiente/resultado sem pressupor PASS.
