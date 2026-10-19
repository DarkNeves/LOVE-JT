# Love JT — dez melhorias de UI, UX e desempenho

> **Acompanhamento após teste do usuário (18/10/2026):** os itens 02–08 e 10 foram informados como aprovados. Os itens 01 (vão sobre o teclado em Entrada/Saída) e 09 (cores antigas além das bordas) foram reprovados. O código recebeu uma nova revisão documentada em [Teclado e cores legadas](love-jt-keyboard-and-legacy-colors-fix.md), ainda sem reteste Android/visual. As seções abaixo preservam a inspeção e as hipóteses da primeira implementação; seus status de fonte não significam aprovação em dispositivo.

Registro local de 18/10/2026. Branch inicial `main`, HEAD `580f6a73e261a419de3446ed834a310f8b8247c1`, árvore limpa. O pedido proíbe build, typecheck, testes automatizados, navegador, emulador e servidor. As conclusões abaixo vêm de inspeção do fonte e do diff; **nenhum resultado visual, FPS ou comportamento em dispositivo foi medido**.

## Resultado por solicitação

### 01 — Finanças: espaço acima do teclado — IMPLEMENTADO no fonte

- **Causa verificável:** o compositor aplicava `marginBottom` derivado da diferença entre viewport de layout e visual dentro de um backdrop fixo que podia acompanhar o viewport reduzido; a superfície do sheet e o seu fundo eram posicionados por referências diferentes. O dispositivo real ainda precisa confirmar se essa era a única causa do vão visto.
- **Antes/depois:** Entrada e Saída herdavam essa geometria. Agora o par formulário/categorias tem opt-in para backdrop com `top`/`height` do `visualViewport`, sheet sem margem inferior duplicada e preenchimento de safe area já condicionado ao teclado pelo helper. Fechar o teclado restaura o padding original.
- **Arquivos:** `web/src/features/finance/financeSheetViewport.ts`, `FinanceTransactionSheet.tsx`, `FinanceCategorySheet.tsx`, `financeInteraction.css`; `web/src/components/common/BottomSheet.tsx` recebe somente prop opcional `backdropStyle`.
- **Design System e proteção:** superfícies continuam com `--surface-strong`, BottomSheet/foco/Back existentes; submit, validação, rascunho e centavos intactos. Outros consumidores do helper (crédito e Agenda) mantêm a geometria anterior.
- **Risco e validação:** Android pode variar no modo de redimensionamento da janela. Testar abrir/fechar teclado repetidamente nos campos Valor e O que foi?, rolar e salvar, em Entrada e Saída, mais iOS/desktop; confirmar ausência de transparência e salto.

### 02 — Finanças: seletor de categorias lento — PARCIALMENTE IMPLEMENTADO

- **Causa verificável:** o seletor mantinha backdrop com blur e recebia a geometria inteira do compositor, inclusive altura forçada com teclado; a filtragem de categorias compatíveis gerava nova lista em cada render do valor digitado. Não há perfil de frames para atribuir o travamento observado a um desses custos isoladamente.
- **Antes/depois:** categoria agora tem viewport independente sem altura forçada, backdrop sem blur, apresentação existente por transform/opacity e `memo` com lista compatível estável por tipo/escopo. Seleção por rádio, categoria ativa, callbacks e reduced motion permanecem.
- **Arquivos:** `FinanceCategorySheet.tsx`, `FinanceTransactionSheet.tsx`, `financeSheetViewport.ts`, `financeInteraction.css`, além da prop opcional de `BottomSheet.tsx`.
- **Risco e validação:** o aparelho pode ainda gastar tempo para montar ícones/opções ou recompor o formulário. Medir/reproduzir abertura, fechamento e toques em Entrada/Saída no Android modesto, após usar o teclado, com draft preservado; testar Back/Escape e foco. Não há alegação de FPS alcançado.

### 03 — Calendários e datas — IMPLEMENTADO para controles compatíveis; exceções deliberadas

- **Causa verificável:** os mesmos seletores de dia apareciam inline, em BottomSheet exclusivo, em sheet de crédito ou em popover exclusivo da Meta; tinham geometria, foco e estilos distintos. `rg` em `web/src` não encontrou `input type="date"`, `month`, `week`, `time` ou `datetime-local` ativos em TSX.
- **Antes/depois:** `DatePickerSurface` apresenta `LoveDatePicker`, `FinanceCalendar` e a seleção de horário da Agenda como BottomSheet no móvel e popover ancorado no desktop. O popover limita sua posição ao viewport, usa a pilha existente de foco/Back e devolve foco ao gatilho. Os calendários de dia têm superfície, controles de mês, grade, hoje, seleção e foco semanticamente alinhados à Agenda; tokens adaptam claro/escuro/acento. `LoveDatePicker` completa semanas visuais e marca hoje sem mudar o valor escolhido.
- **Arquivos:** novo `web/src/components/common/DatePickerSurface.tsx`; `LoveDatePicker.tsx`, `BottomSheet.tsx`, `EventComposerModal.tsx`, `FinanceDateField.tsx`, `ProfileOnboardingPage.tsx`, `ProfilePage.tsx`, `MemoryComposerPage.tsx`, `MonthlyGoalPage.tsx`, `web/src/styles/pages.css`.
- **Design System e proteção:** datas continuam strings civis e limites `min`/`max`; o adaptador não faz conversão de timezone. O formulário Agenda continua decidindo all-day, início/fim, recorrência e confirmação da hora. A Meta mantém escolha imediata da data e confirmação final da conquista. A compra no crédito mantém o `FinanceCalendar` e sua data. O picker Finance não foi substituído por cálculo genérico.
- **Exceções:** `CalendarMonth` é navegação completa de eventos e conserva dots/gestos; FinancePeriodHeader e navegações de mês/competência/crédito são controles de período, não seletores de dia. Visualizações Semana/Dia/Lista, editor de recorrência, seleção de hora e histórico da Meta mantêm semântica própria. Não foi encontrado seletor de intervalo independente para migrar.
- **Risco e validação:** conferir sobreposição aninhada, Escape/Back, retorno de foco, rotação, overflow do popover e tela curta no Android/iOS; conferir datas limites, aniversário, relacionamento, memória, conclusão de meta, crédito e início/fim/recorrência de evento. Não há validação de calendário em runtime.

### 04 — Perfil: remover capa — IMPLEMENTADO no fonte

- **Causa verificável:** o botão de remoção estava em `bottom:10px; left:10px` na capa, área de sobreposição do avatar; Trocar capa ficava no canto oposto.
- **Antes/depois:** ambos os controles ficam lado a lado no canto superior direito da prévia; alvo mínimo 44px, nomes acessíveis e foco visível. Prévia, recorte, upload e função `removeImage('cover')` não foram alterados; botão do avatar mantém seu handler separado.
- **Arquivos:** `UserProfilePage.tsx`, `pages.css`. **Risco e validação:** verificar capa com/sem imagem, remoção, troca, avatar sobreposto, tela estreita, loading e erro; confirmar que o controle superior não atrapalha o recorte visual.

### 05 — Aparência: amostras quadradas — IMPLEMENTADO no fonte

- **Causa verificável:** CSS definia 18×34px e, em tela estreita, 22×35px.
- **Antes/depois:** as três amostras e a coluna usam 32×32px com raio/borda constantes. Preto/Escuro/Cinza mostram os valores de fundo efetivos `#000000`, `#0b0b0d` e `#161719`.
- **Arquivos:** `pages.css`. **Design System e proteção:** rádio, persistência, temas e acento seguem em `LoveThemeProvider`. **Risco e validação:** avaliar legibilidade dos rótulos em 320px e seleção nos três estilos, claro/escuro/sistema.

### 06 — Bordas dos cards claros — IMPLEMENTADO no fonte

- **Causa verificável:** `--border-soft` claro tinha pigmento rosado translúcido e o card Home usava esse limite suave sobre fundo quase branco.
- **Antes/depois:** `--border-card` neutro destaca o contorno de Home; `--border` e `--border-soft` claros perdem a matiz rosada. O tema escuro mapeia `--border-card` para seu limite anterior.
- **Arquivos:** `tokens.css`, `pages.css`. **Design System e proteção:** tokens semânticos, layout/radius/sombra preservados. **Risco e validação:** comparar Home com fundo padrão e fundo personalizado, inclusive cards Resumo/Meta/Memórias, sem aparência de contorno pesado.

### 07 — Ações `+` da Home — IMPLEMENTADO no fonte

- **Causa verificável:** `SectionAction` usava `icon-button--soft`; o CSS local deixava ícone branco mesmo com fundo de acento suave, diminuindo legibilidade no claro.
- **Antes/depois:** o botão usa `--color-primary` e `--color-on-primary`, com hover/pressed/foco existentes. Destinos, tamanho e posição permanecem.
- **Arquivos:** `pages.css`. **Design System e proteção:** acento customizado e seu contraste são produzidos pelo provider. **Risco e validação:** testar os três `+` da Home, presets e cor customizada, foco por teclado e tema escuro.

### 08 — Cards de publicações — IMPLEMENTADO no fonte

- **Causa verificável:** `.memory-card` tinha `border:0` e `box-shadow:none`, com superfície clara próxima ao fundo.
- **Antes/depois:** somente cards comuns nos feeds de Memórias/Perfil claros recebem contorno externo neutro e sombra de card. Regras de imagem, proporção, crop, gestos e mídia não foram alteradas; conquistas da Meta conservam seu estilo próprio.
- **Arquivos:** `pages.css`. **Design System e proteção:** `--border-card`/`--shadow-card`. **Risco e validação:** posts de uma/várias fotos, cards coloridos, aproximação entre posts e viewer em mobile/desktop.

### 09 — Linhas rosadas indesejadas — PARCIALMENTE IMPLEMENTADO

- **Causa verificável:** a paleta clara trazia `--border:#ebdde0` e `--border-soft:rgba(145,82,101,.16)`; eram aplicados a cards e controles independentemente do acento escolhido. Sem as capturas originais no checkout e sem navegador, não é possível atribuir toda linha relatada a cada seletor.
- **Antes/depois:** esses limites semânticos decorativos são neutros no claro; cards de Home/feed usam `--border-card`. Estados de foco, seleção, erro, exclusão, foto/viewer e acento rosa intencional mantêm seus tokens específicos.
- **Arquivos:** `tokens.css`, `pages.css`. **Risco e validação:** percorrer botões/cards nas telas relatadas com acentos azul, verde, vinho e rosa; apontar qualquer linha ainda rosada para correção localizada. Não se declara limpeza global visual completa.

### 10 — Agenda: teclado inicial — IMPLEMENTADO no fonte

- **Causa verificável:** o campo Título tinha `autoFocus` e `data-dialog-initial-focus` também na apresentação BottomSheet do `+`. O hook de foco escolhia esse campo ao abrir.
- **Antes/depois:** a apresentação em sheet foca o botão Fechar, sem teclado de texto; a apresentação Modal existente continua com autofocus do título. O campo segue na ordem de Tab e abre teclado ao toque.
- **Arquivos:** `EventComposerModal.tsx`. **Design System e proteção:** `useDialogFocus`, título, AgendaPage/realtime, canais `presentationId`, menu `+`, save/Back e recorrência intactos. **Risco e validação:** abrir pelo `+` com Agenda já montada, digitar título após toque, cancelar/salvar, Back e ausência de tela preta.

## Inventário de datas da PWA ativa

| Uso | Fonte e tipo | Apresentação após esta mudança |
| --- | --- | --- |
| Agenda Mês | `CalendarMonth` — navegação de eventos | Página completa; preserva gestos, dots e seleção |
| Agenda Semana/Dia/Lista | `AgendaPage`/timeline — exploração | Visualizações próprias, sem picker novo |
| Agenda início/fim/repetir até | `EventDateTimePicker` → `LoveDatePicker` — dia civil | `DatePickerSurface`; restrições do compositor preservadas |
| Agenda hora | `EventDateTimePicker` — hora/minuto | `DatePickerSurface`, confirmação Concluir preservada |
| Finanças período Meu/Nós | `FinancePeriodHeader` — competência mensal | Navegação por mês especializada |
| Finanças compra/início crédito | `FinanceDateField` → `FinanceCalendar` — dia civil | `DatePickerSurface`; calendário especializado preservado |
| Perfil e onboarding | `LoveDatePicker` — nascimento/relacionamento | `DatePickerSurface`; limites até hoje preservados |
| Memória | `LoveDatePicker` — data do momento | `DatePickerSurface`; limite até hoje preservado |
| Meta mensal | `LoveDatePicker` — data da conclusão | `DatePickerSurface`; confirmação da conquista preservada |
| Faturas/históricos/recorrência | navegação ou dia do mês de domínio | Controles especializados; não equivalem a calendário de dia |

## Verificação e entrega

Foi conferido o diff, imports/exports, consumidores de BottomSheet, estados de foco, CSS/tokens, ausência de inputs nativos de data e os fluxos de Agenda/Finanças. `git diff --check` passou sem erro de whitespace; o Git emitiu apenas avisos de normalização LF/CRLF. A revisão é estática e não prova compilação ou comportamento móvel. `web/scripts/finance-entry-checks.cjs` recebeu o novo export no mock e suporte a `useMemo`/`useCallback` para continuar compatível; não foi executado. Novo arquivo de produção `DatePickerSurface.tsx` e este relatório precisam integrar futura entrega Git autorizada.

**Não executados:** build, typecheck, suíte/fixtures, servidor, navegador, emulador, profiling, API e banco. Nenhuma instalação, migration, staging, commit, push ou deploy foi feita. Estado final desta implementação: 24 arquivos rastreados modificados e dois não rastreados novos (26 arquivos no total), sem staging. Backend, SQL, PWA/SW, notificações, autenticação, menu principal, stores financeiros, canais Realtime e `frontend` legado não foram editados. Nenhum trabalho prévio foi descartado.

## Checklist manual do usuário — todos NOT TESTED

- [ ] Finanças Entrada: Valor e descrição com teclado; botão Adicionar, fundo contínuo, rolagem e retorno ao fechar.
- [ ] Finanças Saída: os mesmos cenários, inclusive alternar campos/teclado repetidamente.
- [ ] Categoria em Entrada: abrir/fechar/toque após digitar, sem flash, overlay preso ou perda do rascunho.
- [ ] Categoria em Saída: repetir e verificar seleção correta; comparar fluidez em Android modesto.
- [ ] Calendários de Perfil, onboarding, Memórias, Meta, Agenda e crédito: cabeçalho/grade/hoje/seleção em claro e escuro.
- [ ] No celular: BottomSheet ascendente, safe area, rolagem e Back; no desktop: popover ancorado dentro da janela, Escape e retorno de foco.
- [ ] Datas mínimas/máximas, fim antes do início, dia inteiro, recorrência, aniversário, relacionamento, data da memória e competência/fatura após compra.
- [ ] Perfil: Trocar/Remover capa lado a lado, inclusive estreito; upload, recorte, remoção e ações do avatar.
- [ ] Aparência: quadrados Preto/Escuro/Cinza, persistência e seleção em claro/escuro/sistema.
- [ ] Home: contorno dos cards e três botões `+` com acento customizado, foco e destinos corretos.
- [ ] Memórias: limites de posts, fotos sem alteração de tamanho/corte, feed, galerias e pinch/swipe.
- [ ] Linhas rosadas: percorrer elementos com acentos não rosa e com tema rosa intencional; conferir foco/erro/seleção.
- [ ] Agenda pelo `+`: sheet sem teclado inicial, toque no Título abre teclado; salvar/cancelar e Agenda já aberta sem tela preta.
- [ ] Sobreposições e navegação: Back/Escape/backdrop, foco, histórico, scroll e reduced motion em móvel/desktop.
- [ ] Regressão básica: lançar Entrada/Saída/compra crédito e criar/editar evento; conferir uma operação e datas corretas.

Os resultados devem ser registrados com dispositivo, navegador, modo de tema e acento. Nenhum item acima foi marcado como aprovado por inferência do código.
