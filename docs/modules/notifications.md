# Notificações e lembretes — existente e parcial

[Índice](../index.md) · [Agenda](agenda.md) · [PWA](pwa.md) · [Segurança](../security-and-privacy.md)

## Dois fluxos distintos

| Fluxo | Disparo / autenticação | Destinatários |
| --- | --- | --- |
| Recado | API salva nota e chama `note-updates` com Bearer real do editor | Parceiro elegível da sala e subscriptions correspondentes |
| Agenda | Cron/pg_net chama `agenda-reminders` com `x-cron-secret` | Atualmente membros da sala do evento; integração de escopo/recorrência incompleta |

Ambos usam Web Push/VAPID, tabelas de subscription/delivery e o worker integrado ao Workbox. Não confundir a **Etapa 8 histórica de notificações**, proposta em 08/10/2026, com a **Stage 8 do Design System**, encerrada posteriormente com limitações.

## Permissão e subscriptions

[`useAgendaReminders`](../../web/src/features/agenda/useAgendaReminders.ts) detecta Service Worker, PushManager e Notification. Ao montar, verifica subscription e a sincroniza quando existente, sem pedir permissão automaticamente. `activate()` é a ação que chama `Notification.requestPermission` quando necessário, obtém chave pública, registra subscription e trata default/denied/unsupported/error.

O serviço web usa `/notifications/web-push-public-key` e POST/DELETE `/notifications/web-subscriptions`. O backend deriva usuário da sessão; não aceitar identidade enviada livremente pelo cliente. Subscription recém-criada é desfeita se seu registro falha. Chaves `p256dh`/`auth` e endpoints são material sensível, não conteúdo documental.

Não solicitar permissão durante splash/boot/restauração da sessão. Capacidade da API, subscription salva e notificação entregue são estados diferentes. Não há garantia de Web Push nativo em um futuro wrapper Capacitor.

## Recado: persistência primeiro

[`notesService.saveNote`](../../backend/src/services/notesService.ts) valida membership, faz upsert e só então tenta push. Falha de push é capturada: não deve desfazer nem rejeitar o recado já salvo.

`pushNotificationsService` encaminha token real para [`note-updates`](../../backend/supabase/functions/note-updates/index.ts). A função valida usuário, nota/sala/autor/`updated_at`, identifica o parceiro e filtra subscriptions expiradas. Claim usa conflito `note_id,note_updated_at,subscription_id` com duplicatas ignoradas. Falhas de envio liberam claims conforme o cleanup; respostas 404/410 removem subscriptions inválidas.

O payload atual é curto, sem conteúdo do recado, e aponta para `/app/home?focus=shared-note`. A versão exata é validada para evitar enviar em nome de uma edição diferente. Preservar identidade evita a regressão histórica de usar service role como se fosse o editor. A configuração VAPID subject também teve correção histórica; não copiar um valor real dos relatórios.

## Agenda: pipeline atual

Fontes: [`agenda-reminders`](../../backend/supabase/functions/agenda-reminders/index.ts), migrations de [minutos](../../backend/supabase/migrations/202609120001_agenda_minute_reminders.sql) e [header de cron](../../backend/supabase/migrations/202609120002_agenda_cron_custom_header.sql).

- Offsets atuais: **1440, 1200, 960, 420, 180, 30, 15 e 0 minutos**. Não substituir por uma lista ilustrativa de prompts antigos.
- SQL configura job minutely via `pg_cron`/`pg_net`; Vault armazena `agenda_reminder_function_url` e `agenda_reminder_cron_secret`. Atividade real do cron não foi verificada nesta tarefa.
- A função compara `AGENDA_REMINDER_CRON_SECRET` ao header `x-cron-secret`, usa service role para consultas e VAPID server-side. Gateway/secrets reais precisam ser conferidos antes de publicar.
- Seleciona eventos em janelas de `start_time`, com tolerância de dois minutos. Leituras transitórias têm retry limitado.
- Faz claim por `event_id,user_id,subscription_id,minutes_before`; `event_start_time` é armazenado, mas não integra essa chave de conflito. Não documentar como deduplicação completa por ocorrência recorrente.
- Reconcilia claim após falha ambígua; envia em lotes de 20, TTL 300; limpa claims falhos e subscriptions inválidas. Essa estratégia reduz duplicidade, mas não prova entrega exatamente uma vez em todo tipo de crash.
- O payload inclui título do evento, tag e deep link `/app/agenda?event=...`.

## Lacunas confirmadas, sem correção nesta tarefa

O worker consulta somente ID, sala, membros legados, título, início e timezone. Ele **não consulta `scope`, `owner_user_id`, `status` ou `recurrence`**, e escolhe os membros atuais da sala. Logo:

1. A privacidade de evento pessoal não pode ser considerada garantida pelo pipeline de lembrete. Service role não herda automaticamente a filtragem RLS da leitura do usuário.
2. Cancelamento/completed e ocorrência de uma série não são interpretados como no domínio avançado da Agenda.
3. Não há preferência individual de offsets por evento demonstrada por esse contrato.
4. Alterar horário não significa redefinir todo delivery já registrado; a chave não contém início/ocorrência.
5. Título no lock screen e eventual preferência de ocultação precisam de decisão/revisão próprias.

O histórico contém um prompt para completar essa integração e registra que uma implementação antiga foi deixada fora de um merge. Não reaplicar essa branch cegamente, nem marcar a etapa como concluída só porque o hook e a função existem. Uma próxima tarefa deve desenhar autorização, ocorrências, all-day/timezone, deduplicação e lifecycle sobre o fonte atual, sem quebrar o pipeline validado anteriormente.

## Worker e evidência

[`push-sw.js`](../../web/public/push-sw.js) recebe payload, chama `showNotification` e, no clique, navega/foca cliente da mesma origem ou abre janela. É importado pelo worker Workbox existente; não registre outro SW para push. [Atualização PWA](pwa.md) tem coordenação independente de build/reload que deve ser preservada.

Os históricos relatam push de Recado recebido e lembrete de 15 minutos recebido em Android, além de cron HTTP 200. São evidências históricas parciais, não teste atual de todos os offsets, recorrências, privacidade ou aparelhos. A tarefa documental não enviou push, não consultou banco remoto, não alterou cron/secrets e não publicou funções.
