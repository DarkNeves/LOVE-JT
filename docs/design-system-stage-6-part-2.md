# Design System — Stage 6, parte 2: Configurações

## Estado inicial e escopo

Branch `main`, com 18 arquivos rastreados modificados e dez arquivos não rastreados.
Incluem o trabalho das etapas anteriores, a correção do menu + e a Parte 1 do
Stage 6. Todo esse trabalho foi preservado. Capturados hashes SHA-256 de 214
arquivos de `web/src` e `docs` antes das edições desta execução.

Referências revisadas nas etapas desta conversa: phase-1, stage-2-part-1,
stage-2-part-2, stage-3, stage-4, stage-5-part-1, stage-5-part-2-plus-menu,
plus-menu-agenda-finance-regression e stage-6-part-1. O checkout atual foi usado
como fonte de verdade para API, consumidores, CSS e estado inicial.

Escopo implementado: três cabeçalhos de cards de Configurações e o raio de dois
controles de voltar. Nenhuma página inteira migrada; feedback apenas auditado.
Os campos e o botão do Perfil migrados no Stage 6 Part 1 permanecem intactos.

## 1–2. Auditoria, consumidores e padrões repetidos

Inspecionados `features/profile/ProfilePage.tsx`, `SettingsComponents.tsx`,
os padrões compartilhados Button, PageHeader, PageStatus e os estilos relevantes
em pages.css/components.css. As subpáginas usam SettingsSubpage; o hub já usa
PageHeader, SettingsSection e SettingsNavigationRow.

Inventário definido antes de criar o componente novo:

| Implementação atual / consumidores | Duplicação e alternativa avaliada | Risco de compatibilidade | Classificação / decisão |
| --- | --- | --- | --- |
| Button para salvar, cancelar, editar informações, atualizar relacionamento, sair e confirmar; instalar/atualizar app | APIs primary/secondary/ghost/danger, loading, disabled e fullWidth já compartilhadas | Trocar handlers ou variantes mudaria comportamento/aparência; não há ganho real | Já padronizado; preservar |
| Botões nativos settings-hub-close e SettingsSubpage > header > button | Mesmo raio literal 14px; token radius-icon-button já existente | .icon-button mede 42px e adiciona borda/hover/active/transição; os atuais medem 44px e têm foco próprio | Seguro migrar somente raio para token equivalente; preservar elementos, medidas e handlers |
| Editar inline, copiar código, cards clicáveis, radios/switch e triggers de datas | Semelhança de elemento button; Button/.icon-button avaliados | Padding, tamanho, agrupamento, teclado, estado ou integração específicos | Especializado e intencionalmente preservado |
| SettingsSection no hub | Seções com título h2 e lista de navegação já compartilhadas | Transformá-las em cards acrescentaria estrutura/estilos diferentes | Já padronizado |
| Minhas informações (view profile), Nosso relacionamento e Informações do casal (view account) | Mesmo header.settings-content-card__header > span/ícone + div/h2/p | PageHeader usa h1/eyebrow/layout de página; SettingsSection inclui section/lista e não tem descrição/ícone | Seguro compartilhar como SettingsCardHeader, com três consumidores equivalentes |
| Cabeçalhos Conta, Atualizações e Instalar Love JT | Mesmo padrão de card, mas pertencem aos recortes de sessão/PWA | Cabeçalhos são apresentação, porém ampliar o diff nesses blocos não é necessário nesta parte | Adiado por risco/limite de escopo; candidatos após validar a extração |
| Labels appearance-group__label, fieldset/legend e cards quiet/danger | Classes de domínio já reutilizadas, com hierarquias distintas | Extração genérica mudaria agrupamento, semântica ou variantes | Especializado e intencionalmente preservado |
| profileError em três locais e relationshipError em um, com p.form-error/role=alert | CSS compartilhado já dá apresentação equivalente; ErrorState/PageStatus avaliados | ErrorState acrescentaria ícone, título, contêiner e dimensões de página | Já padronizado via CSS/semântica; não criar wrapper só para quatro linhas iguais |
| Aviso de upload/configuração, descrição de instalação iOS, modal-warning | form-warning, install-section__instructions e texto do diálogo têm papéis distintos | Unificar mudaria condição, apresentação ou anúncio | Especializado e intencionalmente preservado |
| Loading nos Button; cópia de código com Check/Clipboard e timer existente | Button já expõe disabled/aria-busy/spinner; feedback de cópia é local | Não transformar retorno de cópia em toast nem mudar duração; nenhum vazio genérico correspondente nas subpáginas | Já padronizado ou especializado; preservar |

### Por que um componente novo é justificado

`SettingsCardHeader` fica no arquivo compartilhado existente SettingsComponents,
sem nova arquitetura ou pasta. Há três consumidores reais com a mesma semântica
e estrutura, além de três candidatos adiados. PageHeader/SettingsSection não
oferecem o contrato equivalente sem alterações ou CSS compensatório.

A API é deliberadamente pequena: icon (LucideIcon), title e description, todos
obrigatórios porque os três consumidores possuem esses elementos. Não foram
criadas variantes, ações opcionais, níveis de heading configuráveis ou wrappers
de cards sem consumidores. A manutenção do HTML comum passa a um único ponto.

## 3–4. Reuso e migrações implementadas

- Novo export `SettingsCardHeader` em SettingsComponents, usado somente nos três
  cabeçalhos listados. Mantém header, classe, span, div, h2 e p existentes, com
  os mesmos ícones/textos e sem elemento DOM adicional.
- O span do ícone decorativo recebe aria-hidden=true. Título e descrição continuam
  no texto acessível. Nenhum ID novo ou mudança de nível de heading.
- `.settings-hub-close` e `.settings-subpage-header > button` passam de
  border-radius:14px para var(--radius-icon-button), cuja definição existente é 14px.

Reuso já existente, sem migração nova: Button, PageHeader, SettingsSection,
SettingsNavigationRow, SettingsSubpage, TextField/TextAreaField, Avatar, Modal,
BottomSheet e seletores de datas/cores. Nenhuma adoção nova de PageStatus.
Não foi introduzido componente React para icon buttons ou feedback.

## 5. Arquivos modificados/criados nesta execução

- `web/src/features/profile/SettingsComponents.tsx`: export do cabeçalho puro.
- `web/src/features/profile/ProfilePage.tsx`: import e três substituições de header.
- `web/src/styles/pages.css`: somente o raio nos dois seletores de Configurações.
- Este documento: `docs/design-system-stage-6-part-2.md`.

O diff contra HEAD inclui etapas anteriores; não deve ser atribuído integralmente
a esta parte. Os documentos e fontes previamente modificados foram preservados
fora das substituições explicitadas aqui.

## 6. Comportamento e componentes preservados

Nenhuma mudança em handlers, confirmação, destinos de navegação, formulário,
salvar/cancelar, required, disabled, loading, preferências ou feedback/timers.
Sessão, saída de conta/espaço, PWA/update e os três cabeçalhos adiados ficaram
textualmente intactos. Não foram alterados providers, serviços, backend,
Supabase, banco, dependências, autenticação ou persistência.

Modal/BottomSheet e seus contratos de presença/foco/histórico, gestos, mídia,
viewers e `/frontend` não foram editados. Nada mudou em Home, Agenda, Memórias,
Finanças, menu +, AppShell, AppRouter, CreationRouteOverlay ou CreateTogetherPage.
As correções anteriores de Agenda e Finanças foram preservadas.

## 7. Compatibilidade visual e tokens

Os headers renderizam a mesma árvore HTML, classes, ícones e conteúdo. As regras
de header/card não mudaram: gap 11px, margem inferior 17px, ícone em caixa 39px,
svg com largura 18px, h2 .82rem e descrição .59rem/1.45 permanecem existentes.
Não se tokenizaram valores sem equivalência semântica apropriada.

Único token adotado nesta execução: --radius-icon-button, 14px, com uma definição
e sem override encontrado no fonte. Nenhum token criado/alterado. Os botões de
voltar continuam 44×44px, svg com largura 19px, cores semânticas, padding e foco
anteriores. Nenhuma regra mudou de seletor, posição, especificidade ou ordem.

Temas claro, escuro, sistema, presets/acento/fundo personalizados, variantes de
fundo escuro, sombras, responsividade, blur e animações continuam sob o código
existente. Não há certificação de valores computados ou paridade visual por
browser; a equivalência descrita é de fonte/estrutura/literais.

## 8–9. Acessibilidade e performance

Melhoria pontual: ocultar da árvore acessível os ícones decorativos dos três
cabeçalhos, mantendo h2 e descrição. Não há IDs fixos/duplicados, live regions,
ARIA conflitante, listener de teclado ou mudança de semântica nativa.
Os botões continuam com labels, type e foco visível originais; loading/disabled
continuam sob Button. Erros mantêm role=alert e as condições de exibição.

O novo componente é função pura, sem hooks, estado, efeitos, contextos, timers,
medição, dependências ou animações. Não acrescenta DOM ao layout nem trabalho em
listas/mídia. Há a chamada do componente em três lugares, de custo esperado
mínimo; não se afirma melhoria mensurada ou redução de rerenders.

## Conferências estáticas e limites

- Estado inicial, documentos, APIs/consumidores e diff inspecionados por leitura.
- Busca por componentes equivalentes: não existe outro SettingsCardHeader;
  PageHeader/SettingsSection não preservariam o contrato dos headers de cards.
- Comparação textual em memória: retirar só o export novo de SettingsComponents,
  reverter só import/três substituições de ProfilePage e expandir só os dois
  tokens de raio em pages.css reproduz os hashes iniciais de cada arquivo.
- Hashes dos demais fontes/documentos conferidos, incluindo os campos e controle
  do Stage 6 Part 1, as correções do menu + e sua orquestração.
- `git diff --check` e inspeção do documento novo quanto a whitespace.

Não foram executados build, typecheck, testes, servidor, browser, emulador,
dispositivo, instalação ou migração. Não há confirmação nova de runtime,
leitor de tela, desempenho ou aparência. O usuário fará essas validações.

Validação posterior: conferir os três headers/ordem h1-h2/textos e ícones,
voltar pelo hub/subpáginas, foco/Tab, salvar/cancelar e feedback já existente,
44px/14px dos botões e todos os temas/acentos, viewport móvel e reduced motion.
Compilação e nomes acessíveis precisam de verificação técnica/manual posterior.

## 10–11. Pendências e próximo grupo recomendado

Não foram migrados páginas inteiras, botões especializados, controles de
aparência, cards, feedbacks locais, fluxos sensíveis ou os três headers adiados.

Depois de validar esta parte, o próximo grupo pequeno recomendado é adotar
SettingsCardHeader nos três headers equivalentes restantes, mantendo intactas
as ações de sessão/PWA e a descrição dinâmica de Conta. Isso é recomendação,
não implementação desta execução. Só extrair feedback inline se surgir
comportamento/apresentação repetido que o CSS atual não resolva adequadamente.

Execução encerrada no Stage 6 Part 2. Nenhum commit, push, deploy, instalação de
dependência, migração ou comando Git destrutivo foi realizado.
