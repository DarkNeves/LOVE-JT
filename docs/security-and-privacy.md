# Segurança e privacidade — contratos de manutenção

[Índice](index.md) · [Arquitetura](architecture.md)

Este é um mapa estático de responsabilidades e limites, não uma auditoria de segurança certificada nem confirmação do Supabase Advisor em produção.

## Identidade e autorização

O frontend atual usa Supabase Auth por e-mail/senha, recuperação e sessão persistida/refresh em `services/supabase.ts` e `SupabaseAuthProvider`. Não documente Clerk/2FA ou Google OAuth como requisito da PWA a partir do legado.

`backend/src/middleware/auth.ts` valida Bearer com `getUser`, deriva `req.user`, instala cliente autenticado em contexto por requisição e rejeita sessão inválida. O proxy em `backend/utils/supabase.ts` preserva a identidade para RLS/RPC. Service role é separado e server-side; bypass de RLS exige escopo e verificação explícitos.

O acesso reservado valida o ID retornado pelo Supabase Auth. A migration `20261225051657_restrict_love_jt_to_owner.sql` fixa uma única conta ativa na tabela privada a partir da marca administrativa anterior e da sala preservada. O ID fica no banco. HTTP, Socket.IO, download por ticket e a função de Recado usam a mesma verificação. O PostgREST verifica o ID antes de servir tabelas e RPCs, e políticas restritivas do banco somam a mesma checagem às permissões existentes de Realtime e Storage.

A rota reservada mantém login, recuperação e sessão do titular. A página pública contém a marca e a mensagem de encerramento, sem controles de entrada. Para recusar cadastros e tokens de outras contas no Supabase Auth, habilite os hooks registrados pela migration e ajuste a configuração do projeto antes do deploy. O acesso a arquivos já conhecidos por URLs públicas de um CDN segue as regras do provedor de mídia.

| Dado | Fronteira a preservar |
| --- | --- |
| Sala, Memórias, Recado, metas | Membership do casal; ações podem ter restrições adicionais por autor/operador |
| Evento pessoal | Owner autenticado; não conceder acesso ao parceiro apenas por compartilhar sala |
| Evento compartilhado | Membros autorizados; associação/owner não podem ser tomados por payload de atualização |
| Finanças pessoais/cartões/faturas | Proprietário; leitura compartilhada não deve devolver cartão privado do parceiro |
| Transação compartilhada | Owner, pagador e vínculo de crédito não são intercambiáveis |
| Contas anotadas | Owner-only, sem acesso por sala e sem efeitos contábeis |
| Assets gerenciados | Sala, uploader e vínculo ao registro validados no backend/SQL |
| Subscription push | Usuário derivado da sessão; endpoint/chaves nunca devem ser publicados |

Veja a migration `202609160001_secure_core_tables_rls.sql` e as específicas antes de mudar políticas. Helpers de membership e policies podem ter dependências recursivas: não os substitua sem rastrear consumidores. O schema vivo, grants e avisos do Advisor continuam pendentes de conferência remota.

`20261225042353_retained_room_access.sql` permite ao administrador manter uma sala existente com um único membro. A sala preservada mantém o ID e exige membership mesmo para consultar o convite. Seu código antigo não autoriza entrada e a sala fica fora da limpeza de salas temporárias. O padrão continua sendo o pareamento e a marcação requer uma ação administrativa separada após conferir as dependências.

No bootstrap, um membro autenticado pode abrir uma sala já ativa mesmo sem parceiro. A consulta de sala usa RLS e exige que a identidade da sessão corresponda ao usuário da rota. Ausência de vínculo e falha de consulta são estados diferentes. Uma sala preservada com vínculo inconsistente mostra um erro de acesso recuperável em vez de oferecer a criação de outra sala.

## Agenda e notificações: limites reais

O SQL de domínio da Agenda restringe update das colunas de propriedade/associação e contém constraints `NOT VALID`; estas não comprovam validade de todas as linhas antigas. A proteção do frontend não substitui grants/RLS.

**O worker atual `agenda-reminders` usa service role, consulta `start_time` e seleciona os dois membros da sala. Ele não lê `scope`, `owner_user_id`, `status` ou `recurrence`.** Portanto não se pode afirmar que eventos pessoais ou recorrentes tenham lembretes com a mesma privacidade/semântica da Agenda. Essa integração demanda revisão específica antes de prometer suporte completo. O payload atual inclui título do evento, relevante para privacidade na tela bloqueada. Não há confirmação de preferência de ocultação desse conteúdo.

`note-updates` tem outro contrato: token real do editor, conferência de nota/autor/versão e destinatário parceiro. Não substitua esse token por service role como identidade do usuário. Detalhes e deduplicação: [notificações](modules/notifications.md).

## Reutilização local de dados privados

O cache de sessão é somente memória do documento. Conta/saída e sala/membership são fronteiras de invalidação; a geração do contexto impede que um store antigo de crédito reapareça após sair/reingressar no mesmo casal. Serviços com caches próprios são recriados na troca de conta, e feed de perfil é limpo na mudança de sala/membros. Até o bootstrap da conta atual ser resolvido, o provider não entrega o estado pronto de uma conta/sessão anterior.

Chaves incluem owner/usuário, sala e seleção aplicável; Agenda inclui a janela primária, períodos financeiros conservam seus contratos existentes. O `ApiClient` só compartilha GETs simultâneos com a mesma URL e credencial, descartando a entrada ao finalizar; a credencial da chave permanece apenas na memória, sem logs/storage. Escritas não são deduplicadas/repetidas automaticamente. Respostas de cache invalidadas não repovoam o contexto e confirmações locais substituem leituras antigas.

401/403 em leituras do cache remove a entrada; consumidores afetados limpam/quarentenam a apresentação. Negativa de identidade/membership no bootstrap tira a árvore privada de uso. Erros transitórios podem manter dados já autorizados com o tratamento de erro existente. Isso não prova autorização atual em outra máquina: Realtime, leitura ao retornar e o servidor continuam necessários. Cache não contorna RLS nem torna saldo antigo autoritativo.

Não foi acrescentada persistência de perfil, sala, recado, eventos, metas, registros financeiros, faturas, cartões ou fotos privadas. IndexedDB/localStorage não foram tratados como criptografia; não há chave local ao lado de um suposto conteúdo protegido. Tema/layout existentes e shell Workbox continuam persistindo pelos contratos anteriores. Cache HTTP de imagens pelo navegador/CDN é distinto e não recebeu novas regras. Detalhes, classificação e limites no [relatório](love-jt-cache-performance-and-card-sheet.md).

## Mídia e Socket.IO

Memórias usa sign → upload Cloudinary → complete, com asset gerenciado e ownership. Não aceite exclusão por URL arbitrária ou assuma que uma URL Cloudinary prova propriedade. O serviço verifica membership, uploader, estado e vínculo, e confirma o recurso antes de marcá-lo pronto. Outros uploads genéricos têm contrato distinto. [Produto/mídia](modules/product.md).

A migration `20261225042438_memory_single_confirmation.sql` retira o acesso direto de exclusão de publicações e reserva a operação ao backend. A autorização deriva da sessão e do vínculo com a sala. O Cloudinary recebe somente identificadores verificados a partir dos registros armazenados. A remoção da conta interrompe o acesso ao aplicativo conforme o vínculo e a revogação de sessão. As URLs públicas de mídia anteriormente obtidas têm um ciclo de acesso próprio.

`backend/src/socket.ts` contém validação de identidade/token e associação a salas para eventos Socket.IO. Isso não prova equivalência entre todas as rotas legadas; audite cada consumer. Não envie dados pessoais financeiros por broadcast de sala.

## Segredos, logs e documentação

- Nunca versionar `.env`, tokens de sessão/OAuth, service role, passwords, VAPID privada, chaves privadas, dumps ou comunicações do casal.
- `VITE_*` é público. Chaves públicas Supabase/Cloudinary/VAPID não dispensam autorização e controles do serviço.
- Use somente nomes de variáveis e placeholders; não copie valores dos arquivos locais ou painéis para exemplos.
- Não transcreva dados financeiros reais ou categorias pessoais dos históricos. Os TXT originais permanecem fora do Git.
- Use logs sanitizados e IDs de correlação, sem conteúdo criptográfico de subscriptions. `server.ts` produz erro genérico e ID; `NODE_ENV=development` pode incluir stack, portanto produção exige configuração correta.
- `.gitignore` é uma proteção parcial, não um scanner. Revise arquivos novos e staging antes de cada commit.

Em incidente de credencial, não publique o valor em issue/changelog; a remediação operacional exige canal e autorização apropriados. Esta tarefa não encontrou motivo para alterar autenticação, banco ou secrets e não os modificou.

## Próximas verificações, sem execução nesta tarefa

Revisar políticas/grants atuais no Supabase, ownership das mídias já existentes, pipelines de lembrete por escopo, proteção de dados no lock screen e endpoints históricos não consumidos pela PWA. Não marcar esses itens como aprovados por existir documentação ou fixture antiga.
