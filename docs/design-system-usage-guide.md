# Love JT — guia de uso do Design System

Guia prático do que está implementado em 17/10/2026. Frontend ativo: `web/src`.
React 19, TypeScript, CSS, Framer Motion e LoveThemeProvider existentes.
O legado `/frontend` não é referência para novas implementações.

## 1. Fonte de verdade e leitura inicial

Consulte o fonte antes de copiar uma API. Este guia descreve o checkout atual;
não cria componentes, variantes, tokens ou garantias de comportamento adicionais.
O usuário relatou validação técnica e funcional bem-sucedida do Stage 6. Os
exemplos e os cenários de borda deste guia não foram executados pelo Codex.

- [Auditoria e tokens iniciais](design-system-phase-1.md).
- [Bases compartilhadas](design-system-stage-2-part-1.md) e
  [campos/seleção](design-system-stage-2-part-2.md).
- [Motion](design-system-stage-3.md), [datas](design-system-stage-4.md) e
  [overlays](design-system-stage-5-part-1.md).
- [Transição do +](design-system-stage-5-part-2-plus-menu.md) e
  [correções de Agenda/Finanças](plus-menu-agenda-finance-regression.md).
- [Revisão consolidada do Stage 6](design-system-stage-6-consolidated-review.md)
  e [relatório do Stage 7](design-system-stage-7.md).

Os relatórios mantêm o histórico e as verificações da execução correspondente.
Este guia reúne instruções de uso; não substitui os relatórios nem converte
verificações antigas não executadas em resultados aprovados.

Nos exemplos TSX, os imports relativos partem de um arquivo em
`web/src/features/<área>/Exemplo.tsx`. São exemplos didáticos, não novos arquivos
ou funcionalidades existentes. Ajuste o caminho à localização real do consumidor.
Os blocos são independentes; não precisam ser concatenados em um único módulo.

## 2. Tokens e temas

Fonte: `web/src/styles/tokens.css`. `web/src/main.tsx` importa tokens, global,
components, pages e love-loading nessa ordem; há CSS de domínio em Finanças.
Não criar outra paleta ou provider para reutilizar essas bases.

### Cores semânticas

Use o papel da cor, não um hexadecimal que parece equivalente num único tema.

| Papel | Variáveis existentes |
| --- | --- |
| Acento e seleção | --color-primary, --color-primary-pressed, --color-primary-soft, --color-primary-muted, --color-primary-border, --color-on-primary |
| Fundo personalizado do app | --app-background-color, --app-background-foreground |
| Fundos e superfícies | --background, --background-warm, --surface, --surface-strong, --surface-muted, --surface-glass, --surface-glass-strong, --surface-translucent, --surface-translucent-soft, --surface-highlight, --surface-disabled |
| Texto/apoio | --text, --text-strong, --text-muted, --text-soft, --text-disabled, --placeholder, --eyebrow |
| Bordas/controles | --border, --border-soft, --border-glass, --avatar-border, --nav-inactive, --control-foreground, --control-foreground-hover |
| Feedback | --error, --error-bg, --error-hover, --error-bg-hover, --success, --success-bg, --warning, --warning-bg, --warning-border |
| Backdrop e overlays | --backdrop, --overlay-backdrop-blur, --overlay-surface, --overlay-surface-soft, --overlay-border, --overlay-text, --overlay-text-muted, --overlay-error-text, --overlay-control |
| Mídia/ambientação | --viewer-background, --viewer-shade, --viewer-control, --viewer-control-strong, --viewer-border, --viewer-text, --shimmer, --body-ambient |

O padrão CSS claro define --surface como #fcfcfd; o escuro define #151517.
São valores de referência, não cores para copiar. --app-background-color é
independente das superfícies; substituí-lo por --background remove a intenção
de fundo personalizado.

`web/src/theme/LoveThemeProvider.tsx` resolve `light | dark | system` e aplica
`data-appearance` efetivamente light/dark. `system` acompanha matchMedia.
`data-dark-background` aceita `dark | black | gray`; tokens.css especializa
as superfícies. Acento e fundo são aplicados também por propriedades inline.
Para novos controles de preferência, usar `useLoveTheme` e os setters existentes;
não gravar CSS/localStorage diretamente nem alterar a sincronização de conta.

LOVE_ACCENTS, exportado pelo provider, contém nove presets:
wine/Vinho, pink/Rosa, purple/Roxo, blue/Azul, green/Verde, coral/Coral,
lavender/Lavanda, red/Vermelho e deep-blue/Azul profundo. A opção custom usa a
derivação/contraste existente. Isso não garante contraste de toda combinação de
conteúdo ou fundo escolhida pelo usuário. LOVE_COLOR_PRESETS do seletor de
conteúdo é outra coleção, com seis cores; não confundir as duas APIs.

### Espaços, tipografia, raios e dimensões

| Família | Nomes e valores reais |
| --- | --- |
| Espaço em px | --space-2/4/6/7/8/9/10/12/15/16/18/19/20/24/32; cada sufixo é o valor em px, por exemplo --space-7: 7px |
| Família | --font-family-body: Poppins, ui-rounded, system-ui, -apple-system, BlinkMacSystemFont, Segoe UI, sans-serif; Poppins local 400/500/600/700 |
| Tamanhos | --font-size-heading: clamp(1.75rem, 7vw, 2.35rem); --font-size-section: 1.18rem; --font-size-body: .83rem; --font-size-supporting: .78rem; --font-size-caption: .7rem; --font-size-eyebrow: .67rem; --font-size-button: .86rem |
| Pesos | --font-weight-regular: 400; --font-weight-medium: 500; --font-weight-semibold: 600; --font-weight-bold: 700 |
| Linhas | --line-height-heading: 1.1; --line-height-body: 1.7; --line-height-supporting: 1.65; --line-height-caption: 1.55; --line-height-eyebrow: 1.5; --line-height-button: 1 |
| Números | --font-variant-numeric: tabular-nums |
| Raios | --radius-sm: 12px; --radius-md: 16px; --radius-lg: 22px; --radius-xl: 28px; --radius-control: 15px; --radius-icon-button: 14px; --radius-button: 18px; --radius-button-compact: var(--radius-control) |
| Bordas/foco | --border-width-thin: 1px; --border-width-focus: 2px |
| Controles | --control-height: 50px; --control-height-compact: 44px; --icon-button-size: 42px; --touch-target-min: 44px como referência, não mínimo global já imposto |
| Ícones | --icon-size-sm: 18px; --icon-size-md: 20px; --icon-size-lg: 24px |
| Larguras | --page-max: 680px; --form-max: 560px; --nav-max: 520px |

A notação com barras acima enumera nomes separados; não é o nome de uma variável.
Não existe --space-14. Não arredondar um espaço existente de 13px/14px/17px para
outro valor apenas para tokenizar. Nem todo token está adotado por todo componente.
Também não mudar heading ou fonte de domínio para uma referência genérica só
porque o número coincide.

### Sombras e motion

--shadow-card, --shadow-card-hover, --shadow-nav, --shadow-glass e --shadow-modal
já têm valores claros/escuros. Reutilizar o token adequado à superfície.
--shadow-button-geometry vale `0 5px 12px`; --shadow-button-hover-geometry vale
`0 7px 16px`. Esses dois armazenam somente geometria: a cor continua no consumidor
para respeitar acentos locais, inclusive na exportação de memórias.

| Motion CSS | Valor |
| --- | --- |
| --motion-duration-short / standard / long | 120ms / 160ms / 260ms |
| --motion-duration-spin / shimmer | .85s / 1.35s |
| --motion-duration-reduced | .01ms |
| --motion-ease-standard / out / emphasized | ease / ease-out / cubic-bezier(.22, 1, .36, 1) |

Os nomes completos são, por exemplo, --motion-duration-standard e
--motion-ease-emphasized. Não há duração universal de overlay.

Exemplo didático de CSS com nomes reais, não regra nova aplicada ao app:

```css
.exemplo-superficie {
  display: grid;
  gap: var(--space-12);
  padding: var(--space-16);
  color: var(--text-strong);
  background: var(--surface);
  border: var(--border-width-thin) solid var(--border-soft);
  border-radius: var(--radius-md);
  box-shadow: var(--shadow-card);
}
.exemplo-acao {
  box-shadow: var(--shadow-button-geometry)
    color-mix(in srgb, var(--color-primary) 18%, transparent);
}
```

## 3. Componentes e exemplos de uso

### Button

Fonte: `web/src/components/common/Button.tsx`. Ação com apresentação compartilhada;
use onde as dimensões/markup atuais forem compatíveis. Props nativas de button,
children e `variant?: 'primary' | 'secondary' | 'ghost' | 'danger'` (primary),
`isLoading?: boolean` (false), `icon?: ReactNode`, `fullWidth?: boolean` (false),
`className?: string`. Compacto usa className=button--compact, não prop size.

```tsx
import { Save } from 'lucide-react';
import { Button } from '../../components/common/Button';

export function ExemploSalvar({ salvar, ocupado }: {
  salvar: () => void; ocupado: boolean;
}) {
  return <Button type="button" variant="secondary" className="button--compact"
    icon={<Save size={17} aria-hidden="true" />} isLoading={ocupado}
    onClick={salvar}>Salvar</Button>;
}
```

isLoading mostra spinner de 18px, mantém texto, desabilita nativamente e expõe
busy. Fora dele, respeita aria-busy do consumidor. Declarar type=submit para
envio e type=button para outras ações em formulário; a base não impõe type padrão.
Não substituir Link por Button; preservar refresh nativo de 16px e controles
especializados quando padding/span/estados de Button mudariam sua apresentação.

Icon-only tem padrão CSS existente, sem export IconButton:

```tsx
import { X } from 'lucide-react';

export function ExemploFechar({ fechar }: { fechar: () => void }) {
  return <button type="button" className="icon-button" aria-label="Fechar"
    onClick={fechar}><X size={20} aria-hidden="true" /></button>;
}
```

FinancePage já tem exceção estilizada de Button sem children, nomeada por
aria-label. Não generalizar essa exceção nem converter todos os controles de
42/44px. Nome acessível e foco visível continuam obrigatórios para icon-only.

### TextField e TextAreaField

Fonte e exports: `web/src/components/common/TextField.tsx`, ainda não rastreado
no estado Git desta etapa. Deve acompanhar os consumidores numa futura entrega
autorizada; não omiti-lo por não aparecer no diff rastreado.

Para campos simples, sem parsing ou comportamento de domínio embutidos.
`label: ReactNode` é obrigatória. Opcionais: `fieldClassName`, `labelClassName`,
`supportingText: string`, `supportingTextClassName`. O restante corresponde a
ComponentPropsWithRef de input ou textarea, incluindo eventos, ref, value,
required, disabled/readOnly, maxLength, rows da textarea e atributos aria/data.
Não existe prop error, helperText ou validação automática.

```tsx
import { useState } from 'react';
import { TextAreaField, TextField } from '../../components/common/TextField';

export function ExemploCampos() {
  const [nome, setNome] = useState('');
  const [bio, setBio] = useState('');
  return <>
    <TextField label="Nome" value={nome} required maxLength={80}
      onChange={event => setNome(event.target.value)} />
    <TextAreaField label="Bio" value={bio} rows={3} maxLength={240}
      supportingText={`${bio.length}/240`}
      onChange={event => setBio(event.target.value)} />
  </>;
}
```

| Prop de classe | Destino DOM |
| --- | --- |
| fieldClassName | Acrescentada à label.field; sem ela, label continua class=field |
| labelClassName | span que contém a label; pode usar sr-only existente |
| className | input/textarea nativo |
| supportingTextClassName | small opcional de apoio |

Recado usa fieldClassName=note-editor__field para preservar cores, margem,
posição e seletores locais. Não passar essa classe em className, pois ela
atingiria outro elemento. O HTML é label > span + controle + small opcional,
sem wrapper extra. SupportingText é para apoio compatível com essa posição;
não mover contador/metadados externos do Recado para dentro do campo.

useId gera referências; id explícito é preservado, e htmlFor corresponde ao
controle. Nome padrão vem do span por aria-labelledby. Referências externas
aria-labelledby prevalecem; aria-label é respeitado quando não há a primeira.
Apoio é combinado a aria-describedby externo. Não criar IDs fixos repetidos.
Erros de API gerais permanecem no formulário; só usar aria-invalid e referência
de erro quando o estado realmente se aplicar ao campo. Contador não vira live
region automaticamente. Preservar campos financeiros, datas, refs/foco e
editores especializados até demonstrar equivalência.

### SettingsCardHeader

Fonte: `web/src/features/profile/SettingsComponents.tsx`. Props obrigatórias:
`icon: LucideIcon`, `title: string`, `description: string`. Sem children, ações,
variants ou prop as. Reutilização atual: seis cabeçalhos de cards de Settings.

```tsx
import { UserRound } from 'lucide-react';
import { SettingsCardHeader } from '../profile/SettingsComponents';

export function ExemploCabecalhoSettings() {
  return <section className="settings-content-card">
    <SettingsCardHeader icon={UserRound} title="Minhas informações"
      description="Dados pessoais e acesso à edição." />
  </section>;
}
```

Renderiza header.settings-content-card__header > span decorativo + div com h2/p.
Preserva semântica e estilo do padrão; ações continuam irmãs no consumidor.
Não usar para h1, legend, header interativo ou conteúdo com semântica distinta.
SettingsSection/SettingsSubpage e cabeçalhos especializados continuam existentes.

### PageHeader

Fonte: `web/src/components/common/PageHeader.tsx`. `eyebrow: string` e
`title: string` obrigatórios; `description?: string`, `action?: ReactNode`.
Renderiza h1, descrição opcional e wrapper da ação.

```tsx
import { PageHeader } from '../../components/common/PageHeader';

export function ExemploCabecalhoPagina() {
  return <PageHeader eyebrow="UM RECADO PARA NÓS" title="Recado compartilhado"
    description="Um espaço de vocês." />;
}
```

Use quando a hierarquia de página for compatível. Não impor h1/eyebrow à Home,
que usa Brand/Avatar, ou a um card h2. Ação deve ter nome/semântica próprios.

### PageStatus, EmptyState e ErrorState

Fonte: `web/src/components/common/PageStatus.tsx`. **PageStatus é o módulo;
não existe export JSX chamado PageStatus.** Exports reais:

| Export | Props | Semântica e indicação |
| --- | --- | --- |
| LoadingState | label?: string, compact?: boolean; defaults Carregando…/false | role=status e spinner; disponível, sem consumidores externos atuais |
| EmptyState | title/description string obrigatórios; icon?: LucideIcon (Heart), action?: ReactNode, compact?: boolean | Ícone decorativo, h2/p e ação opcional; não é alerta automático |
| ErrorState | title?/message? string, onRetry?: () => void, compact?: boolean | role=alert; h2/p; Button de retry somente quando callback é fornecido |

```tsx
import { EmptyState, ErrorState, LoadingState } from '../../components/common/PageStatus';

export function ExemploEstados({ estado, repetir }: {
  estado: 'loading' | 'empty' | 'error'; repetir: () => void;
}) {
  if (estado === 'loading') return <LoadingState label="Carregando conteúdo…" compact />;
  if (estado === 'error') return <ErrorState compact title="Conteúdo indisponível"
    message="Tente novamente." onRetry={repetir} />;
  return <EmptyState compact title="Nenhum conteúdo" description="Os registros aparecerão aqui." />;
}
```

O exemplo ilustra API, não migra o loading de telas existentes. Home, Memórias,
Agenda e Finanças já usam EmptyState/ErrorState em recortes apropriados.
Não trocar p.form-error/role=alert, feedback financeiro compacto ou skeleton de
domínio por um bloco de página com h2/ícone se isso alterar layout/anúncio.
Retry continua pertencendo ao consumidor; não inferir busy de uma flag sem relação.

### ContentSkeleton

Fonte: `web/src/components/common/ContentSkeleton.tsx`. Obrigatório `variant`:
`home-memories | home-agenda | home-note | memories | agenda | profile | note`.
`label?: string`, padrão Carregando conteúdo…. Possui role=status/aria-label.

```tsx
import { ContentSkeleton } from '../../components/common/ContentSkeleton';

export function ExemploSkeleton() {
  return <ContentSkeleton variant="note" label="Abrindo o recado de vocês…" />;
}
```

Usado externamente por Home, Memórias, Agenda e Recado. `AppPageSkeleton` também
é exportado nesse arquivo, com variant obrigatório, mas não tem consumidor
externo atual; a variante profile também não tem adoção externa encontrada.
Não existe variant finance nem promessa de skeleton universal. Preservar
FinanceCreditSkeleton e demais estados de domínio; shimmer respeita reduced motion.

### Avatar

Fonte: `web/src/components/common/Avatar.tsx`. Opcionais:
`src?: string | null`, `name?: string | null`, `size?: 'sm' | 'md' | 'lg' | 'xl'`
(md), `crossOrigin?: 'anonymous' | 'use-credentials'`, `exportFallback?: boolean`
(false). Não aceita props arbitrárias de img ou handlers de botão.

```tsx
import { Avatar } from '../../components/common/Avatar';

export function ExemploPessoa({ foto }: { foto: string | null }) {
  return <div><Avatar src={foto} name="Ana" size="lg" /><span>Ana</span></div>;
}
```

Imagem tem alt conforme name; fallback de iniciais/ícone é decorativo. Não
depender só do fallback para nomear uma ação: o botão/link externo precisa de
texto ou aria-label. Preservar otimizações iOS/Cloudinary e atributos de exportação;
não substituir viewers/zoom/crop por um Avatar genérico clicável.

### Modal

Fonte: `web/src/components/common/Modal.tsx`. Obrigatórias: `isOpen: boolean`,
`onClose: () => void`, `title: string`. Opcionais: `children`,
`description?: string`, `footer?: ReactNode`, `overlay?: ReactNode`,
`size?: 'sm' | 'md' | 'lg'` (md),
`backdropVariant?: 'default' | 'light-blur' | 'strong-blur'` (default),
`motionPreset?: 'default' | 'fast'` (default), `resetScrollOnOpen?: boolean`
(false), `className?: string`, `backdropClassName?: string`,
`onExitComplete?: () => void`. Não existe prop busy ou política genérica de dismiss.

```tsx
import { useState } from 'react';
import { Button } from '../../components/common/Button';
import { Modal } from '../../components/common/Modal';

export function ExemploModal() {
  const [aberto, setAberto] = useState(false);
  return <>
    <Button type="button" onClick={() => setAberto(true)}>Abrir detalhes</Button>
    <Modal isOpen={aberto} onClose={() => setAberto(false)} title="Detalhes"
      description="Informações desta ação." size="sm"
      footer={<Button type="button" onClick={() => setAberto(false)}>Fechar</Button>}>
      <p>Conteúdo do diálogo.</p>
    </Modal>
  </>;
}
```

Use para diálogo compatível com a base. Título/descrição ganham IDs por useId e
relações ARIA; painel tem role=dialog/aria-modal. overlay é conteúdo local sobre
o mesmo painel: header/body/footer ficam inert, não é automaticamente outro
diálogo global. onClose solicita fechamento; o pai deve atualizar isOpen.
Preservar confirmações de domínio, bloqueios durante salvamento, dados durante
saída e sheets financeiros especializados. Não adicionar outro trap externo.

### BottomSheet

Fonte: `web/src/components/common/BottomSheet.tsx`. Obrigatórias:
`isOpen: boolean`, `onClose: () => void`, `ariaLabel: string`.
Opcionais: `children`, `className?: string`, `backdropClassName?: string`,
`style?: CSSProperties`, `header?: ReactNode`, `footer?: ReactNode`, `onExitComplete?: () => void`,
`swipeToDismiss?: boolean` (true), `dismissDisabled?: boolean` (false),
`motionPreset?: 'default' | 'profile' | 'quick-create' | 'finance' | 'credit' | 'finance-summary' | 'selection' | 'credit-selection'`
(default). Sem prop size. Arraste é restrito à alça, conforme contrato abaixo.

```tsx
import { useState } from 'react';
import { Button } from '../../components/common/Button';
import { BottomSheet } from '../../components/common/BottomSheet';

export function ExemploOpcoesMemoria() {
  const [aberto, setAberto] = useState(false);
  return <>
    <Button type="button" onClick={() => setAberto(true)}>Abrir opções</Button>
    <BottomSheet isOpen={aberto} onClose={() => setAberto(false)}
      ariaLabel="Opções da memória" className="memory-options-sheet">
      <header><h2>Opções da memória</h2></header>
      <Button type="button" variant="ghost" onClick={() => setAberto(false)}>Fechar</Button>
    </BottomSheet>
  </>;
}
```

memory-options-sheet é uma classe de domínio existente, usada aqui para ilustrar
a composição, não um novo menu de Memórias implementado. A base fornece painel,
presença e foco; superfície/padding/safe areas de conteúdo dependem do consumidor.
Com header há corpo rolável separado. Nome vem de ariaLabel, não de prop title.
FinanceCreditSheet e presets de Perfil preservam seus próprios contratos.
O preset quick-create desta base não é a implementação do menu principal +.

Na rodada de [oito melhorias de Finanças/UI](love-jt-eight-finance-ux-improvements.md),
`motionPreset` também aceita `selection` (opt-in em FinanceCategorySheet). Usa
48px de deslocamento em entrada/saída, sem depender da altura da lista/teclado,
com fade do backdrop, duração de 260/240ms da superfície e zero em reduced motion.
Os demais presets conservam seus valores. Não substitui o gerenciamento de
viewport nem deve ser aplicado indiscriminadamente a outros sheets.

Na correção posterior de [animação móvel](love-jt-mobile-selector-animation-performance.md),
`selection`, `credit-selection` e `finance-summary` passam a animar o transform
completo (`translate3d`), mantendo os percursos/tempos/curvas. O `y` anterior
usava MainThreadAnimation no Framer Motion 11.18.2 inspecionado; `transform` e
opacity podem usar WAAPI quando suportado. Isso não garante GPU/FPS por si só.
O contêiner fixo mantém opacidade 1; um scrim irmão do painel recebe o fade,
cor do backdrop e indicação `will-change`. O painel conserva seu próprio fade,
sombra e promoção local. Não há recorte novo, timers ou controlador de presença
adicional. Somente a animação reduzida mantém duração zero.

`FinanceCreditSheet` aceita `credit-selection` para Ordenar, Cartão e Parcelas,
com os mesmos 100% de deslocamento, durações e curvas de `credit`. Resumo mantém
`finance-summary` e sua altura estável. Categorias conserva `selection`/48px e
as opções memorizadas. Outros presets permanecem no caminho anterior. A alça
procura o scrim no backdrop próprio e sincroniza sua cor; sem scrim usa o alvo
antigo. Seu `translate` individual continua separado do transform do Framer.
Foco/Back, scroll lock, viewport e safe areas não foram reescritos. Validar
abertura/saída, interrupção e arraste em Android/PWA/desktop antes de afirmar
que o engasgo foi resolvido.

`useDialogFocus` verifica primeiro o controle marcado com
`data-dialog-initial-focus`; somente no fallback enumera os demais controles.
Visibilidade, disabled/inert, trap por Tab, dono superior, restauração e Back
permanecem. No composer financeiro, `autoFocusAmount` passa a false por padrão e
o botão Fechar recebe a marca; foco de validação após envio continua permitido.

O wrapper de domínio `FinanceCreditSheet` oferece `fixedContent?: ReactNode`,
abaixo do header e fora do corpo rolável. O preset `finance-summary` define a
altura pelo viewport; o resumo usa flex com lista rolável própria, incluindo
estado vazio, sem animar altura. Fonte muito ampliada/viewport extremo permite
scroll na região superior para manter acesso aos controles. Esses refinamentos
têm somente revisão estática nesta rodada; Android/PWA e acessibilidade ainda
precisam de verificação em execução.

### Fechamento pela alça e footer fixo

Na rodada de [cache/fatura](love-jt-cache-performance-and-card-sheet.md), o wrapper
de domínio `FinanceCreditSheet` oferece `stableHeight?: boolean` (false). O detalhe
da fatura aplica esse opt-in com altura do viewport, preservando o preset `credit`.
Resumo usa `fixedContent`; acordeões ficam no corpo rolável com `min-height: 0`.
Viewport baixo/fonte ampliada habilita rolagem superior de contingência. A alça
permanece irmã independente do header/corpo; rolar a lista não captura seu gesto.
Não há prop nova de tamanho na base `BottomSheet`, animação de altura ou mudança
universal de geometria. Android/PWA e fonte ampliada ainda exigem teste manual.

Na rodada de [cinco melhorias](love-jt-five-finance-bottomsheet-improvements.md),
a base fornece `SheetDragHandle` como primeiro filho. O toque/caneta captura
ponteiro somente nessa alça; a superfície acompanha com a propriedade CSS
`translate`, independente do `transform` animado pelo preset. Distância de
22% da altura (limitada a 56–144px) ou velocidade >.65px/ms após 24px chama o
mesmo onClose. Gesto curto/cancelado retorna em 220ms com o easing existente;
reduced motion elimina esse retorno animado. Não há setState por frame ou
nova biblioteca. O backdrop acompanha por cor, sem animar blur/sombra.

`swipeToDismiss=false` remove o controle/gesto para exceções; `dismissDisabled`
bloqueia alça, backdrop e callback de Escape/Back da base durante operações.
Botões próprios do consumidor devem continuar com o mesmo guard. O helper
confere `isTopDialog` e `[inert]`; filho não fecha pai. Se o onClose mantiver
o painel aberto (guard/confirmação/etapa interna), ele volta à posição aberta.
O fechamento aceito usa presença, foco, histórico e cleanup já existentes.
Enter/Espaço ou clique na alça também chamam o fechamento normal. Desktop
com mouse conserva os controles de fechar e não ganha arraste pelo corpo.

Os handles decorativos antigos ficam ocultos apenas nas superfícies com a
nova alça, evitando duplicação. Menu `+` especializado reutiliza o controle
com seu estado covered/isClosing e suas animações CSS/rotas originais;
não foi migrado para outro BottomSheet. Modais, popovers de desktop, viewers
de tela inteira e overlays críticos de publicação/PWA/sorteio não recebem
o gesto. Inventário de consumidores e guards está no relatório.

`footer?: ReactNode` renderiza depois do corpo, fora do scroll. O compositor
financeiro usa botão `form=<id único>` para submeter o formulário do corpo,
mantendo header/tipo e ação estáveis no viewport. Nenhuma lógica de formulário
é incorporada na base. Fonte ampliada/viewport extremo pode habilitar scroll
de contingência no header do domínio. Toda a cobertura ainda exige teste de
dispositivo; não executar esta documentação como autorização para validações.

### LoveDatePicker

Fonte: `web/src/components/common/LoveDatePicker.tsx`. Obrigatórias:
`value: string`, `onChange: (value: string) => void`, `onClose: () => void`.
Opcionais: `title?: string` (Escolha a data), `min?: string`, `max?: string`,
`quickNavigation?: boolean` (false). Sem isOpen, timezone, range, Hoje,
confirmação ou limpeza internos.

```tsx
import { useState } from 'react';
import { LoveDatePicker } from '../../components/common/LoveDatePicker';

export function ExemploData() {
  const [valor, setValor] = useState('');
  const [aberto, setAberto] = useState(false);
  return <>
    <button type="button" aria-expanded={aberto} onClick={() => setAberto(true)}>
      {valor || 'Escolher data'}
    </button>
    {aberto ? <LoveDatePicker value={valor} onChange={setValor}
      onClose={() => setAberto(false)} title="Escolha a data" quickNavigation /> : null}
  </>;
}
```

O exemplo usa o contrato inline; não adiciona foco/Escape/backdrop de diálogo.
O consumidor deve preservar o wrapper existente quando esses recursos forem
necessários. Fornecer YYYY-MM-DD canônico ou vazio; min/max usam datas canônicas
inclusivas. Dia emite onChange e depois fecha; fechar sem escolher não emite valor.
Botões de dia/mês/ano expõem aria-pressed e disabled existentes. Teclado da base
usa Tab/Enter/Espaço, sem grade ARIA com foco móvel por setas.
Não converter date-only em UTC para formatar/selecionar. FinanceCalendar, período
financeiro, CalendarMonth e recorrência da Agenda têm outros contratos e devem
permanecer especializados. Limites inválidos/invertidos não têm clamp novo;
datas/horas de eventos e competência não são responsabilidade dessa base.

### LoveColorPicker

Fonte: `web/src/components/common/LoveColorPicker.tsx`. Exporta também
`LoveColorOption<T extends string = string>` e `LOVE_COLOR_PRESETS`.
Option contém `value: T | null`, `label: string`, `color: string`.
No componente, obrigatórias: `label: string`, `value: T | null`,
`previewColor: string`, `options: readonly LoveColorOption<T>[]`,
`customColor: string`, `customSelected: boolean`,
`onSelect: (value: T | null) => void`, `onCustomColorChange: (color: string) => void`.
Opcionais: `disabled?: boolean`, `compact?: boolean`, `allowCustom?: boolean`
(true), `panelPresentation?: 'inline' | 'bottom-sheet'` (inline).

```tsx
import { useState } from 'react';
import { LOVE_COLOR_PRESETS, LoveColorPicker } from '../../components/common/LoveColorPicker';

export function ExemploCor() {
  const [valor, setValor] = useState<string | null>('#7A3148');
  const [personalizada, setPersonalizada] = useState('#A94262');
  const [usaPersonalizada, setUsaPersonalizada] = useState(false);
  return <LoveColorPicker label="Cor do conteúdo" value={valor}
    previewColor={valor ?? '#7A3148'} options={LOVE_COLOR_PRESETS}
    customColor={personalizada} customSelected={usaPersonalizada}
    panelPresentation="bottom-sheet"
    onSelect={cor => { setValor(cor); setUsaPersonalizada(false); }}
    onCustomColorChange={cor => {
      setPersonalizada(cor); setValor(cor); setUsaPersonalizada(true);
    }} />;
}
```

O consumidor decide a semântica de null e como salvar. O exemplo controla só
estado local; não persiste tema nem aplica regras de negócio. Alterações de cor
customizada emitem callback durante edição; Concluir não constitui transação
de salvamento ou rollback. Não inventar onConfirm/onCancel na API.

Modo inline tem painel local inert quando fechado e Modal para editor. Modo
bottom-sheet alterna paleta/editor no mesmo sheet. Radiogroup reutiliza
radioKeyboard; RGB/HEX e slider oferecem alternativas ao ponteiro.
Preservar o fluxo existente de cores de conteúdo/tema e os valores genéricos
como white/black usados no Recado; não impor uma paleta universal.

## 4. Motion, presença e overlays

Fonte de páginas/cards: `web/src/components/motion/LoveMotion.tsx`.
PageTransition aceita children e opcionais entrance (`default | premium | settings | finance`),
leaving, flushTop, onEnterComplete e onLeaveComplete. TapCard aceita children e
className. MainTabMotionContext já coordena abas; não criar outro provider.

```tsx
import { PageTransition } from '../../components/motion/LoveMotion';

export function ExemploPagina() {
  return <PageTransition><div className="app-page"><h1>Conteúdo</h1></div></PageTransition>;
}
```

Button/.icon-button têm feedback CSS de pressão e tokens de 160ms/ease.
PageTransition varia conforme entrance/contexto; TapCard usa escala/hover sutis.
Framer usa segundos e curvas JS nos donos existentes; tokens CSS não atualizam
automaticamente esses números. Não ler getComputedStyle em cada render para
unificar CSS/Framer nem tratar timers de histórico/gestos como motion decorativo.

Reduced motion já existe em global.css com duração mínima .01ms e uma iteração,
scroll auto e regras específicas que removem shimmer. Framer usa useReducedMotion,
geralmente com duração zero. Skeleton de Memórias mantém override de 2s fora do
modo reduzido. Manter estado final visível, fechamento e callbacks; não criar
outra preferência global ou desligar interação essencial junto da animação.

### Contrato atual das bases Modal/BottomSheet

1. O pai controla isOpen; o wrapper cria portal em document.body.
2. useDialogFocus registra o painel e foco inicial, contém Tab/Shift+Tab no
   diálogo superior, trata Escape e registra Back quando aplicável.
3. Backdrop fecha por mousedown apenas se target === currentTarget. Busy é uma
   guarda do consumidor, não uma prop de Modal/BottomSheet nem bloqueio universal.
4. Com isOpen=false, AnimatePresence mantém a saída visual se o wrapper continuar
   montado. Não condicionar o wrapper inteiro a isOpen se depender dessa saída.
   Preservar também os dados do conteúdo até o callback apropriado do consumidor.
5. onExitComplete sinaliza término da presença; não garante execução se o pai
   desmontar o wrapper. Reabrir durante saída exige validar o contrato concreto.

**Limite existente:** useDialogFocus segue isOpen; seu cleanup não espera
onExitComplete. Foco, scroll e histórico podem ser liberados enquanto a árvore
visual ainda sai. O Stage 5 registrou isso; não houve reescrita global para
reter o hook até o fim. Não documentar a base como se já oferecesse essa garantia.

useDialogFocus escolhe o superior considerando z-index e ordem de registro,
restaura launcher válido ou painel remanescente, e compartilha lock de overflow
do body até o último diálogo ativo sair, restaurando o valor anterior. Não é
restauração universal de posição de scroll nem solução completa de viewport iOS.
Não aplica inert global a todos os irmãos de portais; leitor de tela no fundo
exige validação por plataforma. useRouteLayerFocus cuida de camadas de página,
não acrescenta outro trap modal concorrente.

`nativeDialogHistory.ts` coordena popstate/Back, inclusive entrada direta e
diálogos aninhados. Cleanup pode ser assíncrono: hasDialogHistory não fica
necessariamente false no instante em que o painel fecha. Fluxos financeiros
já esperam essa liberação antes da próxima navegação. Não substituir por delay
arbitrário, limpar dados cedo ou alterar chaves de rota após registro do diálogo.

Sobreposições aninhadas precisam preservar z-index, dono de foco e callback de
fechamento. EventComposerModal/date sheet e FinanceCreditSheet são exemplos
especializados. Handles visuais não significam arrastar para fechar. Safe areas,
teclado móvel e cabeçalhos fixos pertencem também ao consumidor/viewport financeiro.

## 5. Proteções obrigatórias do menu principal +

Houve regressões reais relatadas: tela preta ao abrir Agenda e compositor de
Finanças suprimido na montagem. As correções constam no fonte e o usuário relatou
sucesso posterior. **Não desfazer nem generalizar esses mecanismos numa limpeza visual.**

| Etapa / proteção | Contrato estabelecido |
| --- | --- |
| Escolher ação | AppShell.selectQuickCreateAction escreve quickCreateActionRef antes de navigate; bloqueia escolhas repetidas e não espera saída do menu |
| Apresentar destino | Replace da entrada quick-create com backgroundLocation/quickCreateAction/quickCreateMenuBehind; AppRouter mantém origem e monta CreationRouteOverlay imediatamente |
| Prioridade | Menu/backdrop z1600; camada opaca de criação z1650; modais/sheets da apresentação z1660 no CSS existente |
| Menu coberto | QuickCreateSheet fica inert/aria-hidden e libera seu hook de foco via covered; não exibe animação de fechamento ao selecionar |
| Limpeza | animationend da própria camada confirma entrada; onMenuCovered oculta o menu pela chave da origem. Reduced motion/animationName none usam layout effect; fechamento antecipado também descarta o menu |
| Agenda concorrente | presentationId/useId gera nomes distintos de eventos e memórias para a apresentação inicial; aba normal preserva nomes padrão. useAgendaMemories recebe nome opcional e depende dele no efeito |
| Finanças | useState e reset em useLayoutEffect preservam initialComposerOpen; quickCreateEntry mantém intenção inicial. Não substituir esse reset por false na montagem |
| Retorno | Fechar compositor chama onComposerClosed; rota aguarda histórico de diálogo, volta à origem ou usa fallback de entrada direta. Não reabre a entrada antiga do menu |
| Histórico/foco/scroll | Não fazer replace em enterComplete após um diálogo registrar sua chave; preservar locks, cleanup de frames/timers, scrollRestoration e retorno do launcher |

Arquivos responsáveis: `web/src/layouts/AppShell.tsx`,
`web/src/router/AppRouter.tsx`, `web/src/router/CreationRouteOverlay.tsx`,
`web/src/features/create/CreateTogetherPage.tsx`,
`web/src/features/agenda/AgendaPage.tsx`, `useAgendaMemories.ts` no mesmo diretório
e `web/src/features/finance/FinancePage.tsx`.

| Ação lógica existente | Destino real |
| --- | --- |
| memory | /app/memories/new, MemoryComposerPage na camada de rota |
| agenda | /app/agenda, AgendaPage + EventComposerModal inicialmente aberto |
| finance | /app/finance, FinancePage + FinanceTransactionSheet inicialmente aberto |
| note | /app/note, SharedNotePage, com retorno da camada |

As ações não usam todas o mesmo tipo de overlay. O caminho independente de
CreateTogetherPage também não é o portal do +. Não alterar ações, caminhos,
regras de negócio, inscrições ou init de composer para obter consistência visual.

## 6. Regras práticas de acessibilidade

- Nomear controles por texto/label; icon-only precisa de nome explícito. Ocultar
  somente ícones decorativos, nunca um controle ou informação exclusiva.
- Usar aria-busy apenas para operação representada por estado real. Loading de
  Button já expõe busy/disabled. Disabled por permissão ou isSaving de outra ação
  não significa que o botão esteja carregando.
- Refresh de Agenda usa a flag da carga principal, não conclusão agregada de
  memórias/períodos. Não ampliar o significado do atributo sem revisar o domínio.
- Manter required/readOnly/disabled nativos. Não substituir disabled por
  aria-disabled sem implementar e validar todo o comportamento necessário.
- Preservar h1 de página, h2 dos cards e legends existentes. Não mudar nível para
  caber num componente. EmptyState/ErrorState também têm h2; revisar contexto.
- Preservar foco visível, Tab/Shift+Tab e semântica nativa de Enter/Espaço. Grupos
  de rádio usam radioKeyboard onde já aplicável; não impor radio a todo toggle.
- Manter associação entre label/controle/apoio e IDs únicos. Não atribuir erro
  geral de API a campo válido; não transformar contadores em anúncios contínuos.
- Não criar trap duplicado ou autofocus de conveniência. Respeitar foco do
  diálogo superior, retorno ao launcher e tratamento de Escape/Back existente.
- Role=status/alert e busy não garantem anúncio idêntico em todos os leitores.
  Validar nomes, descrições, foco, contraste e fundo de overlays por plataforma.
- Respeitar reduced motion nos donos CSS e JS sem remover funcionalidade.

## 7. Decisões de migração do Stage 6

| Área | Migração efetiva | Já padronizado / preservado | Oportunidade futura, não implementada |
| --- | --- | --- | --- |
| Perfil | Nome/E-mail de Settings usam TextField; tokens do fechar editor | Quatro campos anteriores de Perfil/card, Avatar, Button, datas/cores; mídia/gestos específicos | Feedback local somente com paridade demonstrada |
| Settings | Seis SettingsCardHeader e dois raios equivalentes | Hub/subpáginas/legends, ações de conta/PWA e preferências preservados | Nenhuma exigência de wrapper genérico adicional |
| Home | ARIA em SectionAction/refresh e dois espaços do header | HomeSection, skeleton/status; relacionamento/carrossel/meta/previews preservados | Tokenização adicional apenas por necessidade |
| Memórias | Cinco ícones, busy do refresh e dois espaços | PageHeader/status/skeleton; mídia, composer, viewers, uploads e gestos preservados | Ações de viewers exigem recorte próprio |
| Recado | TextField/TextAreaField, fieldClassName e dois ícones | Save/load/validação, cores, contador externo e feedback preservados | Nenhum autosave ou novo feedback criado |
| Agenda | Três atributos ARIA e dois espaços do header | Listas/calendário/cards/composer e canais corrigidos preservados | Não unificar calendários por semelhança |
| Finanças | Duas substituições 6px por --space-6 | PageHeader/status; resumos, linhas, cálculos, forms e init preservados | Auditoria isolada de ícones em Contas anotadas; sem migração agora |

Reutilizar quando markup, aparência, semântica e comportamento forem compatíveis.
Preservar interface especializada se uma base genérica mudar algum desses
contratos. A adoção não se mede pela quantidade de componentes substituídos.

## 8. Checklist para próximas tarefas Codex

1. Ler o pedido atual, restrições, estado Git e instruções locais aplicáveis.
2. Localizar consumidores reais com rg; inspecionar bases antes de criar algo.
3. Conferir tokens existentes, seus valores, papéis e overrides de tema/conteúdo.
4. Inspecionar componentes especializados e o fluxo que os abre/fecha.
5. Classificar: já padronizado, seguro consolidar, especializado ou adiado.
6. Comparar DOM, heading, labels, classes, eventos, refs, foco e dimensões.
7. Preservar temas/acento/fundo, móvel/teclado/safe areas e reduced motion.
8. Manter estado, parsing, persistência, permissões e regras de negócio no domínio.
9. Evitar dependências/variantes/wrappers sem uso repetido demonstrado.
10. Proteger overlays, gestos, histórico e as correções do +; não tocar init ou
    subscriptions para uma migração de apresentação.
11. Fazer somente substituições justificadas; documentar exceções e limites.
12. Conferir diff, arquivos não rastreados e checks permitidos pelo pedido.
    Não descartar trabalho anterior nem executar checks/deploy fora da autorização.

| Recomendado, com base no checkout | Evitar |
| --- | --- |
| TextField para label/input simples; fieldClassName no wrapper quando necessário | Colocar classe da label no input ou migrar parsing financeiro para a base |
| SettingsCardHeader em header h2 equivalente | Inventar as/variant/actions ou trocar heading só para reutilizar |
| Link com classes de botão para navegação, como Memórias | Trocar Link por Button com navegação imperativa numa limpeza visual |
| Manter .refresh-button e conectar busy à sua flag | Impor spinner de Button ou usar busy ligado a estado de outra operação |
| Usar --space-6 ao preservar 6px na lista financeira | Arredondar 13px/14px/17px sem token equivalente ou criar --space-14 fictício |
| Preservar FinanceCalendar e CalendarMonth | Tratar competência, data civil e instante de evento como um mesmo picker |
| Manter callbacks de presença/histórico existentes | Esperar timeout arbitrário para abrir destino do + ou renomear todos os canais para o mesmo tópico |

## 9. Limites e próximos passos

Atualização local posterior ao Stage 8: `DatePickerSurface` aceita `isOpen`, `onClose`, `ariaLabel`, `anchorRef` e conteúdo do picker. Usa `BottomSheet` no móvel e popover em portal no desktop, com `useDialogFocus`; não converte data civil em instante nem substitui `CalendarMonth`/seletores de competência. `LoveDatePicker` e `FinanceCalendar` compartilham estilo de grade, seleção/today e controles de mês por tokens. `BottomSheet` aceita `backdropStyle` e `backdropRef` opcionais; Finanças mede o backdrop fixo para alinhar o compositor ao teclado, enquanto categorias conservam sua geometria anterior. A paleta clara usa `--border-card` neutro nos cards de Home/feed. Superfícies, textos, sombras e overlays neutros não devem conter matiz vinho independente do acento; `LoveThemeProvider` mistura variantes soft/pressed do acento com bases neutras. `--error`/`--error-bg` conservam significado de perda/erro em vermelho, e `--color-primary*` segue os presets/customização. Veja [registro inicial](love-jt-ten-improvements-report.md) e [acompanhamento](love-jt-keyboard-and-legacy-colors-fix.md). Nova verificação visual/dispositivo está pendente.

O guia não certifica contraste universal, teclado avançado de todos os pickers,
paridade pixel a pixel, custo em dispositivo ou lifecycle global resolvido.
O relato de sucesso técnico/funcional do Stage 6 foi recebido nesta etapa;
não foram recebidos logs por comando/dispositivo que permitam ampliar seu escopo.

Stage 8 deverá registrar a matriz real de validação: ambientes/versões, evidências
técnicas fornecidas, temas/acentos/fundos, móvel, foco/leitor de tela, reduced
motion, overlays aninhados, Back/Forward, cleanup e comportamento das quatro
ações do +. Revalidar cenários não cobertos ou afetados por futuras mudanças;
não declarar repetição obrigatória de verificações já comprovadas sem motivo.
Nenhuma dessas validações foi iniciada nesta execução documental.
