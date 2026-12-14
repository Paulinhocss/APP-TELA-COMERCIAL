// Rotas de saúde e homologação Deak × TESTE.
// @ts-nocheck
const sql = require('mssql');
import { getPool } from '../db/conexao';
import { buscarDeak, buscarTeste, comparar, excluirTestePorNumero, importarDeakParaTeste } from '../services/homologacao';
import { numeroValido } from '../utils/numeros';

export function registrarRotasHomologacao(app) {
app.get('/api/health', async (req, res) => {
  try {
    const pool = await getPool();
    const r = await pool.request().query(`SELECT DB_NAME() AS banco, GETDATE() AS agora`);
    res.json({ ok: true, sql: r.recordset[0] });
  } catch (err) {
    res.status(500).json({ ok: false, erro: err.message });
  }
});

app.get('/api/deak/:numero', async (req, res, next) => {
  try {
    const numero = numeroValido(req.params.numero);
    if (!numero) return res.status(400).json({ erro: 'Número inválido.' });
    const data = await buscarDeak(numero);
    if (!data) return res.status(404).json({ erro: 'Orçamento não encontrado.' });
    res.json(data);
  } catch (err) { next(err); }
});

app.get('/api/estoque/:produto/:fabricante', async (req, res, next) => {
  try {
    const produto = Number(req.params.produto);
    if (!Number.isInteger(produto) || produto <= 0) return res.status(400).json({ erro: 'Produto inválido.' });
    const fabricante = String(req.params.fabricante || '').trim();
    const pool = await getPool();
    const r = await pool.request()
      .input('produto', sql.Int, produto)
      .input('fabricante', sql.VarChar(20), fabricante)
      .query(`
        SELECT *
        FROM dbo.Aplicativo_vw_Comercial_EstoqueTeste
        WHERE CodProduto_ID = @produto
          AND CodFabricante_ID = @fabricante
        ORDER BY Empresa, Filial
      `);
    res.json(r.recordset);
  } catch (err) { next(err); }
});

app.get('/api/teste/:numero', async (req, res, next) => {
  try {
    const numero = numeroValido(req.params.numero);
    if (!numero) return res.status(400).json({ erro: 'Número inválido.' });
    const data = await buscarTeste(numero);
    if (!data) return res.status(404).json({ erro: 'Orçamento não existe no ambiente TESTE.' });
    res.json(data);
  } catch (err) { next(err); }
});

app.post('/api/teste/importar/:numero', async (req, res, next) => {
  try {
    const numero = numeroValido(req.params.numero);
    if (!numero) return res.status(400).json({ erro: 'Número inválido.' });
    const substituir = String(req.query.substituir || '') === '1';
    const data = await importarDeakParaTeste(numero, substituir);
    res.status(201).json({ ok: true, mensagem: 'Orçamento copiado para TESTE.', ...data });
  } catch (err) { next(err); }
});

app.get('/api/comparar/:numero', async (req, res, next) => {
  try {
    const numero = numeroValido(req.params.numero);
    if (!numero) return res.status(400).json({ erro: 'Número inválido.' });
    const pool = await getPool();
    const [deak, teste] = await Promise.all([buscarDeak(numero, pool), buscarTeste(numero, pool)]);
    if (!deak) return res.status(404).json({ erro: 'Orçamento não encontrado no Deak.' });
    if (!teste) return res.status(404).json({ erro: 'Orçamento ainda não foi importado para TESTE.' });
    res.json(comparar(deak, teste));
  } catch (err) { next(err); }
});

app.delete('/api/teste/:numero', async (req, res, next) => {
  try {
    const numero = numeroValido(req.params.numero);
    if (!numero) return res.status(400).json({ erro: 'Número inválido.' });
    const pool = await getPool();
    const t = new sql.Transaction(pool);
    await t.begin();
    try {
      await excluirTestePorNumero(numero, t);
      await t.commit();
      res.json({ ok: true, mensagem: `Teste ${numero} removido.` });
    } catch (err) {
      try { await t.rollback(); } catch (_) {}
      throw err;
    }
  } catch (err) { next(err); }
});


}
