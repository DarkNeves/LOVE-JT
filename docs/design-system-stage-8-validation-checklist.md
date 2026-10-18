# Design System — Stage 8: checklist de validação final

> Atualização do Stage 8 Part 2: recebidos oito resultados **PASS — USER REPORTED**.
> O resumo final está na seção 10 e no [relatório de encerramento](design-system-stage-8-final-report.md).
> As seções 1–9 preservam o roteiro e o estado preparatório da Parte 1; os 55 casos
> continuam sem confirmação individual, sem contrariar os oito resultados resumidos.

Preparado no Stage 8 Part 1, em 17/10/2026. Este documento é um roteiro para
execução manual pelo usuário. Nenhum caso abaixo foi executado pelo Codex.
Não é certificado de encerramento nem autorização de publicação.

## 1. Como preencher

Preencher Resultado com `PASS`, `FAIL` ou `NOT TESTED`. Todos os casos começam
como NOT TESTED. Inspeção de fonte não aprova teste funcional ou visual.
Repetir a linha por ambiente quando necessário; aprovação num desktop não
comprova o mesmo resultado em Android/iOS. Usar dados de teste identificáveis e
anotar valores anteriores quando o caso envolver edição de preferências/perfil.

Para cada execução registrar:

- Responsável, data/hora, branch/revisão ou identificação do snapshot local.
- Origem da aplicação avaliada e ambiente: desenvolvimento ou artefato de build;
  não confundir o bundle instalado com o checkout inspecionado.
- Dispositivo, sistema, navegador/versão, viewport e modo navegador/PWA.
- Tema, acento/fundo, reduced motion, conexão e estado inicial fresco/em cache.
- Evidência por ID: vídeo, captura, saída de comando, console ou nota objetiva.

Se uma condição não estiver disponível, manter NOT TESTED e explicar por quê.
Não criar dados, controles ou modos de diagnóstico no aplicativo para preencher
uma linha. A severidade indicada é a prioridade de triagem se o comportamento
esperado falhar; ajustar à consequência real, sem atribuir causa automaticamente
ao Design System.

| Severidade | Critério de triagem |
| --- | --- |
| Alta | Fluxo essencial indisponível, tela preta, persistência incorreta, destino duplicado ou impossibilidade de operar/fechar por teclado |
| Média | Foco, histórico, scroll, nomes acessíveis ou layout prejudicam o uso sem impedir todo o fluxo |
| Baixa | Divergência cosmética localizada sem prejuízo funcional ou acessível |

## 2. Evidência anterior recebida

| Registro | Evidência disponível | Limite |
| --- | --- | --- |
| H01 | Validação técnica e funcional do Stage 6: **previously reported by user** | Sem logs por comando, versão de artefato ou resultados por ID desta matriz; não é execução nova |
| H02 | Correções de Agenda/Finanças pelo + retestadas com sucesso: **previously reported by user** | Não demonstra todos os cenários de cache, Back/Forward, leitor de tela ou dispositivo |

Evidência anterior detalhada pode ser vinculada ao caso correspondente se cobrir
o mesmo snapshot e cenário. Não repetir uma verificação já comprovada sem motivo;
registrar a referência e sua cobertura. O relato geral não marca todas as linhas PASS.

## 3. Comandos técnicos para o usuário executar

Executar manualmente no PowerShell; este bloco não foi executado pelo Codex:

```powershell
cd C:\Users\israe\Desktop\LOVE-JT

npm --prefix web run typecheck
npm --prefix web run build
git diff --check
git status --short
```

Registrar código de saída e saída completa de cada comando. O build executa
`tsc -b && vite build`; typecheck executa `tsc -b --pretty false`.
Não há script test declarado em web/package.json; não inventar um comando de suite.

| ID | Ação | Esperado | Resultado | Evidência/notas | Severidade se falhar |
| --- | --- | --- | --- | --- | --- |
| T01 | Executar typecheck no snapshot avaliado | Código 0, sem erros TypeScript | NOT TESTED | Anexar saída/código | Alta |
| T02 | Executar build após T01 | Código 0 e build concluído; registrar warnings separadamente | NOT TESTED | Anexar saída/código e identificação do artefato | Alta para falha de build |
| T03 | Executar git diff --check | Sem erros de whitespace | NOT TESTED | Resultado da execução manual; check estático do Codex está no relatório Part 1 | Baixa |
| T04 | Executar git status --short e conferir inventário de entrega | TextField.tsx e alterações necessárias não omitidos; nenhum artefato local incluído sem análise | NOT TESTED | Vincular inventário, sem staging/commit exigido aqui | Alta se faltar fonte necessário |

**Warnings e falhas:** um aviso de bundle grande ou de importação estática/dinâmica
misturada pode coexistir com código 0. Não equivale por si só a falha de compilação
ou regressão nova. Comparar com logs anteriores antes de chamá-lo preexistente;
registrar mudanças de tamanho/comportamento relevantes para triagem. Código não
zero, erro TS, resolução de módulo ausente ou build interrompido são falhas reais.
Não há log novo de build nesta etapa para afirmar quais avisos estão presentes.
Avisos Git de normalização LF/CRLF são distintos dos warnings de build.

## 4. A — Fluxos funcionais

Executar primeiro o caminho normal e depois os casos de borda da seção E.
Quando houver salvar e cancelar, realizar tentativas separadas com dados distintos.

| ID | Ação | Esperado | Resultado | Evidência/notas | Severidade se falhar |
| --- | --- | --- | --- | --- | --- |
| A01 | Abrir Home; navegar pelos cards do relacionamento e retornar | Cards, carrossel e posição mantêm interação/conteúdo anteriores | NOT TESTED | Registrar ambiente e gesto usado | Média |
| A02 | Na Home, abrir previews de memória, Agenda, recado e meta disponíveis; voltar | Destino correto e retorno utilizável; preview não perde mídia/conteúdo | NOT TESTED | Anotar previews disponíveis | Alta se navegação bloqueada |
| A03 | Acionar Atualizar início e aguardar | Texto/spinner/disabled acompanham atualização; conteúdo permanece utilizável ao concluir | NOT TESTED | Vídeo normal/ocupado/concluído | Média |
| A04 | Editar Nome/Bio no perfil; cancelar; reabrir e salvar outra alteração | Cancelar não persiste rascunho; salvar mantém dados e feedback existentes | NOT TESTED | Valores antes/depois | Alta |
| A05 | Settings → Perfil: editar Nome, conferir E-mail, salvar e voltar | Nome aceita edição/validação; E-mail permanece disabled/readOnly; retorno correto | NOT TESTED | Anotar required/limite 80 | Alta |
| A06 | Abrir hub e subpáginas de Settings e voltar | Destinos, conteúdo, ações e controles existentes preservados | NOT TESTED | Não é necessário sair da conta/instalar/atualizar app | Média |
| A07 | Memórias: alternar Todas/Favoritas, abrir galeria, visualizar mídia e voltar à lista | Filtros, imagens, viewer/gestos e retorno corretos; sem perda de seleção inesperada | NOT TESTED | Usar memória existente identificável | Alta se mídia/fluxo indisponível |
| A08 | Editar título/descrição do Recado, salvar, recarregar e conferir | Conteúdo salvo reaparece; limites/validação/erro existentes preservados; sem autosave inventado | NOT TESTED | Título até 120, descrição até 500 | Alta |
| A09 | Abrir Agenda, alternar visões/lista e filtro/data; criar e salvar evento de teste | Evento aparece no período/escopo esperado; listagem e seleção anteriores mantidas | NOT TESTED | Anotar data/hora/fuso/escopo e registro criado | Alta |
| A10 | Abrir Finanças; alternar Meu/Nós/período; abrir Ver todos; criar e salvar gasto de teste | Listas e retorno corretos; valor/data/categoria/forma de pagamento correspondem ao informado | NOT TESTED | Registrar valor e escopo, sem alterar regras financeiras | Alta |
| A11 | Home → + → ação de memória; em tentativas separadas cancelar/fechar e salvar | Destino começa imediatamente sobre menu; sem flash/espera pela saída; retorno/publicação seguem fluxo existente | NOT TESTED | Vídeo da transição e destino de retorno | Alta |
| A12 | Home → + → ação de Agenda; em tentativas separadas cancelar e salvar | Compositor abre sem tela preta; menu é descartado; fechamento retorna à origem | NOT TESTED | H02 é relato anterior, não resultado deste ID | Alta |
| A13 | Home → + → ação de Finanças; em tentativas separadas cancelar e salvar gasto | Compositor permanece aberto na entrada; sem reset prematuro; fechar retorna à origem | NOT TESTED | H02 é relato anterior, não resultado deste ID | Alta |
| A14 | Home → + → ação de Recado; salvar; repetir com rascunho sem salvar e usar Voltar | Página entra sobre menu; salvar preserva conteúdo; Voltar fecha apresentação sem reabrir + | NOT TESTED | Não existe Cancelar separado nem rollback de conteúdo já salvo | Alta |

## 5. B — Componentes do Design System

Usar os consumidores reais. Não é necessária uma página de demonstração nova.

| ID | Ação | Esperado | Resultado | Evidência/notas | Severidade se falhar |
| --- | --- | --- | --- | --- | --- |
| B01 | Digitar e clicar nas labels dos cinco TextField: Nome do perfil, Nome e E-mail de Settings, Frase curta do card e Título do Recado | Label/foco/valor/limites preservados; E-mail permanece sem edição | NOT TESTED | Registrar cada campo; textareas estão em B02 | Média |
| B02 | Editar três TextAreaField: Bio do perfil, Biografia do card e Descrição do Recado | Linhas/limites/resize/cores preservados; contadores de Perfil e contador externo do Recado permanecem em seus lugares | NOT TESTED | Verificar 240/240/500 e digitação sem perda de foco | Média |
| B03 | Conferir os seis headers: Minhas informações, Nosso relacionamento, Informações do casal, Conta, Atualizações, Instalar Love JT | Mesmo h2, texto, ícone, descrição e layout; Conta mantém descrição dinâmica; instalação aparece conforme disponibilidade | NOT TESTED | Registrar ramo de Conta e disponibilidade de instalação; casos indisponíveis ficam NOT TESTED | Média |
| B04 | Operar Buttons primary/secondary/ghost e observar danger em diálogo existente, cancelando antes de ação destrutiva | Texto, tamanho compacto quando aplicável, loading e disabled preservados | NOT TESTED | Não executar logout/exclusão apenas para testar aparência | Média |
| B05 | Operar icon buttons de mês anterior/próximo, voltar e fechar | Nome acessível e hit target mantidos; Enter/Espaço e foco funcionam | NOT TESTED | Listar consumidores verificados | Média |
| B06 | Abrir/fechar um Modal existente; clicar no conteúdo e no backdrop em tentativas separadas | Conteúdo não fecha por clique interno; fechamento segue guarda existente; painel/título/foco corretos | NOT TESTED | Anotar Modal usado e estado busy, se disponível | Alta se não fechar/operar |
| B07 | Abrir BottomSheet existente, rolar conteúdo e fechar | Cabeçalho/corpo/safe area preservados; nenhum gesto de arrastar é presumido se não existe | NOT TESTED | Anotar sheet e viewport | Média |
| B08 | Abrir LoveDatePicker num consumidor; navegar mês/ano, selecionar dia permitido e fechar sem selecionar em outra tentativa | Limites respeitados, seleção emite data civil correta e fecha; fechar sozinho não altera valor | NOT TESTED | Conferir quickNavigation onde existente e virada de mês/ano | Alta se data errada |
| B09 | No Recado ou Perfil, usar LoveColorPicker: preset, personalizada RGB/HEX, Concluir/Fechar | Preview e valor acompanham callbacks existentes; aplicação/salvamento segue consumidor | NOT TESTED | Edição customizada não tem rollback genérico; anotar modo inline/sheet | Média |
| B10 | Abrir mês/filtro sem itens em Agenda/Memórias/Finanças quando disponível | EmptyState ou vazio especializado correto, sem layout quebrado ou ação errada | NOT TESTED | Não excluir conteúdo para produzir vazio | Média |
| B11 | Quando viável, interromper conexão e atualizar; restaurar conexão e usar retry | Erro contextual e tentativa novamente utilizáveis; sem rascunho perdido | NOT TESTED | Cache pode impedir erro visível; nesse caso registrar cobertura ausente | Alta se recuperação bloqueada |
| B12 | Observar entrada sem cache e atualização com cache nos consumidores de skeleton/loading | Skeleton/status adequados, conteúdo final visível; sem loading permanente | NOT TESTED | Registrar quais estados foram efetivamente observados | Alta se loading permanente |

## 6. C — Aparência e dispositivos

| ID | Ação | Esperado | Resultado | Evidência/notas | Severidade se falhar |
| --- | --- | --- | --- | --- | --- |
| C01 | Em tema claro, visitar telas/overlays e campos migrados | Cores, bordas, texto, espaços e hierarquia preservados | NOT TESTED | Capturas com estado/viewport | Média |
| C02 | Em tema escuro, repetir; conferir fundos dark, black e gray disponíveis | Superfícies/texto/overlays mantêm contraste e distinção esperados | NOT TESTED | Registrar cada variante efetivamente vista | Média |
| C03 | Selecionar system e mudar preferência do SO onde disponível | Aparência acompanha resolução do sistema sem quebrar conteúdo/controles | NOT TESTED | SO/navegador; indisponível permanece NOT TESTED | Média |
| C04 | Aplicar um preset e acento/fundo personalizados; abrir Recado e overlays | Acento/fundo e superfícies mantêm contratos; cores próprias do conteúdo preservadas | NOT TESTED | Registrar cores e restaurar preferência se desejado | Média |
| C05 | Conferir largura estreita (~320–360px), móvel usual (~390–430px) e desktop disponíveis | Sem clipping, overflow indevido ou deslocamento novo; valores longos continuam legíveis | NOT TESTED | Registrar dimensões reais, sem exigir dispositivo inexistente | Média |
| C06 | Em móvel, focar inputs/textarea, abrir teclado e usar sheets/seletores | Campo/ações alcançáveis; safe areas e scroll não encobrem conteúdo essencial | NOT TESTED | Android/iOS e teclado usado | Alta se impedir salvar/fechar |
| C07 | Observar abertura/saída e refresh em vídeo, inclusive menu + | Sem flash do fundo, backdrop desaparecendo, frame vazio ou salto novo | NOT TESTED | Marcar timestamp do vídeo em caso de falha | Média; Alta para tela preta persistente |

## 7. D — Acessibilidade

| ID | Ação | Esperado | Resultado | Evidência/notas | Severidade se falhar |
| --- | --- | --- | --- | --- | --- |
| D01 | Navegar com Tab/Shift+Tab e ativar botões/links/grupos existentes por teclado | Ordem utilizável, foco visível, sem controles ocultos acionáveis ou bloqueio indevido | NOT TESTED | Anotar navegador e pontos percorridos | Alta se fluxo inacessível |
| D02 | Inspecionar/escutar nomes de campos e descrições nos oito consumidores | Labels corretas; contador não incorporado indevidamente ao nome; required/disabled corretos | NOT TESTED | Leitor/versão ou árvore acessível; sem leitor registrar limite | Média |
| D03 | Inspecionar/escutar icon-only e ações com ícones decorativos | Nome útil presente; ícone oculto não remove nome ou informação necessária | NOT TESTED | Registrar botões/links concretos | Média |
| D04 | Atualizar Home/Memórias/Agenda e observar busy/disabled; salvar formulário com loading | aria-busy acompanha a flag real do controle e volta ao concluir; sem exigir anúncio universal | NOT TESTED | Agenda não agrega todas as fontes nessa flag | Média |
| D05 | Percorrer headings e estados de erro/loading por leitor ou árvore acessível | h1/h2 e descrições mantidos; sem duplicação nova de heading ou anúncio contínuo indevido | NOT TESTED | Registrar tela/estado e tecnologia usada | Média |
| D06 | Ativar reduced motion e repetir páginas, skeletons e abertura/fechamento de overlays/+ | Movimento reduzido; conteúdo final visível; ações/retorno/callbacks funcionais | NOT TESTED | Registrar preferência antes da abertura | Alta se bloquear fluxo |

## 8. E — Casos de borda e regressões protegidas

| ID | Ação | Esperado | Resultado | Evidência/notas | Severidade se falhar |
| --- | --- | --- | --- | --- | --- |
| E01 | Abrir + e tocar rapidamente várias vezes numa ação, inclusive durante entrada | Um único destino; nenhuma criação/overlay duplicado | NOT TESTED | Repetir nas quatro ações e registrar quais | Alta |
| E02 | Selecionar ação do + e fechar imediatamente durante entrada | Retorno à página original; menu não reaparece; sem lock residual | NOT TESTED | Repetir Agenda/Finanças/Recado/Memória | Alta |
| E03 | Agenda recém-aberta/fresca → + → Agenda; depois visitar Agenda, ir Home e repetir com Agenda em cache | Compositor abre nas duas condições sem tela preta/erro de inscrição | NOT TESTED | Anotar origem/cache e console; não limpar armazenamento pessoal para forçar teste | Alta |
| E04 | Finanças → Home → + → Finanças; repetir a partir da própria aba | Intenção de abertura sobrevive à montagem; cancelar/salvar retorna à origem correta | NOT TESTED | Observar se o sheet fecha sozinho | Alta |
| E05 | No compositor de Agenda abrir data/hora; em Finanças abrir seletor disponível; fechar o superior | Só o seletor superior responde a Escape/Back/backdrop; compositor inferior permanece correto | NOT TESTED | Anotar pilha e ação usada | Alta |
| E06 | Em tentativas separadas usar Escape, botão de fechar e backdrop durante repouso e busy disponível | Guarda de salvamento existente respeitada; sem fechamento múltiplo ou perda de dados | NOT TESTED | Sem exigir bloqueio universal que a base não oferece | Alta |
| E07 | Abrir + → destino, usar Browser/Android Back; depois Forward; repetir fechamento pela UI | Histórico coerente, sem reabrir + indevidamente, saltar página ou destino duplicado | NOT TESTED | Registrar sequência e URLs; Forward pode restaurar destino conforme histórico | Alta |
| E08 | Com sessão ativa, abrir /app/home?quick-create=1 diretamente numa nova aba; escolher uma ação e fechar o destino pela UI | Fallback retorna à Home sem quick-create, sem travessia extra ou página presa | NOT TESTED | Comparar com abertura normal pelo +; registrar URL inicial e ausência de predecessor SPA | Alta |
| E09 | Rolar página, abrir/fechar menu/destino e depois tentar rolar novamente | Página de origem conserva posição esperada e recupera scroll; nenhum lock residual | NOT TESTED | Posição aproximada antes/depois | Média |
| E10 | Focar launcher, abrir/fechar diálogos e destino do + | Foco retorna ao launcher válido/página correta; sem disputa entre traps | NOT TESTED | Sequência Tab e elemento final | Média |
| E11 | Reabrir após fechar e, quando possível, durante saída; repetir várias vezes | Conteúdo, backdrop e ações íntegros; sem portais/handlers/histórico acumulados observáveis | NOT TESTED | Limite conhecido: foco das bases segue isOpen, não fim da presença | Alta se ficar preso |
| E12 | Alterar reduced motion entre aberturas; repetir fechar antes da cobertura e Back | Cleanup/retorno continuam corretos e menu antigo não fica interativo/montado visível | NOT TESTED | Registrar momento da mudança e ação do + | Alta |

## 9. Registro de falha e encerramento futuro

Para cada FAIL acrescentar: ID, ambiente, passos mínimos, esperado/observado,
evidência, severidade real, existência em versão anterior e frequência.
Para NOT TESTED registrar motivo e quem realizará a cobertura restante.
Não chamar automaticamente uma falha preexistente de regressão nova do Stage 8.

A conclusão depende de resultados reais, cobertura declarada e inventário de
entrega completo. Falhas altas confirmadas precisam de triagem/correção antes
do sign-off. Falhas médias e lacunas devem ter decisão explícita do responsável.
Este checklist não autoriza release, staging, commit, push ou deploy.
Stage 8 permanece aberto até o usuário fornecer a verificação final.

## 10. Sign-off final — Stage 8 Part 2

O usuário forneceu explicitamente os oito resultados abaixo. São evidências
válidas relatadas pelo usuário, aceitas para o encerramento do escopo planejado.
Não são testes executados pelo Codex. Data dos testes, dispositivo, navegador,
artefato, logs, capturas e ferramentas assistivas não foram informados;
nenhum desses detalhes foi inferido.

| Categoria validada | Resultado | Base da evidência | Casos relacionados, sem aprovação individual automática | Limite de cobertura |
| --- | --- | --- | --- | --- |
| Compilação | PASS — USER REPORTED | Resultado explícito fornecido pelo usuário | T01–T02 | Não discrimina comandos, códigos de saída ou warnings de cada execução |
| Oito campos compartilhados | PASS — USER REPORTED | Resultado explícito fornecido pelo usuário | A04–A05, A08, B01–B02, D02 | Não confirma individualmente cada limite, estado, contador ou interação |
| Seis SettingsCardHeader | PASS — USER REPORTED | Resultado explícito fornecido pelo usuário | B03 | Não discrimina ramos dinâmicos, disponibilidade de instalação ou ambiente |
| Quatro ações do menu principal + | PASS — USER REPORTED | Resultado explícito fornecido pelo usuário | A11–A14, E01–E04 | Não confirma todas as combinações de origem, cache, repetição e saída antecipada |
| Temas claro e escuro | PASS — USER REPORTED | Resultado explícito fornecido pelo usuário | C01–C02 | Não implica system, todos os fundos escuros, acentos personalizados ou combinações de conteúdo |
| Dispositivo móvel | PASS — USER REPORTED | Resultado explícito fornecido pelo usuário | C05–C06 | Modelo, SO, navegador, dimensões e matriz de teclados/safe areas não informados |
| Modais e histórico de navegação | PASS — USER REPORTED | Resultado explícito fornecido pelo usuário | B06–B07, E05–E11 | Não prova cada nesting, Back/Forward, entrada direta, foco ou scroll em toda plataforma |
| Acessibilidade | PASS — USER REPORTED | Resultado explícito fornecido pelo usuário | D01–D06, B01–B05 | Escopo testado pelo usuário; não é auditoria formal WCAG ou certificação abrangente de tecnologia assistiva |

### Leitura dos estados após o sign-off

| Natureza | Registro correto |
| --- | --- |
| Inspeção estática | Verificações de fonte/Git no relatório final; não equivalem a PASS de runtime |
| Aprovação resumida do usuário | Oito categorias PASS — USER REPORTED acima |
| Caso detalhado sem evidência própria | NOT TESTED na tabela original = não individualmente verificado neste registro; não significa que o usuário necessariamente deixou de testá-lo |
| Não aplicável | Nenhum caso recebeu esse estado sem justificativa de ambiente/consumidor |
| Falha confirmada | Nenhuma falha nova confirmada foi informada ou encontrada no recorte inspecionado |

Nenhuma das 55 linhas originais foi convertida automaticamente em PASS ou
removida. As referências de casos relacionam os temas das verificações;
não afirmam que todos os passos e resultados esperados foram individualmente
executados. Evidências adicionais futuras podem detalhar o registro, sem
reexecutar obrigatoriamente verificações já aprovadas.

A condição de recebimento da verificação final mencionada na seção 9 foi
atendida pelo relato acima. O Design System planejado e seu encerramento
documental estão concluídos **com limitações documentadas**, conforme
`design-system-stage-8-final-report.md`. O checklist continua como matriz de
regressão e cobertura, não como prova de 55 aprovações individuais.
Entrega Git e deployment não foram realizados nem aprovados por este registro.
