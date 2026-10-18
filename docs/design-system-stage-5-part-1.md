# Design System — Stage 5, parte 1: overlays compartilhados

Auditoria estática em 17/10/2026, com revisão dos cinco documentos anteriores.
Escopo: inventário, rastreamento dos contratos e ajustes visuais equivalentes.
Não há reescrita do ciclo de vida, migração de consumidores ou validação em runtime.

## Git inicial e preservação

Branch `main`. Alterações anteriores em Button.tsx, LoveDatePicker.tsx,
ProfilePage.tsx, UserProfilePage.tsx, components.css, global.css, pages.css e tokens.css.
Cinco documentos anteriores e TextField.tsx estavam não rastreados. Tudo foi preservado.
O diff contra HEAD acumula etapas anteriores; não é o diff exclusivo desta execução.

## Arquitetura e inventário

Caminhos de componentes/estilos abaixo relativos a `web/src`. Consumidores das bases
herdam seus contratos de foco, teclado, scroll, presença e tema descritos nas seções
seguintes; particularidades ficam no consumidor. As experiências especializadas
foram inspecionadas por dependência/contrato, sem modificar suas implementações.

| Tipo / implementação e estilos | Consumidores e estado | Portal / ciclo / interação |
| --- | --- | --- |
| `components/common/Modal.tsx`; `.modal-*` em styles/components.css | Perfil, Agenda, HomeAgendaSmartCards, Metas, ConquestPhotoEditor, editor inline de cor e confirmações financeiras; isOpen controlado pelo pai | Portal em body; AnimatePresence interno; fade/scale, backdrop e useDialogFocus compartilhados |
| `components/common/BottomSheet.tsx`; `.bottom-sheet-*` em components.css e classes de domínio em pages.css/CSS financeiro | Menus de Memórias, seletores, Perfil, datas, fotos e Finanças; isOpen controlado pelo pai | Portal em body; AnimatePresence e presets distintos; header fixo opcional; sem drag-to-dismiss na base |
| Confirmações / alertas | ProfilePage (sair), AgendaPage (excluir), MonthlyGoalPage, FinanceDeleteSheet/FinanceFixedDeleteSheet e outros fluxos | Reutilizam Modal/BottomSheet com títulos, mensagens e busy locais. Não há necessidade de converter automaticamente confirmações para alertdialog; alertas inline com role=alert não são overlays |
| `components/common/LoveColorPicker.tsx`; classes love-color-* | Perfil, conteúdo e Finanças; isOpen/isEditorOpen, apresentação inline ou sheet | Inline tem painel local com inert quando fechado e Modal para editor (backdrop 1850); apresentação sheet troca picker/editor dentro do mesmo BottomSheet. Não é sempre uma pilha de dois portais |
| `features/finance/FinanceCreditSheet.tsx`, FinanceCategorySheet, FinanceTransactionOptionsSheet e outros seletores; financeCredit.css/pages.css | Formulários, calendário e detalhes financeiros; props de estado/busy e decisões do domínio | FinanceCreditSheet especializa BottomSheet com header, motion e viewport. Não substituir por um Modal genérico |
| `features/agenda/EventComposerModal.tsx` / EventDateTimePicker; classes event-composer/event-date-time-sheet | Modal do editor e BottomSheet de data/hora como irmãos; picker local | Camadas aninhadas por portal: Modal light-blur 1350, sheet base 1400. Fechamento do editor considera isSaving/picker; regras de Agenda intactas |
| `features/agenda/AgendaShell.tsx`; classes agenda-filter | Estado isFilterOpen; painel de filtro contextual | Painel local, sem portal; foco inicial no filtro ativo por frame e fechamento externo por pointerdown. Não presumir contrato de diálogo modal/scroll lock |
| `features/monthlyGoals/MonthlyGoalPage.tsx`, FloatingDatePicker; monthly-goal-date-popover-* | Popover de conclusão, estado do consumidor | Portal posicionado junto ao trigger; resize/scroll, Escape e backdrop próprios. Não usa a base de foco modal por si só |
| Perfil: PartnerProfileSheet, AvatarZoomSheet, CoverAdjustSheet e editor de UserProfilePage; classes de Perfil em pages.css | Estados locais; CoverAdjustSheet mantém preview até onExited; editor bloqueia fechamento conforme salvamento | Reutilizam BottomSheet, presets profile, classes/safe area e, no ajuste de capa, gestos próprios. Não modificar esses gestos |
| QuickCreateSheet em `features/create/CreateTogetherPage.tsx`; quick-create-* | AppShell mantém isOpen/isClosing/covered e coordena entrega para outro fluxo | Portal com saída CSS, animationend/fallback, trava de repetição e foco mantido até término; nativeBack=false no hook. Diferente do preset quick-create de BottomSheet |
| PhotoViewer, MemoryPhotoViewer e GalleryPhotoViewer; estilos viewer em components.css/pages.css | Seleção, presença e limpeza próprias; menus usam BottomSheet | Portais, gestos e foco especializados. Os viewers de Memórias/Galeria mantêm o dono de foco em componente de conteúdo com useDialogFocus(..., true, ..., false), conservado pela presença; menu da Galeria fecha antes de navegar via onExitComplete |
| MemoryShareStudio; memory-share-* | shareItem e estados de operação/apresentação | Portal/AnimatePresence/useDialogFocus próprios. Saída, exportação e ações permanecem especializadas |
| Publicação de memória, sorteio/salvamento de conquista; memory-publishing/monthly-goal/conquest-* | Estágios de operação e sucesso; não são diálogos de confirmação intercambiáveis | Apresentações fullscreen em portal, com role=dialog/aria-modal e regras de fluxo próprias; não assumir que herdam o hook compartilhado em toda apresentação |
| LoveLoadingExperience, PwaUpdateProvider; love-loading.css | Bootstrap/prontidão e aplicação de atualização | Experiência premium própria; update usa portal e foco com fechamento desabilitado e nativeBack=false. Intactos |
| AppRouter/CreationRouteOverlay/ProfileFeedPage; classes route-layer | Localização de fundo, leaving/covered e fechamento de rota | Camadas de página com role=main, useRouteLayerFocus e histórico existente; não tratar como Modal. Cobertura usa inert/aria-hidden em camadas específicas |

## API do Modal — já existente e preservada

Obrigatórias: isOpen, onClose e title. Opcionais: onExitComplete,
description, footer, overlay, size (sm/md/lg), backdropVariant
(default/light-blur/strong-blur), motionPreset (default/fast), resetScrollOnOpen,
className e backdropClassName. children vem de PropsWithChildren e é opcional no tipo;
a composição de conteúdo permanece responsabilidade do consumidor.

- Controle externo: solicitar onClose não muda isOpen internamente.
- Portal em document.body e AnimatePresence interno ao wrapper. Se o pai mantém o
  wrapper montado e passa isOpen=false, a presença conserva a árvore visual de saída.
- Backdrop normal: opacity 0→1→0 em 200 ms; fast 100 ms. Painel normal scale .97→1→.98
  em 200 ms/easeOut; fast usa 130 ms, escala e deslocamento vertical sutis.
- useReducedMotion retira a entrada animada e usa duração zero; mantém estado final,
  callbacks e a responsabilidade do pai pelo fechamento.
- title e description têm IDs por useId ligados a aria-labelledby/aria-describedby;
  painel role=dialog, aria-modal=true e tabIndex=-1.
- overlay local não cria outro diálogo global: header/body/footer recebem inert,
  ficam visualmente atenuados e sem pointer-events; o conteúdo local recebe foco
  no primeiro botão habilitado, e o launcher é restaurado se o Modal continua aberto.
- resetScrollOnOpen zera scrollTop quando solicitado; não cria política global de scroll.

## API do BottomSheet — já existente e preservada

isOpen, onClose e ariaLabel obrigatórios. children via PropsWithChildren; opcionais:
className, backdropClassName, motionPreset, onExitComplete, style e header.
Presets: default/profile/quick-create/finance/credit/finance-summary.

- Mesmo controle externo, portal, presença e hook de foco do Modal.
- Painel role=dialog, aria-modal=true, aria-label=ariaLabel e tabIndex=-1.
- Entrada/saída default 260/240 ms; perfil 360/400 ms; crédito 260/240 ms;
  entrada financeira iOS 300 ms em condições já existentes. Curvas e opacidades
  continuam distintas por preset; no crédito o backdrop sai para opacity .96.
- Não há drag, handler de toque, limiar de gesto ou swipe-to-dismiss na base. Handles
  visuais em consumidores não devem ser documentados como mecanismo de arrastar.
- CSS base: largura até 560 px, max-height calc(100dvh - 40px), scroll vertical,
  cantos superiores de 28 px e shadow-modal. Não fornece uma superfície universal;
  fundos/padding de domínio vêm de classes específicas e herança.
- Com header, usa estrutura flex com .bottom-sheet__header e corpo rolável separado,
  overscroll-behavior:contain e scroll-padding-block. Footers continuam do consumidor.

## Contrato rastreado de abertura e fechamento

1. O pai define isOpen=true. O portal renderiza backdrop/painel e começa a entrada.
2. useDialogFocus registra o painel, captura o elemento ativo, bloqueia overflow
   se for o primeiro diálogo, registra histórico quando aplicável e agenda foco por RAF.
3. Clique no botão, Escape, backdrop ou voltar chama o callback atual de fechamento.
   O consumidor pode recusar a solicitação (busy), fechar um seletor interno ou
   atualizar isOpen. Não há uma trava universal de fechamento na base.
4. Com isOpen=false, AnimatePresence inicia saída e conserva nós visuais enquanto
   possível. O hook de foco faz cleanup por dependência de isOpen; esse cleanup
   não aguarda onExitComplete. Não se afirma uma ordem temporal fixa entre todos os
   callbacks/efeitos de animação além dessa ausência de coordenação explícita.
5. Cleanup libera entrada de histórico, cancela RAF, remove listeners e retira o
   painel da lista. Se for o último, restaura o overflow capturado. Se era superior,
   tenta restaurar o launcher válido ou focar o diálogo remanescente.
6. onExitComplete é o callback da presença para o consumidor; não é um mecanismo
   atual de retenção do hook. Desmontar o wrapper inteiro pode cortar a saída interna
   e o pai não deve depender desse callback como garantia de cleanup de negócio.

Não foram adicionados timers, estados de transição ou handlers. Conteúdo/footer
dependentes de objeto que o pai zera ao fechar devem ser revistos por consumidor;
presença do painel e retenção dos dados não são o mesmo contrato.

## Foco, teclado, histórico e aninhamento

- O hook usa uma lista de painéis ativos, não um provider novo. Para escolher o
  superior, percorre z-index computado dos ancestrais; em empate, prevalece o último
  registrado. Isso não modela todos os casos possíveis de stacking contexts.
- Foco inicial: data-dialog-initial-focus, senão primeiro controle visível/habilitado,
  senão painel. Exclui controles sob inert/hidden/aria-hidden e sem área renderizada.
- Tab/Shift+Tab são contidos no superior; focusin externo é redirecionado. Escape
  respeita defaultPrevented e chama onClose somente no superior, interrompendo o evento.
- Backdrop usa mousedown com target===currentTarget, não um listener global de click.
  Cliques dentro do painel não fecham. Não há uma opção pública nova de dismiss policy.
- nativeDialogHistory intercepta popstate, restaura a entrada da rota e solicita
  fechamento. Em entrada direta pode criar um passo da mesma URL para a pilha;
  entradas de diálogos aninhados e restaurações pendentes têm tratamento próprio.
- releaseHistory pode aguardar travessia/restauração do histórico; remover o diálogo
  visual não implica que hasDialogHistory seja imediatamente false.
- Foco/scroll são compartilhados entre diálogos ativos: fechar um inferior não deve
  roubar foco do superior; ao sair do superior, o launcher precisa pertencer ao
  diálogo remanescente ou o hook foca esse diálogo.
- Modal light-blur 1350, BottomSheet 1400, Modal strong-blur 1450, opções da Galeria
  1600 e editor de cor 1850 são exemplos reais. A ordem não depende apenas de quem
  abriu por último, e não foi normalizada para uma escala genérica nesta parte.

### Casos concretos rastreados

- Agenda: EventComposerModal encaminha onClose para no-op durante salvamento ou
  para fechar picker; o sheet de data/hora fica acima do Modal light-blur. Não mover
  essa responsabilidade para a base nem mudar recorrência/validação.
- Cor: no modo sheet, editor e paleta trocam dentro do mesmo sheet. No modo inline,
  o editor usa Modal com camada elevada. Não criar uma pilha duplicada em todos os casos.
- Perfil: CoverAdjustSheet recebe onExited para limpar arquivo após saída, enquanto
  o editor do perfil permanece no fluxo. Não limpar previews genericamente na base.
- Galeria: menu usa BottomSheet e onExitComplete antes de onGoToMemory; conteúdo
  do viewer mantém foco pela presença. Não generalizar seu hook para isOpen sem revisão.
- Finanças: FinanceFixedOptionsSheet usa Modal fast; FinancePage guarda uma ação
  pendente, fecha opções e só prossegue em onExitComplete, aguardando hasDialogHistory
  se necessário. A ordem de liberação de histórico faz parte desse handoff real.
- QuickCreateSheet já mantém isOpen durante isClosing, bloqueia repetição, desabilita
  ações e conserva foco/scroll até terminar ou ser coberto. É um contrato próprio.

## Conclusão sobre a preocupação de lifecycle

**Confirmado no código:** as bases relacionam foco/scroll/histórico a isOpen e a saída
visual à presença. Não há coordenação explícita entre os dois términos; uma árvore
em saída pode permanecer renderizada após deixar de ser dona de foco/scroll.

**Não confirmado nesta execução:** perda de foco observada, ação disparada duas vezes,
scroll indevido, anúncio incorreto de leitor de tela ou navegação errada em runtime.
O markup pode continuar declarando aria-modal durante a saída, mas não foi validado
como cada navegador/leitor lida com esse intervalo. Não declarar todo fechamento defeituoso.

**Decisão:** não alterar o lifecycle nesta parte. Prolongar o hook por um booleano
até onExitComplete mudaria o momento de releaseHistory, escolha do diálogo superior,
restauração, reopen e handoffs que já esperam histórico. Alterar o hook global também
afetaria viewers, QuickCreateSheet e update. Não é uma correção isolada de uma linha
com segurança demonstrada sob a restrição de não executar validação.

Part 2 deve definir separadamente solicitação de fechamento, presença visual e
propriedade de interação/histórico. A decisão exige revisar consumidores aninhados,
incluindo busy, abertura durante saída, desmontagem forçada e reduced motion.

## Scroll, teclado móvel, safe areas e acessibilidade

- A lista compartilhada mantém body overflow=hidden até o último painel ativo sair;
  restaura o valor anterior em vez de impor overflow:auto. Não guarda/restaura toda
  posição de rolagem da página nem cria mecanismo específico novo de iOS.
- Modal backdrop tem overflow e padding máximo entre valores existentes e safe areas;
  painel usa dvh. Sheet base considera safe-area superior no backdrop. Padding
  inferior/lateral, viewport de teclado e footer vêm de especializações.
- financeSheetViewport observa visualViewport/resize/foco, calcula maxHeight/margem
  e reposiciona scroll para o campo ativo. Não transportar isso para toda a aplicação.
- A base contém foco por teclado, mas não aplica inert ou aria-hidden global a todos
  os irmãos do portal. aria-modal não é um mecanismo DOM universal de bloqueio;
  backdrop cobre ponteiro, e camadas/overlays locais usam inert em casos específicos.
  Navegação por leitor de tela no fundo precisa de confirmação por plataforma.
- Não há role=alertdialog novo, trap duplicado ou atributo conflitante acrescentado.
  Títulos/descrições do Modal e ariaLabel do sheet continuam sendo os nomes acessíveis.
- useReducedMotion mantém entrada/saída instantâneas e estado final; a política CSS
  global existente continua ativa. Não desabilitar fechamento nem perder callbacks
  por supor que duração zero equivale a desmontagem forçada.

## Padrões visuais e implementação efetiva

Mudanças limitadas a `components/common/Modal.tsx`, `styles/components.css` e este documento:

- O X decorativo do botão de fechar do Modal recebeu aria-hidden=true. O botão
  mantém aria-label=Fechar, tamanho, type, posição, foco e handler.
- Tokens existentes em estilos compartilhados: --space-8/16/18/24,
  --border-width-thin, --font-size-section, --font-size-caption,
  --line-height-caption e --radius-xl.
- Padding lateral de backdrop continua max(16px, safe area); header/body/footer
  mantêm os mesmos gaps/paddings; título 1.18rem, descrição .7rem/1.55, bordas 1px;
  cantos superiores do sheet continuam 28px.
- Permanecem literais dimensões/raios sem token apropriado, como raio 26px do Modal
  e padding 22px. Não vincular medidas de overlay a tokens de controles/formulário
  só por coincidência numérica.
- Superfícies, border-glass, backdrop, blur e shadow-modal já usam a arquitetura
  semântica existente. Nenhum token, paleta, preset, z-index, animação ou API novo.

Nenhum consumidor migrado. BottomSheet.tsx, useDialogFocus.ts, nativeDialogHistory.ts,
viewers, boot, PWA, Share Studio, editores financeiros/Agenda e notificações intactos.
Sem mudança de gesto, scroll lock, foco, histórico, handlers, timers ou event order.

## Verificações e limites

Verificações executadas:

- `git status --short`, `git branch --show-current`, `Get-Content` e `rg`: estado
  inicial, documentação, componentes, CSS, consumidores e encadeamentos de fechamento.
- `git diff -- ...`: revisão de escopo. A busca não encontrou alertdialog em web/src;
  não foi criada uma nova variante com essa semântica nesta execução.
- Captura inicial e comparação textual: removendo somente aria-hidden do X,
  Modal.tsx volta ao conteúdo inicial, desconsiderando finais de linha. Nenhuma
  mudança em API, estado, efeito, evento, presença ou ordem de callbacks.
- Expansão textual dos tokens substituídos em components.css resulta em CSS idêntico
  ao inicial, desconsiderando finais de linha. Não é validação por motor CSS/DOM.
- Hashes SHA-256 (`Get-FileHash`) de todos os fontes de web/src e documentos anteriores:
  somente Modal.tsx e components.css mudaram. BottomSheet, hooks de foco/histórico,
  tokens, consumidores e todos os arquivos das etapas anteriores preservados.
- `git diff --check`: saída 0, sem erros de whitespace; somente avisos Git de
  normalização LF/CRLF em arquivos já modificados. Documento novo sem whitespace
  ao fim das linhas.

Essas verificações são inspeções estáticas; não executam a infraestrutura de overlays.
Sem build, typecheck, testes, servidor, browser ou emulador; sem validação visual,
de foco em runtime, leitor de tela, teclado móvel ou performance.

Quando autorizado: `npm --prefix web run typecheck`, `npm --prefix web run build` e
validação de abertura/saída, busy, Escape, clique no backdrop/interior, voltar do
sistema, Tab/Shift+Tab, overlays aninhados, reabertura durante saída, desmontagem do
pai, reduced motion, teclado Android/iOS, safe areas e rolagem. São recomendações,
não comandos executados nesta parte.

## Escopo recomendado para Stage 5, parte 2

1. Validar os contratos atuais nos casos concretos acima e classificar problemas
   observados; não usar a lacuna temporal como prova automática de falha de usuário.
2. Definir dono de foco/scroll e dono da entrada de histórico durante saída e handoff;
   revisar nativeDialogHistory e consumidores que aguardam hasDialogHistory.
3. Se necessário, implementar coordenação localizada por presença, usando término
   de animação existente e sem timers artificiais, com plano de reopen/unmount.
4. Revisar interação com fundo e overlays inferiores antes de qualquer política
   global de inert ou alteração de stacking. Validar nomes e foco por leitor de tela.
5. Migrar apenas um caso pequeno após validar paridade; manter experiências
   especializadas e temas. Nenhuma dessas mudanças foi implementada nesta parte.

Backend, Supabase, banco, autenticação, regras financeiras, Agenda/recorrência,
lembretes, PWA/SW, notificações, navegação, swipe/pinch e `/frontend` preservados.
Sem dependências novas, commit, push, deploy ou migração de banco.
