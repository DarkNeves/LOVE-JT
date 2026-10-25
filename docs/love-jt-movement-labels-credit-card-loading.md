# Rótulos de movimentos e carregamento de cartões

Implementação local de 25/10/2026. Ambos os itens: **IMPLEMENTED no fonte**, com validação de execução/dispositivo pendente. Nenhum dado financeiro real foi consultado ou alterado.

## Base, escopo e evidência

- Branch `main`, HEAD `9b6a522de1bd071b67f6724f2d557c31964c8c5b`.
- Início: 43 arquivos pendentes, sendo 39 rastreados modificados e 4 novos não rastreados, sem staging. Trabalho das rodadas anteriores preservado.
- Final desta rodada: 45 pendentes, sendo 40 rastreados modificados e 5 novos não rastreados. Os dois caminhos adicionais são o hook já existente, agora modificado, e este relatório novo.
- Nenhuma alteração desta rodada em backend, SQL, dependências, CSS, carrossel, animações, worker ou legado `frontend`.
- O backend já modificado no workspace pertence à rodada anterior de vínculo de fatura; sua necessidade de publicação coordenada continua documentada no relatório anterior.

## 01 — Rótulos: IMPLEMENTED

**Causa verificada:** `FinanceMovementsList` acrescentava diretamente `Só eu` para qualquer transação de caixa diferente de `couple`. O componente atende preview e Ver todos. O resumo filtrado construía metadados separadamente e ambos inferiam compartilhamento de certos movimentos pela indicação de crédito sem cartão visível.

**Mudança:** `financeMovementScopeLabel` retorna `Do casal` somente para `couple`; pessoal e desconhecido não produzem rótulo ou separador. `FinanceAnalyticMovement.scope?` é informação visual, sem alterar domínio persistido. Para caixa, vem do registro. Para parcelas, vem da leitura explicitamente compartilhada ou de ponte `credit_purchase_id` presente nas transações já carregadas. A leitura de crédito pessoal pode conter compra compartilhada: não se inventa escopo pelo nome da aba, método ou presença/ausência do cartão.

Antes: `Saída · Conta · data · Só eu`. Agora: `Saída · Conta · data`. Compartilhado confirmado: `Saída · Conta · data · Do casal`. Resumo filtrado usa a mesma regra, mantendo sua disposição existente de data e demais metadados. Entrada, saída e ajustes seguem a evidência disponível. Uma compra compartilhada na leitura Meu sem ponte no mês pode ficar sem rótulo por ausência de escopo no contrato atual; não se busca histórico nem se inventa propriedade.

Valores, categorias, datas, ordem, estornos, filtros, query, criação e campos `scope` persistidos permanecem. O seletor `Só eu`/`Do casal` no formulário e indicadores de Programados permanecem funcionais.

## 02 — Cartões: IMPLEMENTED

**Causa verificada no fonte:** cada chamada de `useFinanceCreditCards` criava seu próprio `FinanceCreditStore` em `useRef`. A aba Finance preservada, a apresentação temporária pelo `+` e `CreateTogetherPage` não reutilizavam a lista entre si. No compositor, `ensureCards` começava somente com `isCredit`; o tempo da primeira leitura daquele store surgia depois do toque em Crédito.

Não é correto afirmar que todo toque já fazia uma requisição: dentro do mesmo store existiam deduplicação em voo, TTL de 30 segundos e preservação de cartões durante refresh. O seletor é importado estaticamente e não faz consulta própria. O compositor de cadastro de cartão tem import dinâmico, mas não é o carregador da lista. Não foi observada latência de rede ou de dispositivo nesta tarefa.

**Arquitetura reutilizada:** o hook registra a própria instância de `FinanceCreditStore` em `WeakMap` por objeto de sessão Supabase. O valor contém apenas o contexto atual — serviço, usuário, sala e membros — e esse store. Não existe segundo array independente, nova biblioteca de query, contexto global com cartões, localStorage, IndexedDB, BroadcastChannel ou cache HTTP adicional. Listeners existentes continuam com cleanup por apresentação; requests continuam deduplicados no store.

### Ciclo de carregamento e atualização

| Situação | Comportamento no fonte |
| --- | --- |
| Finance Meu já carregou cartões | Compositor da mesma sessão/contexto lê o mesmo store; não começa com lista vazia por ser outra apresentação |
| Abrir saída elegível | `ensureCards` é antecipado à abertura; no compartilhado, somente para seleção de cartão do próprio pagador |
| Alternar Débito/Crédito | Não é dependência do efeito de leitura; seleção válida e cache permanecem |
| Cache com menos de 30s | Sem GET adicional por `ensureCards()` normal |
| Cache antigo na abertura/foco/visibilidade | GET deduplicado em background; cartões válidos continuam disponíveis |
| Primeira leitura verdadeira | Loading existente; erro com retry se falhar; vazio somente depois de leitura concluída |
| Criar/editar | `acceptSaved` atualiza imediatamente o store comum e reconcilia pelos requests existentes |
| Excluir/arquivar | `acceptDeleted` remove ou `acceptSaved` retira dos ativos; seleção ausente é limpa sem selecionar outro cartão |
| Cartão escolhido ainda ativo | Mesmo ID permanece; nome/limite renderizam o objeto atualizado |
| Erro de rede em refresh | Lista conhecida permanece, com erro/retry; backend ainda valida o envio |
| 401/403 na leitura de cartões | Cartões, resumo e caches de crédito são descartados; seleção desaparece e envio espera leitura válida. Respostas atrasadas de materialização/confirmação não liberam a lista; somente nova listagem autorizada |
| Alteração em outra sessão/dispositivo | Detectada na próxima leitura existente; não há novo canal Realtime de cartões |

A validação de compra continua usando `createCreditPurchaseFields` com cartões ativos do store e conferindo owner/sala/ID. O restante do envio, idempotência, escopo, parcelas, competências, faturas, caixa e limites não foi alterado. Cadastro no compositor conserva a seleção explícita do cartão que acabou de ser criado.

### Autenticação, membership e privacidade

- Exige sessão signed-in com usuário correspondente e bootstrap pronto com sala preenchida e membership atual.
- Novo objeto de sessão, inclusive refresh de autenticação, cria contexto frio separado. Mudança de conta, serviço, sala ou membros também isola o store. Contexto inválido não retorna dados antigos e remove sua entrada da sessão quando disponível.
- Chaves fracas não mantêm histórico de sessões vivo; existe somente um contexto atual por sessão. Sem persistência de cartões em navegador.
- Meu/Nós não são duas coleções de cartões privados. A seleção continua limitada aos cartões do usuário atual. Se o parceiro paga no crédito, permanece apenas a indicação compartilhada existente, sem abrir seus cartões.
- Períodos analíticos pessoais/compartilhados continuam em mapas e endpoints separados. A leitura compartilhada mantém mascaramento do parceiro e RLS/validação do servidor.
- Revogações remotas ainda desconhecidas não podem ser detectadas por memória local. Sem assinatura nova, dependem de leitura futura ou rejeição no envio; não há garantia de remoção instantânea entre dispositivos. Uma rejeição observada de listagem não mantém cartões selecionáveis.

## Arquivos alterados nesta rodada

Código (todos existentes):

- `web/src/features/finance/financeMonth.ts`: metadado de escopo e helper de apresentação.
- `web/src/features/finance/FinancePage.tsx`: evidencia origem compartilhada das parcelas.
- `web/src/features/finance/FinanceMovementsList.tsx`: regra comum no preview/Ver todos.
- `web/src/features/finance/FinanceMonthSummary.tsx`: regra no resumo/filtros.
- `web/src/features/finance/useFinanceCreditCards.ts`: reutilização do store e fronteira de sessão/contexto.
- `web/src/features/finance/FinanceCreditStore.ts`: descarte do cache após listagem negada.
- `web/src/features/finance/FinanceTransactionSheet.tsx`: leitura antecipada/foco, seleção inválida e lookup único do cartão selecionado.

Documentação existente: `README.md`, `CHANGELOG.md`, `docs/modules/finance.md`, `docs/ai-project-context.md` e `docs/index.md`. Novo: `docs/love-jt-movement-labels-credit-card-loading.md`.

Os outros arquivos pendentes já existiam no início. `FinanceCreditCardStack.tsx` e `financeCredit.css` não foram alterados nesta rodada; a restauração anterior do tamanho/movimento do carrossel foi preservada. Nenhum novo contrato ou ajuste de backend é necessário para estes dois itens.

## Revisão e limites

Revisados estaticamente: consumidores do ledger, preview/lista completa/resumo, hooks, serviço HTTP, bootstrap/auth, listagem owner-only, mutações confirmadas de cartão, escolha do ID, deduplicação, TTL, estados frio/quente/erro e cleanup de listeners. A sincronização de entradas entre apresentações e o vínculo exato de fatura das rodadas anteriores permanecem.

`git diff --check`: sem erros de whitespace. Avisos de conversão LF/CRLF do checkout não são falhas desse check. Não foram executados build, typecheck, testes automatizados, browser, emulador, servidor ou instalação de dependências, por restrição explícita. Nenhuma migration, staging, commit, push ou deploy. Android Chrome/PWA, tema, teclado, gestos, requests reais e latência continuam **NOT TESTED**. Não se afirma seletor instantâneo ou melhoria medida de FPS/tempo.

Riscos a validar: compatibilidade TypeScript em execução posterior; troca/refresh de sessão legitimamente esfria o cache; ausência de escopo em certas parcelas de Meu; alteração externa entre leituras; concorrência de leituras e CRUD em apresentações simultâneas. A implementação reduz espera evitável pelo reaproveitamento e antecipação; não elimina rede fria.

## Checklist manual do usuário

1. Em Finance Meu, verificar entrada e saída pessoais sem `Só eu`; conferir data, categoria, valor e ausência de separador final. Repetir em Ver todos e nos filtros do resumo.
2. Conferir `Do casal` em caixa/receita/despesa compartilhados e crédito/estorno com escopo conhecido. Parcela sem evidência não deve receber rótulo inventado. Confirmar ordenação e filtros anteriores.
3. Carregar cartões em Meu, abrir saída pelo `+`, selecionar Crédito, alternar Débito/Crédito e fechar/reabrir. Confirmar reaproveitamento sem sumiço da lista, seleção estável e transições preservadas. Se possível, observar GETs deduplicados no painel de rede.
4. Repetir com Finance preservado e criação temporária simultâneos; conferir cadastro/edição em uma apresentação refletindo na outra. Não esperar descarte da lista durante refresh válido.
5. Em ambiente apropriado e por ação intencional, criar/editar cartão; conferir nome/limite e seleção. Excluir/arquivar o selecionado, conferir remoção e ausência de escolha automática de outro.
6. Testar conta sem cartões, início frio, rede lenta/falha, retry e retorno de background. Conferir loading honesto, vazio após sucesso e lista válida preservada em erro transitório.
7. Trocar Meu/Nós/pagador, conta, sessão e sala/membership. Confirmar que só cartões próprios podem ser escolhidos; parceiro pagador não revela carteira. Após 401/403 na listagem, não deve restar cartão selecionável.
8. Salvar compra somente por decisão intencional no ambiente apropriado; conferir ID correto, parcelas, fatura, recorrência e competências. Conferir também entrada comum refletindo na aba preservada.
9. Em Android Chrome e PWA instalada, repetir abertura/toggles, teclado, arraste pela alça, histórico/voltar, temas e reduced motion. Confirmar tamanho e animações originais do carrossel.

Nenhum desses passos de execução foi realizado pelo agente nesta rodada.
