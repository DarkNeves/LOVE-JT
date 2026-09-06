import { ArrowLeft, HeartCrack } from 'lucide-react';
import { Link } from 'react-router-dom';

import { PageTransition } from '../components/motion/LoveMotion';

export function NotFoundPage() {
  return (
    <PageTransition>
      <main className="center-screen not-found-page">
        <span aria-hidden="true"><HeartCrack /></span>
        <p className="eyebrow">PÁGINA NÃO ENCONTRADA</p>
        <h1>Este caminho não faz parte da história.</h1>
        <p>Volte para o início do Love JT e continue de onde vocês pararam.</p>
        <Link className="button button--primary" to="/app/home"><ArrowLeft size={17} /> Início</Link>
      </main>
    </PageTransition>
  );
}
