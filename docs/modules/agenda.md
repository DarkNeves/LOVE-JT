# Agenda, recorrência e camadas de criação

[Índice](../index.md) · [Notificações](notifications.md) · [Produto](product.md)

## Implementação atual

[`AgendaPage`](../../web/src/features/agenda/AgendaPage.tsx), `AgendaShell`, `CalendarMonth`, `AgendaTimelineViews` e `AgendaListView` implementam Mês/Semana/Dia/Lista. Não são placeholders como em parte dos históricos. Filtros, seleção de data, detalhes e ações usam os mesmos contratos de evento/selectors.

O evento tem `scope`, `owner_user_id`, início/fim opcionais conforme contrato, timezone, `all_day`, categoria, status e recorrência. Status: `pending`, `scheduled`, `confirmed`, `completed`, `cancelled`. Categorias e metadados visuais estão em `utils/calendarEvent.ts`; não derive autorização da cor/ícone.

Backend: [`calendarRoutes`](../../backend/src/routes/calendarRoutes.ts), controllers, `calendarService`, `calendarModel`, `domain/calendarEvent.ts`. Há GET de eventos, POST, PATCH/DELETE `/events/:eventId`, disponibilidade e stream SSE de invalidação. O README antigo da web negava edição/exclusão; esse trecho foi substituído por links aos guias atuais.

## Datas e recorrências

Valores civis e instantes com timezone são coisas distintas. `utils/date.ts`, `utils/eventRecurrence.ts` e o domínio backend fazem conversões e expansão; não use hora local do servidor como a do usuário. All-day exige preservação do intervalo civil, inclusive limites de dias/timezones.

Frequências do contrato: daily, weekdays, weekly, biweekly, monthly, yearly e custom. `canExpandEventRecurrence` delimita o subconjunto custom reconhecido; não prometa RRULE arbitrária. A expansão é por janela e limitada, com identidade de ocorrência e limites/count/until. Não materialize infinitas ocorrências nem replique essas regras em cada visualização.

`agendaData`, selectors e layout da timeline separam leitura, domínio e colisões. A infraestrutura backend de disponibilidade usa intervalos opacos e possui stream de invalidação; isso não torna os antigos insights de tempo livre uma seção ativa da Home. Consulte os consumidores atuais antes de ativar ou refatorar.

## Privacidade e dados derivados

Evento pessoal é restrito ao proprietário; evento do casal exige membership. A migration [domínio Agenda](../../backend/supabase/migrations/202609230001_agenda_event_domain.sql) impede update comum de `scope`, `owner_user_id`, `room_id`, `user_1` e `user_2`, restringindo colunas mutáveis. Não devolva grants amplos para resolver um erro de edição. Constraints `NOT VALID` não certificam dados históricos.

Memórias, datas especiais e metas têm integrações/selectors próprios. A migration [conclusão da meta](../../backend/supabase/migrations/202610120008_monthly_goal_agenda_completion.sql) cria um evento canônico all-day/completed por meta, com vínculo único e proteção contra mutação pelo cliente. Não crie outro evento equivalente na UI. Sua presença no Git não prova instalação remota.

## Formulário e pickers

[`EventComposerModal`](../../web/src/features/agenda/EventComposerModal.tsx) mantém título, dia inteiro, início/fim, escopo, categorias, status/opções avançadas e recorrência. `presentation` opcional escolhe superfície local, com padrão `modal`.

Pelo `+`, `AgendaPage initialComposerOpen` passa `bottom-sheet`. A superfície reutiliza o BottomSheet existente, cabeçalho fixo, corpo rolável, ações sticky e adaptação de teclado por `useFinanceSheetViewport` (helper de geometria/UI, sem operações financeiras). Outros usos conservam Modal. Data/hora continuam em sheet irmão com `EventDateTimePicker`, usando o seletor de data compartilhado onde aplicável.

Nesse BottomSheet, o foco inicial vai ao botão Fechar para não abrir o teclado móvel; o título segue editável por toque/teclado. Os seletores irmãos de data e hora usam `DatePickerSurface` (sheet no móvel, popover ancorado no desktop), com os mesmos `minDate`, callback de data/hora, dia inteiro e recorrência. A visualização mensal `CalendarMonth` continua calendário de navegação de eventos, sem conversão para seletor de dia. Revalidar Back, foco e as duas apresentações simultâneas da Agenda em aparelho.

A mudança de superfície não altera domínio, payload, reminders ou persistência. Não transforme essa função interna em framework de overlays nem duplique o formulário.

## Contrato protegido do menu principal `+`

| Etapa | Proprietário |
| --- | --- |
| Seleção única e rota imediata | `AppShell.selectQuickCreateAction`, trava por ref e `navigate(..., replace: true)` |
| Background preservado | Estado de localização e `AppRouter` |
| Destino acima do menu | `CreationRouteOverlay` e portais com stacking existente |
| Descarte coberto do menu | Sinal de cobertura/término de entrada e `hideCoveredMenu` |
| Foco, Escape, Tab e scroll | `useDialogFocus`, pilha compartilhada e rota |
| Back nativo/histórico | `nativeDialogHistory` e `useAnimatedRouteBack`, coordenados com camada |

O menu antigo fica não interativo durante a apresentação; não deve reabrir ao fechar o destino. A saída considera diálogos aninhados/restauração de POP antes de atravessar histórico. Não substitua callbacks por timeouts novos nem elimine fallbacks antigos sem compreender sua finalidade.

A camada da rota está acima do menu e os portais de destino acima da rota. Picker superior deve assumir foco e Back antes do compositor. Bloqueios de scroll e restauração pertencem às infraestruturas existentes; não acrescente locks independentes que vazem após desmontagem.

## Regressão de tela preta e correção

Agenda do `+` pode coexistir com a aba montada/cacheada. Os canais são nomeados com `useId` por apresentação: `love-jt-agenda:<presentationId>` e `love-jt-agenda-memories:<presentationId>`; a aba normal conserva seus nomes. `useAgendaMemories` aceita o nome opcional.

`subscribeToRoomChanges` cria canal por nome/sala e remove o canal no cleanup. Reusar nome conflitante pode desorganizar assinaturas de instâncias concorrentes e reintroduzir a regressão. Não “simplifique” o ID nem crie nova montagem simultânea sem verificar lifecycle. [Relato da correção](../plus-menu-agenda-finance-regression.md).

O mesmo relato protege Finanças: seu reset de layout deve respeitar `initialComposerOpen`. Não resolva a apresentação da Agenda quebrando essa outra ação do menu.

## Cache e retorno — rodada local

A chave da janela primária é `agenda:<room>:<user>:primary:<window.key>`; período estendido conserva também seu intervalo. Home e Agenda com a mesma janela compartilham leitura, sem usar dados de outra janela como resultado completo. Criação pelo `+` atualiza a janela atual; save/delete na Agenda invalidam o prefixo da conta/sala antes de projetar o resultado confirmado. Filtros e recorrências continuam nos selectors existentes.

O cache de sessão usa frescor de 30s/retém leitura por até 15min. Ao ativar a Agenda ou voltar por foco/visibilidade/reconexão, o loader normal reaproveita dados recentes e revalida os antigos. Memórias da Agenda deixa de forçar GET só por haver cache ao montar; mantém invalidação de Realtime e os nomes por apresentação. Não houve alteração de identidade/cleanup de canais, SSE ou criação imediata. Dados pessoais/compartilhados continuam sob os filtros e RLS existentes, sem persistência offline. [Relatório](../love-jt-cache-performance-and-card-sheet.md).

## Lembretes e validação

`useAgendaReminders` trata capacidade/permissão/subscription; não contém motor completo de ocorrências. O worker atual ainda não aplica scope/status/recorrência avançada. [Notificações](notifications.md) separa o existente da integração histórica planejada.

Antes de declarar uma mudança validada, confira criação/edição/exclusão, recorrências reconhecidas, datas/timezones, temas, teclado, reduced motion, Back/Escape/backdrop, entrada pelo `+` com Agenda já montada e limpeza de foco/scroll. Relatos antigos não cobrem automaticamente a versão nova. Nenhum desses cenários foi executado nesta tarefa documental.
