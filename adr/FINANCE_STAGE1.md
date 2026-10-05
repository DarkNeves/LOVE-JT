# Finanças — Etapa 1: fundação de dados e segurança

Implementação local e revisão estática em 03/10/2026. A migration não foi
aplicada ao Supabase e os cenários abaixo não foram executados em banco.
Nenhum build, servidor ou teste de integração foi iniciado.

## Arquitetura encontrada antes das alterações

- A aplicação web usa Supabase Auth (`SupabaseAuthProvider`), apesar da referência
  histórica a Clerk no README. O backend valida o Bearer token com
  `supabaseAuth.auth.getUser`, atribui `req.user.id` e mantém o JWT em um cliente
  Supabase por requisição via `AsyncLocalStorage` (`backend/utils/supabase.ts`).
- Os models usam o proxy desse cliente. RLS permanece ativa; `service_role` é
  usado apenas em operações administrativas já existentes, nunca em Finanças.
- O casal é `public.room`, com `room_id text`, `user_1` e `user_2`. As identidades
  da aplicação são `public.users.user_id text`, equivalentes a `auth.uid()::text`.
  Entidades recentes usam UUID com `gen_random_uuid()`.
- A migration `202609160001_secure_core_tables_rls.sql` fornece
  `is_room_member(text)` e os RPCs de entrada/saída do casal. Agenda acrescenta
  escopo em `202609230001_agenda_event_domain.sql`. Seu owner nulo para eventos
  compartilhados **não** foi reproduzido: Finanças sempre possui proprietário.
- Migrations versionadas ficam em `backend/supabase/migrations`. O padrão de
  integração é routes → controllers → services → models, tipos TypeScript no
  backend e contratos web em `web/src/types/domain.ts`.
- Datas civis já existem em aniversário, `moment_date` e mês das metas. Agenda
  usa instantes e timezone explícito porque trabalha com horários. Auditoria
  usa `timestamptz`. Perfil fornece `touch_user_profile_updated_at()`, cujo corpo
  genérico apenas atribui `NEW.updated_at := now()`; ele foi reutilizado sem alteração.
- Sair do casal limpa um integrante sem excluir o room. A exclusão administrativa
  existente se limita a rooms solo/temporários; posts, notas, metas e mídia usam
  `ON DELETE CASCADE` para o room e vários autores usam `ON DELETE RESTRICT`.

## Arquivos

Criados:

1. `backend/supabase/migrations/202610030001_finance_foundation.sql`
2. `backend/src/types/finance.ts`
3. `backend/src/domain/finance.ts`
4. `backend/src/models/financeModel.ts`
5. `backend/src/services/financeService.ts`
6. `backend/src/controllers/financeController.ts`
7. `backend/src/routes/financeRoutes.ts`
8. `web/src/services/finance.ts`
9. `adr/FINANCE_STAGE1.md`

Alterados:

1. `backend/src/server.ts`: monta `/finance` com o middleware de autenticação existente.
2. `web/src/types/domain.ts`: contratos financeiros.
3. `web/src/services/AppServicesProvider.tsx`: disponibiliza `finance`, sem buscar dados na montagem.

## Migration e tabelas

`202610030001_finance_foundation.sql` é aditiva e transacional. Depende das
migrations existentes de Home, RLS e Perfil. Cria tabelas novas sem `IF NOT EXISTS`
para falhar, com rollback, se houver estruturas homônimas inesperadas; não assume
que uma tabela criada manualmente tenha constraints/policies seguras.

- `finance_transactions`: UUID, room, proprietário obrigatório, tipo, escopo,
  título, categoria opcional, centavos, moeda, dia financeiro, observação e auditoria.
- `finance_categories`: UUID, código estável, nome, tipo aceito, ordenação,
  auditoria e campos nullable de room/owner/scope reservados para categorias futuras.
  O catálogo inicial tem 17 registros; “Outros” é único e possui `type = both`.
  “Presentes” (despesa) e “Presente” (entrada) têm códigos distintos.

Não existe grant ou policy de escrita de categorias para `authenticated`.
Categorias personalizadas precisarão de uma implementação autorizada em etapa
própria; os campos e as regras de leitura/vinculação já comportam esse recurso.

## Constraints e integridade

Além de PKs, `NOT NULL` e FKs:

- Transações: `type` limitado a `income/expense`; `scope` a `personal/couple`;
  título entre 1 e 160 caracteres após `btrim`; `amount_cents bigint` positivo e
  no máximo `9007199254740991`; moeda com três letras maiúsculas, default `BRL`;
  `occurred_at date` entre 1000-01-01 e 9999-12-31; notes nullable, até 2000 caracteres.
- Categorias: código com 1–50 caracteres no padrão slug; nome entre 1 e 80;
  `type = income/expense/both`; ordenação não negativa; propriedade totalmente
  nula para catálogo global ou room/owner/scope totalmente preenchidos para categoria customizada.
- `finance_transactions_validate_category`: valida categoria existente e visível,
  tipo compatível, mesmo room quando customizada e proprietário quando pessoal.
  Uma transação compartilhada não aceita categoria pessoal. Executa como o caller,
  sob RLS; não é `SECURITY DEFINER`.
- `finance_categories_protect_used`: impede reclassificar tipo/propriedade/escopo
  de uma categoria já utilizada. Nome e ordenação continuam alteráveis pelo administrador.
- Os dois triggers de auditoria reutilizam `touch_user_profile_updated_at()`.

FKs:

- Room → transações/categorias customizadas: `ON DELETE CASCADE`, seguindo o
  ciclo de vida existente. Excluir efetivamente um room exclui também seus dados
  financeiros, inclusive pessoais; sair dele não exclui dados. Não há nova rotina
  de exclusão ou retenção. A limpeza de um room temporário também tem essa consequência.
- Usuário → owner: `ON DELETE RESTRICT`, seguindo posts/metas; não apaga histórico silenciosamente.
- Categoria → transação: `ON DELETE NO ACTION DEFERRABLE INITIALLY DEFERRED`.
  Uma categoria utilizada não pode ser removida isoladamente. A checagem no commit
  permite as cascatas de room removerem categorias e transações em qualquer ordem.

## Índices

| Índice | Finalidade |
| --- | --- |
| `finance_transactions_owner_date_idx` `(owner_user_id, room_id, occurred_at DESC, id DESC)` | Meu, incluindo compartilhadas do próprio usuário; mês e paginação estável. Também suporta FK do owner. |
| `finance_transactions_couple_date_idx` `(room_id, occurred_at DESC, id DESC) WHERE scope = 'couple'` | Nós, somente compartilhadas, por intervalo. |
| `finance_transactions_room_date_idx` `(room_id, occurred_at DESC, id DESC)` | Consultas gerais por room/data e FK do room, incluindo pessoais. |
| `finance_transactions_category_idx` `(category_id) WHERE category_id IS NOT NULL` | FK, proteção de categoria utilizada e filtros futuros por categoria. |
| `finance_categories_system_code_idx` UNIQUE `(code) WHERE room_id IS NULL` | Evita duplicar códigos do catálogo global. |
| `finance_categories_owner_code_idx` UNIQUE `(room_id, owner_user_id, code) WHERE room_id IS NOT NULL` | Evita duplicação por proprietário/room e suporta FK do room. |
| `finance_categories_owner_idx` `(owner_user_id) WHERE owner_user_id IS NOT NULL` | FK e leitura de categorias pessoais futuras. |

Não há índice isolado em `type`/`scope`: baixa cardinalidade. O intervalo mensal
reduz as linhas antes de filtros futuros; novos índices devem partir de consultas
e planos reais, não de todas as combinações possíveis.

## RLS e grants

Policies novas, todas dirigidas a `authenticated`:

| Policy | Regra |
| --- | --- |
| `finance_categories_select_visible` | Catálogo global; categoria pessoal do owner; categoria compartilhada de room do qual o caller é integrante. |
| `finance_transactions_select_visible` | Pessoal: somente owner. Compartilhada: integrante atual do room. |
| `finance_transactions_insert_owner` | Owner igual a `auth.uid()::text` e integrante do room. |
| `finance_transactions_update_owner` | Apenas owner; destino pessoal ou, para compartilhar, integrante atual do room. |
| `finance_transactions_delete_owner` | Apenas owner. |

O banco deriva `owner_user_id` de `auth.uid()::text`. O grant de INSERT não inclui
owner: mesmo um INSERT direto tentando explicitá-lo é negado. A policy também
confere o owner gerado. A API rejeita campos fora da allowlist em vez de aceitar
um owner enviado pelo cliente.

Os grants de UPDATE permitem somente `type`, `scope`, `title`, `category_id`,
`amount_cents`, `currency`, `occurred_at` e `notes`. `id`, `room_id`,
`owner_user_id`, `created_at` e `updated_at` ficam protegidos. A aplicação não
recebe `TRUNCATE`, escrita em categorias ou qualquer acesso financeiro anônimo.
Os defaults geram identidade e auditoria; o trigger atualiza `updated_at`.

Compartilhar não altera propriedade. Meu consulta owner, incluindo as próprias
movimentações compartilhadas; Nós consulta somente `scope = couple`. O parceiro
vê compartilhadas, mas UPDATE/DELETE não encontram suas linhas por causa da RLS.
Na API isso gera 404 genérico; SQL direto normalmente afeta zero linhas, sem
necessariamente gerar uma exceção. Grants ou `WITH CHECK` violados geram erro.

Após `couple → personal`, consultas seguintes do parceiro não retornam o registro.
Após `personal → couple`, integrantes atuais podem lê-lo. Ambas as mudanças
exigem owner; compartilhar exige participação atual no room. Dados já vistos
antes da alteração não podem ser retroativamente retirados do dispositivo.

A leitura pessoal permanece disponível ao owner após sair do room, conforme a
regra solicitada. A leitura compartilhada segue os integrantes **atuais** do room,
inclusive para o criador: ao sair, ele perde a leitura das compartilhadas daquele
room. UPDATE/DELETE também dependem da visibilidade SELECT do PostgreSQL.
Um novo integrante do mesmo room segue a política de compartilhamento existente.

O backend financeiro mantém o JWT normal e não usa `service_role`. Como no resto
do Supabase, `service_role`/administradores são acesso confiável e podem contornar
RLS; isso não representa uma permissão entregue ao cliente.

## Contrato mínimo da API

Todos os endpoints ficam sob `/finance` com Bearer token validado, envelope
`{ data: ... }` e `Cache-Control: private, no-store`/`Vary: Authorization`.

- `GET /categories?room_id=...`: catálogo global mais categorias visíveis daquele room.
- `GET /transactions?room_id=...&view=mine|couple&from=2026-10-01&to=2026-11-01`:
  intervalo obrigatório, início inclusivo/fim exclusivo, até 366 dias;
  `limit` default 50, máximo 200; `offset` default 0, inteiro não negativo seguro;
  resposta `{ transactions, next_offset }`. Ordena por `occurred_at DESC, id DESC`.
- `POST /transactions`: room, type, title, amount_cents e occurred_at obrigatórios.
  Scope default personal, currency default BRL; category_id e notes opcionais.
  Não recebe owner, id ou auditoria.
- `PATCH /transactions/:transactionId`: somente campos editáveis; não recebe room/owner/auditoria.
- `DELETE /transactions/:transactionId`: somente owner; resposta 204.

Os validators conferem datas reais, enums, UUIDs, limites de texto e
`Number.isSafeInteger(amount_cents)`. Valores negativos, zero, decimais,
strings monetárias e datas com horário são rejeitados. Room continua texto.
Consulta parametrizada evita interpolar room em expressão PostgREST `.or()`.

`occurred_at` representa um dia financeiro, alinhado às datas civis existentes.
Não usar `new Date(occurred_at)` seguido de formatação no fuso local: isso pode
recuar o dia. Na UI futura, usar os helpers existentes `parseDateOnly`/
`formatDateOnly`; o mês deriva diretamente da data civil. Os timestamps de
auditoria continuam instantes em `timestamptz`.

Não foi adicionada `recurrence_id`: sem tabela de recorrências, uma coluna UUID
sem FK permitiria referências órfãs. A etapa correspondente deve adicionar a
coluna nullable com sua FK, sem reescrever o histórico. Não existe automação de
recorrência ou parcelas.

## Revisão estática final

| Caso solicitado | Proteção verificada no código; não executada em banco |
| --- | --- |
| 1. Despesa pessoal de Israel | SELECT exige owner; Thiago não satisfaz a policy. |
| 2. Despesa compartilhada de Israel | SELECT usa os integrantes do room; owner obrigatório continua Israel. |
| 3. Thiago tenta editar | UPDATE exige owner e o model acrescenta filtro de owner. |
| 4. Thiago tenta excluir | DELETE exige owner e o model acrescenta filtro de owner. |
| 5. Cliente falsifica owner | API rejeita campo; grant de INSERT não inclui owner; default e RLS derivam/conferem a sessão. |
| 6. Compartilhada vira pessoal | Nova linha segue policy pessoal; parceiro perde acesso em consultas seguintes. |
| 7. Despesa de 10000 centavos | BIGINT positivo, sem inversão de sinal; type permanece expense. |
| 8. Criada em novembro, ocorrida em outubro | Busca utiliza occurred_at no intervalo de outubro, nunca created_at. |

Também foram revisados troca de room/identidade, grants públicos/anon,
ausência de TRUNCATE, categoria incompatível ou privada do parceiro,
FKs/cascatas, datas inválidas/fuso, precisão monetária, erros sem exposição
de detalhes privados, limites da listagem, ausência de broadcasts financeiros
e reutilização dos helpers existentes. Nenhuma vulnerabilidade de alta confiança
foi identificada no fluxo financeiro na revisão estática.

Validação executada: leitura de arquivos, inspeção do diff e `git diff --check`.
Sem validação de execução SQL/TypeScript. A documentação PostgreSQL consultada
para grants por coluna e combinação de RLS foi
[Row Security Policies](https://www.postgresql.org/docs/current/ddl-rowsecurity.html)
e [GRANT](https://www.postgresql.org/docs/current/sql-grant.html).

## Validação sugerida antes da Etapa 2

1. Aplicar a migration em ambiente de homologação com as migrations anteriores
   já aplicadas, pelo fluxo Supabase atual. Não foi aplicado nada ao banco remoto.
2. Com sessões reais dos dois integrantes e de um terceiro usuário, executar
   os oito casos tanto na API quanto diretamente no PostgREST. Incluir anon,
   room de terceiro, falsificação de owner, tentativa de mudar room/id/auditoria,
   valores inválidos, categoria de tipo errado e limites de datas.
3. Conferir a troca de escopo nos dois sentidos, SELECT com owner/room/scope,
   UPDATE/DELETE com zero linhas quando negados, `updated_at` gerado pelo trigger
   e exclusão de um room descartável com categorias e transações em homologação.
4. Para validar tipos, executar dentro de `backend` o comando
   `npx tsc --noEmit -p tsconfig.json` e dentro de `web` o comando
   `npx tsc --noEmit -p tsconfig.app.json`: verificam contratos sem gerar build.

Pendências futuras: interface da Etapa 2 e resumo mensal no banco por intervalo,
owner/scope e **moeda**, sem somar moedas diferentes nem carregar todo o histórico.
Somas podem exceder o limite seguro de uma transação: usar agregação exata SQL
e transporte decimal/string quando necessário. Paginação por offset é a base
simples desta etapa; avaliar cursor se o volume ou edições concorrentes exigir.
Categorias customizadas precisam de grants/policies de escrita e revisão de
integridade própria; recorrências precisam de sua tabela/FK. Não foram implementadas
interfaces, gráficos, relatórios, orçamento, metas, notificações ou a Etapa 2.
