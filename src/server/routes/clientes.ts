// Rotas de cliente (ordem preservada: /pesquisar antes de /:cgc).
// @ts-nocheck
const sql = require('mssql');
import { getPool } from '../db/conexao';
import { buscarClienteCompleto, normalizarCliente } from '../repositories/clientes';

export function registrarRotasClientes(app) {
app.get('/api/clientes/pesquisar', async (req, res, next) => {
  try {
    const termo = String(req.query.q || '').trim();
    if (termo.length < 2) return res.status(400).json({ erro: 'Digite ao menos 2 caracteres para pesquisar o cliente.' });
    const pool = await getPool();
    const doc = termo.replace(/\D/g, '');
    const like = `%${termo}%`;
    const docLike = `%${doc || termo}%`;
    const r = await pool.request()
      .input('like', sql.VarChar(180), like)
      .input('docLike', sql.VarChar(40), docLike)
      .query(`
        SELECT TOP 30 *
        FROM dbo.Aplicativo_vw_Comercial_ClientesTeste
        WHERE
          REPLACE(REPLACE(REPLACE(REPLACE(ISNULL(CGC,''),'.',''),'/',''),'-',''),' ','') LIKE @docLike
          OR ISNULL(Nome,'') LIKE @like
          OR ISNULL(Apelido,'') LIKE @like
          OR ISNULL(CodigoExterno,'') LIKE @like
        ORDER BY
          CASE WHEN REPLACE(REPLACE(REPLACE(REPLACE(ISNULL(CGC,''),'.',''),'/',''),'-',''),' ','') = REPLACE(REPLACE(REPLACE(REPLACE(@docLike,'%',''),'.',''),'/',''),'-','') THEN 0 ELSE 1 END,
          Nome
      `);
    res.json({ resultados: r.recordset.map(normalizarCliente) });
  } catch (err) { next(err); }
});

app.get('/api/clientes/:cgc', async (req, res, next) => {
  try {
    const pool = await getPool();
    const data = await buscarClienteCompleto(pool, req.params.cgc);
    if (!data) return res.status(404).json({ erro: 'Cliente não encontrado no cadastro do Deak.' });
    res.json(data);
  } catch (err) { next(err); }
});
// ===== fim S1.5 cliente =====

}
