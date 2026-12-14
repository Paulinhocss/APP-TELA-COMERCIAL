import assert from 'node:assert/strict';
import { test } from 'node:test';
import { calcularMotorPrecoS21, quantidadeRespeitaMultiplo } from './motorPreco';
import { interpretarSolicitacao } from './solicitacao';

test('interpretarSolicitacao identifica bitola, cor e quantidade por linha', () => {
  const texto = 'Fios\n\n2,5 mm\n\n* Branco — 8 un.\n* Preto — 8 un.\n\n4 mm\n\n* Verde — 2 un.\n\nTotal\n\n* Total geral: 18 unidades';
  const r = interpretarSolicitacao(texto);
  assert.deepEqual(r.resumo, { linhasIdentificadas: 3, quantidadeTotal: 18 });
  assert.deepEqual(
    r.itens.map((i: { categoria: string; bitola: number; cor: string; quantidade: number }) => [i.categoria, i.bitola, i.cor, i.quantidade]),
    [['Fios', 2.5, 'Branco', 8], ['Fios', 2.5, 'Preto', 8], ['Fios', 4, 'Verde', 2]]
  );
});

test('motor S2.1 calcula preço final a partir de custo, margem e carga', () => {
  const base = { PrecoBaseConsulta: 100, PrecoCusto: 55.62, MargemBaseConsulta: 35, LPrecoConsulta: 'LP1' };
  const r = calcularMotorPrecoS21(base, 0);
  assert.equal(r.valido, true);
  assert.equal(r.cargaBasePercentual, 9.38);
  assert.equal(r.precoVendaFinal, 100);
  assert.equal(calcularMotorPrecoS21(null).valido, false);
  assert.equal(calcularMotorPrecoS21({ ...base, PrecoCusto: 0 }).valido, false);
});

test('quantidadeRespeitaMultiplo', () => {
  assert.equal(quantidadeRespeitaMultiplo(300, 100), true);
  assert.equal(quantidadeRespeitaMultiplo(250, 100), false);
});
