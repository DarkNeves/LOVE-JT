# Changelog

Registro em português. Versão do pacote web não implica release: o aplicativo também identifica o build por SHA. As datas abaixo são de registros conhecidos, sem afirmar publicação em produção.

## Não lançado

### Adicionado

- Página pública de encerramento responsiva com a marca Love JT. A entrada permanece numa rota reservada. A API e o Supabase passam a conferir o ID fixado da conta autorizada, com bloqueio de cadastros nos hooks de Auth. Exige ativação coordenada antes do deploy.

- Meta do mês permite excluir manualmente uma meta ou todas as metas da sala, com confirmação individual. A API remove no Cloudinary as fotos exclusivas confirmadas, preserva arquivos compartilhados e permite retomar a mesma exclusão após falha. Requer migration, API e web atualizadas.

- Tela pública de encerramento com entrada reservada e validação da conta autorizada na API e no Socket.IO.

- BottomSheets compartilham arraste pela alça, retorno em gesto insuficiente e fechamento pelo callback existente. Menu `+` reutiliza o mesmo controle sem alterar a coordenação de rotas; há opt-out e bloqueio de fechamento por operação em andamento.
- Detalhes de fatura oferecem botão de informação ao lado do menu e Fechar, com explicação dinâmica em sheet separado.

- Movimentações e Ver todos compartilham quatro ordens: recentes, antigas, maior e menor magnitude monetária. Escolha mantida enquanto a página está montada, sem persistência em banco; datas civis e desempates determinísticos.

### Removido

- Atalhos de mês para Finanças no contexto de competência da fatura e legenda de quantidade abaixo dos carrosséis. Dados, explicação de competência e seletor de cartão permanecem.

### Corrigido

- A entrada reservada abre a Home para membro de sala ativa mesmo sem parceiro. A consulta de sala distingue ausência de registros de uma consulta inconsistente, e o pareamento pode oferecer a atualização da PWA antes da Home.

- Animação dos seletores: presets `selection`, novo `credit-selection` e `finance-summary` usam transform completo em vez do `y` executado pela thread principal no Framer Motion 11 instalado. Scrim com fade independente evita animar a opacidade do contêiner que engloba o painel. Preservados percursos, durações, curvas, sombras, viewport e reduced motion; alça ajusta o scrim quando presente. Mudança restrita aos consumidores inventariados, sem alterar carteira/carrossel, cálculos ou dados. Fluidez Android/PWA ainda não medida.

- Tipagem final do cache: retorno/request `Promise<T>`, callback com retorno `T` e guardas explícitas da entrada existente eliminam a inferência circular e o acesso possivelmente indefinido. Memórias explicita `CouplePost[]`, preservando a busca por ID e a estratégia do cache.

- Detalhe de fatura usa altura do viewport independente de Compras, Próximas faturas, Recorrentes e Histórico. Resumo fica separado da região rolável, com contingência de scroll superior para telas baixas/fonte ampliada; preservados alça, ações, motion e carrossel.
- Bootstrap reúne chamadas simultâneas e paraleliza perfil/membership quando não existe limpeza pendente. GETs JSON idênticos em voo compartilham leitura somente com a mesma credencial; escritas não recebem retry e rompem a deduplicação anterior.
- Cache de sessão existente ganha frescor de 30s, retenção máxima de leitura de 15min, limite de 96 entradas concluídas e proteção contra resposta anterior à invalidação. Home, Memórias, Agenda, perfis e metas reaproveitam leituras recentes; categorias reconciliam cache antigo. Histórico de metas tem chave comum, invalidada após mutações confirmadas; janela primária da Agenda passa a integrar sua chave.
- Logout/troca de conta limpam cache de sessão e recriam serviços; mudança de sala/membros invalida os caches e a árvore privada. Rejeições de leitura removem/quarentenam o conjunto afetado. Registry de crédito considera também a geração do contexto, sem perder reutilização entre apresentações autorizadas.

- Movimentações, Ver todos e resumo filtrado omitem o rótulo pessoal e usam “Do casal” somente com escopo confirmado; crédito sem escopo não implica compartilhamento. Datas, categorias, valores e seletores de escopo permanecem.
- Crédito reutiliza `FinanceCreditStore` entre apresentações da mesma sessão autenticada/sala/membership e antecipa cartões ao abrir um compositor elegível, sem request por alternância Débito/Crédito. Refresh mantém a lista válida, confirmações propagam criação/edição/exclusão/arquivo e seleção inválida é limpa sem substituição. Sessão/contexto diferente isola o store; 401/403 na leitura descarta cartões armazenados. Sem mudança adicional de API ou migration; desempenho de dispositivo não medido.

- Confirmações HTTP de movimentações comuns atualizam as apresentações mensais montadas da mesma sala/usuário; a aba preservada recebe escopo/mês confirmados e revalida ao retornar. Corrigida lacuna de cache entre criação pelo `+` e aba; persistência real de entradas continua sem verificação nesta rodada.
- Movimentos de crédito passam o ID persistido da fatura, projetado pela API com consulta autenticada/RLS limitada aos itens da página. Não se usa competência analítica como data de ciclo; sem vínculo não se abre fatura arbitrária. Saldo devido zero de fatura paga continua zero, com valores original/pago/créditos/estornos separados.
- Nova movimentação usa altura do viewport também sem teclado, cabeçalho/tipo e rodapé fixos, campos roláveis e botão submit associado ao formulário por ID único. Removida chamada remanescente de foco em Valor de `openFinanceComposer`.

- Nova movimentação inicia com foco em Fechar, deixando Valor disponível para toque explícito. Categorias usam percurso de animação independente da altura e conteúdo memorizado durante eventos do viewport; foco explícito evita enumerar toda a lista na abertura.
- Resumo do mês ganha altura definida pelo viewport, região fixa de totais/filtros e lista com scroll próprio.
- Após regressão visual informada pelo usuário, revertida somente a tentativa de corrigir clipping do carrossel: largura, posicionamento, rotação, arraste e keyframes originais de `9b6a522` restaurados. As outras sete melhorias, inclusive remoção do contador, permanecem; o clipping original segue pendente. Verificação estática, sem validação Android nesta correção.
- Originais com estorno confirmado recebem título/valor riscados e texto Estornada em movimentos, resumo e compras da fatura. Ajustes compensatórios permanecem ativos; em Nós, sem campo refunded, somente originais vinculados a um ajuste no período podem ser identificados. Não altera cálculos.

- Seletor de categorias de Finanças perde blur e trabalho repetido de filtragem. Após reprovação do primeiro ajuste de teclado pelo usuário, o compositor de Entrada/Saída passa a manter o backdrop fixo cobrindo a janela e mede sua borda real para posicionar a superfície acima do teclado; novo teste Android ainda é necessário.
- Agenda pelo `+` abre o compositor com foco no botão Fechar, sem pedir foco inicial ao campo de título.
- Controles de trocar/remover capa ficam juntos acima da área de sobreposição do avatar; amostras de fundo escuro passam a quadrados arredondados.
- Cards claros da Home e publicações do feed ganham limite neutro mais definido; ações `+` da Home usam a cor principal e seu contraste associado. A revisão posterior neutraliza também superfícies, textos, sombras e overlays antigos; perdas/erros usam vermelho semântico e fallbacks locais seguem o acento ativo. Presets Rosa/Vinho, cores escolhidas e estados semânticos são preservados.

### Alterado

- Memórias permite a um membro ativo confirmar a exclusão de uma foto ou da publicação inteira. O backend verifica os vínculos, remove do Cloudinary os arquivos exclusivos e conclui a exclusão dos registros. Acesso individual a uma sala preservada pode ser preparado administrativamente sem reutilizar seu convite. Exige migrations e publicação coordenada.

- Seletores de dia de Perfil, onboarding, Memórias, Meta do mês, Agenda e compra no crédito compartilham apresentação BottomSheet no móvel e popover ancorado no desktop. Calendários de navegação por período e regras financeiras/recorrentes permanecem especializados.

### Documentação

- [Animação móvel de categorias e filtros](docs/love-jt-mobile-selector-animation-performance.md): inventário, evidência no motor instalado, limites das tentativas anteriores, composição e roteiro de profiling. Após a implementação estática, a preparação da entrega autorizada executou typecheck e build web com sucesso (Vite 6.4.5/PWA gerada), npm audit com zero vulnerabilidades e `git diff --check` sem erros. Avisos não bloqueantes de chunk grande e importação estática/dinâmica permanecem; Android/Chrome/PWA, profiling e deployments ainda não foram confirmados.

- Preparação da entrega consolidada: usuário informou `npm run typecheck` e `npm run build` web aprovados, com Vite 6.4.5/PWA gerada, e último npm audit sem vulnerabilidades. Evidência informada, não executada pelo agente; nesta preparação houve somente revisão Git/fonte e ajustes documentais. Android/PWA, build isolado do backend e deployments permanecem sem nova confirmação. A API de vínculo de fatura faz parte da mesma entrega Git e deve acompanhar a web na publicação dos serviços.

- [Cache, desempenho e detalhe de fatura](docs/love-jt-cache-performance-and-card-sheet.md): inventário de 20 áreas, decisões de memória/persistência, invalidação, limites e checklist manual. Sem novo cache persistente de dados privados, alteração de Workbox ou medição de desempenho. Build/typecheck/testes/dispositivos não executados por restrição desta rodada.

- [Rótulos de movimentos e carregamento de cartões](docs/love-jt-movement-labels-credit-card-loading.md): causas verificadas, ciclo do store, fronteiras de autorização, limites de atualização remota e checklist manual. Apenas inspeção estática e `git diff --check`; execução de build/typecheck/testes e dispositivos não realizada por restrição desta tarefa.

- [Cinco melhorias de Finanças/BottomSheets](docs/love-jt-five-finance-bottomsheet-improvements.md): fluxo de entradas, projeção de vínculo de fatura, inventário de sheets e exclusões, bloqueios, riscos e roteiro manual. Somente inspeção/diff nesta rodada; build, typecheck, testes e dispositivos não executados.

- [Oito melhorias de Finanças/UI](docs/love-jt-eight-finance-ux-improvements.md): inventário de categorias, causas verificadas no fonte, limite do status compartilhado entre meses e checklist Android/PWA. Validação atual exclusivamente estática; build, typecheck, testes e dispositivo não executados por restrição do pedido.

- [Relatório das dez melhorias](docs/love-jt-ten-improvements-report.md), inventário de datas, limites estáticos e checklist manual.
- [Acompanhamento do teclado e das cores legadas](docs/love-jt-keyboard-and-legacy-colors-fix.md), com inventário, teste reprovado pelo usuário e validação de dispositivo ainda pendente.
- Na rodada anterior de teclado/cores, typecheck, build web e `web/scripts/finance-entry-checks.cjs` executados com sucesso após alinhar a tipagem e o check ao hook do sheet financeiro; esses resultados não validam a rodada atual. Validação Android/visual e publicação permanecem sem confirmação.

- README alinhado à PWA ativa e ao Supabase Auth, com funcionalidades, estrutura, setup e navegação documental.
- Contexto mestre para IAs; guias de arquitetura, produto, Finanças, Agenda, notificações/PWA, segurança e deployment.
- AGENTS.md e workflow exigindo atualização proporcional de README e CHANGELOG em todo futuro commit.
- Quatro históricos reconciliados com o fonte; limites de lembretes, migrations remotas e hospedagens explicitados.
- README da web redirecionado aos guias atuais, removendo descrições obsoletas.

## 2026-10-17 — entrega Git 92dda43

### Design System

- Fundação e migrações incrementais dos Stages 0–8, encerrados com limitações documentadas; tokens, campos acessíveis, componentes e guias.
- Transição imediata do menu `+` e correções de inicialização/Realtime de Agenda e Finanças.

### Melhorias posteriores

- Brilho do Resumo contido e cabeçalho do feed sem sombra.
- Agenda em BottomSheet pelo `+`; Recado volta à Home após sucesso; avatar próprio abre o Perfil oficial.
- Crédito/Débito na entrada rápida com operações existentes e expansão animada de Pagos.

Typecheck/build web informados como aprovados pelo usuário após as sete melhorias. Commit/push confirmados em `92dda4386ab7aa893bc428154e29ad272946dd05`; deploy/schema remoto não verificados. Detalhes: [DS](docs/design-system-stage-8-final-report.md) e [sete melhorias](docs/love-jt-seven-improvements-report.md).

## Convenções

Acrescente em **Não lançado**, agrupando por Adicionado, Alterado, Corrigido, Removido, Documentação ou Segurança conforme o conteúdo real. Explique mudança/impacto e vincule contratos quando útil. Registre versão/data de release somente com confirmação. Nunca inclua dados pessoais, segredos ou casos financeiros reais. Não reclassifique testes históricos como atuais.
