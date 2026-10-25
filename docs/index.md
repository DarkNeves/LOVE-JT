# Documentação do Love JT

[README](../README.md) · [AGENTS.md](../AGENTS.md) · [CHANGELOG](../CHANGELOG.md)

## Guias canônicos atuais

| Guia | Quando consultar |
| --- | --- |
| [Contexto mestre para IAs](ai-project-context.md) | Primeira leitura técnica e mapa de invariantes/arquivos |
| [Arquitetura](architecture.md) | Fronteiras, diagrama, autenticação, APIs e dados |
| [Workflow](development-workflow.md) | Setup, variáveis, scripts, validação e política de documentação por commit |
| [Produto](modules/product.md) | Home, Perfil, Memórias/mídia, Recado e Meta do mês |
| [Finanças](modules/finance.md) | Caixa/analítico, cartões, competências, fixos e privacidade |
| [Agenda](modules/agenda.md) | Eventos, recorrências, Realtime e contrato do menu `+` |
| [Notificações](modules/notifications.md) | Subscriptions, push de Recado, cron e lacunas de lembretes |
| [PWA](modules/pwa.md) | Boot, cache, identificação de build, worker e atualização |
| [Segurança e privacidade](security-and-privacy.md) | Propriedade, RLS, dados privados e limites da inspeção |
| [Deployment](deployment.md) | Entrega Git versus web/API/DB/funções e confirmação de release |
| [Design System](design-system-usage-guide.md) | APIs reais, tokens, temas, motion e componentes |
| [Fontes históricas e reconciliação](historical-sources.md) | Originais lidos, divergências e lacunas externas |

Os guias descrevem o estado auditado; código e configuração atuais prevalecem. Relatórios abaixo são registros de etapas, não contratos concorrentes nem prova de execução atual.

## Design System: trilha preservada

| Etapa | Registro |
| --- | --- |
| Stages 0/1 | [Auditoria e tokens](design-system-phase-1.md) |
| Stage 2 | [Componentes, parte 1](design-system-stage-2-part-1.md) · [campos, parte 2](design-system-stage-2-part-2.md) |
| Stage 3 | [Motion](design-system-stage-3.md) |
| Stage 4 | [Datas](design-system-stage-4.md) |
| Stage 5 | [Overlays](design-system-stage-5-part-1.md) · [menu +](design-system-stage-5-part-2-plus-menu.md) · [regressão Agenda/Finanças](plus-menu-agenda-finance-regression.md) |
| Stage 6 — Settings | [Parte 1](design-system-stage-6-part-1.md) · [parte 2](design-system-stage-6-part-2.md) · [parte 3](design-system-stage-6-part-3.md) |
| Stage 6 — telas | [Home](design-system-stage-6-part-4.md) · [Memórias](design-system-stage-6-part-5.md) · [Recado](design-system-stage-6-part-6.md) · [Agenda](design-system-stage-6-part-7.md) · [Finanças](design-system-stage-6-part-8.md) |
| Stage 6 — encerramento | [Revisão consolidada](design-system-stage-6-consolidated-review.md) |
| Stage 7 | [Documentação](design-system-stage-7.md) · [guia de uso](design-system-usage-guide.md) |
| Stage 8 | [Auditoria](design-system-stage-8-part-1.md) · [checklist](design-system-stage-8-validation-checklist.md) · [relatório final](design-system-stage-8-final-report.md) |
| Após o DS | [Sete melhorias](love-jt-seven-improvements-report.md) |
| Em implementação | [Dez melhorias de UI/UX](love-jt-ten-improvements-report.md) — oito aprovadas pelo usuário, duas reprovadas na primeira revisão; [acompanhamento de teclado e cores](love-jt-keyboard-and-legacy-colors-fix.md) com nova validação pendente |

O encerramento DS foi `COMPLETE WITH DOCUMENTED LIMITATIONS`. A Stage 8 do DS não é a Etapa 8 histórica de notificações.

## Finanças: ADRs e relatórios de evolução

- [Animação móvel de categorias e filtros](love-jt-mobile-selector-animation-performance.md): correção localizada do caminho de animação/composição, inventário e profiling pendente no Android.

- [Cache, desempenho e detalhe de fatura](love-jt-cache-performance-and-card-sheet.md): inventário transversal, reutilização em memória, fronteiras de autenticação, decisão de persistência e sheet estável; validação de execução pendente.

- [Rótulos de movimentos e carregamento de cartões](love-jt-movement-labels-credit-card-loading.md): regra visual de escopo, reutilização do store por sessão/sala/membership, atualização e limites de autorização; validação estática e roteiro Android/PWA pendente.

- [Cinco melhorias de Finanças e BottomSheets](love-jt-five-finance-bottomsheet-improvements.md): cache de entradas entre apresentações, vínculo exato de fatura, informação, compositor estável e inventário de arraste pela alça. Implementação local, validação exclusivamente estática.

- [Oito refinamentos de Finanças/UI](love-jt-eight-finance-ux-improvements.md): implementação local, ordenação, foco, resumo estável, categorias, carteira e estornos; limite compartilhado entre meses e validação de dispositivo pendente.

- Bases: [Etapa 1](../adr/FINANCE_STAGE1.md), [Etapa 2](../adr/FINANCE_STAGE2.md), [Etapa 3](../adr/FINANCE_STAGE3.md), [pós-Etapa 3](../adr/FINANCE_POST_STAGE3.md).
- Crédito: [Etapa 5](../backend/supabase/finance-credit-stage5.md), [Etapa 6](../backend/supabase/finance-credit-stage6.md), [integrações](finance-credit-integration-proposal.md).
- Fixos/cartão: [proposta](finance-fixed-credit-confirmation-proposal.md), [validação](finance-fixed-credit-confirmation-validation.md).
- Nubank: [contexto da imagem](finance-nubank-image-followup.md), [competência analítica](finance-nubank-purchase-month.md).
- Checklist: [Contas anotadas](finance-expense-checklist-validation.md); a versão mensal atual também está no SQL/store e no guia canônico.
- UX: [visual](finance-visual-ux-validation.md), [mensal](finance-monthly-ux-validation.md), [checklist visual de scripts](../web/scripts/finance-credit-visual-review.md).

## Outras referências

- [Decisão histórica de banco](../adr/chooseDatabase.md).
- [Perfil do parceiro](../adr/PARTNER_PROFILE_FEATURE.md).
- [Spotify histórico](../adr/SPOTIFY_SETUP.md): não implica tela web ativa nem requisito de login da PWA.
- [Ícones da PWA](../web/public/icons/README.md).
- [Manifests web](../web/package.json) e [backend](../backend/package.json), [migrations](../backend/supabase/migrations/) e [funções](../backend/supabase/functions/).

Atualize o guia canônico quando um contrato mudar e registre a mudança no README/CHANGELOG. Preserve relatórios de execução como história; acrescente contexto de supersessão quando necessário, sem reescrever resultados antigos como validação atual.
