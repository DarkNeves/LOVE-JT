# Refinamento visual de Finanças / Cartões

Revisão exclusivamente visual e de navegação. Nenhuma migration foi criada ou alterada. Backend, FinanceCreditStore, serviços e helpers de cálculos preservados: 126 arquivos comparados por SHA-256 com o início desta revisão, sem diferenças.

## Arquivos de UI

Alterados:

- `web/src/components/common/BottomSheet.tsx`: preset de animação de crédito com entrada de 8px e opacidade .96; outros presets preservados.
- `web/src/components/common/nativeDialogHistory.ts`: sheets aninhados compartilham uma única entrada ao abrir o app diretamente; fechar detalhes/ações mantém a carteira.
- `web/src/features/finance/FinanceCreditArea.tsx`: carteira e detalhes separados, carregamento explícito, + no topo, seções recolhidas, menu de ações.
- `web/src/features/finance/FinanceCreditComposer.tsx`: presets de instituição, cores, prévia imediata.
- `web/src/features/finance/FinanceCreditCommitments.tsx`: apresentação dos sheets de futuras/recorrências.
- `web/src/features/finance/FinanceCreditInvoiceHistory.tsx`: apresentação do sheet histórico.
- `web/src/features/finance/FinanceCreditSettlements.tsx`: apresentação dos sheets de pagamento/estorno.
- `web/src/features/finance/FinancePhysicalCard.tsx`: instituição, nome, final, titular e bandeira; desenho em CSS.
- `web/src/features/finance/FinanceTransactionSheet.tsx`: seleção compacta de cartão/parcelas e cadastro aninhado padronizado.
- `web/src/features/finance/financeCredit.css`: estilos consolidados de deck, sheets, campos, espaçamentos, tipografia e temas.

Criados:

- `web/src/features/finance/FinanceCreditDeck.tsx`: pilha com até quatro camadas visíveis; todos os cartões disponíveis no seletor compacto.
- `web/src/features/finance/FinanceCreditSheet.tsx`: apresentação compartilhada com foco, voltar nativo, safe area e visualViewport existentes.
- `web/src/features/finance/FinanceCreditPickers.tsx`: cartão e parcelas 1–12, com seleção numérica de 13–120.

## Arquivos de checks

Navegação adaptada, mantendo as asserções financeiras existentes:

- `web/scripts/finance-credit-ui-checks.cjs`
- `web/scripts/finance-credit-purchase-ui-checks.cjs`
- `web/scripts/finance-credit-installments-ui-checks.cjs`
- `web/scripts/finance-credit-settlements-ui-checks.cjs`
- `web/scripts/finance-credit-refinement-ui-checks.cjs`
- `web/scripts/finance-entry-checks.cjs`
- `web/scripts/native-back-checks.cjs`

Novos:

- `web/scripts/finance-credit-ui-navigation.cjs`
- `web/scripts/finance-credit-wallet-ui-checks.cjs`
- `web/scripts/finance-credit-visual-ui-checks.cjs`

## Validação visual

96 capturas da interface React real em Chromium local, com API/controllers/RPCs reais sobre PostgreSQL em memória. Dados sintéticos; nenhuma conexão com conta ou banco remoto.

- 320, 375, 393 e 768 px, claro e escuro.
- 0, 1, 2, 3 e 8 cartões.
- Nome longo, titular, bandeira, faturas de R$ 9.999,99, R$ 99.999,99 e R$ 999.999,99; limite quase esgotado.
- Fatura zerada; faturas pagas e vencidas no histórico, conforme o status financeiro existente.
- Toque no verso seleciona; toque na frente abre; fechar/voltar nativo preserva a seleção.
- Entrada da carteira não carrega detalhes, futuras, recorrências ou histórico.
- Seções inicialmente recolhidas; card picker compacto; 12 opções iniciais de parcelas e validação do campo adicional.
- Controles de 44px, faixas traseiras tocáveis, scroll sem overflow horizontal, viewport de teclado, safe area, animações e movimento reduzido.
- Navegação sem alterações nas compras, parcelas, faturas, pagamentos ou estornos dos fixtures.

Capturas: `web/node_modules/.cache/finance-credit-ui/preview/artifacts/` (cache ignorado pelo Git).

## Resultado dos checks

Passaram os checks existentes de ciclos, banco/RLS, compras, gestão/edição de datas, recorrências, pagamentos/estornos e resumo atual/futuro; os fluxos reais de UI das etapas 2–6; carteira e matriz visual; lançamento, mês, gastos fixos, Caixinha e voltar nativo.

Typecheck e build passaram. O build mantém o aviso de bundle principal acima de 500 kB já existente. Nenhum recurso financeiro novo foi acrescentado.

Comandos a partir de `web`:

```powershell
node scripts/finance-credit-ui-checks.cjs
node scripts/finance-credit-purchase-ui-checks.cjs
node scripts/finance-credit-installments-ui-checks.cjs
node scripts/finance-credit-settlements-ui-checks.cjs
node scripts/finance-credit-refinement-ui-checks.cjs
node scripts/finance-credit-visual-ui-checks.cjs
node scripts/native-back-checks.cjs
npm run typecheck
npm run build
```
