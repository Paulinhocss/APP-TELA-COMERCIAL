// Catálogo, fornecedores, estoque por filial, preço/custo base e apresentação (somente leitura).
// @ts-nocheck
const sql = require('mssql');
import { scoreProduto, semAcento } from '../domain/solicitacao';
import { n } from '../utils/numeros';

export async function buscarPrecoCustoBase(pool, filialOrcamento, produto, fabricante) {
  const r = await pool.request()
    .input('filial', sql.VarChar(2), String(filialOrcamento || '01').trim() || '01')
    .input('produto', sql.Int, Number(produto))
    .input('fabricante', sql.VarChar(20), String(fabricante || '').trim())
    .query(`
      SELECT TOP 1 *
      FROM dbo.Aplicativo_vw_Comercial_PrecoCustoBaseTeste
      WHERE FilialOrcamento = @filial
        AND CodProduto_ID = @produto
        AND CodFabricante_ID = @fabricante
    `);
  return r.recordset[0] || null;
}

export async function buscarApresentacaoProduto(pool, produto, fabricante) {
  const r = await pool.request()
    .input('produto', sql.Int, Number(produto))
    .input('fabricante', sql.VarChar(20), String(fabricante || '').trim())
    .query(`
      SELECT TOP 1 *
      FROM dbo.Aplicativo_vw_Comercial_ApresentacaoProdutoTeste
      WHERE CodProduto_ID = @produto
        AND CodFabricante_ID = @fabricante
    `);
  return r.recordset[0] || null;
}


export function padroesBitola(bitola) {
  const b = Number(bitola);
  if (!Number.isFinite(b)) return [];
  const texto = String(b).replace('.', ',');
  if (Number.isInteger(b)) {
    return [`%${b}MM%`, `%${b},0MM%`, `%${b},00MM%`];
  }
  return [`%${texto}MM%`, `%${texto}0MM%`];
}

export async function buscarCandidatosProduto(item, pool, filialOrcamento = '01') {
  const patterns = padroesBitola(item.bitola);
  const req = pool.request();
  req.input('filialOrcamento', sql.VarChar(2), String(filialOrcamento || '01').trim() || '01');
  const filtros = [];
  patterns.forEach((p, idx) => {
    req.input(`b${idx}`, sql.VarChar(40), p);
    filtros.push(`REPLACE(REPLACE(UPPER(c.DescricaoProduto), '.', ','), ' ', '') LIKE REPLACE(@b${idx}, ' ', '')`);
  });

  let where = filtros.length ? `WHERE (${filtros.join(' OR ')})` : '';
  let r = await req.query(`
    SELECT TOP 300
      c.CodProduto_ID,
      c.CodFabricante_ID,
      c.DescricaoProduto,
      c.NomeFabricante,
      c.RefFabricante,
      p.LPrecoConsulta,
      p.PrecoBaseConsulta,
      p.MargemBaseConsulta,
      a.UnidadeMedida,
      a.UnidadeMedidaVnds,
      a.QtdeUnidade,
      a.QtMinVenda,
      a.QtMinVenda_Multiplo,
      a.TipoApresentacao,
      a.FatorConversaoVenda,
      a.MultiploVenda
    FROM dbo.Aplicativo_vw_Comercial_CatalogoProdutoFornecedorTeste c
    LEFT JOIN dbo.Aplicativo_vw_Comercial_PrecoCustoBaseTeste p
      ON p.FilialOrcamento = @filialOrcamento
     AND p.CodProduto_ID = c.CodProduto_ID
     AND p.CodFabricante_ID = c.CodFabricante_ID
    LEFT JOIN dbo.Aplicativo_vw_Comercial_ApresentacaoProdutoTeste a
      ON a.CodProduto_ID = c.CodProduto_ID
     AND a.CodFabricante_ID = c.CodFabricante_ID
    ${where}
    ORDER BY c.CodProduto_ID, c.CodFabricante_ID
  `);

  // Fallback para solicitações fora do padrão de bitola.
  if (!r.recordset.length) {
    const termo = semAcento(item.cor || item.categoria).slice(0, 30);
    r = await pool.request()
      .input('termo', sql.VarChar(40), `%${termo}%`)
      .input('filialOrcamento', sql.VarChar(2), String(filialOrcamento || '01').trim() || '01')
      .query(`
        SELECT TOP 200
          c.CodProduto_ID,
          c.CodFabricante_ID,
          c.DescricaoProduto,
          c.NomeFabricante,
          c.RefFabricante,
          p.LPrecoConsulta,
          p.PrecoBaseConsulta,
          p.MargemBaseConsulta,
          a.UnidadeMedida,
          a.UnidadeMedidaVnds,
          a.QtdeUnidade,
          a.QtMinVenda,
          a.QtMinVenda_Multiplo,
          a.TipoApresentacao,
          a.FatorConversaoVenda,
          a.MultiploVenda
        FROM dbo.Aplicativo_vw_Comercial_CatalogoProdutoFornecedorTeste c
        LEFT JOIN dbo.Aplicativo_vw_Comercial_PrecoCustoBaseTeste p
          ON p.FilialOrcamento = @filialOrcamento
         AND p.CodProduto_ID = c.CodProduto_ID
         AND p.CodFabricante_ID = c.CodFabricante_ID
        LEFT JOIN dbo.Aplicativo_vw_Comercial_ApresentacaoProdutoTeste a
          ON a.CodProduto_ID = c.CodProduto_ID
         AND a.CodFabricante_ID = c.CodFabricante_ID
        WHERE UPPER(c.DescricaoProduto) LIKE @termo
           OR UPPER(c.NomeFabricante) LIKE @termo
        ORDER BY c.CodProduto_ID, c.CodFabricante_ID
      `);
  }

  const grupos = new Map();
  for (const row of r.recordset) {
    const cod = Number(row.CodProduto_ID);
    const analise = scoreProduto(item, row);
    const existente = grupos.get(cod);
    if (!existente) {
      grupos.set(cod, {
        CodProduto_ID: cod,
        DescricaoProduto: row.DescricaoProduto,
        ...analise,
        quantidadeFornecedores: 1,
        precoMin: Number(row.PrecoBaseConsulta || 0) > 0 ? Number(row.PrecoBaseConsulta) : null,
        precoMax: Number(row.PrecoBaseConsulta || 0) > 0 ? Number(row.PrecoBaseConsulta) : null,
        quantidadePrecos: Number(row.PrecoBaseConsulta || 0) > 0 ? 1 : 0,
        listaPreco: row.LPrecoConsulta || null,
        filialOrcamentoPreco: String(filialOrcamento || '01').trim() || '01',
        tipoApresentacao: row.TipoApresentacao || null,
        unidadeVenda: row.UnidadeMedidaVnds || row.UnidadeMedida || null,
        fatorConversaoVenda: Number(row.FatorConversaoVenda || 1),
        qtdeUnidade: Number(row.QtdeUnidade || 0),
        qtMinVenda: Number(row.QtMinVenda || 0),
        apresentacaoMista: false,
      });
    } else {
      existente.quantidadeFornecedores += 1;
      if (existente.tipoApresentacao && row.TipoApresentacao && existente.tipoApresentacao !== row.TipoApresentacao) {
        existente.apresentacaoMista = true;
      }
      const precoAtual = Number(row.PrecoBaseConsulta || 0);
      if (precoAtual > 0) {
        existente.precoMin = existente.precoMin == null ? precoAtual : Math.min(existente.precoMin, precoAtual);
        existente.precoMax = existente.precoMax == null ? precoAtual : Math.max(existente.precoMax, precoAtual);
        existente.quantidadePrecos += 1;
        if (!existente.listaPreco && row.LPrecoConsulta) existente.listaPreco = row.LPrecoConsulta;
      }
      if (analise.score > existente.score) {
        Object.assign(existente, analise, { DescricaoProduto: row.DescricaoProduto });
      }
    }
  }

  const candidatos = [...grupos.values()];
  const bitolaExata = candidatos.filter(g => g.bitolaCompativel);
  // Se existe qualquer produto com a bitola exata solicitada, descartamos da lista
  // produtos de outras bitolas. Ex.: pedido 6 mm nunca deve oferecer 16 mm.
  const base = bitolaExata.length ? bitolaExata : [];

  return base
    .sort((a, b) => Number(b.elegivelAuto) - Number(a.elegivelAuto) || b.score - a.score || b.quantidadeFornecedores - a.quantidadeFornecedores || a.CodProduto_ID - b.CodProduto_ID)
    .slice(0, 8)
    .map(g => ({
      ...g,
      confianca: g.elegivelAuto && g.score >= 90 ? 'alta' : g.score >= 60 ? 'media' : 'baixa',
    }));
}

export async function buscarFornecedoresProduto(produto, pool, filialOrcamento = '01') {
  const r = await pool.request()
    .input('produto', sql.Int, Number(produto))
    .input('filialOrcamento', sql.VarChar(2), String(filialOrcamento || '01').trim() || '01')
    .query(`
      SELECT
        c.CodProduto_ID,
        c.CodFabricante_ID,
        c.DescricaoProduto,
        c.NomeFabricante,
        c.RefFabricante,
        e.Empresa,
        e.Filial,
        ISNULL(e.EstoqueFisico,0)  AS EstoqueFisico,
        ISNULL(e.SaldoVNDS,0)      AS SaldoVNDS,
        ISNULL(e.SaldoEXPE,0)      AS SaldoEXPE,
        ISNULL(e.EstoqueLiquido,0) AS EstoqueLiquido,
        h.CodOrcamento_ID          AS RefCodOrcamento,
        h.PrecoUnitario            AS RefPrecoUnitario,
        h.PrecoDesconto            AS RefPrecoDesconto,
        h.Quantidade               AS RefQuantidade,
        h.PrecoCusto               AS RefPrecoCusto,
        h.Margem                   AS RefMargem,
        h.NOper                    AS RefNOper,
        h.CodTributo               AS RefCodTributo,
        p.LPrecoConsulta            AS PrecoListaAtual,
        p.PrecoBaseConsulta         AS PrecoBaseAtual,
        p.MargemBaseConsulta        AS MargemBaseAtual,
        p.PrecoCusto                AS PrecoCustoAtual,
        p.EmpresaPreco              AS EmpresaPrecoAtual,
        p.FilialPreco               AS FilialPrecoAtual,
        a.UnidadeMedida,
        a.UnidadeMedidaVnds,
        a.QtdeUnidade,
        a.QtMinVenda,
        a.QtMinVenda_Multiplo,
        a.TipoApresentacao,
        a.FatorConversaoVenda,
        a.MultiploVenda
      FROM dbo.Aplicativo_vw_Comercial_CatalogoProdutoFornecedorTeste c
      LEFT JOIN dbo.Aplicativo_vw_Comercial_PrecoCustoBaseTeste p
             ON p.FilialOrcamento = @filialOrcamento
            AND p.CodProduto_ID = c.CodProduto_ID
            AND p.CodFabricante_ID = c.CodFabricante_ID
      LEFT JOIN dbo.Aplicativo_vw_Comercial_ApresentacaoProdutoTeste a
             ON a.CodProduto_ID = c.CodProduto_ID
            AND a.CodFabricante_ID = c.CodFabricante_ID
      LEFT JOIN dbo.Aplicativo_vw_Comercial_EstoqueDetalheTeste e
             ON e.CodProduto_ID = c.CodProduto_ID
            AND e.CodFabricante_ID = c.CodFabricante_ID
      OUTER APPLY (
        SELECT TOP 1
          x.CodOrcamento_ID,
          x.PrecoUnitario,
          x.PrecoDesconto,
          x.Quantidade,
          x.PrecoCusto,
          x.Margem,
          x.NOper,
          x.CodTributo
        FROM dbo.Aplicativo_vw_Comercial_OrcamentoItemDeak x
        WHERE x.CodProduto_ID = c.CodProduto_ID
          AND x.CodFabricante_ID = c.CodFabricante_ID
        ORDER BY x.CodOrcamento_ID DESC, x.NItem DESC
      ) h
      WHERE c.CodProduto_ID = @produto
      ORDER BY c.NomeFabricante, c.CodFabricante_ID, e.Filial
    `);

  const mapa = new Map();
  for (const row of r.recordset) {
    const fab = String(row.CodFabricante_ID || '');
    if (!mapa.has(fab)) {
      const qtdRef = Number(row.RefQuantidade || 0);
      const vlrRef = Number(row.RefPrecoDesconto || 0);
      const unitNegRef = qtdRef > 0 && vlrRef > 0 ? Number((vlrRef / qtdRef).toFixed(6)) : null;
      mapa.set(fab, {
        CodProduto_ID: Number(row.CodProduto_ID),
        CodFabricante_ID: fab,
        DescricaoProduto: row.DescricaoProduto,
        NomeFabricante: row.NomeFabricante || fab,
        RefFabricante: row.RefFabricante,
        estoqueLiquidoTotal: 0,
        estoqueFisicoTotal: 0,
        filiais: [],
        precoAtualBase: Number(row.PrecoBaseAtual || 0) > 0 ? {
          lista: row.PrecoListaAtual || 'LP1',
          precoBase: n(row.PrecoBaseAtual),
          margemBase: n(row.MargemBaseAtual),
          custoBase: n(row.PrecoCustoAtual),
          empresaPreco: row.EmpresaPrecoAtual || null,
          filialPreco: row.FilialPrecoAtual || null,
          filialOrcamento: String(filialOrcamento || '01').trim() || '01',
        } : null,
        apresentacao: {
          tipo: row.TipoApresentacao || 'UNIDADE',
          unidadeMedida: row.UnidadeMedida || null,
          unidadeVenda: row.UnidadeMedidaVnds || row.UnidadeMedida || null,
          qtdeUnidade: n(row.QtdeUnidade) || 0,
          qtMinVenda: n(row.QtMinVenda) || 0,
          qtMinVendaMultiplo: n(row.QtMinVenda_Multiplo) || 0,
          fatorConversao: n(row.FatorConversaoVenda) || 1,
          multiploVenda: n(row.MultiploVenda) || 0,
        },
        ultimaReferencia: row.RefCodOrcamento ? {
          CodOrcamento_ID: Number(row.RefCodOrcamento),
          PrecoUnitario: n(row.RefPrecoUnitario),
          PrecoNegociado: unitNegRef,
          PrecoCusto: n(row.RefPrecoCusto),
          Margem: n(row.RefMargem),
          NOper: row.RefNOper || null,
          CodTributo: row.RefCodTributo || null,
        } : null,
      });
    }
    const f = mapa.get(fab);
    if (row.Filial !== null && row.Filial !== undefined) {
      const filial = {
        Empresa: row.Empresa,
        Filial: String(row.Filial),
        EstoqueFisico: Number(row.EstoqueFisico || 0),
        SaldoVNDS: Number(row.SaldoVNDS || 0),
        SaldoEXPE: Number(row.SaldoEXPE || 0),
        EstoqueLiquido: Number(row.EstoqueLiquido || 0),
      };
      f.filiais.push(filial);
      f.estoqueLiquidoTotal += filial.EstoqueLiquido;
      f.estoqueFisicoTotal += filial.EstoqueFisico;
    }
  }

  return [...mapa.values()].sort((a, b) =>
    b.estoqueLiquidoTotal - a.estoqueLiquidoTotal || String(a.NomeFabricante).localeCompare(String(b.NomeFabricante))
  );
}
