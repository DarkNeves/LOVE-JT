# Love JT

Um espaço privado para casais reunirem memórias, planos, recados, metas e organização financeira. O produto combina cuidado afetivo com tarefas do cotidiano, em uma interface responsiva, personalizável e pensada para uso frequente no celular.

**A aplicação ativa é a PWA React/TypeScript em [`web/`](web/).** [`backend/`](backend/) contém a API Node/Express; [`frontend/`](frontend/) é o aplicativo legado React Native/Expo. Os scripts nativos da raiz não iniciam a PWA.

Privacidade entre usuários e salas, correção dos dados financeiros, acessibilidade e desempenho em aparelhos modestos são requisitos do produto. Temas e cores personalizados devem conviver com uma identidade visual consistente, sem efeitos que prejudiquem leitura, gestos ou fluidez.

Em **Não lançado**, há ajustes locais de teclado e seletor de categoria em Finanças, apresentação adaptativa dos seletores de data, foco inicial da Agenda pelo `+`, controles da capa do Perfil e contraste de cards/ações no tema claro. Após o usuário aprovar oito das dez melhorias e reprovar teclado de Finanças e cores antigas, o código recebeu uma nova correção localizada para o compositor e uma revisão das superfícies/tons neutros. O [relatório das dez melhorias](docs/love-jt-ten-improvements-report.md) preserva o registro inicial; o [relatório das duas regressões](docs/love-jt-keyboard-and-legacy-colors-fix.md) detalha o acompanhamento. Naquela rodada anterior, typecheck, build web e check específico de entrada financeira foram executados com sucesso; o teclado de Finanças e a limpeza de cores ainda dependem de novo teste Android e visual. Publicação não foi verificada.

A rodada local de [oito melhorias de Finanças/UI](docs/love-jt-eight-finance-ux-improvements.md) acrescenta ordenação compartilhada em Movimentações/Ver todos, remove autofoco de Valor e textos da carteira/fatura, estabiliza o resumo mensal e ajusta seletores. A tentativa de corrigir o carrossel foi reprovada pelo usuário por reduzir os cartões e alterar o movimento; tamanho, animação e pilha originais de `9b6a522` foram restaurados, mantendo o contador removido. O clipping original permanece pendente. Originais estornados recebem risco e status textual onde há evidência no contrato; a leitura Nós tem uma limitação entre meses documentada. Houve somente revisão estática e `git diff --check`; build, typecheck e testes de dispositivo não foram executados.

## Comece por aqui

O acesso público apresenta a página de encerramento. A entrada reservada abre a Home para a conta autorizada quando ela já pertence à sua sala ativa, inclusive com um único membro. A publicação da nova proteção exige a migration de acesso e a configuração do Supabase Auth. [Sequência de publicação](docs/deployment.md).

Correção de [animação dos seletores móveis](docs/love-jt-mobile-selector-animation-performance.md): categorias, ordenação, cartões/parcelas e resumo com filtros usam transform completo elegível à animação nativa e backdrop em camada independente. Na preparação da entrega autorizada, typecheck e build web foram executados com sucesso, com PWA gerada; npm audit retornou zero vulnerabilidades. Percursos, tempos, teclado e alça permanecem. Fluidez Android e deployment ainda exigem confirmação.

Entrega consolidada das melhorias abaixo inclui a projeção de vínculo de fatura no backend e as correções finais de tipagem do cache/Memórias. Na preparação do commit, o usuário informou typecheck e build web aprovados após os ajustes; nenhum código foi alterado nesta preparação. Validação Android/PWA e deployments continuam sem confirmação. Os relatórios preservam a evidência estática das respectivas rodadas.

A rodada de [cache, desempenho e detalhe de fatura](docs/love-jt-cache-performance-and-card-sheet.md) estabiliza o sheet de fatura e melhora o reaproveitamento em memória, a deduplicação de GETs e o bootstrap. Dados privados continuam sem persistência entre reinícios completos; shell estático e aparência mantêm os mecanismos existentes. Revisão exclusivamente estática, com perfil de rede e testes Android/PWA pendentes.

A rodada de [rótulos de movimentos e seleção de cartões](docs/love-jt-movement-labels-credit-card-loading.md) omite “Só eu” nas linhas, mantém “Do casal” quando confirmado e reutiliza o store de crédito entre apresentações autorizadas da mesma sessão/sala. O compositor antecipa a leitura ao abrir e preserva cartões carregados durante refresh. Sem alteração adicional de backend; revisão estática, com validação Android/PWA pendente.

A rodada de [cinco melhorias de Finanças e BottomSheets](docs/love-jt-five-finance-bottomsheet-improvements.md) propaga salvamentos confirmados entre a criação pelo `+` e a aba preservada, abre movimentos pelo vínculo persistido da fatura, reúne explicações no botão de informação e mantém a altura do compositor entre Entrada/Saída. Sheets recebem fechamento pela alça, respeitando camadas e bloqueios de salvamento. O vínculo de fatura exige a projeção adicional da API implementada nesta rodada, sem migration; produção e dispositivos não foram consultados/testados. Validação exclusivamente estática.

| Necessidade | Documento |
| --- | --- |
| Trabalhar com uma IA | [Regras obrigatórias](AGENTS.md) e [contexto mestre](docs/ai-project-context.md) |
| Entender responsabilidades e integrações | [Arquitetura](docs/architecture.md) |
| Configurar, desenvolver e validar | [Workflow de desenvolvimento](docs/development-workflow.md) |
| Encontrar guias e relatórios | [Índice da documentação](docs/index.md) |
| Reutilizar componentes e temas | [Design System](docs/design-system-usage-guide.md) |
| Acompanhar mudanças | [CHANGELOG](CHANGELOG.md) |

## Funcionalidades presentes no código

| Área | Capacidades atuais | Detalhes |
| --- | --- | --- |
| Home | Dois cards de relacionamento em carrossel, duração, informações do casal, Resumo inteligente, Memórias recentes, Agenda, Recado e Meta do mês. Avatar próprio abre o Perfil oficial. | [Produto](docs/modules/product.md) |
| Perfil/Configurações | Perfil próprio e do parceiro, foto/capa, bio, feed de publicações, edição própria, informações do casal e aparência. | [Produto](docs/modules/product.md) |
| Memórias | Até dez fotos por publicação, enquadramento/corte antes de publicar, layouts, feed, galeria, visualizadores, curtidas, favoritos, exclusão com confirmação individual e Share Studio. A nova exclusão depende da migration e da publicação da web e da API. | [Produto e mídia](docs/modules/product.md) |
| Recado compartilhado | Título, descrição, cores, salvamento manual, Realtime e notificação do parceiro. Sucesso retorna à Home; erro conserva o rascunho. | [Produto](docs/modules/product.md), [notificações](docs/modules/notifications.md) |
| Agenda | Mês, Semana, Dia e Lista; eventos pessoais/do casal, categorias, status, dia inteiro, datas/horas, recorrência e detalhes. Pelo `+`, “Planejar um momento” usa BottomSheet. | [Agenda](docs/modules/agenda.md) |
| Finanças | Meu/Nós, entradas/saídas, Crédito/Débito pelo `+`, cartões pessoais, parcelas, faturas, pagamentos, estornos, recorrências, Programados/Pagos, resumo, categorias e Contas anotadas por mês. | [Finanças](docs/modules/finance.md) |
| Meta do mês | Ideias, sorteio oficial, histórico, conclusão com fotos, interações e exclusão manual individual ou em lote por membro da sala. A exclusão requer a nova migration e a publicação da web e da API. | [Produto](docs/modules/product.md) |
| Personalização | Claro, escuro, sistema, presets, cor principal customizada, superfícies/fundo, ajustes de cards e galeria. | [Design System](docs/design-system-usage-guide.md) |
| PWA | Instalação conforme suporte do navegador, shell estático, atualização com confirmação e Web Push integrado ao Service Worker existente. Sem fila de escrita offline. | [PWA](docs/modules/pwa.md) |

**Limites:** a Caixinha tem domínio e dados preservados, mas seu card está oculto por flag. O swipe global entre abas está desativado; carrosséis e gestos de foto têm contratos próprios. Chat, biblioteca, Spotify, YouTube e playback existem no backend/legado, mas não são telas ativas da PWA. Não há empacotamento Capacitor ou release nativo Android/iOS confirmado no checkout.

O pipeline de lembretes existe, porém sua integração com escopo pessoal, status e recorrência avançada permanece parcial. O botão de ativação não garante entrega correta em todo cenário: consulte [limites dos lembretes](docs/modules/notifications.md).

## Arquitetura e stack

- **Web:** React 19, React Router, TypeScript, Vite 6, CSS, Framer Motion, Lucide e `LoveThemeProvider`.
- **API:** Node.js, TypeScript, Express e Socket.IO; routes, controllers, services, models e domain.
- **Supabase:** Auth por e-mail/senha, PostgreSQL, RLS, RPCs, Realtime e Edge Functions. A API valida Bearer token e usa contexto autenticado por requisição nas operações comuns.
- **Cloudinary:** upload e transformação de imagens; Memórias usa assets gerenciados pelo backend.
- **Notificações:** Web Push/VAPID, `note-updates`, `agenda-reminders`, delivery claims e cron descrito nas migrations.
- **PWA:** `vite-plugin-pwa`/Workbox, `push-sw.js`, `version.json` e identificação de build por commit.
- **Hospedagens relatadas:** Cloudflare Pages para a web e Render para a API. Painéis e disponibilidade de produção não foram verificados nesta auditoria documental.

Diagrama, APIs e responsabilidades: [arquitetura detalhada](docs/architecture.md). Limites de acesso: [segurança e privacidade](docs/security-and-privacy.md).

## Estrutura do repositório

```text
web/                         PWA ativa; package.json e lockfile próprios
  src/components/            Componentes comuns, motion e navegação
  src/features/              Auth, Home, Perfil, Memórias, Recado, Agenda, metas, Finanças
  src/services/              HTTP, Supabase e serviços de domínio
  src/router/ e layouts/     Rotas, abas, boot e camadas de criação
  src/theme/ e styles/       Preferências, tema, tokens e CSS
  public/                    Ícones, push worker, redirects e headers do host
  scripts/                   Checks e fixtures; inspecionar antes de executar
backend/
  src/                       API, domínio, serviços, modelos e Socket.IO
  utils/supabase.ts          Clientes autenticados e administrativo separado
  supabase/migrations/       SQL versionado; não comprova aplicação remota
  supabase/functions/        Edge Functions de push/lembretes
  supabase/seeds/            Seeds opcionais
frontend/                    Legado React Native/Expo
docs/                        Guias canônicos e relatórios históricos
adr/                         Registros de decisões/etapas anteriores
.github/                     Template de PR; sem workflow Actions versionado
AGENTS.md                    Regras permanentes para agentes
CHANGELOG.md                 Mudanças e manutenção ainda não entregues
```

## Desenvolvimento local

É necessário acesso autorizado ao repositório e às configurações. Use Node.js/npm compatíveis com os pacotes deste checkout; não há versão fixada por `engines` ou arquivo de versão. Os históricos citam Node 24/npm 11, sem constituírem um pin obrigatório.

Na raiz do clone, instale pelas dependências de cada aplicação:

```sh
npm --prefix web ci
npm --prefix backend ci --include=dev
```

Copie `web/.env.example` para `web/.env.local` e `backend/.env.example` para `backend/.env`, preenchendo valores por canal autorizado. **Não copie segredos para `VITE_*`.** A PWA não requer instalar a raiz/legado.

Em terminais separados:

```sh
npm --prefix backend run dev
npm --prefix web run dev
```

O Vite usa normalmente a porta 5173; a API usa `PORT` ou 3001. Configure `VITE_API_BASE_URL` para a origem completa da API e alinhe o CORS. Sessão, perfil e pareamento são etapas separadas do bootstrap.

### Configuração pública da web

| Variável | Uso |
| --- | --- |
| `VITE_API_BASE_URL` | Origem da API Node |
| `VITE_SUPABASE_URL` | Endpoint público Supabase |
| `VITE_SUPABASE_ANON_KEY` | Chave pública do cliente; RLS continua necessária |
| `VITE_CLOUDINARY_CLOUD_NAME` | Identificação pública do serviço de mídia |
| `VITE_CLOUDINARY_API_KEY` | Chave pública para uploads assinados, inclusive Memórias |
| `VITE_CLOUDINARY_UPLOAD_PRESET` | Alternativa unsigned no upload genérico, quando configurada |

As três primeiras são verificadas por `config/env.ts`. `VITE_APP_VERSION`/`VITE_APP_BUILD_ID` são definidos no build. Configuração privada, Web Push e integrações do backend: [workflow](docs/development-workflow.md).

### Validação e build

```sh
npm --prefix web run typecheck
npm --prefix web run build
npm --prefix backend run build
git diff --check
```

O build web executa `tsc -b && vite build`; o backend compila com `tsc`. `npm --prefix backend start` inicia o resultado compilado; `npm --prefix web run preview` serve o build local. Não há script `test` nos dois manifests. Checks específicos em `web/scripts` variam entre fixtures locais e UI; leia seus requisitos e efeitos antes de executá-los.

Esses comandos são instruções de uso, não evidência de execução nesta tarefa. Restrições e autorização da tarefa prevalecem.

## Design System

Os Stages 0–8 planejados foram encerrados como **COMPLETE WITH DOCUMENTED LIMITATIONS**, com migração incremental e validação de cobertura limitada. Isso não significa que todos os controles e telas foram uniformizados.

O [guia canônico](docs/design-system-usage-guide.md) documenta tokens em `styles/tokens.css`, temas, `Button`, `TextField`/`TextAreaField`, `Modal`, `BottomSheet`, `LoveDatePicker`, `LoveColorPicker`, skeletons, motion e foco/histórico.

`PageStatus.tsx` exporta **`LoadingState`, `ErrorState` e `EmptyState`**, sem export chamado `PageStatus`. Icon buttons usam o padrão CSS `.icon-button`; não presuma um componente inexistente. Especializações conservam lógica e apresentação próprias.

## Estado verificado e manutenção atual

Base auditada: commit `92dda4386ab7aa893bc428154e29ad272946dd05`, branch `main`, em 17/10/2026. Reúne Design System, documentos e sete melhorias: brilho contido no Resumo, cabeçalho do feed sem sombra, Agenda em sheet pelo `+`, Recado retornando à Home após sucesso, avatar próprio no Perfil oficial, Crédito/Débito na entrada rápida e Pagos com animação.

Typecheck e build web após as sete melhorias foram **informados como aprovados pelo usuário**, antes da entrega Git. O push foi confirmado no remoto. Isso não confirma deploy, aplicação de SQL ou toda a matriz visual. O [relatório das sete melhorias](docs/love-jt-seven-improvements-report.md) mantém o registro histórico e os cenários manuais.

**Manutenção atual:** documentação canônica da PWA e regras permanentes para agentes. Está em [Não lançado](CHANGELOG.md), aguardando entrega autorizada.

## Entrega e ambientes

Git push, publicação web, publicação da API e aplicação de migrations/funções são operações distintas. Os históricos descrevem Cloudflare Pages com raiz `web`, build `npm run build`, saída `dist`; Render com raiz `backend`, build `npm ci --include=dev && npm run build` e start `npm start`.

Não há pipeline de deploy versionado que comprove a configuração dos painéis. Quando a integração Git estiver ativa, push pode iniciar deploy automático; confirme status/versão em cada plataforma. Push não aplica SQL nem Edge Functions automaticamente. Procedimento e verificação da PWA: [deployment](docs/deployment.md).

## Regras para contribuir

Leia [AGENTS.md](AGENTS.md), o [contexto mestre](docs/ai-project-context.md) e o guia da área antes de alterar código. Workflow obrigatório:

**Inspecionar → Implementar → Revisar → Validar → Atualizar README → Atualizar CHANGELOG → Atualizar guias afetados → Commit quando autorizado.**

Todo futuro commit deve trazer atualização significativa e proporcional deste README e do CHANGELOG, inclusive em manutenção documental. Não reescreva o README inteiro a cada ajuste; mantenha o resumo atual e os links para detalhes. É uma regra operacional para agentes; ainda não há bloqueio automático em CI/Git que a imponha a todos os clientes.

Não publique `.env`, tokens, dados pessoais/financeiros reais ou comunicações privadas. Antes de alterar Finanças, Agenda, notificações, overlays ou PWA, consulte as invariantes e limitações dos guias.
