// Criação do orçamento TESTE (grava somente nas tabelas TESTE).
// @ts-nocheck
const sql = require('mssql');
import { getPool } from '../db/conexao';
import { arred6, calcularMotorPrecoS21, quantidadeDeakPorApresentacao, quantidadeRespeitaMultiplo } from '../domain/motorPreco';
import { calcularItemRascunho, textoSeguro } from '../domain/rascunho';
import { compatibilidadeCor, temBitola } from '../domain/solicitacao';
import { buscarClienteCompleto } from '../repositories/clientes';
import { buscarCondicaoPagamento, buscarFormaPagamento, formaPermitidaParaCondicao } from '../repositories/pagamento';
import { buscarApresentacaoProduto, buscarPrecoCustoBase } from '../repositories/produtos';

export function registrarRotasOrcamentoTeste(app) {
app.post('/api/solicitacao/criar-orcamento-teste', async (req, res, next) => {
  try {
    const body = req.body || {};
    const clienteRecebidoInicial = body.cliente || {};
    const filialOrcamento = textoSeguro(clienteRecebidoInicial.filial, 2) || '01';
    const itensRecebidos = Array.isArray(body.itens) ? body.itens : [];
    if (!itensRecebidos.length) return res.status(400).json({ erro: 'Nenhum item foi enviado para o orçamento TESTE.' });

    const itens = itensRecebidos.map((item, idx) => {
      const produto = Number(item.CodProduto_ID);
      const fabricante = String(item.CodFabricante_ID || '').trim();
      // quantidade = unidade de venda/estoque que será gravada no Deak (ex.: MT)
      // quantidadeComercial = o que o vendedor informa na apresentação comercial
      //   ROLO_FIXO: MT confirmados (com sugestão derivada da solicitação e regra de mínimo/múltiplo); CARRETEL/BOBINA/METRO: metros; BLISTER/UNIDADE: peças.
      const quantidadeComercial = Number(item.quantidadeComercial ?? item.quantidade ?? 0);
      const quantidadeSolicitadaCliente = Number(item.quantidadeSolicitadaCliente ?? item.quantidadeSolicitada ?? item.quantidade ?? 0);
      const calc = calcularItemRascunho(item);
      const filialEstoque = String(item.FilialEstoque || '').trim();
      const empresaEstoque = String(item.EmpresaEstoque || '01').trim() || '01';
      if (!Number.isInteger(produto) || produto <= 0) throw Object.assign(new Error(`Linha ${idx + 1}: produto inválido.`), { status: 422 });
      if (!fabricante) throw Object.assign(new Error(`Linha ${idx + 1}: escolha o fornecedor/fabricante.`), { status: 422 });
      if (!filialEstoque) throw Object.assign(new Error(`Linha ${idx + 1}: escolha a filial de origem do estoque.`), { status: 422 });
      if (!(quantidadeComercial > 0)) throw Object.assign(new Error(`Linha ${idx + 1}: quantidade comercial inválida.`), { status: 422 });
      if (!(calc.precoReferencia > 0)) throw Object.assign(new Error(`Linha ${idx + 1}: informe/confirme o preço de referência.`), { status: 422 });
      return {
        ...item, ...calc,
        QuantidadeComercial: quantidadeComercial,
        QuantidadeSolicitadaCliente: quantidadeSolicitadaCliente,
        CodProduto_ID: produto,
        CodFabricante_ID: fabricante,
        EmpresaEstoque: empresaEstoque,
        FilialEstoque: filialEstoque,
        SolicitacaoCategoria: textoSeguro(item.SolicitacaoCategoria, 80),
        SolicitacaoBitola: Number(item.SolicitacaoBitola),
        SolicitacaoCor: textoSeguro(item.SolicitacaoCor, 40),
        NItem: idx + 1
      };
    });

    const pool = await getPool();

    // S1.5: o cliente precisa existir no cadastro real do Deak.
    const clienteRecebido = clienteRecebidoInicial;
    const cgcSelecionado = textoSeguro(clienteRecebido.cgc, 30);
    if (!cgcSelecionado) {
      throw Object.assign(new Error('Selecione um cliente real do Deak antes de criar o orçamento TESTE.'), { status: 422 });
    }
    const clienteReal = await buscarClienteCompleto(pool, cgcSelecionado);
    if (!clienteReal || !clienteReal.cadastro) {
      throw Object.assign(new Error('O cliente selecionado não foi localizado novamente no Deak.'), { status: 422 });
    }

    // S1.6.1: condição é escolhida primeiro; a forma precisa pertencer às formas oficiais vinculadas à condição e tudo é revalidado no Deak.
    const pagamentoRecebido = body.pagamento || {};
    const condPagtoIdSelecionado = textoSeguro(pagamentoRecebido.condPagtoId, 20);
    const fPagtoSelecionado = Number(pagamentoRecebido.fPagto);
    if (!condPagtoIdSelecionado) {
      throw Object.assign(new Error('Selecione a condição de pagamento antes de criar o orçamento TESTE.'), { status: 422 });
    }
    if (!Number.isInteger(fPagtoSelecionado) || fPagtoSelecionado <= 0) {
      throw Object.assign(new Error('Selecione a forma de pagamento antes de criar o orçamento TESTE.'), { status: 422 });
    }
    const condicaoPagamentoReal = await buscarCondicaoPagamento(pool, condPagtoIdSelecionado);
    if (!condicaoPagamentoReal) {
      throw Object.assign(new Error('A condição de pagamento selecionada não foi localizada novamente no Deak.'), { status: 422 });
    }
    const formaPagamentoReal = await buscarFormaPagamento(pool, fPagtoSelecionado);
    if (!formaPagamentoReal) {
      throw Object.assign(new Error('A forma de pagamento selecionada não foi localizada novamente no Deak.'), { status: 422 });
    }

    // S1.6.1: a forma precisa estar oficialmente vinculada à condição em CondPagamentoFormas.
    const formasPermitidas = Array.isArray(condicaoPagamentoReal.formasPermitidas)
      ? condicaoPagamentoReal.formasPermitidas
      : [];
    if (!formasPermitidas.length) {
      throw Object.assign(new Error(
        `A condição ${condicaoPagamentoReal.condPagtoId} (${condicaoPagamentoReal.descricao}) não possui forma de pagamento vinculada em CondPagamentoFormas.`
      ), { status: 422 });
    }
    const vinculoOk = await formaPermitidaParaCondicao(pool, condicaoPagamentoReal.condPagtoId, formaPagamentoReal.fPagto);
    if (!vinculoOk) {
      throw Object.assign(new Error(
        `A forma ${formaPagamentoReal.fPagto} (${formaPagamentoReal.descricao}) não é permitida para a condição ${condicaoPagamentoReal.condPagtoId} (${condicaoPagamentoReal.descricao}).`
      ), { status: 422 });
    }

    // S2.1.3.3: resolve apresentação/unidade oficial antes de preço e estoque.
    // A quantidade confirmada já está na unidade base do Deak.
    // ROLO_FIXO usa MT com mínimo/múltiplos oficiais; CARRETEL/BOBINA usam corte em MT;
    // BLISTER/UNIDADE é direto na unidade cadastrada.
    for (const item of itens) {
      const apresentacao = await buscarApresentacaoProduto(pool, item.CodProduto_ID, item.CodFabricante_ID);
      if (!apresentacao) {
        throw Object.assign(new Error(`Item ${item.NItem}: apresentação/unidade do produto não localizada no Deak.`), { status: 422 });
      }
      const tipo = String(apresentacao.TipoApresentacao || 'UNIDADE').trim().toUpperCase();
      const fator = Number(apresentacao.FatorConversaoVenda || 1);
      const qtMinVenda = Number(apresentacao.QtMinVenda || 0);
      const usaMultiplo = Number(apresentacao.QtMinVenda_Multiplo || 0) === 1;
      const multiploVenda = Number(apresentacao.MultiploVenda || (usaMultiplo ? qtMinVenda : 0));
      const quantidadeDeak = quantidadeDeakPorApresentacao(apresentacao, item.QuantidadeComercial);
      if (!(quantidadeDeak > 0)) {
        throw Object.assign(new Error(`Item ${item.NItem}: quantidade de venda inválida para a apresentação ${tipo}.`), { status: 422 });
      }
      if (qtMinVenda > 0 && quantidadeDeak + 0.000001 < qtMinVenda) {
        throw Object.assign(new Error(`Item ${item.NItem}: quantidade mínima para venda: ${qtMinVenda} ${apresentacao.UnidadeMedidaVnds || apresentacao.UnidadeMedida || ''}.`), { status: 422 });
      }
      if (usaMultiplo && multiploVenda > 0 && !quantidadeRespeitaMultiplo(quantidadeDeak, multiploVenda)) {
        throw Object.assign(new Error(`Item ${item.NItem}: produto deve ser vendido em múltiplos de ${multiploVenda} ${apresentacao.UnidadeMedidaVnds || apresentacao.UnidadeMedida || ''}.`), { status: 422 });
      }
      const calcRefeito = calcularItemRascunho({
        quantidade: quantidadeDeak,
        precoReferencia: item.precoReferencia,
        descontoPercentual: item.descontoPercentual,
      });
      Object.assign(item, calcRefeito);
      item.TipoApresentacao = tipo;
      item.FatorConversaoVenda = fator > 0 ? fator : 1;
      item.UnidadeMedida_ID = textoSeguro(apresentacao.UnidadeMedidaVnds || apresentacao.UnidadeMedida, 10);
      item.QtdeUnidadeCadastro = Number(apresentacao.QtdeUnidade || 0);
      item.QtMinVendaCadastro = Number(apresentacao.QtMinVenda || 0);
      item.QtMinVendaMultiploCadastro = Number(apresentacao.QtMinVenda_Multiplo || 0);
      item.MultiploVendaCadastro = Number(apresentacao.MultiploVenda || 0);
    }

    // S2.1: reconsulta o preço/custo base atual usando a FILIAL DO ORÇAMENTO,
    // e não a filial física escolhida para retirar estoque.
    // A simulação financeira é registrada para homologação; o preço confirmado pelo
    // vendedor continua editável nesta etapa.
    for (const item of itens) {
      const basePreco = await buscarPrecoCustoBase(pool, filialOrcamento, item.CodProduto_ID, item.CodFabricante_ID);
      if (!basePreco) {
        throw Object.assign(new Error(
          `Item ${item.NItem}: não existe preço/custo base em LPreco para a Filial do Orçamento ${filialOrcamento}, produto ${item.CodProduto_ID} e fabricante ${item.CodFabricante_ID}.`
        ), { status: 422 });
      }
      const motor = calcularMotorPrecoS21(basePreco, condicaoPagamentoReal.custoFinanc);
      if (!motor.valido) {
        throw Object.assign(new Error(`Item ${item.NItem}: motor S2.1 não pôde calcular o preço. ${motor.motivo}`), { status: 422 });
      }
      item.PrecoBaseDeak = motor.precoBase;
      item.PrecoCustoOri = motor.custoBase;
      item.MargemBaseDeak = motor.margemBase;
      item.CargaBasePercentual = motor.cargaBasePercentual;
      item.PrecoMotorS21 = motor.precoVendaFinal;
      item.PrecoCustoApuradoS21 = motor.precoCustoApurado;
      item.ListaPrecoS21 = motor.lista;
      item.EmpresaPreco = textoSeguro(basePreco.EmpresaPreco, 2);
      item.FilialPreco = textoSeguro(basePreco.FilialPreco, 2);
      item.PrecoDtAtu = basePreco.PrecoDtAtu || null;
      item.PrecoUsuario = textoSeguro(basePreco.PrecoUsuario, 50);
      item.DiferencaPrecoMotor = arred6(item.precoReferencia - item.PrecoMotorS21);
      item.PrecoMotorFoiUsado = Math.abs(item.DiferencaPrecoMotor) <= 0.00001 && Number(item.descontoPercentual || 0) === 0;
      item.PrecoCustoPersistir = item.PrecoMotorFoiUsado ? item.PrecoCustoApuradoS21 : null;
      item.MargemPersistir = item.PrecoMotorFoiUsado ? item.MargemBaseDeak : null;
    }

    // Validação server-side do PRODUTO. Não confiamos somente na seleção feita no navegador.
    // A bitola solicitada deve ser exatamente a mesma da descrição cadastrada.
    for (const item of itens) {
      const cat = await pool.request()
        .input('produto', sql.Int, item.CodProduto_ID)
        .input('fabricante', sql.VarChar(20), item.CodFabricante_ID)
        .query(`
          SELECT TOP 1 CodProduto_ID, CodFabricante_ID, DescricaoProduto, NomeFabricante, RefFabricante
          FROM dbo.Aplicativo_vw_Comercial_CatalogoProdutoFornecedorTeste
          WHERE CodProduto_ID = @produto AND CodFabricante_ID = @fabricante
        `);

      if (!cat.recordset.length) {
        throw Object.assign(new Error(`Item ${item.NItem}: produto/fabricante não localizado no catálogo.`), { status: 422 });
      }

      const cadastrado = cat.recordset[0];
      item.DescricaoProduto = cadastrado.DescricaoProduto;
      item.NomeFabricante = cadastrado.NomeFabricante;
      item.RefFabricante = cadastrado.RefFabricante;

      if (Number.isFinite(item.SolicitacaoBitola) && item.SolicitacaoBitola > 0) {
        if (!temBitola(cadastrado.DescricaoProduto, item.SolicitacaoBitola)) {
          throw Object.assign(new Error(
            `Item ${item.NItem}: bitola incompatível. Solicitado ${item.SolicitacaoBitola} mm, mas o produto selecionado é "${cadastrado.DescricaoProduto}".`
          ), { status: 422 });
        }
      }

      if (item.SolicitacaoCor) {
        const cor = compatibilidadeCor(cadastrado.DescricaoProduto, item.SolicitacaoCor);
        if (cor.temOutraCor && !cor.encontrouSolicitada) {
          throw Object.assign(new Error(
            `Item ${item.NItem}: cor incompatível. Solicitado ${item.SolicitacaoCor}, mas o produto selecionado é "${cadastrado.DescricaoProduto}".`
          ), { status: 422 });
        }
      }
    }

    // Validação server-side da filial escolhida. Não confiamos apenas no saldo exibido pelo navegador.
    for (const item of itens) {
      const estoque = await pool.request()
        .input('produto', sql.Int, item.CodProduto_ID)
        .input('fabricante', sql.VarChar(20), item.CodFabricante_ID)
        .input('empresa', sql.VarChar(2), item.EmpresaEstoque)
        .input('filial', sql.VarChar(2), item.FilialEstoque)
        .query(`
          SELECT TOP 1
            Empresa, Filial,
            ISNULL(EstoqueFisico,0) AS EstoqueFisico,
            ISNULL(SaldoVNDS,0) AS SaldoVNDS,
            ISNULL(SaldoEXPE,0) AS SaldoEXPE,
            ISNULL(EstoqueLiquido,0) AS EstoqueLiquido
          FROM dbo.Aplicativo_vw_Comercial_EstoqueDetalheTeste
          WHERE CodProduto_ID = @produto
            AND CodFabricante_ID = @fabricante
            AND Empresa = @empresa
            AND Filial = @filial
        `);

      if (!estoque.recordset.length) {
        throw Object.assign(new Error(`Item ${item.NItem}: filial ${item.FilialEstoque} não localizada para o produto/fabricante selecionado.`), { status: 422 });
      }

      const e = estoque.recordset[0];
      item.EstoqueFisico = Number(e.EstoqueFisico || 0);
      item.SaldoVNDS = Number(e.SaldoVNDS || 0);
      item.SaldoEXPE = Number(e.SaldoEXPE || 0);
      item.EstoqueLiquido = Number(e.EstoqueLiquido || 0);

      if (!(item.EstoqueLiquido > 0)) {
        throw Object.assign(new Error(`Item ${item.NItem}: a Filial ${item.FilialEstoque} está sem estoque líquido disponível.`), { status: 422 });
      }
      if (item.quantidade > item.EstoqueLiquido) {
        throw Object.assign(new Error(`Item ${item.NItem}: quantidade ${item.quantidade} superior ao estoque líquido ${item.EstoqueLiquido} da Filial ${item.FilialEstoque}.`), { status: 422 });
      }
    }

    const t = new sql.Transaction(pool);
    await t.begin(sql.ISOLATION_LEVEL.READ_COMMITTED);
    try {
      const totalLista = Number(itens.reduce((s, i) => s + i.totalLista, 0).toFixed(2));
      const totalNegociado = Number(itens.reduce((s, i) => s + i.totalNegociado, 0).toFixed(2));
      const cliente = body.cliente || {};
      const cadastroCliente = clienteReal.cadastro;
      const cgc = textoSeguro(cadastroCliente.cgc, 20);
      const nomeCliente = textoSeguro(cadastroCliente.nome, 150) || textoSeguro(cadastroCliente.fantasia, 150) || 'CLIENTE DEAK';
      const filial = filialOrcamento;
      const vendedor = textoSeguro(cliente.vendedor, 50) || textoSeguro(cadastroCliente.vendedor, 50) || 'TESTE_LOCAL';
      const atendente = textoSeguro(cliente.atendente, 50) || vendedor;
      const contatoNome = textoSeguro(cadastroCliente.contato, 150);
      const contatoTelefone = textoSeguro(cadastroCliente.telefone, 50);
      const enderecoEntrega = textoSeguro([cadastroCliente.endereco, cadastroCliente.numero].filter(Boolean).join(', '), 200);
      const bairroEntrega = textoSeguro(cadastroCliente.bairro, 100);
      const cidadeEntrega = textoSeguro(cadastroCliente.cidade, 100);
      const ufEntrega = textoSeguro(cadastroCliente.uf, 2);
      const cepEntrega = textoSeguro(cadastroCliente.cep, 10);

      const cab = await t.request()
        .input('Empresa', sql.VarChar(2), '01')
        .input('Filial', sql.VarChar(2), filial)
        .input('CGC', sql.VarChar(20), cgc)
        .input('NomeCliente', sql.VarChar(150), nomeCliente)
        .input('CodVendedor_ID', sql.VarChar(50), vendedor)
        .input('VendedorExt', sql.VarChar(50), atendente)
        .input('CondPagto_ID', sql.VarChar(20), condicaoPagamentoReal.condPagtoId)
        .input('FPagto', sql.Int, formaPagamentoReal.fPagto)
        .input('CustoFinanceiro', sql.Decimal(18,6), condicaoPagamentoReal.custoFinanc)
        .input('ContatoNome', sql.VarChar(150), contatoNome)
        .input('ContatoTelefone', sql.VarChar(50), contatoTelefone)
        .input('EnderecoEntrega', sql.VarChar(200), enderecoEntrega)
        .input('BairroEntrega', sql.VarChar(100), bairroEntrega)
        .input('CidadeEntrega', sql.VarChar(100), cidadeEntrega)
        .input('UFEntrega', sql.VarChar(2), ufEntrega)
        .input('CEPEntrega', sql.VarChar(10), cepEntrega)
        .input('VlrProdutos', sql.Decimal(18,2), totalLista)
        .input('VlrTotal', sql.Decimal(18,2), totalNegociado)
        .input('Status', sql.VarChar(20), 'RASC_SOLICITACAO')
        .input('UsuarioCriacao', sql.VarChar(50), 'TESTE_LOCAL')
        .input('Observacoes', sql.VarChar(sql.MAX), textoSeguro(body.observacoes, 4000))
        .query(`
          INSERT INTO dbo.Aplicativo_ComercialOrcamentoTeste
          (
            NumeroTeste, Empresa, Filial, CGC, NomeCliente,
            CodVendedor_ID, VendedorExt,
            CondPagto_ID, FPagto, CustoFinanceiro,
            ContatoNome, ContatoTelefone, EnderecoEntrega, BairroEntrega, CidadeEntrega, UFEntrega, CEPEntrega,
            VlrProdutos, VlrICMS, VlrPIS, VlrCOFINS, VlrIPI, VlrST, VlrFrete, VlrTotal,
            Status, UsuarioCriacao, Observacoes
          )
          OUTPUT INSERTED.Id
          VALUES
          (
            NULL, @Empresa, @Filial, @CGC, @NomeCliente,
            @CodVendedor_ID, @VendedorExt,
            @CondPagto_ID, @FPagto, @CustoFinanceiro,
            @ContatoNome, @ContatoTelefone, @EnderecoEntrega, @BairroEntrega, @CidadeEntrega, @UFEntrega, @CEPEntrega,
            @VlrProdutos, 0, 0, 0, 0, 0, 0, @VlrTotal,
            @Status, @UsuarioCriacao, @Observacoes
          )
        `);

      const orcamentoTesteId = Number(cab.recordset[0].Id);
      const numeroTeste = 900000000 + orcamentoTesteId;

      await t.request()
        .input('id', sql.Int, orcamentoTesteId)
        .input('numero', sql.Int, numeroTeste)
        .query(`UPDATE dbo.Aplicativo_ComercialOrcamentoTeste SET NumeroTeste=@numero WHERE Id=@id`);

      for (const item of itens) {
        await t.request()
          .input('OrcamentoTeste_ID', sql.Int, orcamentoTesteId)
          .input('NItem', sql.Int, item.NItem)
          .input('CodProduto_ID', sql.Int, item.CodProduto_ID)
          .input('CodFabricante_ID', sql.VarChar(20), item.CodFabricante_ID)
          .input('DescricaoProduto', sql.VarChar(500), textoSeguro(item.DescricaoProduto, 500))
          .input('NomeFabricante', sql.VarChar(200), textoSeguro(item.NomeFabricante, 200))
          .input('RefFabricante', sql.VarChar(150), textoSeguro(item.RefFabricante, 150))
          .input('UnidadeMedida_ID', sql.VarChar(10), textoSeguro(item.UnidadeMedida_ID, 10))
          .input('Quantidade', sql.Decimal(18,3), item.quantidade)
          .input('EmpresaEstoque', sql.VarChar(2), item.EmpresaEstoque)
          .input('FilialEstoque', sql.VarChar(2), item.FilialEstoque)
          .input('EstoqueFisico', sql.Decimal(18,3), item.EstoqueFisico)
          .input('EstoqueLiquido', sql.Decimal(18,3), item.EstoqueLiquido)
          .input('PrecoLista', sql.Decimal(18,6), item.PrecoBaseDeak)
          .input('PrecoUnitario', sql.Decimal(18,6), item.precoReferencia)
          .input('PrecoNegociado', sql.Decimal(18,6), item.precoNegociado)
          .input('PrecoTotal', sql.Decimal(18,2), item.totalLista)
          .input('PrecoDesconto', sql.Decimal(18,2), item.totalNegociado)
          .input('PorcDesconto', sql.Decimal(18,6), item.descontoPercentual ? -Math.abs(item.descontoPercentual) : 0)
          .input('PrecoCustoOri', sql.Decimal(18,6), item.PrecoCustoOri)
          .input('PrecoCusto', sql.Decimal(18,6), item.PrecoCustoPersistir)
          .input('Margem', sql.Decimal(18,6), item.MargemPersistir)
          .input('Observacao', sql.VarChar(sql.MAX),
            `S2.1.3: apresentação ${item.TipoApresentacao}; solicitado cliente ${item.QuantidadeSolicitadaCliente}; ` +
            `quantidade confirmada ${item.QuantidadeComercial}; referência apresentação ${item.FatorConversaoVenda}; quantidade Deak ${item.quantidade} ${item.UnidadeMedida_ID || ''}. ` +
            `S2.1: ${item.ListaPrecoS21}; preço base ${item.PrecoBaseDeak}; custo base ${item.PrecoCustoOri}; ` +
            `custo financeiro ${condicaoPagamentoReal.custoFinanc}%; motor ${item.PrecoMotorS21}; ` +
            `preço confirmado ${item.precoReferencia}; diferença ${item.DiferencaPrecoMotor}. ` +
            `${item.PrecoMotorFoiUsado ? 'Preço do motor aplicado.' : 'Preço manual/desconto: PrecoCusto e Margem não persistidos para não afirmar cálculo ainda não homologado.'} Motor ainda em homologação, sem generalização fiscal/partilha.`)
          .query(`
            INSERT INTO dbo.Aplicativo_ComercialOrcamentoItemTeste
            (
              OrcamentoTeste_ID, NItem, CodProduto_ID, CodFabricante_ID,
              DescricaoProduto, NomeFabricante, RefFabricante,
              UnidadeMedida_ID, Quantidade,
              EmpresaEstoque, FilialEstoque, EstoqueFisico, EstoqueLiquido,
              PrecoLista, PrecoUnitario, PrecoNegociado,
              PrecoTotal, PrecoDesconto, PorcDesconto,
              PrecoCustoOri, PrecoCusto, Margem,
              Observacao
            )
            VALUES
            (
              @OrcamentoTeste_ID, @NItem, @CodProduto_ID, @CodFabricante_ID,
              @DescricaoProduto, @NomeFabricante, @RefFabricante,
              @UnidadeMedida_ID, @Quantidade,
              @EmpresaEstoque, @FilialEstoque, @EstoqueFisico, @EstoqueLiquido,
              @PrecoLista, @PrecoUnitario, @PrecoNegociado,
              @PrecoTotal, @PrecoDesconto, @PorcDesconto,
              @PrecoCustoOri, @PrecoCusto, @Margem,
              @Observacao
            )
          `);
      }

      await t.request()
        .input('OrcamentoTeste_ID', sql.Int, orcamentoTesteId)
        .input('Acao', sql.VarChar(50), 'CRIAR_RASC_SOLICITACAO')
        .input('Usuario', sql.VarChar(50), 'TESTE_LOCAL')
        .input('Descricao', sql.VarChar(sql.MAX), `Rascunho ${numeroTeste} criado a partir de solicitação importada.`)
        .input('DadosJson', sql.VarChar(sql.MAX), JSON.stringify({
          numeroTeste,
          itens: itens.length,
          totalLista,
          totalNegociado,
          cliente: {
            cgc, nomeCliente, fantasia: cadastroCliente.fantasia, vendedor, atendente,
            enderecoEntrega, bairroEntrega, cidadeEntrega, ufEntrega, cepEntrega
          },
          pagamento: {
            condPagtoId: condicaoPagamentoReal.condPagtoId,
            condicao: condicaoPagamentoReal.descricao,
            custoFinanc: condicaoPagamentoReal.custoFinanc,
            parcelasDias: condicaoPagamentoReal.parcelasDias,
            fPagto: formaPagamentoReal.fPagto,
            forma: formaPagamentoReal.descricao
          },
          motorPrecoS21: {
            escopo: 'SEM_PARTILHA_EM_HOMOLOGACAO',
            filialOrcamento,
            custoFinanc: condicaoPagamentoReal.custoFinanc,
            itens: itens.map(i => ({
              nItem: i.NItem,
              produto: i.CodProduto_ID,
              fabricante: i.CodFabricante_ID,
              apresentacao: i.TipoApresentacao,
              unidadeVenda: i.UnidadeMedida_ID,
              quantidadeSolicitadaCliente: i.QuantidadeSolicitadaCliente,
              quantidadeComercial: i.QuantidadeComercial,
              fatorConversao: i.FatorConversaoVenda,
              quantidadeDeak: i.quantidade,
              empresaPreco: i.EmpresaPreco,
              filialPreco: i.FilialPreco,
              lista: i.ListaPrecoS21,
              precoBase: i.PrecoBaseDeak,
              custoBase: i.PrecoCustoOri,
              margemBase: i.MargemBaseDeak,
              cargaBasePercentual: i.CargaBasePercentual,
              precoMotor: i.PrecoMotorS21,
              custoApurado: i.PrecoCustoApuradoS21,
              precoConfirmado: i.precoReferencia,
              diferenca: i.DiferencaPrecoMotor,
              motorAplicadoSemDesconto: i.PrecoMotorFoiUsado
            }))
          },
          origensEstoque: itens.map(i => ({
            nItem: i.NItem,
            produto: i.CodProduto_ID,
            fabricante: i.CodFabricante_ID,
            empresa: i.EmpresaEstoque,
            filial: i.FilialEstoque,
            estoqueLiquido: i.EstoqueLiquido,
            quantidade: i.quantidade,
            unidadeVenda: i.UnidadeMedida_ID,
            quantidadeComercial: i.QuantidadeComercial,
            apresentacao: i.TipoApresentacao
          }))
        }))
        .query(`
          INSERT INTO dbo.Aplicativo_ComercialOrcamentoLogTeste
            (OrcamentoTeste_ID, Acao, Usuario, Descricao, DadosJson)
          VALUES
            (@OrcamentoTeste_ID, @Acao, @Usuario, @Descricao, @DadosJson)
        `);

      await t.commit();
      res.status(201).json({
        ok: true,
        numeroTeste,
        orcamentoTesteId,
        itens: itens.length,
        totalLista,
        totalNegociado,
        pagamento: {
          condPagtoId: condicaoPagamentoReal.condPagtoId,
          condicao: condicaoPagamentoReal.descricao,
          custoFinanc: condicaoPagamentoReal.custoFinanc,
          fPagto: formaPagamentoReal.fPagto,
          forma: formaPagamentoReal.descricao
        },
        mensagem: `Orçamento TESTE ${numeroTeste} criado com sucesso.`
      });
    } catch (err) {
      try { await t.rollback(); } catch (_) {}
      throw err;
    }
  } catch (err) { next(err); }
});
// ===== fim S1.3 =====

// ===== fim S1 =====
}
