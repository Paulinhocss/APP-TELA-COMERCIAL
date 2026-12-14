/*
  CAPTURA XE - VENDA DEAK
  03 - Ler os arquivos .xel em forma de tabela (SOMENTE LEITURA)

  Ajuste @Arquivo para a pasta usada no script 01 (caminho NO SERVIDOR SQL).
  Permissao: VIEW SERVER STATE (2019 ou anterior) / VIEW SERVER PERFORMANCE STATE (2022).
  Para exportar: botao direito na grade > "Salvar Resultados Como..." (CSV),
  ou use o script 04_exportar_csv.ps1, que ja faz isso.
  Obs.: a coluna hora_utc esta em UTC (Brasilia = UTC-3).
*/
DECLARE @Arquivo nvarchar(260) = N'C:\XE\XE_Deak_Venda*.xel';

WITH x AS (
    SELECT ed = CAST(event_data AS xml)
    FROM sys.fn_xe_file_target_read_file(@Arquivo, NULL, NULL, NULL)
)
SELECT
    seq        = ed.value('(event/action[@name="event_sequence"]/value)[1]', 'bigint'),
    hora_utc   = ed.value('(event/@timestamp)[1]', 'datetime2(3)'),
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
ORDER BY hora_utc, seq;
