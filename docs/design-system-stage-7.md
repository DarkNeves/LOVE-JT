# Design System — Stage 7: documentação e guia de uso

Execução documental em 17/10/2026. Nenhum código de produção alterado.

## 1. Contexto e estado inicial

Branch `main`, com 22 arquivos rastreados modificados e 18 não rastreados,
sem mudanças staged. Os arquivos não rastreados incluíam 17 relatórios e a base
compartilhada `web/src/components/common/TextField.tsx`. Todo o trabalho anterior
foi preservado; nenhum staging ou alteração de histórico foi realizado.

O pedido desta etapa informa validação técnica e funcional bem-sucedida do
Stage 6 pelo usuário. Esse relato permite prosseguir com a documentação e foi
registrado como informação do usuário, não como execução de comandos pelo Codex.
Não foram fornecidos logs/resultados por comando ou matriz por dispositivo.
A revisão consolidada anterior mantém corretamente seu estado histórico de
verificações então pendentes e não foi reescrita.

## 2. Entregas e relação com os documentos existentes

Criados somente:

- `docs/design-system-usage-guide.md`: ponto de entrada prático para tokens,
  contratos, exemplos, acessibilidade, especializações, overlays e trabalho futuro.
- `docs/design-system-stage-7.md`: este relatório de escopo, fontes e limitações.

Não havia guia de uso equivalente entre os documentos localizados. Os 17
relatórios existentes registram decisões, alterações e evidências históricas;
o guia os referencia e reúne orientação de uso sem duplicar sua função de auditoria.
Nenhum relatório anterior foi editado.

## 3. Fontes inspecionadas

Documentação dos Stages 0–6 lida nesta sequência de trabalho:

- `docs/design-system-phase-1.md`.
- `docs/design-system-stage-2-part-1.md` e `design-system-stage-2-part-2.md`.
- `docs/design-system-stage-3.md` e `design-system-stage-4.md`.
- `docs/design-system-stage-5-part-1.md` e `design-system-stage-5-part-2-plus-menu.md`.
- `docs/plus-menu-agenda-finance-regression.md`.
- `docs/design-system-stage-6-part-1.md` até `design-system-stage-6-part-8.md`.
- `docs/design-system-stage-6-consolidated-review.md`.

O consolidado foi novamente consultado e os contratos foram confrontados com
o checkout atual. Não foi localizado guia original separado no repositório.

Fontes de produção revisadas nesta etapa ou na auditoria imediatamente anterior,
preservadas no checkout e usadas como referência:

- `web/src/styles/tokens.css`, `global.css`, `components.css`, `pages.css` e
  ordem de importação em `web/src/main.tsx`.
- `web/src/theme/LoveThemeProvider.tsx`: presets, modos, variáveis aplicadas,
  fundo independente e API de preferências.
- `web/src/components/common/Button.tsx`, `TextField.tsx`, `PageHeader.tsx`,
  `PageStatus.tsx`, `ContentSkeleton.tsx`, `Avatar.tsx`, `Modal.tsx`,
  `BottomSheet.tsx`, `LoveDatePicker.tsx`, `LoveColorPicker.tsx`.
- `web/src/components/motion/LoveMotion.tsx`, `components/common/useDialogFocus.ts`,
  `nativeDialogHistory.ts` e `utils/radioKeyboard.ts`.
- `web/src/features/profile/SettingsComponents.tsx`, ProfilePage/UserProfilePage;
  HomePage/HomeSection; MemoriesPage; SharedNotePage; AgendaPage/useAgendaMemories;
  FinancePage/FinanceMovementsList e `features/finance/financeInteraction.css`.
  As páginas citadas pertencem aos diretórios de suas áreas em `web/src/features`.
- `web/src/layouts/AppShell.tsx`, `web/src/router/AppRouter.tsx`,
  `CreationRouteOverlay.tsx` e `features/create/CreateTogetherPage.tsx`.
- `web/package.json` e tipagem local React consultados na revisão precedente;
  nenhum script ou compilador executado nesta etapa.

## 4. Contratos verificados e documentados

| Base | Conteúdo documentado / limite real |
| --- | --- |
| Button | Atributos nativos, quatro variantes, loading, icon, fullWidth, classe compacta; não inventado size ou IconButton |
| TextField/TextAreaField | Props nativas com ref, label/apoio, precedência ARIA e fieldClassName somente na label; className permanece no controle |
| SettingsCardHeader | LucideIcon e strings title/description, h2 fixo; sem as, variant ou ações |
| PageHeader | eyebrow/title obrigatórios, description/action opcionais; h1 de página |
| PageStatus | Módulo com LoadingState/EmptyState/ErrorState; não há componente/export PageStatus |
| EmptyState/ErrorState | Props e papéis reais; retry opcional, h2 e limites frente a feedback inline |
| ContentSkeleton | Sete variantes reais, label; AppPageSkeleton e variante profile sem adoção externa atual; sem variante finance |
| Avatar | src/name/tamanhos/crossOrigin/exportFallback; alt e fallback decorativo; sem API de botão/viewer |
| Modal | Props obrigatórias/opcionais, presets, local overlay, controle por isOpen, IDs e limites da presença |
| BottomSheet | ariaLabel, presets, header/style e callbacks; sem drag-to-dismiss ou size; estilos de domínio permanecem necessários |
| LoveDatePicker | Datas canônicas, limites, escolha imediata e wrapper externo; sem timezone/range/confirmação internos |
| LoveColorPicker | Genérico T/null, opções/paleta, customização, modos inline/sheet e callbacks durante edição; sem contrato de rollback |

Cada grupo tem import real, exemplo TSX didático, finalidade, semântica e casos
em que o domínio deve permanecer especializado. Os exemplos usam imports
relativos a um arquivo de feature; nenhum módulo de exemplo foi criado no app.
Sua revisão foi estática; não foram compilados nem apresentados como código
de produção existente.

## 5. Cobertura de tokens e temas

Documentados os grupos existentes de cores semânticas, feedback, overlays,
viewer, fundos/superfícies, bordas e controle; escala de espaço completa;
família/tamanhos/pesos/linhas tipográficas; raios; dimensões de controles,
ícones e layout; sombras; durações/curvas CSS e reduced motion.

O guia diferencia --app-background-color de --background, tema de conteúdo,
LOVE_ACCENTS (nove presets) de LOVE_COLOR_PRESETS (seis opções), defaults CSS de
valores derivados pelo provider e referências disponíveis de adoção efetiva.
Explica também a geometria das sombras de Button com cor no consumidor.

Não foram inventados tokens para literais ainda específicos nem documentado
--touch-target-min como regra global já aplicada a todos os controles.
Nenhum token, valor ou definição de tema foi alterado.

## 6. Motion, overlays e proteções do +

Documentados PageTransition/TapCard existentes, contexto de abas, feedback CSS,
diferença de unidades CSS/Framer e redução de movimento em ambos os donos.

O guia registra controle externo de isOpen, portal, presença, foco superior,
Escape/backdrop, histórico/Back, overflow compartilhado, overlays aninhados e
limites de viewport/safe areas. Explicita que cleanup do hook segue isOpen e
não aguarda onExitComplete. Não afirma que todo lifecycle genérico foi resolvido.

Proteções do menu + registradas como contratos a preservar:

- Seleção síncrona guardada antes da navegação e destino imediato com replace.
- Menu coberto inert/aria-hidden, sem saída sequencial visível na seleção.
- Descarte por cobertura/animationend, caminho reduzido e fechamento antecipado.
- Identidades distintas de Realtime nas apresentações concorrentes da Agenda.
- initialComposerOpen preservado no estado e reset de montagem de Finanças.
- Retorno à origem, chave de histórico mantida após registro de diálogo e espera
  por cleanup pendente, sem delay arbitrário ou novo replace de conveniência.
- Donos de foco/scroll e mecanismos de cleanup existentes.

São salvaguardas documentadas. Nenhuma alteração de menu, rota, composer,
efeito, canal, callback, stack ou regra financeira foi executada.

## 7. Acessibilidade e migrações

Guia prático cobre label/apoio/erro e IDs, icon-only, ícones decorativos,
busy ligado à operação real, disabled/loading nativos, hierarquia de headings,
foco/teclado, reduced motion e verificação por leitor de tela.
Não recomenda ARIA sem significado ou promessa universal de anúncio.

A tabela por tela separa as migrações reais das bases já utilizadas, das
interfaces preservadas e das oportunidades futuras. Inclui Perfil/Settings,
Home, Memórias, Recado, Agenda e Finanças. Não foi declarada migração integral.
O checklist para Codex orienta busca de bases/tokens, conferência de domínio,
temas/móvel, semântica, proteção de dados/overlays/gestos e documentação de
exceções; não autoriza dependências ou ampliação automática de escopo.

## 8. Inconsistências e contratos ausentes

Nenhum novo defeito crítico de produção foi identificado nesta execução.
Pontos que exigem documentação explícita, sem mudança de código:

- PageStatus é nome de arquivo, não componente; IconButton também não é export.
- Alguns tokens/exports são referências sem adoção ampla; não apresentar a
  disponibilidade como migração ou API já usada em todas as telas.
- Button de adicionar em Finanças é exceção preexistente sem children, com nome
  e estilo próprios; não generalizar a exceção para todos os icon-only.
- Modal/BottomSheet não oferecem garantia de retenção de foco até fim da presença,
  inert global do fundo, política busy universal ou gesto de arrastar na base.
- LoveDatePicker não oferece normalização de timestamps, clamp novo para limites
  inválidos ou paridade com teclado/calendários financeiros.
- LoveColorPicker não oferece transação de confirmação/rollback; onCustomColorChange
  pode atualizar o consumidor durante a edição.
- TextField.tsx segue não rastreado e precisa compor uma futura entrega autorizada.

Esses limites já existentes não foram convertidos em novos requisitos de
refatoração nem em bloqueio para concluir a documentação.

## 9. Conferências estáticas e preservação

Capturados hashes SHA-256 de 222 arquivos em `web/src` e `docs` e o diff rastreado
antes das edições. Conferidos ao final: nenhum desses arquivos foi alterado ou
removido; somente os dois documentos solicitados foram acrescentados. Diff
rastreado permanece igual ao inicial, inclusive todas as correções do +.

Realizados: inspeção de APIs/props/imports, referências e exemplos; verificação
de nomes de tokens usados em var nos exemplos, links locais, pares de cercas de
código, whitespace dos arquivos novos e `git diff --check`.
Essas são verificações documentais estáticas, sem executar exemplos ou aplicação.

## 10. Limitações e trabalho adiado para Stage 8

Não executados build, typecheck, suites, servidor, browser, emulador,
dispositivo, leitor de tela ou profiling. Não instaladas dependências nem
executadas migrações. O sucesso técnico/funcional do Stage 6 é relato do usuário;
este relatório não adiciona resultados ou detalhes não fornecidos.

Stage 8 deverá definir e registrar a matriz de evidências de validação:
ambientes/versões, resultados técnicos disponíveis, temas/acento/fundo,
responsividade/teclado móvel, nomes/foco por leitor de tela, reduced motion,
overlays aninhados, gestos preservados, Back/Forward, limpeza e ações do +.
Cobrir lacunas reais e impactos de mudanças futuras; não transformar todos os
checks históricos em falhas atuais ou repetir verificações já comprovadas sem motivo.

Adiadas novas migrações de tela (incluindo Metas), abstrações, variantes,
tokenização adicional, arquitetura de overlays, calendários e formulários
financeiros/Agenda. Nenhuma validação do Stage 8 foi iniciada.

## 11. Encerramento desta execução

Stage 7 documental concluído no escopo solicitado. Nenhum TS, TSX, CSS, HTML,
configuração, fonte protegido ou documento anterior modificado. Nenhum staging,
reset, restore, clean, stash, rebase, commit, push, deploy ou migração realizado.
Somente o guia e este relatório foram criados.
