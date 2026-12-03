// Rotas de solicitação e catálogo de produtos.
// @ts-nocheck
const sql = require('mssql');
import { getPool } from '../db/conexao';
import { interpretarSolicitacao, semAcento } from '../domain/solicitacao';
import { buscarCandidatosProduto, buscarFornecedoresProduto } from '../repositories/produtos';

export function registrarRotasProdutos(app) {
app.post('/api/solicitacao/analisar', async (req, res, next) => {
  try {
    const texto = String(req.body?.texto || '').trim();
    if (!texto) return res.status(400).json({ erro: 'Cole a solicitação do cliente.' });

    const parsed = interpretarSolicitacao(texto);
    if (!parsed.itens.length) {
      return res.status(422).json({ erro: 'Nenhum item estruturado foi identificado na solicitação.' });
    }

    const pool = await getPool();
    const filialOrcamento = String(req.body?.filial || '01').trim() || '01';
    const itens = await Promise.all(parsed.itens.map(async item => {
      const sugestoes = await buscarCandidatosProduto(item, pool, filialOrcamento);
      const selecionado = sugestoes.find(s => s.elegivelAuto) || null;
      const fornecedores = selecionado
        ? await buscarFornecedoresProduto(selecionado.CodProduto_ID, pool, filialOrcamento)
        : [];
      return {
        ...item,
        sugestoes,
        produtoSelecionado: selecionado,
        fornecedores,
        requerConferenciaProduto: !selecionado,
      };
    }));

    res.json({ ...parsed, itens });
  } catch (err) { next(err); }
});

app.get('/api/produtos/:produto/fornecedores', async (req, res, next) => {
  try {
    const produto = Number(req.params.produto);
    if (!Number.isInteger(produto) || produto <= 0) {
      return res.status(400).json({ erro: 'Produto inválido.' });
    }
    const pool = await getPool();
    const filialOrcamento = String(req.query?.filial || '01').trim() || '01';
    const fornecedores = await buscarFornecedoresProduto(produto, pool, filialOrcamento);
    res.json({ produto, fornecedores });
  } catch (err) { next(err); }
});

app.get('/api/produtos/pesquisar/texto', async (req, res, next) => {
  try {
    const termo = String(req.query.q || '').trim();
    if (termo.length < 2) return res.status(400).json({ erro: 'Informe ao menos 2 caracteres.' });
    const pool = await getPool();
    const like = `%${semAcento(termo)}%`;
    const r = await pool.request()
      .input('termo', sql.VarChar(120), like)
      .query(`
        SELECT TOP 80
          CodProduto_ID,
          CodFabricante_ID,
          DescricaoProduto,
          NomeFabricante,
          RefFabricante
        FROM dbo.Aplicativo_vw_Comercial_CatalogoProdutoFornecedorTeste
        WHERE UPPER(DescricaoProduto) LIKE @termo
           OR UPPER(NomeFabricante) LIKE @termo
           OR UPPER(CONVERT(VARCHAR(150),RefFabricante)) LIKE @termo
           OR CONVERT(VARCHAR(30),CodProduto_ID) LIKE @termo
        ORDER BY CodProduto_ID, NomeFabricante
      `);
    res.json(r.recordset);
  } catch (err) { next(err); }
});



}
