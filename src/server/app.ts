// Monta a aplicação Express. A ordem de registro das rotas é a mesma do server.ts original.
// @ts-nocheck
import { registrarRotasClientes } from './routes/clientes';
import { registrarRotasComercial } from './routes/comercial';
import { registrarRotasHomologacao } from './routes/homologacao';
import { registrarRotasOrcamentoTeste } from './routes/orcamentoTeste';
import { registrarRotasPagamento } from './routes/pagamento';
import { registrarRotasProdutos } from './routes/produtos';

const path = require('path');
const express = require('express');
const cors = require('cors');

export const DIST_DIR = path.resolve(process.cwd(), 'dist');

export function criarApp() {
  const app = express();

  app.use(cors());
  app.use(express.json({ limit: '1mb' }));
  app.use(express.static(DIST_DIR));

  registrarRotasHomologacao(app);
  registrarRotasProdutos(app);
  registrarRotasComercial(app);
  registrarRotasClientes(app);
  registrarRotasPagamento(app);
  registrarRotasOrcamentoTeste(app);

  app.get(['/','/solicitacao','/estrutura'], (req, res, next) => {
    const arquivo = path.join(DIST_DIR, 'index.html');
    res.sendFile(arquivo, (err) => {
      if (err) next(new Error('Frontend React ainda nao foi compilado. Execute npm run build ou use npm run dev.'));
    });
  });

  app.use((err, req, res, next) => {
    console.error('[ERRO]', err);
    res.status(err.status || 500).json({ erro: err.message || 'Erro interno.' });
  });

  return app;
}
