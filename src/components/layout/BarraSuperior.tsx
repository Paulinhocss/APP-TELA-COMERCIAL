/** Barra superior fixa da tela comercial. */
export function BarraSuperior() {
  return (
    <header className="tc-topbar">
      <div className="tc-topbar-inner">
        <a className="tc-marca" href="/solicitacao" aria-label="Vanguard · Tela Comercial">
          <span className="tc-marca-logo">VANGUARD</span>
          <span className="tc-marca-sep" aria-hidden="true" />
          <span className="tc-marca-modulo">TELA COMERCIAL</span>
        </a>
        <nav className="tc-topbar-nav" aria-label="Navegação comercial">
          <span className="tc-pill tc-pill-teste" title="Orçamentos são gravados apenas no ambiente TESTE (banco auxiliar)">
            <span className="tc-dot" /> Ambiente TESTE<span className="tc-pill-longo"> · sem gravação no Deak</span>
          </span>
          <a className="tc-link" href="/">Homologação Deak × TESTE</a>
        </nav>
      </div>
    </header>
  );
}
