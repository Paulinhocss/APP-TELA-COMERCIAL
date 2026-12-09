/*
  CAPTURA XE - VENDA DEAK
  01 - Criar a sessao Extended Events "XE_Deak_Venda"

  O QUE FAZ:
  - Cria (ou recria) uma sessao XE no nivel do servidor, PARADA (nao inicia sozinha).
  - So OBSERVA: nao altera nenhuma tabela do banco deak nem do aplicacoes.
  - Grava os eventos em arquivos .xel numa pasta DO SERVIDOR SQL.

  PERMISSAO: ALTER ANY EVENT SESSION (ou sysadmin).

  ANTES DE RODAR:
  1) Crie a pasta @Pasta no SERVIDOR SQL (nao na sua maquina) e garanta que a conta
     do servico do SQL Server tem permissao de escrita nela.
  2) Preencha @Host / @App / @Login com o resultado do script 00.
     Preencha pelo menos @Host para nao misturar vendas de outros usuarios.

  MARCADORES DE ETAPA:
  Qualquer comando com o texto XE_MARCA tambem e capturado, de qualquer host/banco.
  Durante a venda, rode no SSMS:  SELECT 'XE_MARCA 03 - incluir itens';
  Isso divide a captura em etapas.
*/
USE master;
GO

DECLARE @Banco nvarchar(128) = N'deak';
DECLARE @Host  nvarchar(128) = N'';        -- ex.: N'VENDAS01'  (vazio = qualquer maquina)
DECLARE @App   nvarchar(128) = N'';        -- ex.: N'Deak.exe'  (vazio = qualquer programa)
DECLARE @Login nvarchar(128) = N'';        -- ex.: N'deak'      (vazio = qualquer login)
DECLARE @Pasta nvarchar(260) = N'C:\XE\';  -- pasta NO SERVIDOR SQL, terminando com \

------------------------------------------------------------------------------
DECLARE @q nvarchar(10) = N'''';
DECLARE @Filtro nvarchar(max) =
      N'(sqlserver.database_name = N' + @q + REPLACE(@Banco, @q, @q+@q) + @q
    + CASE WHEN @Host  <> N'' THEN N' AND sqlserver.client_hostname = N' + @q + REPLACE(@Host,  @q, @q+@q) + @q ELSE N'' END
    + CASE WHEN @App   <> N'' THEN N' AND sqlserver.client_app_name = N' + @q + REPLACE(@App,   @q, @q+@q) + @q ELSE N'' END
    + CASE WHEN @Login <> N'' THEN N' AND sqlserver.username = N'        + @q + REPLACE(@Login, @q, @q+@q) + @q ELSE N'' END
    + N') OR sqlserver.like_i_sql_unicode_string(sqlserver.sql_text, N' + @q + N'%XE_MARCA%' + @q + N')';

DECLARE @Acoes nvarchar(max) = N'ACTION (
        package0.event_sequence,
        sqlserver.session_id,
        sqlserver.transaction_id,
        sqlserver.database_name,
        sqlserver.client_hostname,
        sqlserver.client_app_name,
        sqlserver.username,
        sqlserver.sql_text)';

DECLARE @Sql nvarchar(max) = N'
IF EXISTS (SELECT 1 FROM sys.server_event_sessions WHERE name = N''XE_Deak_Venda'')
    DROP EVENT SESSION [XE_Deak_Venda] ON SERVER;

CREATE EVENT SESSION [XE_Deak_Venda] ON SERVER
-- chamadas de procedure / comandos parametrizados vindos do Deak
ADD EVENT sqlserver.rpc_completed (SET collect_data_stream = 0
    ' + @Acoes + N' WHERE (' + @Filtro + N')),
-- lotes de SQL "soltos" enviados pelo Deak
ADD EVENT sqlserver.sql_batch_completed (
    ' + @Acoes + N' WHERE (' + @Filtro + N')),
-- cada comando executado DENTRO de procedures, functions e TRIGGERS
ADD EVENT sqlserver.sp_statement_completed (
    ' + @Acoes + N' WHERE (' + @Filtro + N')),
-- erros (severidade 11+) e cancelamentos
ADD EVENT sqlserver.error_reported (
    ' + @Acoes + N' WHERE (severity >= 11 AND (' + @Filtro + N'))),
ADD EVENT sqlserver.attention (
    ' + @Acoes + N' WHERE (' + @Filtro + N'))
ADD TARGET package0.event_file (
    SET filename = N''' + REPLACE(@Pasta, @q, @q+@q) + N'XE_Deak_Venda.xel'',
        max_file_size = 100,
        max_rollover_files = 10)
WITH (
    MAX_MEMORY = 16 MB,
    EVENT_RETENTION_MODE = ALLOW_SINGLE_EVENT_LOSS,
    MAX_DISPATCH_LATENCY = 2 SECONDS,
    TRACK_CAUSALITY = ON,
    STARTUP_STATE = OFF);';

PRINT @Sql;          -- confira o comando gerado na aba Mensagens
EXEC sys.sp_executesql @Sql;

SELECT sessao = name, startup_state FROM sys.server_event_sessions WHERE name = N'XE_Deak_Venda';
GO
