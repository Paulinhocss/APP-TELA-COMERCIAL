import type { ResumoComercial } from '../types/comercial';

/**
 * Ponte entre o adaptador legado (solicitacao.ts) e os componentes React.
 * O legado só PUBLICA uma fotografia do estado; o React só LÊ. Nenhuma regra
 * de preço, alçada ou gravação passa por aqui.
 */
export const EVENTO_RESUMO = 'comercial:resumo';

let ultimoResumo: ResumoComercial | null = null;

export function publicarResumoComercial(resumo: ResumoComercial) {
  ultimoResumo = resumo;
  window.dispatchEvent(new CustomEvent<ResumoComercial>(EVENTO_RESUMO, { detail: resumo }));
}

export function lerUltimoResumo() {
  return ultimoResumo;
}

type FuncaoLegada = (...args: unknown[]) => unknown;

/** Chama uma função exposta pelo adaptador legado em window, se existir. */
export function chamarLegado(nome: string, ...args: unknown[]) {
  const fn = (window as unknown as Record<string, FuncaoLegada | undefined>)[nome];
  if (typeof fn === 'function') return fn(...args);
  console.warn(`[ponte comercial] função legada "${nome}" indisponível.`);
  return undefined;
}
