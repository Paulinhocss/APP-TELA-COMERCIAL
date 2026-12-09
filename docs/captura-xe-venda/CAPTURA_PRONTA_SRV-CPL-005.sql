/*
  =====================================================================
  CAPTURA XE - VENDA DEAK  (ARQUIVO UNICO, PRONTO PARA SRV-CPL-005)
  Vendedores: ANDRESSA e ANDERSON C   |   v3: com verificacoes
  =====================================================================

  O QUE FAZ:
    Cria a sessao XE "XE_Deak_Venda" (DKMenu + VendasCaixa.exe do SRV-CPL-005),
    CONFERE se esta gravando de verdade, captura 30 minutos, para sozinha,
    mostra a captura e APAGA a sessao. Os arquivos .xel ficam no servidor.

  So observa: nao altera nenhuma tabela do deak nem do aplicacoes.
  Permissoes: ALTER ANY EVENT SESSION e VIEW SERVER STATE (ou sysadmin).

  PASTA DOS ARQUIVOS (@Pasta):
    - Deixe VAZIA (padrao): usa a pasta de LOG do proprio SQL Server
      (a mesma do ERRORLOG). A conta do servico SEMPRE tem escrita nela.
    - Se preencher uma pasta e ela nao existir ou nao der para gravar,
      o script avisa e usa a pasta de LOG automaticamente.
    - A pasta usada aparece na aba Mensagens.

  PROTECOES:
    - Se a sessao nao iniciar, ou se em 10 segundos nenhum evento for gravado,
      o script PARA NA HORA com a mensagem do erro (nao fica esperando a toa).

  COMO USAR:
    1) Rode o arquivo inteiro (F5). Espere a mensagem
       "CAPTURA CONFIRMADA ... podem fazer a venda" (uns 10 segundos).
    2) A aba fica "Executando..." por 30 minutos. NAO cancele.
       Os vendedores fazem a venda nesse intervalo.
    3) Marcadores de etapa (opcional), em OUTRA aba:  SELECT 'XE_MARCA 03 - incluir itens';
    4) No fim aparecem 2 grades: RESUMO (spids da ANDRESSA / ANDERSON C) e CAPTURA.
       Botao direito na grade CAPTURA > "Salvar Resultados Como..." > CSV, e envie na thread.

  SE PRECISAR INTERROMPER: cancele a aba e rode o bloco EMERGENCIA (fim do arquivo) em outra aba.
*/
USE master;
GO
SET NOCOUNT ON;

------------------------- CONFIGURACAO -------------------------------
DECLARE @Banco      nvarchar(128) = N'deak';
DECLARE @Hosts      nvarchar(max) = N'SRV-CPL-005';            -- servidor onde o Deak roda
DECLARE @Apps       nvarchar(max) = N'DKMenu,VendasCaixa.exe';  -- modulos do Deak usados na venda
DECLARE @Logins     nvarchar(max) = N'';                       -- nao separa: todos usam o login "deak"
DECLARE @Spids      nvarchar(max) = N'';                       -- OPCIONAL: spids dos vendedores, ex.: N'215,348'
DECLARE @Vendedores nvarchar(max) = N'ANDRESSA,ANDERSON C';    -- usados na grade RESUMO
DECLARE @Pasta      nvarchar(260) = N'';                       -- vazio = pasta de LOG do SQL Server
DECLARE @Duracao    char(8)       = '00:30:00';                -- tempo de captura (hh:mm:ss)
-----------------------------------------------------------------------

DECLARE @msg nvarchar(2000);

IF LTRIM(RTRIM(@Hosts)) = N'' AND LTRIM(RTRIM(@Apps)) = N'' AND LTRIM(RTRIM(@Spids)) = N''
BEGIN
    RAISERROR('Preencha @Hosts/@Apps (ou @Spids) antes de rodar, para nao capturar o servidor inteiro.', 16, 1);
    RETURN;
END

-- 2.0 Escolhe a pasta ------------------------------------------------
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

-- 2.1 Monta o filtro -------------------------------------------------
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

-- 2.2 Cria e inicia a sessao (tenta @Pasta; se falhar, a pasta de LOG) --
DECLARE @Acoes nvarchar(max) = N'ACTION (package0.event_sequence, sqlserver.session_id, sqlserver.transaction_id,
        sqlserver.database_name, sqlserver.client_hostname, sqlserver.client_app_name,
        sqlserver.username, sqlserver.sql_text)';
DECLARE @Rodada  nvarchar(20)  = REPLACE(REPLACE(REPLACE(CONVERT(nvarchar(19), GETDATE(), 120), N'-', N''), N':', N''), N' ', N'_');
DECLARE @Base    nvarchar(100) = N'XE_Deak_Venda_' + @Rodada;   -- nome unico por rodada
DECLARE @Sql nvarchar(max), @Iniciou bit = 0, @Tentativa int = 1;

WHILE @Tentativa <= 2 AND @Iniciou = 0
BEGIN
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

    BEGIN TRY
        EXEC sys.sp_executesql @Sql;
        ALTER EVENT SESSION [XE_Deak_Venda] ON SERVER STATE = START;
        SET @Iniciou = 1;
    END TRY
    BEGIN CATCH
        SET @msg = N'Nao foi possivel iniciar gravando em ' + @Pasta + N' (erro ' + CAST(ERROR_NUMBER() AS nvarchar(10))
                 + N': ' + ERROR_MESSAGE() + N')';
        RAISERROR(@msg, 0, 1) WITH NOWAIT;
        IF EXISTS (SELECT 1 FROM sys.server_event_sessions WHERE name = N'XE_Deak_Venda')
            DROP EVENT SESSION [XE_Deak_Venda] ON SERVER;
        IF @Pasta = @PastaLog
        BEGIN
            SET @Tentativa = 99;                             -- ja era a pasta de LOG: desiste
        END
        ELSE
        BEGIN
            SET @Pasta = @PastaLog;
            RAISERROR(N'Tentando novamente na pasta de LOG do SQL Server...', 0, 1) WITH NOWAIT;
        END
        SET @Tentativa = @Tentativa + 1;
    END CATCH
END

IF @Iniciou = 0
BEGIN
    RAISERROR('CAPTURA NAO INICIADA. Nada foi gravado. Envie as mensagens acima na thread.', 16, 1);
    RETURN;
END

-- 2.3 Confere que esta gravando de verdade -----------------------------
DECLARE @Arquivo nvarchar(400) = @Pasta + @Base + N'*.xel';
DECLARE @Teste int = 0;

EXEC (N'SELECT marca = ''XE_MARCA 00 - inicio da captura''');
WAITFOR DELAY '00:00:10';

BEGIN TRY
    SELECT @Teste = COUNT(*) FROM sys.fn_xe_file_target_read_file(@Arquivo, NULL, NULL, NULL);
END TRY
BEGIN CATCH
    SET @msg = N'Erro ao ler o arquivo de teste: ' + ERROR_MESSAGE();
    RAISERROR(@msg, 0, 1) WITH NOWAIT;
    SET @Teste = 0;
END CATCH

IF @Teste = 0
BEGIN
    IF EXISTS (SELECT 1 FROM sys.dm_xe_sessions WHERE name = N'XE_Deak_Venda')
        ALTER EVENT SESSION [XE_Deak_Venda] ON SERVER STATE = STOP;
    DROP EVENT SESSION [XE_Deak_Venda] ON SERVER;
    SET @msg = N'CAPTURA CANCELADA: a sessao iniciou mas nenhum evento foi gravado em ' + @Arquivo
             + N' em 10 segundos. Sessao apagada. Envie as mensagens acima na thread.';
    RAISERROR(@msg, 16, 1);
    RETURN;
END

DECLARE @Inicio datetime = GETDATE();
SET @msg = N'CAPTURA CONFIRMADA (' + CAST(@Teste AS nvarchar(10)) + N' eventos de teste) gravando em ' + @Arquivo
         + N'. Iniciada as ' + CONVERT(varchar(8), @Inicio, 108)
         + N', para sozinha as ' + CONVERT(varchar(8), DATEADD(SECOND, DATEDIFF(SECOND, '00:00:00', @Duracao), @Inicio), 108)
         + N'. Podem fazer a venda no Deak.';
RAISERROR(@msg, 0, 1) WITH NOWAIT;

-- 2.4 Espera e para ----------------------------------------------------
WAITFOR DELAY @Duracao;

EXEC (N'SELECT marca = ''XE_MARCA 99 - fim da captura''');
WAITFOR DELAY '00:00:03';
IF EXISTS (SELECT 1 FROM sys.dm_xe_sessions WHERE name = N'XE_Deak_Venda')
    ALTER EVENT SESSION [XE_Deak_Venda] ON SERVER STATE = STOP;
ELSE
    RAISERROR(N'AVISO: a sessao ja estava parada (alguem parou antes do tempo?). Lendo o que foi gravado.', 0, 1) WITH NOWAIT;
SET @msg = N'Captura PARADA as ' + CONVERT(varchar(8), GETDATE(), 108) + N'. Lendo os arquivos...';
RAISERROR(@msg, 0, 1) WITH NOWAIT;

-- 2.5 Le a captura -----------------------------------------------------
-- Grade 1 (RESUMO): spids em que o texto do SQL cita ANDRESSA / ANDERSON C.
-- Grade 2 (CAPTURA): todos os eventos. E ESTA que deve ser salva como CSV.
IF OBJECT_ID('tempdb..#cap') IS NOT NULL DROP TABLE #cap;   -- temporaria da aba, some ao fechar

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
INTO #cap
FROM x;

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


-- 2.6 Apaga a sessao (os .xel continuam na pasta) ----------------------
IF EXISTS (SELECT 1 FROM sys.server_event_sessions WHERE name = N'XE_Deak_Venda')
    DROP EVENT SESSION [XE_Deak_Venda] ON SERVER;
SET @msg = N'Sessao XE_Deak_Venda APAGADA. ' + CAST((SELECT COUNT(*) FROM #cap) AS nvarchar(12))
         + N' eventos. Arquivos mantidos em ' + @Arquivo + N'. Salve a grade CAPTURA como CSV e envie na thread.';
RAISERROR(@msg, 0, 1) WITH NOWAIT;
GO

/* ========================== EMERGENCIA ===========================
   Use em OUTRA aba se cancelou a captura no meio (para e apaga a sessao):

IF EXISTS (SELECT 1 FROM sys.dm_xe_sessions WHERE name = N'XE_Deak_Venda')
    ALTER EVENT SESSION [XE_Deak_Venda] ON SERVER STATE = STOP;
IF EXISTS (SELECT 1 FROM sys.server_event_sessions WHERE name = N'XE_Deak_Venda')
    DROP EVENT SESSION [XE_Deak_Venda] ON SERVER;
================================================================== */
