# Finanças — Etapa 3: nova movimentação

Registro da entrega original. Os ajustes posteriores, incluindo a lista e
os totais mensais, estão descritos em [FINANCE_POST_STAGE3.md](FINANCE_POST_STAGE3.md).

O `+` do cabeçalho de Finanças abre `FinanceTransactionSheet`, usando o
`BottomSheet`, foco/fechamento e animação já existentes, os inputs `.field`,
o `Button` e o controle segmentado do tema. O formulário inicia com Saída
(`expense`) e Só eu (`personal`), independentemente da visão/mês do shell.

O valor é texto decimal BRL. `financeEntry.ts` valida sua sintaxe, converte
diretamente com `BigInt` para centavos e só transforma o resultado em `number`
depois de verificar `Number.MAX_SAFE_INTEGER`. Não existe multiplicação de
um valor decimal em ponto flutuante, arredondamento monetário ou valor negativo.
Exemplo: `100,50` → `10050`. A formatação ao sair do campo também usa inteiros.
O título obrigatório segue o limite de 160 caracteres Unicode da Etapa 1.

`finance.listCategories(room_id)` carrega o catálogo real ao abrir o sheet.
O filtro inclui o tipo selecionado e `both`, respeita o room e não oferece
categoria pessoal em movimentação compartilhada. Trocar tipo/escopo limpa
uma seleção incompatível. Não existe catálogo duplicado no frontend.
Categoria é opcional (`category_id: null`), conforme o contrato da Etapa 1;
o cadastro aguarda o carregamento do catálogo. Falhas oferecem tentativa
manual de recarregamento sem apagar os demais campos.

O envio usa `finance.create` → `POST /finance/transactions` → controller/service
da Etapa 1 → INSERT em `finance_transactions` com o JWT autenticado. O payload
contém somente room atual, tipo, escopo, título, categoria, centavos, `BRL` e
`occurred_at`. Esta data vem de `localDateInputValue(new Date())` no momento
do envio, no calendário local do dispositivo; não deriva do mês visualizado,
UTC, `created_at` ou de uma data de auditoria. Owner continua derivado pelo banco.

Uma ref bloqueia envios duplicados antes da atualização visual. Durante o
POST, campos e fechamento ficam bloqueados e o botão mostra carregamento.
Somente uma resposta de sucesso fecha o sheet e mostra feedback breve.
Erros preservam os dados. Não há repetição automática do POST. A troca de
usuário/room desmonta o formulário e ignora callbacks da instância antiga.

O valor recebe foco automático apenas com mouse/teclado, evitando abrir o
teclado durante a entrada do sheet em celulares. O viewport visual limita a
altura e posiciona o sheet acima do teclado; há rolagem, botão de envio sticky,
inputs de 16px e padding com safe area. O comportamento usa os mecanismos do
sheet existente; não foi adicionado um novo sistema de gestos.

## Verificação

- TypeScript: `node web/node_modules/typescript/lib/tsc.js --noEmit --incremental false -p web/tsconfig.app.json`.
- Checks offline: `node web/scripts/finance-entry-checks.cjs`, incluindo centavos,
  limites, datas civis, contrato real do validator backend, tipos/escopos,
  categorias, duplo envio, sucesso, erro e recarregamento sem perda de dados.
- `git diff --check`.

Esses checks não escrevem dados no Supabase. Permanecem pendentes a confirmação
com um cadastro autenticado real e a verificação do teclado/fechamento em
Android e iPhone. Não foram executados build, servidor ou emulador.

Migration, RLS e backend da Etapa 1 não foram alterados nesta etapa. Os números
do shell continuam placeholders da Etapa 2; seus textos indicam que resumos e
histórico serão integrados depois. Não foram implementados totais definitivos,
lista de movimentações, edição, exclusão, gráficos, filtros, recorrência,
orçamento, metas ou qualquer funcionalidade da Etapa 4.
