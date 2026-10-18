# Love JT — sete melhorias pontuais após o Design System

Data: 17/10/2026. Escopo: frontend ativo em `web`.

**Estado das sete solicitações: implementadas no fonte; validação técnica, visual e funcional em runtime pendente.** Nenhum resultado de execução é presumido neste relatório. O encerramento anterior do Design System permanece `COMPLETE WITH DOCUMENTED LIMITATIONS`.

## 1. Estado inicial do Git

- Branch `main`, acompanhando `origin/main`.
- 22 arquivos rastreados modificados e 23 arquivos não rastreados, provenientes das etapas anteriores.
- Entre os não rastreados: 22 documentos das etapas anteriores e `web/src/components/common/TextField.tsx`.
- `AgendaPage.tsx`, `FinancePage.tsx`, `HomePage.tsx`, `SharedNotePage.tsx` e `pages.css` já continham alterações anteriores. Seus diffs contra HEAD, portanto, não representam apenas esta tarefa.
- `EventComposerModal.tsx`, `FinanceScheduledCard.tsx` e `FinanceTransactionSheet.tsx` estavam sem alterações locais.
- Foram registrados hashes SHA-256 de 227 arquivos em `web/src` e `docs` antes das alterações para distinguir o trabalho atual do acumulado.

## 2. Arquitetura inspecionada

Foram consultados o guia do Design System, o relatório final e o checklist da Stage 8, os relatórios do menu `+` e da regressão Agenda/Finanças, além dos relatórios pertinentes da Stage 6. O fonte atual orientou as decisões.

| Solicitação | Implementação e consumidores reais |
| --- | --- |
| Resumo inteligente | `HomePage` renderiza `HomeSection` com `id="home-smart-summary"`; decoração e sombra em `pages.css`. |
| Cabeçalho PUBLICAÇÕES | `ProfileFeedPage` usa `.profile-feed-header`; navegação, avatar e dados ficam no componente, sombra no CSS local. |
| Planejar um momento | O `+` navega para uma `CreationRouteOverlay`, que monta `AgendaPage initialComposerOpen`; esta renderiza `EventComposerModal`. |
| Recado | `SharedNotePage` tem salvamento manual, cache de sessão e assinatura Realtime; também é usada dentro da camada de criação do `+`. |
| Avatar próprio | O link da Home tinha a rota `/app/profile` e um estado que ativava uma apresentação alternativa; a navegação inferior usa a mesma rota sem esse estado. |
| Crédito/Débito | `FinancePage` passa contexto e store para `FinanceTransactionSheet`, que já contém o fluxo completo de compra no cartão e os seletores especializados. |
| Pagos | `FinanceScheduledCard` renderizava o grupo pago com `details/summary`, sem transição de altura. |

## 3. Causas confirmadas no fonte

1. **Brilho:** a sombra azul externa de `#home-smart-summary` extrapolava a borda. A classe `.home-section` já possui `overflow: hidden`; isso contém os pseudo-elementos, mas não a sombra externa do próprio elemento.
2. **Cabeçalho:** a regra `.profile-feed-header` aplicava explicitamente `box-shadow: 0 8px 24px ...`. Não foi necessário alterar nenhum cabeçalho compartilhado.
3. **Agenda:** o compositor usava sempre `Modal`, mesmo na entrada pelo `+`; o contrato não distinguia apresentação.
4. **Recado:** o sucesso atualizava estado/cache e atividade da Home, mas não navegava.
5. **Avatar:** `state={{ fromHome: true, backgroundLocation: location }}` acionava `userProfileOverlayMode` no roteador, diferentemente do item Perfil da navegação inferior.
6. **Finanças:** a página inicia na visão do casal. `allowCredit={!isCouple}` desabilitava o crédito pessoal nessa entrada, embora o novo formulário comece no escopo pessoal e o workflow de cartão já exista.
7. **Pagos:** abrir/fechar o `details` alternava a apresentação nativa de maneira imediata, sem interpolar altura.

## 4. Alterações implementadas por solicitação

### 01 — Resumo inteligente: implementado no fonte

Arquivo: `web/src/styles/pages.css`.

A camada azul de `box-shadow` passou de externa para `inset`. Foram preservados `var(--shadow-card)`, gradiente, pseudo-elementos, bordas, raio, conteúdo, isolamento e espaçamento. Nenhuma regra de Memórias foi alterada nesta tarefa e nenhum novo recorte foi aplicado a controles ou ancestrais da Home.

Pendente: conferir a intensidade do brilho interno e a ausência de invasão nos temas claro/escuro, em telas estreitas e com a ordem variável das seções.

### 02 — Feed do Perfil: implementado no fonte

Arquivo: `web/src/styles/pages.css`.

Somente a sombra de `.profile-feed-header` foi neutralizada com `box-shadow: none`. Posição sticky, fundo, blur, borda, raio, tipografia, espaçamento e regras responsivas foram preservados. `ProfileFeedPage.tsx` não recebeu alterações nesta tarefa.

Pendente: conferir o cabeçalho PUBLICAÇÕES durante rolagem, Voltar, abertura de fotos e gestos; verificar que outros cabeçalhos mantêm suas sombras.

### 03 — Agenda em BottomSheet: implementado no fonte

Arquivos: `AgendaPage.tsx`, `EventComposerModal.tsx` e `pages.css`.

Foi adicionada uma escolha local de apresentação. Apenas a instância com `initialComposerOpen` seleciona `bottom-sheet`; os outros consumidores permanecem com `modal` por padrão. O mesmo formulário e o mesmo rodapé de ações são passados à superfície escolhida.

O BottomSheet compartilhado fornece entrada de baixo para cima, portal, backdrop, foco, Escape, Back e reduced motion. Cabeçalho fixo, corpo rolável, rodapé sticky e safe areas foram definidos em seletores exclusivos da Agenda. O adaptador de viewport existente foi reutilizado para teclado móvel.

Campos, data/hora, dia inteiro, escopo, categorias, opções avançadas, recorrência, validação, salvamento e lembretes mantêm suas implementações. Os pickers de data/hora continuam em um BottomSheet irmão, acima da superfície principal, sem inserir o formulário em dois diálogos simultâneos.

Pendente: teclado Android/iOS, campos longos, orientação, desktop, pickers sobrepostos, salvar/cancelar, Back e Agenda já montada no fundo. A compatibilidade de foco e histórico foi inspecionada no fonte, sem confirmação em runtime.

### 04 — Recado retorna à Home: implementado no fonte

Arquivo: `SharedNotePage.tsx`.

Após o `await notes.update(...)` bem-sucedido, permanecem as atualizações existentes de cache/estado e atividade. Em seguida, o componente ainda montado executa `navigate('/app/home', { replace: true })`. A regra se aplica ao salvamento manual tanto pela rota comum quanto pelo `+`.

O `catch` não navega nem limpa o rascunho. Uma trava síncrona por ref impede dois envios concorrentes antes do próximo render; ela é liberada no `finally`. Outra ref impede redirecionamento tardio após desmontagem. Visualização, carregamento e eventos Realtime não disparam a navegação.

Pendente: sucesso/erro e tentativa repetida nas duas entradas, retorno à Home com conteúdo atualizado e histórico sem reabrir o editor concluído. Cache e Realtime existentes continuam responsáveis pela leitura do recado na Home.

### 05 — Avatar próprio abre o Perfil oficial: implementado no fonte

Arquivo: `HomePage.tsx`.

Foi removido apenas o estado de apresentação alternativa do link do avatar próprio. O destino continua `/app/profile`, agora com o mesmo contrato do item Perfil da navegação inferior. O link e a identidade do parceiro não foram alterados.

Pendente: comparar avatar próprio e navegação inferior, indicador ativo, configurações/edição e Voltar; verificar o perfil do parceiro separadamente.

### 06 — Crédito/Débito pelo `+`: implementado no fonte

Arquivos: `FinancePage.tsx` e `FinanceTransactionSheet.tsx`.

`allowCredit` agora considera `quickCreateEntry` além da visão individual. A entrada rápida pessoal mostra os rótulos **Débito** e **Crédito**, usando os mesmos valores de domínio `cash` e `credit_card`. Uma explicação curta esclarece que Débito usa o fluxo regular de saldo/conta.

Escolher Crédito revela os campos existentes: cartões registrados, cartão selecionado, limite disponível, data da compra, parcelas e opções compatíveis de recorrência/gasto fixo. As operações, validações e seletores não foram reimplementados. A confirmação de compra pessoal seleciona a visão individual e conserva a competência calculada a partir do resultado existente.

No escopo do casal, permanecem o seletor de pagador, as opções e a distinção existentes entre compra no cartão do próprio usuário e indicação de pagamento pelo parceiro. Esta última não passa a criar compras em cartões privados de outra pessoa.

Pendente: testar crédito pessoal, cartão ativo/inativo, erro de cartões, nenhum cartão, parcelas, competências/ciclos, recorrência/fixo, casal/pagadores, alternância de modos, erro/retry e entradas antigas pelo cartão.

### 07 — Pagos com expansão suave: implementado no fonte

Arquivos: `FinanceScheduledCard.tsx` e `pages.css`.

O grupo usa botão com estado local e `motion.div`, animando `height` entre `0` e `auto` em 240 ms com curva sem bounce. Não há limite arbitrário de altura nem timer. A altura efetiva empurra/recolhe o conteúdo seguinte; uma nova interação pode inverter a animação em curso.

`useReducedMotion` reduz a duração a zero. A contagem e o mesmo `paidRows.map(renderOccurrence)` foram preservados, assim como filtros, ordem, handlers e operações de pagamento. Conteúdo fechado permanece `inert` e `aria-hidden`. O espaço interno reserva margem para o contorno de foco dos itens, mantendo a largura anterior da lista.

Pendente: poucas/muitas linhas, abrir/fechar rapidamente, contagem, itens editáveis, mudança de período, teclado, toque e reduced motion. A interpolação foi implementada; sua aparência não foi observada nesta execução.

## 5. Inventário exato desta tarefa

Arquivos de produção alterados nesta execução:

1. `web/src/styles/pages.css` — estilos locais das solicitações 01, 02, 03 e 07.
2. `web/src/features/home/HomePage.tsx` — contrato do link do avatar próprio.
3. `web/src/features/notes/SharedNotePage.tsx` — navegação após sucesso e proteção contra envios concorrentes.
4. `web/src/features/agenda/AgendaPage.tsx` — seleção da apresentação na entrada pelo `+`.
5. `web/src/features/agenda/EventComposerModal.tsx` — superfície local modal/sheet, reaproveitando o formulário.
6. `web/src/features/finance/FinancePage.tsx` — disponibilidade de crédito na entrada rápida e visão após compra pessoal.
7. `web/src/features/finance/FinanceTransactionSheet.tsx` — rótulos da entrada rápida e esclarecimento de Débito.
8. `web/src/features/finance/FinanceScheduledCard.tsx` — apresentação animada de Pagos.

Arquivo novo: `docs/love-jt-seven-improvements-report.md`.

O estado final conferido deste conjunto é 25 arquivos rastreados modificados e 24 não rastreados, considerando também todo o trabalho anterior. Não há arquivo staged nesta tarefa.

## 6. Componentes e contratos adicionados

- `EventComposerModalProps.presentation?: 'modal' | 'bottom-sheet'`, padrão `modal`, para diferenciar somente a superfície de apresentação.
- `EventComposerSurface`, função interna no mesmo arquivo: escolhe os componentes compartilhados existentes; não exporta nem cria uma infraestrutura paralela de overlays.
- `quickCreateEntry` já existia no contrato e já era passado pela página financeira. Passou a ser consumido na escolha dos rótulos do seletor pessoal.
- Estado `paidOpen` e ID via `useId` ficam restritos ao grupo Pagos.

Nenhum componente compartilhado novo, dependência ou variante global foi criado.

## 7. Convenções e tokens reutilizados

Reutilizados `BottomSheet`, `Modal`, `Button`, `.icon-button`, foco/histórico de diálogos e o Framer Motion instalado. Os campos do formulário e os pickers existentes permanecem.

Novos estilos usam tokens já definidos: `--page-max`, `--surface-strong`, `--text-strong`, `--text-muted`, `--border-soft`, `--border-width-thin`, `--font-size-section`, `--font-size-caption`, `--line-height-caption`, `--space-6`, `--space-8`, `--space-16`, `--space-18` e `--space-24`. A sombra normal do Resumo continua usando `--shadow-card`.

Nenhum token foi redefinido. Presets, tema do sistema e accent customizado continuam pela infraestrutura existente. O azul decorativo preexistente foi conservado, com a camada externa convertida em interna.

## 8. Navegação e ciclo dos overlays

`AppShell`, `AppRouter`, `CreationRouteOverlay`, `CreateTogetherPage`, `useDialogFocus`, `nativeDialogHistory` e `useAnimatedRouteBack` não foram editados nesta tarefa.

O fluxo do `+` continua apresentando o destino imediatamente acima do menu. A camada de criação continua sinalizando cobertura pelo término da animação; o menu coberto torna-se indisponível e é descartado pela orquestração existente. Nenhum atraso ou timer novo foi introduzido.

A regra existente eleva os portais de Modal/BottomSheet para `z-index: 1660` enquanto a camada de criação está ativa, acima da rota (`1650`) e do menu (`1600`). O picker irmão da Agenda usa a mesma pilha de diálogos já existente. A propriedade `initialComposerOpen` e os efeitos corrigidos de abertura financeira foram preservados.

O foco e o bloqueio de scroll continuam sob o controle compartilhado: só o diálogo superior possui teclado/foco; o body é desbloqueado após o último diálogo sair. A rota de criação mantém seu próprio bloqueio e restaura `history.scrollRestoration` no cleanup. Não foram acrescentados locks ou traps independentes.

## 9. Recado: sucesso, erro, cache e histórico

- A navegação ocorre somente no ramo confirmado de sucesso do envio manual.
- O cache continua usando a chave `note:<roomId>:<userId>` e recebe o objeto retornado pelo serviço antes do redirecionamento.
- A Home continua lendo esse cache e recebendo atualizações pelo seu Realtime existente. Quando ela permanece montada sob o `+`, essa assinatura continua sendo o mecanismo de atualização; a entrega e a aparência do dado ao retornar precisam de validação manual.
- `replace: true` substitui a entrada do editor pela Home; não faz `push` do destino nem depende de voltar para a página que abriu o `+`, que pode ser outra aba.
- Ao remover o estado de criação pela troca da rota, a camada é desmontada e executa os cleanups existentes de foco, histórico de rolagem e animação.
- Cancelar/Voltar continua usando o contrato existente. Erros conservam campos e mensagem para retry.

## 10. Agenda: apresentação e regressão anterior

O adaptador `useFinanceSheetViewport`, em `financeSheetViewport.ts`, foi inspecionado: ele trata somente `visualViewport`, resize/foco, geometria de inputs e limpeza de listeners/RAF. Sua reutilização não acessa dados nem operações financeiras. O arquivo foi mantido intacto; a dependência de apresentação entre features é explícita e evita duplicar a adaptação de teclado nesta tarefa.

O sheet tem largura limitada pelo token de página, altura limitada pelo componente/viewport, laterais e rodapé com safe area, título e descrição visíveis e botão Fechar identificado. O título do evento conserva autofocus e recebe o marcador de foco inicial reconhecido pelo diálogo.

Nenhuma instância adicional de `AgendaPage` foi criada. `presentationId`, nomes isolados de canais da Agenda e das Memórias e dependências de assinatura permanecem como antes. `useAgendaMemories.ts`, serviços, notificações e lembretes não foram alterados.

## 11. Estratégia de Crédito/Débito

O domínio declara `FinancePaymentMethod` como `cash | credit_card`; o seletor compartilhado existente já rotulava `cash` como `Saldo / débito`. Assim, Débito representa o lançamento regular de saldo existente. Não foi inventado um método bancário, seletor de conta ou semântica financeira nova.

A entrada rápida mantém `cash` como padrão e o escopo pessoal inicial. `allowCredit` apenas disponibiliza a alternativa já suportada. `creditEligible` continua exigindo store/callbacks válidos, despesa e escopo/edição compatíveis. Entradas, edição de transação, fixos e recorrências conservam suas restrições.

Trocar o modo atualiza o mesmo estado de formulário, sem submeter e sem reinicializar título/valor/categoria. O formulário conserva os handlers existentes para mudanças de classificação, escopo e recorrência.

## 12. Reuso das operações de cartão

O store de crédito já é criado para a página mesmo quando a visão atual não carrega seu resumo. O formulário já chama `ensureCards()` quando aberto em Crédito, independentemente de ter vindo de um cartão específico.

Permanecem, sem alteração:

- `createCreditPurchaseFields`: valida categoria, cartão ativo do usuário/sala, data e parcelas de 1 a 120, com o mínimo de um centavo por parcela.
- `FinanceCreditCardPicker`, `FinanceCreditInstallmentPicker`, `FinanceDateField` e os estados de carregamento, erro e retry.
- `createCreditPurchase`, `createSharedCreditPurchase`, `createCreditRecurring`, `createCreditFixed` e os ramos de edição já existentes.
- `FinanceCreditStore.acceptPurchase`, atualização de limites, resumos e períodos, e leitura da competência analítica retornada.
- Serviços/API e regras do servidor para faturas, limites, ciclos, vencimentos e competências. Não foram reinterpretadas nem verificadas por execução.

## 13. Duplicidade e dupla contabilização

O submit financeiro mantém ramos mutuamente exclusivos: havendo `creditInput`, usa o ramo de cartão; não executa também `finance.create` de saldo. A integração compartilhada continua pela operação específica existente.

Foram conservados `submittingRef`, desabilitação durante envio, `CreditPurchaseAttempt` com chave idempotente para payload idêntico após falha ambígua e deduplicação por compra confirmada no store. Não foi criada segunda operação após salvar. As proteções de seleção repetida do menu `+` permanecem intactas.

Estas são garantias da estrutura do fonte inspecionado. Confirmação de ausência de duplicatas em API/banco, retry real e totais depende da validação funcional do usuário.

## 14. Movimento da lista Pagos

A animação é local ao painel pago, com medição de altura automática do Framer Motion. A lista não é desmontada no início do fechamento; assim pode colapsar visualmente até zero. O wrapper contém a animação, sem `max-height` arbitrário. O estado não altera classificação, contagem ou dados financeiros.

O botão substitui a semântica nativa de disclosure por `aria-expanded` e `aria-controls` explícitos, mantendo uso por toque, Enter e Espaço. Não foi criado um accordion compartilhado nem modificado o motion global.

## 15. Acessibilidade e reduced motion

- Agenda conserva os labels do formulário e a estrutura real dos campos; o novo diálogo recebe nome acessível igual ao título. Fechar usa `.icon-button` e ícone decorativo oculto da árvore acessível.
- Picker e compositor continuam na pilha compartilhada, com um único proprietário de foco/Escape/Back por vez.
- Pagos usa ID por instância, estado expandido e conteúdo fechado não focável/não anunciado. Estilos globais de foco permanecem; o espaçamento do wrapper considera o outline dos itens.
- Reduced motion continua pelo BottomSheet e pela rota existentes, e foi aplicado explicitamente à altura de Pagos.
- Cores de texto, superfícies e bordas da nova apresentação vêm dos tokens dos temas.

Leitor de tela, ordem de tabulação e comportamento real de viewport móvel ainda precisam ser exercitados.

## 16. Verificações estáticas

- Inspeção do Git inicial e final, diffs completos e consumidores afetados, distinguindo trabalho anterior do atual.
- Comparação SHA-256: somente os oito arquivos de produção inventariados diferem do registro inicial; os outros 219 arquivos originais de `web/src` e `docs` permanecem idênticos. O relatório é o único arquivo acrescentado nesta tarefa.
- Nos cinco arquivos já modificados anteriormente, a reversão apenas das substituições desta tarefa, feita em strings na memória, reproduziu exatamente os hashes iniciais. Nenhum arquivo foi restaurado no disco.
- Revisão manual de imports, contratos opcionais, usos de `presentation`, `quickCreateEntry` e `allowCredit`, sucesso/erro, fluxo de submit e ownership do store.
- Conferência dos nomes dos tokens nos estilos, especificidade local, tamanhos/safe areas, pilha de portais, cleanup e reduced motion.
- Comparações textuais sem executar código da aplicação; `git diff --check` realizado ao finalizar, sem erros de whitespace. O Git emitiu avisos de normalização LF/CRLF em arquivos anteriores não editados nesta tarefa; nenhum desses arquivos foi regravado. O relatório também foi inspecionado quanto a whitespace final.

Essas inspeções não equivalem a compilação, typecheck ou teste funcional.

## 17. Validações não executadas

Por restrição explícita: nenhum build, typecheck, teste automatizado, servidor, navegador ou emulador foi executado. Não houve chamada funcional à API, gravação de dados de teste, instalação de dependências ou migração de banco.

## 18. Riscos e limites restantes

- A Agenda agora usa outra superfície somente na entrada pelo `+`; teclado, safe areas, altura do rodapé, backdrop e foco entre pickers são os principais pontos de aceitação em dispositivos reais.
- O brilho foi contido no próprio card; sua intensidade final e a remoção da sombra do feed exigem avaliação visual.
- O Recado usa persistência/cache/Realtime existentes; conferir a atualização da Home já montada e Voltar após sucesso, inclusive quando aberto de outra aba.
- Crédito foi exposto por um contrato já implementado. Valores, limites, parcelas, faturas e competência devem ser comparados com a entrada pelo cartão; nenhuma conclusão sobre dados de produção é presumida.
- Pagos precisa de avaliação com listas longas, mudanças de período/conteúdo e interações rápidas. Conteúdo fechado continua montado, mas inerte e oculto da árvore acessível.
- O helper de viewport reutilizado pela Agenda mantém seu nome/localização financeira; eventual organização futura é recomendação, sem refatoração neste conjunto.

Nenhuma solicitação foi adiada para uma proposta: as sete possuem mudanças efetivas no fonte. A aprovação funcional e visual permanece pendente.

## 19. Checklist de aceitação do usuário

Todos os itens abaixo estão **pendentes de execução**.

- [ ] Home: brilho do Resumo dentro da borda; Memórias e espaçamento intactos em claro/escuro, sistema, preset e accent customizado.
- [ ] Feed: PUBLICAÇÕES sem sombra; sticky, Voltar, avatar, fotos, gestos e rolagem preservados.
- [ ] Agenda: `+` pela Home e pela própria Agenda já visitada/cacheada; entrada ascendente imediata, sem tela preta, flash ou menu reaparecendo.
- [ ] Agenda: campos essenciais/avançados, dia inteiro, datas, horas, escopo, categorias, recorrência, validação, salvar e cancelar.
- [ ] Agenda: teclado Android/iOS, rotação e desktop; corpo rolável e ações visíveis; picker superior fecha antes do compositor; Back/Escape/backdrop/foco/scroll corretos.
- [ ] Recado: sucesso retorna à Home nas duas entradas; conferir valor persistido/visível, sem editor concluído ao Voltar.
- [ ] Recado: falha mantém rascunho e erro; retry funciona; cliques rápidos não duplicam envio; apenas visualizar/receber Realtime não redireciona.
- [ ] Avatar próprio: mesma página e indicador do Perfil inferior, com edição e configurações; parceiro continua no destino correto.
- [ ] Finanças: `+` abre o formulário imediatamente e mantém Débito padrão; alternar Débito/Crédito conserva rascunho sem salvar.
- [ ] Finanças: escolher cartão ativo, data e parcelas; comparar resultado, limites, competência e faturas com compra iniciada pelo cartão.
- [ ] Finanças: nenhum cartão, carregamento/erro/retry, cartão inválido, envio duplo e falha ambígua; conferir uma única compra e ausência de lançamento indevido no saldo.
- [ ] Finanças: casal com pagador próprio/parceiro, categorias, entradas, fixos e recorrências; preservar distinção entre indicação compartilhada e compra privada.
- [ ] Finanças: cancelar, fechar, Back/Escape e reabrir pelo `+`; sem composer desaparecer, menu reaparecer, foco preso ou scroll bloqueado.
- [ ] Pagos: expansão e recolhimento suaves com poucos/muitos itens, sem corte; contagem, edição, filtros e período corretos.
- [ ] Reduzir movimento e navegar por teclado/leitor de tela; confirmar listas fechadas fora da tabulação e diálogos com nomes e foco corretos.

## 20. Preservação do trabalho anterior

Todos os documentos anteriores e o `TextField.tsx` não rastreado foram preservados. Permaneceram intactos nesta tarefa os primitives compartilhados, roteadores, menu `+`, correção de canais da Agenda, stores/hooks de domínio, serviços, autenticação, persistência de aparência, PWA/service worker, notificações, backend, Supabase e legado `frontend`.

Os oito arquivos alterados receberam substituições locais sobre seu estado inicial. Alterações acumuladas das etapas anteriores continuam no working tree e aparecem no diff geral contra HEAD.

## 21. Encerramento e operações

Não houve staging, descarte de alterações, reset/restore/clean/stash/rebase, commit, push, deploy, instalação ou migração. O trabalho encerra nestas sete solicitações e no presente relatório, com validação em runtime a cargo do usuário.
