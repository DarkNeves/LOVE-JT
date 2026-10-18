# Design System — Stage 2, parte 1

Inspeção estática em 17/10/2026, após a leitura de `design-system-phase-1.md`.
Escopo: avaliar e oficializar as fundações existentes, com ajustes mínimos.
Sem build, testes, typecheck, servidor, navegador, emulador ou instalação.

## Estado inicial e preservação do Stage 1

Branch `main`. Já estavam modificados `web/src/styles/tokens.css` e
`web/src/styles/components.css`; `docs/design-system-phase-1.md` estava não rastreado.
Essas alterações do Stage 1 foram preservadas. O inventário anterior não foi editado.
O diff contra HEAD inclui as duas etapas; não atribuir todas as mudanças CSS ao Stage 2.

## Componentes oficiais e avaliação

Todos os caminhos de componentes nesta seção são relativos a `web/src`.

| Componente / padrão oficial | API e consumidores existentes | Decisão nesta parte |
| --- | --- | --- |
| `components/common/Button.tsx` | Atributos nativos de button, `variant`, `isLoading`, `icon`, `fullWidth`, `className`, `children`; usado em Auth, Perfil, Agenda, Memórias, Metas, Recado e Finanças | Mantido; adicionado somente `aria-busy` durante loading |
| `.icon-button` em `styles/components.css` | button nativo para ações; Link/a para navegação; modificador `icon-button--soft`. Exemplos: Modal, HomePage, MonthlyGoalPage, AgendaShell e controles financeiros | Mantido como padrão compartilhado CSS; dimensões, borda, raio e transição passam a tokens com valores idênticos |
| `LoadingState`, `EmptyState`, `ErrorState` em `components/common/PageStatus.tsx` | Loading: label/compact; vazio: title/description/icon/action/compact; erro: title/message/onRetry/compact. EmptyState/ErrorState têm consumidores nas telas principais; ErrorState também no bootstrap. LoadingState não possui consumidores atuais | Base existente reconhecida; nenhum código alterado, sem ampliar o uso do export não consumido |
| `ContentSkeleton` e `AppPageSkeleton` em `components/common/ContentSkeleton.tsx` | Variantes home-memories/home-agenda/home-note/memories/agenda/profile/note; ContentSkeleton aceita label e é usado em Home, Agenda, Memórias e Recado. A variante profile e o export AppPageSkeleton não têm consumidores externos atuais | Mantidos; nenhuma abstração nova ou alteração no loading |
| `components/common/Avatar.tsx` | src/name/size/crossOrigin/exportFallback; usado em Home, onboarding, cards de memória, Perfil e exportação | Mantido; preservar otimizações de imagem iOS, iniciais, alt e fallback de exportação |
| `components/common/Brand.tsx` | compact; usado em Home, Auth, recuperação, pairing, onboarding e loading | Mantido; nome Love JT e ícone decorativo existentes |
| `components/common/PageHeader.tsx` | eyebrow/title/description/action; usado em criação, Perfil, Memórias, Recado e Finanças | Mantido; h1, descrição opcional e slot de ação existentes |

## Button — contrato existente reutilizado

- `variant="primary"` é o padrão. `secondary`, `ghost` e `danger` já representam
  as ações secundárias, sutis e destrutivas reais. Não foram adicionadas variantes.
- `isLoading` mantém o LoaderCircle de 18 px, classe spin, texto e
  `disabled={disabled || isLoading}`. A única adição é
  `aria-busy={isLoading || props['aria-busy']}`: loading informa ocupação; fora dele,
  o valor explicitamente fornecido pelo consumidor continua sendo respeitado.
- `disabled` permanece nativo, sem trocar por aria-disabled nem criar handlers.
  O navegador mantém a semântica de Enter/Espaço e bloqueio de ativação desabilitada.
  Isso foi inspecionado no código; não foi testado em runtime nesta execução.
- `icon` continua aceitando ReactNode junto ao texto, sem wrapper novo ou mudança
  de tamanho. Usar ícone decorativo com `aria-hidden` quando o texto já nomeia a ação.
- O tamanho compacto já é suportado por `className="button--compact"`, com usos
  reais em AgendaShell, FinanceSavingsCard, FinanceCreditArea e outros cards.
  Não foi acrescentada uma segunda API de tamanho apenas para substituir essa classe.
- `fullWidth`, classes locais, atributos aria/data, type e demais atributos nativos
  continuam sendo repassados. O type implícito anterior não mudou: declarar
  `type="button"` para ações dentro de formulários e `type="submit"` ao enviar.
- O componente é para ações com texto; não adaptá-lo a icon-only removendo children:
  o span de texto, gap e padding pertencem ao seu layout atual.

Exemplo existente de composição, sem necessidade de migrar consumidores:

```tsx
<Button type="button" variant="secondary" className="button--compact"
  disabled={!ready} onClick={() => open('deposit')}>
  Guardar dinheiro
</Button>
```

## Icon buttons — decisão arquitetural

Não criar `IconButton` nesta parte. Já existe uma base visual compartilhada e os
consumidores inspecionados declaram nomes acessíveis e usam elementos nativos.
Um wrapper adicional não remove lógica repetida significativa neste escopo e
teria que acomodar ações, links, refs, tamanhos e especializações de domínio.
Usar Button para isso também importaria layout de texto, padding, sombras e variantes
que não correspondem aos controles atuais.

O padrão oficial continua sendo o elemento nativo com `.icon-button`, nome acessível,
type explícito para ações e ícone decorativo. Preservar aria-expanded/haspopup/pressed
conforme a função do consumidor. Exemplo de uso do padrão, não uma migração realizada:

```tsx
<button type="button" className="icon-button" aria-label="Fechar"
  disabled={busy} onClick={onClose}>
  <X size={20} aria-hidden="true" />
</button>
```

Links permanecem Link/a e não recebem disabled, atributo que não os desabilita.
Não substituir navegação por handlers de botão.

A base mantém 42 × 42 px, raio 14 px e os tamanhos de ícone definidos nos consumidores.
Overrides existentes de 44 px em Metas/Finanças e formas específicas continuam no lugar.
O token de referência de toque de 44 px não foi imposto a controles menores existentes.
As regras hover/active/soft, os estados visuais disabled locais e o foco global permanecem
idênticos. Nenhum consumidor icon-only foi migrado, nem houve alteração em seu markup.

## Status, loading e componentes de identidade

EmptyState, ErrorState e ContentSkeleton já possuem consumidores reais e organização compartilhada.
LoadingState e AppPageSkeleton são exports existentes sem consumidores atuais; não
foram removidos, migrados ou apresentados como fluxos ativos. Essa inspeção refina
o inventário anterior sem modificar o documento do Stage 1.
Não foi identificada duplicação cuja remoção fosse necessária e segura nesta parte:
variações de skeleton e feedback financeiro/perfil carregam informação de domínio.
Preservar role=status, role=alert, labels, retry e ações locais; não convertê-los em
um componente universal. Não alterar LoveLoadingExperience, bootstrap, readiness,
timers, animações de atualização ou fluxos de inicialização.

Avatar, Brand e PageHeader já possuem APIs pequenas e reutilizadas. Cores semânticas
e algumas dimensões/raios já usam tokens; há valores específicos ainda literais,
como tamanhos de Avatar/Brand e tipografia do PageHeader. Não é necessário migrá-los
para oficializar os componentes nesta parte. Nenhuma mudança nesses arquivos ou em
seus estilos foi realizada. Seu uso de tokens não é total, e não se afirma que seja.

## Tokens e mudanças efetivamente implementadas

- `Button.tsx`: atributo aria-busy conectado ao loading, respeitando o atributo do
  consumidor quando isLoading é false. Props, imports, estrutura e estilos mantidos.
- `tokens.css`: acrescentado apenas `--radius-icon-button: 14px`, valor já presente
  na classe compartilhada. Nenhum token da fase anterior foi alterado ou removido.
- `components.css`: apenas o bloco `.icon-button` foi ajustado nesta execução:
  `--icon-button-size` (42 px), `--border-width-thin` (1 px), o raio acima e
  `--motion-duration-standard`/`--motion-ease-standard` (160 ms/ease).
- Este documento foi criado. Nenhum arquivo de consumidor foi editado. Os consumidores
  existentes recebem a sinalização de loading e os valores CSS equivalentes pela base.

Sem nova paleta, provider, dependência, animação, estado ou wrapper de runtime.
Temas e acentos usam os mesmos tokens semânticos; reduced motion continua sob as
regras globais existentes e hooks de animação existentes. O foco visível global
de 2 px com control-foreground e outline-offset de 2 px não foi alterado.

## Compatibilidade, validação e limites

O impacto visual esperado é zero. A alteração acessível intencional é expor ocupação
enquanto Button está carregando, inclusive quando o consumidor passar aria-busy=false.
Não há novo anúncio live, mudança de texto ou promise associada ao componente.
ARIA não substitui o disabled nativo, que continua preservado.

Verificações executadas:

- `git status --short`, `git branch --show-current`, `rg`, `Get-Content` e inspeção
  de package.json/tsconfig: branch, alterações anteriores, APIs, estilos e consumidores.
- `git diff -- ...`, `git diff --stat` e comparação textual com os trechos capturados
  no início desta execução: Button só acrescenta aria-busy; expansão dos tokens de
  icon-button reproduz o bloco inicial; removendo a única declaração nova, tokens.css
  é idêntico ao Stage 1, desconsiderando finais de linha.
- SHA-256 (`Get-FileHash`): o documento do Stage 1 permanece idêntico.
- Inspeção dos props: disabled/loading continuam nativos, markup e spinner intactos,
  e aria-busy do consumidor é preservado quando não há loading. Sem teste de eventos.
- `git diff --check`: saída 0, sem erros de whitespace; apenas avisos de normalização
  LF/CRLF em Button.tsx e components.css. Documento novo sem whitespace ao fim das linhas.

Sem comprovação de runtime, leitor de tela, layout ou aparência nesta execução.
Quando autorizado, executar `npm --prefix web run typecheck` e
`npm --prefix web run build`, e conferir manualmente Button normal/compact,
variantes, loading, disabled, teclado, foco, icon buttons 42/44 px, reduced motion,
modos de aparência e acentos personalizados. Esses comandos não foram executados aqui.

## Pendências e próximo grupo recomendado

Continuam locais: markup de icon buttons, ações e campos, switches e feedbacks de
domínio. Não adicionar novos controles sem um consumidor e uma necessidade concreta.
Uma futura necessidade de comportamento comum para icon buttons pode justificar
um componente tipado, usando o CSS atual; essa decisão não é uma implementação feita.

Próxima parte do Stage 2: avaliar campos/labels/ajuda/erro e controles de seleção
em consumidores simples, preservando as especializações e sem começar por formulários
financeiros ou editores complexos. Antes de novas migrações, validar as fundações atuais.
Modal, BottomSheet, LoveDatePicker, LoveColorPicker, formulários financeiros, editor
da Agenda, composer de Memórias, visualizadores de imagens e componentes de navegação
continuam adiados para seus escopos próprios.

Backend, banco, autenticação, regras financeiras, PWA/Service Worker, notificações,
navegação, gestos e `/frontend` não foram alterados. Sem commit, push ou deploy.
