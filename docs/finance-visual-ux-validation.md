# Finanças — rodada visual/UX de 12/10/2026

Escopo exclusivamente frontend e checks. Backend, migrations, banco, cálculos, competência do Nubank, faturas e regras de recorrência não foram alterados nesta rodada. O workspace já continha alterações financeiras das rodadas anteriores.

## Resultado

- Removido `Ver todos` e o botão que abria a carteira intermediária. O rodapé mantém apenas a contagem compacta. O + continua abrindo o cadastro diretamente; cartões arquivados mantêm acesso ao histórico.
- O deck principal usa o gesto/animação existentes. Apenas o frontal abre detalhes com um toque, sem carteira atrás; traseiros não abrem nem mudam seleção por toque e saem da ordem de Tab. Setas e swipe continuam trazendo o próximo cartão à frente.
- Drag horizontal/vertical, inclusive com um cartão, suprime o clique de abertura. A reordenação continua em 260ms e respeita reduced motion. A carteira antiga foi mantida internamente, sem entrar no fluxo normal.
- Todos os seletores financeiros de categoria passam pelo mesmo FinanceCategorySheet, agora com duas colunas `minmax(0,1fr)`, toque confortável, ícone/check e nomes limitados a duas linhas. Isso cobre nova movimentação, edição, entrada, saída, crédito e fixos. Uber foi verificado.
- O calendário financeiro compartilhado usa células de até44px, altura44px e raio12px. Selecionado tem preenchimento; hoje tem contorno; foco e hover conservam o quadrado arredondado. Navegação, adjacentes, teclado, Hoje e YYYY-MM-DD foram mantidos.
- BottomSheet ganhou um header opcional fora do body rolável. FinanceCreditSheet, formulário e categorias usam esse padrão: título/X ficam sobre uma superfície opaca contínua, enquanto apenas o body rola. Altura do visual viewport, foco, safe-area e animação de abertura permanecem.
- Recorrentes era uma linha flex com duas ações de até44% cada, sobrando poucos pixels para texto, com quebra arbitrária. Agora texto ocupa a largura inteira; ações ficam abaixo, empilhadas em telas estreitas e em duas colunas a partir de480px. Nenhuma medição/forçar repaint foi adicionada. Vincular/cancelar continuam nas mesmas APIs.
- Finanças usa uma única PageTransition de180ms com opacity0,94→1 e deslocamento3px. A opacidade inicial mantém conteúdo visível e evita frame vazio; não há slide do fundo inteiro ou segunda animação de entrada. Reduced motion é instantâneo.
- AppShell retém a instância visitada de Finanças, além da aba atual/anterior, com no máximo três slots. Mês, Meu/Nós e scroll sobrevivem a várias abas intermediárias; a atualização periódica do extrato fica suspensa quando Finanças está inativa. Nenhuma nova animação dispara refetch.

## Arquivos da rodada

Componentes e estilos:

- `web/src/components/common/BottomSheet.tsx`
- `web/src/components/motion/LoveMotion.tsx`
- `web/src/layouts/AppShell.tsx`
- `web/src/features/finance/FinancePage.tsx`
- `web/src/features/finance/FinanceCreditSummaryCard.tsx`
- `web/src/features/finance/FinanceCreditArea.tsx`
- `web/src/features/finance/FinanceCreditMiniDeck.tsx`
- `web/src/features/finance/FinanceCreditDeck.tsx`
- `web/src/features/finance/FinanceCreditCardStack.tsx`
- `web/src/features/finance/FinanceCreditCommitments.tsx`
- `web/src/features/finance/FinanceCreditSheet.tsx`
- `web/src/features/finance/FinanceTransactionSheet.tsx`
- `web/src/features/finance/FinanceCategorySheet.tsx`
- `web/src/features/finance/financeCredit.css`
- `web/src/features/finance/financeInteraction.css`
- `web/src/styles/pages.css`
- `web/src/styles/components.css`

Checks e documentação:

- `web/scripts/finance-visual-ux-ui-checks.cjs` (novo)
- `web/scripts/finance-credit-ui-checks.cjs`
- `web/scripts/finance-credit-ui-navigation.cjs`
- `web/scripts/finance-credit-deck-ui-gestures.cjs`
- `web/scripts/finance-credit-home-ui-checks.cjs`
- `web/scripts/finance-credit-nubank-image-ui-checks.cjs`
- `web/scripts/finance-credit-integrations-ui-checks.cjs`
- `web/scripts/finance-credit-installments-ui-checks.cjs`
- `web/scripts/finance-credit-purchase-ui-checks.cjs`
- `web/scripts/finance-credit-multicard-ui-checks.cjs`
- `web/scripts/finance-credit-refresh-ui-checks.cjs`
- `web/scripts/finance-month-summary-ui-checks.cjs`
- `web/scripts/tab-swipe-checks.cjs`
- `docs/finance-visual-ux-validation.md` (novo)

## Checks

Suite visual com React + AppShell real, API do projeto e PostgreSQL isolado. Somente as páginas vizinhas usam conteúdo fixture; o cache, contextos de navegação, Finanças, formulários, sheets e stores são os componentes reais.

Verificados320/375/393/768, claro/escuro, reduced motion, detalhes frontais sem carteira, traseiros desabilitados, drag sem clique, categorias2x/nome longo/Uber/seleção, quadrado/hoje/teclado/navegação do calendário, header fixo/scroll/foco, recorrências longas/ações/vínculo/cancelamento e retorno de Início/Memórias/Agenda/Perfil. Travessia de várias abas preservou a mesma instância, mês, Meu/Nós e scroll, sem requisições adicionais ao voltar.

Deck principal: 0/1/2/3/5 cartões e screenshots nos quatro tamanhos/temas; gestos nativos completos/incompletos/cancelados/verticais, teclado, +, histórico, retry e reduced motion.

Regressões de Nubank/Programados/parcelas passaram. Checks Finance entry, fixed, month, calendar, tab-swipe e bottom-navigation passaram. Typecheck web e build passaram; permanecem os avisos existentes do Vite sobre chunk grande e importação estática/dinâmica do compositor.

Revisão estática: um único seletor de categorias e calendário, header/body reutilizável, sem timers de repaint, sem novas leituras em drag, sem mudança nas APIs financeiras. Não houve alteração de backend ou migration.
