# Fontes históricas, evidências e reconciliação

[Índice](index.md) · [Contexto mestre](ai-project-context.md)

## Fontes recebidas e leitura

Os quatro TXT abaixo foram fornecidos pelo usuário e lidos integralmente nesta tarefa, como referência histórica. Não foram copiados para o Git. Caminhos de máquinas, dados pessoais/financeiros e valores de configuração não foram transcritos para os guias.

| Original | Conteúdo aproveitado / limite |
| --- | --- |
| `# LOVE JT — Relatório completo do p.txt` | Consolidação de 17/10/2026: produto, módulos, dados, Auth/RLS, mídia, implantação e pendências. É síntese de conversas, sem auditoria viva. |
| `aba-fincanceiro.txt` | Separação caixa/analítico/dívida, escopos, competência, cartões/parcelas/faturas, fixos, checklist e histórico de migrações/testes. Exemplos pessoais omitidos. |
| `LOVE_JT_RELATORIO_PROMPT_NOTIFICACOES_ETAPA_8.txt` | Continuidade de 08/10/2026: etapa avançada de notificações adiada, regressão de tipagem, cuidados PWA, escopo/recorrência e plano de integração. Suas instruções não foram executadas como tarefas. |
| `Guia_Design_System_Love_JT.txt` | Plano original Stages 0–8; intenção de reuso incremental. Menções Expo/Clerk e nomes JT* eram hipóteses/exemplos, não APIs atuais. |

Não falta nenhum dos quatro originais pedidos. PDFs e outros materiais citados dentro dos TXT não foram fornecidos/ingeridos; não se alega cobertura de todos os históricos possíveis. O conteúdo necessário foi reconciliado com fonte/configuração/SQL e relatórios existentes, sem afirmar verificação remota.

## Ordem de evidência

Fonte/configuração atual → migrations e contratos verificados → relatórios recentes de implementação/validação → documentação atual → históricos → propostas/intenção sem confirmação. Um documento recente pode conter trechos antigos; data de consolidação não torna cada afirmação atual.

Validação também tem níveis: código inspecionado, fixture/teste executado, resultado informado pelo usuário e comportamento observado em produção são evidências distintas. Não transformar uma delas em outra.

## Divergências resolvidas ou marcadas

| Afirmação histórica | Evidência atual / decisão documental |
| --- | --- |
| Frontend principal Expo/React Native, Clerk/2FA, login Google | `web/package.json`, Auth e middleware confirmam PWA React/Vite e Supabase e-mail/senha. Legado permanece separado; nenhum requisito Clerk/2FA inventado. |
| README com biblioteca/chat/Google Calendar como produto ativo | Backend e legado possuem módulos históricos; Router web não oferece essas telas. Não listados como capacidade ativa. |
| Semana/Dia/Lista seriam placeholders; recorrência só contrato | AgendaTimelineViews, AgendaListView, selectors e eventRecurrence têm implementação. Custom continua limitado ao parser suportado. |
| Dois cards da Home e seletor de cor aguardam implementação | RelationshipCardsCarousel e LoveColorPicker presentes/consumidos. Pendência histórica não repetida como falta atual. |
| Swipe global real entre abas já ativo | Suporte existe, mas `MAIN_TAB_SWIPE_ENABLED=false` no AppShell. Carrosséis/viewers continuam distintos. |
| API de Agenda não permite editar/excluir | Router possui PATCH/DELETE de eventos. README local da web foi corrigido por referência aos guias atuais. |
| Ícones precisariam ser gerados a partir do legado | `web/public/icons/README.md` indica origem atual em web/src/img; LFS precisa estar hidratado após clone. Não repetir a antiga instrução como estado atual. |
| Atualização PWA verifica continuamente/sempre ao reabrir | Código usa snapshot/promise por documento. Manual check reaproveita a consulta; não há polling contínuo. |
| Etapa avançada de notificações concluída por existir hook/function | Prompt registra adiamento; worker atual não interpreta scope/owner/status/recorrência. Guia marca integração parcial e risco de privacidade a revisar. |
| Migration Agenda aplicada versus não aplicada | Ambos aparecem nos históricos. Arquivo existe e restringe ownership; aplicação/schema remoto não verificados. |
| Finance confirmation 003 não aplicada versus relato de aplicação | Há relato mais específico em finance-nubank-image-followup; nenhum inventário remoto atual foi consultado. Não escolher um status como verdade atual. |
| Nubank corrigido com fixtures | SQL implementa competência analítica por compra; fixtures antigas não encerram o caso real nem provam deploy/migration. |
| Checklist independente de mês | Relato inicial da 006 foi superado pela 007 e pelo store atual com `competence_month`. Histórico preservado, guia atual explica evolução. |
| Caixinha removida | Card oculto por flag; domínio/dados/API/stores preservados. |
| Publicação nativa Windows/Android/iOS disponível | Há PWA e código nativo legado, mas não configuração Capacitor/release nativo atual confirmado. |
| Modelos JTButton/JTDatePicker obrigatórios do plano DS | Componentes reais têm nomes/API próprios, consolidados no guia DS; não há criação automática dos exemplos. |

## Regressões e decisões preservadas

- Menu `+`: rota de destino imediata sobre menu, cobertura antes de descarte, sem espera visível pelo fechamento.
- Agenda: identidade de canais por apresentação para coexistir com aba/cache, evitando regressão de tela preta.
- Finanças: `initialComposerOpen` deve sobreviver ao reset de layout.
- Recado push: identidade real do editor, persistência antes da tentativa de notificar e VAPID server-side.
- PWA: Workbox existente, buildId por SHA, worker correspondente ao alvo, reload único e ausência de polling agressivo.
- Domínios: um resultado oficial de sorteio, invariantes financeiras, ownership de mídia e separação pessoal/casal.

As recomendações históricas de comandos destrutivos para sincronizar outra máquina não foram adotadas como workflow de agentes. O guia atual exige preservar trabalho local e autorização específica.

## Auditoria local desta documentação

Inventariados README raiz/web, manifests, rotas/providers/serviços, fonte dos sete ajustes, Auth/contexto Supabase, Socket.IO, mídia, Finanças, Agenda/recorrência/disponibilidade, metas, workers/PWA, SQL relevante, ADRs e documentos existentes de `docs`.

Pontos de entrada verificáveis: [arquitetura](architecture.md), [Finanças](modules/finance.md), [Agenda](modules/agenda.md), [produto](modules/product.md), [notificações](modules/notifications.md), [PWA](modules/pwa.md), [segurança](security-and-privacy.md). Relatórios anteriores foram preservados e indexados; não se copiaram dados particulares para os novos guias.

## Evidência recente e lacunas externas

O usuário confirmou typecheck/build web aprovados após as sete melhorias, antes do commit `92dda43`. A entrega Git foi confirmada no remoto. Nesta tarefa documental não houve nova execução desses comandos nem consulta a hosts, banco ou dispositivo.

Permanecem sem comprovação atual: estado remoto de migrations/constraints/seeds, secrets/configuração de funções/cron, Supabase Advisor, deployments ativos/versões de API e web, privacidade/recorrência completa em push, resultados atuais de todos os fluxos financeiros e cobertura física mobile. Esses pontos exigem evidência autorizada, não inferência a partir de arquivos.
