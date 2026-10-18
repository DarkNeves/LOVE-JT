# Design System — Stage 4: seleção de datas

Auditoria estática em 17/10/2026, com revisão dos documentos das fases 1, 2
(partes 1 e 2) e 3. Escopo: reconhecer a base existente, melhorar a semântica
de seleção e consumir tokens equivalentes. Sem recriar calendários ou alterar datas.

## Estado inicial

Branch `main`. Alterações anteriores em Button.tsx, ProfilePage.tsx,
UserProfilePage.tsx, components.css, global.css e tokens.css. Os quatro documentos
anteriores e TextField.tsx estavam não rastreados. Todo esse trabalho foi preservado.
O diff contra HEAD acumula as fases anteriores; não é o diff exclusivo desta etapa.

## Arquitetura e inventário

Caminhos abaixo relativos a `web/src`. Todos os fluxos desta tabela foram apenas
auditados, exceto os atributos e estilos da base compartilhada descritos adiante.

| Implementação / consumidores | Representação e limites | Seleção, confirmação e fechamento | Apresentação e possibilidade de reuso |
| --- | --- | --- | --- |
| `components/common/LoveDatePicker.tsx`; importado por ProfilePage, ProfileOnboardingPage, MemoryComposerPage, MonthlyGoalPage e EventDateTimePicker | value string, contrato prático date-only YYYY-MM-DD; vazio permitido. min/max opcionais; dias desabilitados por comparação inclusiva de limites. pt-BR, domingo primeiro | Dia chama onChange(candidate), depois onClose; navegação de mês/ano não chama onChange. X apenas chama onClose. Sem confirmação, limpeza ou Hoje internos | section.event-picker, sem portal/dialog próprios. É a base oficial existente |
| `features/profile/ProfilePage.tsx`, nascimento e início do relacionamento | Nascimento em estado dd/mm/aaaa com birthdateStorage/birthdateDisplay na borda do picker; relacionamento YYYY-MM-DD. max=hoje local, sem min explícito. Nascimento usa quickNavigation | Abre por datePicker local e aria-expanded; escolha atualiza rascunho e fecha. Persistência ocorre nas funções de salvar/atualizar existentes, não no picker | Inline em .date-picker-field__panel. Já reutiliza LoveDatePicker; nenhuma migração necessária |
| `features/auth/ProfileOnboardingPage.tsx` | Nascimento/relacionamento YYYY-MM-DD no estado; display numérico, max=hoje local; nascimento com quickNavigation | Escolha atualiza estado, fecha; envio permanece no onboarding. Relacionamento continua opcional | Mesmo painel inline e componente. Auth permanece intocado |
| `features/memories/MemoryComposerPage.tsx` | momentDate YYYY-MM-DD, inicializado com hoje local; max=today; quickNavigation; envio usa moment_date sem conversão visual para UTC | Trigger abre BottomSheet; escolher atualiza momentDate e fecha. X da base, backdrop/voltar do sheet e botão Fechar são fechamento; não há confirmação intermediária da data | .memory-date-sheet reutiliza a base, oculta seu header e usa o header/footer do sheet; safe area e scroll já especializados |
| `features/monthlyGoals/MonthlyGoalPage.tsx`, FloatingDatePicker | completionDate YYYY-MM-DD, max=hoje local; quickNavigation | Seleção atualiza rascunho e fecha; conclusão da meta persiste pelo fluxo existente. Popover fecha por backdrop e Escape em listener próprio | Portal posicionado junto ao trigger, largura até 340 px, limites de viewport, listeners resize/scroll. Já reutiliza LoveDatePicker; não extrair overlay agora |
| `features/agenda/EventDateTimePicker.tsx` em EventComposerModal | Modo date reutiliza LoveDatePicker. minDate undefined significa hoje local; null remove min; string limita explicitamente. Criação usa hoje, edição do início usa null, fim/recorrência usam início. Hora é HH:mm | Data aplica imediatamente e fecha. Modo time tem draftTime e Concluir; fechar antes de Concluir não emite onTimeChange. Handlers do composer também ajustam datas dependentes | BottomSheet sobre Modal existente. Não migrar editor complexo nem regras de recorrência |
| `features/finance/FinanceDateField.tsx`, FinanceCalendar em FinanceTransactionSheet | YYYY-MM-DD, limites 1000-01-01/9999-12-31. Hoje vem de America/Manaus. Grade de 42 datas locais ao meio-dia, incluindo adjacentes, via financeCalendar.ts | Seleciona/fecha; Hoje escolhe a data de Manaus. Teclado tem foco móvel, setas, Home/End e PageUp/PageDown. Salvar permanece no formulário financeiro | FinanceCreditSheet, refs, disabled, erro e descrições, aria-pressed/aria-current e motion próprio. Reuso direto da base não é equivalente; migração adiada |
| FinancePeriodHeader em `features/finance/FinancePage.tsx`; mês do checklist em FinanceExpenseChecklistCard e financeChecklistMonth.ts | Períodos mensais, não seleção de dia. Date local com dia 1/meio-dia no header; checklist usa YYYY-MM-01 e mês atual de Manaus. Limites de navegação 1000–9999 | Setas mudam filtros/consulta do domínio; não há confirmar/cancelar de picker | Manter seletores de período, financeMonthRange, competência e consultas locais ao domínio |
| `features/finance/FinanceCreditComposer.tsx` e campos de recorrência/vencimento em FinanceTransactionSheet | Fechamento/vencimento são números de dia do mês com inputMode numeric; não são uma data completa | Parsing, validação, envio e efeitos em ciclos pertencem ao domínio | Não substituir por date picker, nem alterar fechamento/competência |
| `features/agenda/CalendarMonth.tsx`, AgendaTimelineViews.tsx e AgendaListView.tsx em AgendaPage | Calendário de eventos/ocorrências, seleção de dia e cursor de mês/semana/dia; agrupamentos consideram timezone dos eventos | Navegação, swipe, eventos, memórias, datas especiais e abertura de detalhes | Aplicação de calendário de domínio, não um campo de formulário. Permanece específica da Agenda |

## Contrato do LoveDatePicker — preservado

```ts
value: string;
onChange: (value: string) => void;
onClose: () => void;
title?: string;
min?: string;
max?: string;
quickNavigation?: boolean;
```

- Estado selecionado é controlado pelo pai; mês visível e visão days/months/years
  são locais. Valor vazio não seleciona dia e abre inicialmente no mês de hoje local.
- min/max restringem dias e a navegação existente. Não há predicate de dias
  indisponíveis, intervalos múltiplos ou seleção de período. Não foi identificada
  necessidade de acrescentá-los aos consumidores simples atuais.
- quickNavigation já oferece páginas de 12 anos, escolha de mês e volta aos dias;
  sem essa opção, os botões laterais navegam meses. Formatação pt-BR já existente.
- O dia confirmado é emitido imediatamente, antes do fechamento. Fechar sem escolher
  não emite valor; não significa rollback do formulário externo. Não foram criados
  botões Confirmar/Cancelar/Limpar/Hoje na base.
- A apresentação continua inline, em popover ou sheet conforme o consumidor.
  A base não ganha responsabilidade por backdrop, histórico, foco global ou salvamento.

## Decisão arquitetural e adoção

Manter e estender apenas LoveDatePicker. Não criar JTDatePicker, wrapper de data
genérico, nova biblioteca ou segunda implementação de tema.

Há duplicação de cabeçalhos, grades de dias, navegação mensal, formatters e triggers
entre a base, FinanceCalendar e CalendarMonth. As diferenças de contrato são reais:
Hoje em Manaus, teclado/foco móvel, adjacentes, motion, eventos e ciclos financeiros.
Não remover essa duplicação por semelhança visual.

Nenhum consumidor migrado. Os candidatos simples de Perfil/Configurações já usam
LoveDatePicker. Migrar Finanças, Agenda completa ou editores complexos para produzir
uma demonstração violaria o limite de risco desta etapa. Os consumidores existentes
recebem as melhorias da base sem alterar imports, props ou handlers.

## Implementação efetiva

Somente `components/common/LoveDatePicker.tsx` e `styles/pages.css` foram modificados:

- Adicionado aria-pressed aos botões de dia, mês e ano, com as mesmas expressões
  booleanas já usadas por className=is-selected. A seleção passa a ser exposta por
  semântica, mantendo os botões nativos e sua aparência.
- X e chevrons decorativos receberam aria-hidden=true; os nomes dos botões de fechar
  e navegar continuam nos aria-label existentes.
- O CSS local passou a consumir tokens já disponíveis: --space-2/4/6/7/8/10,
  --border-width-thin, --font-size-supporting e --font-weight-semibold.
  Nenhum token foi criado ou alterado.

Permanecem iguais padding de 10 px, borda de 1 px, gaps, margens, peso 600 e tamanho
de 0.78rem do cabeçalho mensal. Superfícies, acento, bordas e texto já usavam tokens
semânticos. Raios e dimensões sem token apropriado permanecem literais; não se
reutiliza um token de outro papel nem se altera 34/36/42 px para impor 44 px.
Os overrides de 44 px dos sheets existentes continuam intactos.

Não há nova animação no picker; motion do popover e regras globais reduced motion
continuam existentes. Não houve alteração de seletor, especificidade, ordem ou
estrutura DOM; os seletores CSS de aria-pressed encontrados são específicos de
Finanças/filtros da Agenda e não se aplicam aos botões de LoveDatePicker.

## Datas, UTC e fuso — achados da auditoria

- `utils/date.ts`: parseDateOnly valida ano com quatro dígitos a partir de 1000,
  mês/dia e anos bissextos via daysInMonth. Também aceita um sufixo T... legado,
  mas isso não torna timestamp equivalente ao contrato do picker.
- LoveDatePicker compara min/max e seleção por strings originais. Os consumidores
  devem continuar entregando YYYY-MM-DD canônico. Um timestamp aceito pelo parser
  pode não coincidir com o candidato na seleção/comparação; não houve normalização
  especulativa de valores ou persistência nesta etapa.
- A base usa Date local para construir o mês e determinar o dia da semana.
  O aria-label do dia usa a data local às 12h. Ela não converte o candidato por
  new Date('YYYY-MM-DD').toISOString() para emitir a seleção.
- localDateInputValue lê componentes locais. formatDateOnly usa componentes
  parseados com Date.UTC e Intl com timeZone UTC por padrão; isso serve à
  apresentação date-only sem transformar o valor armazenado em instante.
- Eventos são outro contrato: EventComposerModal usa dateTimeInputValuesInTimeZone
  e dateTimeInTimeZone, converte para instante/ISO e verifica round-trip. Recorrência,
  fim e all-day possuem regras existentes que permanecem intocadas.
- Finanças mistura de forma intencional contratos de dia, número de dia e mês de
  competência. FinanceCalendar usa meio-dia local para geração e hoje em Manaus;
  checklist também resolve mês em Manaus, enquanto FinancePeriodHeader mantém seu
  cursor local existente. Não unificar esses relógios nesta etapa.
- daysInMonth trata fevereiro e anos seculares; Date normaliza viradas de mês/ano.
  Não foi adicionada aritmética de milissegundos de 24h nem conversão UTC nova.
  DST e datas civis históricas precisam de validação por fuso; meio-dia não constitui
  garantia universal para todos os calendários/fusos históricos.
- Limites inválidos/invertidos e valor inicial fora do intervalo não têm um contrato
  novo de clamp/erro. A base pode iniciar no mês do valor/hoje, e a navegação de dias
  sem limites explícitos não impõe os mesmos guardas 1000/9999 de FinanceCalendar.
  Esses pontos foram documentados, sem alterar regras de seleção globalmente.

## Interação, acessibilidade e overlays

- Teclado existente: Tab/Shift+Tab percorrem botões habilitados; Enter/Espaço ativam
  controles nativos. Não havia grade ARIA com roving tabindex ou navegação por setas
  na base e isso não foi acrescentado. O teclado especializado de Finanças permanece.
- Datas mantêm rótulos completos pt-BR, disabled nativo e a indicação visual existente;
  aria-pressed é a melhoria implementada de estado selecionado. Não foi adicionado
  aria-current, Hoje, anúncio live ou um novo padrão de teclado sem necessidade revisada.
- Foco visível continua sob :focus-visible global, com outline de 2 px e cor de controle.
  A base não chama focus, não restaura trigger, não instala listeners nem intercepta Escape.
- Painéis inline de Perfil/onboarding abrem e fecham por estado do consumidor e X;
  não possuem uma política comum própria de backdrop/Escape/restauração. Popover de
  Metas tem Escape/backdrop próprios. Sheets de Agenda/Memórias/Finanças reutilizam
  foco, Escape, voltar e scroll lock da infraestrutura existente.
- Foco após trocar months/years para days, fechar rapidamente ou desmontar um wrapper
  depende da estrutura do consumidor. O risco de limpeza de foco antes do término
  de presença registrado no Stage 3 continua sendo assunto do Stage 5.
- A base limita largura/overflow, mas não é um overlay safe-area-aware por si só.
  Env(safe-area-inset-*), dvh e scroll vêm dos sheets; o popover de Metas usa margens
  de viewport próprias. Nenhum desses mecanismos foi redesenhado.

O contraste e os alvos menores já existentes não foram certificados por inspeção
estática. Nenhuma ampliação visual ou regra global nova foi aplicada.

## Performance e verificações

Sem dependências, estado, efeitos ou listeners novos. A grade continua memorizada
por mês, com até 37 posições (dias mais espaços iniciais), ou 12 meses/anos por vez.
Os atributos novos usam os mesmos predicados existentes. Nenhum custo de animação,
lista extensa, cálculo financeiro ou ocorrência foi introduzido.

Verificações executadas:

- `git status --short`, `git branch --show-current`, `Get-Content` e `rg`:
  estado inicial, documentação, APIs, estilos, helpers, consumidores e contratos.
- `git diff -- ...`: revisão das duas mudanças em fontes existentes.
- Captura inicial e comparação textual de LoveDatePicker: retirar somente os três
  atributos aria-pressed e aria-hidden dos três ícones reproduz o fonte inicial,
  desconsiderando finais de linha. API, estado, efeitos, cálculos, limites e callbacks
  permanecem idênticos.
- Expansão textual dos tokens usados em pages.css: hash SHA-256 normalizado idêntico
  ao CSS inicial. Isso confirma equivalência de literais, não renderização visual.
- Hashes SHA-256 (`Get-FileHash`) de todos os fontes de web/src e documentos anteriores:
  somente LoveDatePicker.tsx e pages.css mudaram. Tokens, helpers, consumidores,
  lógica financeira/Agenda, overlays e todas as alterações anteriores intactos.
- Busca por seletores CSS de aria-pressed: nenhum seletor encontrado passa a estilizar
  os novos atributos no LoveDatePicker.
- `git diff --check`: saída 0, sem erros de whitespace; apenas avisos Git de
  normalização LF/CRLF em arquivos modificados. Documento novo sem whitespace no
  fim das linhas.

Essas são inspeções estáticas, sem executar o código de seleção ou um motor CSS.
Builds, typechecks, testes, servidores, browsers e emuladores não foram executados.
Nenhuma confirmação visual, de runtime ou de leitor de tela foi realizada.

Quando autorizado: `npm --prefix web run typecheck`, `npm --prefix web run build` e
validação manual dos consumidores já existentes. Conferir valor vazio, min/max,
seleção/fechamento, quickNavigation, fevereiro bissexto, viradas de ano, Tab/foco,
leitor de tela, temas/acento, viewport e reduced motion. Esses comandos não foram
executados nesta etapa. Não há script de testes declarado em web/package.json.

## Pendências e recomendações

Stage 4 conclui este recorte seguro; não se declara migração global ou paridade entre
todos os calendários. Pendentes: eventual contrato explícito para limites inválidos,
seleção fora do intervalo, teclado avançado e padronização de triggers, cada um
dependendo de consumidor concreto e validação própria.

Stage 5 deve revisar foco inicial/restaurado, Escape/voltar, cliques repetidos,
presença e dados durante saída, overlays aninhados, teclado móvel, safe areas e
scroll. Não generalizar o popover de Metas nem trocar os wrappers antes dessa revisão.
Datas financeiras, faturamento, competência, recorrência e mês/semana/dia/lista da
Agenda permanecem especializações de domínio.

Backend, APIs, Supabase, banco, autenticação, permissões, regras de Agenda/recorrência,
finanças, PWA/SW, notificações, lembretes, navegação, gestos e `/frontend` intactos.
Sem instalação, commit, push, deploy ou migração de banco.
