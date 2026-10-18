# Design System — fase 1 (auditoria e tokens)

Auditoria estática do checkout em 17/10/2026. Estado inicial: branch `main`,
árvore de trabalho limpa. Escopo: Stage 0 e Stage 1; sem executar servidor,
build, testes ou navegador. Este documento registra a base para as próximas etapas.

## Stage 0 — arquitetura confirmada

- Aplicação ativa: `web/src`, React 19, TypeScript estrito, Vite 6 e React Router 7.
  `web/tsconfig.app.json` usa resolução Bundler, `noEmit` e verificações de símbolos
  não usados. `web/vite.config.ts` configura React, PWA/Workbox e identificação de
  versão/build. Nenhuma dessas configurações precisa mudar para criar tokens CSS.
- `web/src/main.tsx` importa, nesta ordem, `tokens.css`, `global.css`,
  `components.css`, `pages.css` e `love-loading.css`. Há CSS de domínio em
  `web/src/features/finance`. Não há biblioteca de componentes nem CSS-in-JS
  nas dependências de `web/package.json`.
- Organização: `components/common`, `components/motion`, `components/navigation`,
  `features`, `layouts`, `router`, `theme`, `services`, `utils` e `types`.
- Bibliotecas disponíveis: `framer-motion` 11, `lucide-react`, React Router,
  Supabase JS e `@lottiefiles/dotlottie-react`; PWA via `vite-plugin-pwa`.
  Não é necessário instalar dependências.
- `App.tsx` monta `BrowserRouter`, `LoveThemeProvider` e os providers existentes
  de PWA, autenticação, serviços e bootstrap. `AppRouter.tsx` mantém rotas e
  camadas com localização de fundo; `AppShell.tsx` controla abas, swipe e
  arbitragem de gestos. Isso fica fora da implementação desta fase.
- `utils/date.ts`, `utils/colorContrast.ts`, `utils/radioKeyboard.ts`,
  `components/common/useDialogFocus.ts` e os hooks de mídia já concentram
  comportamentos reutilizáveis. Não duplicar esses utilitários no Design System.
- O README da raiz contém referências legadas a Clerk/React Native. A arquitetura
  acima foi verificada no código de `web`, sem usar `/frontend` como referência ativa.

## Tema e contrato de compatibilidade

`web/src/theme/LoveThemeProvider.tsx` é a fonte do estado de aparência. Expõe
`useLoveTheme`, resolve `light`, `dark` e `system` (com listener de `matchMedia`),
deriva seis cores de acento e aplica propriedades inline no elemento raiz:
`--color-primary`, `--color-primary-pressed`, `--color-primary-soft`,
`--color-primary-muted`, `--color-primary-border`, `--color-on-primary`,
`--app-background-color` e `--app-background-foreground`.

Os nove presets são wine, pink, purple, blue, green, coral, lavender, red e
deep-blue; a cor customizada passa pela derivação e ajuste de contraste existentes.
O provider também define `data-appearance` e `data-dark-background`.
`styles/tokens.css` fornece os padrões e as variantes escuras dark, black e gray,
com superfícies neutras já existentes. O fundo personalizado do app é independente
das superfícies: não substituir `--app-background-color` por `--background`.

As preferências usam localStorage (`love-jt/*-v1`), cache por usuário e
`AppearanceAccountSync.tsx`, que hidrata/sincroniza o perfil com debounce de 350 ms
e repetição ao reconectar. Não alterar chaves, persistência, presets ou derivação.

Mapa semântico já disponível (reutilizar os nomes, sem uma segunda paleta):

| Papel | Tokens existentes |
| --- | --- |
| Acento, ativo e selecionado | `--color-primary`, `--color-primary-pressed`, `--color-primary-soft`, `--color-on-primary` |
| Fundo do app e texto sobre ele | `--app-background-color`, `--app-background-foreground` |
| Fundos e superfícies | `--background`, `--background-warm`, `--surface`, `--surface-strong`, `--surface-muted`, variantes glass/translucent |
| Texto principal, secundário e atenuado | `--text-strong`, `--text`, `--text-muted`, `--text-soft` |
| Bordas | `--border`, `--border-soft`, `--color-primary-border` |
| Sucesso, aviso e perigo | `--success`, `--warning`, `--error` e variantes bg/hover |
| Sobreposição e fotos | `--backdrop`, `--overlay-*`, `--viewer-*` |
| Foco e controles | `--control-foreground`, `--control-foreground-hover` |
| Desabilitado | `--surface-disabled`, `--text-disabled`; botão também usa opacidade 0.56 |

Há variáveis locais legítimas: `--memory-card-color`/`--memory-card-foreground`
em `MemoryCardVisual`, `--love-color-*` no seletor, `--app-swipe-surface` e
`--tab-swipe-snap-duration` na navegação e `--finance-sheet-*` no domínio financeiro.
Elas não são uma segunda implementação de tema. A exportação em `pages.css` e
`MemoryShareStudio.tsx` também redefine `--color-primary` localmente: fórmulas que
dependem desse acento devem ser resolvidas no consumidor, não congeladas na raiz.

## Inventário de componentes

Os caminhos abaixo são relativos a `web/src`. A coluna de repetição descreve
oportunidades futuras, não uma autorização para substituição nesta fase.

| Categoria | Implementações e consumidores principais | Reuso / repetição | Comportamento a preservar |
| --- | --- | --- | --- |
| Botões | `components/common/Button.tsx`; classes `.button`, `.icon-button`, `.text-button` em `styles/components.css`; usados em Auth, Agenda, Memórias, Finanças e Perfil | Button já é compartilhado; icon buttons e ações locais repetem markup | Variantes primary/secondary/ghost/danger, loading desabilita, ícone, largura total, atributos nativos |
| Inputs e textareas | `.field`, `.form-stack`, `.form-row` em `styles/components.css`; markup em Auth, Perfil, EventComposerModal, MemoryComposerPage e FinanceTransactionSheet | CSS reutilizável, sem wrapper React geral; campos financeiros têm especializações | Labels, required, disabled, refs, foco, erros e formatos monetários; regra iOS de fonte mínima em `global.css` |
| Cards e superfícies | `features/home/HomeSection.tsx` usado em Home e Finanças; `RelationshipCard.tsx`; `features/memories/MemoryCardVisual.tsx` usado em Memórias, Agenda, feed de Perfil e exportação; cards de Agenda/Finanças | HomeSection e MemoryCardVisual já têm reuso real; skins de domínio distintas | Cores próprias de cards, exportação, mídia, navegação e dimensões responsivas; não impor um card universal |
| Bottom sheets | `components/common/BottomSheet.tsx`; consumidores em criação, Memórias, Perfil, Agenda e Finanças; `features/finance/FinanceCreditSheet.tsx` especializa a base | Base compartilhada, headers/handles e ações locais repetidos | Portal, presets de motion, fechamento pelo backdrop, callback de saída, header fixo, scroll, diferenças iOS |
| Modais e diálogos | `components/common/Modal.tsx`; Perfil, Agenda, LoveColorPicker, exclusões e checklist financeiro | Base compartilhada; overlays de rota e visualizadores são especializados | Foco, inert em overlay local, variantes de backdrop, scroll, Escape, ordem das camadas e saída antes de desmontar |
| Toasts e alertas | `features/finance/FinanceToast.tsx` em FinancePage; `components/common/NetworkStatus.tsx`; `.form-error`, `.form-warning`, `.form-hint`; feedback local de Perfil | Toast financeiro específico; mensagens inline espalhadas; não há provider geral de toast | `role=status/alert`, aria-live, duração de exibição, mensagens e estados de erro |
| Switches e seleção | `.preference-switch` em `features/profile/ProfilePage.tsx`; `.finance-fixed-switch` em FinanceTransactionSheet; radiogroups de aparência/cor | Markup local com `role=switch` e `aria-checked`; `utils/radioKeyboard.ts` já reutilizável | Teclado nativo, seleção, labels, estado desabilitado e semântica de cada domínio |
| Datas e calendário | `components/common/LoveDatePicker.tsx` em Perfil, onboarding, Memórias e `features/agenda/EventDateTimePicker.tsx`; `features/agenda/CalendarMonth.tsx` em AgendaPage; `features/finance/FinanceDateField.tsx` tem FinanceCalendar | Há calendários distintos; LoveDatePicker é a primeira base a avaliar no Stage 4 | min/max, dias/meses/anos, pt-BR, limites, fuso Manaus financeiro, roving focus e teclas do FinanceCalendar; não unificar regras de data agora |
| Cores | `components/common/LoveColorPicker.tsx`; Perfil, Memórias, compartilhamento e FinanceCreditComposer | Base genérica existente; paleta de conteúdo difere dos presets de tema | Inline/sheet, RGB/hex/HSV, pointer capture, slider e alternativas de teclado, radiogroup, preview e confirmação |
| Loading | `components/common/PageStatus.tsx`, `ContentSkeleton.tsx`, `LoveLoadingExperience.tsx`; telas principais, bootstrap e PWA; `features/finance/FinanceCreditFeedback.tsx` e skeletons locais | Estados e skeletons compartilhados coexistem com apresentações de domínio | role=status, labels, transições de carregamento, readiness e baixo custo; experiência de update fica intacta |
| Vazio | `EmptyState` em `components/common/PageStatus.tsx`; Home, Memórias, Agenda e Finanças | Reutilizável; variantes compactas e ações opcionais | Texto, ícone e ação específica do consumidor |
| Erro | `ErrorState` no mesmo arquivo; telas principais e bootstrap; `.form-error` e erros financeiros locais | Reutilizável com retry; erros de campo precisam manter contexto | role=alert, retry opcional, estados parciais e erros de mutação |
| Menus e popovers | Opções de Memórias em `features/memories/MemoriesPage.tsx` usam BottomSheet; FinanceTransactionOptionsSheet; painel inline do LoveColorPicker; seletores da Agenda | Não há biblioteca geral de menu; painéis têm finalidades distintas | Fechar/confirmar, proteção durante operação, foco e ações; painel de cor fechado usa inert |
| Estrutura e identidade | `components/common/PageHeader.tsx`, `Avatar.tsx`, `Brand.tsx`; `features/profile/SettingsComponents.tsx` fornece SettingsSection/NavigationRow/Subpage | Bases existentes, sem necessidade de renomear para JT* | Semântica, acessibilidade, handlers e composição atuais |

## Valores visuais e interação

- Cores e sombras já estão centralizadas em `tokens.css`; permanecem também cores
  literais específicas de mídia, exportação e controles em CSS/TSX. Não trocar em massa.
- Espaçamento observado: gaps 2/4/6/7/8/9/10/12/16/18/24 px, paddings de botão 19 px
  e compactos 15 px; há ainda 3/11/13/17 px. A escala inicial cobre reuso comum
  sem normalizar todos os valores especiais.
- Poppins local em pesos 400/500/600/700, com fallback de sistema; há pesos
  intermediários como 650/750 no CSS. Tamanhos variam de captions pequenas até
  títulos fluidos. Referências: PageHeader (`clamp(1.75rem, 7vw, 2.35rem)`, 1.1),
  Modal (1.18rem), texto de recuperação (0.83rem, 1.7), descrição de cabeçalho
  (0.78rem, 1.65), apoio (0.7rem, 1.55), eyebrow (0.67rem, 1.5), Button (0.86rem, 600, 1).
  `features/finance/financeMonthSummary.css` já usa `tabular-nums` nos valores;
  seu título numérico fluido e cálculos ficam locais.
- Raios: tokens 12/16/22/28 px coexistem com 14/15/18 px em controles, 25/30 px
  em cards e círculos. Bordas frequentes de 1 px; foco de 2 px.
- Dimensões existentes: controles 50 px, botão compacto 44 px, icon button 42 px,
  ícones Lucide 18/20/22/24 px. 44 px é uma referência futura de alvo de toque,
  não a medida mínima universal atual; não ampliar os controles de 42 px nesta fase.
- Sombras atuais: card/hover, nav, glass e modal já têm variantes escuras.
  As sombras de botão usam color-mix com acento (18% normal, 24% hover).
- Motion: CSS usa 120/150/160/180/240/260/320 ms e curvas diferentes;
  `components/motion/LoveMotion.tsx`, Modal e BottomSheet usam Framer Motion
  em segundos e `useReducedMotion`. O Stage 1 não conecta tokens CSS a esses números JS.
- `global.css` já reduz animações/transições a 0.01 ms, uma iteração e scroll auto;
  skeletons e loading têm regras adicionais. Preservar todas essas regras.
- Modal/BottomSheet têm portals e backdrop por `event.target === currentTarget`.
  `useDialogFocus.ts` gerencia foco inicial, Tab/Shift+Tab, Escape, restauração,
  scroll lock e diálogo superior considerando z-index. `nativeDialogHistory.ts`
  trata popstate/voltar do sistema, incluindo entrada direta e diálogos aninhados.
- Safe areas já usam `env(safe-area-inset-*)`, `dvh` e regras de viewport no domínio
  financeiro. Z-index é distribuído: modal 1200, sheets 1400, variantes 1350/1450,
  editor de cor 1850, loading 1900 e update 2100. Não consolidar camadas sem auditar
  todos os consumidores, porque a ordem participa da gestão de foco.
- Navegação por swipe, pinch, galerias e visualizadores (`PhotoViewer`,
  `MemoryPhotoViewer`, `GalleryPhotoViewer`, `useMemoryViewerGestures`,
  `ProfileFeedPinchZoom`) têm coordenação própria com imagens e gestos nativos.
  Preservar toda essa implementação e as transições de loading.

## Decisão ao concluir Stage 0

Seguro prosseguir ao Stage 1 estendendo apenas as variáveis do arquivo existente.
Não há obstáculo arquitetural para uma fundação CSS sem novo provider ou dependência.
A integração será restrita ao botão compartilhado, mantendo valores, seletores,
especificidade e ordem; o restante da aplicação não será migrado nesta execução.

Riscos para etapas futuras: substituir fundo personalizado por superfície fixa;
congelar cores derivadas de acento; mudar camadas/foco/histórico de overlays;
confundir calendários de seleção com regras financeiras; normalizar dimensões,
tipografia, motion ou cards de domínio sem confirmação visual. A auditoria estática
não comprova contraste em todas as combinações personalizadas nem paridade visual.

## Stage 1 — fundação implementada

Fonte única continua sendo `web/src/styles/tokens.css`, carregada pelo entrypoint
existente. Sem alteração no provider, nos tokens semânticos de cores, nas variantes
de tema ou nas sombras de superfície existentes.

- `--space-*`: escala em px derivados dos valores acima; inclui 7/9/10/18 px
  para preservar a identidade atual, sem arredondar para múltiplos de quatro.
- `--font-family-*`, `--font-size-*`, `--font-weight-*`, `--line-height-*`:
  família existente e referências semânticas para título, seção, corpo, apoio,
  caption e botão; `--font-variant-numeric` registra tabular-nums sem aplicar em telas.
- Raios existentes mantidos, com `--radius-control`, `--radius-button` e
  `--radius-button-compact`; borda fina e foco; dimensões de controle, ícone e toque.
- `--shadow-button-geometry` e hover extraem os mesmos offsets e blur atuais;
  color-mix continua no consumidor com `--color-primary`, preservando também os
  acentos locais de exportação. Sombras de cards/overlays não são duplicadas.
- `--motion-duration-short/standard/long` e `--motion-ease-*` registram valores
  já usados. O botão consome apenas 160 ms/ease. Reduced motion continua sob as
  regras globais existentes com `!important` e os hooks Framer atuais.
- `.button` e `.button--compact` são a demonstração de consumo; nenhuma API React
  mudou. A família da raiz passa a referenciar o mesmo stack via variável.

Tokens ainda não consumidos são referências para as próximas etapas; não constituem
migração de páginas. Não alterar valores de tokens para redesenhar telas nesta fase.

## Verificação e próxima etapa

Verificações executadas (PowerShell, leitura de arquivos e comandos Git):

- `git status --short` e `git branch --show-current`: estado inicial limpo, branch main.
- `rg`, `Get-Content`, `Get-ChildItem` e contagem estática de declarações CSS:
  inventário de arquivos, consumidores e valores; sem executar a aplicação.
- `git show HEAD:web/src/styles/tokens.css`,
  `git show HEAD:web/src/styles/components.css`, `git diff --stat`,
  `git diff --numstat` e `git diff -- ...`: comparação com a base e revisão de escopo.
- Expansão textual das novas variáveis: `components.css` volta exatamente ao
  conteúdo original, desconsiderando somente finais de linha. As 54 novas variáveis
  não alteram valores de tokens preexistentes. O stack de fonte da raiz é idêntico;
  todos os blocos de tema escuro são idênticos; não há variável indefinida nas novas
  declarações do botão. Esta é uma checagem estática, sem motor CSS ou DOM.
- `git diff --check`: código de saída 0, sem erros de whitespace. Git informa apenas
  que normalizará LF para CRLF em `components.css` quando voltar a escrever o arquivo.
  O documento novo também foi inspecionado quanto a whitespace.

Build, typecheck, testes, servidor, navegador, dispositivo e instalação de
dependências não foram executados nesta fase. Não há confirmação visual ou de runtime.
Stage 0 e Stage 1 concluídos no escopo estático autorizado; etapas posteriores
pendentes. Mudanças limitadas a este documento e aos dois arquivos CSS citados.
Backend, banco, autenticação, regras financeiras, PWA, navegação, notificações,
`/frontend`, dependências e variáveis de ambiente permanecem sem alterações.
Nenhum commit, push ou deploy foi realizado.

Quando essas validações forem autorizadas: `npm --prefix web run typecheck` e
`npm --prefix web run build` (o segundo também verifica TS e gera artefatos PWA).
Não existe script de testes em `web/package.json`; não inventar um comando.
Confirmar visualmente os quatro estilos de Button, loading/disabled/compact,
modos claro/escuro/sistema, dark/black/gray, nove presets e cores/fundos próprios;
verificar teclado e reduced motion, e smoke check nas telas consumidoras.

Ordem recomendada: Stage 2 oficializa primeiro Button e o contrato CSS de icon buttons,
depois PageStatus, Avatar, Brand e PageHeader; avaliar extração de campos e seleção
com base nos consumidores reais. Reutilizar ContentSkeleton, SettingsComponents,
HomeSection e MemoryCardVisual conforme o escopo, mantendo especializações de domínio.
Registrar Modal, BottomSheet, LoveDatePicker e LoveColorPicker como bases existentes,
com consolidação comportamental apenas nas etapas correspondentes. Depois Stage 3
(motion), Stage 4 (datas), Stage 5 (overlays), Stage 6 (telas), Stage 7 (documentação
de uso completa) e Stage 8 (validação). Nenhuma dessas etapas foi implementada aqui.
