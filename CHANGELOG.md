# Changelog

Registro em português. Versão do pacote web não implica release: o aplicativo também identifica o build por SHA. As datas abaixo são de registros conhecidos, sem afirmar publicação em produção.

## Não lançado

### Documentação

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
