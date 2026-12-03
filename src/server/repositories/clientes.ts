// S1.5: cliente real do Deak (somente leitura).
// @ts-nocheck
const sql = require('mssql');
import { textoSeguro } from '../domain/rascunho';

// ===== S1.5 · Cliente real do Deak =====
export function pickAny(obj, nomes, fallback = null) {
  if (!obj) return fallback;
  const keys = Object.keys(obj);
  const map = new Map(keys.map(k => [String(k).toLowerCase(), k]));
  for (const nome of nomes) {
    const real = map.get(String(nome).toLowerCase());
    if (real !== undefined) {
      const v = obj[real];
      if (v !== null && v !== undefined && String(v).trim() !== '') return v;
    }
  }
  return fallback;
}

export function normalizarCliente(row) {
  if (!row) return null;
  const cgc = String(pickAny(row, ['CGC','Cgc','CPF_CNPJ','CNPJCPF'], '') || '').trim();
  return {
    cgc,
    nome: textoSeguro(pickAny(row, ['Nome','NOME','RazaoSocial','Razao_Social']), 150),
    fantasia: textoSeguro(pickAny(row, ['Apelido','Fantasia','NomeFantasia','Nome_Fantasia']), 150),
    codigoExterno: textoSeguro(pickAny(row, ['CodigoExterno','CodExterno','Codigo_Externo']), 60),
    vendedor: textoSeguro(pickAny(row, ['CodVendedor_ID','CodVendedor','Vendedor_ID','Vendedor','CodVend']), 50),
    telefone: textoSeguro(pickAny(row, ['Telefone','Fone','Fone1','Tel','Telefone1','ContatoFone']), 60),
    email: textoSeguro(pickAny(row, ['Email','E-mail','EMail','EmailNFe']), 160),
    contato: textoSeguro(pickAny(row, ['Contato','NomeContato','ContNome']), 150),
    endereco: textoSeguro(pickAny(row, ['Endereco','EndRes','Logradouro','Endereço']), 200),
    numero: textoSeguro(pickAny(row, ['Numero','NumRes','NumeroEndereco']), 30),
    complemento: textoSeguro(pickAny(row, ['Complemento','ComplRes']), 100),
    bairro: textoSeguro(pickAny(row, ['Bairro','BaiRes']), 100),
    cidade: textoSeguro(pickAny(row, ['Cidade','CidRes','Municipio']), 100),
    uf: textoSeguro(pickAny(row, ['EstRes','Estado','UF','UfRes']), 2),
    cep: textoSeguro(pickAny(row, ['CEP','Cep','CepRes']), 12),
  };
}

export async function buscarClienteCompleto(pool, cgc) {
  const r = await pool.request()
    .input('cgc', sql.VarChar(30), String(cgc || '').trim())
    .query(`
      SELECT TOP 1 *
      FROM dbo.Aplicativo_vw_Comercial_ClientesTeste
      WHERE CGC = @cgc
    `);
  if (!r.recordset.length) return null;
  const cadastro = normalizarCliente(r.recordset[0]);

  const cr = await pool.request()
    .input('cgc', sql.VarChar(30), String(cgc || '').trim())
    .query(`
      SELECT TOP 1 *
      FROM dbo.Aplicativo_vw_Comercial_ClienteCreditoTeste
      WHERE CGC = @cgc
    `);

  const c = cr.recordset[0] || {};

  // S1.6: sugestão comercial baseada no último orçamento real do cliente.
  // É apenas sugestão visual: o usuário ainda precisa confirmar condição e forma de pagamento.
  let ultimaCondicao = null;
  try {
    const uc = await pool.request()
      .input('cgc', sql.VarChar(30), String(cgc || '').trim())
      .query(`
        SELECT TOP 1 *
        FROM dbo.Aplicativo_vw_Comercial_ClienteUltimaCondicaoTeste
        WHERE CGC = @cgc
      `);
    if (uc.recordset.length) {
      const u = uc.recordset[0];
      ultimaCondicao = {
        codOrcamento: Number(u.CodOrcamento_ID || 0),
        condPagtoId: u.CondPagto_ID == null ? null : String(u.CondPagto_ID),
        condPagtoDescricao: u.CondPagtoDescricao || null,
        custoFinanc: Number(u.CustoFinanc || 0),
        fPagto: u.FPagto == null ? null : Number(u.FPagto),
        formaPagamentoDescricao: u.FormaPagamentoDescricao || null
      };
    }
  } catch (_) {
    // Mantém compatibilidade caso o SQL S1.6 ainda não tenha sido executado.
  }

  return {
    cadastro,
    credito: {
      limite: Number(c.LimiteCredito || 0),
      validade: c.ValidadeCredito || null,
      dataAtualizacao: c.DataAtualizacaoCredito || null,
      diasAtrasoCadastro: Number(c.DiasAtrasoCadastro || 0),
      valorEmAberto: Number(c.ValorEmAberto || 0),
      valorVencido: Number(c.ValorVencido || 0),
      titulosVencidos: Number(c.QtdeTitulosVencidos || 0),
      pedidosEmAberto: Number(c.PedidosEmAberto || 0),
      ultimaNF: c.UltimaNF || null,
      observacao: 'Consulta complementar. A análise/aprovação de crédito pertence à ferramenta específica de Análise de Crédito.'
    },
    ultimaCondicao
  };
}
