# Finanças — Etapa 2: shell visual e navegação

Implementação e revisão estática em 03/10/2026. Nenhum servidor, build, emulador,
typecheck ou script de testes foi executado. A migration da Etapa 1 já foi
aplicada ao Supabase, conforme informado pelo usuário; esta etapa não altera o banco.

## Arquivos desta etapa

Criados:

- `web/src/features/finance/FinancePage.tsx`
- `adr/FINANCE_STAGE2.md`

Alterados:

- `web/src/components/navigation/mainTabs.ts`
- `web/src/components/navigation/BottomNavigation.tsx`
- `web/src/layouts/MainTabPage.tsx`
- `web/src/router/AppRouter.tsx`
- `web/src/styles/pages.css`
- `web/scripts/tab-swipe-checks.cjs`

As alterações locais preexistentes da Etapa 1 e o arquivo temporário do CLI
Supabase foram preservados. Nenhuma dependência foi adicionada ou alterada.

## Integração

A rota é `/app/finance`. A ordem de abas é Início → Memórias → Agenda → Finanças
→ Perfil. O `+` global continua entre Memórias e Agenda, com a ação original.
Finanças usa o ícone `Wallet` da biblioteca Lucide já instalada.

`MAIN_TABS` continua sendo a fonte de verdade para navegação inferior e swipe.
`MainTabPage` reconhece a nova página, inclusive quando montada como preview;
`AppRouter` registra a rota no mesmo AppShell autenticado. A barra calcula suas
colunas pelo número de itens, agora seis incluindo o botão global, para não
empurrar Perfil para outra linha.

`AppShell.tsx` não foi alterado. Sua seleção de vizinhos, slots com keys,
tratamento touch/pointer, scroll elástico, compensação vertical, resize e
pinch continuam existentes. O segmented control apenas usa o marcador
`data-tab-swipe-ignore` já reconhecido para impedir disputa de gestos na sua
área; o restante da página participa do swipe normal.

## Reutilização visual

- `PageHeader`: mesmo título/tipografia premium das páginas existentes.
- `PageTransition`: entrada curta e tratamento existente de movimento reduzido.
- `HomeSection`: cards com os mesmos raios, superfícies, bordas, sombras e cabeçalhos.
- `EmptyState`: categorias e movimentações vazias, sem imagens ou dados fictícios.
- `Button` e `.icon-button`: adicionar e navegação de mês.
- `.agenda-mode-switch` e seu indicador: linguagem visual do segmented da Agenda;
  ajustes locais limitam Finanças a duas opções.
- `handleRadioGroupKeyDown`: navegação de teclado já usada em Perfil.
- `useSessionBootstrap`: parceiro disponível na sessão, sem nova consulta de perfil.

O segmented da Agenda está embutido no componente `AgendaShell` e tem quatro
modos específicos. Não existe um componente comum equivalente que aceite Nós/Meu.
Foram reutilizados seus estilos e o helper de teclado, sem refatorar a Agenda.
Não existe um toast compartilhado adequado. Nenhum sistema novo foi introduzido.

## Componentes e estado

Somente `FinancePage` é exportado. `FinancePeriodHeader` e `FinanceSummaryCard`
são componentes internos no mesmo arquivo. O card do casal e os estados vazios
usam diretamente os componentes existentes, evitando fragmentação.

- `selectedMonth`: inicializado a partir de `new Date()` no fuso do dispositivo,
  normalizado para o primeiro dia ao meio-dia local. Somar/subtrair um mês com
  `new Date(year, monthIndex + offset, 1, 12)` atravessa anos e fevereiro sem
  depender do último dia do mês anterior.
- O rótulo usa `Intl.DateTimeFormat('pt-BR')`. A linha possui três colunas
  `44px / minmax(0, 1fr) / 44px`: o centro coincide com o centro da página,
  independentemente das setas. As extremidades 1000/9999 seguem o intervalo de
  datas da fundação, sem modificar a Etapa 1.
- `selectedView`: inicia em `couple` (Nós); usa `mine` para Meu, alinhado ao
  contrato existente `ListFinanceTransactionsInput['view']`.
- Nós mostra “No casal”, com “Você” e `partner.username`; fallback “Seu amor”.
  Meu remove esse card do DOM, sem reservar espaço. Textos de contexto e estado
  vazio também mudam conforme a visão.
- O estado é local e segue o ciclo de montagem já usado pelo AppShell: pode ser
  preservado quando um slot é reutilizado e reinicia se a página for desmontada.

O resumo possui slots `income`, `expense` e `balance` de apresentação. Todos
recebem apenas o zero formatado em BRL. Não há cálculos, transações simuladas,
requisições financeiras, assinaturas de Realtime ou escrita no Supabase.

## Tema, acessibilidade e layout

As cores vêm dos tokens existentes: `--color-primary`, `--color-on-primary`,
`--control-foreground`, superfícies, bordas e textos semânticos. O
`LoveThemeProvider` continua resolvendo a aparência e personalização. Não foram
adicionados hexadecimais ou backgrounds branco/preto no módulo.

O wrapper original `.app-tab-swipe__page-content` mantém `--page-max`, safe areas
superior/laterais e o espaço inferior de `126px + safe-area-inset-bottom`.
Não há novo container de scroll ou elemento financeiro fixo sobre a navegação.
Cards usam `min-width: 0`, grids de colunas flexíveis e quebra de nomes/valores
longos. Em até 360px, um ajuste no ícone do `+` global permite acomodar seis
itens na barra sem alterar sua ação.

Setas têm labels e áreas de 44px. Nós/Meu usa `radiogroup`, `radio`,
`aria-checked` e foco móvel; setas do teclado, Home/End, Espaço/Enter funcionam
pelo helper e comportamento nativo dos botões. O período tem anúncio discreto
`aria-live`. IDs de descrições usam `useId`, evitando colisões entre slots.
Os indicadores, ícones e botões usam os tokens de contraste existentes.

A página não adiciona `backdrop-filter`, ilustrações, gráficos, bibliotecas de
animação ou efeitos caros. Reutiliza as animações existentes, que respeitam
`prefers-reduced-motion`.

## Botão de adicionar

O `+` financeiro fica no cabeçalho, seguindo o padrão de ação da Agenda com o
componente `Button`. É desabilitado nesta etapa, tem label, tooltip e descrição
“Em breve, você poderá adicionar entradas e despesas”. Não abre formulário,
modal ou sheet. A Etapa 3 poderá ligar sua ação ao fluxo real de criação.

O `+` global da barra continua abrindo a criação conjunta existente e não foi
redirecionado para Finanças. Nenhum formulário financeiro foi antecipado.

## Revisão e próximos passos

Revisão estática: rota e ordem de abas, estilos localizados, estados Nós/Meu,
troca de mês/ano, tokens light/dark, safe areas herdadas, largura máxima, targets
de toque, nomes longos, ausência de blur adicional/mocks/dependências, preservação
do AppShell e ausência de funcionalidades posteriores. `git diff --check` passou.
Não houve validação visual ou de interação em navegador/dispositivo nesta etapa.

O script existente de swipe foi atualizado para ler a ordem real de `mainTabs.ts`
e incluir Agenda ↔ Finanças e Finanças ↔ Perfil nos cenários de promoção de slots,
pointer cancellation e resize. Ele foi **editado, mas não executado**.

Validação sugerida, a executar somente em uma próxima rodada autorizada:

- Dentro de `web`: `node scripts/tab-swipe-checks.cjs`, para conferir o mecanismo
  existente com a nova ordem sem servidor ou navegador.
- Dentro de `web`: `npx tsc --noEmit -p tsconfig.app.json`, para conferir os tipos
  dos componentes e imports sem gerar build.
- Na aplicação já disponível: conferir 320px, iPhone/Android, landscape, light/dark,
  accent personalizado, meses Dezembro/Janeiro, teclado e swipes nos dois sentidos.

Nenhum problema estrutural da Etapa 1 foi identificado durante a integração.
Pendências da Etapa 3: ativar o botão financeiro e implementar o formulário real
usando os contratos e a RLS existentes. Totais, listas, gráficos e outras funções
continuam reservados às etapas previstas. A Etapa 3 não foi iniciada.
