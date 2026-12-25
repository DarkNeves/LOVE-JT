# PWA, boot, cache e atualização

[Índice](../index.md) · [Deployment](../deployment.md) · [Notificações](notifications.md)

## Arquivos que controlam o contrato

- [`vite.config.ts`](../../web/vite.config.ts): manifest, Workbox, buildId e assets de versão.
- [`config/appVersion.ts`](../../web/src/config/appVersion.ts): versão/build compilados e consulta pública.
- [`services/pwaUpdate.ts`](../../web/src/services/pwaUpdate.ts): registro, worker alvo, ativação e reload.
- [`PwaUpdateProvider`](../../web/src/features/pwa/PwaUpdateProvider.tsx): aviso/overlay/readiness da Home.
- [`main.tsx`](../../web/src/main.tsx): entrada e cleanup de desenvolvimento.
- `PwaInstallProvider`, `BootstrapScreen`, `LoveLoadingExperience`, `BootPresentationContext` e `AppRouter`: instalação/boot/wake.
- [`push-sw.js`](../../web/public/push-sw.js), [`_headers`](../../web/public/_headers), [`_redirects`](../../web/public/_redirects): push e contratos de host.

## Identidade de versão e registro

Versão pública vem de `web/package.json` (`0.8.0` na base auditada). BuildId vem primeiro de `CF_PAGES_COMMIT_SHA` válido, depois `git rev-parse HEAD`, ou `development`. São identidades diferentes: não aumente a versão do pacote só para descobrir qual commit está servido.

O build emite `version.json` e `sw-build-<buildId>.js`. O segundo registra resposta a `GET_APP_BUILD_ID` dentro do worker exato. Workbox importa esse arquivo e `push-sw.js`; metadado do worker não deve ser inferido pela versão que o servidor está servindo agora.

`VitePWA` usa prompt, `injectRegister:false`, `skipWaiting:false`, `clientsClaim:true` e SW desativado no dev. `registerPwaOnce` faz o registro explícito de `sw.js`, `updateViaCache:'none'`, por promise compartilhada.

## Consulta e UX de atualização

`fetchPublishedAppBuildOnce` tem uma promise por documento, inclusive falhas/StrictMode; usa cache no-store, parâmetro de atualização, timeout de cinco segundos e valida o manifesto. Workbox usa NetworkOnly para `version.json`, excluído do precache com os arquivos `sw-build-*`.

O provider resolve o snapshot na montagem de produção. Não há polling contínuo ou anúncio a cada instalação em background. **“Buscar atualização” reutiliza o contrato de consulta única**, sem novo fetch de manifesto por clique. Não documentar como verificação permanente em cada foco do app.

O aviso aparece quando há um build pendente e a Home está pronta ou a tela de pareamento está aberta. Isso permite atualizar uma versão que encaminhou o usuário para o pareamento antes de conseguir abrir a Home. “Depois” dispensa o aviso durante a vida do documento; não é preferência persistida definitiva. “Atualizar agora” abre overlay com controle de foco e impede submissões paralelas.

A tela de encerramento deixa os controles de atualização fora da experiência de quem não tem autorização. O mesmo Service Worker continua registrado e a conta liberada mantém o fluxo de sessão, atualização e instalação.

Uma versão instalada anterior a esse ajuste ainda segue a política antiga de aviso. Para liberar o worker em espera nessa versão, feche o aplicativo e as abas do Love JT e abra novamente. O fluxo usa a mesma instalação e mantém a sessão e os dados.

## Ativar e recarregar com segurança

O serviço registra/atualiza o worker e espera um worker cujo buildId corresponda ao alvo, via MessageChannel. Escuta instalação/controllerchange, envia `SKIP_WAITING` quando cabível e aguarda worker ativo controlando o documento antes do reload.

Existem guards de operação/reload único, chave de sessionStorage por build pretendido e timeout de 25 segundos, além de timeout de mensagem. Falha libera o estado de aplicação e mostra feedback, em vez de forçar reload em loop. Listeners, ports e timeouts são limpos.

Não elimine essas proteções em favor de `location.reload()` direto, não ative um worker diferente do build pretendido e não substitua o worker inteiro para acrescentar push.

## Cache, offline e privacidade

Precache cobre shell/assets estáticos do build. Não há runtime cache persistente de fotos privadas Cloudinary ou respostas da API, nem fila/background sync de mutações. Cache de sessão e stores em memória não equivalem a persistência offline de negócio. Sem rede, o shell pode estar disponível e a UI sinaliza conexão; salvar continua dependendo da API.

Em desenvolvimento, `main.tsx` remove registrations e caches Workbox/vite-pwa e pode recarregar uma vez para liberar controle antigo. Esse caminho é condicionado a DEV e não deve migrar para produção.

## Reabrir, retomar e persistir — rodada local

Retomar o mesmo documento preserva abas/stores e agora usa frescor do cache de sessão para Home, Memórias, Agenda, perfis e metas; foco/visibilidade/reconexão fazem reconciliação quando necessária. Bootstrap mantém verificação de perfil/membership, reúne chamadas simultâneas e paraleliza perfil/sala no caminho sem limpeza pendente. Overlay/readiness da Home e fluxo de atualização continuam intactos.

Fechar completamente a PWA ou recarregar perde os caches de negócio em memória. O shell estático Workbox e as preferências de aparência já persistem; essa política foi mantida. Não foi criado IndexedDB, cache persistente de dados privados, fotos em resolução total, tickets de download ou fila de escritas offline. Falha/evicção de storage continua com os fallbacks existentes para tema; cache de dados novo não depende de storage. Offline pode preservar conteúdo já montado/autorizado com aviso de rede, mas uma inicialização fria não libera dados privados sem bootstrap remoto. [Inventário, justificativa e testes pendentes](../love-jt-cache-performance-and-card-sheet.md).

## Instalação, ícones e dispositivos

Manifest define nome, pt-BR, standalone, orientação e ícones de `public/icons`. O [README dos ícones](../../web/public/icons/README.md) aponta a origem atual em `src/img/LOGO-512x512.png`; não reutilize a antiga afirmação de que é obrigatório gerar tudo a partir do frontend legado. Arquivos PNG usam Git LFS no repositório; após clone, a disponibilidade dos binários precisa ser conferida se houver pointers.

Instalação depende de HTTPS, navegador, manifest e SW válidos. Código de detecção/instrução iOS não prova um app nativo publicado. Não há Capacitor configurado neste checkout; APNs/FCM são decisões futuras, não substitutos já implementados do Web Push.

## Boot e validação

Home é preparada sob o overlay de boot; readiness também controla aviso de atualização. Não pedir permissão de notificação nesse período nem encerrar boot por um timer desconectado do estado real.

Checks existentes incluem `web/scripts/pwa-build-checks.cjs` e checks de loading/gestos; leia dependências/efeitos antes de execução autorizada. Confirme manualmente offline, worker antigo/novo, erro de manifesto, “Depois”, ativação, reload único, push/clique e retorno à Home. Nenhum servidor, build, navegador ou teste foi iniciado nesta tarefa documental.
