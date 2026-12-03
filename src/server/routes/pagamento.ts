// Rotas de condição e forma de pagamento.
// @ts-nocheck
import { getPool } from '../db/conexao';
import { buscarCondicaoPagamento } from '../repositories/pagamento';

export function registrarRotasPagamento(app) {
app.get('/api/pagamento/opcoes', async (req, res, next) => {
  try {
    const pool = await getPool();
    const [c, f] = await Promise.all([
      pool.request().query(`
        SELECT
          c.CondPagto_ID,
          c.Descricao,
          c.CustoFinanc,
          c.EXCLUI,
          c.QtdeParcelas,
          c.PrimeiroDia,
          c.UltimoDia,
          QtdeFormasPermitidas = COUNT(cf.FPagto)
        FROM dbo.Aplicativo_vw_Comercial_CondPagamentoTeste c
        LEFT JOIN dbo.Aplicativo_vw_Comercial_CondPagamentoFormasTeste cf
          ON cf.CondPagto_ID = c.CondPagto_ID
        GROUP BY
          c.CondPagto_ID, c.Descricao, c.CustoFinanc, c.EXCLUI,
          c.QtdeParcelas, c.PrimeiroDia, c.UltimoDia
        ORDER BY c.Descricao, c.CondPagto_ID
      `),
      pool.request().query(`
        SELECT FPagto, Descricao
        FROM dbo.Aplicativo_vw_Comercial_FormaPagamentoTeste
        ORDER BY FPagto
      `)
    ]);
    res.json({
      condicoes: c.recordset.map(x => ({
        condPagtoId: String(x.CondPagto_ID),
        descricao: x.Descricao || '',
        custoFinanc: Number(x.CustoFinanc || 0),
        exclui: x.EXCLUI == null ? null : String(x.EXCLUI),
        qtdeParcelas: Number(x.QtdeParcelas || 0),
        primeiroDia: x.PrimeiroDia == null ? null : Number(x.PrimeiroDia),
        ultimoDia: x.UltimoDia == null ? null : Number(x.UltimoDia),
        qtdeFormasPermitidas: Number(x.QtdeFormasPermitidas || 0)
      })),
      formas: f.recordset.map(x => ({ fPagto: Number(x.FPagto), descricao: x.Descricao || '' }))
    });
  } catch (err) { next(err); }
});

app.get('/api/pagamento/condicoes/:id', async (req, res, next) => {
  try {
    const pool = await getPool();
    const data = await buscarCondicaoPagamento(pool, req.params.id);
    if (!data) return res.status(404).json({ erro: 'Condição de pagamento não encontrada no Deak.' });
    res.json(data);
  } catch (err) { next(err); }
});
// ===== fim S1.6 =====

}
