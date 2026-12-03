// Alçada comercial S2.2A: leitura de UsuarioLimites e margem mínima (somente leitura).
// @ts-nocheck
const sql = require('mssql');

// ===== S2.2A · Alçada comercial em homologação =====
// O Deak mantém regras de usuário em UsuarioLimites (ex.: Markup / Markup Min)
// e margem mínima no vínculo ProdutoFabrica. Neste sprint a regra é exibida em
// modo DIAGNÓSTICO: não bloqueia o item e não grava análise no Deak.
export async function buscarAlcadaUsuarioS22(pool, usuario) {
  const r = await pool.request()
    .input('usuario', sql.VarChar(50), String(usuario || '').trim())
    .query(`
      SELECT TOP 1 *
      FROM dbo.Aplicativo_vw_Comercial_AlcadaUsuarioTeste
      WHERE Usuario = @usuario
    `);
  return r.recordset[0] || null;
}

export async function buscarMargemMinimaProdutoS22(pool, produto, fabricante) {
  const r = await pool.request()
    .input('produto', sql.Int, Number(produto))
    .input('fabricante', sql.VarChar(20), String(fabricante || '').trim())
    .query(`
      SELECT TOP 1 *
      FROM dbo.Aplicativo_vw_Comercial_MargemMinimaProdutoTeste
      WHERE CodProduto_ID = @produto
        AND CodFabricante_ID = @fabricante
    `);
  return r.recordset[0] || null;
}
