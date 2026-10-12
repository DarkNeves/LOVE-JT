# Gasto fixo no cartão — bloqueio estrutural e alteração mínima

Status: implementação autorizada concluída na nova migration `202610120003_finance_credit_fixed_confirmation.sql`. As migrations anteriores permaneceram intactas e nenhum banco remoto foi modificado. A descrição abaixo conserva o diagnóstico e a proposta aprovados; implementação e validações estão em [finance-fixed-credit-confirmation-validation.md](finance-fixed-credit-confirmation-validation.md).

## Diagnóstico da migration aplicada

Em `202610120002_finance_credit_integrations.sql`:

- `finance_credit_fixed_tracking.purchase_id` é `NOT NULL`: uma ocorrência mensal pendente não pode existir antes da compra.
- `create_finance_credit_fixed` chama `create_finance_credit_recurring`, que cria a primeira compra, parcela e fatura imediatamente.
- `materialize_finance_credit_recurring_rule` não diferencia uma recorrência comum de uma regra vinculada a `finance_credit_fixed_schedules`: gera também as compras futuras do fixo.
- `list_finance_integrated_scheduled` lista tracking de compras já materializadas; não cria Programados pendentes sem compra.
- `confirm_finance_credit_tracking` apenas altera `tracking_status`, sem criar compra/fatura/parcela.
- Clientes não têm grants para escrever diretamente no tracking ou ligar a compra a uma regra recorrente. Dividir a confirmação em chamadas HTTP não implementaria a atomicidade solicitada.

O check `web/scripts/finance-credit-fixed-flow-diagnostic.cjs` reproduz todos esses pontos em PostgreSQL isolado, incluindo a falha `23502` ao tentar criar pendente com `purchase_id = NULL`.

## Alteração mínima proposta, sem mudar migrations aplicadas

1. Nova migration complementar permitindo `purchase_id = NULL` em tracking pendente. Manter FK, UNIQUE de compra e UNIQUE de `(recurring_rule_id, recurring_month)`. Exigir compra não nula para tracking confirmado. Não é necessária uma nova tabela nem duplicar regras de gasto fixo em caixa.
2. Substituir a RPC de criação do fixo: validar usuário/sala/cartão/categoria, gravar regra, versão, vínculo e primeiro tracking pendente; não criar compra, parcela, fatura ou vínculo compartilhado financeiro nessa etapa. Reutilizar locks, validações e fingerprint de tentativa já existentes.
3. O materializador automático deve ignorar regras presentes em `finance_credit_fixed_schedules`. Recorrências comuns continuam automáticas. O próprio vínculo existente distingue os dois modos; não é necessário classificar pela instituição.
4. A leitura de Programados deve criar somente a ocorrência do mês solicitado, usando a versão efetiva e `finance_fixed_due_date` para clamp, sem materialização financeira. Para regra cancelada, preservar ocorrências existentes e não criar novas.
5. A confirmação deve ser uma RPC única: verificar dono/sala, regra ativa, data da cobrança, cartão próprio ativo e limite; bloquear na mesma ordem cartão → regra/tracking; chamar a compra existente em 1x com chave estável por regra/mês; gravar os campos recorrentes, o vínculo de tracking e a confirmação. Para escopo do casal, gravar também a transação/projeção compartilhada existente. Tudo na mesma transação PostgreSQL.
6. Retornar ocorrência e resultado financeiro para o backend/web atualizarem cartão, limite, extrato, resumo e categorias imediatamente. Antes da data clamped, não permitir confirmação; após ela, permitir enquanto pendente. Compra usa a data da cobrança da competência, e a fatura/competência analítica vem da RPC backend atual.
7. Edições usam versões futuras. Atualizar somente snapshots pendentes sem compra de competências futuras afetadas; preservar competências passadas e todo tracking já vinculado a compra. Cancelar impede novas ocorrências/novas compras e preserva o histórico.

## Compatibilidade com o histórico já criado

- Não apagar, recriar ou mover compras, parcelas, faturas, transações ou estornos antigos.
- Tracking antigo pendente que já tem compra continua válido: confirmar apenas acompanha a compra existente, sem gerar outra.
- Regras já integradas passam a depender de confirmação para as próximas compras; as ocorrências financeiras existentes permanecem.
- RLS e grants de cartões continuam owner-only. Tracking mantém visibilidade pessoal/compartilhada sanitizada, sem expor cartões do parceiro.
- Programado pendente não entra na despesa analítica. Após confirmação, somente parcelas/estornos reais entram. Pagamento de fatura continua movimento de caixa.
- O mês de Programados continua sendo `recurring_month`; o mês analítico continua sendo `competence_date`. Uma cobrança depois do fechamento pode gerar despesa analítica no mês seguinte, sem mudar o mês de acompanhamento nem forçar datas no frontend.
- Nenhum backfill financeiro ou aplicação remota faz parte desta proposta.

## Verificação de Nubank + PicPay nesta rodada

O check `web/scripts/finance-credit-multicard-ui-checks.cjs` usa React, API real do projeto, store e PostgreSQL isolado:

- Entrada R$ 1.000, saída normal R$ 100, PicPay R$ 50, Nubank R$ 150: despesas R$ 300 e resultado R$ 700.
- Alimentação PicPay R$ 20 + Nubank R$ 80 = R$ 100.
- Os dois cartões aparecem no extrato. Trocar cartão frontal, recarregar e pagar as duas faturas não muda as despesas analíticas.
- A leitura mensal é em lote, sem `card_id`, independente da instituição; parcela e estorno usam origem única.
- Compra após o fechamento pode estar na fatura atual do cartão e ter competência do próximo mês. Essa regra foi verificada, sem forçar despesas de novembro para outubro.

Não foi reproduzida exclusão específica de Nubank no código atual. Para atribuir a causa do relato real, ainda é necessário conferir data da compra, fechamento e competência/fatura dos dois cartões; não há sessão da conta real disponível nesta rodada.
