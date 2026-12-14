import { useCallback, useEffect, useRef, useState } from 'react';
import { BuscaCatalogo } from '../components/comercial/BuscaCatalogo';
import { CabecalhoOrcamento } from '../components/comercial/CabecalhoOrcamento';
import { EntradaSolicitacao } from '../components/comercial/EntradaSolicitacao';
import { ResumoOrcamento } from '../components/comercial/ResumoOrcamento';
import { BarraSuperior } from '../components/layout/BarraSuperior';
import { useResumoComercial } from '../hooks/useResumoComercial';
import { conteudoSolicitacao } from '../legacy/conteudoSolicitacao';
import { initSolicitacao } from '../legacy/solicitacao';
import '../styles/solicitacao.css';
import '../styles/tela-comercial.css';

/**
 * Tela comercial. Topo, contexto (cliente/filial/pagamento), busca, entrada e
 * resumo são componentes React; as seções 2–6 continuam no motor homologado
 * (IDs e manipuladores preservados). Nenhuma regra de preço, alçada ou gravação
 * SQL é modificada aqui.
 */
export function SolicitacaoPage() {
  const resumo = useResumoComercial();
  const [aviso, setAviso] = useState<string | null>(null);
  const timer = useRef<number>();

  useEffect(() => {
    document.title = 'Vanguard · Tela Comercial';
    initSolicitacao();
  }, []);

  const avisar = useCallback((texto: string) => {
    setAviso(texto);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setAviso(null), 4000);
  }, []);

  return (
    <div className="tc-app">
      <BarraSuperior />
      <main className="wrap tc-main">
        <CabecalhoOrcamento resumo={resumo} aoAvisar={avisar} />
        <BuscaCatalogo />
        <EntradaSolicitacao />
        <div id="resultado" style={{ display: 'none' }} dangerouslySetInnerHTML={{ __html: conteudoSolicitacao }} />
      </main>
      <ResumoOrcamento resumo={resumo} />
      {aviso && <div className="tc-toast" role="status">{aviso}</div>}
    </div>
  );
}
