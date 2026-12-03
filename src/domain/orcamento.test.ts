import assert from 'node:assert/strict';
import { test } from 'node:test';
import { arredondarMoeda, avaliarAlcada, calcularItem, margemNegociada, multiploOk, validarQuantidade } from './orcamento';

test('calcularItem aplica desconto e arredonda totais em 2 casas', () => {
  const c = calcularItem({ quantidade: 3, precoReferencia: 2.155, descontoPercentual: 10 });
  assert.equal(c.q, 3);
  assert.equal(c.d, 10);
  assert.ok(Math.abs(c.pn - 1.9395) < 1e-9);
  assert.equal(c.totalLista, arredondarMoeda(3 * 2.155));
  assert.equal(c.totalNeg, 5.82);
});

test('calcularItem limita desconto entre 0 e 100', () => {
  assert.equal(calcularItem({ quantidade: 1, precoReferencia: 10, descontoPercentual: 150 }).totalNeg, 0);
  assert.equal(calcularItem({ quantidade: 1, precoReferencia: 10, descontoPercentual: -5 }).totalNeg, 10);
});

test('margemNegociada usa custo, carga e custo financeiro do motor', () => {
  const item = { quantidade: 1, precoReferencia: 100, descontoPercentual: 0, motorPreco: { valido: true, custoBase: 60, cargaBasePercentual: 9.38, custoFinanc: 2 } };
  assert.ok(Math.abs((margemNegociada(item) as number) - 28.62) < 1e-9);
  assert.equal(margemNegociada({ ...item, motorPreco: { ...item.motorPreco, valido: false } }), null);
  assert.equal(margemNegociada({ ...item, precoReferencia: 0 }), null);
});

test('avaliarAlcada usa o maior piso entre Markup e Markup Min', () => {
  const base = { quantidade: 1, precoReferencia: 100, motorPreco: { valido: true, custoBase: 60, cargaBasePercentual: 9.38, custoFinanc: 2, margemBase: 35 } };
  const r = avaliarAlcada({ ...base, alcada: { usuario: 'X', produto: { margemMinima: 25 }, regras: { markup: { flgValor: 'P', valorMax: 10 }, markupMin: { flgValor: 'P', valorMax: 2 } } } });
  assert.ok(r);
  assert.equal(r.piso, 25); // max(35-10, 25-2)
  assert.equal(r.fora, false);
  const semRegra = avaliarAlcada({ ...base, alcada: { usuario: 'X', regras: {} } });
  assert.equal(semRegra?.semRegra, true);
  assert.equal(avaliarAlcada({ ...base, alcada: { usuario: null } }), null);
});

test('multiploOk tolera ruído de ponto flutuante', () => {
  assert.equal(multiploOk(0.3, 0.1), true);
  assert.equal(multiploOk(250, 100), false);
  assert.equal(multiploOk(0, 100), false);
});

test('validarQuantidade respeita mínimo e múltiplo da apresentação', () => {
  const rolo = { tipo: 'ROLO_FIXO', qtMinVenda: 100, qtMinVendaMultiplo: 1, unidadeVenda: 'mt' };
  assert.deepEqual(validarQuantidade(rolo, 50), { ok: false, msg: 'Mínimo 100 MT' });
  assert.deepEqual(validarQuantidade(rolo, 250), { ok: false, msg: 'Múltiplos de 100 MT' });
  assert.deepEqual(validarQuantidade(rolo, 300), { ok: true, msg: '' });
  assert.deepEqual(validarQuantidade({ tipo: 'BOBINA_CORTE' }, 0), { ok: false, msg: 'Informar metragem' });
  assert.deepEqual(validarQuantidade(null, 10), { ok: false, msg: 'Apresentação não localizada' });
});
