// Rotas de preço base (S2.1) e alçada comercial (S2.2A).
// @ts-nocheck
import { getPool } from '../db/conexao';
import { calcularMotorPrecoS21 } from '../domain/motorPreco';
import { buscarAlcadaUsuarioS22, buscarMargemMinimaProdutoS22 } from '../repositories/alcada';
import { buscarPrecoCustoBase } from '../repositories/produtos';
import { n } from '../utils/numeros';

export function registrarRotasComercial(app) {
// ===== S2.1 · preço/custo base atual + simulação financeira =====
app.get('/api/precos/base', async (req, res, next) => {
  try {
    const filial = String(req.query.filial || '01').trim() || '01';
    const produto = Number(req.query.produto);
    const fabricante = String(req.query.fabricante || '').trim();
    const custoFinanc = Number(req.query.custoFinanc || 0);
    const margem = req.query.margem === undefined || req.query.margem === '' ? null : Number(req.query.margem);
    if (!Number.isInteger(produto) || produto <= 0) return res.status(400).json({ erro: 'Produto inválido.' });
    if (!fabricante) return res.status(400).json({ erro: 'Fabricante inválido.' });

    const pool = await getPool();
    const base = await buscarPrecoCustoBase(pool, filial, produto, fabricante);
    if (!base) return res.status(404).json({ erro: 'Preço/custo base não localizado para a filial comercial, produto e fabricante.' });

    const motor = calcularMotorPrecoS21(base, custoFinanc, margem);
    res.json({
      filialOrcamento: filial,
      base: {
        empresaPreco: base.EmpresaPreco,
        filialPreco: base.FilialPreco,
        lista: base.LPrecoConsulta,
        precoCusto: n(base.PrecoCusto),
        precoCompra: n(base.PrecoCompra),
        precoLP1: n(base.PrecoLP1),
        precoLP2: n(base.PrecoLP2),
        precoLP3: n(base.PrecoLP3),
        margemLP1: n(base.MargemLP1),
        margemLP2: n(base.MargemLP2),
        margemLP3: n(base.MargemLP3),
        precoBaseConsulta: n(base.PrecoBaseConsulta),
        margemBaseConsulta: n(base.MargemBaseConsulta),
        precoDtAtu: base.PrecoDtAtu,
        precoUsuario: base.PrecoUsuario,
      },
      motor
    });
  } catch (err) { next(err); }
});



// ===== S2.2A · usuário + limites + margem mínima do produto =====
app.get('/api/comercial/alcada', async (req, res, next) => {
  try {
    const usuario = String(req.query.usuario || '').trim();
    const produto = Number(req.query.produto);
    const fabricante = String(req.query.fabricante || '').trim();
    if (!usuario) return res.status(400).json({ erro: 'Informe o usuário/vendedor Deak para consultar a alçada.' });
    if (!Number.isInteger(produto) || produto <= 0) return res.status(400).json({ erro: 'Produto inválido.' });
    if (!fabricante) return res.status(400).json({ erro: 'Fabricante inválido.' });

    const pool = await getPool();
    const [u, p] = await Promise.all([
      buscarAlcadaUsuarioS22(pool, usuario),
      buscarMargemMinimaProdutoS22(pool, produto, fabricante),
    ]);

    res.json({
      modo: 'DIAGNOSTICO_S2.2A',
      homologadoParaBloqueio: false,
      usuarioConsultado: usuario,
      usuario: u ? {
        usuario: u.Usuario,
        pergrupo: u.Pergrupo,
        usuarioPai: u.UsuarioPai,
        grupo: u.Grupo,
        funcao: u.Funcao,
        listaPrecoMinima: u.ListaPrecoMinima,
      } : null,
      regras: {
        markup: u && u.MarkupValorMax != null ? { valorMax: n(u.MarkupValorMax), flgValor: String(u.MarkupFlgValor || '').trim() } : null,
        markupMin: u && u.MarkupMinValorMax != null ? { valorMax: n(u.MarkupMinValorMax), flgValor: String(u.MarkupMinFlgValor || '').trim() } : null,
      },
      produto: {
        codProdutoId: produto,
        codFabricanteId: fabricante,
        margemMinima: p ? n(p.MargemMinima) : 0,
      },
      observacao: 'S2.2A usa a leitura real do Deak, mas a interpretação combinada Markup/Markup Min permanece em homologação e não bloqueia venda.',
    });
  } catch (err) { next(err); }
});

}
