/** Contratos tipados da camada comercial usados pelos componentes React. */

export interface ClienteResumo {
  nome: string;
  documento: string;
  fantasia: string;
  cidade: string;
  uf: string;
  vendedor: string;
}

/** Fotografia somente leitura do orçamento, publicada pelo motor homologado a cada renderResumo(). */
export interface ResumoComercial {
  itensSolicitacao: number;
  itensOrcamento: number;
  quantidadeTotal: number;
  totalLista: number;
  totalNegociado: number;
  desconto: number;
  /** Margem negociada S2.2 ponderada pelo total de cada item; null quando nenhum item tem motor válido. */
  margemPercentual: number | null;
  cliente: ClienteResumo | null;
  pagamento: string | null;
  filial: string;
  podeFinalizar: boolean;
}

export const resumoInicial: ResumoComercial = {
  itensSolicitacao: 0,
  itensOrcamento: 0,
  quantidadeTotal: 0,
  totalLista: 0,
  totalNegociado: 0,
  desconto: 0,
  margemPercentual: null,
  cliente: null,
  pagamento: null,
  filial: '01',
  podeFinalizar: false
};

/** Linha retornada por GET /api/produtos/pesquisar/texto (consulta somente leitura). */
export interface ProdutoCatalogo {
  CodProduto_ID: number;
  CodFabricante_ID: string;
  DescricaoProduto: string;
  NomeFabricante: string;
  RefFabricante: string | null;
}
