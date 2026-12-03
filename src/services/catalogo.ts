import type { ProdutoCatalogo } from '../types/comercial';

/** Consulta somente leitura ao catálogo (código, descrição, fabricante ou referência). */
export async function pesquisarCatalogo(termo: string, signal?: AbortSignal): Promise<ProdutoCatalogo[]> {
  const r = await fetch(`/api/produtos/pesquisar/texto?q=${encodeURIComponent(termo)}`, { signal });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error((d as { erro?: string }).erro || `Erro ${r.status}`);
  return Array.isArray(d) ? (d as ProdutoCatalogo[]) : [];
}
