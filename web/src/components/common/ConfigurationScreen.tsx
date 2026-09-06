import { Settings2 } from 'lucide-react';

import { Brand } from './Brand';

export function ConfigurationScreen({ missing }: { missing: string[] }) {
  return (
    <main className="center-screen configuration-screen">
      <section className="configuration-card" aria-labelledby="configuration-title">
        <Brand />
        <span className="configuration-card__icon" aria-hidden="true">
          <Settings2 size={24} />
        </span>
        <p className="eyebrow">CONFIGURAÇÃO PENDENTE</p>
        <h1 id="configuration-title">Quase tudo pronto</h1>
        <p>
          O Love JT precisa da conexão com a conta e com o servidor antes de abrir. Adicione as
          variáveis abaixo em <code>.env.local</code> e recarregue a página.
        </p>
        <ul className="configuration-list">
          {missing.map((name) => (
            <li key={name}>{name}</li>
          ))}
        </ul>
      </section>
    </main>
  );
}
