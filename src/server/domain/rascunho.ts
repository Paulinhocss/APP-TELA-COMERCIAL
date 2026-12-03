// S1.3: utilitários do rascunho de orçamento TESTE (funções puras).
// @ts-nocheck

// ===== S1.3 · Montagem do orçamento TESTE + seleção da filial de estoque =====
export function textoSeguro(v, max = 200) {
  if (v === null || v === undefined) return null;
  const t = String(v).trim();
  return t ? t.slice(0, max) : null;
}

export function calcularItemRascunho(item) {
  const quantidade = Number(item.quantidade || 0);
  const precoReferencia = Number(item.precoReferencia || 0);
  const desconto = Math.max(0, Math.min(100, Number(item.descontoPercentual || 0)));
  const precoNegociado = precoReferencia > 0 ? precoReferencia * (1 - desconto / 100) : 0;
  const totalLista = quantidade * precoReferencia;
  const totalNegociado = quantidade * precoNegociado;
  return {
    quantidade,
    precoReferencia: Number(precoReferencia.toFixed(6)),
    descontoPercentual: Number(desconto.toFixed(6)),
    precoNegociado: Number(precoNegociado.toFixed(6)),
    totalLista: Number(totalLista.toFixed(2)),
    totalNegociado: Number(totalNegociado.toFixed(2)),
  };
}
