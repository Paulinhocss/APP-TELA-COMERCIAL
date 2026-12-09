/*
  CAPTURA XE - VENDA DEAK
  02 - Iniciar a captura por 15 minutos com parada automatica

  COMO USAR:
  - Abra ESTE arquivo numa aba do SSMS e rode o bloco [A] inteiro (F5).
    A aba fica "Executando..." por 15 minutos e depois para a sessao sozinha.
    NAO cancele essa aba; se precisar parar antes, use o bloco [D] em OUTRA aba.
  - Os marcadores de etapa ([B]) e a conferencia ([C]) rodam em OUTRA aba do SSMS.
  - Se a aba [A] for fechada ou a conexao cair, a sessao continua ligada:
    rode o bloco [D] para parar. Os arquivos tem limite de 10 x 100 MB.
  - Para mudar o tempo, altere @Duracao (formato hh:mm:ss).
*/
USE master;
GO

-- [A] INICIAR E PARAR AUTOMATICAMENTE APOS 15 MINUTOS
DECLARE @Duracao char(8) = '00:15:00';

IF NOT EXISTS (SELECT 1 FROM sys.dm_xe_sessions WHERE name = N'XE_Deak_Venda')
    ALTER EVENT SESSION [XE_Deak_Venda] ON SERVER STATE = START;

SELECT 'XE_MARCA 00 - inicio da captura';
PRINT 'Captura iniciada as ' + CONVERT(varchar(8), GETDATE(), 108) + ', para as ' + CONVERT(varchar(8), DATEADD(SECOND, DATEDIFF(SECOND, 0, CAST(@Duracao AS time)), GETDATE()), 108);
RAISERROR('Pode iniciar a venda no Deak. Use outra aba para os marcadores.', 0, 1) WITH NOWAIT;

WAITFOR DELAY @Duracao;

SELECT 'XE_MARCA 99 - fim da captura (parada automatica)';
WAITFOR DELAY '00:00:03';
IF EXISTS (SELECT 1 FROM sys.dm_xe_sessions WHERE name = N'XE_Deak_Venda')
    ALTER EVENT SESSION [XE_Deak_Venda] ON SERVER STATE = STOP;
PRINT 'Captura encerrada as ' + CONVERT(varchar(8), GETDATE(), 108);
GO


/* ======================= RODAR EM OUTRA ABA ======================= */

-- [B] MARCAR ETAPA (troque o texto a cada etapa do roteiro)
SELECT 'XE_MARCA 01 - abrir tela de venda';
GO

-- [C] CONFERIR se esta rodando, desde quando e onde esta gravando
SELECT s.name, inicio = s.create_time,
       arquivo = CAST(t.target_data AS xml).value('(EventFileTarget/File/@name)[1]', 'nvarchar(400)')
FROM sys.dm_xe_sessions AS s
JOIN sys.dm_xe_session_targets AS t ON t.event_session_address = s.address
WHERE s.name = N'XE_Deak_Venda';
GO

-- [D] PARAR ANTES DO TEMPO (ou se a aba [A] foi fechada)
SELECT 'XE_MARCA 99 - fim da captura (parada manual)';
WAITFOR DELAY '00:00:03';
IF EXISTS (SELECT 1 FROM sys.dm_xe_sessions WHERE name = N'XE_Deak_Venda')
    ALTER EVENT SESSION [XE_Deak_Venda] ON SERVER STATE = STOP;
GO

-- [E] REMOVER a sessao quando nao precisar mais (os arquivos .xel continuam na pasta)
-- DROP EVENT SESSION [XE_Deak_Venda] ON SERVER;
