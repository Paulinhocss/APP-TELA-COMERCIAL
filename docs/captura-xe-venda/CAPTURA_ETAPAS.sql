/*
  =====================================================================
  CAPTURA XE - VENDA DEAK  (ETAPAS SEPARADAS, EXECUCAO MANUAL)
  Servidor do Deak: SRV-CPL-005  |  Modulos: DKMenu, VendasCaixa.exe
  =====================================================================

  COMO USAR: selecione o bloco de UMA etapa (de "ETAPA n" ate o GO dela) e aperte F5.
  Siga a ordem. Cada etapa diz na aba Mensagens se deu certo.

    ETAPA 0 - DESCOBRIR os spids de um usuario do Deak (opcional, recomendado)
    ETAPA 1 - CRIAR a sessao (uma vez)
    ETAPA 2 - INICIAR a captura e conferir se esta gravando
    ETAPA 3 - MARCAR etapa da venda (opcional, quantas vezes quiser)
    ETAPA 4 - CONFERIR (status e quantos eventos ja foram gravados)
    ETAPA 5 - PARAR a captura
    ETAPA 6A/6B/6C/6D - GERAR BASE em partes (carregar, converter, resumir, exportar)
    ETAPA 7 - EXCLUIR a sessao
    ETAPA 8 - LIMPAR a base gerada (rode ANTES de uma nova captura)

  So observa o Deak: nada e gravado no banco deak. A ETAPA 6 grava a captura
  em tabelas do banco auxiliar aplicacoes (dbo.Aplicativo_XE_CapturaVendaDeak*).
  Os arquivos .xel ficam na pasta de LOG do SQL Server (a conta do servico sempre grava la).
*/


/* =====================================================================
   ETAPA 0 - DESCOBRIR OS SPIDS DE UM USUARIO DO DEAK (opcional, recomendado)
   Todos entram no SQL com o mesmo login, mas cada acao no Deak grava
   "insert UsuarioLog values('<USUARIO>', ...)". Este bloco observa por 2 minutos
   o ultimo comando de cada conexao e lista as que citam o usuario.
   1) Rode a consulta 0A para achar o nome exato do usuario.
   2) Preencha @Usuario no 0B, rode e PECA PARA O USUARIO MEXER NO DEAK
      (abrir um orcamento, pesquisar cliente) durante os 2 minutos.
   3) Copie os spids da grade para @Spids na ETAPA 1.
   So leitura.
   ===================================================================== */

-- 0A: nome exato no Deak
SELECT Usuario, Nome, Funcao FROM deak.dbo.Usuario WHERE Usuario LIKE N'FLAVIO%' OR Nome LIKE N'%FLAVIO%' OR Nome LIKE N'%FLÁVIO%';
GO

-- 0B: spids do usuario
USE master;
SET NOCOUNT ON;
DECLARE @Usuario nvarchar(128) = N'FLAVIO';        -- nome exato da consulta 0A
DECLARE @Segundos int = 120;
DECLARE @fim datetime = DATEADD(SECOND, @Segundos, GETDATE());
DECLARE @achados TABLE (spid int PRIMARY KEY, programa nvarchar(256), visto_em datetime, comando nvarchar(400));

RAISERROR(N'Observando por 2 minutos. Peca para o usuario mexer no Deak agora.', 0, 1) WITH NOWAIT;
WHILE GETDATE() < @fim
BEGIN
    INSERT @achados (spid, programa, visto_em, comando)
    SELECT s.session_id, s.program_name, GETDATE(), LEFT(t.text, 400)
    FROM sys.dm_exec_sessions AS s
    JOIN sys.dm_exec_connections AS c ON c.session_id = s.session_id
    CROSS APPLY sys.dm_exec_sql_text(c.most_recent_sql_handle) AS t
    WHERE s.host_name = N'SRV-CPL-005'
      AND s.program_name IN (N'DKMenu', N'VendasCaixa.exe')
      AND t.text LIKE N'%UsuarioLog%''' + @Usuario + N'''%'
      AND NOT EXISTS (SELECT 1 FROM @achados a WHERE a.spid = s.session_id);
    WAITFOR DELAY '00:00:01';
END

SELECT ETAPA0 = 'SPIDS DO USUARIO', usuario = @Usuario, * FROM @achados ORDER BY visto_em;
SELECT spids_para_etapa1 = STUFF((SELECT N',' + CAST(spid AS nvarchar(12)) FROM @achados ORDER BY spid FOR XML PATH('')), 1, 1, N'');
GO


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
   ETAPA 6 - GERAR BASE (em 4 partes, para capturas grandes)
   Pode rodar de novo quantas vezes precisar: cada parte continua de onde parou
   e nao apaga os arquivos .xel. Grava so no banco auxiliar aplicacoes.
   ===================================================================== */

/* ---------------------------------------------------------------------
   ETAPA 6A - CARREGAR OS ARQUIVOS .xel (um arquivo por vez, sem converter)
   Cria aplicacoes.dbo.Aplicativo_XE_CapturaVendaDeak_Bruto.
   Se cair no meio, rode de novo: os arquivos ja carregados sao pulados.
   --------------------------------------------------------------------- */
USE master;
SET NOCOUNT ON;
DECLARE @msg nvarchar(2000), @Arquivo nvarchar(400), @Pasta nvarchar(400), @Prefixo nvarchar(200), @f nvarchar(400), @n int;

SELECT @Arquivo = CAST(f.value AS nvarchar(400))
FROM sys.server_event_sessions AS s
JOIN sys.server_event_session_fields AS f ON f.event_session_id = s.event_session_id AND f.name = N'filename'
WHERE s.name = N'XE_Deak_Venda';

IF @Arquivo IS NOT NULL
BEGIN
    SET @Pasta   = LEFT(@Arquivo, LEN(@Arquivo) - CHARINDEX(N'\', REVERSE(@Arquivo)) + 1);
    SET @Prefixo = REPLACE(RIGHT(@Arquivo, CHARINDEX(N'\', REVERSE(@Arquivo)) - 1), N'.xel', N'');
END
ELSE
BEGIN   -- sessao ja excluida: procura na pasta de LOG a rodada mais recente
    SET @Pasta = CAST(SERVERPROPERTY('ErrorLogFileName') AS nvarchar(400));
    SET @Pasta = LEFT(@Pasta, LEN(@Pasta) - CHARINDEX(N'\', REVERSE(@Pasta)) + 1);
END

DECLARE @dir TABLE (nome nvarchar(512), profundidade int, arquivo int);
INSERT @dir EXEC master.dbo.xp_dirtree @Pasta, 1, 1;

IF @Prefixo IS NULL
    SELECT @Prefixo = MAX(LEFT(nome, 29)) FROM @dir WHERE arquivo = 1 AND nome LIKE N'XE[_]Deak[_]Venda[_]%.xel';

IF @Prefixo IS NULL
BEGIN
    SET @msg = N'ETAPA 6A: nenhum arquivo XE_Deak_Venda_*.xel encontrado em ' + @Pasta;
    RAISERROR(@msg, 16, 1);
    RETURN;
END

IF OBJECT_ID(N'aplicacoes.dbo.Aplicativo_XE_CapturaVendaDeak_Bruto') IS NULL
    CREATE TABLE aplicacoes.dbo.Aplicativo_XE_CapturaVendaDeak_Bruto (
        id         bigint IDENTITY(1,1) NOT NULL PRIMARY KEY,
        arquivo    nvarchar(400) NOT NULL,
        evento     nvarchar(60)  NULL,
        event_data nvarchar(max) NULL);

SET @msg = N'ETAPA 6A: lendo ' + @Pasta + @Prefixo + N'*.xel';
RAISERROR(@msg, 0, 1) WITH NOWAIT;

DECLARE arq CURSOR LOCAL FAST_FORWARD FOR
    SELECT nome FROM @dir WHERE arquivo = 1 AND nome LIKE REPLACE(@Prefixo, N'_', N'[_]') + N'%.xel' ORDER BY nome;
OPEN arq; FETCH arq INTO @f;
WHILE @@FETCH_STATUS = 0
BEGIN
    IF EXISTS (SELECT 1 FROM aplicacoes.dbo.Aplicativo_XE_CapturaVendaDeak_Bruto WHERE arquivo = @f)
    BEGIN
        SET @msg = N'  ' + @f + N' ja carregado, pulando.';
        RAISERROR(@msg, 0, 1) WITH NOWAIT;
    END
    ELSE
    BEGIN
        SET @msg = N'  carregando ' + @f + N' (' + CONVERT(varchar(8), GETDATE(), 108) + N')...';
        RAISERROR(@msg, 0, 1) WITH NOWAIT;
        SET @Arquivo = @Pasta + @f;
        INSERT aplicacoes.dbo.Aplicativo_XE_CapturaVendaDeak_Bruto (arquivo, evento, event_data)
        SELECT @f, x.object_name, CAST(x.event_data AS nvarchar(max))
        FROM sys.fn_xe_file_target_read_file(@Arquivo, NULL, NULL, NULL) AS x;
        SET @n = @@ROWCOUNT;
        SET @msg = N'  ' + @f + N': ' + CAST(@n AS nvarchar(12)) + N' eventos.';
        RAISERROR(@msg, 0, 1) WITH NOWAIT;
    END
    FETCH arq INTO @f;
END
CLOSE arq; DEALLOCATE arq;

SELECT arquivo, eventos = COUNT(*) FROM aplicacoes.dbo.Aplicativo_XE_CapturaVendaDeak_Bruto GROUP BY arquivo ORDER BY arquivo;
RAISERROR(N'ETAPA 6A OK. Proximo: ETAPA 6B.', 0, 1) WITH NOWAIT;
GO


/* ---------------------------------------------------------------------
   ETAPA 6B - CONVERTER EM COLUNAS (lotes de 50.000 eventos)
   Cria aplicacoes.dbo.Aplicativo_XE_CapturaVendaDeak.
   Selecione o bloco INTEIRO (6B.1 e 6B.2, ate o segundo GO) e rode.
   Se cair no meio, rode de novo: continua do ultimo lote gravado.
   --------------------------------------------------------------------- */
-- 6B.1: prepara a tabela (lote separado: uma tabela antiga, sem a coluna id, e descartada)
USE master;
-- tabela de uma tentativa antiga (sem a coluna id) e descartada
IF OBJECT_ID(N'aplicacoes.dbo.Aplicativo_XE_CapturaVendaDeak') IS NOT NULL
   AND COL_LENGTH(N'aplicacoes.dbo.Aplicativo_XE_CapturaVendaDeak', N'id') IS NULL
    DROP TABLE aplicacoes.dbo.Aplicativo_XE_CapturaVendaDeak;

IF OBJECT_ID(N'aplicacoes.dbo.Aplicativo_XE_CapturaVendaDeak') IS NULL
    CREATE TABLE aplicacoes.dbo.Aplicativo_XE_CapturaVendaDeak (
        id bigint NOT NULL PRIMARY KEY, seq bigint, hora datetime2(3), evento nvarchar(60), spid int,
        transacao bigint, objeto nvarchar(256), linhas bigint, duracao_us bigint, erro int,
        texto nvarchar(max), texto_lote nvarchar(max), banco nvarchar(128), host nvarchar(128),
        programa nvarchar(256), login nvarchar(128));
GO

-- 6B.2: converte em lotes
USE master;
SET NOCOUNT ON;
DECLARE @msg nvarchar(2000), @Lote int = 50000, @ultimo bigint, @total bigint, @n int;

SELECT @total = MAX(id) FROM aplicacoes.dbo.Aplicativo_XE_CapturaVendaDeak_Bruto;
SELECT @ultimo = ISNULL(MAX(id), 0) FROM aplicacoes.dbo.Aplicativo_XE_CapturaVendaDeak;
DECLARE @fuso int = DATEDIFF(MINUTE, GETUTCDATE(), GETDATE());

-- o XML de cada evento e convertido UMA vez numa tabela temporaria do lote,
-- e so depois os campos sao lidos (antes o SQL convertia o texto a cada campo)
IF OBJECT_ID('tempdb..#x') IS NOT NULL DROP TABLE #x;
CREATE TABLE #x (id bigint NOT NULL PRIMARY KEY, evento nvarchar(60), ed xml);

WHILE @ultimo < @total
BEGIN
    TRUNCATE TABLE #x;
    INSERT #x (id, evento, ed)
    SELECT TOP (@Lote) b.id, b.evento, CAST(b.event_data AS xml)
    FROM aplicacoes.dbo.Aplicativo_XE_CapturaVendaDeak_Bruto AS b
    WHERE b.id > @ultimo
    ORDER BY b.id;

    SET @n = @@ROWCOUNT;
    IF @n = 0 BREAK;

    INSERT aplicacoes.dbo.Aplicativo_XE_CapturaVendaDeak
    SELECT
        x.id,
        seq        = x.ed.value('(event/action[@name="event_sequence"]/value/text())[1]', 'bigint'),
        hora       = DATEADD(MINUTE, @fuso, x.ed.value('(event/@timestamp)[1]', 'datetime2(3)')),
        evento     = x.evento,
        spid       = x.ed.value('(event/action[@name="session_id"]/value/text())[1]', 'int'),
        transacao  = x.ed.value('(event/action[@name="transaction_id"]/value/text())[1]', 'bigint'),
        objeto     = x.ed.value('(event/data[@name="object_name"]/value/text())[1]', 'nvarchar(256)'),
        linhas     = x.ed.value('(event/data[@name="row_count"]/value/text())[1]', 'bigint'),
        duracao_us = x.ed.value('(event/data[@name="duration"]/value/text())[1]', 'bigint'),
        erro       = x.ed.value('(event/data[@name="error_number"]/value/text())[1]', 'int'),
        texto      = COALESCE(
                        x.ed.value('(event/data[@name="statement"]/value/text())[1]',  'nvarchar(max)'),
                        x.ed.value('(event/data[@name="batch_text"]/value/text())[1]', 'nvarchar(max)'),
                        x.ed.value('(event/data[@name="message"]/value/text())[1]',    'nvarchar(max)')),
        texto_lote = x.ed.value('(event/action[@name="sql_text"]/value/text())[1]', 'nvarchar(max)'),
        banco      = x.ed.value('(event/action[@name="database_name"]/value/text())[1]', 'nvarchar(128)'),
        host       = x.ed.value('(event/action[@name="client_hostname"]/value/text())[1]', 'nvarchar(128)'),
        programa   = x.ed.value('(event/action[@name="client_app_name"]/value/text())[1]', 'nvarchar(256)'),
        login      = x.ed.value('(event/action[@name="username"]/value/text())[1]', 'nvarchar(128)')
    FROM #x AS x;

    SELECT @ultimo = MAX(id) FROM #x;
    SET @msg = N'  ' + CAST(@ultimo AS nvarchar(20)) + N' de ' + CAST(@total AS nvarchar(20))
             + N' convertidos (' + CONVERT(varchar(8), GETDATE(), 108) + N')';
    RAISERROR(@msg, 0, 1) WITH NOWAIT;
END
DROP TABLE #x;

RAISERROR(N'ETAPA 6B OK. Proximo: ETAPA 6C.', 0, 1) WITH NOWAIT;
GO


/* ---------------------------------------------------------------------
   ETAPA 6C - RESUMOS (2 grades pequenas: copie/salve e envie na thread)
     Grade 1 - VENDEDORES: spids e horarios em que o SQL cita cada vendedor
     Grade 2 - OBJETOS: tabelas/procedures mais executadas na captura inteira
   --------------------------------------------------------------------- */
USE master;
SET NOCOUNT ON;
DECLARE @Vendedores nvarchar(max) = N'ANDRESSA,ANDERSON C';    -- nomes como em deak.dbo.Usuario
DECLARE @lista nvarchar(max) = @Vendedores + N',', @item nvarchar(256), @pos int;
DECLARE @v TABLE (vendedor nvarchar(128));
WHILE LEN(@lista) > 0
BEGIN
    SET @pos = CHARINDEX(N',', @lista);
    SET @item = LTRIM(RTRIM(LEFT(@lista, @pos - 1)));
    SET @lista = SUBSTRING(@lista, @pos + 1, 2147483647);
    IF @item <> N'' INSERT @v VALUES (@item);
END

SELECT RESUMO = 'VENDEDORES', v.vendedor, c.spid, c.programa,
       eventos_citando = COUNT(*), primeira = MIN(c.hora), ultima = MAX(c.hora)
FROM aplicacoes.dbo.Aplicativo_XE_CapturaVendaDeak AS c
JOIN @v AS v ON c.texto LIKE N'%''' + v.vendedor + N'''%'
GROUP BY v.vendedor, c.spid, c.programa
ORDER BY v.vendedor, primeira;

SELECT RESUMO = 'OBJETOS', evento, objeto, execucoes = COUNT(*), linhas = SUM(linhas),
       spids = COUNT(DISTINCT spid), primeira = MIN(hora), ultima = MAX(hora)
FROM aplicacoes.dbo.Aplicativo_XE_CapturaVendaDeak
GROUP BY evento, objeto
ORDER BY execucoes DESC;
GO


/* ---------------------------------------------------------------------
   ETAPA 6D - EXPORTAR SO OS VENDEDORES
   Preencha @Spids com os spids da grade VENDEDORES (6C) e, se quiser,
   o intervalo de horario. Salve a grade como CSV e envie na thread.
   --------------------------------------------------------------------- */
USE master;
SET NOCOUNT ON;
DECLARE @Spids nvarchar(max) = N'';                  -- ex.: N'215,348'
DECLARE @De    datetime2(3)  = NULL;                 -- ex.: '2026-12-10 11:00'
DECLARE @Ate   datetime2(3)  = NULL;                 -- ex.: '2026-12-10 11:45'

SELECT c.*
FROM aplicacoes.dbo.Aplicativo_XE_CapturaVendaDeak AS c
WHERE (@Spids = N'' OR CHARINDEX(N',' + CAST(c.spid AS nvarchar(12)) + N',', N',' + REPLACE(@Spids, N' ', N'') + N',') > 0
       OR c.texto LIKE N'%XE[_]MARCA%')
  AND (@De  IS NULL OR c.hora >= @De)
  AND (@Ate IS NULL OR c.hora <= @Ate)
ORDER BY c.hora, c.seq;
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
   ETAPA 8 - LIMPAR A BASE GERADA (rode ANTES de uma nova captura,
             senao a 6A/6B misturam a captura antiga com a nova)
   Tire o comentario das 2 linhas abaixo para rodar.
   ===================================================================== */
-- IF OBJECT_ID(N'aplicacoes.dbo.Aplicativo_XE_CapturaVendaDeak') IS NOT NULL
--     DROP TABLE aplicacoes.dbo.Aplicativo_XE_CapturaVendaDeak;
-- IF OBJECT_ID(N'aplicacoes.dbo.Aplicativo_XE_CapturaVendaDeak_Bruto') IS NOT NULL
--     DROP TABLE aplicacoes.dbo.Aplicativo_XE_CapturaVendaDeak_Bruto;
GO
