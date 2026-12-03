/**
 * Regras puras do orçamento comercial (preço, desconto, margem S2.2, alçada e quantidade).
 * Extraídas sem alteração de comportamento do adaptador homologado src/legacy/solicitacao.ts,
 * que agora chama estas funções. Cobertas por src/domain/orcamento.test.ts.
 */

type Numerico = number | string | null | undefined;

export interface MotorPreco {
  valido?: boolean;
  custoBase?: Numerico;
  cargaBasePercentual?: Numerico;
  custoFinanc?: Numerico;
  margemBase?: Numerico;
}

export interface RegraLimite {
  flgValor?: string | null;
  valorMax?: Numerico;
}

export interface Alcada {
  usuario?: unknown;
  produto?: { margemMinima?: Numerico } | null;
  regras?: { markup?: RegraLimite | null; markupMin?: RegraLimite | null } | null;
}

export interface ItemPrecificavel {
  quantidade?: Numerico;
  precoReferencia?: Numerico;
  descontoPercentual?: Numerico;
  motorPreco?: MotorPreco | null;
  alcada?: Alcada | null;
}

export interface CalculoItem {
  /** quantidade */
  q: number;
  /** preço de referência (lista) */
  p: number;
  /** desconto % limitado a 0–100 */
  d: number;
  /** preço negociado */
  pn: number;
  totalLista: number;
  totalNeg: number;
}

export interface Apresentacao {
  tipo?: string | null;
  qtMinVenda?: Numerico;
  qtMinVendaMultiplo?: Numerico;
  multiploVenda?: Numerico;
  unidadeVenda?: string | null;
  unidadeMedida?: string | null;
}

/** Arredonda para 2 casas (mesma regra da gravação dos itens). */
export const arredondarMoeda = (v: Numerico) => Number(Number(v || 0).toFixed(2));

export function calcularItem(item: ItemPrecificavel): CalculoItem {
  const q = Number(item.quantidade || 0);
  const p = Number(item.precoReferencia || 0);
  const d = Math.max(0, Math.min(100, Number(item.descontoPercentual || 0)));
  const pn = p * (1 - d / 100);
  return { q, p, d, pn, totalLista: arredondarMoeda(q * p), totalNeg: arredondarMoeda(q * pn) };
}

/** Margem negociada S2.2 (%). null quando o motor não é válido ou falta preço/custo. */
export function margemNegociada(item: ItemPrecificavel): number | null {
  const c = calcularItem(item);
  const m = item.motorPreco;
  if (!m?.valido || !(c.pn > 0) || !(Number(m.custoBase) > 0)) return null;
  const margem = (1 - Number(m.cargaBasePercentual || 0) / 100 - Number(m.custoFinanc || 0) / 100 - Number(m.custoBase) / c.pn) * 100;
  return Number.isFinite(margem) ? margem : null;
}

export interface PisoAlcada {
  origem: 'Markup' | 'Markup Min';
  valor: number;
}

export interface AvaliacaoAlcada {
  margem: number;
  base: number;
  prodMin: number;
  piso: number | null;
  fora: boolean;
  semRegra: boolean;
  pisos?: PisoAlcada[];
}

/** Avaliação diagnóstica da alçada S2.2A (não bloqueia). */
export function avaliarAlcada(item: ItemPrecificavel): AvaliacaoAlcada | null {
  const a = item.alcada;
  const m = item.motorPreco;
  const margem = margemNegociada(item);
  if (!a || !a.usuario || margem === null || !m?.valido) return null;
  const base = Number(m.margemBase || 0);
  const prodMin = Number(a.produto?.margemMinima || 0);
  const mark = a.regras?.markup;
  const markMin = a.regras?.markupMin;
  const markP = mark && String(mark.flgValor || '').toUpperCase() === 'P' ? Number(mark.valorMax) : null;
  const markMinP = markMin && String(markMin.flgValor || '').toUpperCase() === 'P' ? Number(markMin.valorMax) : null;
  const pisos: PisoAlcada[] = [];
  if (Number.isFinite(markP)) pisos.push({ origem: 'Markup', valor: base - (markP as number) });
  if (prodMin > 0) {
    const folga = Number.isFinite(markMinP) ? (markMinP as number) : 0;
    pisos.push({ origem: 'Markup Min', valor: prodMin - folga });
  }
  if (!pisos.length) return { margem, base, prodMin, piso: null, fora: false, semRegra: true };
  const piso = Math.max(...pisos.map((x) => x.valor));
  return { margem, base, prodMin, piso, fora: margem + 0.000001 < piso, semRegra: false, pisos };
}

/** Quantidade é múltipla de m (tolerância 1e-6). */
export function multiploOk(q: Numerico, m: Numerico) {
  const qq = Number(q || 0);
  const mm = Number(m || 0);
  if (!(qq > 0) || !(mm > 0)) return false;
  const r = qq / mm;
  return Math.abs(r - Math.round(r)) <= 0.000001;
}

export interface ResultadoQuantidade {
  ok: boolean;
  msg: string;
}

const formatarPadrao = (v: number) => Number(v || 0).toLocaleString('pt-BR', { maximumFractionDigits: 3 });

/** Valida a quantidade comercial contra mínimo e múltiplo da apresentação. */
export function validarQuantidade(
  apresentacao: Apresentacao | null | undefined,
  quantidadeComercial: Numerico,
  formatar: (v: number) => string = formatarPadrao
): ResultadoQuantidade {
  const a = apresentacao;
  const q = Number(quantidadeComercial || 0);
  if (!a) return { ok: false, msg: 'Apresentação não localizada' };
  if (!(q > 0)) {
    const t = String(a.tipo || '').toUpperCase();
    return { ok: false, msg: t === 'BOBINA_CORTE' || t === 'CARRETEL_CORTE' ? 'Informar metragem' : 'Informar quantidade' };
  }
  const min = Number(a.qtMinVenda || 0);
  const flag = Number(a.qtMinVendaMultiplo || 0) === 1;
  const m = Number(a.multiploVenda || min || 0);
  const un = String(a.unidadeVenda || a.unidadeMedida || '').toUpperCase();
  if (min > 0 && q + 0.000001 < min) return { ok: false, msg: `Mínimo ${formatar(min)} ${un}` };
  if (flag && m > 0 && !multiploOk(q, m)) return { ok: false, msg: `Múltiplos de ${formatar(m)} ${un}` };
  return { ok: true, msg: '' };
}
