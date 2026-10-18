# Design System — Stage 6, parte 4: Home

## Estado inicial e escopo

Branch `main`, com 19 arquivos rastreados modificados e 12 arquivos não rastreados.
Todo o trabalho anterior foi preservado. Capturados hashes SHA-256 de 216 arquivos
de `web/src` e `docs` antes das edições. O diff contra HEAD acumula etapas anteriores
e não representa somente esta parte.

Revisada a documentação do Design System disponível nas etapas desta conversa,
especialmente os relatórios Stage 6 Parts 1–3, e confrontada com o checkout atual.
Escopo efetivo: atributos acessíveis em ações simples e dois espaçamentos do
cabeçalho da Home. Não houve migração integral nem extração de componentes.

## 1. Arquitetura inspecionada

- `HomePage.tsx`: cabeçalho Brand/Avatar, carrossel do relacionamento, cinco seções
  identificadas (resumo inteligente, memórias, agenda, recado e meta), atualização
  manual e viewer de galeria. Os blocos são apresentados por data.sectionOrder.
- `HomeSection.tsx`: estrutura compartilhada de section/header/h2/body, com ícone,
  link/estado/handler opcionais, slot action e naturalHeight. Motion layout=position
  com redução de movimento existente. Também é consumidor de Finanças; não foi editado.
- `useHomeData.ts`: consultas/cache, estados parciais, refresh, Realtime e ordem
  personalizada. Inspecionado quanto às dependências; nenhuma alteração.
- `RelationshipCardsCarousel.tsx`: relação entre RelationshipCard e CoupleSummaryCard,
  armazenamento da seleção, swipe, controles de navegação e perfil em sheet.
- `RelationshipCard.tsx`: duração, datas, celebração e ambientações próprias.
- `HomeAgendaSmartCards.tsx`/homeAgendaCardSelector: resumo de domínio, disponibilidade,
  destinos, estados compactos e Modal de data especial; apresentações preservadas.
- Dependências de mídia: Avatar, carregamento de imagens, usePhotoMediaViewer e
  GalleryPhotoViewer; nenhuma alteração de preview, viewer, imagem ou gesto.
- Estilos de Home em pages.css; bases de .icon-button/.refresh-button/PageStatus e
  skeletons em components.css; motion/foco globais e tokens existentes.

HomePage também coordena sinais de conteúdo/entrada prontos com os providers de
boot/PWA. Esses efeitos, callbacks, frames e condições foram preservados; não se
reinterpretou readiness como oportunidade de consolidação visual.

## 2–3. Reuso existente e classificação

| Padrão observado | Reuso/duplicação real | Classificação e decisão |
| --- | --- | --- |
| Cinco seções em HomePage | HomeSection já compartilha header h2, ícone, link, action/body e motion; há consumidores em Finanças | Já padronizado; não criar outro heading/card nem alterar a base |
| Criar memória/evento e editar recado nos headers | SectionAction já usa Link e .icon-button/.icon-button--soft, com label acessível; Plus decorativo repetido por consumidor | Já padronizado; melhoria segura apenas aria-hidden no ícone compartilhado |
| Atualizar início | Botão nativo com .refresh-button, texto/ícone/disabled ligados a isRefreshing; classe reutilizada em outras telas | Seguro melhorar semântica busy e ocultar ícone; não substituir por Button |
| Button compartilhado | Disponível, mas sem uso direto nos fontes da Home; ErrorState possui ação opcional de retry, não passada nos quatro usos atuais | Não forçar adoção: Button acrescentaria medidas, variantes, span e spinner diferentes do refresh de 16px |
| Loading/erro/vazio dos previews | ContentSkeleton nas quatro seções de conteúdo; ErrorState em quatro e EmptyState em três; meta vazia é link específico | Já padronizado quando equivalente; preservar texto, condições e links de domínio |
| Resumo inteligente: preparando/indisponível/outros insights | Mesmo .home-agenda-smart-empty e role=status, com texto/ícone de domínio | Específico e intencionalmente preservado; LoadingState/PageStatus alterariam apresentação |
| Cabeçalho da página | Brand compact, Avatar e Link com nome acessível/estado de navegação próprios; PageHeader não é usado | Específico; impor eyebrow/h1/layout de PageHeader seria redesign |
| Gap do cabeçalho e margem do texto de apoio | Literais 18px/6px já representados por tokens existentes de espaço | Seguro consolidar os dois valores locais em tokens idênticos |
| Relação/casal/carrossel | RelationshipCard e CoupleSummaryCard, interação e dimensões próprias | Domínio específico e intencionalmente preservado |
| Previews de memórias/recado/meta e agenda | Mídia, cores de conteúdo, datas, filtros, hierarquia e navegação especializados | Arriscado/desnecessário converter em cards/labels genéricos |
| Relógios de minuto/dia, readiness e ordenação | Existem timers com finalidades distintas, além de motion CSS/Framer | Fora do recorte visual; não extrair hooks/providers nem unificar tempos |

Não foi encontrada duplicação que justifique novo componente ou wrapper nesta
parte. Home já reutiliza as bases adequadas; o objetivo não exige substituir
controles especializados apenas para aumentar o número de componentes migrados.

## 4–5. Alterações efetivamente implementadas e arquivos

`web/src/features/home/HomePage.tsx`:

1. Plus dentro de SectionAction recebe aria-hidden=true. Link, to, classes e
   aria-label existentes permanecem exatamente iguais.
2. Botão Atualizar início recebe aria-busy=data.isRefreshing, com o mesmo estado
   já usado pelo disabled/texto/rotação. Handler data.refresh não foi alterado.
3. RefreshCw desse botão recebe aria-hidden=true; mantém tamanho 16 e classe spin
   sob a mesma condição. Nenhum texto ou timing foi modificado.

`web/src/styles/pages.css`, somente duas declarações:

- .home-header: gap 18px → var(--space-18).
- .home-header > div > p: margin-top 6px → var(--space-6).

Criado este documento: `docs/design-system-stage-6-part-4.md`.
Nenhum novo componente, hook, provider, variante, estado ou dependência.

## 6. Componentes e funcionalidades intencionalmente preservados

HomeSection, useHomeData, RelationshipCard, RelationshipCardsCarousel,
CoupleSummaryCard, HomeAgendaSmartCards e seu seletor permanecem intactos.
Também preservados: timers, lógica da meta, previews/mídia, datas/recorrência,
recado, ordenação personalizada, navegação, galerias/viewers, loading/skeletons,
boot/PWA e seus sinais de prontidão. Não se aplicaram estilos em cards ou previews.

Não foram editados ProfilePage, SettingsComponents e demais fontes de Perfil/
Configurações, componentes compartilhados, tema/persistência, CSS global ou tokens.
As alterações das Parts 1–3 e todas as correções do menu +, Agenda e Finanças
permanecem intactas. AppShell, AppRouter, CreationRouteOverlay, CreateTogetherPage,
backend/Supabase, notificações, PWA/SW e `/frontend` não foram modificados.

## 7. Acessibilidade

Os links SectionAction já tinham nomes acessíveis; o Plus passa a ser explicitamente
decorativo. O refresh mantém seu nome textual e disabled nativo e expõe a mesma
ocupação visual por aria-busy. Isso não cria live region nem garante um anúncio
novo de atualização em todos os leitores. Ícone giratório decorativo não integra
o nome acessível. Não foram introduzidos IDs, handlers, foco automático ou traps.

HomeSection já usa h2 e oculta ícones/chevrons decorativos; nomes de links/botões,
foco CSS, controles do carrossel, role=status dos estados compactos e role=alert
de erro foram preservados. Não foi introduzido PageHeader/h1 para alterar a
hierarquia existente. Teclado e leitores de tela exigem validação posterior.

## 8–9. Tokens e compatibilidade visual

Reutilizados somente --space-18 (18px) e --space-6 (6px). Nenhum token criado,
renomeado ou alterado; sem override encontrado nos fontes inspecionados.
As declarações locais mantêm seletores, ordem e especificidade. A margem inferior
22px do header e a fonte .67rem do apoio permanecem literais: não se usa um token
de outro papel apenas por coincidência de valor.

Não há mudança de dimensões, disposição, espaçamento efetivo previsto, raio,
sombras, cores, safe areas, motion ou responsividade. As cores já dependiam de
tokens semânticos e os temas claro/escuro/sistema, acento e fundo personalizados
mantêm seus contratos atuais. CSS não contém seletores para os atributos ARIA
adicionados nos elementos desta mudança.

Equivalência estática de literais/markup não comprova aparência ou valores
computados em browser. Nenhuma validação visual foi executada.

## Performance, conferências estáticas e limites

Impacto esperado mínimo: três atributos ARIA derivados de valores já existentes
e duas variáveis CSS. Sem cálculos, efeitos, renders de componentes adicionais,
listeners, medições, animações ou dependências novos. Nenhum profiling realizado.

Conferências realizadas:

- Git inicial, documentos, consumidores, estilos, tokens e APIs inspecionados.
- Comparação textual em memória: remover somente os três atributos ARIA de
  HomePage e expandir somente os dois tokens locais de pages.css reproduz os
  respectivos hashes SHA-256 iniciais. Nenhum arquivo revertido em disco.
- Hashes dos demais fontes/documentos comparados ao snapshot inicial, incluindo
  todos os fontes das etapas anteriores, Perfil/Configurações, menu + e correções.
- `git diff --check` e inspeção de whitespace do documento novo.

Não foram executados builds, typechecks, testes, servidores, browsers,
emuladores, dispositivos, instalações ou migrações. Sem comprovação de runtime,
contraste, performance ou anúncio em leitor de tela nesta execução.

Validação posterior: conferir espaçamento do header, temas e viewport móvel;
nomes das três ações de seção; refresh normal/ocupado, disabled, teclado e foco;
ausência de alteração visual nos estados prontos/carregando/erro. Os contratos
de carrossel, meta, previews, ordenação e loading continuam existentes, sem nova
certificação funcional por esta inspeção estática.

## 10–11. Pendências e próximo grupo recomendado

Home não foi totalmente migrada nem redesenhada. Permanecem locais os controles
especializados e estados compactos de domínio; HomeSection e o CSS compartilhado
já resolvem a repetição significativa encontrada. Eventual adoção adicional de
tokens deve continuar local e equivalente, sem alterar os componentes protegidos.

Próximo grupo recomendado, após validar esta parte: auditoria da listagem de
Memórias, limitada a ações simples e feedbacks, preservando galerias, viewers,
gestos, composer e persistência. Trata-se apenas de recomendação; nenhum fonte
desse grupo foi modificado nesta execução.

Execução encerrada no Stage 6 Part 4. Nenhum commit, push, deploy, migração,
instalação ou operação Git destrutiva.
