import { lazy, Suspense } from 'react';

// Carregamento por rota: cada página traz só o próprio CSS/legado.
const SolicitacaoPage = lazy(() => import('./pages/SolicitacaoPage').then((m) => ({ default: m.SolicitacaoPage })));
const HomologacaoPage = lazy(() => import('./pages/HomologacaoPage').then((m) => ({ default: m.HomologacaoPage })));

export function App() {
  const rota = window.location.pathname.replace(/\/+$/, '') || '/';
  return <Suspense fallback={null}>{rota === '/solicitacao' ? <SolicitacaoPage /> : <HomologacaoPage />}</Suspense>;
}
