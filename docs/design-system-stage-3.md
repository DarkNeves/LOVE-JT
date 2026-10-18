# Design System — Stage 3: auditoria e fundação de motion

Inspeção estática em 17/10/2026, após leitura dos três documentos anteriores de
Design System. Escopo concluído: inventário, extensão pontual dos tokens CSS e
adoção nos indicadores compartilhados. Não é uma reescrita das animações do app.

## Estado inicial

Branch `main`. Alterações anteriores em Button.tsx, ProfilePage.tsx,
UserProfilePage.tsx, components.css e tokens.css; documentos das fases 1 e 2 e
TextField.tsx ainda não rastreados. Todo esse trabalho foi preservado.
O diff contra HEAD acumula as etapas anteriores; não atribuir todo ele ao Stage 3.

## Arquitetura encontrada — já existente

- `web/src/styles/tokens.css`: propriedades CSS, importadas antes dos demais estilos.
- `styles/global.css`: transições de aparência de 150 ms/ease, classe .spin,
  keyframe spin e política CSS global de reduced motion.
- `styles/components.css` e `styles/pages.css`: feedback de controles, shimmer,
  painéis, galerias, publicação, ambientações e camadas de rota; CSS financeiro
  adicional fica junto de `features/finance`.
- Framer Motion já instalado: motion, AnimatePresence e useReducedMotion em
  componentes compartilhados e de domínio. Valores de duration em segundos e
  curvas por nome ou tupla numérica; não são leituras dos tokens CSS.
- `components/motion/LoveMotion.tsx`: PageTransition e TapCard já reutilizáveis.
- Há animações imperativas com requestAnimationFrame, transitionend, animationend,
  timers de fallback e regras específicas de dispositivo em navegação e mídia.
  Esses mecanismos também controlam ciclo de vida, histórico ou promoção de imagem;
  seus números não devem ser tratados como simples durações decorativas globais.

### Inventário de implementações inspecionadas

Caminhos desta tabela relativos a `web/src`.

| Área | Evidência e comportamento existente | Tratamento nesta execução |
| --- | --- | --- |
| Botões/campos | `.button`, `.icon-button`, `.field` em components.css já usam 160 ms/ease via tokens; botão pressiona scale(.98), icon button scale(.96), sem mudança de layout | Mantidos, sem nova migração |
| Páginas/cards | `components/motion/LoveMotion.tsx`: PageTransition usa 160/180/280 ms conforme rota/contexto, easeOut ou curvas [.22,1,.36,1] e [.4,0,.2,1]; TapCard usa scale(.988), hover y=-1 e 160 ms. `features/home/HomeSection.tsx` usa layout=position e 300 ms | Oficializados como bases existentes; código intacto |
| Modal | `components/common/Modal.tsx`: AnimatePresence, portal, fade de backdrop 200 ms ou 100 ms fast; painel scale .97→1→.98 em 200 ms/easeOut; fast usa 130 ms, scale/y sutis | Somente auditado; Stage 5 |
| Sheet/dialog | `components/common/BottomSheet.tsx`: default painel entra em 260 ms e sai em 240 ms; perfil 360/400 ms; iOS financeiro entra em 300 ms; crédito 260/240 ms; quick-create de base sai em 210 ms. Curvas e opacidades variam por preset | Presets preservados; Stage 5 |
| Ações rápidas | `features/create/CreateTogetherPage.tsx` e AppShell: QuickCreateSheet mantém isClosing, bloqueia repetição, desabilita ações e finaliza via animationend/fallback; é diferente do preset quick-create da base BottomSheet | Somente auditado, sem unificar as duas implementações |
| Popovers/menus | LoveColorPicker usa painel CSS com grid-template-rows, opacity e translate, com tempos 140/180 ms e seta 170 ms; painel fechado usa inert. Menus de Memórias e Finanças reutilizam sheets | Somente auditados; evitar trocar layout ou desmontagem |
| Toast/estado | `features/finance/FinanceToast.tsx`: portal, AnimatePresence, opacity e y=-6 com 160 ms; `FinanceMonthFilterPanel.tsx` usa fade de 160 ms. `FinanceConditionalFields.tsx` mede altura com ResizeObserver, preserva foco e usa presença com inert | Mantidos; não extrair um controlador genérico de estado |
| Loading simples | `.spin` em global.css roda 360 graus em .85s/linear. Consumidores: Button, LoadingState e refresh em Home, Agenda e Memórias | Duração extraída para token; JSX e keyframe intactos |
| Skeleton compartilhado | `ContentSkeleton.tsx` e `.skeleton-panel::after`: translateX(-100%→100%), 1.35s/ease-in-out; Memórias sobrescreve duration para 2s; reduced motion remove o pseudo-elemento | Duração base extraída para token; override e redução intactos |
| Loading de domínio | Skeletons financeiros têm pulse de 1s/1.2s; páginas têm outras ambientações, publicação e conquistas | Sem alterações; valores diferentes não provam inconsistência |
| Boot/PWA | `LoveLoadingExperience.tsx`, `styles/love-loading.css`, AppRouter e providers PWA coordenam apresentação, prontidão, saída e atualização; fade principal de loading 480 ms e regras reduced/slow próprias | Intactos, sem tokenizar timers nem mudar a experiência premium |
| Rotas | AppRouter, CreationRouteOverlay e useAnimatedRouteBack coordenam leaving/isClosing, callbacks, animationend e fallbacks (como 340/360/440 ms) antes de navegar/desmontar | Somente auditados; não mudar arquitetura ou tempos |
| Swipe e pinch | AppShell, RelationshipCardsCarousel, useGallerySwipe, useMemoryViewerGestures, PhotoViewer, ProfileFeedPinchZoom e nativePinchGuard: frames, timers e transformações próprias. PhotoViewer tem crossfade/promoção de imagem de 120 ms | Intactos; sem consolidação de constantes de gesto ou proteção de pinch |
| Compartilhamento | MemoryShareStudio usa AnimatePresence; backdrop 220 ms/easeOut e painel 260 ms/curva [.22,1,.36,1], além de preparação/exportação próprias | Intacto, inclusive fluxo de saída |

## Tokens encontrados — já existentes

| Token | Valor | Uso antes desta execução |
| --- | --- | --- |
| `--motion-duration-short` | 120ms | Referência da fase 1, sem consumidor por var encontrado |
| `--motion-duration-standard` | 160ms | Button, icon buttons e campos compartilhados |
| `--motion-duration-long` | 260ms | Referência da fase 1, sem consumidor por var encontrado |
| `--motion-ease-standard` | ease | Mesmos controles compartilhados |
| `--motion-ease-out` | ease-out | Referência da fase 1, sem consumidor por var encontrado |
| `--motion-ease-emphasized` | cubic-bezier(.22,1,.36,1) | Referência da fase 1, sem consumidor por var encontrado |

Nenhum desses tokens foi renomeado, removido ou alterado. Não se trocou 150/180/200 ms
por 160 ms, nem se forçou painel a 300–340 ms. Entrance/exit não têm uma única curva
equivalente em todos os presets; não foram criados tokens novos sem adoção real.

## Repetições e diferenças identificadas — documentadas

- A curva [.22,1,.36,1] aparece em CSS, PageTransition, sheets, HomeSection e
  Share Studio. Há também curvas de entrada/saída, Android/iOS e abas diferentes.
- Fade, scale sutil e translateY aparecem em Modal, páginas, toast, rotas e painéis,
  mas com distâncias, opacidades, durações e donos de desmontagem diferentes.
- Há literais recorrentes de 150/160/180 ms e ease/ease-out. Igualdade numérica não
  implica que duração de gesto, timeout de segurança e fade possam ser um token só.
- Shimmer e pulse coexistem em esqueletos compartilhados e financeiros. A variante
  de Memórias já possui uma duração intencionalmente diferente.
- As duplicações não justificam nesta execução uma camada JS nova, leitura de CSS
  via getComputedStyle para Framer, context global, helpers novos de presença ou
  componentes genéricos Fade/Scale/Slide sem consumidores concretos.

## Padrões oficiais selecionados

| Padrão | Base a reutilizar | Situação |
| --- | --- | --- |
| Fade de conteúdo/overlay | PageTransition, Modal/BottomSheet e FinanceToast nos seus escopos atuais | Existente e documentado; sem API genérica nova |
| Scale sutil | TapCard e presets atuais do Modal | Existente; não aplicar indiscriminadamente em listas |
| Entrada/saída vertical | PageTransition e presets do BottomSheet, mantendo callbacks e contexto | Existente; comportamento de overlay fica para Stage 5 |
| Feedback de botão | Classes .button/.icon-button com tokens standard/ease-standard | Já consolidado nas etapas anteriores |
| Backdrop | Implementação atual de cada overlay, com AnimatePresence ou saída CSS coordenada | Documentado; não unificado |
| Indicadores de loading | .spin e .skeleton-panel, sem mudança de keyframes, easing ou repetição | Tokenização implementada nesta execução |
| Redução de motion | Media query global existente e useReducedMotion/matchMedia dos donos JS | Valor CSS mínimo centralizado; sem novo sistema de preferência |

## Consolidação implementada

Somente três tokens novos em `web/src/styles/tokens.css`, todos consumidos:

- `--motion-duration-spin: 0.85s`: classe .spin em global.css; mesma rotação e linear.
- `--motion-duration-shimmer: 1.35s`: pseudo-elemento do skeleton compartilhado em
  components.css; mesmo ease-in-out, repetição infinita, transform e pointer-events.
- `--motion-duration-reduced: 0.01ms`: animation-duration e transition-duration da
  media query global existente; mesmas condições, seletores e !important.

Unidades e literais originais foram preservados. Esses tempos de loading não são
durações de entrada/saída de painel. O valor reduced não é usado para substituir
timers JS: CSS usa uma duração mínima, enquanto os hooks Framer normalmente usam 0.
Não se redefine toda a escala de tokens para zero em uma media query.

Não houve alteração em componentes React, mount/unmount, keyframes, atributos,
handlers, callbacks, APIs, timers, providers ou regras de domínio. Nenhuma transição
de tema, blur, z-index ou dimensão foi alterada. A duração de 2s do skeleton de
Memórias continua sendo um override posterior, não foi absorvida pela duração base.

## Abertura, fechamento e pontos para Stage 5

- Modal e BottomSheet possuem portal e AnimatePresence internos. A presença conserva
  a árvore em saída enquanto a instância do wrapper permanece montada; desmontar
  o wrapper pelo pai ou limpar seus dados cedo pode impedir saída/conteúdo completos.
  Essa garantia depende do consumidor e não foi generalizada nesta etapa.
- Backdrop fecha por mousedown apenas se target===currentTarget. As bases não
  adicionam trava global de onClose durante a saída; guardas de busy/closing variam
  por consumidor. No crédito, opacity .96 na saída do backdrop/painel é intencional
  no código atual, não um fade genérico para zero.
- `useDialogFocus.ts` faz foco inicial, Tab/Shift+Tab, Escape, restauração, scroll lock,
  escolha do diálogo superior por z-index e integração com nativeDialogHistory.
  Esse hook acompanha isOpen, não o término da animação de presença. Portanto, no
  fechamento da base, sua limpeza pode ocorrer enquanto o portal ainda está saindo.
  É um ponto de revisão de lifecycle/foco/scroll para Stage 5, sem defeito de runtime
  demonstrado nesta execução e sem correção ampla introduzida.
- Modal/BottomSheet não definem uma política geral nova de pointer-events/inert na
  saída. QuickCreateSheet já mantém foco/scroll até terminar, bloqueia repetição e
  desabilita ações. Preservar essas diferenças até auditar todos os consumidores.
- Camadas de rota adiam navegação usando callbacks/eventos e fallbacks; o voltar
  nativo é coordenado com histórico existente, incluindo entrada direta e diálogos
  aninhados. Não reduzir uma duração CSS sem revisar esse contrato de término.
- Safe areas e viewport usam env(safe-area-inset-*), dvh, limites/scroll do painel
  e utilitário financeiro de teclado. Nenhuma dessas regras foi alterada.

Não foi demonstrado um problema grave que exigisse interromper a consolidação dos
indicadores CSS. A auditoria não valida automaticamente reabertura rápida, foco em
saída, backdrops aninhados ou desmontagem por todos os consumidores.

## Reduced motion — suporte existente preservado

- global.css: prefers-reduced-motion:reduce mantém scroll-behavior:auto,
  animation-duration mínima, uma iteração e transition-duration mínima com !important.
- components.css: skeleton sem shimmer; color picker e assentamento de swipe sem
  transição; fotos e publicação têm regras específicas de redução.
- love-loading.css: reduced motion/update:slow desativam ambientações; existem regras
  locais de fade, subordinadas à cascata global. Não alterá-las isoladamente.
- Framer: useReducedMotion é lido pelos donos de Modal, BottomSheet, PageTransition,
  TapCard, HomeSection, FinanceToast, painéis e Share Studio. O CSS global não
  substitui esses hooks, pois não controla toda interpolação JS.
- Gestos/visualizadores consultam matchMedia em fluxos específicos; navegação e
  interação essenciais continuam existindo quando a animação é reduzida.

Não foi criado segundo listener/provider de acessibilidade. Não se afirma cobertura
perfeita de todas as animações ou atualização dinâmica da preferência em cada hook
imperativo; isso requer inspeção individual e validação posterior.

## Desempenho e limites

Mudanças apenas declarativas: sem novo JS, efeito, render, frame, timer ou medição.
Spin anima transform; shimmer move o pseudo-elemento por transform. Não foi adicionado
will-change, promoção permanente de camadas, blur, animação de layout ou efeito em lista.
O custo esperado permanece o anterior; não houve profiling em Android ou outro dispositivo.

Há custos preexistentes que precisam de cuidado em migrações futuras: painéis com blur,
HomeSection com layout animation, FinanceConditionalFields com medição/altura,
grid-template-rows no color picker e várias ambientações contínuas. A existência
desses padrões não prova gargalo e não autoriza removê-los sem validação.

## Verificação e próximos passos

Verificações executadas:

- `git status --short` e `git branch --show-current`: registro do estado inicial.
- `Get-Content`/`rg`: documentos anteriores, arquitetura, tokens e consumidores;
  contagem textual de durações literais para localizar repetições, sem executar JS/CSS.
- `git diff -- ...` e `git diff --stat`: revisão das mudanças; o stat inclui fases anteriores.
- Captura em memória dos três estilos antes da edição e comparação textual:
  expandir somente os três tokens novos reproduz exatamente global.css e
  components.css iniciais, desconsiderando finais de linha. Remover somente as três
  declarações adicionadas reproduz tokens.css inicial. Valores anteriores preservados.
- Todos os três tokens novos possuem consumidores por var nos estilos carregados.
- Hashes SHA-256 (`Get-FileHash`) de todos os fontes de web/src e documentos anteriores:
  somente tokens.css, global.css e components.css mudaram. Componentes React,
  fontes de gesto/overlay/PWA e alterações das etapas anteriores permanecem intactos.
- `git diff --check`: saída 0, sem erros de whitespace. Apenas avisos Git de
  normalização LF/CRLF em arquivos já modificados. Documento novo também sem
  whitespace ao fim das linhas.

Essas comparações são inspeções estáticas, sem motor de renderização ou testes.
Builds, typechecks, testes, servidores, browsers e emuladores não foram executados.
Sem confirmação visual, de runtime, de acessibilidade por dispositivo ou de performance.

Quando autorizado: `npm --prefix web run typecheck`, `npm --prefix web run build` e
checagem visual de spinner/skeleton, skeleton de Memórias a 2s, loading premium,
mudança de preferência de motion e estados finais visíveis. Os comandos acima são
recomendações; não foram executados nesta etapa.

Pendências do Stage 3: adoção mais ampla de tokens e eventual compartilhamento
CSS/Framer devem depender de consumidores reais, validação de paridade e revisão
dos callbacks/timers. Não se declara que todas as animações foram padronizadas.

Stage 4: partir do LoveDatePicker existente, comparar calendários especializados,
preservar min/max, seleção, fuso e teclado. Stage 5: auditar presença do wrapper e
conteúdo, término de saída, foco/scroll, cliques repetidos, pointer-events, overlays
aninhados, safe area, teclado móvel e voltar do sistema antes de unificar presets.
Essas recomendações não foram implementadas aqui.

Backend, banco, autenticação, permissões, regras financeiras, notificações, PWA/SW,
navegação, gestos, visualizadores, Share Studio e `/frontend` intactos. Sem instalação,
commit, push, deploy ou migração de banco.
