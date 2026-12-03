// Conexão SQL Server (pool único). Banco auxiliar APLICACOES; views do Deak só leitura.
// @ts-nocheck
const sql = require('mssql');

export const dbConfig = {
  server: process.env.DB_SERVER,
  database: process.env.DB_NAME_APP || 'aplicacoes',
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD,
  port: Number(process.env.DB_PORT || 1433),
  options: {
    encrypt: true,
    trustServerCertificate: true,
    enableArithAbort: true,
  },
  pool: { max: 10, min: 0, idleTimeoutMillis: 30000 },
  connectionTimeout: 20000,
  requestTimeout: 60000,
};

let poolPromise = null;
export async function getPool() {
  if (!poolPromise) {
    const pool = new sql.ConnectionPool(dbConfig);
    pool.on('error', err => {
      console.error('[SQL] Erro na pool:', err.message);
      poolPromise = null;
    });
    poolPromise = pool.connect()
      .then(p => {
        console.log(`✅ SQL conectado: ${dbConfig.server} / ${dbConfig.database}`);
        return p;
      })
      .catch(err => {
        poolPromise = null;
        throw err;
      });
  }
  return poolPromise;
}
