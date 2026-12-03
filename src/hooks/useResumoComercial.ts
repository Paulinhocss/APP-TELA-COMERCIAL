import { useEffect, useState } from 'react';
import { EVENTO_RESUMO, lerUltimoResumo } from '../legacy/ponteComercial';
import { resumoInicial, type ResumoComercial } from '../types/comercial';

/** Acompanha o resumo publicado pelo motor homologado. */
export function useResumoComercial(): ResumoComercial {
  const [resumo, setResumo] = useState<ResumoComercial>(() => lerUltimoResumo() ?? resumoInicial);

  useEffect(() => {
    const aoPublicar = (e: Event) => setResumo((e as CustomEvent<ResumoComercial>).detail);
    window.addEventListener(EVENTO_RESUMO, aoPublicar);
    const atual = lerUltimoResumo();
    if (atual) setResumo(atual);
    return () => window.removeEventListener(EVENTO_RESUMO, aoPublicar);
  }, []);

  return resumo;
}
