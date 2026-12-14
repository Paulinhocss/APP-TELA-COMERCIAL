// S1: interpretação da solicitação do cliente e score de produtos (funções puras).
// @ts-nocheck
import { n } from '../utils/numeros';

// ===== S1 · Solicitação do cliente / produtos / fornecedores =====
export function semAcento(texto) {
  return String(texto || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .trim();
}

export function normalizaDescricao(texto) {
  return semAcento(texto)
    .replace(/,/g, '.')
    .replace(/\s+/g, ' ')
    .trim();
}

export const COR_ALIASES = {
  BRANCO: ['BRANCO', 'BCO', 'BC', 'BR'],
  PRETO: ['PRETO', 'PTO', 'PT'],
  VERMELHO: ['VERMELHO', 'VERM', 'VM'],
  AMARELO: ['AMARELO', 'AMAR', 'AM'],
  AZUL: ['AZUL', 'AZ'],
  VERDE: ['VERDE', 'VD'],
  CINZA: ['CINZA', 'CZ'],
  MARROM: ['MARROM', 'MR'],
  LARANJA: ['LARANJA', 'LJ'],
};

export const TODAS_CORES = Object.entries(COR_ALIASES);

export function coresEncontradas(descricao) {
  const tokens = new Set(tokeniza(descricao));
  return TODAS_CORES
    .filter(([, aliases]) => aliases.some(a => tokens.has(a)))
    .map(([cor]) => cor);
}

export function compatibilidadeCor(descricao, corSolicitada) {
  const solicitada = semAcento(corSolicitada);
  const encontrouSolicitada = temCor(descricao, solicitada);
  const encontradas = coresEncontradas(descricao);
  const temOutraCor = encontradas.some(c => c !== solicitada);
  return {
    encontrouSolicitada,
    temOutraCor,
    coresEncontradas: encontradas,
    compativel: encontrouSolicitada && !temOutraCor,
  };
}

export function tokeniza(texto) {
  return normalizaDescricao(texto)
    .replace(/[^A-Z0-9.]+/g, ' ')
    .split(/\s+/)
    .filter(Boolean);
}

export function temCor(descricao, cor) {
  const aliases = COR_ALIASES[semAcento(cor)] || [semAcento(cor)];
  const tokens = new Set(tokeniza(descricao));
  return aliases.some(a => tokens.has(a));
}

export function temCategoria(descricao, categoria) {
  const d = normalizaDescricao(descricao);
  const c = semAcento(categoria);
  if (c.startsWith('FIO') || c.startsWith('CABO')) {
    return d.includes('FIO') || d.includes('CABO');
  }
  return c ? d.includes(c) : false;
}

export function temBitola(descricao, bitola) {
  if (bitola === null || bitola === undefined || bitola === '') return false;
  const solicitada = Number(String(bitola).replace(',', '.'));
  if (!Number.isFinite(solicitada)) return false;

  // Importante: não usamos includes("6MM"), porque isso também casa com "16MM".
  // Extraímos as bitolas completas que antecedem MM/MM2 e comparamos numericamente.
  const d = normalizaDescricao(descricao);
  const encontrados = [...d.matchAll(/(?:^|[^0-9.])(\d+(?:\.\d+)?)\s*MM(?:2|²)?(?=$|[^0-9])/g)]
    .map(m => Number(m[1]))
    .filter(Number.isFinite);

  return encontrados.some(v => Math.abs(v - solicitada) < 0.0001);
}

export function scoreProduto(item, row) {
  let score = 0;
  const bitolaCompativel = temBitola(row.DescricaoProduto, item.bitola);
  const corInfo = compatibilidadeCor(row.DescricaoProduto, item.cor);
  const categoriaCompativel = temCategoria(row.DescricaoProduto, item.categoria);

  if (bitolaCompativel) score += 60;
  if (corInfo.compativel) score += 30;
  else if (corInfo.encontrouSolicitada) score += 15;
  else if (corInfo.temOutraCor) score -= 80;
  if (categoriaCompativel) score += 10;

  return {
    score,
    bitolaCompativel,
    corCompativel: corInfo.compativel,
    categoriaCompativel,
    coresEncontradas: corInfo.coresEncontradas,
    elegivelAuto: bitolaCompativel && corInfo.compativel && categoriaCompativel,
  };
}

export function interpretarSolicitacao(texto) {
  const linhas = String(texto || '')
    .replace(/\r/g, '')
    .split('\n')
    .map(l => l.trim())
    .filter(Boolean);

  const itens = [];
  let categoria = '';
  let bitola = null;
  let emTotal = false;
  let pendente = null;

  const numero = valor => Number(String(valor || '').replace(',', '.'));

  const adicionar = ({ bitolaItem, cor, quantidade, original }) => {
    const b = numero(bitolaItem);
    const q = numero(quantidade);
    if (!Number.isFinite(b) || !Number.isFinite(q) || q <= 0 || !String(cor || '').trim()) return false;

    itens.push({
      id: itens.length + 1,
      categoria: categoria || 'Produto',
      bitola: b,
      cor: String(cor).trim(),
      quantidade: q,
      textoOriginal: original,
    });
    return true;
  };

  for (const original of linhas) {
    const limpa = original
      .replace(/^[-*•✓]+\s*/, '')
      .replace(/\*+/g, '')
      .trim();

    if (!limpa) continue;
    const up = semAcento(limpa);

    if (/^TOTAL\b/.test(up)) {
      emTotal = true;
      pendente = null;
      continue;
    }
    if (emTotal) continue;

    // Formato clássico: linha contendo somente a bitola, ex.: "2,5 mm".
    const bitolaMatch = limpa.match(/^(\d+(?:[.,]\d+)?)\s*(?:mm(?:²|2)?)?\s*$/i);
    if (bitolaMatch) {
      bitola = numero(bitolaMatch[1]);
      pendente = null;
      continue;
    }

    // Formato clássico: "Branco — 8 un." após uma linha de bitola.
    const itemMatch = limpa.match(/^(.+?)\s*(?:—|–|-|:)\s*(\d+(?:[.,]\d+)?)\s*(?:un\.?|und\.?|unidades?)?\s*\.?$/i);
    if (itemMatch && bitola !== null && !/^SOLICITADO\b/i.test(limpa)) {
      if (adicionar({ bitolaItem: bitola, cor: itemMatch[1], quantidade: itemMatch[2], original })) {
        pendente = null;
        continue;
      }
    }

    // Formato em uma linha: "2,5 mm Branco — 8 un.".
    const combinado = limpa.match(/^(\d+(?:[.,]\d+)?)\s*mm(?:²|2)?\s+(.+?)\s*(?:—|–|-|:)\s*(\d+(?:[.,]\d+)?)\s*(?:un\.?|und\.?|unidades?)?\s*\.?$/i);
    if (combinado) {
      bitola = numero(combinado[1]);
      if (adicionar({ bitolaItem: bitola, cor: combinado[2], quantidade: combinado[3], original })) {
        pendente = null;
        continue;
      }
    }

    // Também aceita: "2,5 mm Branco 8 un." (sem travessão/dois-pontos).
    const combinadoLivre = limpa.match(/^(\d+(?:[.,]\d+)?)\s*mm(?:²|2)?\s+(.+?)\s+(\d+(?:[.,]\d+)?)\s*(?:un\.?|und\.?|unidades?)\s*\.?$/i);
    if (combinadoLivre) {
      bitola = numero(combinadoLivre[1]);
      if (adicionar({ bitolaItem: bitola, cor: combinadoLivre[2], quantidade: combinadoLivre[3], original })) {
        pendente = null;
        continue;
      }
    }

    // Formato de conferência/teste em duas linhas:
    // "2,5 mm Branco" + "Solicitado: 8 un.".
    const descricaoPendente = limpa.match(/^(\d+(?:[.,]\d+)?)\s*mm(?:²|2)?\s+(.+?)\s*$/i);
    if (descricaoPendente && !/\b(?:ROLO|BOBINA|BLISTER)\b/i.test(limpa)) {
      bitola = numero(descricaoPendente[1]);
      pendente = {
        bitola,
        cor: descricaoPendente[2].trim(),
        original,
      };
      continue;
    }

    const solicitado = limpa.match(/^SOLICITADO\s*:\s*(\d+(?:[.,]\d+)?)\s*(?:un\.?|und\.?|unidades?|m|mt|metros?)?\s*\.?$/i);
    if (solicitado && pendente) {
      adicionar({
        bitolaItem: pendente.bitola,
        cor: pendente.cor,
        quantidade: solicitado[1],
        original: `${pendente.original} | ${original}`,
      });
      pendente = null;
      continue;
    }

    // Linhas de contexto de uma conferência não viram cabeçalho nem item.
    if (/^(?:PRODUTO|ROLO|BOBINA|BLISTER|FABRICANTE|FORNECEDOR)\b/i.test(limpa)) {
      continue;
    }

    // Linha textual sem quantidade: tratamos como categoria/cabeçalho.
    if (!/\d/.test(limpa) && limpa.length <= 60) {
      categoria = limpa.replace(/:$/, '').trim();
    }
  }

  return {
    itens,
    resumo: {
      linhasIdentificadas: itens.length,
      quantidadeTotal: itens.reduce((s, i) => s + Number(i.quantidade || 0), 0),
    },
  };
}
