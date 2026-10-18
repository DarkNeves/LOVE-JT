# Design System — Stage 6, parte 5: listagem de Memórias

## Estado inicial e escopo

Branch `main`, com 20 arquivos rastreados modificados e 13 arquivos não rastreados.
Todo o trabalho anterior foi preservado. Capturados hashes SHA-256 de 217 arquivos
de `web/src` e `docs` antes das edições. O diff contra HEAD acumula etapas anteriores.

Documentação de referência revisada nesta conversa: phase-1, stage-2-part-1,
stage-2-part-2, stage-3, stage-4, stage-5-part-1, stage-5-part-2-plus-menu,
plus-menu-agenda-finance-regression e Stage 6 Parts 1–4. APIs e consumidores
foram conferidos no checkout atual, sem assumir equivalência pela documentação.

Recorte implementado: semântica acessível de ações simples da listagem e dois
espaçamentos locais. Nenhum componente novo ou migração integral de Memórias.

## 1. Arquitetura auditada

- `MemoriesPage.tsx`: listagem feed/galeria, PageHeader, filtros Todas/Favoritas,
  estados de recurso, agrupamentos, cards de memória/conquista, atualização e
  composição dos viewers/sheets. Também contém helpers locais de ações de mídia,
  download e exclusão, que não foram editados.
- `useMemories.ts`: sessão/casal, cache, carregamento de posts/metas, refresh,
  Realtime, mutações e permissões. O caminho atual consulta até 100 posts e pode
  resolver uma memória solicitada separadamente; não foi acrescentada paginação
  ou modificada qualquer estratégia de carregamento.
- `MemoryCardVisual.tsx` e `MonthlyGoalCardVisual.tsx`: visuais de domínio
  reutilizados, mídia, cores, autor, datas, interações e props de prioridade.
- Dependências de apresentação: Avatar, MemoryMediaLayout, TapCard, PageTransition,
  PhotoViewer, MemoryPhotoViewer, GalleryPhotoViewer, PartnerProfileSheet,
  ConquestPhotoEditor e MemoryShareStudio lazy/Suspense/boundary existentes.
- CSS de listagem e controles em pages.css; bases de botões, refresh, PageStatus
  e ContentSkeleton em components.css; tokens/foco/motion existentes.

Inspeção dos componentes protegidos foi limitada ao contrato/dependências;
não houve reescrita de persistência, gestos, galerias ou renderização de imagens.

## 2–4. Reuso, duplicações e classificação

| Padrão / consumidores | Situação observada | Classificação e decisão |
| --- | --- | --- |
| Cabeçalhos Memórias/Galeria | PageHeader existente com h1; grupos de fotos com h2 | Já padronizado; preservar conteúdo/semântica e organização |
| Loading da lista | ContentSkeleton variant memories, com label e apresentação específica de três cards | Já padronizado; nenhuma troca por spinner nem mudança de duração/skeleton |
| Erro/retry e vazios de lista/favoritas | ErrorState/EmptyState existentes de PageStatus; retry usa Button internamente | Já padronizado; textos, condições e ação atual mantidos |
| Nova/Criar memória | Links com .button/.button--primary e tamanho compacto quando existente | Já padronizado via CSS e semântica de navegação; não trocar Link por Button |
| Abrir galeria/voltar à lista | Botões com texto, classes open-gallery-button/gallery-back e dimensões próprias | Especializado e preservado; Button/.icon-button alterariam layout/medidas/estados |
| Ícones das quatro ações acima | Plus, Grid2X2 e ArrowLeft acompanham texto suficiente para nomear ação/destino | Seguro melhorar somente aria-hidden dos SVGs decorativos |
| Atualizar memórias | Native button.refresh-button, ícone 16px, disabled/texto ligados a isRefreshing; mesma base CSS de outros módulos | Seguro expor aria-busy e ocultar ícone decorativo; não substituir por Button, que usa outra apresentação/spinner |
| Espaçamento do cabeçalho/toolbar | Dois literais de 10px possuem token de espaço equivalente | Seguro consolidar somente essas duas declarações |
| Card/ações de memória e conquista | MemoryCardVisual/MonthlyGoalCardVisual, Avatar interno, ações com labels/pressed/expanded e estilos de domínio | Especializado e preservado; não aplicar icon-button de 42px sobre controles de 34/27px |
| Barras de ação em viewers e mensagens de download/exclusão | Markup semelhante, mas callbacks, busy, autoria, confirmação e permissões diferentes | Adiado; compartilhamento exigiria auditar fluxos protegidos, fora deste recorte |
| Filtros/ordenação/agrupamento e transições feed/galeria | Estado, seletores e motion próprios; filtros já têm grupo/aria-pressed | Especializado e preservado; não trocar semântica/teclado nem extrair componente |
| Imagens, crop, viewers, compartilhamento, edição e exclusão | Infraestrutura de mídia/persistência, otimizações de carregamento e gestos | Protegido; nenhuma migração |

Há repetição visual em ações/feedbacks de domínio, mas não foi encontrada uma
extração segura com benefício suficiente neste escopo. A repetição simples já
usa bases compartilhadas. Nenhum wrapper genérico foi criado para forçar adoção.

## 5–6. Alterações implementadas e arquivos

`web/src/features/memories/MemoriesPage.tsx`:

- aria-hidden=true apenas em ArrowLeft de Memórias, Plus de Nova, Grid2X2 de
  Abrir galeria, Plus de Criar memória no EmptyState e RefreshCw do refresh.
- aria-busy=memories.isRefreshing no botão Atualizar memórias, com o mesmo estado
  já usado por disabled, texto e rotação. A condição status=ready continua no pai.

São cinco ícones decorativos e um atributo de ocupação, sem mudança de texto,
handler, className, type, Link/to ou estado. Nenhuma modificação nos helpers
locais de card, mídia, compartilhamento, download ou exclusão.

`web/src/styles/pages.css`:

- `.memories-view > .page-header`: margin-bottom 10px → var(--space-10).
- `.memories-toolbar`: gap 10px → var(--space-10).

Criado somente este documento: `docs/design-system-stage-6-part-5.md`.
Nenhum outro arquivo foi editado nesta execução. Nenhum novo componente/API,
hook, provider, estado, efeito ou dependência.

## 7. Tokens e compatibilidade visual

Reutilizado --space-10, já definido como 10px e sem override encontrado no fonte.
Nenhum token criado/alterado. Mantidos todos os seletores, ordem, especificidade,
overrides de galeria e regras responsivas. A margem 13px da toolbar permanece
literal; não foi arredondada para um token diferente.

Cards, imagens, aspect ratios, fontes, cores, raios, sombras, espaçamento efetivo
previsto, safe areas e animações permanecem os anteriores. Não houve mudança
em light/dark/system, acento/fundo personalizados ou cores próprias das memórias.
Nenhum CSS de card/viewer/filtro foi editado. Não há seletor CSS encontrado que
estilize os atributos ARIA acrescentados nestes controles.

Equivalência de fonte/literais não é comprovação visual ou de valores computados
por browser. Não foi executada validação visual nesta parte.

## 8. Acessibilidade

Os cinco SVGs acompanham texto visível que já nomeia ações/destinos; não contêm
informação exclusiva nem controles. aria-hidden é aplicado ao ícone, não ao
Link/button/texto. Nomes acessíveis, destinos e handlers permanecem existentes.

O refresh expõe ocupação real do caminho manual: useMemories.refresh chama load(true),
que ativa isRefreshing e o libera ao concluir. Mantidos disabled nativo e texto
Atualizando…; nenhuma live region foi adicionada e não se promete anúncio novo
em todo leitor de tela. Não se aplica busy à página inteira ou ao retry.

Filtros, aria-pressed/expanded de interações, nomes dos icon-only de cards,
headings h1/h2, foco CSS, role=status do skeleton e role=alert do ErrorState
foram preservados. Nenhum ID, foco automático, trap ou handler de teclado novo.

## 9–11. Preservação, desempenho e verificações

Protegidos e intactos: criação/edição/exclusão, uploads, Cloudinary/Supabase,
permissões/visibilidade do casal, datas, ordenação de mídia, filtros, sorting,
estratégias de carga/paginação, galeria, fullscreen, pinch/swipe, navegação de
fotos e rotas, animações e renderização/lazy loading de imagens.

Impacto esperado mínimo: seis atributos ARIA e duas variáveis CSS, sem novos
wrappers, cálculos, efeitos, contextos, animações ou carga de dados. Nenhum
profiling nem promessa de redução de rerenders.

Conferências estáticas realizadas:

- Git inicial, documentação, componentes/props, estados, CSS e tokens por leitura.
- Comparação em memória: retirar somente os seis atributos adicionados em
  MemoriesPage e expandir somente os dois tokens locais de pages.css reproduz
  os respectivos hashes SHA-256 iniciais. Nenhum arquivo revertido em disco;
  confirma que todo o restante do código, inclusive fluxos protegidos, foi preservado.
- Hashes dos demais fontes/documentos comparados ao snapshot, incluindo todas as
  alterações anteriores de Home, Perfil/Configurações e menu +/Agenda/Finanças.
- `git diff --check` e inspeção de whitespace do documento novo.

Não foram executados build, typecheck, testes, servidor, browser, emulador,
dispositivo, instalação ou migração. Sem validação nova de runtime, performance,
leitor de tela ou paridade visual.

Pendente para o usuário: conferir nomes/teclado/foco das ações e refresh
normal/ocupado, header/toolbar e espaçamento em viewport móvel/temas, estados de
loading/erro/vazio/favoritas e proteção contra regressões nos fluxos existentes.
Compilação e anúncio de aria-busy também requerem validação posterior.

## 12. Pendências e próximo grupo recomendado

Listagem não foi totalmente migrada; os padrões simples já reutilizam bases e
as especializações de cards, ações/viewers e feedbacks de domínio foram adiadas.
Qualquer extração futura deve manter permissões, lifecycle e apresentação sem
transformar uma migração visual em alteração de mídia/persistência.

Próximo grupo recomendado, após validar esta parte: auditoria limitada do Recado
compartilhado, começando por campos simples e mensagens, preservando cores,
conteúdo e salvamento. É somente recomendação; nenhum fonte desse grupo mudou.

Stage 6 Parts 1–4, Home, Perfil, Configurações e todas as correções do menu +
permanecem intactos. AppShell, AppRouter, CreationRouteOverlay, CreateTogetherPage,
Agenda/Finanças, Modal/BottomSheet, PWA/SW, notificações, backend/Supabase e
`/frontend` não foram modificados.

Execução encerrada no Stage 6 Part 5. Nenhum commit, push, deploy, migração,
instalação ou operação Git destrutiva.
