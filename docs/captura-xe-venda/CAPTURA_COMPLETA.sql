/*
  =====================================================================
  CAPTURA XE - VENDA DEAK  (ARQUIVO UNICO)
  Vendedores: ANDRESSA e ANDERSON C
  =====================================================================

  O QUE FAZ, EM SEQUENCIA:
    PARTE 1 - Mostra as conexoes do Deak (para descobrir as maquinas dos vendedores)
    PARTE 2 - Cria a sessao XE "XE_Deak_Venda" filtrada pelas maquinas
              Inicia, espera 15 minutos, PARA sozinha
              Le a captura (grade de resultados, em ordem cronologica)
              APAGA a sessao (os arquivos .xel continuam na pasta)

  So observa: nao altera nenhuma tabela do deak nem do aplicacoes.
  Permissoes: ALTER ANY EVENT SESSION e VIEW SERVER STATE (ou sysadmin).

  COMO USAR:
    1) Com os dois vendedores com o Deak aberto, selecione SO a PARTE 1 e rode (F5).
       Anote o host_name das maquinas deles.
    2) Na PARTE 2, preencha @Hosts (ex.: N'MAQ-ANDRESSA,MAQ-ANDERSON') e confira @Pasta.
       A pasta precisa existir NO SERVIDOR SQL, com escrita para a conta do servico.
    3) Rode o arquivo inteiro (F5). A aba fica "Executando..." por 15 minutos.
       NAO cancele. Os vendedores fazem a venda nesse intervalo.
    4) Marcadores de etapa (opcional), em OUTRA aba do SSMS:
         SELECT 'XE_MARCA 03 - incluir itens';
    5) Ao terminar, a grade "CAPTURA" mostra todos os eventos.
       Botao direito na grade > "Salvar Resultados Como..." > captura_venda_deak.csv
       e envie na thread. (Ou rode depois o 04_exportar_csv.ps1, que le os .xel.)

  SE PRECISAR INTERROMPER: cancele a aba e rode, em outra aba, o bloco
  "EMERGENCIA" no fim deste arquivo (para e apaga a sessao).
*/

/* ============================ PARTE 1 ============================ */
USE master;
GO
SELECT s.host_name, s.program_name, s.login_name,
       sessoes = COUNT(*), ultima_atividade = MAX(s.last_request_end_time)
FROM sys.dm_exec_sessions AS s
WHERE s.is_user_process = 1
  AND s.database_id = DB_ID(N'deak')
GROUP BY s.host_name, s.program_name, s.login_name
ORDER BY s.host_name, s.program_name;

SELECT U.Usuario, U.Grupo, U.Funcao
FROM deak.dbo.Usuario AS U
WHERE U.Usuario LIKE N'ANDRESSA%' OR U.Usuario LIKE N'ANDERSON%';
GO

/* ============================ PARTE 2 ============================ */
USE master;
GO
SET NOCOUNT ON;

------------------------- CONFIGURACAO -------------------------------
DECLARE @Banco    nvarchar(128) = N'deak';
DECLARE @Hosts    nvarchar(max) = N'';        -- maquinas dos vendedores, separadas por virgula
DECLARE @Logins   nvarchar(max) = N'';        -- opcional: logins SQL, separados por virgula
DECLARE @Apps     nvarchar(max) = N'';        -- opcional: program_name do Deak
DECLARE @Pasta    nvarchar(260) = N'C:\XE\';  -- pasta NO SERVIDOR SQL, terminando com \
DECLARE @Duracao  char(8)       = '00:15:00'; -- tempo de captura (hh:mm:ss)
-----------------------------------------------------------------------

IF LTRIM(RTRIM(@Hosts)) = N'' AND LTRIM(RTRIM(@Logins)) = N''
BEGIN
    RAISERROR('Preencha @Hosts (ou @Logins) antes de rodar, para nao capturar todos os usuarios do Deak.', 16, 1);
    RETURN;
END

-- 2.1 Monta o filtro -------------------------------------------------
DECLARE @q nvarchar(10) = N'''';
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

-- 2.2 Cria a sessao --------------------------------------------------
DECLARE @Acoes nvarchar(max) = N'ACTION (package0.event_sequence, sqlserver.session_id, sqlserver.transaction_id,
        sqlserver.database_name, sqlserver.client_hostname, sqlserver.client_app_name,
        sqlserver.username, sqlserver.sql_text)';

DECLARE @Sql nvarchar(max) = N'
IF EXISTS (SELECT 1 FROM sys.dm_xe_sessions WHERE name = N''XE_Deak_Venda'')
    ALTER EVENT SESSION [XE_Deak_Venda] ON SERVER STATE = STOP;
IF EXISTS (SELECT 1 FROM sys.server_event_sessions WHERE name = N''XE_Deak_Venda'')
    DROP EVENT SESSION [XE_Deak_Venda] ON SERVER;

CREATE EVENT SESSION [XE_Deak_Venda] ON SERVER
ADD EVENT sqlserver.rpc_completed (SET collect_data_stream = 0
    ' + @Acoes + N' WHERE (' + @Filtro + N')),
ADD EVENT sqlserver.sql_batch_completed (
    ' + @Acoes + N' WHERE (' + @Filtro + N')),
ADD EVENT sqlserver.sp_statement_completed (
    ' + @Acoes + N' WHERE (' + @Filtro + N')),
ADD EVENT sqlserver.error_reported (
    ' + @Acoes + N' WHERE (severity >= 11 AND (' + @Filtro + N'))),
ADD EVENT sqlserver.attention (
    ' + @Acoes + N' WHERE (' + @Filtro + N'))
ADD TARGET package0.event_file (
    SET filename = N''' + REPLACE(@Pasta, @q, @q+@q) + N'XE_Deak_Venda.xel'',
        max_file_size = 100, max_rollover_files = 10)
WITH (MAX_MEMORY = 16 MB, EVENT_RETENTION_MODE = ALLOW_SINGLE_EVENT_LOSS,
      MAX_DISPATCH_LATENCY = 2 SECONDS, TRACK_CAUSALITY = ON, STARTUP_STATE = OFF);';

EXEC sys.sp_executesql @Sql;
RAISERROR('Sessao XE_Deak_Venda criada.', 0, 1) WITH NOWAIT;

-- 2.3 Inicia, espera e para ------------------------------------------
ALTER EVENT SESSION [XE_Deak_Venda] ON SERVER STATE = START;
DECLARE @Inicio datetime = GETDATE();
DECLARE @msg nvarchar(400) = N'Captura INICIADA as ' + CONVERT(varchar(8), @Inicio, 108)
    + N'. Para sozinha as ' + CONVERT(varchar(8), DATEADD(SECOND, DATEDIFF(SECOND, '00:00:00', @Duracao), @Inicio), 108)
    + N'. Podem fazer a venda no Deak.';
RAISERROR(@msg, 0, 1) WITH NOWAIT;
EXEC (N'SELECT marca = ''XE_MARCA 00 - inicio da captura''');

WAITFOR DELAY @Duracao;

EXEC (N'SELECT marca = ''XE_MARCA 99 - fim da captura''');
WAITFOR DELAY '00:00:03';
ALTER EVENT SESSION [XE_Deak_Venda] ON SERVER STATE = STOP;
SET @msg = N'Captura PARADA as ' + CONVERT(varchar(8), GETDATE(), 108) + N'. Lendo os arquivos...';
RAISERROR(@msg, 0, 1) WITH NOWAIT;

-- 2.4 Le a captura ---------------------------------------------------
DECLARE @Arquivo nvarchar(260) = @Pasta + N'XE_Deak_Venda*.xel';

WITH x AS (
    SELECT ed = CAST(event_data AS xml)
    FROM sys.fn_xe_file_target_read_file(@Arquivo, NULL, NULL, NULL)
)
SELECT
    CAPTURA    = 'CAPTURA',
    seq        = ed.value('(event/action[@name="event_sequence"]/value)[1]', 'bigint'),
    hora       = DATEADD(MINUTE, DATEDIFF(MINUTE, GETUTCDATE(), GETDATE()), ed.value('(event/@timestamp)[1]', 'datetime2(3)')),
    evento     = ed.value('(event/@name)[1]', 'nvarchar(60)'),
    spid       = ed.value('(event/action[@name="session_id"]/value)[1]', 'int'),
    transacao  = ed.value('(event/action[@name="transaction_id"]/value)[1]', 'bigint'),
    objeto     = ed.value('(event/data[@name="object_name"]/value)[1]', 'nvarchar(256)'),
    linhas     = ed.value('(event/data[@name="row_count"]/value)[1]', 'bigint'),
    duracao_us = ed.value('(event/data[@name="duration"]/value)[1]', 'bigint'),
    erro       = ed.value('(event/data[@name="error_number"]/value)[1]', 'int'),
    texto      = COALESCE(
                    ed.value('(event/data[@name="statement"]/value)[1]',  'nvarchar(max)'),
                    ed.value('(event/data[@name="batch_text"]/value)[1]', 'nvarchar(max)'),
                    ed.value('(event/data[@name="message"]/value)[1]',    'nvarchar(max)')),
    texto_lote = ed.value('(event/action[@name="sql_text"]/value)[1]', 'nvarchar(max)'),
    banco      = ed.value('(event/action[@name="database_name"]/value)[1]', 'nvarchar(128)'),
    host       = ed.value('(event/action[@name="client_hostname"]/value)[1]', 'nvarchar(128)'),
    programa   = ed.value('(event/action[@name="client_app_name"]/value)[1]', 'nvarchar(256)'),
    login      = ed.value('(event/action[@name="username"]/value)[1]', 'nvarchar(128)')
FROM x
ORDER BY 3, 2;

-- 2.5 Apaga a sessao (os .xel continuam em @Pasta) --------------------
DROP EVENT SESSION [XE_Deak_Venda] ON SERVER;
SET @msg = N'Sessao XE_Deak_Venda APAGADA. Arquivos .xel mantidos em ' + @Pasta
         + N'. Salve a grade CAPTURA como CSV e envie na thread.';
RAISERROR(@msg, 0, 1) WITH NOWAIT;
GO

/* ========================== EMERGENCIA ===========================
   Use em OUTRA aba se cancelou a captura no meio (para e apaga a sessao):

IF EXISTS (SELECT 1 FROM sys.dm_xe_sessions WHERE name = N'XE_Deak_Venda')
    ALTER EVENT SESSION [XE_Deak_Venda] ON SERVER STATE = STOP;
IF EXISTS (SELECT 1 FROM sys.server_event_sessions WHERE name = N'XE_Deak_Venda')
    DROP EVENT SESSION [XE_Deak_Venda] ON SERVER;
================================================================== */
