import { lazy, Suspense } from 'react';

// Carregamento por rota: cada página traz só o próprio CSS/legado.
const SolicitacaoPage = lazy(() => import('./pages/SolicitacaoPage').then((m) => ({ default: m.SolicitacaoPage })));
const HomologacaoPage = lazy(() => import('./pages/HomologacaoPage').then((m) => ({ default: m.HomologacaoPage })));
const PaginaEstruturaComercial = lazy(() =>
  import('./modulos/comercial/PaginaEstruturaComercial').then((m) => ({ default: m.PaginaEstruturaComercial }))
);

function Pagina({ rota }: { rota: string }) {
  if (rota === '/estrutura') return <PaginaEstruturaComercial />;
  if (rota === '/solicitacao') return <SolicitacaoPage />;
  return <HomologacaoPage />;
}

export function App() {
  const rota = window.location.pathname.replace(/\/+$/, '') || '/';
  return (
    <Suspense fallback={null}>
      <Pagina rota={rota} />
    </Suspense>
  );
}
