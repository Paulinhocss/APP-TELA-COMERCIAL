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
  2) Preencha @Hosts / @Apps / @Logins com o resultado do script 00.
     Preencha pelo menos @Hosts (maquinas dos vendedores) para nao misturar outros usuarios.
     Cada lista aceita varios valores separados por virgula (OR entre eles).

  MARCADORES DE ETAPA:
  Qualquer comando com o texto XE_MARCA tambem e capturado, de qualquer host/banco.
  Durante a venda, rode no SSMS:  SELECT 'XE_MARCA 03 - incluir itens';
  Isso divide a captura em etapas.
*/
USE master;
GO

DECLARE @Banco  nvarchar(128) = N'deak';
-- Listas separadas por virgula. Vazio = nao filtra por aquele item.
-- Vendedores ANDRESSA e ANDERSON C: coloque aqui as MAQUINAS deles (host_name do script 00).
-- Se o Deak conectar com um login SQL proprio por usuario, use @Logins em vez de @Hosts.
DECLARE @Hosts  nvarchar(max) = N'';        -- ex.: N'VENDAS-ANDRESSA,VENDAS-ANDERSON'
DECLARE @Apps   nvarchar(max) = N'';        -- ex.: N'Deak.exe'
DECLARE @Logins nvarchar(max) = N'';        -- ex.: N'ANDRESSA,ANDERSON C'
DECLARE @Pasta  nvarchar(260) = N'C:\XE\';  -- pasta NO SERVIDOR SQL, terminando com \

------------------------------------------------------------------------------
DECLARE @q nvarchar(10) = N'''';

-- monta "(campo = N'a' OR campo = N'b')" para cada lista preenchida
DECLARE @Listas TABLE (campo nvarchar(60), lista nvarchar(max));
INSERT @Listas VALUES (N'sqlserver.client_hostname', @Hosts),
                      (N'sqlserver.client_app_name', @Apps),
                      (N'sqlserver.username',        @Logins);

DECLARE @Filtro nvarchar(max) = N'(sqlserver.database_name = N' + @q + REPLACE(@Banco, @q, @q+@q) + @q;
DECLARE @campo nvarchar(60), @lista nvarchar(max), @item nvarchar(256), @grupo nvarchar(max), @pos int;
DECLARE c CURSOR LOCAL FAST_FORWARD FOR SELECT campo, lista FROM @Listas WHERE LTRIM(RTRIM(lista)) <> N'';
OPEN c; FETCH c INTO @campo, @lista;
WHILE @@FETCH_STATUS = 0
BEGIN
    SET @grupo = N''; SET @lista = @lista + N',';
    WHILE LEN(@lista) > 0
    BEGIN
        SET @pos   = CHARINDEX(N',', @lista);
        SET @item  = LTRIM(RTRIM(LEFT(@lista, @pos - 1)));
        SET @lista = SUBSTRING(@lista, @pos + 1, 2147483647);
        IF @item <> N''
            SET @grupo = @grupo + CASE WHEN @grupo = N'' THEN N'' ELSE N' OR ' END
                       + @campo + N' = N' + @q + REPLACE(@item, @q, @q+@q) + @q;
    END
    IF @grupo <> N'' SET @Filtro = @Filtro + N' AND (' + @grupo + N')';
    FETCH c INTO @campo, @lista;
END
CLOSE c; DEALLOCATE c;

SET @Filtro = @Filtro + N') OR sqlserver.like_i_sql_unicode_string(sqlserver.sql_text, N' + @q + N'%XE_MARCA%' + @q + N')';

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
