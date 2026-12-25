# Produto — Home, Perfil, Memórias, Recado e Meta do mês

[Índice](../index.md) · [Arquitetura](../architecture.md) · [Design System](../design-system-usage-guide.md)

## Home e identidade do casal

[`HomePage`](../../web/src/features/home/HomePage.tsx) usa `useHomeData`, `HomeSection`, `RelationshipCardsCarousel`, `RelationshipCard` e `CoupleSummaryCard`. O carrossel contém dois cards, com gesto horizontal/indicador e estado próprio; não há rotação automática. Sua existência já está confirmada no fonte, embora o relatório histórico ainda a listasse como pendente.

As seções incluem Resumo inteligente, Memórias recentes, Agenda, Meta do mês e Recado. A ordenação segue regras determinísticas de período/atividade em `useHomeData`/`homeActivity`; não anunciar inteligência artificial generativa ou integração LLM inexistente. A Home não expõe novamente os antigos insights visuais de disponibilidade apenas porque há domínio de disponibilidade no backend.

O brilho azul do Resumo usa camada interna e preserva a sombra normal. Avatar próprio navega a `/app/profile` sem o estado antigo que ativava apresentação alternativa. O parceiro conserva destino/identidade próprios.

## Perfil, feed e aparência

[`UserProfilePage`](../../web/src/features/profile/UserProfilePage.tsx) atende modos self/partner; `ProfileFeedPage` renderiza publicações. `ProfilePage` é a área de Configurações, com subpáginas e `SettingsComponents`. Não confundir essas páginas ao corrigir um destino de navegação.

Perfil próprio permite editar nome/bio e imagens conforme seus fluxos; o parceiro não recebe permissão de edição por estar visível. Feed preserva Back, fotos, pinch e camadas. Seu cabeçalho PUBLICAÇÕES perdeu apenas a sombra local.

No editor próprio, Trocar capa e Remover capa ficam juntos no canto superior da prévia, fora da sobreposição do avatar. Onboarding e ajustes de perfil usam `LoveDatePicker` em `DatePickerSurface`: BottomSheet móvel e popover ancorado no desktop. O mesmo padrão apresenta a data da Memória e a conclusão da Meta; valores, limites e persistência pertencem aos respectivos fluxos. No tema claro, publicações do feed recebem limite externo neutro sem alterar mídia/gestos, e cards/ações da Home têm contraste maior. Validação visual e funcional desta rodada está pendente.

`LoveThemeProvider` e `AppearanceAccountSync` tratam tema claro/escuro/sistema, presets, cor principal customizada, superfícies escuras, fundo do app, cards e layout de galeria. Há preferências locais/cache por conta e sincronização na API; não substitua por estado global sem considerar conta, primeiro carregamento e persistência. `LoveColorPicker` já é compartilhado, não uma pendência de implementação.

## Memórias: publicação, imagens e gestos

[`MemoryComposerPage`](../../web/src/features/memories/MemoryComposerPage.tsx) cria publicações com até dez imagens. `MemoryMediaLayout` e `utils/memoryDisplay.ts` preservam ordem, layout e enquadramento. Proporções: `1:1`, `3:4`, `4:3`, `9:16`, `16:9`; compatibilidade de layout depende da quantidade de fotos.

Existe ajuste individual de enquadramento/corte no compositor, com foto selecionada, zoom/posição e salvar/cancelar. A API expõe listagem, criação, interações e exclusão, com regras próprias para cada operação.

Feed/galeria e visualizadores usam `MemoriesPage`, `MemoryCardVisual`, `MemoryPhotoViewer`, `GalleryPhotoViewer`, hooks de buffer/swipe/gestos e ações de mídia. Curtidas e favoritos são por usuário.

### Exclusão com confirmação individual

`DELETE /posts/:postId` exige sessão válida, membership ativo e confirmação explícita. Um membro pode excluir a publicação inteira pelo menu da memória ou a foto selecionada no visualizador quando há outras fotos. A exclusão da última foto exige confirmar a exclusão da publicação. Se a foto de capa for removida, a próxima assume a capa com seu enquadramento e o layout é ajustado à quantidade restante.

A API usa um registro de operação por publicação. Confere o vínculo das imagens, solicita a remoção no Cloudinary com invalidação do CDN e só então conclui a exclusão dos registros. Uma nova tentativa da mesma ação retoma a operação se houver falha intermediária. Arquivos ainda referenciados por outros registros são preservados. Mídia antiga é elegível quando a URL armazenada e o identificador correspondem à conta Cloudinary configurada. Pedidos antigos não iniciam exclusões.

As alterações dependem das migrations de acesso individual e confirmação única. A política de exclusão de conquistas da Meta do mês continua descrita em sua própria seção.

`MemoryShareStudio`/`memoryShareArtwork` permitem compor exportação, proporção/templates, opções de legenda/data e download/share conforme capacidade do navegador. Saída animada/presença deve limpar seleção no momento correto. Preserve qualidade, framing, imagem já disponível, iOS/WebKit e descarte de recursos; não recrie viewers para cada tela.

`nativePinchGuard` protege o pinch nativo fora das regiões marcadas; áreas customizadas usam `data-custom-pinch`. O swipe global de abas está desativado, mas carrossel e foto têm gestos ativos próprios. Alterar um não autoriza refazer os outros.

## Protocolo de mídia

[`services/cloudinary.ts`](../../web/src/services/cloudinary.ts) possui upload genérico e upload gerenciado. Memórias gerenciadas chama `/cloudinary-assets/sign`, envia arquivo direto ao Cloudinary e chama complete, recebendo asset ID. Backend valida sala/uploader, recurso remoto, estado e vínculo em `cloudinaryMediaService`/model. Discard de upload desanexado e exclusão de assets anexados têm contratos separados.

Upload genérico pode usar preset unsigned ou `/cloudinary-sign`; isso não substitui ownership do fluxo gerenciado. A URL não deve ser a prova de permissão. Exportação/download usa os serviços/tickets existentes, com fronteira própria de autorização. Não guardar imagens privadas no runtime cache persistente da PWA.

## Recado compartilhado

[`SharedNotePage`](../../web/src/features/notes/SharedNotePage.tsx) lê o recado da sala, mantém draft de título/descrição/cores e salva manualmente. Realtime atualiza leitura preservando draft sujo conforme o fluxo atual. Cache usa `note:<roomId>:<userId>`; a Home lê o mesmo contrato.

Após sucesso do `notes.update`, cache/estado são atualizados e a navegação substitui o editor por `/app/home`. Uma ref bloqueia envios concorrentes e outra evita redirect após desmontagem. Erro mantém o editor/rascunho. Receber Realtime ou só visualizar não redireciona. A regra vale pela rota comum e pelo `+`; retornar à Home já montada ainda depende da atualização de leitura/Realtime existente.

Backend salva antes de notificar o parceiro; push falho não invalida persistência. [Notificações](notifications.md) explica autenticação, versão e deduplicação.

## Meta do mês

[`MonthlyGoalPage`](../../web/src/features/monthlyGoals/MonthlyGoalPage.tsx) e serviços/modelos `monthlyGoals` usam RPCs para opções, sorteio, conclusão, fotos, interações e exclusão. Uma meta oficial por sala/mês e o resultado persistido são a autoridade; a animação não sorteia um resultado diferente localmente.

Até cinco opções, mínimo de duas para sorteio e conclusão com uma a dez fotos seguem contratos atuais. Histórico, reutilização de opções e estado de conclusão pertencem à meta de cada mês. A edição de fotos da conquista continua restrita a quem fez o sorteio.

Conquistas participam de Memórias/Galeria. A migration `202610120008_monthly_goal_agenda_completion.sql` vincula um evento canônico da Agenda à conclusão, com unicidade e controle server-side. Não duplique esse evento no frontend; aplicação remota permanece sem confirmação nesta tarefa.

### Exclusão de metas

Em **Excluir metas**, um membro autorizado da sala pode selecionar uma meta atual ou arquivada, em qualquer estado, ou confirmar a exclusão de todas as metas. A API exige confirmação explícita e vínculo ativo com a sala. Conquistas em Memórias usam a mesma regra para exclusão individual.

A migration `20261225042500_monthly_goal_deletion.sql` reserva a exclusão à API. Um plano persistido guarda as metas da operação e as fotos exclusivas verificadas. O backend solicita a exclusão no Cloudinary antes de remover os registros. Em ambientes com o vínculo automático da Agenda, o evento associado é removido pela própria relação do banco. Se houver falha, repetir a ação retoma o plano. Arquivos usados em outras metas, publicações ou perfis são preservados. A interface remove as metas assim que a API confirma a operação e atualiza as leituras relacionadas.

## Reutilização de leituras e retorno — rodada local

Home, Memórias, Recado, Meta e bundles de perfil compartilham `sessionDataCache`, agora com frescor de 30s, retenção de leitura de 15min e até 96 entradas concluídas. Retorno breve à Home/Memórias não força todos os endpoints; foco/visibilidade/reconexão reconciliam dados antigos sem descartar conteúdo válido. Realtime e refresh manual continuam forçados; Memórias e Meta usam as mesmas chaves de meta atual/histórico, e mutações confirmadas invalidam só os conjuntos de meta da sala. Home mantém suas consultas iniciais independentes em paralelo.

Perfil usa o cache de sessão existente em vez de um segundo Map sem validade; abrir novamente não força GET se a leitura ainda está fresca. Feed mantém a estratégia anterior de seed/paginação e frescor de 5min, agora com limite de 32 páginas, retenção de 15min e limpeza por contexto/negação de acesso. Respostas atrasadas são protegidas por versões e pelo ciclo da apresentação. Nenhum conteúdo privado foi persistido entre reinícios completos. Cloudinary, variantes de imagem, preload/decoding limitado, galeria e qualidade permanecem. [Inventário e checklist](../love-jt-cache-performance-and-card-sheet.md).

## Fora da superfície ativa e validação

Chat, biblioteca, playback, Spotify/YouTube e integrações Google Calendar antigas têm código histórico/backend, mas não rotas ativas verificadas na PWA. Capacitor/releases nativos são propostas históricas, sem configuração atual. Não removê-los automaticamente nem vendê-los como funcionalidades ativas.

O [relatório das sete melhorias](../love-jt-seven-improvements-report.md) registra implementação e cenários pendentes. Typecheck/build web foram posteriormente informados como aprovados pelo usuário antes do commit `92dda43`; isso não confirma cada gesto/aparelho, escrita remota ou deployment. Nenhuma validação de runtime foi executada nesta tarefa documental.
