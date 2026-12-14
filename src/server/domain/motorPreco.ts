// Motor de preço S2.1 e regras de quantidade por apresentação (funções puras).
// @ts-nocheck

// ===== S2.1 · Motor de preço em homologação =====
// Inferido e validado contra logs reais do Deak para cenários sem partilha:
// cargaBase = 1 - margemBase - (custoBase / precoBase)
// precoFinal = custoBase / (1 - margemAlvo - cargaBase - custoFinanceiro)
// custoApurado = precoFinal * (1 - margemAlvo)
//
// IMPORTANTE: isto ainda NÃO substitui toda a LPRECODEVENDAFINAL do Deak.
// NOper, tributação, fora do estado, partilha, ST, IPI, comissão, descontos e
// outros componentes serão homologados nos próximos passos.
export function arred6(v) {
  return Number(Number(v || 0).toFixed(6));
}

export function calcularMotorPrecoS21(base, custoFinanc = 0, margemAlvo = null) {
  if (!base) return { valido: false, motivo: 'Preço/custo base não localizado.' };
  const precoBase = Number(base.PrecoBaseConsulta || 0);
  const custoBase = Number(base.PrecoCusto || 0);
  const margemBase = Number(base.MargemBaseConsulta || 0);
  const margem = margemAlvo === null || margemAlvo === undefined || margemAlvo === ''
    ? margemBase
    : Number(margemAlvo);
  const financeiro = Number(custoFinanc || 0);

  if (!(precoBase > 0)) return { valido: false, motivo: 'Preço base da lista é zero.' };
  if (!(custoBase > 0)) return { valido: false, motivo: 'Custo base é zero.' };
  if (!Number.isFinite(margem) || margem < 0 || margem >= 100) return { valido: false, motivo: 'Margem inválida.' };

  const cargaBaseBruta = 1 - (margemBase / 100) - (custoBase / precoBase);
  // Nos casos ouro analisados do Deak, a carga estrutural converge para 9,38%.
  // Normalizamos a carga inferida para 2 casas percentuais antes do cálculo,
  // reproduzindo os resultados observados a 6 casas nos casos homologados.
  const cargaBasePercentual = Number((cargaBaseBruta * 100).toFixed(2));
  const cargaBaseDecimal = cargaBasePercentual / 100;
  const denominador = 1 - (margem / 100) - cargaBaseDecimal - (financeiro / 100);
  if (!(denominador > 0)) return { valido: false, motivo: 'Combinação de margem/cargas não permite calcular preço positivo.' };

  const precoVendaFinal = custoBase / denominador;
  const precoCustoApurado = precoVendaFinal * (1 - margem / 100);

  return {
    valido: true,
    lista: String(base.LPrecoConsulta || 'LP1').trim() || 'LP1',
    precoBase: arred6(precoBase),
    custoBase: arred6(custoBase),
    margemBase: arred6(margemBase),
    margemAlvo: arred6(margem),
    custoFinanc: arred6(financeiro),
    cargaBasePercentual: arred6(cargaBasePercentual),
    precoVendaFinal: arred6(precoVendaFinal),
    precoCustoApurado: arred6(precoCustoApurado),
    escopo: 'S2.1_SEM_PARTILHA',
  };
}




export function quantidadeDeakPorApresentacao(apresentacao, quantidadeComercial) {
  const q = Number(quantidadeComercial || 0);
  if (!(q > 0)) return 0;
  // S2.1.3.3: a quantidade confirmada pelo vendedor já está na unidade base do Deak.
  // ROLO_FIXO: o frontend sugere ex. 8 un. x 100 = 800 MT, mas o vendedor confirma MT.
  // CARRETEL_CORTE / BOBINA_CORTE / METRO: metragem direta.
  // BLISTER_UNIDADE / UNIDADE: quantidade direta na unidade cadastrada (ex.: PC).
  return arred6(q);
}

export function quantidadeRespeitaMultiplo(qtd, multiplo, tolerancia = 0.000001) {
  const q = Number(qtd || 0);
  const m = Number(multiplo || 0);
  if (!(q > 0) || !(m > 0)) return false;
  const razao = q / m;
  return Math.abs(razao - Math.round(razao)) <= tolerancia;
}
