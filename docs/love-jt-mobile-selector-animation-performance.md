# Animação móvel de categorias e filtros

Estado: **IMPLEMENTED AT SOURCE LEVEL**, com resultado Android/PWA **NOT TESTED**. O problema de FPS não é considerado definitivamente resolvido sem confirmação no aparelho.

## Pedido e base

O usuário relata entrada muito entrecortada de seletores no Samsung Galaxy S26 Plus com 12 GB de RAM, enquanto no computador parece normal. Modelo/memória e diferença visual são observações informadas pelo usuário, não medições do agente. Não se atribuiu o problema à capacidade do aparelho, bateria ou taxa de atualização.

Início: `main`, HEAD `b08e91d026f9cdf795b23800d50a8e3cdbb887a7`, árvore limpa. Regras lidas: AGENTS, README, CHANGELOG, contexto, arquitetura, workflow, Design System, Finanças e PWA; consultados históricos de motion, categorias, teclado e alça. Durante a implementação inicial, nenhum browser, servidor, emulador, build, typecheck, teste, instalação, banco ou produção foi executado/acessado; os checks autorizados posteriormente estão registrados na preparação da entrega abaixo.

## Inventário e alcance

| Interface | Arquitetura encontrada | Decisão |
| --- | --- | --- |
| Categorias de Entrada/Saída, crédito, fixo e recorrência | `FinanceTransactionSheet` → `FinanceCategorySheet` → `BottomSheet`, preset `selection`; lista/JSX e callbacks já memorizados | Corrigir o caminho de animação do preset, mantendo 48px, foco selecionado, options e viewport |
| Ordenar no preview e em Ver todos | `FinanceMovementSortControl` → `FinanceCreditSheet` → base; quatro opções, movimento `credit` | Opt-in `credit-selection`, preservando movimento/tempos de crédito |
| Resumo com filtros Tudo/Entradas/Despesas | `FinanceMonthSummary` → `FinanceCreditSheet`, preset `finance-summary`; corpo de `FinanceMonthFilterPanel` com scroll, sem animação de altura | Mesmo caminho corrigido na base, sem tocar totais/filtros/altura ou lista |
| Selecionar cartão e parcelas | `FinanceCreditPickers` → wrapper/base; mesmo caminho de crédito confirmado no fonte | Opt-in `credit-selection`; opções, inputs, limites e IDs intactos |
| Categoria da Agenda | Grade inline de `EventComposerModal`; formulário em Modal ou sheet pelo `+` | Fora da correção: não é sheet seletor de categoria independente |
| Filtros da Agenda | `AgendaShell`, painel absoluto com animação CSS de 100ms e blur próprio de 3px | Outro mecanismo; não foi tratado como sheet nem alterado sem evidência |
| Filtros de Memórias | Botões inline em `MemoriesPage`; transições de conteúdo em CSS | Não são apresentação bottom-up; preservados |
| Data/hora/cor e demais diálogos | Bases/overlays com contratos próprios; `DatePickerSurface` alterna sheet/popover no desktop | Inventariados como comparação estática, não alterados indiscriminadamente |
| Carteira, detalhe da fatura, formulário, menus/perfil | Outros presets ou folhas especializadas | Preservados, inclusive carrossel restaurado e ciclo imediato do `+` |

Não há evidência atual de um sheet específico comprovadamente fluido no mesmo aparelho/mesmo build. Relatos anteriores de categoria aprovada não garantem a rodada atual. As comparações desta investigação são estáticas; sintomas de fechamento ainda precisam ser medidos.

## O que foi verificado no fonte

1. **Movimento dependente da thread principal.** A base animava `y` nos seletores. Foi inspecionado o Framer Motion **11.18.2 instalado**: `animation/animators/utils/accelerated-values.mjs` inclui `transform`/`opacity`, mas não `y`; `AcceleratedAnimation.supports` consulta esse conjunto e `animation/interfaces/motion-value.mjs` escolhe `MainThreadAnimation` quando não é elegível. Não há `onUpdate`, transformTemplate ou handoff específico nesses sheets para exigir esse caminho. CSS `will-change` não altera essa decisão do motor.
2. **Fade do ancestral que contém o painel.** O mesmo `motion.div` fixo que desenhava o backdrop animava opacidade e continha a superfície em movimento. Isso modulava todo o grupo. Separar scrim/painel permite animar cada região independentemente; o custo real dessa composição no Android permanece uma hipótese para profiling.
3. **Trabalho concorrente de viewport em categorias.** `useFinanceSheetViewport` responde a resize/scroll do visualViewport, foco e janela, agenda medições em rAF e altera max-height/margem/geometria quando necessário. Em celular, fechamento do teclado e barras/orientação podem coincidir com entrada. No desktop, o mesmo volume de mudanças de viewport pode não existir. Esses callbacks fazem leituras de geometria/estilo e setState; a quantidade/custo no aparelho não foi medido.
4. **Lista e foco já tratados.** Categorias já memoriza lista compatível/JSX e marca foco inicial; Sort tem apenas quatro opções. Não havia motivo para tratar tamanho da lista como causa dominante sem trace. `useDialogFocus` ainda faz consultas necessárias para foco/pilha, mas não foi reintroduzida enumeração de toda a grade para achar o selecionado.
5. **Blur já estava removido nos alvos.** `finance-composer-backdrop` e `finance-credit-backdrop` desativam backdrop-filter. Remover blur novamente não explicaria a insuficiência atual. Sombras são estáticas; não foi encontrado tween de height/top/margin nesses seletores. A geometria de viewport pode mudar, o que é distinto de animar essas propriedades.
6. **Alça não dirige a entrada.** `SheetDragHandle` só mede altura/cor e captura ponteiro quando o gesto começa. O acompanhamento usa refs/translate, sem setState por frame. Não havia um segundo controlador de movimento rodando na abertura.

O fato confirmado é a escolha do caminho de animação no motor local. Não há trace para afirmar qual desses fatores domina os frames perdidos no telefone. RAM, GPU, compositor, custo de raster e configurações do aparelho não foram diagnosticados remotamente.

## Por que as tentativas anteriores foram insuficientes

As rodadas anteriores removeram blur, reduziram enumeração no foco, memorizaram JSX e usaram percurso de 48px independente da altura. Isso reduziu trabalho e preservou teclado, porém continuou usando a propriedade `y` do Framer e o fade no ancestral. O relatório anterior dizia que a superfície animava transform porque `y` produz CSS transform; isso não significava execução pelo motor nativo. A distinção entre propriedade de entrada do Framer e propriedade CSS acelerável é o novo achado.

Não foram repetidas a redução de percurso ou a remoção de efeitos. Não houve tentativa de redesenhar o carrossel, encurtar tempos para esconder o problema, congelar o viewport ou adiar opções por timeout.

## Implementação

### Estratégia de movimento

`selection`, novo `credit-selection` e `finance-summary` passam a definir transform completo, como `translate3d(0, 48px, 0)` ou `translate3d(0, 100%, 0)`, até zero. Na saída, retornam ao mesmo percurso. Essas propriedades podem ser delegadas à WAAPI pelo Framer instalado; navegador sem suporte conserva o fallback do próprio Framer. Elegibilidade não é garantia de GPU, compositor ou FPS constante.

- Categoria: percurso de 48px, superfície 260/240ms, mesmas curvas anteriores; fade de 200ms no scrim e na superfície.
- Crédito seletor e resumo: percurso de 100%, 260/240ms e curvas de crédito; a regra iOS existente de entrada de crédito continua preservada. `finance-summary` conserva sua exceção anterior nessa regra.
- O contêiner fixo permanece com opacidade 1. Um scrim `aria-hidden`/sem eventos de ponteiro, irmão do painel, anima a cor final `var(--backdrop)` por opacidade. A superfície tem fade próprio; em crédito mantém .96→1, sem a multiplicação extra pela opacidade do pai.
- Fundo final, tokens, sombra, borda, dimensões, scroll e safe areas permanecem. `will-change` é restrito aos nós desses presets e some quando a presença desmonta o sheet. Não se usa contain/overflow novo para cortar sombras/conteúdo.
- Não há nova biblioteca, relógio, timer, delay de lista, hook por frame ou controlador de presença. Reduced motion conserva duração zero apenas como preferência de acessibilidade.

### React, overlay e gesto

O conteúdo continua montado junto da abertura, sem skeleton falso ou lista vazia. A memorização de categorias foi mantida; não se adicionou memoização indiscriminada, virtualização ou estado de animação por frame. O novo scrim é um único nó leve e usa o mesmo AnimatePresence; os targets de transform não dependem de medição JS a cada frame.

Foco/trap/restauração, scroll lock, Back, backdrop, `onExitComplete` e guards de busy permanecem na base existente. `pointer-events: none` no scrim deixa o clique externo chegar ao contêiner, preservando o teste `target === currentTarget`.

A alça passa a escolher o scrim dentro do próprio backdrop; onde ele não existe, usa o contêiner antigo. Assim, fade por cor durante o gesto continua sincronizado. O translate individual usado pelo gesto e pelo retorno continua compondo com o transform do Framer, sem dois controladores disputarem a mesma propriedade. Limiares, velocidade, captura/cancelamento, checagem de camada superior e reduced motion não mudaram.

Os hooks de viewport permanecem ativos e seus cálculos não foram reescritos. A correção remove dependência da atualização JS do movimento, mas não elimina layout necessário quando teclado/orientação realmente mudam. Chrome e PWA usam o mesmo código; diferentes geometrias de barras/safe areas ainda podem afetar esse trabalho. Não há detecção específica de Samsung.

## Arquivos alterados

Código, seis existentes:

- `web/src/components/common/BottomSheet.tsx`: caminhos de transform/fade separados somente nos três presets selecionados.
- `web/src/components/common/SheetDragHandle.tsx`: alvo visual do backdrop com fallback.
- `web/src/features/finance/FinanceCreditSheet.tsx`: aceita `credit-selection` no contrato tipado.
- `web/src/features/finance/FinanceMovementSortControl.tsx`: opt-in do seletor de ordenação.
- `web/src/features/finance/FinanceCreditPickers.tsx`: opt-in dos seletores de cartão/parcelas com caminho idêntico confirmado.
- `web/src/styles/components.css`: scrim independente e promoção local, sem mudança global dos presets restantes.

`FinanceCategorySheet` e `FinanceMonthSummary` recebem a correção pelo preset existente, sem edição de seu conteúdo. `useDialogFocus`, compositor/viewport, lógica de Finance, cache, API, Realtime e PWA/Workbox não foram alterados. Arquivos do carrossel e do CSS financeiro original conservam hashes do início da rodada.

Documentação: `README.md`, `CHANGELOG.md`, `docs/index.md`, `docs/ai-project-context.md`, `docs/design-system-usage-guide.md`, `docs/modules/finance.md` e este relatório novo.

## Revisão, evidência e riscos

Revisados estaticamente os tipos dos presets, todos os opt-ins, a composição de camadas, o alvo do gesto, as propriedades de entrada/saída, callbacks e escopo. A união tipada do wrapper corresponde à base. Literais de easing são explícitos nos subtargets; não foram adicionados `any`, casts de payload ou exports fictícios.

`git diff --check`: sem erros. Final da rodada de implementação: 12 rastreados modificados e 1 relatório não rastreado, 13 caminhos ao todo, sem staging. Branch/HEAD permaneciam no início, sem commit, push, deploy ou migration naquela etapa.

**Não executados na implementação inicial:** build, typecheck, testes automatizados, browser, servidor, emulador, inspeção remota e Android/PWA. Os PASS de build/typecheck informados antes de `b08e91d` não cobriam este código. Não há números de FPS/latência nem confirmação de que a hipótese de raster/composição é dominante.

Riscos restantes: primeiro mount de listas grandes ainda exige trabalho; mudanças reais de teclado ainda causam layout; fallback do motor pode continuar na thread principal; composição nativa/scrim/translate durante interrupção e gestos precisa de aparelho. Presets não selecionados não receberam esta correção. Não há prova de ausência de flash/jump ou de fluidez até testar.

## Validação manual

### Preparação posterior da entrega Git autorizada

O usuário autorizou commit/push e execução dos checks. Nesta etapa, `npm --prefix web run typecheck` passou; `npm --prefix web run build` passou com Vite 6.4.5 e geração da PWA (20 entradas no precache); `npm --prefix web audit` retornou zero vulnerabilidades. Nenhum código foi alterado após esses resultados, somente o registro documental. `git diff --check` e revisão dos arquivos destinados ao commit continuam exigidos. O build manteve avisos não bloqueantes sobre chunk acima de 500 kB e `FinanceCreditComposer` importado estática/dinamicamente; não se alterou o particionamento do app nesta entrega.

`dist` e arquivos gerados de TypeScript permanecem ignorados, sem inclusão na entrega. Não foram instaladas dependências, executados testes automatizados, browsers, servidores, emuladores, migrations ou operações de produção. A aprovação técnica não confirma a correção visual no aparelho. Deployment Cloudflare Pages e profiling Android/PWA continuam sem verificação independente.

### Roteiro em dispositivo ainda pendente

1. Em Android Chrome e PWA instalada, abrir/fechar Categorias em Entrada, Saída, crédito pessoal/compartilhado, fixos/recorrência e edição. Repetir com teclado fechado e após focar Valor/título. Verificar foco selecionado, lista completa, scroll, safe area e draft preservado.
2. Abrir Ordenar no preview e Ver todos, testar as quatro ordens e repetir rapidamente. Conferir seleção, datas, valores e ausência de remontagem desnecessária.
3. Abrir Resumo, alternar Tudo/Entradas/Despesas e fechar/reabrir. Confirmar altura fixa, totais corretos, corpo rolável e ausência de mudança de geometria por filtro.
4. Abrir Cartão e Parcelas; selecionar opções, testar quantidade customizada/teclado e confirmar IDs, limites e compra com os fluxos existentes. Não criar registros reais só para testar animação; qualquer save deve ser intencional em ambiente apropriado.
5. Arrastar pela alça durante/depois da entrada: retorno com gesto curto, dismiss com gesto suficiente, cancelamento, toque repetido e abertura de camada filha. Rolar opções não deve arrastar o painel. Testar backdrop, Back/Escape, setas/Tab e foco no pai ao fechar.
6. Verificar claro/escuro/acento customizado, fonte ampliada, paisagem e reduced motion. No desktop, confirmar as mesmas durações/percurso/controles. Conferir formulários, carteira/carrossel, fatura estável, Agenda pelo `+` e datas fora do escopo sem regressão.

### Profiling opcional pelo usuário

Usar um ambiente sem dados pessoais e comparar separadamente Android Chrome, PWA instalada e desktop. Pelo computador, conectar o Android autorizado por USB, habilitar depuração no próprio aparelho e usar a inspeção remota do Chrome (`chrome://inspect/#devices`) para a página/instância correspondente; isso não foi executado pelo agente.

No painel Performance, desativar screenshots para não capturar conteúdo privado, gravar alguns ciclos de abrir/fechar após a tela carregar e repetir com teclado aberto/fechado. Manter condições comparáveis entre gravações e registrar build, modo Chrome/PWA, versão do navegador e orientação. Primeiro comparar sem throttling artificial; não tratar uma simulação desktop como medida do telefone.

Correlacionar frames perdidos com tarefas JavaScript/animation frames na Main, recálculo de estilo/layout e paint/raster/composição. Verificar se o transform usa caminho nativo ou fallback e, se necessário, inspecionar camadas/paint do painel e scrim. Um trace com pouco JS e paint/raster alto aponta investigação diferente de bloqueio no JS; isso é interpretação a confirmar, não diagnóstico já observado. Se o engasgo persistir, registrar qual seletor e se é entrada, saída ou retorno do gesto, junto do estado do teclado. Compartilhar somente evidência sanitizada, sem respostas da API, tokens ou registros financeiros.

Os critérios visuais do pedido permanecem metas de validação, não resultados Android aprovados.
