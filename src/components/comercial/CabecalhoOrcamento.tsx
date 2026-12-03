import { useEffect, useRef } from 'react';
import { chamarLegado } from '../../legacy/ponteComercial';
import type { ResumoComercial } from '../../types/comercial';
import { focarElemento } from '../../utils/formatacao';
import { Icone } from '../layout/Icone';

interface Props {
  resumo: ResumoComercial;
  aoAvisar: (texto: string) => void;
}

const avisoSemAnalise = 'Interprete a solicitação primeiro; depois a busca de cliente e pagamento ficam disponíveis.';

/**
 * Cartões de contexto do orçamento: cliente, filial e pagamento.
 * O campo #filial mora aqui agora, mas mantém o ID e o mesmo gatilho
 * (alterarFilialOrcamento no evento change) usados pelo motor homologado.
 */
export function CabecalhoOrcamento({ resumo, aoAvisar }: Props) {
  const filialRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const input = filialRef.current;
    if (!input) return;
    const aoMudar = () => void chamarLegado('alterarFilialOrcamento', input.value);
    input.addEventListener('change', aoMudar);
    return () => input.removeEventListener('change', aoMudar);
  }, []);

  const irPara = (id: string) => {
    if (!focarElemento(id)) aoAvisar(avisoSemAnalise);
  };

  const { cliente } = resumo;

  return (
    <section className="tc-contexto" aria-label="Contexto do orçamento">
      <div className="tc-card tc-card-cliente">
        <div className="tc-card-icone"><Icone nome="cliente" /></div>
        <div className="tc-card-corpo">
          <div className="tc-card-rotulo">Cliente</div>
          {cliente ? (
            <>
              <div className="tc-card-titulo" title={cliente.nome}>{cliente.nome}</div>
              <div className="tc-card-sub">
                {[cliente.documento, cliente.cidade && `${cliente.cidade}${cliente.uf ? '/' + cliente.uf : ''}`, cliente.vendedor && `Vend. ${cliente.vendedor}`].filter(Boolean).join(' · ')}
              </div>
            </>
          ) : (
            <>
              <div className="tc-card-titulo tc-vazio">Nenhum cliente selecionado</div>
              <div className="tc-card-sub">Pesquisa por CNPJ/CPF, razão social ou fantasia</div>
            </>
          )}
        </div>
        <button type="button" className="tc-btn tc-btn-ghost" onClick={() => irPara('clienteBusca')}>
          {cliente ? 'Trocar' : 'Buscar cliente'}
        </button>
      </div>

      <div className="tc-card tc-card-filial">
        <div className="tc-card-icone"><Icone nome="filial" /></div>
        <div className="tc-card-corpo">
          <label className="tc-card-rotulo" htmlFor="filial">Filial do orçamento</label>
          <input id="filial" ref={filialRef} className="tc-filial-input" defaultValue="01" maxLength={2} inputMode="numeric" autoComplete="off" />
          <div className="tc-card-sub">Define preço e motor comercial</div>
        </div>
      </div>

      <div className="tc-card tc-card-pagamento">
        <div className="tc-card-icone"><Icone nome="pagamento" /></div>
        <div className="tc-card-corpo">
          <div className="tc-card-rotulo">Pagamento</div>
          <div className={`tc-card-titulo ${resumo.pagamento ? '' : 'tc-vazio'}`} title={resumo.pagamento ?? undefined}>
            {resumo.pagamento ?? 'Não definido'}
          </div>
          <div className="tc-card-sub">Condição e forma vinculadas no Deak</div>
        </div>
        <button type="button" className="tc-btn tc-btn-ghost" onClick={() => irPara('condPagto')}>
          Definir
        </button>
      </div>
    </section>
  );
}
