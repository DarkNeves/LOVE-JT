# Etapa 10 — auditoria de release

Data: 02/10/2026. Escopo: aplicativo web Love JT, preservando o estado das etapas anteriores e o visual aprovado. Validação estática e eventos simulados; nenhum servidor, navegador, emulador ou dispositivo foi iniciado.

1. **Auditoria inicial — principais problemas encontrados**
   - BottomSheet não continha Tab/Shift+Tab, não incluía textarea/select no foco inicial e restaurava scroll independentemente de outras camadas.
   - Modais reutilizavam IDs e tinham controles do formulário acessíveis por teclado por trás do seletor local de data/hora.
   - Feed removia explicitamente o foco do botão da galeria; camadas de rota não restauravam o foco do lançador nem tratavam Escape. Timer e animationend podiam concluir o mesmo fechamento mais de uma vez.
   - Filtros, tabs e radios tinham lacunas de navegação por teclado; dias de recorrência eram anunciados apenas por uma letra; o upload do avatar não tinha nome no próprio input.
   - Timers de feedback “copiado” e frames isolados de foco não tinham cleanup adequado.
   - Foco em inputs tinha contraste fraco. Textos suaves e placeholders claros ficavam abaixo de 4,5:1 em superfícies comuns. Nomes sem espaços e títulos longos podiam ultrapassar containers; o sheet do parceiro cortava conteúdo longo.
   - Registro automático da PWA e atualização manual tinham responsáveis diferentes pelo reload. Esperas de worker deixavam timers ativos mesmo após terminar; prompts podiam ser repetidos para o mesmo worker. A consulta de versão já usava no-store, mas faltava uma regra explícita no SW.
   - Logs de compartilhamento imprimiam erros completos; mensagens HTTP 5xx podiam aparecer diretamente na interface.

2. **Arquivos alterados nesta etapa**
   Arquivos relativos ao diretório `web/`; esta lista exclui alterações preexistentes/concomitantes de outras etapas:
   - `src/components/common/BottomSheet.tsx`
   - `src/components/common/Modal.tsx`
   - `src/components/common/LoveColorPicker.tsx`
   - `src/components/common/useDialogFocus.ts` — novo
   - `src/components/modals/PhotoViewer.tsx`
   - `src/components/navigation/BottomNavigation.tsx`
   - `src/layouts/AppShell.tsx`
   - `src/router/AppRouter.tsx`
   - `src/features/agenda/AgendaShell.tsx`
   - `src/features/agenda/AgendaTimelineViews.tsx`
   - `src/features/agenda/CalendarMonth.tsx`
   - `src/features/agenda/EventComposerModal.tsx`
   - `src/features/agenda/EventDateTimePicker.tsx`
   - `src/features/auth/PairingPage.tsx`
   - `src/features/home/HomePage.tsx`
   - `src/features/memories/MemoriesPage.tsx`
   - `src/features/memories/MemoryShareStudio.tsx`
   - `src/features/memories/memoryShareArtwork.ts`
   - `src/features/profile/UserProfilePage.tsx`
   - `src/features/profile/ProfileFeedPage.tsx`
   - `src/features/profile/ProfilePage.tsx`
   - `src/features/profile/AvatarZoomSheet.tsx`
   - `src/features/profile/CoverAdjustSheet.tsx`
   - `src/features/pwa/PwaUpdateProvider.tsx`
   - `src/services/pwaUpdate.ts`
   - `src/services/http.ts`
   - `src/styles/global.css`
   - `src/styles/components.css`
   - `src/styles/pages.css`
   - `src/styles/tokens.css`
   - `src/utils/radioKeyboard.ts` — novo
   - `vite.config.ts`
   - `scripts/stage10-checks.cjs` — novo
   - `STAGE10_RELEASE_AUDIT.md` — novo

3. **Correções de acessibilidade**
   Nomes completos nos dias da recorrência, unidades e seleção no picker de hora/minuto, labels nas memórias da Home mesmo sem legenda e no input do avatar; regiões de timeline acessíveis e loaders do feed com role=status. IDs únicos nos modais. Saturação/brilho deixou de declarar role=application; os campos RGB existentes continuam disponíveis por teclado.

4. **Correções de foco/teclado**
   Tabs da Agenda e radios de aparência/layout/cor recebem setas e Home/End, com entrada por Tab coerente. Filtro recebe foco na opção selecionada, fecha com Escape, perde foco ou clique externo e devolve foco ao trigger. Avatar: +/- para zoom, setas para pan e zero para reset. Capa: setas para posição; slider existente para zoom. O skip link tem destino focável. Navbar aparece ao receber foco.

5. **Reduced motion**
   Mantidas as regras existentes para Perfil, Home, Agenda, sheets, carrosséis e elastic scroll Android. A rolagem ao recado passa a ser instantânea quando solicitada; swipe mensal não mantém uma entrada animada pendente quando reduced motion está ativo. Elementos essenciais continuam visíveis nas regras CSS revisadas.

6. **Responsividade/safe-area**
   Inspecionadas regras em 320, 340, 360, 375, 390 e 430 px, com cálculo conservador de espaço para as sete colunas do mês. Nomes/bios/taglines longos podem quebrar; avatar e fechar não encolhem; footer de modal pode quebrar linha; sheet do parceiro permite scroll. Insets existentes de navbar, Perfil, feed, configurações, viewers e sheets foram preservados. Corrigida referência a token inexistente no handle da capa. Contraste de textos suaves/placeholders claros foi reforçado; foco usa contorno de 2 px, incluindo cor clara nos viewers escuros. Não houve teste visual em dispositivo.

7. **Performance**
   Cache de sessão, deduplicação de consultas e limites foram preservados. Home continua com até quatro memórias; Agenda com consultas de até 300 eventos e 100 memórias por período, apresentando até três previews de memória; galeria do Perfil tem limite de 60 fotos e feed pagina em blocos de 10. Nenhuma biblioteca foi adicionada ou processamento de imagem alterado. Sem memoização disseminada. O build alerta para o bundle principal acima de 500 kB; fracionamento amplo foi deixado para revisão própria.

8. **Effects/listeners/timers corrigidos**
   Cleanup dos dois timers de copiar código; eliminação dos frames avulsos de foco no feed e seletor de recorrência; gestão compartilhada dos listeners de foco/teclado e scroll lock; listener de resize do PhotoViewer deixa de reinstalar por mudança de onClose. Registro de SW remove listeners no cleanup; espera de worker observa instalação já em curso, limpa timer ao resolver e remove listeners; espera de ativação cancela timeout depois de controllerchange.

9. **Agenda**
   Mês mantém swipe/setas/seleção/pontos/especiais/memórias; semana posiciona a hora atual uma vez por semana e permite scroll livre; dia mantém a posição inicial perto da hora atual sem bloquear 00:00. Timeline agora pode receber foco para scroll por teclado. Recorrência continua bounded: mês até 2.000 ocorrências, semana 1.200 e dia 400; lista mantém semana corrente e no máximo uma ocorrência posterior por série. Hoje continua excluído do resumo posterior da lista. Filtros e regras atuais de especiais/metas preservados. Hooks de lembretes não foram modificados.

10. **Home**
    Nossa história, resumo inteligente, carrosséis e estados loading/empty/error revisados. Seleção do carrossel, animações e scroll não entram nas dependências de consulta. Consultas existentes de disponibilidade da Etapa 6 foram preservadas. Previews de memória possuem nomes acessíveis; scroll ao recado respeita reduced motion.

11. **Perfil**
    Galeria continua abrindo o feed como página sobre o Perfil montado. Entrada de baixo para cima e saída para baixo preservadas. Foco do lançador é mantido e restaurado quando conectado; Escape fecha a camada adequada e conclusão de fechamento é idempotente. Ausência de parceiro mantém fallback existente. Avatar/capa recebem alternativas de teclado sem mudanças de crop/upload.

12. **BottomSheets/modais**
    Gestão compartilhada considera a ordem visual de z-index, evita Escape em múltiplas camadas e mantém scroll bloqueado até a última camada liberar o lock. Tab/Shift+Tab incluem textarea/select e ignoram controles ocultos, disabled ou inert. Diálogo sem controles recebe foco no próprio painel. Seletor local de data/hora torna o formulário ao fundo inert; Escape fecha primeiro o seletor. Backdrop e presets visuais mantidos; nenhum gesto novo de fechamento foi introduzido.

13. **Imagens**
    Transformações Cloudinary, compressão, crop, decoding/preloads específicos do iPhone e lógica do visualizador foram preservados. PhotoViewer recebeu somente gestão de foco/teclado e cleanup do listener de resize. Carregamento lazy/eager existente foi auditado, sem mudanças globais.

14. **PWA/versionamento**
    `web/package.json` continua a fonte da versão 0.8.0; o build emite version.json coerente. Manifest, ícones e push-sw.js existentes foram verificados. Registro nativo com updateViaCache=none evita responsável adicional pelo reload; atualização manual e “Atualizar agora” compartilham uma operação com reload único. Mesmo waiting worker não repete o aviso depois de “Depois”. version.json fica fora do precache e usa NetworkOnly, além da consulta no-store com query única já existente. Prompt e ausência de versão no Perfil preservados. Push worker não foi alterado.

15. **Segurança/logs**
    Produção não imprime objetos de erro/stack nas falhas de compartilhamento; mantém somente contexto genérico/etapa. Detalhes de desenvolvimento foram preservados. Erros HTTP 5xx têm mensagem pública genérica em produção, inclusive exportação de imagem; erros de validação 4xx mantêm mensagens existentes. Nenhum token, payload privado ou valor de ambiente foi registrado na auditoria. Auth, privacidade, RLS, uploads e logs de backend não foram alterados.

16. **Código morto removido**
    Selectors/handlers de foco duplicados nos diálogos, ref de foco antigo do botão fechar do PhotoViewer, timer auxiliar de espera substituído e blur explícito antes de abrir o feed. Sem reorganização de pastas ou refactor amplo.

17. **Problemas encontrados mas NÃO alterados**
    Bundle principal grande; divisão de rotas exige validação funcional e ficou fora do polimento conservador. Perfil contém revalidação forçada ligada a dados do usuário; mudanças nesse efeito também interagem com uploads e não foram feitas. Memórias mantém o limite atual de 100 registros iniciais e feed próprio paginado. Não foi confirmado o estado aplicado das migrations nem configuração de produção. Campos de cor personalizada podem produzir contrastes que dependem da escolha do usuário; não foi mudada a política desses campos.

18. **Pendências para Etapa 8**
    Validar lembretes, permissões/push, entrega com app fechado, deep links, atualização e cancelamento, recorrência e privacidade em notificações. Código existente de notificações foi preservado; nenhuma ativação ou validação funcional foi executada nesta etapa.

19. **Riscos restantes antes do release**
    Validar em aparelhos reais iPhone/PWA e Android: foco com camadas, teclado virtual, backdrop/scroll lock, safe areas, swipe/pan e transição entre versões do SW; confirmar versão de frontend/backend e migrations já existentes no ambiente pretendido. Verificar configuração HTTPS, CORS e variáveis do ambiente de release. Variáveis obrigatórias constam configuradas localmente, sem leitura/exposição dos valores no relatório. Aplicativo não é declarado 100% pronto para produção enquanto a Etapa 8 estiver pendente.

20. **Backend/banco/migrations**
    Nenhum arquivo de backend, schema, migration, RLS, engine de recorrência, segurança ou Etapa 8 foi alterado por esta execução. Rotas/contratos de perfil e agenda existentes foram comparados estaticamente. Migrations de perfil `202609280001_private_user_profiles.sql` e `202609280002_user_profile_gallery_layout.sql` já existiam no estado inicial; nenhuma migration foi criada/aplicada. TypeScript do backend verificado com noEmit; conexão com banco não realizada.

21. **Deploy realizado ou não**
    Não houve publicação, deploy, instalação de bibliotecas ou migração. Build local é apenas compilação de artefatos.

22. **Verificações estáticas executadas**
    - TypeScript web: `npm run typecheck` (antes e depois das correções).
    - Build de produção: `npm run build`, incluindo PWA/Workbox e assets; sem iniciar aplicação. Necessitou permissão de leitura além do sandbox para esbuild.
    - Backend: `npx tsc --noEmit --pretty false`.
    - `node scripts/stage10-checks.cjs`: eventos simulados de Tab/Shift+Tab, Escape, foco inicial/retorno, camadas sobrepostas/z-index, scroll lock, cleanup de frames/listeners, SW instalado/em instalação, deduplicação de atualização, reload único, timer cleanup, prompt sem repetição, ocultação de erros 5xx, preservação de erros de validação e referências de assets/versão/cache.
    - Parsing estático dos quatro arquivos CSS com PostCSS; cálculos de layout estreito e de contraste; inspeção de imports, rotas, envs, listeners/timers e políticas PWA.
    - `git diff --check`, respeitando alterações preexistentes.
    Essas verificações não substituem testes visuais ou de interação em dispositivos, que foram expressamente excluídos desta etapa.
