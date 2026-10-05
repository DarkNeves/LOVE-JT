# Finanças — ajustes após a Etapa 3

Esta entrega integra as movimentações e os totais mensais ao shell existente,
conforme o pedido de ajustes após a Etapa 3. O registro histórico da etapa
anterior permanece em `FINANCE_STAGE3.md`.

## Consulta e privacidade

`useFinanceMonth` usa o service financeiro existente. `financeMonthRange`
gera datas civis: primeiro dia do mês inclusivo e primeiro dia do próximo
mês exclusivo. Todas as páginas consultam esse mesmo intervalo de
`occurred_at`, com `room_id`, `view`, `limit: 200` e `offset`; nenhum pedido
carrega o histórico inteiro. A carga completa evita apresentar totais de
apenas uma página. `FinanceMonthStore` mantém as duas visões em cache por mês,
prepara a outra visão em segundo plano e reutiliza a requisição em andamento
por chave. Dados carregados trocam instantaneamente entre Nós e Meu, sem
skeleton ou indicador de carregamento. Após 30 segundos, uma visão pode ser
revalidada em segundo plano, preservando seus dados. Respostas de outro mês
atualizam somente seu próprio cache. Trocar usuário/room descarta a instância
e interrompe a busca de páginas adicionais.

O backend da Etapa 1 já filtra `mine` pelo proprietário autenticado,
incluindo seus registros pessoais e compartilhados; `couple` inclui apenas
`scope = couple` do room atual. O frontend também verifica essas condições
antes de exibir qualquer registro. Dados pessoais do parceiro não entram na
visão Nós. Não foi alterada migration, RLS ou implementação do backend.

## Cálculos e atualização

Valores individuais continuam sendo inteiros positivos de centavos dentro
do limite da Etapa 1. As somas usam `BigInt`: Entradas soma `income`, Saídas
soma `expense` e Saldo subtrai as duas. A formatação BRL usa divisão inteira
e resto, apenas na interface. Uma carga incompleta mostra totais
indisponíveis, em vez de fabricar zero ou apresentar uma soma parcial.

Após o POST, o registro confirmado pelo backend entra no estado local por
ID, sem duplicação, fecha o formulário sem esperar pelo GET e atualiza todos
os caches afetados (Meu para personal; Meu e Nós para couple). O refetch ocorre
em segundo plano, com no máximo uma requisição por chave. Se o POST confirmar
durante um GET anterior, uma única revalidação subsequente é programada.
Respostas atrasadas
não apagam um cadastro confirmado ainda ausente no GET. Quando o GET retorna
esse ID, consultas posteriores passam a ser a fonte definitiva para ele
naquela visão; reconhecer o ID em Meu não pode apagar o cadastro de um GET
atrasado de Nós.
Uma falha de atualização preserva a lista já carregada e permite tentar
novamente. A confirmação local é descartada ao trocar usuário ou room.

A tela passa ao mês de `occurred_at` do registro salvo. Ao cadastrar Só eu
na visão Nós, passa para Meu para mostrar o novo registro sem misturar
escopos. Para registros Do casal, os valores por proprietário também são
recalculados. No casal mostra o total movimentado por pessoa (entradas +
saídas), seguindo a descrição original da Etapa 2, com uma legenda explícita.

## Formulário e visual

- Saída selecionada usa o token semântico vermelho e Entrada usa o verde;
  o texto selecionado contrasta com essas superfícies em light/dark.
  O controle de escopo continua usando a cor principal do usuário.
- Valor aceita somente dígitos e uma vírgula, com até duas casas decimais;
  `inputMode="decimal"` orienta o teclado mobile. Letras, sinais e pontos
  são rejeitados durante a edição. `100,50` vira `10050` centavos por
  aritmética inteira, sem float.
- Categoria abre outro `BottomSheet` existente, com lista estilizada e
  controle de foco/teclado do app. As opções vêm de `finance.listCategories`
  e respeitam `income`/`expense`/`both`, room e escopo. `useFinanceCategories`
  compartilha o catálogo e a requisição por usuário/room usando o cache de
  sessão existente. Salvar e reabrir não recarregam categorias. Sem categoria continua
  sendo permitido pelo contrato da Etapa 1.
- Resumo do mês tem realce discreto de borda/superfície na cor principal,
  Entradas verde e Saídas vermelho, com valores na cor normal. As duas
  colunas continuam centralizadas e de mesma largura.
- Saldo negativo usa vermelho; zero e positivo mantêm a cor normal, nas duas
  visões. O texto explicativo abaixo de Nós/Meu foi removido.
- Categorias exibem ícones Lucide no sheet e nas movimentações. O mapa usa
  códigos/nomes para apresentação e nunca define opções ou IDs do catálogo.
- No casal mantém duas metades centralizadas e o divisor vertical.
- Sucesso usa toast pequeno com “Movimentação adicionada”, removido após
  2,4 segundos. Erros de cadastro continuam preservando o formulário.

## Verificação e limites

Passaram TypeScript sem emissão, `git diff --check` e os checks offline
`finance-entry-checks.cjs` e `finance-month-checks.cjs`, também nos fusos
America/Manaus e Pacific/Kiritimati. Os checks cobrem centavos, datas,
categorias, escopos, duplo envio, preservação de erros, paginação mensal,
privacidade, somas grandes, caches instantâneos, GETs concorrentes e respostas
atrasadas. O atraso percebido no frontend incluía a perda de dados na troca
de visão e a ausência de compartilhamento de GETs; não foi medida a latência
do POST remoto, e as validações/autorização do backend permanecem intactas.

Não foram executados build, servidor, emulador ou escrita no Supabase.
Permanecem pendentes a verificação com sessão/dados reais e a conferência
visual e do teclado em Android e iPhone. Não há edição, exclusão, filtros
avançados, busca, recorrência, metas, orçamento, parcelas, gráficos ou
visão anual nesta entrega.
