# Design System — Stage 6, parte 6: Recado compartilhado

## Estado inicial e referências

Branch `main`, com 21 arquivos rastreados modificados e 14 arquivos não rastreados.
Trabalho acumulado preservado, inclusive TextField.tsx ainda não rastreado.
Capturados hashes SHA-256 de 218 arquivos de `web/src` e `docs` antes da edição.
O diff contra HEAD não representa exclusivamente esta execução.

Referências revisadas nesta conversa: phase-1, stage-2-part-1/part-2, stage-3,
stage-4, documentação Stage 5/plus-menu e regressão, Stage 6 Parts 1–5.
APIs/consumidores atuais foram confrontados com essas referências antes da edição.

## 1. Arquitetura e comportamento confirmados no fonte

`features/notes` contém SharedNotePage.tsx, sem componente filho local próprio.
Dependências de apresentação: PageTransition, PageHeader, ContentSkeleton,
ErrorState, Button e LoveColorPicker. A folha visual e suas cores têm CSS local
em pages.css, além das bases de formulário em components.css.

Estado de título/descrição/aparência pertence à página, inicializado do cache
da sessão. load consulta notes.get por casal e atualiza o estado existente.
Realtime chama load(isDirty, true), preservando o rascunho quando aplicável.
save faz envio manual por notes.update, atualiza cache/note/rascunho e atividade
da Home. Nenhum desses caminhos, callbacks ou dependências de efeitos mudou.

Não há autosave no fonte inspecionado. Também não há botão Cancelar separado:
Recarregar chama load(false, true), e Voltar existe somente quando o consumidor
fornece onRequestClose. Não foram criados novos cancelamentos, confirmações ou
políticas de saída. Os campos não eram disabled/readOnly ao salvar e continuam assim.

## 2–4. Inventário, reuso, duplicação e feedback

| Elemento | Classificação | Evidência / decisão |
| --- | --- | --- |
| PageHeader e PageTransition | Já padronizado | Manter título/ícone decorativo e animação atuais |
| Loading | Já padronizado | ContentSkeleton variant note, label Abrindo o recado de vocês… |
| Erro de carga sem note/retry | Já padronizado | ErrorState com o mesmo load(false, true) |
| Salvar/Atualizar e Recarregar | Já padronizado | Button, type, variantes, icon, loading/disabled e handlers existentes |
| Título e descrição | Seguro migrar com adaptação mínima | Repetem label.field > span + controle nativo; precisam preservar também a classe note-editor__field na label |
| Contador/autor/data | Especializado e preservado | Pertencem a note-editor__meta fora dos campos; movê-los para supportingText mudaria layout |
| Cores de fundo/texto | Já padronizado e especializado | Dois LoveColorPicker existentes; manter presets, customização e callbacks |
| Aparência padrão e Voltar | Especializado e preservado | Estilos/dimensões e ações específicas; Button/icon-button não são equivalentes |
| Erro no formulário e orientação | Já padronizado via CSS | p.form-error com role=alert e p.form-hint, sem trocar por feedback de página |
| Sucesso | Especializado e preservado | Atualização do note/metadados; não existe toast/mensagem nova de sucesso a consolidar |
| Ícones de Salvar/Recarregar | Seguro melhorar | Decorativos junto a texto; apenas aria-hidden, sem alterar estado ou tamanho |

Os únicos campos locais são input/textarea simples, sem onBlur, refs, parser,
editor rico ou teclado customizado. Título required, limite 120; descrição
opcional, limite 500, rows=5. Não se altera significado de erro nem validação.

## 5. Implementação efetiva

### Campos existentes reutilizados

TextField e TextAreaField já existiam, mas a API anterior aplicava className ao
controle nativo e não permitia classe na label. A classe note-editor__field é
necessária para posição, margem, cores customizadas, inputs e placeholder do cartão.
Retirá-la ou adicionar wrapper DOM não preservaria o contrato visual.

Acrescentada somente a prop opcional fieldClassName aos dois exports existentes.
É repassada ao FieldFrame já existente e acrescentada à classe field da label.
Não vai para o input/textarea. className continua sendo a classe do controle e
labelClassName continua sendo a classe do span. Sem fieldClassName, a label
continua exatamente class=field, como nos seis consumidores anteriores.
Nenhum componente, variante ou arquitetura de formulário novo.

Na página:

- Título passa a TextField, com fieldClassName=note-editor__field, id anterior,
  mesmo value/onChange, TITLE_LIMIT, placeholder e required.
- Descrição passa a TextAreaField, com a mesma classe/id/value/onChange,
  DESCRIPTION_LIMIT, rows=5 e placeholder. A label continua contendo Descrição
  e small (opcional) dentro do mesmo span.
- Contador, autor, timestamp, cores, formulário e ações permanecem no lugar.
- RefreshCw/Save decorativos recebem aria-hidden=true nas props icon dos Button.

Não foram adicionados disabled/readOnly, validação, autocomplete, name, onBlur,
refs, eventos ou supportingText aos campos migrados. Os atributos originalmente
ausentes continuam ausentes, e o repasse nativo de refs/atributos permanece na base.

### Feedback mantido

isLoading=isSaving já desabilita o submit e expõe aria-busy via Button; não foi
criado outro submit, spinner ou estado. Recarregar não tem estado de carregamento
próprio: disabled=isSaving não significa que esteja recarregando, logo não recebeu
aria-busy incorreto. Não se marcou o formulário inteiro como busy.
Erros, hints, skeleton, retry, textos e condições de exibição foram preservados.

## 6–7. Arquivos e comportamentos preservados

Modificados nesta execução:

- `web/src/components/common/TextField.tsx`: prop opcional fieldClassName para
  preservar a label dos dois consumidores do Recado; defaults/repasse nativo intactos.
- `web/src/features/notes/SharedNotePage.tsx`: import, dois campos e dois atributos
  aria-hidden nos ícones de ações já existentes.

Criado: `docs/design-system-stage-6-part-6.md`.

Não houve edição em CSS/tokens, Button, ErrorState, ContentSkeleton, LoveColorPicker,
Modal/BottomSheet, serviços, providers, persistência ou infraestrutura Realtime.
Estado/isDirty, load/save, efeitos/dependências, cache, conteúdo, permissões por
casal, sincronização e navegação/retorno continuam no código anterior.

Os seis consumidores de campos em Perfil/Configurações não fornecem a prop nova;
seus fontes permanecem intactos e continuam recebendo o mesmo HTML/classes por
padrão. Nenhum fonte de Home, Memórias, Perfil, Settings, Agenda ou Finanças mudou.
Menu +/orquestração, PWA/SW, notificações, backend/Supabase e `/frontend` intactos.

## 8–10. Tokens, acessibilidade e compatibilidade visual

Nenhum token criado, modificado ou novo literal CSS substituído nesta parte.
Os campos reutilizam a base .field que já consumia --space-7/12,
--control-height, --radius-control, --font-weight-regular/semibold e tokens de
borda/foco/motion. Todos esses estilos já se aplicavam aos campos nativos.

O HTML de layout continua label.field.note-editor__field > span + input/textarea,
sem novo wrapper DOM. Mantidos IDs explícitos/htmlFor, controles e classes locais,
placeholder, limites, rows e required. A base gera IDs de label por useId e liga
aria-labelledby; não foi acrescentado outro ID fixo. IDs explícitos anteriores
dos controles foram preservados. Nenhuma live region, duplicação de anúncio,
autofocus, trap ou handler de teclado novo.

O small (opcional) continua dentro do span da label, com as mesmas regras de cor.
O contador permanece externo e não foi transformado em anúncio live ou descrição
dinâmica. Os ícones das ações passam a ser explicitamente decorativos.

Mesma posição/z-index/margem dos campos, input com a mesma altura base, textarea
com min-height local de 140px/resize vertical e rows=5. Cores próprias do cartão,
texto branco/preto/automático, gradientes, temas/acento, sombras, raios, safe area,
responsividade, animações e regra de fonte do teclado iOS permanecem no CSS anterior.
Equivalência é de fonte/estrutura; não foi medida por browser/dispositivo.

## 11. Performance

Dois usos adicionais de componentes leves existentes, com useId por campo.
A prop opcional não acrescenta hook/estado/efeito aos consumidores existentes.
Sem novo contexto, listener, rede, polling, assinatura, medição ou animação.
Impacto esperado mínimo, sem profiling nem promessa de reduzir rerenders.

## 12. Conferências estáticas, riscos e validações pendentes

- Git inicial, docs, página inteira, base de campos, feedbacks e CSS inspecionados.
- Inspeção de todos os consumidores anteriores e da ausência de conflito de nome
  da nova prop; fieldClassName é extraída antes do spread dos controles.
- Comparação textual em memória: reverter somente import/campos/aria-hidden da
  página e somente a prop/passagem/classe opcional na base reproduz os hashes
  SHA-256 iniciais dos dois arquivos. Nenhum arquivo revertido em disco.
- Hashes dos demais fontes/documentos comparados ao snapshot, preservando todo o
  trabalho acumulado, inclusive CSS e correções do menu +.
- `git diff --check` e inspeção de whitespace do documento novo.

Não foram executados build, typecheck, testes, servidor, browser, emulador,
dispositivo, instalação ou migração. Sem validação nova de runtime, leitor de
tela, performance, paridade visual ou fluxo de persistência.

Validação posterior: título/descrição vazios/preenchidos, limite 120/500, required,
contador, label click, Tab/Shift+Tab, digitação sem perda de foco, resize, salvar/
atualizar, erro/retry, recarregar e metadados; cores/temas, teclado móvel e abertura
normal/pelo menu + com retorno. Conferir também os seis campos anteriores de
Perfil/Configurações, pois compartilham a base estendida. Compilação e nomes
acessíveis gerados ainda requerem validação técnica/manual.

## 13. Pendências e próximo grupo recomendado

Não se migrou a funcionalidade inteira. Contador/metadados, seletores de cor,
reset de aparência, feedbacks inline e retorno permanecem especializados ou já
padronizados; não existe motivo demonstrado para outro wrapper de feedback.

Próximo alvo recomendado, após validar esta parte: auditoria da apresentação da
listagem da Agenda, limitada a ações/feedbacks simples, sem compositor, datas,
recorrência, lembretes ou fluxo do +. É apenas recomendação, não implementação.

Execução encerrada no Stage 6 Part 6. Partes anteriores e correções do + preservadas.
Nenhum commit, push, deploy, instalação, migração ou operação Git destrutiva.
