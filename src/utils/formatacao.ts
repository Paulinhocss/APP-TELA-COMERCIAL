const moeda = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
const numero = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 3 });
const percentual = new Intl.NumberFormat('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 });

export const formatarMoeda = (v: number) => moeda.format(Number(v || 0));
export const formatarNumero = (v: number) => numero.format(Number(v || 0));
export const formatarPercentual = (v: number | null) => (v === null || !Number.isFinite(v) ? '—' : `${percentual.format(v)}%`);

/** Rola até um elemento e coloca o foco nele, se estiver visível. */
export function focarElemento(id: string) {
  const el = document.getElementById(id);
  if (!el || el.offsetParent === null) return false;
  el.scrollIntoView({ behavior: 'smooth', block: 'center' });
  (el as HTMLElement).focus({ preventScroll: true });
  return true;
}
