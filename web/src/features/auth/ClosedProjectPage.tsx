import { Brand } from '../../components/common/Brand';
import './closedProject.css';

export function ClosedProjectPage() {
  return (
    <main className="closed-project" aria-labelledby="closed-project-heading">
      <div className="closed-project__message">
        <Brand />
        <span className="closed-project__mark" aria-hidden="true">😔</span>
        <h1 id="closed-project-heading">Este projeto<br /> foi encerrado</h1>
        <p>Obrigado por fazer parte dele enquanto esteve no ar.</p>
      </div>
    </main>
  );
}
