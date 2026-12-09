/*
  CAPTURA XE - VENDA DEAK
  02 - Iniciar / acompanhar / parar a captura
  Rode cada bloco separadamente (selecione e F5).
*/
USE master;
GO

-- [A] INICIAR (imediatamente antes de comecar a venda no Deak)
ALTER EVENT SESSION [XE_Deak_Venda] ON SERVER STATE = START;
SELECT 'XE_MARCA 00 - inicio da captura';
GO

-- [B] MARCAR ETAPA (troque o texto a cada etapa do roteiro)
SELECT 'XE_MARCA 01 - abrir tela de venda';
GO

-- [C] CONFERIR se esta rodando e onde esta gravando
SELECT s.name, s.create_time, arquivo = CAST(t.target_data AS xml).value('(EventFileTarget/File/@name)[1]', 'nvarchar(400)')
FROM sys.dm_xe_sessions AS s
JOIN sys.dm_xe_session_targets AS t ON t.event_session_address = s.address
WHERE s.name = N'XE_Deak_Venda';
GO

-- [D] PARAR (logo depois de terminar a venda)
SELECT 'XE_MARCA 99 - fim da captura';
WAITFOR DELAY '00:00:03';   -- da tempo do marcador ser gravado
ALTER EVENT SESSION [XE_Deak_Venda] ON SERVER STATE = STOP;
GO

-- [E] REMOVER a sessao quando nao precisar mais (os arquivos .xel continuam na pasta)
-- DROP EVENT SESSION [XE_Deak_Venda] ON SERVER;
