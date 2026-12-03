import { chamarLegado } from '../../legacy/ponteComercial';
import type { ResumoComercial } from '../../types/comercial';
import { formatarMoeda, formatarNumero, formatarPercentual } from '../../utils/formatacao';
import { Icone } from '../layout/Icone';
import { CartaoIndicador } from './CartaoIndicador';

interface Props {
  resumo: ResumoComercial;
}

/** O que ainda falta para liberar a finalização (mesma regra do botão homologado #btnCriar). */
function pendencias(r: ResumoComercial) {
  const faltas: string[] = [];
  if (!r.itensOrcamento) faltas.push('itens');
  if (!r.cliente) faltas.push('cliente');
  if (!r.pagamento) faltas.push('pagamento');
  return faltas;
}

/**
 * Barra de resumo fixa no rodapé. "Finalizar" aciona o mesmo
 * criarOrcamentoTeste() do botão homologado (grava somente no TESTE).
 */
export function ResumoOrcamento({ resumo }: Props) {
  const faltas = pendencias(resumo);

  const finalizar = async () => {
    await chamarLegado('criarOrcamentoTeste');
    document.getElementById('created')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  };

  return (
    <footer className="tc-resumo" aria-label="Resumo do orçamento">
      <div className="tc-resumo-inner">
        <div className="tc-resumo-kpis">
          <CartaoIndicador
            rotulo="Total do orçamento"
            valor={formatarMoeda(resumo.totalNegociado)}
            detalhe={resumo.desconto > 0.004 ? `Desconto ${formatarMoeda(resumo.desconto)}` : `Lista ${formatarMoeda(resumo.totalLista)}`}
            destaque="positivo"
          />
          <CartaoIndicador
            rotulo="Margem comercial"
            valor={formatarPercentual(resumo.margemPercentual)}
            detalhe={resumo.margemPercentual === null ? 'Aguardando motor de preço' : 'Ponderada pelos itens'}
          />
          <CartaoIndicador
            rotulo="Quantidade de itens"
            valor={formatarNumero(resumo.itensOrcamento)}
            detalhe={`de ${formatarNumero(resumo.itensSolicitacao)} linha(s) da solicitação`}
          />
          <CartaoIndicador rotulo="Comissão estimada" valor="—" detalhe="Regra de comissão ainda não integrada" />
        </div>
        <div className="tc-resumo-acoes">
          <button type="button" className="tc-btn tc-btn-secundario" disabled title="Rascunho será liberado em uma próxima etapa">
            <Icone nome="salvar" tamanho={16} /> Salvar rascunho
          </button>
          <button
            type="button"
            className="tc-btn tc-btn-primario tc-btn-lg"
            onClick={finalizar}
            disabled={!resumo.podeFinalizar}
            title={resumo.podeFinalizar ? 'Cria o orçamento no ambiente TESTE' : `Falta: ${faltas.join(', ')}`}
          >
            <Icone nome="check" tamanho={16} /> Finalizar orçamento
          </button>
          {!resumo.podeFinalizar && faltas.length > 0 && <div className="tc-resumo-falta">Falta: {faltas.join(', ')}</div>}
        </div>
      </div>
    </footer>
  );
}
