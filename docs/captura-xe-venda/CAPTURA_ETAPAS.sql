/*
  =====================================================================
  CAPTURA XE - VENDA DEAK  (ETAPAS SEPARADAS, EXECUCAO MANUAL)
  Servidor do Deak: SRV-CPL-005  |  Modulos: DKMenu, VendasCaixa.exe
  =====================================================================

  COMO USAR: selecione o bloco de UMA etapa (de "ETAPA n" ate o GO dela) e aperte F5.
  Siga a ordem. Cada etapa diz na aba Mensagens se deu certo.

    ETAPA 1 - CRIAR a sessao (uma vez)
    ETAPA 2 - INICIAR a captura e conferir se esta gravando
    ETAPA 3 - MARCAR etapa da venda (opcional, quantas vezes quiser)
    ETAPA 4 - CONFERIR (status e quantos eventos ja foram gravados)
    ETAPA 5 - PARAR a captura
    ETAPA 6 - GERAR BASE (le a captura, grava em aplicacoes e mostra as grades)
    ETAPA 7 - EXCLUIR a sessao
    ETAPA 8 - LIMPAR a base gerada (opcional, quando a analise acabar)

  So observa o Deak: nada e gravado no banco deak. A ETAPA 6 grava a captura
  numa tabela do banco auxiliar aplicacoes (dbo.Aplicativo_XE_CapturaVendaDeak).
  Os arquivos .xel ficam na pasta de LOG do SQL Server (a conta do servico sempre grava la).
*/


/* =====================================================================
   ETAPA 1 - CRIAR A SESSAO
   Ajuste a CONFIGURACAO se precisar e rode o bloco ate o GO.
   ===================================================================== */
USE master;
SET NOCOUNT ON;

DECLARE @Banco      nvarchar(128) = N'deak';
DECLARE @Hosts      nvarchar(max) = N'SRV-CPL-005';            -- servidor onde o Deak roda
DECLARE @Apps       nvarchar(max) = N'DKMenu,VendasCaixa.exe';  -- modulos do Deak usados na venda
DECLARE @Logins     nvarchar(max) = N'';                       -- nao separa: todos usam o login "deak"
DECLARE @Spids      nvarchar(max) = N'';                       -- OPCIONAL: spids dos vendedores, ex.: N'215,348'
DECLARE @Pasta      nvarchar(260) = N'';                       -- vazio = pasta de LOG do SQL Server

DECLARE @msg nvarchar(2000);

-- escolhe a pasta ------------------------------------------------
DECLARE @PastaLog nvarchar(260) = CAST(SERVERPROPERTY('ErrorLogFileName') AS nvarchar(260));
SET @PastaLog = LEFT(@PastaLog, LEN(@PastaLog) - CHARINDEX(N'\', REVERSE(@PastaLog)) + 1);

SET @Pasta = LTRIM(RTRIM(@Pasta));
IF @Pasta <> N'' AND RIGHT(@Pasta, 1) <> N'\' SET @Pasta = @Pasta + N'\';

IF @Pasta <> N''
BEGIN
    DECLARE @fe TABLE (arquivo_existe int, e_pasta int, pai_existe int);
    BEGIN TRY
        DECLARE @PastaSemBarra nvarchar(260) = LEFT(@Pasta, LEN(@Pasta) - 1);
        INSERT @fe EXEC master.dbo.xp_fileexist @PastaSemBarra;
    END TRY
    BEGIN CATCH
        -- sem permissao para xp_fileexist: segue, o teste real e o START
    END CATCH
    IF EXISTS (SELECT 1 FROM @fe WHERE e_pasta = 0)
    BEGIN
        SET @msg = N'AVISO: a pasta ' + @Pasta + N' nao existe no servidor SQL. Usando a pasta de LOG: ' + @PastaLog;
        RAISERROR(@msg, 0, 1) WITH NOWAIT;
        SET @Pasta = @PastaLog;
    END
END
IF @Pasta = N'' SET @Pasta = @PastaLog;

-- monta o filtro -------------------------------------------------
DECLARE @q nvarchar(10) = N'''';
DECLARE @Listas TABLE (campo nvarchar(60), lista nvarchar(max));
INSERT @Listas VALUES (N'sqlserver.client_hostname', @Hosts),
                      (N'sqlserver.client_app_name', @Apps),
                      (N'sqlserver.username',        @Logins),
                      (N'sqlserver.session_id',      @Spids);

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
                       + @campo + N' = '
                       + CASE WHEN @campo = N'sqlserver.session_id' THEN CAST(CAST(@item AS int) AS nvarchar(12))
                              ELSE N'N' + @q + REPLACE(@item, @q, @q+@q) + @q END;
    END
    IF @grupo <> N'' SET @Filtro = @Filtro + N' AND (' + @grupo + N')';
    FETCH c INTO @campo, @lista;
END
CLOSE c; DEALLOCATE c;
SET @Filtro = @Filtro + N') OR sqlserver.like_i_sql_unicode_string(sqlserver.sql_text, N' + @q + N'%XE_MARCA%' + @q + N')';


DECLARE @Acoes nvarchar(max) = N'ACTION (package0.event_sequence, sqlserver.session_id, sqlserver.transaction_id,
        sqlserver.database_name, sqlserver.client_hostname, sqlserver.client_app_name,
        sqlserver.username, sqlserver.sql_text)';
DECLARE @Rodada  nvarchar(20)  = REPLACE(REPLACE(REPLACE(CONVERT(nvarchar(19), GETDATE(), 120), N'-', N''), N':', N''), N' ', N'_');
DECLARE @Base    nvarchar(100) = N'XE_Deak_Venda_' + @Rodada;   -- nome unico por rodada
DECLARE @Sql nvarchar(max);

    SET @Sql = N'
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
    SET filename = N''' + REPLACE(@Pasta, @q, @q+@q) + @Base + N'.xel'',
        max_file_size = 200, max_rollover_files = 10)
WITH (MAX_MEMORY = 16 MB, EVENT_RETENTION_MODE = ALLOW_SINGLE_EVENT_LOSS,
      MAX_DISPATCH_LATENCY = 2 SECONDS, TRACK_CAUSALITY = ON, STARTUP_STATE = OFF);';


EXEC sys.sp_executesql @Sql;
SET @msg = N'ETAPA 1 OK: sessao XE_Deak_Venda criada (parada). Arquivo: ' + @Pasta + @Base + N'.xel. Proximo: ETAPA 2.';
RAISERROR(@msg, 0, 1) WITH NOWAIT;
GO


/* =====================================================================
   ETAPA 2 - INICIAR A CAPTURA
   So libere os vendedores depois da mensagem "ETAPA 2 OK".
   ===================================================================== */
USE master;
SET NOCOUNT ON;
DECLARE @msg nvarchar(2000), @Arquivo nvarchar(400), @Teste int = 0;

BEGIN TRY
    ALTER EVENT SESSION [XE_Deak_Venda] ON SERVER STATE = START;
END TRY
BEGIN CATCH
    SET @msg = N'ETAPA 2 FALHOU (erro ' + CAST(ERROR_NUMBER() AS nvarchar(10)) + N'): ' + ERROR_MESSAGE()
             + N' -> Rode a ETAPA 1 de novo com @Pasta = N'''' (pasta de LOG) e depois a ETAPA 2.';
    RAISERROR(@msg, 16, 1);
    RETURN;
END CATCH

SELECT @Arquivo = REPLACE(CAST(f.value AS nvarchar(400)), N'.xel', N'*.xel')
FROM sys.server_event_sessions AS s
JOIN sys.server_event_session_fields AS f ON f.event_session_id = s.event_session_id AND f.name = N'filename'
WHERE s.name = N'XE_Deak_Venda';

EXEC (N'SELECT marca = ''XE_MARCA 00 - inicio da captura''');
WAITFOR DELAY '00:00:05';

BEGIN TRY
    SELECT @Teste = COUNT(*) FROM sys.fn_xe_file_target_read_file(@Arquivo, NULL, NULL, NULL);
END TRY
BEGIN CATCH
    SET @Teste = 0;
END CATCH

IF @Teste = 0
BEGIN
    ALTER EVENT SESSION [XE_Deak_Venda] ON SERVER STATE = STOP;
    SET @msg = N'ETAPA 2 FALHOU: a sessao iniciou mas nada foi gravado em ' + @Arquivo
             + N'. Captura parada. Rode a ETAPA 1 com @Pasta = N'''' e tente de novo.';
    RAISERROR(@msg, 16, 1);
    RETURN;
END

SET @msg = N'ETAPA 2 OK: CAPTURA CONFIRMADA as ' + CONVERT(varchar(8), GETDATE(), 108)
         + N', gravando em ' + @Arquivo + N'. Podem fazer a venda no Deak. Quando terminarem: ETAPA 5.';
RAISERROR(@msg, 0, 1) WITH NOWAIT;
GO


/* =====================================================================
   ETAPA 3 - MARCAR ETAPA DA VENDA (opcional)
   Troque o texto antes de cada etapa e rode so a linha do SELECT.
   ===================================================================== */
SELECT 'XE_MARCA 01 - abrir tela de venda';
GO


/* =====================================================================
   ETAPA 4 - CONFERIR (pode rodar a qualquer momento)
   ===================================================================== */
USE master;
SET NOCOUNT ON;
DECLARE @Arquivo nvarchar(400);
SELECT @Arquivo = REPLACE(CAST(f.value AS nvarchar(400)), N'.xel', N'*.xel')
FROM sys.server_event_sessions AS s
JOIN sys.server_event_session_fields AS f ON f.event_session_id = s.event_session_id AND f.name = N'filename'
WHERE s.name = N'XE_Deak_Venda';

SELECT sessao       = N'XE_Deak_Venda',
       criada       = CASE WHEN @Arquivo IS NULL THEN 'NAO' ELSE 'SIM' END,
       gravando     = CASE WHEN EXISTS (SELECT 1 FROM sys.dm_xe_sessions WHERE name = N'XE_Deak_Venda') THEN 'SIM' ELSE 'NAO' END,
       iniciada_em  = (SELECT create_time FROM sys.dm_xe_sessions WHERE name = N'XE_Deak_Venda'),
       arquivo      = @Arquivo,
       eventos      = CASE WHEN @Arquivo IS NULL THEN 0
                           ELSE (SELECT COUNT(*) FROM sys.fn_xe_file_target_read_file(@Arquivo, NULL, NULL, NULL)) END;
GO


/* =====================================================================
   ETAPA 5 - PARAR A CAPTURA
   ===================================================================== */
USE master;
SELECT 'XE_MARCA 99 - fim da captura';
WAITFOR DELAY '00:00:03';
IF EXISTS (SELECT 1 FROM sys.dm_xe_sessions WHERE name = N'XE_Deak_Venda')
BEGIN
    ALTER EVENT SESSION [XE_Deak_Venda] ON SERVER STATE = STOP;
    RAISERROR(N'ETAPA 5 OK: captura parada. Proximo: ETAPA 6.', 0, 1) WITH NOWAIT;
END
ELSE
    RAISERROR(N'ETAPA 5: a captura ja estava parada. Pode seguir para a ETAPA 6.', 0, 1) WITH NOWAIT;
GO


/* =====================================================================
   ETAPA 6 - GERAR BASE
   Le os .xel, grava em aplicacoes.dbo.Aplicativo_XE_CapturaVendaDeak
   (recriada a cada execucao) e mostra 2 grades:
     RESUMO  - spids em que o SQL cita os vendedores de @Vendedores
     CAPTURA - todos os eventos -> botao direito > Salvar Resultados Como... > CSV
   ===================================================================== */
USE master;
SET NOCOUNT ON;
DECLARE @Vendedores nvarchar(max) = N'ANDRESSA,ANDERSON C';    -- nomes como em deak.dbo.Usuario
DECLARE @msg nvarchar(2000), @Arquivo nvarchar(400);
DECLARE @lista nvarchar(max), @item nvarchar(256), @pos int;

SELECT @Arquivo = REPLACE(CAST(f.value AS nvarchar(400)), N'.xel', N'*.xel')
FROM sys.server_event_sessions AS s
JOIN sys.server_event_session_fields AS f ON f.event_session_id = s.event_session_id AND f.name = N'filename'
WHERE s.name = N'XE_Deak_Venda';

IF @Arquivo IS NULL
BEGIN
    RAISERROR(N'ETAPA 6: sessao XE_Deak_Venda nao encontrada (ja foi excluida?). A ETAPA 6 precisa vir antes da 7.', 16, 1);
    RETURN;
END

IF OBJECT_ID(N'aplicacoes.dbo.Aplicativo_XE_CapturaVendaDeak') IS NOT NULL
    DROP TABLE aplicacoes.dbo.Aplicativo_XE_CapturaVendaDeak;

WITH x AS (
    SELECT ed = CAST(event_data AS xml)
    FROM sys.fn_xe_file_target_read_file(@Arquivo, NULL, NULL, NULL)
)
SELECT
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
INTO aplicacoes.dbo.Aplicativo_XE_CapturaVendaDeak
FROM x;

SELECT * INTO #cap FROM aplicacoes.dbo.Aplicativo_XE_CapturaVendaDeak;

DECLARE @v TABLE (vendedor nvarchar(128));
SET @lista = @Vendedores + N',';
WHILE LEN(@lista) > 0
BEGIN
    SET @pos = CHARINDEX(N',', @lista);
    SET @item = LTRIM(RTRIM(LEFT(@lista, @pos - 1)));
    SET @lista = SUBSTRING(@lista, @pos + 1, 2147483647);
    IF @item <> N'' INSERT @v VALUES (@item);
END

SELECT RESUMO = 'SPIDS DOS VENDEDORES', v.vendedor, c.spid, c.programa,
       eventos_citando = COUNT(*), primeira = MIN(c.hora), ultima = MAX(c.hora)
FROM #cap AS c
JOIN @v AS v ON c.texto LIKE N'%''' + v.vendedor + N'''%' OR c.texto_lote LIKE N'%''' + v.vendedor + N'''%'
GROUP BY v.vendedor, c.spid, c.programa
ORDER BY v.vendedor, primeira;

SELECT * FROM #cap ORDER BY hora, seq;



SET @msg = N'ETAPA 6 OK: ' + CAST((SELECT COUNT(*) FROM #cap) AS nvarchar(12))
         + N' eventos gravados em aplicacoes.dbo.Aplicativo_XE_CapturaVendaDeak. Salve a grade CAPTURA como CSV. Proximo: ETAPA 7.';
RAISERROR(@msg, 0, 1) WITH NOWAIT;
DROP TABLE #cap;
GO


/* =====================================================================
   ETAPA 7 - EXCLUIR A SESSAO (os arquivos .xel continuam na pasta)
   ===================================================================== */
USE master;
IF EXISTS (SELECT 1 FROM sys.dm_xe_sessions WHERE name = N'XE_Deak_Venda')
    ALTER EVENT SESSION [XE_Deak_Venda] ON SERVER STATE = STOP;
IF EXISTS (SELECT 1 FROM sys.server_event_sessions WHERE name = N'XE_Deak_Venda')
BEGIN
    DROP EVENT SESSION [XE_Deak_Venda] ON SERVER;
    RAISERROR(N'ETAPA 7 OK: sessao XE_Deak_Venda excluida.', 0, 1) WITH NOWAIT;
END
ELSE
    RAISERROR(N'ETAPA 7: a sessao ja nao existia.', 0, 1) WITH NOWAIT;
GO


/* =====================================================================
   ETAPA 8 - LIMPAR A BASE GERADA (opcional, so quando a analise acabar)
   Tire o comentario das 2 linhas abaixo para rodar.
   ===================================================================== */
-- IF OBJECT_ID(N'aplicacoes.dbo.Aplicativo_XE_CapturaVendaDeak') IS NOT NULL
--     DROP TABLE aplicacoes.dbo.Aplicativo_XE_CapturaVendaDeak;
GO
