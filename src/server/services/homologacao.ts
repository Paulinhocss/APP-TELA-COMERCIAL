// Homologação Deak × TESTE: leitura do Deak, cópia/limpeza só nas tabelas TESTE e comparação.
// @ts-nocheck
const sql = require('mssql');
import { getPool } from '../db/conexao';
import { n } from '../utils/numeros';

export function igualNumero(a, b, tolerancia = 0.005) {
  if (a === null || a === undefined || b === null || b === undefined) return a == b;
  return Math.abs(Number(a) - Number(b)) <= tolerancia;
}

export function linhaComparacao(campo, deak, teste, tolerancia = 0.005) {
  return {
    campo,
    deak,
    teste,
    ok: typeof deak === 'number' || typeof teste === 'number'
      ? igualNumero(deak, teste, tolerancia)
      : String(deak ?? '') === String(teste ?? ''),
  };
}

export async function buscarDeak(numero, executor = null) {
  const pool = executor || await getPool();

  const cab = await pool.request()
    .input('numero', sql.Int, numero)
    .query(`
      SELECT TOP 1 *
      FROM dbo.Aplicativo_vw_Comercial_OrcamentoDeak
      WHERE CodOrcamento_ID = @numero
    `);

  if (!cab.recordset.length) return null;

  const itens = await pool.request()
    .input('numero', sql.Int, numero)
    .query(`
      SELECT *
      FROM dbo.Aplicativo_vw_Comercial_OrcamentoItemDeak
      WHERE CodOrcamento_ID = @numero
      ORDER BY NItem
    `);

  return { orcamento: cab.recordset[0], itens: itens.recordset };
}

export async function buscarTeste(numero, executor = null) {
  const pool = executor || await getPool();

  const cab = await pool.request()
    .input('numero', sql.Int, numero)
    .query(`
      SELECT TOP 1 *
      FROM dbo.Aplicativo_ComercialOrcamentoTeste
      WHERE NumeroTeste = @numero
      ORDER BY Id DESC
    `);

  if (!cab.recordset.length) return null;
  const orcamento = cab.recordset[0];

  const itens = await pool.request()
    .input('orcamentoId', sql.Int, orcamento.Id)
    .query(`
      SELECT *
      FROM dbo.Aplicativo_ComercialOrcamentoItemTeste
      WHERE OrcamentoTeste_ID = @orcamentoId
      ORDER BY NItem
    `);

  return { orcamento, itens: itens.recordset };
}

export async function excluirTestePorNumero(numero, transaction) {
  const found = await transaction.request()
    .input('numero', sql.Int, numero)
    .query(`
      SELECT Id
      FROM dbo.Aplicativo_ComercialOrcamentoTeste
      WHERE NumeroTeste = @numero
    `);

  for (const row of found.recordset) {
    await transaction.request()
      .input('id', sql.Int, row.Id)
      .query(`DELETE FROM dbo.Aplicativo_ComercialOrcamentoItemTeste WHERE OrcamentoTeste_ID = @id`);

    await transaction.request()
      .input('id', sql.Int, row.Id)
      .query(`DELETE FROM dbo.Aplicativo_ComercialOrcamentoLogTeste WHERE OrcamentoTeste_ID = @id`);
  }

  await transaction.request()
    .input('numero', sql.Int, numero)
    .query(`DELETE FROM dbo.Aplicativo_ComercialOrcamentoTeste WHERE NumeroTeste = @numero`);
}

export async function importarDeakParaTeste(numero, substituir = false) {
  const pool = await getPool();
  const deak = await buscarDeak(numero, pool);
  if (!deak) {
    const err = new Error('Orçamento não encontrado na view do Deak.');
    err.status = 404;
    throw err;
  }

  const existing = await buscarTeste(numero, pool);
  if (existing && !substituir) {
    const err = new Error('Este orçamento já foi importado para TESTE. Use substituir=1 para recriar.');
    err.status = 409;
    throw err;
  }

  const t = new sql.Transaction(pool);
  await t.begin(sql.ISOLATION_LEVEL.READ_COMMITTED);

  try {
    if (existing && substituir) await excluirTestePorNumero(numero, t);

    const o = deak.orcamento;
    const ins = await t.request()
      .input('NumeroTeste', sql.Int, numero)
      .input('Empresa', sql.VarChar(2), '01')
      .input('Filial', sql.VarChar(2), String(o.Filial || '01'))
      .input('CGC', sql.VarChar(20), String(o.CGC || ''))
      .input('CodVendedor_ID', sql.VarChar(50), o.CodVendedor_ID || null)
      .input('VendedorExt', sql.VarChar(50), o.VendedorExt || null)
      .input('CondPagto_ID', sql.VarChar(20), o.CondPagto_ID || null)
      .input('NOper', sql.VarChar(20), o.NOper || null)
      .input('CodTributo', sql.VarChar(20), o.CodTributo || null)
      .input('Prioridade', sql.VarChar(10), o.Prioridade || null)
      .input('OrdemCompra', sql.VarChar(100), o.OrdemCompra || null)
      .input('Margem', sql.Decimal(18, 6), n(o.Margem))
      .input('VlrProdutos', sql.Decimal(18, 2), n(o.VlrProdutos) || 0)
      .input('VlrICMS', sql.Decimal(18, 2), n(o.VlrICMS) || 0)
      .input('VlrPIS', sql.Decimal(18, 2), n(o.VlrPIS) || 0)
      .input('VlrCOFINS', sql.Decimal(18, 2), n(o.VlrCOFINS) || 0)
      .input('VlrIPI', sql.Decimal(18, 2), n(o.VlrIPI) || 0)
      .input('VlrST', sql.Decimal(18, 2), n(o.VlrST) || 0)
      .input('VlrFrete', sql.Decimal(18, 2), n(o.VlrFrete) || 0)
      .input('VlrTotal', sql.Decimal(18, 2), n(o.VlrTotal) || 0)
      .input('Observacoes', sql.VarChar(sql.MAX), o.Observacoes || null)
      .input('Status', sql.VarChar(20), 'IMPORTADO_DEAK')
      .input('UsuarioCriacao', sql.VarChar(50), 'TESTE_LOCAL')
      .query(`
        INSERT INTO dbo.Aplicativo_ComercialOrcamentoTeste
        (
          NumeroTeste, Empresa, Filial, CGC,
          CodVendedor_ID, VendedorExt, CondPagto_ID,
          NOper, CodTributo, Prioridade, OrdemCompra,
          Margem, VlrProdutos, VlrICMS, VlrPIS, VlrCOFINS,
          VlrIPI, VlrST, VlrFrete, VlrTotal,
          Observacoes, Status, UsuarioCriacao
        )
        OUTPUT INSERTED.Id
        VALUES
        (
          @NumeroTeste, @Empresa, @Filial, @CGC,
          @CodVendedor_ID, @VendedorExt, @CondPagto_ID,
          @NOper, @CodTributo, @Prioridade, @OrdemCompra,
          @Margem, @VlrProdutos, @VlrICMS, @VlrPIS, @VlrCOFINS,
          @VlrIPI, @VlrST, @VlrFrete, @VlrTotal,
          @Observacoes, @Status, @UsuarioCriacao
        )
      `);

    const orcamentoTesteId = ins.recordset[0].Id;

    for (const item of deak.itens) {
      const quantidade = n(item.Quantidade) || 0;
      const precoDesconto = n(item.PrecoDesconto);
      const precoNegociado = quantidade && precoDesconto !== null
        ? Number((precoDesconto / quantidade).toFixed(6))
        : null;

      await t.request()
        .input('OrcamentoTeste_ID', sql.Int, orcamentoTesteId)
        .input('NItem', sql.Int, Number(item.NItem))
        .input('CodProduto_ID', sql.Int, Number(item.CodProduto_ID))
        .input('CodFabricante_ID', sql.VarChar(20), String(item.CodFabricante_ID || ''))
        .input('DescricaoProduto', sql.VarChar(500), item.DescricaoProduto || null)
        .input('NomeFabricante', sql.VarChar(200), item.NomeFabricante || null)
        .input('RefFabricante', sql.VarChar(150), item.RefFabricante == null ? null : String(item.RefFabricante))
        .input('UnidadeMedida_ID', sql.VarChar(10), item.UnidadeMedida_ID || null)
        .input('Quantidade', sql.Decimal(18, 3), quantidade)
        .input('PrecoLista', sql.Decimal(18, 6), n(item.PrecoUnitario))
        .input('PrecoUnitario', sql.Decimal(18, 6), n(item.PrecoUnitario))
        .input('PrecoNegociado', sql.Decimal(18, 6), precoNegociado)
        .input('PrecoTotal', sql.Decimal(18, 2), n(item.PrecoTotal))
        .input('PrecoDesconto', sql.Decimal(18, 2), precoDesconto)
        .input('PorcDesconto', sql.Decimal(18, 6), n(item.PorcDesconto))
        .input('PrecoCustoOri', sql.Decimal(18, 6), n(item.PrecoCustoOri))
        .input('PrecoCusto', sql.Decimal(18, 6), n(item.PrecoCusto))
        .input('Margem', sql.Decimal(18, 6), n(item.Margem))
        .input('NOper', sql.VarChar(20), item.NOper || null)
        .input('CodTributo', sql.VarChar(20), item.CodTributo || null)
        .input('ICMS', sql.Decimal(18, 6), n(item.ICMS))
        .input('IPI', sql.Decimal(18, 6), n(item.IPI))
        .input('VlrBaseICMS', sql.Decimal(18, 2), n(item.VlrBaseICMS))
        .input('VlrICMS', sql.Decimal(18, 2), n(item.VlrICMS))
        .input('VlrPIS', sql.Decimal(18, 2), n(item.VlrPIS))
        .input('VlrCOFINS', sql.Decimal(18, 2), n(item.VlrCOFINS))
        .input('VlrIPI', sql.Decimal(18, 2), n(item.VlrIPI))
        .input('VlrST', sql.Decimal(18, 2), n(item.VlrBaseST))
        .input('Observacao', sql.VarChar(sql.MAX), item.Observacao || null)
        .query(`
          INSERT INTO dbo.Aplicativo_ComercialOrcamentoItemTeste
          (
            OrcamentoTeste_ID, NItem, CodProduto_ID, CodFabricante_ID,
            DescricaoProduto, NomeFabricante, RefFabricante,
            UnidadeMedida_ID, Quantidade,
            PrecoLista, PrecoUnitario, PrecoNegociado,
            PrecoTotal, PrecoDesconto, PorcDesconto,
            PrecoCustoOri, PrecoCusto, Margem,
            NOper, CodTributo, ICMS, IPI,
            VlrBaseICMS, VlrICMS, VlrPIS, VlrCOFINS, VlrIPI, VlrST,
            Observacao
          )
          VALUES
          (
            @OrcamentoTeste_ID, @NItem, @CodProduto_ID, @CodFabricante_ID,
            @DescricaoProduto, @NomeFabricante, @RefFabricante,
            @UnidadeMedida_ID, @Quantidade,
            @PrecoLista, @PrecoUnitario, @PrecoNegociado,
            @PrecoTotal, @PrecoDesconto, @PorcDesconto,
            @PrecoCustoOri, @PrecoCusto, @Margem,
            @NOper, @CodTributo, @ICMS, @IPI,
            @VlrBaseICMS, @VlrICMS, @VlrPIS, @VlrCOFINS, @VlrIPI, @VlrST,
            @Observacao
          )
        `);
    }

    await t.request()
      .input('OrcamentoTeste_ID', sql.Int, orcamentoTesteId)
      .input('Acao', sql.VarChar(50), 'IMPORTAR_DEAK_TESTE')
      .input('Usuario', sql.VarChar(50), 'TESTE_LOCAL')
      .input('Descricao', sql.VarChar(sql.MAX), `Orçamento Deak ${numero} copiado para ambiente de teste.`)
      .input('DadosJson', sql.VarChar(sql.MAX), JSON.stringify({ numeroDeak: numero, itens: deak.itens.length }))
      .query(`
        INSERT INTO dbo.Aplicativo_ComercialOrcamentoLogTeste
          (OrcamentoTeste_ID, Acao, Usuario, Descricao, DadosJson)
        VALUES
          (@OrcamentoTeste_ID, @Acao, @Usuario, @Descricao, @DadosJson)
      `);

    await t.commit();
    return await buscarTeste(numero, pool);
  } catch (err) {
    try { await t.rollback(); } catch (_) {}
    throw err;
  }
}

export function comparar(deak, teste) {
  if (!deak || !teste) return null;

  const resumo = [
    linhaComparacao('Itens', deak.itens.length, teste.itens.length, 0),
    linhaComparacao('VlrTotal', n(deak.orcamento.VlrTotal), n(teste.orcamento.VlrTotal), 0.01),
    linhaComparacao('Margem', n(deak.orcamento.Margem), n(teste.orcamento.Margem), 0.001),
    linhaComparacao('VlrICMS', n(deak.orcamento.VlrICMS), n(teste.orcamento.VlrICMS), 0.01),
    linhaComparacao('VlrPIS', n(deak.orcamento.VlrPIS), n(teste.orcamento.VlrPIS), 0.01),
    linhaComparacao('VlrCOFINS', n(deak.orcamento.VlrCOFINS), n(teste.orcamento.VlrCOFINS), 0.01),
    linhaComparacao('NOper', deak.orcamento.NOper, teste.orcamento.NOper),
    linhaComparacao('CodTributo', deak.orcamento.CodTributo, teste.orcamento.CodTributo),
  ];

  const testePorItem = new Map(teste.itens.map(i => [Number(i.NItem), i]));
  const itens = deak.itens.map(d => {
    const t = testePorItem.get(Number(d.NItem));
    if (!t) return { NItem: d.NItem, produto: d.CodProduto_ID, fabricante: d.CodFabricante_ID, ok: false, motivo: 'Item ausente no TESTE' };

    const checks = [
      linhaComparacao('CodProduto_ID', Number(d.CodProduto_ID), Number(t.CodProduto_ID), 0),
      linhaComparacao('CodFabricante_ID', String(d.CodFabricante_ID), String(t.CodFabricante_ID)),
      linhaComparacao('DescricaoProduto', d.DescricaoProduto, t.DescricaoProduto),
      linhaComparacao('NomeFabricante', d.NomeFabricante, t.NomeFabricante),
      linhaComparacao('RefFabricante', String(d.RefFabricante ?? ''), String(t.RefFabricante ?? '')),
      linhaComparacao('Quantidade', n(d.Quantidade), n(t.Quantidade), 0.001),
      linhaComparacao('PrecoUnitario', n(d.PrecoUnitario), n(t.PrecoUnitario), 0.000001),
      linhaComparacao('PrecoTotal', n(d.PrecoTotal), n(t.PrecoTotal), 0.01),
      linhaComparacao('PrecoDesconto', n(d.PrecoDesconto), n(t.PrecoDesconto), 0.01),
      linhaComparacao('Margem', n(d.Margem), n(t.Margem), 0.001),
      linhaComparacao('NOper', d.NOper, t.NOper),
      linhaComparacao('CodTributo', d.CodTributo, t.CodTributo),
      linhaComparacao('VlrICMS', n(d.VlrICMS), n(t.VlrICMS), 0.01),
      linhaComparacao('VlrPIS', n(d.VlrPIS), n(t.VlrPIS), 0.01),
      linhaComparacao('VlrCOFINS', n(d.VlrCOFINS), n(t.VlrCOFINS), 0.01),
    ];

    return {
      NItem: d.NItem,
      produto: d.CodProduto_ID,
      fabricante: d.CodFabricante_ID,
      ok: checks.every(c => c.ok),
      checks,
    };
  });

  return {
    ok: resumo.every(c => c.ok) && itens.every(i => i.ok),
    resumo,
    itens,
  };
}
