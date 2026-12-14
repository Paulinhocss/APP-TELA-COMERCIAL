import type { ReactNode } from 'react';

interface Props {
  rotulo: string;
  valor: ReactNode;
  detalhe?: ReactNode;
  destaque?: 'positivo' | 'neutro';
}

/** Cartão de indicador do resumo do orçamento. */
export function CartaoIndicador({ rotulo, valor, detalhe, destaque = 'neutro' }: Props) {
  return (
    <div className={`tc-kpi ${destaque === 'positivo' ? 'tc-kpi-positivo' : ''}`}>
      <div className="tc-kpi-rotulo">{rotulo}</div>
      <div className="tc-kpi-valor">{valor}</div>
      {detalhe ? <div className="tc-kpi-detalhe">{detalhe}</div> : null}
    </div>
  );
}
