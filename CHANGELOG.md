# Changelog

Registro em português. Versão do pacote web não implica release: o aplicativo também identifica o build por SHA. As datas abaixo são de registros conhecidos, sem afirmar publicação em produção.

## Não lançado

### Corrigido

- Seletor de categorias de Finanças perde blur e trabalho repetido de filtragem. Após reprovação do primeiro ajuste de teclado pelo usuário, o compositor de Entrada/Saída passa a manter o backdrop fixo cobrindo a janela e mede sua borda real para posicionar a superfície acima do teclado; novo teste Android ainda é necessário.
- Agenda pelo `+` abre o compositor com foco no botão Fechar, sem pedir foco inicial ao campo de título.
- Controles de trocar/remover capa ficam juntos acima da área de sobreposição do avatar; amostras de fundo escuro passam a quadrados arredondados.
- Cards claros da Home e publicações do feed ganham limite neutro mais definido; ações `+` da Home usam a cor principal e seu contraste associado. A revisão posterior neutraliza também superfícies, textos, sombras e overlays antigos; perdas/erros usam vermelho semântico e fallbacks locais seguem o acento ativo. Presets Rosa/Vinho, cores escolhidas e estados semânticos são preservados.

### Alterado

- Seletores de dia de Perfil, onboarding, Memórias, Meta do mês, Agenda e compra no crédito compartilham apresentação BottomSheet no móvel e popover ancorado no desktop. Calendários de navegação por período e regras financeiras/recorrentes permanecem especializados.

### Documentação

- [Relatório das dez melhorias](docs/love-jt-ten-improvements-report.md), inventário de datas, limites estáticos e checklist manual.
- [Acompanhamento do teclado e das cores legadas](docs/love-jt-keyboard-and-legacy-colors-fix.md), com inventário, teste reprovado pelo usuário e validação de dispositivo ainda pendente.
- Nesta entrega, typecheck, build web e `web/scripts/finance-entry-checks.cjs` executados com sucesso após alinhar a tipagem e o check ao hook do sheet financeiro; validação Android/visual e publicação permanecem sem confirmação.

- README alinhado à PWA ativa e ao Supabase Auth, com funcionalidades, estrutura, setup e navegação documental.
- Contexto mestre para IAs; guias de arquitetura, produto, Finanças, Agenda, notificações/PWA, segurança e deployment.
- AGENTS.md e workflow exigindo atualização proporcional de README e CHANGELOG em todo futuro commit.
- Quatro históricos reconciliados com o fonte; limites de lembretes, migrations remotas e hospedagens explicitados.
- README da web redirecionado aos guias atuais, removendo descrições obsoletas.

## 2026-10-17 — entrega Git 92dda43

### Design System

- Fundação e migrações incrementais dos Stages 0–8, encerrados com limitações documentadas; tokens, campos acessíveis, componentes e guias.
- Transição imediata do menu `+` e correções de inicialização/Realtime de Agenda e Finanças.

### Melhorias posteriores

- Brilho do Resumo contido e cabeçalho do feed sem sombra.
- Agenda em BottomSheet pelo `+`; Recado volta à Home após sucesso; avatar próprio abre o Perfil oficial.
- Crédito/Débito na entrada rápida com operações existentes e expansão animada de Pagos.

Typecheck/build web informados como aprovados pelo usuário após as sete melhorias. Commit/push confirmados em `92dda4386ab7aa893bc428154e29ad272946dd05`; deploy/schema remoto não verificados. Detalhes: [DS](docs/design-system-stage-8-final-report.md) e [sete melhorias](docs/love-jt-seven-improvements-report.md).

## Convenções

Acrescente em **Não lançado**, agrupando por Adicionado, Alterado, Corrigido, Removido, Documentação ou Segurança conforme o conteúdo real. Explique mudança/impacto e vincule contratos quando útil. Registre versão/data de release somente com confirmação. Nunca inclua dados pessoais, segredos ou casos financeiros reais. Não reclassifique testes históricos como atuais.
