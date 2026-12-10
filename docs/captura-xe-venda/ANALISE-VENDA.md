# Análise da captura XE: venda no Deak (10/12/2026)

**Fonte:** captura Extended Events no SRV-CPL-005 (DKMenu e VendasCaixa.exe), 6D exportada com os spids 245, 197, 145, 341, 313, 385, 101 e 79, janela das 11:24 às 11:35. São 319.577 eventos.
**Limite:** só sobraram os últimos ~10 minutos da captura, porque os arquivos .xel encheram (10 × 200 MB) e o SQL Server descartou os mais antigos. O DAVI não aparece. O MATHEUS aparece só citado em consultas, sem gravações.

> Dados de cliente (CNPJ, telefone) aparecem abaixo trocados por `<cnpj>` / `<fone>`.

## 1. Como o Deak conversa com o SQL Server

- **Um login só (`deak`) para todo mundo**, todos pelo SRV-CPL-005. O usuário real só aparece no texto do SQL, por exemplo em `UsuarioLog` e `StatusPedido`.
- **O mesmo spid passa por vários usuários.** O spid 313, por exemplo, também foi usado por FELIPE AUG, o 341 pela LIDIA, o 145 pelo CARLOS VIT, o 385 pelo OTAVIO A e o 101 pela ADRIANASIL. Por isso o spid sozinho não identifica o vendedor. O que identifica é o `insert UsuarioLog values('<USUARIO>', ...)`.
- **Leitura por cursor de servidor (ODBC/ADO):** são 116 mil `sp_cursorfetch`, 21 mil `sp_cursoropen` e 21 mil `sp_cursorclose`. Cada SELECT abre um cursor, e a leitura é feita linha a linha.
- **Gravação por SQL montado como texto, sem procedures** (`sql_batch_completed`), com os valores concatenados direto no comando: `INSERT INTO ORCAMENTO VALUES (...)`, sem lista de colunas.
- **A transação é aberta pelo cliente:** `set implicit_transactions on` → INSERT/UPDATE → `IF @@TRANCOUNT > 0 COMMIT TRAN` → `set implicit_transactions off`.
- **Parâmetros de comportamento** vêm da tabela `TABEL` (`CONTROLE`/`CHAVE`/`OBJETO` → `VALOR`), consultada centenas de vezes por tela. Exemplos: `PERSONALIZACAO / ORCAMENTO / SALVA ORCAMENTO` e `CALCULA DIFAL-ST`.
- **Permissões:** cada verificação de permissão grava uma linha em `UsuarioLog` (`Sistema`, `SubSistema`, `Rotina`, `SIM`/`NAO`). Quando o resultado é `NAO`, aparece antes um `SELECT * FROM ROTINA WHERE Sistema=... and SubSistema=... and Rotina=...`. Isso dá o mapa completo das permissões que a tela comercial terá de respeitar.

## 2. Inclusão de orçamento: ANDERSON C, orçamento 836595 (spid 245)

Sequência real das telas, a partir do `UsuarioLog`:

1. **11:26:23** `CADASTROS/CLIENTES/PESQUISAR` e `INCLUSAO`: escolha do cliente.
2. **11:26:25** permissões do cabeçalho: `TIPO DE FRETE`, `DATAVALIDADE`, `ALTERA/ICM SOBRE IPI`, `ALTERA/CUSTO FINANC`, `VENDEDOREXTERNO`, `PAGAMENTO`, `ALTERA/TRANSPORTADORA`, `CONTATO`.
3. **11:27:22 a 11:29:47** itens. Para cada item: `ANEXA/VERINDICE`, `PRECOUNIT`, `VERMARGEMLISTAS`, `ALTERAR DESCONTO`, `VERLISTA/2/3`, `VERCUSTO`, `VERCUSTOMEDIO`, `IMPOSTOS`, `VERMARGEM`, `TRIBUTO`, `VER PRECO CLIENTE`, `CONCEDER DESCONTO EM PROMOÇÃO` e `FOCUS PRECOFINAL`. Foram 4 itens.
4. **11:29:56 a 11:30:02** validações antes de gravar, todas por leitura:
   - impostos e regras fiscais: `FILIAIS`, `NATOPERACAO`, `NATTRIBUTACAO` (NOPER 5.102 e 5.405, SP→SP), `Estados` (ICMS/FCP), `CNAECARGAMEDIA` e `TABEL` (DIFAL, FCP, PIS/COFINS);
   - `ProdutoFabrica` de cada item (peso e preço por peso), lido duas vezes;
   - `Usuario` ativo, `CLIENTES`, `TipoPrioridade`, `Municipios`;
   - outros orçamentos em aberto do cliente: `SELECT * FROM ORCAMENTO WHERE CGC = '<cnpj>' AND STATUS = 'AB'`;
   - `contato`, `CONDPAGAMENTO` (cond. '008') e `NATTRIBUTACAO`.
5. **11:30:02.687 número do orçamento:** `SELECT MAX(CODORCAMENTO_ID) TOTAL FROM ORCAMENTO`. O próximo número é MAX + 1, calculado **fora da transação**.
6. **11:30:02.764 a 11:30:03.132 gravação (uma transação):**
   ```sql
   set implicit_transactions on
   INSERT INTO ORCAMENTO VALUES (836595, '<cnpj>', 'ANDERSON C', getdate(), '12/10/2026', '12/10/2026',
          '008', 'AB', 1, 'J', '001', 'ANDERSON C', '', '', '', 'EVERTON', '<fone>', '', '2', 'ANDERSON C',
          '0', '0', '', '5.102', ... endereço de entrega ...)
   INSERT INTO ORCAMENTOITEM VALUES (836595, 3195, '00736', 'PC', 300, 0.300641, 90.19, 72.48, -19.642,
          'A', '', '', 300, '0', 0, 0, 0, 18, 0, null, 1, 1 /*NItem*/, 119.346, '5.102', '01', ...)
   -- ... um INSERT por item (NItem 1..4)
   Insert Into UsuarioOrcamento Values ('ANDERSON C', 836595, GetDate())
   INSERT INTO MENSAGEM VALUES (836595, getdate(), 'ANDERSON C', 'ANDERSON C',
          'Data prevista de fechamento da proposta: 836595 alcançada', '', 'F', '12/14/2026', 'N', 'ORCAMENTO')
   IF @@TRANCOUNT > 0 COMMIT TRAN
   set implicit_transactions off
   ```
7. **Depois do commit, fora da transação:**
   - `Delete From OrcamentoItemLance Where CodOrcamento_ID = 836595`, repetido 7 vezes;
   - `INSERT INTO STATUSPEDIDO VALUES (836595, '01', Getdate(), Getdate(), 'Orçamento incluído pelo usuário: <NOME>', 'ANDERSON C')`;
   - questionário do orçamento: `insert into OrcamentoResposta values ('Orçamento', '<pergunta>', 836595, '<resposta>')`, por exemplo `4 - OPERACAO COMERCIAL = TELEVENDAS` e `CLASSIFIQUE ... CHANCES DE FECHAR = 30 % POUCA CHANCE`.
8. **11:30:27** recálculo de custo: um INSERT múltiplo em `STATUSPEDIDO` com status `'05'` (`Custo alterado de: X para: Y - Produto: N`), que falhou com **PK duplicada**. Em seguida o Deak tentou abrir um cursor `select * from INSERT INTO ...`, que deu erro 156. É um bug do próprio Deak e não impediu o orçamento.
9. O orçamento ficou com `STATUS = 'AB'` (aberto). Nesta janela ele não virou pedido.

### Trigger em `OrcamentoResposta`

Cada `insert into OrcamentoResposta` dispara comandos dentro do servidor (`sp_statement_completed`), e o lote reporta 3.942 linhas afetadas por **um** insert. Isso indica um trigger que roda vários `UPDATE ORCAMENTO / ORCAMENTOITEM SET NOPER=..., Codtributo=...` conforme a pergunta (`2-TRAN...`, `5-TROCAR FILIAL`, `6-REMESSA PROD 5.116`, `7-REMESSA PROD 6.116`, `8-REM...`, `9-REM...`, `3- CORRIGIR MARGEM VENDA FUTURA`).
**Atenção:** o `WHERE` desses UPDATEs não filtra o orçamento que acabou de ser inserido. Ele atualiza **todos** os orçamentos que têm aquela resposta (2.060 linhas num único UPDATE). Vale confirmar no código do trigger (`sp_helptext`) e avisar a Dataex.

## 3. Cancelamento de orçamento: ANDRESSA (spid 197)

Ela cancelou três orçamentos: 836025 (11:30:50), 836248 (11:31:32) e 831502 (11:33:15). O fluxo foi o mesmo nos três:

1. Abrir o orçamento (`ALTERA/PROPRIO`) e conferir `OrcamentoVinculado`, `STATUSPEDIDO` (3E/40 em aberto) e `TABEL` (`BLOQUEAR ALTERACAO`).
2. `ITEM CANCELAR / COMPRA CASADA` e as leituras de `ORCAMENTO` (status `AB`), `CompraRequisicao`/`CompraPedido`.
3. Gravação numa transação:
   ```sql
   Delete from compracotacao where ... in (select ... from comprarequisicao where CODORCAMENTO_ID = N and pedido/troca vazios)
   Delete from comprarequisicao where CODORCAMENTO_ID = N
   DELETE FROM ORCAMENTOITEMLOTE    WHERE FATURADO = 'N' AND CODORCAMENTO_ID = N
   DELETE FROM ORCAMENTOITEMPOSICAO WHERE FATURADO = 'N' AND CODORCAMENTO_ID = N
   INSERT INTO MENSAGEM VALUES (N, getdate(), 'ANDRESSA', 'ANDRESSA', 'CANCELAMENTO DO ORÇAMENTO REALIZADO POR: <NOME>', ...)
   UPDATE ORCAMENTOITEM SET QTDEFALTA = 0 WHERE CODORCAMENTO_ID = N
   INSERT INTO ORCTOCANCELADO SELECT CodOrcamento_Id, 'ITEM CANCELADO', CodProduto_Id, CodFabricante_Id, '', 'ANDRESSA', getdate(), NItem
          FROM OrcamentoItem WHERE CodOrcamento_Id = N AND Status NOT IN ('C','E') AND (Qtdeaprovada - Qtdeatendida) > 0 AND QTDEFALTA = 0
   UPDATE ORCAMENTOITEM SET STATUS = 'C' WHERE CODORCAMENTO_ID = N AND Status NOT IN ('C','E') AND ...
   UPDATE ORCAMENTO SET STATUS = 'CN' WHERE CODORCAMENTO_ID = N
   INSERT INTO STATUSPEDIDO VALUES (N, '02', Getdate(), Getdate(), 'Cancelamento do orçamento: ITEM CANCELADO - ', 'ANDRESSA')
   COMMIT
   ```
4. Ao reabrir a tela, o Deak recalcula o crédito do cliente: `CLIENTESCREDITO`, `Cobranca`, `Pagamento`, `CRCheques`, `Clientesfinanceiro` e o total de orçamentos em aberto.

## 4. Separação e envio para faturamento: OTAVIO A (spid 385, contexto)

Ele não é um dos vendedores escutados, mas mostra a etapa seguinte ao orçamento:

- O pedido passa pelos status em `STATUSPEDIDO`: `'08'` (tempo de separação) → `'3A'` encerrado → `'3E'` aberto → ... → `'40'` (enviado para faturar).
- Em cada item, numa transação:
  - `Update EstoqueDeposito Set Quantidade = Quantidade + (q)` no local `EXPE`, com `insert EstoqueHistorico ('Pedido', N, ..., 'Faturamento')`;
  - o mesmo no local `VNDS`;
  - `Update OrcamentoItemPosicao Set Separado = 'S'`;
  - `INSERT INTO STATUSPEDIDO ('01', 'Atualizado campo Separado = S ...')` e `insert EstoqueHistorico (... 'Separacao Alterar - EnviaParaFatura')`.
- No final, `INSERT INTO STATUSPEDIDO VALUES (N, '40', Getdate(), null, '', null)` e o COMMIT.

## 5. Tabelas envolvidas

| Grava | Lê (principais) |
|---|---|
| ORCAMENTO, ORCAMENTOITEM, UsuarioOrcamento, MENSAGEM, STATUSPEDIDO, OrcamentoResposta (+ trigger), OrcamentoItemLance, UsuarioLog | TABEL, ROTINA, Usuario, UsuarioClientes, UsuarioRegiao, CLIENTES, ClienteVendedor, contato, Filiais, NATOPERACAO, NATTRIBUTACAO, Estados, CNAECARGAMEDIA, Municipios, ProdutoFabrica, CONDPAGAMENTO, CondPagamentoFormas, ClientesFormaPagto, VW_Deak_FormaPagamento, Transportadora, TipoPrioridade, Campanha/CampanhaClientes, OrcamentoVinculado, OrcamentoRevisao, PedidoExterno |
| Cancelamento: compracotacao, comprarequisicao, ORCAMENTOITEMLOTE, ORCAMENTOITEMPOSICAO, ORCTOCANCELADO | Crédito: CLIENTESCREDITO, Cobranca, Pagamento, CRCheques, Clientesfinanceiro |
| Separação: EstoqueDeposito, EstoqueHistorico, OrcamentoItemPosicao, SeparacaoAutomaticaUsuario | |

## 6. Erros vistos

- **8152 (texto truncado)** em `insert UsuarioLog (... 'CRIADO POR OUTRO VENDEDOR e FATURADO' ...)`: a rotina tem mais caracteres do que a coluna aceita. O log dessa verificação de permissão se perde, mas a tela segue normalmente.
- **2627 (PK duplicada em StatusPedido)** e **156** no recálculo de custo (item 2.8).

## 7. O que isso significa para a Tela Comercial

1. **Gravar um orçamento exige reproduzir a transação do item 2.6**, na mesma ordem e com os mesmos complementos: `UsuarioOrcamento`, `MENSAGEM`, `STATUSPEDIDO '01'` e o questionário em `OrcamentoResposta`, que aciona o trigger. Os INSERTs sem lista de colunas precisam ser traduzidos para INSERTs com colunas nomeadas, a partir do schema de `ORCAMENTO` e `ORCAMENTOITEM`.
2. **Numeração:** `MAX(CODORCAMENTO_ID)+1` fora da transação permite que duas gravações simultâneas peguem o mesmo número. A Tela Comercial deve obter o número dentro da transação (`UPDLOCK, HOLDLOCK`) ou combinar com a Dataex uma forma segura.
3. **Permissões:** os pares `Sistema/SubSistema/Rotina` do `UsuarioLog` são a lista do que a tela precisa checar e registrar.
4. **Regras fiscais e parâmetros** vêm de `TABEL` + `NATOPERACAO`/`NATTRIBUTACAO`. A tela comercial já lê parte disso pelas views do `aplicacoes`.
5. Continua valendo a regra desta fase: **nada é gravado no `deak`**. Este documento serve para desenhar a gravação futura, que será homologada com a Dataex.

## Próximas capturas sugeridas

- Uma captura curta, de 10 a 15 minutos, filtrada só pelos spids do vendedor (`@Spids`) ou com `sp_statement_completed` desligado, para pegar a venda **inteira**: orçamento → pedido → faturamento.
- Ler a definição do trigger de `OrcamentoResposta` e o schema de `ORCAMENTO`/`ORCAMENTOITEM` (somente leitura).
