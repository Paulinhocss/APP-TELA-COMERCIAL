# Captura do SQL do Deak durante uma venda (Extended Events)

Objetivo: registrar todo o SQL que o Deak executa numa venda completa (orçamento → pedido/venda → faturamento) para mapear tabelas, procedures, triggers e a ordem dos INSERT/UPDATE. A sessão XE **só observa**: nenhum script desta pasta grava nas tabelas do `deak` ou do `aplicacoes`.

> ⚠️ A venda de teste é feita **pelo próprio Deak** e, portanto, grava no banco dele. Prefira uma base de homologação do Deak, se existir. Se for em produção, use uma venda real que já ia acontecer, ou uma venda de teste que vocês saibam cancelar pelo procedimento normal do Deak (e, se quiser, capture o cancelamento também, como uma segunda rodada).

## Arquivos

**Atalho:** `CAPTURA_COMPLETA.sql` faz tudo num arquivo só (descobrir conexões, criar a sessão, capturar 15 min, parar, ler a captura e apagar a sessão). As instruções estão no cabeçalho dele. Os arquivos abaixo são a versão passo a passo.

| Arquivo | Para quê |
|---|---|
| `00_descobrir_conexao_deak.sql` | Descobre host, programa e login com que o Deak conecta |
| `01_criar_sessao_xe.sql` | Cria a sessão `XE_Deak_Venda` (parada), filtrada por banco e pelas máquinas/logins dos vendedores |
| `02_iniciar_parar_sessao.sql` | Inicia a captura por 15 minutos com parada automática; marcadores, conferência e parada manual |
| `03_ler_captura.sql` | Lê os `.xel` como tabela, em ordem cronológica |
| `04_exportar_csv.ps1` | Exporta a captura para `captura_venda_deak.csv` |

## Preparação (uma vez, ~10 min)

Vendedores escutados nesta rodada: **ANDRESSA** e **ANDERSON C**.

1. Peça para os dois deixarem o Deak aberto.
2. No SSMS, rode `00_descobrir_conexao_deak.sql` e anote `host_name`, `program_name` e `login_name` das máquinas deles. O script também procura os nomes deles nas conexões e confirma o cadastro em `deak.dbo.Usuario`.
   - Normalmente o Deak conecta ao SQL com um login único para todos, então o que separa os vendedores é a **máquina** (`@Hosts`).
   - Se os dois usam o mesmo servidor de terminal (RDP), o host será o mesmo para todos: nesse caso me avise, porque a separação terá que ser feita na análise.
3. No **servidor SQL**, crie a pasta `C:\XE\` (ou outra) com permissão de escrita para a conta do serviço do SQL Server.
4. Em `01_criar_sessao_xe.sql`, preencha `@Hosts` com as duas máquinas separadas por vírgula (ex.: `N'VENDAS-ANDRESSA,VENDAS-ANDERSON'`), e se fizer sentido `@Apps` e `@Logins`. Ajuste `@Pasta` se mudou. Rode o script.

## Roteiro da captura

Abra `02_iniciar_parar_sessao.sql` numa aba do SSMS e rode o bloco [A]: a captura liga, fica 15 minutos e **para sozinha** (não cancele essa aba; para parar antes, use o bloco [D] em outra aba). Combine com os vendedores para fazerem a venda dentro desses 15 minutos. Numa segunda aba, antes de cada etapa, rode a linha de marcador com o número/nome da etapa (ex.: `SELECT 'XE_MARCA 03 - incluir itens';`). Faça cada etapa com calma e espere a tela terminar antes do próximo marcador.

| Marca | Etapa no Deak |
|---|---|
| 00 | Iniciar a captura (bloco A, já grava este marcador) |
| 01 | Abrir a tela de orçamento/venda |
| 02 | Selecionar o cliente |
| 03 | Incluir 2 ou 3 itens (de fabricantes diferentes, se possível) |
| 04 | Alterar a quantidade de um item e aplicar desconto em outro |
| 05 | Excluir um item |
| 06 | Escolher forma e condição de pagamento |
| 07 | Gravar o orçamento |
| 08 | Transformar o orçamento em pedido/venda |
| 09 | Confirmar/finalizar a venda (baixa de estoque, financeiro) |
| 10 | Faturar / emitir a nota (se fizer parte do fluxo de vocês) |
| 11 | Imprimir o que normalmente se imprime |
| 99 | Automático após 15 min (ou bloco D para parar antes) |

Se o fluxo de vocês for diferente (venda direta sem orçamento, por exemplo), siga o fluxo real e só ajuste o texto dos marcadores. Anote qualquer coisa estranha que aparecer na tela, com o número da etapa. Anote também o **número do orçamento e do pedido** gerados: eles ajudam a achar os INSERTs certos na análise.

## Coleta

No PowerShell, em `C:\APP-TELA-COMERCIAL\docs\captura-xe-venda`:

```powershell
.\04_exportar_csv.ps1 -Servidor NOME_DO_SERVIDOR_SQL
# ou, com login SQL:
.\04_exportar_csv.ps1 -Servidor NOME_DO_SERVIDOR_SQL -Usuario USUARIO -Senha "SENHA"
```

Envie na thread o `captura_venda_deak.csv` (compacte em .zip se ficar grande) e as anotações. O CSV pode conter dados de cliente/preço da venda: ele **não** deve ser commitado no repositório.

## Análise (próximo passo)

Com o CSV, será documentado em `ANALISE-VENDA.md`:
- sequência por etapa (marcadores) e por transação;
- tabelas lidas e gravadas, procedures e triggers envolvidas;
- ordem dos INSERT/UPDATE/DELETE e de onde vêm as chaves (sequenciais, numeração de documento);
- o que isso significa para gravar orçamentos a partir da Tela Comercial no futuro.
