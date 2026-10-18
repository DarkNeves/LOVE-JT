# Stage 5, parte 2 — transição do menu principal +

> Relato da implementação inicial. O teste manual posterior confirmou regressões
> em Agenda e Finanças; as correções e os limites da investigação estão em
> [Correção urgente de Agenda e Finanças](plus-menu-agenda-finance-regression.md).
> A verificação estática inicial abaixo não comprovou os critérios em runtime.

Escopo adicional solicitado em 17/10/2026: apresentar o destino acima do menu +,
sem aguardar seu fechamento. Implementação localizada na orquestração de criação.
Não representa a conclusão de toda a padronização de overlays da parte 2.

## Estado inicial

Branch main. Alterações não commitadas dos Stages 1–5.1 e documentos anteriores
preservados. Capturados hashes dos fontes e documentos antes das edições.
Build, typecheck, testes, servidor, browser, emulador, commit, push e deploy proibidos
nesta execução; a verificação realizada é estática.

## Implementação real e causa

- `components/navigation/BottomNavigation.tsx`: botão principal, nome acessível
  Adicionar, chama onQuickCreate. Não foi editado.
- `layouts/AppShell.tsx`: abre uma entrada de histórico da mesma página com
  quick-create=1, mantém o contexto/scroll da origem, recebe as escolhas e coordena saída.
- `features/create/CreateTogetherPage.tsx`: QuickCreateSheet em portal, quatro ações,
  foco por useDialogFocus, fechamento CSS e fallback existente. Também contém a página
  de criação independente, cujo fluxo continua existente.
- `router/CreationRouteOverlay.tsx` e AppRouter: já existiam camada opaca de rota,
  localização de fundo, entrada/saída CSS e coordenação com voltar nativo para Memórias/Metas.
- `styles/pages.css`: menu em z-index 1600; camada de criação em 1650; diálogos/sheets
  dessa apresentação em 1660 pela regra has-creation-route-overlay existente. Nenhum CSS mudou.

Causa confirmada no fonte: selectQuickCreateAction chamava beginQuickCreateExit para
Agenda, Finanças e Recado. Somente finishQuickCreateExit, ao término da saída, navegava
para o destino. A animação normal era 400 ms; Finanças tinha saída reduzida a 160 ms.
Memórias já tinha uma exceção com navegação imediata e menu atrás, mas não possuía
o mesmo bloqueio síncrono de escolhas repetidas no ramo de navegação.

## Ações e contratos

| Ação existente | Destino real | Apresentação coordenada agora |
| --- | --- | --- |
| Criar uma memória | `/app/memories/new`, MemoryComposerPage | Reutiliza camada de rota e back existente; publicação e seletores de mídia não foram alterados |
| Planejar um momento juntos | `/app/agenda`, AgendaPage + EventComposerModal | A página/compositor existentes são montados na camada de criação, com compositor aberto desde o primeiro render; fechar o compositor devolve à origem |
| Atualizar nosso recado | `/app/note`, SharedNotePage | Página de edição existente na camada opaca; botão Voltar apenas nessa apresentação, além de Escape/voltar do sistema |
| Lançar gasto ou entrada | `/app/finance`, FinancePage + FinanceTransactionSheet | Página/sheet existentes na camada, com abertura inicial explícita; mantém configuração, campos, validação e handlers; fechar devolve à origem |

Não foram adicionadas/removidas opções. Não se presumiu que os quatro destinos
fossem Modal/BottomSheet. Agenda/Finanças continuam usando seus compositores e páginas
reais; Memórias e Recado são rotas completas. Metas não é uma opção desse menu.

Os handlers de salvar da Agenda/Finanças não foram reescritos. Como já fecham seus
compositores ao concluir, esse fechamento também termina a apresentação e retorna
à origem neste fluxo. O salvamento de Recado permanece no editor. A navegação após
publicação de Memórias continua a do componente existente.

## Estratégia implementada

1. A escolha registra uma ref síncrona antes de navegar. Todas as ações passam por
   essa guarda; não chamam beginQuickCreateExit.
2. navigate(..., replace:true) substitui a entrada do menu pelo mesmo caminho real
   do destino, levando backgroundLocation, quickCreateAction e quickCreateMenuBehind.
   A página original e sua posição continuam montadas abaixo da apresentação.
3. AppRouter reconhece somente os caminhos correspondentes às ações marcadas e
   reutiliza CreationRouteOverlay. Preserva também a cadeia de localizações de
   Perfil/feed/configurações quando existir, em vez de remontar o fundo errado.
4. coveredByCreation torna o portal do menu inert/aria-hidden e retira seu dono de
   foco imediatamente. Não se aplica isClosing ao menu; sua saída não é exibida.
5. A camada opaca entra sobre menu/backdrop existentes. Os compositores de Agenda/
   Finanças já nascem abertos, sem esperar uma navegação posterior nem usar instruções
   de abertura consumidas por replace. Os portais de destino usam a ordem CSS existente.
6. animationend do próprio elemento de rota confirma cobertura completa. AppRouter
   marca a origem como coberta e AppShell deixa de renderizar o portal de QuickCreateSheet.
   Como essa base não usa AnimatePresence para desmontagem, o descarte é direto e
   fica escondido pela camada opaca. Não há animação de saída do menu nessa etapa.
7. Reduced motion ou animation-name:none descartam o menu em layout effect, com
   destino já montado na posição final, antes do paint seguinte.
8. Se houver fechamento antes do fim da entrada, o menu também é descartado, sem
   substituir histórico durante um POP. A saída do destino revela a página original,
   não a apresentação antiga do +.

Não foi criada uma superfície genérica nova, um controlador de animação global ou
um timer de espera para selecionar a ação. O término de entrada usa animationend;
o antigo fallback de entrada de 360 ms permanece apenas para rotas de criação sem
menu atrás. O fallback de saída de 340 ms e o fechamento normal do menu continuam
existentes; não são o gatilho de abertura do destino.

## Histórico, foco e scroll

- Histórico esperado: origem A → menu B (push) → destino C (replace de B) → A ao
  fechar. Não existe uma entrada B remanescente que reabra o menu ao voltar.
- Se o menu veio de uma entrada direta sem predecessor SPA, o fechamento por UI
  substitui o destino pela origem sem quick-create, em vez de atravessar uma entrada
  inexistente. O estado/hash da origem são preservados nessa alternativa.
- A backgroundLocation é um snapshot de apresentação e pode conservar quick-create=1.
  Ela não é uma entrada adicional no histórico real; o portal correspondente é
  descartado por estado de cobertura identificado pela chave dessa origem.
- Não se executa replace da rota em animationend para limpar esse snapshot.
  Um diálogo já pode ter capturado a chave atual em nativeDialogHistory; trocar
  essa chave depois do registro comprometeria a restauração de POP. A limpeza é
  visual/estrutural e não altera a chave do destino.
- initialComposerOpen permite abrir Agenda/Finanças no primeiro render sem usar
  openComposer/financeOpen de navegação consumidos por replace. Os caminhos normais
  dessas páginas preservam os valores padrão e seus contratos antigos.
- Menu coberto libera o trap via mecanismo covered já existente. CreationRouteOverlay
  é uma camada de página, não um segundo trap modal. O compositor e seus seletores
  mantêm os hooks compartilhados atuais; Escape/voltar são encaminhados ao superior.
- Camadas de Perfil/feed cobertas suspendem Escape/voltar/foco próprios e ficam inert,
  mantendo a localização de fundo. Nenhum gesto de foto/pinch foi modificado.
- Ao terminar a saída de um destino do +, a rota espera hasDialogHistory liberar
  restaurações pendentes antes de atravessar o histórico novamente. A checagem usa
  requestAnimationFrame cancelável, sem prazo arbitrário; desmontagem e cancelamento
  por Forward cancelam o frame pendente.
- Durante saída, a camada originada do menu fica inert. Guardas closing/finished
  impedem solicitações ou navegações repetidas; fechamento no modo reduzido também
  bloqueia interação enquanto aguarda eventual restauração de histórico.
- has-creation-route-overlay já bloqueia overflow no html/body durante a cobertura;
  isso mantém o lock entre a liberação do menu e a aquisição pelo destino. O estado
  de scroll da página fica no AppShell preservado; scrollRestoration anterior é
  restaurado ao desmontar a camada.
- Quando aplicável, o foco volta ao launcher do + ainda conectado e fora de inert,
  com preventScroll. Se a origem é uma camada de Perfil ainda coberta por sua própria
  hierarquia, sua infraestrutura existente de foco permanece responsável.

## Arquivos efetivamente modificados

- `web/src/layouts/AppShell.tsx`: escolha imediata, guarda síncrona, remoção do ramo
  de ação adiada, descarte do portal por cobertura e aria-expanded coerente do launcher.
- `web/src/router/CreationRouteOverlay.tsx`: reutiliza o host para quatro ações,
  comunica cobertura, trata fechamento antecipado, preserva chave e coordena retorno.
- `web/src/router/AppRouter.tsx`: reconhecimento/composição da origem, estado de menu
  descartado e suspensão de camadas cobertas. Rotas públicas e guardas de auth intactas.
- `web/src/features/create/CreateTogetherPage.tsx`: callback legado onFinanceSaved,
  já não utilizado pelo corpo de QuickCreateSheet, passa a opcional; sem editar ações,
  requests, markup ou animações do menu.
- `web/src/features/agenda/AgendaPage.tsx`: props opcionais de apresentação para abertura
  inicial e sinal de compositor fechado. Métodos de dados, recorrência e envio intactos.
- `web/src/features/finance/FinancePage.tsx`: mesmo contrato opcional de apresentação;
  métodos de consulta, transação, cálculo e aceitação de resultados intactos.
- `web/src/features/notes/SharedNotePage.tsx`: callback opcional de Voltar e botão
  condicionado a essa apresentação; formulário e funções de persistência intactos.
- `web/src/features/profile/ProfileFeedPage.tsx`: covered opcional suspende foco/back
  e interação da camada de fundo; nenhum handler de mídia ou gesto alterado.
- Este documento, `docs/design-system-stage-5-part-2-plus-menu.md`.

Modal, BottomSheet, hooks compartilhados de foco/histórico, CSS, tokens, composers
de Agenda/Finanças, views de mídia, serviços, backend, autenticação, permissões,
notificações, PWA/SW, dados financeiros e `/frontend` não foram modificados.

## Verificações estáticas e limites

Verificações realizadas:

- `git status --short`, `Get-Content`, `rg` e `git diff -- ...`: rastreamento de
  ações, destinos, flags, rotas, camadas, callbacks e histórico existentes.
- Comparação textual de AgendaPage, FinancePage, SharedNotePage e ProfileFeedPage
  contra HEAD, retirando somente as adições/substituições de apresentação listadas:
  conteúdo original restante idêntico. Métodos de dados/envio e handlers de mídia
  permanecem intactos; isso não é execução de código nem typecheck.
- Comparação textual do bloco de gestos/scroll do AppShell: idêntico ao original.
- SHA-256 (`Get-FileHash`) de todos os fontes de web/src e documentos anteriores:
  somente os oito arquivos listados mudaram nesta execução. Etapas anteriores,
  primitives/hooks, CSS, tokens, serviços e infraestrutura de PWA/notifications intactos.
- `git diff --check`: saída 0, sem erros de whitespace; apenas avisos Git de
  normalização LF/CRLF em arquivos modificados. Documento novo também inspecionado
  quanto a whitespace no fim das linhas.

Nenhum build, typecheck, teste, browser ou emulador foi executado;
não há comprovação visual/runtime dos critérios.

Validação posterior necessária:

- Quatro ações a partir de Home e das demais origens, incluindo origem=destino.
- Seleção durante entrada do menu, toques rápidos repetidos e fechar antes do destino cobrir.
- Sem frame vazio/flash de fundo, quebra de backdrop ou saída visível do menu;
  conferir larguras, alturas e animações reais dos compositores.
- Cancelar e salvar, datas/cores/categorias/cartões aninhados, busy, teclado Android/iOS,
  Escape, backdrop, Back e Forward, inclusive entrada direta e restaurações pendentes.
- Reduced motion já ativo ou alterado durante entrada/saída; desmontagem por sessão/rota.
- Foco de retorno, scroll original e ausência de locks/listeners/portais residuais.
- Dados/cache/realtime e custo ao manter a página original e montar o destino real;
  a mudança não introduz polling de dados, mas a apresentação preserva duas árvores
  de página temporariamente. Não houve profiling.

Quando autorizado: `npm --prefix web run typecheck`, `npm --prefix web run build` e
verificação manual desses cenários. São recomendações, não comandos executados.

Nenhum commit, push, deploy, instalação ou migração de banco foi realizado.
