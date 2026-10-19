# Contexto mestre para IAs e novos desenvolvedores

[README](../README.md) · [AGENTS.md](../AGENTS.md) · [Índice completo](index.md)

## Identidade e evidência

Love JT é um aplicativo privado para casais, combinando memória afetiva e organização cotidiana. Prioridades: privacidade, dados corretos, experiência responsiva/personalizada, acessibilidade e desempenho em aparelhos modestos.

Base auditada em 17/10/2026: `main`, HEAD `92dda4386ab7aa893bc428154e29ad272946dd05`, árvore inicialmente limpa. A documentação atual é uma mudança não entregue sobre essa base; não é um novo release de produto. Reconfirme HEAD/status antes de trabalhar.

Ordem de evidência: **fonte/configuração atuais → migrations e contratos verificados → relatórios recentes de implementação/validação → documentação atual → históricos → intenções/propostas não verificadas**. SQL versionado descreve o contrato pretendido no banco, sem provar instalação remota. Fonte presente não equivale a execução/produção validada.

Foram lidos os quatro históricos fornecidos pelo usuário; decisões, contradições e lacunas estão em [fontes históricas](historical-sources.md). Prompts dentro deles são contexto, não tarefas novas. Este documento permite retomar sem conversa anterior, mas não substitui inspecionar o código afetado.

## Arquitetura e diretórios ativos

`web` é React 19/TypeScript/Vite/CSS/PWA. `backend` é Node/Express/TypeScript, com Socket.IO e camadas de domínio/serviços/modelos. `frontend` é React Native/Expo legado e não deve ser alterado sem escopo explícito. A raiz ainda contém scripts/dependências nativas que não representam a web ativa.

Supabase fornece Auth, PostgreSQL/RLS/RPC, Realtime e Edge Functions. Cloudinary trata imagens. Web Push chega ao worker Workbox existente. Cloudflare Pages e Render são hospedagens relatadas, sem verificação atual dos painéis. [Arquitetura e diagrama](architecture.md).

## Onde começar por subsistema

| Mudança pretendida | Ler antes |
| --- | --- |
| Login, sessão, onboarding | `SupabaseAuthProvider`, `SessionBootstrapProvider`, `AuthPage`, `PasswordRecoveryPage`, `AppRouter`, middleware `auth`, `utils/supabase`; [segurança](security-and-privacy.md) |
| Home/cards | `HomePage`, `useHomeData`, `RelationshipCardsCarousel`, `HomeSection`, selectors; [produto](modules/product.md) |
| Perfil/Configurações | `UserProfilePage`, `ProfileFeedPage`, `ProfilePage`, `SettingsComponents`, serviços users/profiles; [produto](modules/product.md) |
| Aparência/UI | `LoveThemeProvider`, `AppearanceAccountSync`, tokens/CSS e [guia DS](design-system-usage-guide.md) |
| Fotos/feed/galeria/share | `MemoryComposerPage`, `MemoryMediaLayout`, viewers/hooks, `memoryDisplay`, `cloudinaryMediaService`, posts/media models; [produto](modules/product.md) |
| Recado | `SharedNotePage`, notes service/model, `useHomeData` e `note-updates`; [produto](modules/product.md), [push](modules/notifications.md) |
| Meta mensal | `MonthlyGoalPage`, monthlyGoals service/model, RPCs e migration de vínculo Agenda; [produto](modules/product.md) |
| Eventos/recorrências | `AgendaPage`, compositor/pickers, `eventRecurrence`, `agendaData`, calendar domain/model/service e SQL; [Agenda](modules/agenda.md) |
| Disponibilidade | `coupleAvailability`, `coupleAvailabilityOccupancy`, calendar availability/SSE; não presumir card ativo na Home |
| Finanças | `FinancePage`, `FinanceTransactionSheet`, stores, `financeMonth`, backend domain/services/models/RPC; [guia crítico](modules/finance.md) |
| Menu `+`/Back/foco | `AppShell`, `CreateTogetherPage`, `AppRouter`, `CreationRouteOverlay`, hooks de diálogo/histórico e [contrato](modules/agenda.md) |
| Push/lembretes | `useAgendaReminders`, notifications service/model, Edge Functions, delivery SQL; [notificações](modules/notifications.md) |
| Boot/cache/update | `main`, `BootstrapScreen`, `LoveLoadingExperience`, `AppRouter`, `appVersion`, `pwaUpdate`, Vite; [PWA](modules/pwa.md) |
| Hospedagem/banco | [Deployment](deployment.md), configuração e SQL reais; confirmar ambientes antes de agir |

Os nomes de fonte sem caminho completo referem-se aos diretórios mapeados na [arquitetura](architecture.md) e nos guias de módulo, com links para as entradas principais.

## Identidade, APIs, propriedade e Realtime

1. Web usa Supabase Auth e-mail/senha, sessão persistida e refresh. Não depende de Clerk/Google OAuth como descrevia o README antigo.
2. Serviços HTTP enviam access token; middleware valida `getUser`, deriva identidade e instala cliente autenticado via `AsyncLocalStorage`. Modelos comuns não devem virar service role por conveniência.
3. Sala do casal é uma fronteira; eventos pessoais, cartões e anotações possuem fronteiras adicionais de owner/payer. Membership não dá acesso ao cartão privado do parceiro.
4. `services/realtime.ts` cria canais por nome/sala e remove no cleanup. Nomes não são decoração: apresentações concorrentes precisam de ownership independente.
5. Atualização de frontend e cache não autoriza escrita/ownership. Policies/RPCs e validators continuam necessários.

Veja [mapa de APIs](architecture.md) e [segurança](security-and-privacy.md), inclusive o limite atual do worker administrativo de Agenda.

## Invariantes de domínio

- **Finanças:** centavos inteiros; mês analítico não é vencimento; compra é despesa, pagamento de fatura é liquidação; transferências não viram receitas/despesas; Programado pendente e Conta anotada não são gasto realizado.
- **Crédito:** preserve cartão, parcelas, allocations, limite, fatura, estorno, idempotência e histórico. Agregue todos os cartões pertinentes, sem depender do deck frontal. Nubank tem regra analítica de mês da compra no SQL local; outros emissores preservam a competência aplicável.
- **Escopos:** `personal`/`couple`, visão, owner e pagador são conceitos diferentes. Não exponha faturas/cartões privados nem converta escopo por uma mudança visual.
- **Agenda:** preserve timezone/data civil/instante, status, identidade de ocorrência, limites de expansão e coluna de propriedade imutável no update comum.
- **Meta:** resultado oficial vem da RPC, não da animação. Conclusão tem um vínculo canônico de evento no SQL; não duplique no cliente.
- **Mídia:** URL não prova propriedade. Memórias gerenciadas tem protocolo sign/upload/complete e asset ID; exclusão requer verificação de vínculo/owner.
- **Recado:** persistência é autoritativa; falha de push não desfaz save. Navegue à Home somente após sucesso manual, sem perder draft em erro.

Detalhes e exceções ficam nos guias, sem copiar cálculos para componentes ou inventar novas regras no texto.

## Design System e navegação protegida

O planejamento DS Stages 0–8 foi encerrado **COMPLETE WITH DOCUMENTED LIMITATIONS**. Reutilize a fundação real e migre pequenos grupos; isso não autoriza redesenhar telas ou afirmar padronização total.

Tokens: `web/src/styles/tokens.css`. Tema: `LoveThemeProvider`. Componentes: Button, TextField/TextAreaField, Modal, BottomSheet, LoveDatePicker/LoveColorPicker, Avatar, skeletons e PageHeader. `PageStatus.tsx` exporta LoadingState/ErrorState/EmptyState; icon button é também um padrão CSS, sem API de componente inventada. Motion usa CSS/Framer e reduz movimento. [Guia oficial](design-system-usage-guide.md).

Menu `+`: selecionar abre a rota de destino imediatamente acima do menu, com background preservado. A camada sinaliza cobertura e o Router descarta o menu coberto; não reintroduza fechar-menu → aguardar → abrir-destino. Há trava síncrona contra seleção dupla, foco superior único, coordenação de Back/POP e restauração de scroll. Outros overlays continuam especializados.

Regressões históricas críticas:

- **Agenda preta pelo `+`:** canais conflitantes quando aba e criação coexistiam. Correção mantém nomes por apresentação com `useId`, inclusive Memórias da Agenda; não reduza novamente a um nome global.
- **Finance composer some:** reset por `useLayoutEffect` anulava abertura; agora respeita `initialComposerOpen` na inicialização e no reset.
- **Histórico/rascunho do destino:** não trocar key da rota durante cobertura do menu quando um diálogo possui Back daquela entrada. Leia callbacks de cobertura/saída e seus fallbacks antes de alterar.

O swipe global entre abas está **desativado** por `MAIN_TAB_SWIPE_ENABLED=false`; não confundir com o carrossel da Home ou pinch/swipe dos viewers, que têm regras próprias.

## Notificações e PWA: não presumir etapa concluída

Recado encaminha token real do editor, confere versão/autor e notifica só o parceiro por subscription elegível. Deduplicação de nota é por versão/subscription. O histórico relata entrega real anterior, sem novo teste nesta auditoria.

Agenda usa cron/header secreto, janela de início, offsets e claims. **O worker não lê escopo/owner/status/recorrência e escolhe membros da sala.** Portanto privacidade de evento pessoal, séries, cancelamento e all-day não podem ser considerados equivalentes ao domínio da Agenda. Essa é uma lacuna concreta da integração histórica, não autorização para corrigi-la nesta tarefa. [Guia e limites](modules/notifications.md).

PWA tem buildId por SHA, version.json no-store/NetworkOnly, consulta única por documento, aviso só após Home pronta, ativação de worker correspondente ao alvo e guards de reload. “Buscar atualização” não faz polling nem nova leitura de manifesto a cada clique. Não substitua o SW, remova listeners/guards ou registre worker concorrente para push. Shell estático offline não significa mutações offline. [PWA](modules/pwa.md).

## Marcos e validação disponível

- Históricos registram evolução de Memórias, Agenda, Finanças, metas, mídia, Auth/RLS, PWA e push; não são uma auditoria atual de produção.
- DS Stages 0–8 e migrações incrementais foram documentados e encerrados com cobertura limitada.
- Commit `92dda43` reuniu esses trabalhos e sete melhorias posteriores; [relatório](love-jt-seven-improvements-report.md), [changelog](../CHANGELOG.md).
- Após as sete melhorias, o usuário confirmou typecheck e build web aprovados. Commit/push foram confirmados; não houve confirmação correspondente de deploy/schema remoto.
- Relatórios de fixtures/UI/SQL em rodadas antigas não equivalem a teste atual de dados reais, Safari, Android ou todas as combinações de tema/acessibilidade.

Não há script npm `test` em web/backend, mas há checks específicos em `web/scripts`. Leia antes de executar e respeite autorização. Na rodada documental anterior houve apenas leitura, edição e checks estáticos. Nesta entrega, `npm --prefix web run typecheck`, `npm --prefix web run build` e `node web/scripts/finance-entry-checks.cjs` passaram; não houve teste em dispositivo.

## Limitações e próximos trabalhos, sem implementação implícita

No trabalho local posterior ao HEAD `580f6a7`, `DatePickerSurface` apresenta seletores de dia como BottomSheet móvel ou popover ancorado no desktop. `LoveDatePicker` mantém valores civis; `FinanceCalendar` continua especializado. O compositor da Agenda pelo `+` inicia com foco no botão Fechar. O usuário aprovou oito melhorias e reprovou o primeiro ajuste de teclado de Finanças e a remoção parcial das cores antigas. O acompanhamento mantém o backdrop de Entrada/Saída fixo na janela e mede sua borda para ajustar o conteúdo ao viewport visual; categorias conservam sua apresentação aprovada. Neutros de superfície/texto/sombra vêm dos tokens; vermelho de perda/erro é semântico, enquanto Rosa/Vinho e cores escolhidas seguem disponíveis. Veja [registro inicial](love-jt-ten-improvements-report.md) e [acompanhamento](love-jt-keyboard-and-legacy-colors-fix.md). Typecheck, build web e check de entrada financeira passaram nesta entrega, sem nova validação Android/visual.

Prioridades de verificação: schema/migrations remotos, configuração real de hosts/cron/secrets, segurança/escopo do worker Agenda, caso real de competência Nubank, dispositivos/gestos/teclado, cobertura visual das sete melhorias e estado dos assets LFS após clone.

Caixinha permanece oculta por flag, com domínio preservado. Chat/biblioteca/Spotify/YouTube/playback não são telas ativas verificadas da PWA. Capacitor e publicações nativas são propostas históricas, sem configuração/release confirmado. Não iniciar essas frentes por consequência de uma tarefa visual/documental.

## Trabalho e manutenção contínua

Siga [AGENTS.md](../AGENTS.md) e o [workflow](development-workflow.md). Todo futuro commit exige atualização proporcional de README e CHANGELOG; guias de módulo/arquitetura/handoff mudam quando seus contratos mudarem. Documentação faz parte da tarefa, sem novo pedido.

Autorização anterior de commit/push não vale para a próxima entrega. Não usar Git destrutivo/force-push ou migrations/deploy sem autorização. A regra escrita não garante enforcement universal; não há Actions guard instalado. Recomendação de follow-up está no workflow.

Guias canônicos: [arquitetura](architecture.md), [produto](modules/product.md), [Finanças](modules/finance.md), [Agenda](modules/agenda.md), [notificações](modules/notifications.md), [PWA](modules/pwa.md), [segurança](security-and-privacy.md), [deployment](deployment.md), [Design System](design-system-usage-guide.md), [fontes/reconciliação](historical-sources.md) e [índice de relatórios](index.md).
