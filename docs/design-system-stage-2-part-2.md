# Design System — Stage 2, parte 2

Auditoria estática em 17/10/2026, após leitura de `design-system-phase-1.md`
e `design-system-stage-2-part-1.md`. Escopo: campos, labels, apoio, validação e
seleção; adoção limitada em Perfil. Não é uma migração completa de formulários.

## Git inicial e escopo

Branch `main`. Já estavam modificados `web/src/components/common/Button.tsx`,
`web/src/styles/components.css` e `web/src/styles/tokens.css`. Os documentos
das fases anteriores estavam não rastreados. Todo esse trabalho foi preservado.
O diff contra HEAD inclui etapas anteriores e não representa apenas esta execução.

## Auditoria de campos e validação

Caminhos desta tabela relativos a `web/src`.

| Padrão | Implementações e consumidores reais | Decisão |
| --- | --- | --- |
| Texto | `.field` em `styles/components.css`; markup em AuthPage, PasswordRecoveryPage, ProfileOnboardingPage, ProfilePage, UserProfilePage, SharedNotePage, editores de Agenda/Memórias e Finanças | CSS já compartilhado; consolidar somente o markup simples de Perfil nesta execução |
| Textarea | Biografia em ProfilePage e UserProfilePage; descrição em SharedNotePage e editores de domínio | Duplicação real de label/textarea/contador; compartilhar a estrutura sem alterar rows, limites ou eventos |
| Numéricos | RGB em `components/common/LoveColorPicker.tsx`; recorrência em `features/agenda/EventComposerModal.tsx`; Finanças também usa texto/inputMode e parsing próprio para valores/dias | Não unificar number e moeda; nenhuma alteração de tipo, parsing ou limites |
| Datas/horas | LoveDatePicker, EventDateTimePicker, FinanceDateField e triggers locais, incluindo nascimento e início do relacionamento em ProfilePage | Seletores existentes mantidos; não converter datas para um input genérico |
| Labels e grupos | `label.field > span`, labels explícitos no Recado, fieldset/legend na Agenda e no estilo do card de perfil; `.form-stack`/`.form-row` compartilham layout | Preservar agrupamentos e CSS; extrair apenas a moldura repetida de campos simples |
| Ajuda/contadores | `.field > small`, `.character-count`, `.form-hint`; contadores de bio em dois editores de Perfil | Manter os small como filhos diretos de .field, conectando-os ao controle com aria-describedby |
| Obrigatório/opcional | required/minLength/maxLength nativos; texto “opcional” em Perfil e Recado; regras específicas nos formulários | Repassar required e manter textos existentes; não criar asterisco obrigatório ou regra nova |
| Disabled/readOnly | E-mail disabled/readOnly em ProfilePage; convite readOnly em PairingPage; editor de Perfil disabled durante salvamento | Preservar atributos nativos e handlers; não trocar por aria-disabled nem impedir foco manualmente |
| Erros | `.form-error` com role=alert em Perfil, Recado, Auth, Agenda e Memórias; `.form-warning`/`.form-hint`; Finanças associa alguns erros com aria-invalid/aria-describedby e refs | Mensagens gerais permanecem no formulário; não inferir que um erro de API invalida um campo específico |
| Foco/estado | `.field input/textarea/select` compartilham foco, placeholder, dimensões e transição; input disabled tem regra própria; exceção iOS de fonte mínima em global.css | Reusar CSS e tokens sem alterar seletores, ordem, contraste ou a exceção iOS |

Não há biblioteca de formulários nas dependências de `web/package.json`.
O estado, as regras de validação e o envio continuam pertencendo aos consumidores.

## Auditoria dos controles de seleção

| Controle | Evidência | Decisão |
| --- | --- | --- |
| Switch | `.preference-switch` em ProfilePage; `.finance-fixed-switch` em FinanceTransactionSheet | A preferência tem um uso; os switches financeiros têm semânticas próprias. Não satisfazem o critério de múltiplos usos simples com comportamento suficientemente igual para extração segura agora |
| Checkbox | Checkboxes nativos em EventComposerModal, para opções do evento | Manter labels, checked, handlers e lógica da Agenda; sem migração |
| Radio | Aparência/fundo escuro/layout de galeria em ProfilePage; LoveColorPicker; filtros e opções financeiros | `utils/radioKeyboard.ts` já compartilha setas, Home/End, foco e ativação, ignorando disabled. Reusar a arquitetura existente; persistência e handlers permanecem locais |
| Segmentados/toggles | `aria-pressed` em filtros da Agenda e exportação de Memórias; seleção visual de estilo do card em ProfilePage | Propósitos e semânticas diferentes; não impor role=radio nem trocar comportamento de teclado nesta etapa |
| Select | Select nativo de status em EventComposerModal; seletores financeiros são botões com diálogos especializados | Manter select e botões especializados; não criar uma coleção nova de controles |

Nenhum controle de seleção, preferência ou persistência foi alterado nesta parte.

## Implementação realizada

Criado `web/src/components/common/TextField.tsx`, com dois exports:

- `TextField`: label e input nativo.
- `TextAreaField`: label e textarea nativo.

Ambos compartilham uma moldura interna `FieldFrame` e o hook interno
`useFieldDescription`. Os dois exports têm múltiplos consumidores reais nos campos
migrados. Nenhum novo diretório, contexto de formulário, dependência ou animação.

API de apresentação: `label` (ReactNode), `labelClassName`, `supportingText` (string)
e `supportingTextClassName`. As props de controle usam `ComponentPropsWithRef<'input'>`
ou `ComponentPropsWithRef<'textarea'>`, preservando os tipos nativos de eventos,
value/defaultValue, name, type, inputMode, autoComplete, required, disabled,
readOnly, limites, atributos aria/data, style, className e ref do React 19.
`className` continua sendo a classe do controle; a moldura usa a classe .field existente.
Não há parsing, estado de valor, validação ou envio dentro desses componentes.

O HTML continua `label.field > span + input/textarea + small opcional`, sem wrapper
DOM adicional. O pequeno componente React interno não adiciona elemento ao layout.
Labels sr-only, contadores e classes específicas dos consumidores foram preservados.

## Acessibilidade e mensagens de erro

- `useId` gera IDs estáveis na vida da instância. Um id explícito do consumidor é
  respeitado; htmlFor e o id do controle são correspondentes. IDs de label/apoio
  são gerados por instância, sem depender de índices, valores ou textos mutáveis.
- O nome usa o span da label via aria-labelledby, evitando que o contador dentro
  do label seja incorporado ao nome do campo. Se o consumidor já fornece
  aria-labelledby, ele é respeitado; se fornece aria-label sem aria-labelledby,
  não é criado um aria-labelledby que sobreponha esse nome.
- O small de apoio recebe ID e é acrescentado ao aria-describedby já fornecido.
  Sem supportingText, a descrição externa é repassada. O contador muda seu texto,
  não o ID nem a identidade do controle; não há live region nova.
- `aria-invalid`, `aria-errormessage` e referências externas de erro continuam sendo
  props nativas repassadas. Não foi criada uma prop error nem uma nova mensagem
  visual: os consumidores escolhidos usam erros gerais, que não devem ser
  atribuídos automaticamente ao nome ou à biografia.
- `profileError` e `pageError`, os parágrafos .form-error com role=alert e suas
  condições continuam exatamente nos pontos existentes. Uma futura migração de erro
  de campo deve passar o ID real em aria-describedby e o estado real em aria-invalid.
- required continua nativo. Não se adicionou indicador visual novo, validação extra,
  autofocus, listener de teclado, efeito de foco ou handler duplicado.

Exemplo do uso efetivamente adotado em UserProfilePage:

```tsx
<TextAreaField label="Bio" value={bio}
  onChange={(event) => setBio(event.target.value)} maxLength={240} rows={3}
  placeholder="Conte um pouquinho sobre você…" disabled={isSaving}
  supportingText={`${bio.length}/240`} />
```

## Adoção limitada

| Arquivo | Campos migrados | Preservado |
| --- | --- | --- |
| `web/src/features/profile/ProfilePage.tsx`, subpágina Meu card de perfil | Frase curta e biografia | Os mesmos estados/setters, maxLength 60/240, placeholder, rows=4, labels sr-only e classe character-count |
| `web/src/features/profile/UserProfilePage.tsx`, edição de perfil | Nome e bio | Os mesmos estados/setters, maxLength 80/240, required do nome, disabled durante salvamento, rows=3 e contador |

Somente quatro campos em dois arquivos. Funções de salvamento, validação, upload,
permissões, eventos de formulário, rotas e BottomSheet não foram modificados.
Não houve migração dos demais campos dessas páginas nem dos formulários sensíveis.

## Tokens e compatibilidade visual

`components.css` passa a consumir tokens existentes no trecho de campos:
`--space-7`, `--space-12`, `--space-2`, `--font-weight-semibold`,
`--font-weight-regular`, `--control-height`, `--border-width-thin`,
`--border-width-focus`, `--radius-control`, `--motion-duration-standard`,
`--motion-ease-standard` e `--line-height-supporting`.

Mantidos os valores anteriores: gap 7 px, altura mínima 50 px, padding 12/14 px,
borda 1 px, raio 15 px, pesos 600/400, foco 2 px com offset 2 px, transição 160 ms/ease,
line-height de textarea 1.65. Permanecem literais os valores sem token semântico
apropriado (como fonte de input 0.82rem, label 0.76rem e padding horizontal 14 px).
Não se reutilizam tokens de outros papéis só porque possuem o mesmo número.

Nenhum token novo, mudança de paleta ou de tema. `tokens.css` e `Button.tsx`
permanecem idênticos ao início desta execução. Os seletores CSS e a ordem de suas
regras permanecem iguais; overrides de Perfil, Finanças e iOS continuam aplicáveis.
O impacto visual esperado é zero, mas a descrição acessível dos contadores melhora.

## Verificações e limites

Verificações executadas:

- `git status --short` e `git branch --show-current`: branch e alterações iniciais.
- `Get-Content` e `rg`: documentos anteriores, APIs, estilos, consumidores,
  validação, seleção e associações acessíveis; sem executar a aplicação.
- `git diff -- ...` e `git diff --stat`: revisão de escopo e dos quatro campos.
- Comparação textual em memória com os arquivos capturados antes das edições:
  tokens.css, Button.tsx e os dois documentos anteriores idênticos; expansão das
  variáveis em components.css equivalente ao CSS inicial, desconsiderando finais
  de linha. A comparação não usa motor CSS nem comprova layout.
- Nos dois arquivos de Perfil, o restante do código é idêntico após excluir os
  dois campos migrados e o import novo de cada arquivo. Os atributos value,
  onChange, maxLength, rows, placeholder, required e disabled dos campos são
  textualmente equivalentes aos anteriores.
- Inspeção manual do componente: uma chamada incondicional a useId por campo,
  labels/descrições com referências correspondentes, atributos e refs nativos
  repassados; nenhum estado, efeito, listener ou transformação de valor.
- `git diff --check`: sem erros de whitespace. Há somente avisos Git de conversão
  LF/CRLF em arquivos já modificados. Os dois arquivos novos também foram
  inspecionados e não possuem whitespace no fim das linhas.

Essas são inspeções estáticas, não execução de testes ou validação de compilação.
Sem confirmação visual, runtime, typecheck ou leitor de tela nesta execução.

Quando autorizado, executar `npm --prefix web run typecheck` e
`npm --prefix web run build`; esses comandos não foram executados aqui.
Conferir digitação sem perda de foco, limites, required, disabled, label click,
contadores, Tab/Shift+Tab e nome/descrição por leitor de tela nos quatro campos;
verificar temas, cores próprias, teclado móvel, fonte mínima iOS e reduced motion.

Riscos remanescentes: atributos nativos são preservados pela tipagem/spread, mas
precisam de verificação de compilação; IDs explícitos externos continuam exigindo
unicidade do consumidor. A associação adicional de apoio altera intencionalmente
a descrição anunciada. Não há garantia de contraste para todas as cores personalizadas.

## Pendências e próximo passo recomendado

Permanecem locais o markup de outros campos, mensagens de erro de domínio, seleção,
switches, checkboxes e grupos especializados. Não migrar os campos sensíveis antes
de validar o padrão e auditar foco, refs, parsing e regras de cada consumidor.
Mantidos fora do escopo Auth, finanças, editor da Agenda, composer de Memórias,
seletores de datas/cores, uploads, visualizadores, navegação, bootstrap e PWA.

Recomendação, não implementação: validar as fundações acumuladas antes de ampliar
a adoção. O próximo estágio do roteiro é Stage 3 (motion), com auditoria própria
das durações/curvas e reduced motion; não conectar prematuramente timers de domínio
a tokens nem alterar gestos. Outras adoções do Stage 2 podem ser feitas por necessidade
real, após validação, sem exigir a migração global das páginas.

Backend, Supabase, banco, autenticação, permissões, finanças, PWA/Service Worker,
notificações, navegação, gestos e `/frontend` intactos. Nenhum commit, push, deploy,
instalação de dependência ou migração de banco foi realizado.
