# Design System — Stage 6, parte 3: cabeçalhos restantes de Configurações

## Estado inicial e inspeção

Branch `main`, com 19 arquivos rastreados modificados e 11 arquivos não rastreados.
As alterações das etapas anteriores estavam não commitadas e foram preservadas.
Capturados hashes SHA-256 de 215 arquivos de `web/src` e `docs` antes da edição.

Revisados os documentos stage-6-part-1 e stage-6-part-2, a API atual de
SettingsComponents, os consumidores de ProfilePage, o CSS de settings-content-card
e seus cabeçalhos, regras responsivas e tokens semânticos existentes.

## 1. Cabeçalhos avaliados e compatibilidade

| Cabeçalho / consumidor real | Conteúdo e comportamento existentes | Compatibilidade / decisão |
| --- | --- | --- |
| Conta — ProfilePage, view account, section.settings-content-card--danger | HeartHandshake; h2 Conta; descrição baseada em memberSince ou Sua conta Love JT.; ações de sessão são irmãs, fora do header | Migrado; a expressão retorna string nos dois ramos. Classe danger continua na section e ações/handlers permanecem fora do componente |
| Atualizações — ProfilePage, view application | RefreshCw; h2 Atualizações; descrição Busque a versão mais recente disponível.; Button Buscar atualização é irmão do header | Migrado; sem ação, estado ou lifecycle próprio no cabeçalho |
| Instalar Love JT — ProfilePage, view application | MonitorDown; h2 Instalar Love JT; descrição Tenha o espaço de vocês sempre à mão.; card condicionado por canInstall ou showIosInstructions | Migrado; card/condição e alternativa Button versus instruções iOS permanecem no consumidor |

Todos usavam exatamente header.settings-content-card__header com span/ícone e
div contendo h2/p. Nenhum tinha link, botão, ID, label, descrição ARIA, evento ou
semântica especial no próprio cabeçalho. A sensibilidade das ações vizinhas não
exige uma API especial de heading. Não foi alterada a lógica dessas ações.

## 2. API compartilhada existente

`SettingsCardHeader` já recebe icon: LucideIcon, title: string e description: string,
obrigatórios. Renderiza o mesmo header/classe, span com ícone, div, h2 e p.
O span decorativo possui aria-hidden=true. É função pura, sem hooks, efeitos,
estado, IDs, ações ou wrappers DOM adicionais.

O import de SettingsCardHeader já existia em ProfilePage. Não foram modificados
o componente, sua API, imports, níveis de heading nem adicionadas variantes,
configurações genéricas ou outro componente de cabeçalho.

## 3–5. Implementação, preservações e arquivos

Implementadas somente as três substituições da tabela em
`web/src/features/profile/ProfilePage.tsx`.

- Conta preserva exatamente `memberSince ? No Love JT desde ... : Sua conta Love JT.`,
  incluindo a interpolação, pontuação e a mesma derivação de memberSince.
- Atualizações e Instalar Love JT preservam literalmente seus títulos e descrições.
- HeartHandshake, RefreshCw e MonitorDown permanecem os ícones, sem novas props de tamanho.
- Classes dos cards, seus filhos e todas as condições/actions/handlers foram mantidos.

Criado apenas este documento: `docs/design-system-stage-6-part-3.md`.
Nenhum outro arquivo foi modificado nesta execução. O diff contra HEAD ainda
acumula etapas anteriores e não representa apenas esta parte.

Nenhum dos três cabeçalhos precisou ser adiado. Os três já migrados na Parte 2
permanecem intactos: o padrão identificado agora tem seis consumidores de
SettingsCardHeader. Isso não significa migração completa de Configurações.

Intencionalmente preservados: PageHeader do hub, SettingsSection e SettingsSubpage,
labels/legends de aparência, agrupamentos especializados e todos os controles,
formulários, cards, feedbacks e campos das partes anteriores.

## 6. Equivalência visual

Mesma árvore de elementos, classes, textos e ícones, sem wrapper DOM novo. O CSS
não foi editado: header flex com gap 11px/margem inferior 17px, caixa do ícone
39×39px/raio 13px, svg com largura 18px, h2 .82rem e descrição .59rem/1.45.
Seletores, especificidade, ordem, cores, sombras, dimensões dos cards, regras
responsivas e animações permanecem existentes.

A classe danger continua apenas no card Conta; a condição de instalação não
foi movida para o componente. Mantidos temas claro/escuro/sistema e presets,
acento/fundo personalizados. Equivalência é de fonte/estrutura; não houve
verificação de valores computados nem validação visual por browser/dispositivo.

## 7. Acessibilidade

Os títulos continuam h2, com as mesmas descrições em p e ordem de leitura.
Os ícones são decorativos e passam a usar o aria-hidden existente da base,
como os três consumidores anteriores. Nenhum nome de ação, ID, role, foco,
teclado, live region ou relação ARIA foi adicionado/alterado nos controles.
Não há conteúdo interativo no span oculto. Leitor de tela requer validação posterior.

## 8. Tokens e desempenho

Nenhum token novo ou substituição CSS. O mesmo CSS continua consumindo
--control-foreground, --color-primary-soft, --text-strong e --text-muted no header,
além dos tokens existentes de superfície/borda nos cards. As variantes de tema
e o provider não foram modificados.

Três usos adicionais de uma função pura existente; sem dependências, efeitos,
contextos, medição ou animação novos. Impacto esperado mínimo, sem profiling.

## Conferências estáticas e limites

- Estado inicial, documentos exigidos, API, consumidores, expressão memberSince,
  CSS e tokens inspecionados por leitura.
- Comparação em memória: reverter somente as três substituições no texto de
  ProfilePage reproduz seu hash SHA-256 inicial. Confirma a preservação dos
  handlers/condições e de todas as alterações anteriores nesse arquivo, sem
  reverter nada em disco.
- Comparação de hashes dos demais fontes/documentos: somente ProfilePage mudou,
  além da criação deste documento; SettingsComponents, CSS/tokens, menu +,
  orquestração e correções anteriores de Agenda/Finanças permanecem intactos.
- Busca dos consumidores: seis chamadas de SettingsCardHeader; nenhum header
  nativo com a classe settings-content-card__header restante no consumidor.
- `git diff --check` e inspeção de whitespace do documento novo.

Não foram executados build, typecheck, testes, servidor, browser, emulador,
instalação, migração ou validação de dispositivo. Não há comprovação nova de
runtime, leitor de tela ou paridade visual. Validação posterior deve conferir
os três cabeçalhos, os dois ramos da descrição de Conta, card de instalação
ausente/presente, ação de instalação versus instruções iOS, temas, viewport e
ordem dos headings. A infraestrutura PWA não foi executada nem alterada.

## 9–10. Pendências e próximo grupo recomendado

Concluída a consolidação dos seis headers equivalentes identificados na Parte 2.
Permanecem especializados os cabeçalhos de página/hub, labels/legends e grupos
de aparência; controles e feedbacks não pertencem a esta migração.

Próximo grupo recomendado, após a validação desta parte: auditoria limitada dos
estados simples de apresentação do Perfil, começando por feedback inline e
cabeçalhos locais, sem mídia/gestos/persistência. Reutilizar somente padrões
equivalentes; não forçar PageStatus se isso mudar layout. É recomendação,
nenhum trabalho desse grupo foi iniciado.

Execução encerrada no Stage 6 Part 3. Menu +, AppShell, AppRouter,
CreationRouteOverlay, CreateTogetherPage, Home, Agenda, Memórias e Finanças,
PWA/Service Worker, notificações, backend/Supabase e `/frontend` intactos.
Nenhum commit, push, deploy, migração, instalação ou comando Git destrutivo.
