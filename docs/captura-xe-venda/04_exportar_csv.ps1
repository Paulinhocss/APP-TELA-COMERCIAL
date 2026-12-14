<#
  CAPTURA XE - VENDA DEAK
  04 - Exportar a captura (.xel) para CSV (SOMENTE LEITURA)

  Usa so o .NET do Windows (nao precisa instalar modulo).
  Exemplos (PowerShell, na pasta C:\APP-TELA-COMERCIAL\docs\captura-xe-venda):
    .\04_exportar_csv.ps1 -Servidor SERVIDORSQL
    .\04_exportar_csv.ps1 -Servidor SERVIDORSQL -Usuario sa -Senha "***"
  Se o Windows bloquear o script:  powershell -ExecutionPolicy Bypass -File .\04_exportar_csv.ps1 -Servidor SERVIDORSQL
#>
param(
    [Parameter(Mandatory = $true)][string]$Servidor,
    [string]$Arquivo = 'C:\XE\XE_Deak_Venda*.xel',   # caminho NO SERVIDOR SQL
    [string]$Saida   = "$PSScriptRoot\captura_venda_deak.csv",
    [string]$Usuario,
    [string]$Senha
)

$sqlFile = Join-Path $PSScriptRoot '03_ler_captura.sql'
$query = Get-Content -Raw -Encoding UTF8 $sqlFile
# o @Arquivo passa a vir do parametro do PowerShell
$query = $query -replace "DECLARE @Arquivo nvarchar\(260\) = N'[^']*';", ''

if ($Usuario) { $cs = "Server=$Servidor;Database=master;User ID=$Usuario;Password=$Senha;Application Name=CapturaXE" }
else          { $cs = "Server=$Servidor;Database=master;Integrated Security=SSPI;Application Name=CapturaXE" }

$cn = New-Object System.Data.SqlClient.SqlConnection $cs
$cmd = $cn.CreateCommand()
$cmd.CommandText = $query
$cmd.CommandTimeout = 0
[void]$cmd.Parameters.Add('@Arquivo', [System.Data.SqlDbType]::NVarChar, 260)
$cmd.Parameters['@Arquivo'].Value = $Arquivo

$tabela = New-Object System.Data.DataTable
$da = New-Object System.Data.SqlClient.SqlDataAdapter $cmd
[void]$da.Fill($tabela)

$tabela | Select-Object * -ExcludeProperty RowError, RowState, Table, ItemArray, HasErrors |
    Export-Csv -Path $Saida -Delimiter ';' -Encoding UTF8 -NoTypeInformation

Write-Host "Eventos exportados: $($tabela.Rows.Count)"
Write-Host "Arquivo: $Saida"
