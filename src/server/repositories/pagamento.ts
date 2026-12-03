// S1.6: condição e forma de pagamento (somente leitura).
// @ts-nocheck
const sql = require('mssql');
import { n } from '../utils/numeros';

// ===== S1.6 · Condição e forma de pagamento =====
export async function buscarCondicaoPagamento(pool, condPagtoId) {
  const id = String(condPagtoId || '').trim();
  if (!id) return null;
  const r = await pool.request()
    .input('id', sql.VarChar(20), id)
    .query(`
      SELECT TOP 1 CondPagto_ID, Descricao, CustoFinanc, EXCLUI, QtdeParcelas, PrimeiroDia, UltimoDia
      FROM dbo.Aplicativo_vw_Comercial_CondPagamentoTeste
      WHERE CondPagto_ID = @id
    `);
  if (!r.recordset.length) return null;
  const c = r.recordset[0];

  const [pr, fr] = await Promise.all([
    pool.request()
      .input('id', sql.VarChar(20), id)
      .query(`
        SELECT Dias
        FROM dbo.Aplicativo_vw_Comercial_CondPagamentoParcelasTeste
        WHERE CondPagto_ID = @id
        ORDER BY Dias
      `),
    pool.request()
      .input('id', sql.VarChar(20), id)
      .query(`
        SELECT CondPagto_ID, FPagto, Descricao
        FROM dbo.Aplicativo_vw_Comercial_CondPagamentoFormasTeste
        WHERE CondPagto_ID = @id
        ORDER BY FPagto
      `)
  ]);

  return {
    condPagtoId: String(c.CondPagto_ID),
    descricao: c.Descricao || '',
    custoFinanc: Number(c.CustoFinanc || 0),
    exclui: c.EXCLUI == null ? null : String(c.EXCLUI),
    qtdeParcelas: Number(c.QtdeParcelas || 0),
    primeiroDia: c.PrimeiroDia == null ? null : Number(c.PrimeiroDia),
    ultimoDia: c.UltimoDia == null ? null : Number(c.UltimoDia),
    parcelasDias: pr.recordset.map(x => Number(x.Dias)).filter(Number.isFinite),
    formasPermitidas: fr.recordset.map(x => ({
      fPagto: Number(x.FPagto),
      descricao: x.Descricao || ''
    }))
  };
}

export async function buscarFormaPagamento(pool, fPagto) {
  const n = Number(fPagto);
  if (!Number.isInteger(n) || n <= 0) return null;
  const r = await pool.request()
    .input('f', sql.Int, n)
    .query(`
      SELECT TOP 1 FPagto, Descricao
      FROM dbo.Aplicativo_vw_Comercial_FormaPagamentoTeste
      WHERE FPagto = @f
    `);
  if (!r.recordset.length) return null;
  return { fPagto: Number(r.recordset[0].FPagto), descricao: r.recordset[0].Descricao || '' };
}

export async function formaPermitidaParaCondicao(pool, condPagtoId, fPagto) {
  const id = String(condPagtoId || '').trim();
  const n = Number(fPagto);
  if (!id || !Number.isInteger(n) || n <= 0) return false;
  const r = await pool.request()
    .input('id', sql.VarChar(20), id)
    .input('f', sql.Int, n)
    .query(`
      SELECT TOP 1 1 AS ok
      FROM dbo.Aplicativo_vw_Comercial_CondPagamentoFormasTeste
      WHERE CondPagto_ID = @id
        AND FPagto = @f
    `);
  return r.recordset.length > 0;
}
