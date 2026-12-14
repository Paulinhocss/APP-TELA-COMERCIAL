/*
  CAPTURA XE - VENDA DEAK
  00 - Descobrir como o Deak se conecta (SOMENTE LEITURA)

  Rode com o Deak ABERTO na maquina onde voce vai fazer a venda de teste.
  Anote host_name, program_name e login_name da linha que corresponde a essa maquina.
  Esses valores vao para as variaveis do script 01.
*/
USE master;
GO

SELECT
    s.host_name,
    s.program_name,
    s.login_name,
    banco          = DB_NAME(s.database_id),
    sessoes        = COUNT(*),
    ultima_atividade = MAX(s.last_request_end_time)
FROM sys.dm_exec_sessions AS s
WHERE s.is_user_process = 1
  AND s.database_id = DB_ID(N'deak')
GROUP BY s.host_name, s.program_name, s.login_name, s.database_id
ORDER BY s.host_name, s.program_name;

-- Versao do SQL Server (XE com estes eventos exige 2012 ou superior)
SELECT versao = @@VERSION;

-- Sessoes do Deak que parecem ser dos vendedores ANDRESSA / ANDERSON C
-- (se o nome aparecer no host, no programa ou no login, ja sabemos o que filtrar)
SELECT s.session_id, s.host_name, s.program_name, s.login_name, s.login_time
FROM sys.dm_exec_sessions AS s
WHERE s.is_user_process = 1
  AND s.database_id = DB_ID(N'deak')
  AND (   s.host_name    LIKE N'%ANDRESSA%' OR s.host_name    LIKE N'%ANDERSON%'
       OR s.program_name LIKE N'%ANDRESSA%' OR s.program_name LIKE N'%ANDERSON%'
       OR s.login_name   LIKE N'%ANDRESSA%' OR s.login_name   LIKE N'%ANDERSON%');

-- Confirma como os dois estao cadastrados como usuarios do Deak (leitura)
SELECT U.Usuario, U.Grupo, U.Funcao
FROM deak.dbo.Usuario AS U
WHERE U.Usuario LIKE N'ANDRESSA%' OR U.Usuario LIKE N'ANDERSON%';
