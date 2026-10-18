# Design System — Stage 6, parte 1: Perfil e Configurações

## Estado inicial, contexto e escopo

Branch `main`, com 18 arquivos rastreados modificados e nove arquivos não
rastreados antes desta execução. As etapas anteriores e a correção de
Agenda/Finanças estavam não commitadas. Capturados hashes SHA-256 de 213 arquivos
de `web/src` e `docs` antes das edições; nenhuma alteração anterior descartada.

Revisados os documentos phase-1, stage-2-part-1, stage-2-part-2, stage-3, stage-4,
stage-5-part-1, stage-5-part-2-plus-menu e plus-menu-agenda-finance-regression.
Os dois documentos com stage-5 no nome são os presentes no repositório.
O pedido atual informa validação manual da correção do menu + pelo usuário;
não foi executada nova validação desses fluxos nesta etapa.

Escopo deliberadamente pequeno: dois campos simples em Configurações → Perfil
e tokenização equivalente de um botão de fechar no editor do Perfil.
Não é uma migração completa de páginas, formulários ou controles de aparência.

## 1–2. Arquitetura e inventário de migração

`UserProfilePage` apresenta perfil próprio/parceiro, galeria e editor em BottomSheet.
`ProfilePage` contém hub e subpáginas: perfil, conta, aparência, galeria, card e
aplicativo. `SettingsComponents` já compartilha seção, linha de navegação e
estrutura de subpágina. Seus handlers e a arquitetura de navegação são preservados.

Inspeção de componentes/consumidores: UserProfilePage, ProfilePage,
SettingsComponents, CoupleSummaryCard, PartnerProfileSheet, AvatarZoomSheet,
CoverAdjustSheet e dependências visuais do feed. Estilos locais em pages.css;
campos/botões/status em components.css; foco e regra iOS em global.css.
LoveThemeProvider foi consultado quanto à API de aparência, sem edição.

Inventário definido antes das alterações em fontes; caminhos relativos a `web/src`:

| Elemento / consumidor | Classificação | Decisão nesta parte |
| --- | --- | --- |
| Nome/Bio em UserProfilePage; frase curta/biografia no card de ProfilePage | Já padronizado | Quatro campos do Stage 2.2, intactos |
| Nome e E-mail em ProfilePage, view profile | Seguro migrar | Duas molduras label.field/input substituídas por TextField |
| Salvar/cancelar, editar perfil, atualizar relacionamento, sair, instalar/atualizar | Já padronizado | Button existente; handlers/loading/disabled intactos |
| Botão de fechar o editor de UserProfilePage | Seguro migrar | Somente dimensões/raio/largura do ícone para tokens equivalentes; markup e ação intactos |
| Navegação 44px, editar inline, adicionar bio, ação da galeria e copiar código | Requer tratamento especializado | Estilos/dimensões próprios; Button/.icon-button não são substitutos visuais equivalentes |
| Avatar nos perfis/cards; PageHeader no hub | Já padronizado | Componentes existentes preservados |
| SettingsSection/NavigationRow/Subpage | Já padronizado | Compartilhamento real de cabeçalhos, seções e navegação; sem wrapper novo |
| Cabeçalhos settings-content-card e cards de perfil/casal | Requer tratamento especializado | Há markup de título/descrição/ícone repetido, mas variantes, hierarquia e CSS próprios; adiado |
| LoveDatePicker de nascimento/relacionamento | Já padronizado | Conversão, limites e triggers inline preservados |
| LoveColorPicker de acento, fundo e card | Já padronizado | Modos sheet, callbacks, presets/custom e persistência intactos |
| Radios de tema/fundo/layout; seletor de estilo; preference-switch | Requer tratamento especializado | Sem controle compartilhado equivalente; teclado via radioKeyboard já reutilizado; sem extração |
| ProfileSkeleton, vazio da galeria/parceiro indisponível, feedback inline | Requer tratamento especializado | PageStatus/ContentSkeleton mudariam estrutura, tipografia e dimensões; não migrar |
| Modal de saída do espaço; BottomSheets de edição/parceiro/avatar/capa | Já padronizado na base | Manter conteúdo, presets, lifecycle, foco, scroll e especializações |
| Uploads, file inputs, ajustes/crop, zoom, pinch e viewers/feed | Não apropriado neste recorte | Não trocar labels de arquivo por botões nem alterar mídia/gestos |
| Sessão, persistência de perfil/aparência, PWA/update | Não apropriado neste recorte | Lógica e infraestrutura fora da migração |
| Brand | Não apropriado nos cabeçalhos atuais | Base disponível, mas sem consumidor nessas telas; inserir marca seria redesign |

## 3–5. Reuso, duplicações e migrações efetivas

Única adoção nova de componente: `TextField`, já importado em ProfilePage.
`TextAreaField`, Button, Avatar, PageHeader, SettingsComponents, Modal,
BottomSheet, LoveDatePicker e LoveColorPicker já eram usados; não são migrações
novas desta parte. PageStatus/ContentSkeleton/Brand foram avaliados, sem adoção.

Duplicações encontradas: moldura de campos simples, métricas literais de icon
buttons, cabeçalhos de cards e labels/feedback locais. Igualdade superficial
não justifica unificar cards, skeletons, seletores ou controles de mídia.

Implementado:

1. Nome em Configurações → Perfil: TextField com o mesmo value/onChange,
   maxLength=80 e required. Nenhum type/name/autocomplete novo.
2. E-mail no mesmo formulário: TextField com o mesmo valor, disabled e readOnly.
   Não se muda o tipo do input nem sua participação na validação/formulário.
3. Botão de fechar o editor do Perfil: duas regras CSS existentes passam a usar
   --icon-button-size (42px, largura/altura), --radius-icon-button (14px) e
   --icon-size-sm (18px, somente largura do svg). Altura do svg não foi alterada.

Nenhum componente/variante/token novo. Nenhum botão convertido para Button
apenas para forçar consistência. Os quatro campos do Stage 2.2 não foram editados.

## 6. Arquivos desta execução

- `web/src/features/profile/ProfilePage.tsx`: somente os dois campos acima.
- `web/src/styles/pages.css`: somente duas regras do botão de fechar o editor.
- Este documento, `docs/design-system-stage-6-part-1.md`.

O diff contra HEAD acumula etapas anteriores; não representa só esta execução.

## 7. Componentes e comportamentos preservados

UserProfilePage.tsx, SettingsComponents e demais componentes de Perfil não foram
editados. Também intactos: TextField.tsx, Button, tokens.css, components.css,
global.css, Modal/BottomSheet, LoveThemeProvider, providers de sincronização,
campos anteriores, mídia, crop, handlers de salvar/cancelar, validação,
autenticação, permissões e preferências.

Home, Agenda, Memórias e Finanças não foram modificados. As correções recentes
de Agenda/Finanças, o menu + e sua orquestração em AppShell, AppRouter,
CreationRouteOverlay e CreateTogetherPage permanecem intactos.
Backend, Supabase, PWA/SW, dependências, navegação, swipe/pinch e `/frontend`
ficaram fora da edição.

## 8. Compatibilidade visual e tokens

TextField produz a mesma estrutura de layout: label.field com span e input,
sem wrapper DOM adicional. Permanecem os mesmos seletores de .field, grid do
formulário, fonte, padding, borda, foco e disabled; a exceção de fonte iOS é a mesma.
O componente acrescenta somente associações de IDs/ARIA nesses campos.

O botão continua 42×42px, raio 14px e svg com largura 18px. Seletores,
especificidade, posição das regras, cores, sombras e todos os outros valores
foram mantidos. Não se impôs o alvo de 44px nem a classe .icon-button, que
importaria borda/estados adicionais.

Os três tokens consumidos têm uma declaração existente cada, nos valores acima;
não há override encontrado nos estilos inspecionados. Os tokens semânticos de cor
já consumidos foram mantidos, assim como temas claro/escuro/sistema, fundos
dark/black/gray, presets, acento e fundo customizados. Nada foi recalculado ou persistido.

Equivalência de estrutura e literais é verificável estaticamente; não constitui
comprovação de valores computados por browser ou paridade visual em dispositivo.

## 9. Acessibilidade

TextField reutiliza useId por instância, htmlFor/id e aria-labelledby do span.
Não foram introduzidos IDs fixos, live regions, autofocus, interceptação de teclas
ou ARIA manual conflitante. A label anterior já envolvia o input: a melhoria é
explicitar a associação pelo contrato compartilhado, não corrigir uma label ausente.
O nome mantém required nativo; o e-mail mantém disabled/readOnly e não ganha foco.
Erros gerais existentes continuam em role=alert; não se atribuem erros de API ao
nome ou e-mail sem evidência. Os nomes e estados do botão de fechar não mudaram.

## 10. Performance

Dois usos do componente leve existente, com geração de IDs e sem novo estado de
valor, efeito, contexto, animação, listener ou dependência. Nenhum cálculo extra
em galeria/feed, medição de layout ou trabalho de mídia. Alteração CSS declarativa.
Impacto esperado mínimo; não houve profiling nem medição em Android.

## Conferências estáticas e validações não executadas

- Estado inicial/Git diff e documentação anterior inspecionados por leitura.
- Comparação dos atributos dos dois inputs com o contrato real de TextField.
- Inspeção de seletores e definições/overrides dos três tokens existentes.
- Comparação textual em memória: desfazer somente as duas substituições em
  ProfilePage reproduz seu hash inicial; expandir somente os tokens nas duas
  regras locais reproduz o hash inicial de pages.css. Nenhum arquivo revertido
  em disco. O restante dos arquivos e alterações anteriores conferido por hashes.
- `git diff --check` e inspeção de whitespace do documento novo.

Não foram executados build, typecheck, testes, servidor, browser, emulador,
dispositivo, instalação ou migração. Não há validação visual/runtime nova.
Riscos pendentes: integração de tipos/compilação, anúncio por leitor de tela,
foco durante digitação e paridade visual em todos os temas/teclados móveis.

Verificação manual posterior: editar/cancelar/salvar Nome, required/limite de 80,
e-mail desabilitado, clique na label, Tab/Shift+Tab, nomes acessíveis, edição do
perfil e seu botão de fechar; temas/presets/acento/fundo próprios, viewport móvel
e fonte iOS. Os quatro campos anteriores e o menu + continuam candidatos a smoke
check do usuário, sem alteração de seus fontes nesta execução.

## 11–12. Pendências e próximo grupo

Stage 6 permanece incremental. Não foram migrados cartões, cabeçalhos locais,
feedbacks/skeletons, seleção, switches, controles de mídia ou páginas inteiras.

Próximo grupo recomendado, após validação desta parte: auditar somente ações de
texto simples ainda nativas em Perfil/Configurações e os cabeçalhos repetidos de
settings-content-card. Migrar apenas casos com DOM/CSS equivalente; adiar os que
exigirem variantes novas ou alteração visual. Não iniciar por seletores de
aparência, uploads, visualizadores, Agenda ou Finanças.

Execução encerrada no Stage 6 Part 1. Nenhum commit, push, deploy, migração,
instalação ou operação Git destrutiva.
