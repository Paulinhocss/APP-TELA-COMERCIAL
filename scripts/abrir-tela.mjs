// Abre a Tela Comercial no navegador padrão assim que a API (3010) e o Vite (5173) responderem.
// Usado por "npm run dev". Para não abrir: defina ABRIR_NAVEGADOR=0.
import { spawn } from 'node:child_process';

const PORTA_WEB = Number(process.env.WEB_PORT || 5173);
const PORTA_API = Number(process.env.PORT || 3010);
const URL_TELA = `http://localhost:${PORTA_WEB}/solicitacao`;
const LIMITE_MS = 90_000;

if (process.env.ABRIR_NAVEGADOR === '0') {
  console.log('Abertura automática desativada (ABRIR_NAVEGADOR=0).');
  process.exit(0);
}

const esperar = (ms) => new Promise((r) => setTimeout(r, ms));

// Qualquer resposta HTTP serve (a API responde 500 no /health se o banco estiver fora).
async function responde(url) {
  try {
    await fetch(url, { signal: AbortSignal.timeout(2000) });
    return true;
  } catch {
    return false;
  }
}

async function aguardar(url, nome, inicio) {
  while (Date.now() - inicio < LIMITE_MS) {
    if (await responde(url)) return true;
    await esperar(500);
  }
  console.warn(`${nome} não respondeu em ${LIMITE_MS / 1000}s; abrindo mesmo assim.`);
  return false;
}

function abrir(url) {
  const [cmd, args] =
    process.platform === 'win32' ? ['rundll32', ['url.dll,FileProtocolHandler', url]]
    : process.platform === 'darwin' ? ['open', [url]]
    : ['xdg-open', [url]];
  try {
    const p = spawn(cmd, args, { detached: true, stdio: 'ignore' });
    p.on('error', () => console.log(`Abra manualmente: ${url}`));
    p.unref();
  } catch {
    console.log(`Abra manualmente: ${url}`);
  }
}

const inicio = Date.now();
await Promise.all([
  aguardar(`http://localhost:${PORTA_API}/api/health`, 'API', inicio),
  aguardar(URL_TELA, 'Vite', inicio)
]);
console.log(`Tela Comercial pronta: ${URL_TELA}`);
abrir(URL_TELA);

// Continua vivo: o "concurrently -k" encerra tudo quando um processo termina.
setInterval(() => {}, 1 << 30);
