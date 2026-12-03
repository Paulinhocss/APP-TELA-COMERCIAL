// Backend TypeScript da Tela Comercial. Regras homologadas preservadas.
// Ponto de entrada: carrega o .env, monta o app (src/server/app.ts) e sobe a porta.
import './env';
import { criarApp } from './app';

const PORT = Number(process.env.PORT || 3010);

criarApp().listen(PORT, '0.0.0.0', () => {
  console.log(`API Tela Comercial: http://localhost:${PORT}`);
  console.log('🧪 Somente tabelas TESTE recebem gravação nesta versão.');
  console.log('🔎 Views do Deak são usadas somente para leitura.');
});
