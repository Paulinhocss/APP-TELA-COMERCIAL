// Conversões numéricas usadas pelas rotas.
// @ts-nocheck

export function numeroValido(raw) {
  const n = Number(raw);
  return Number.isInteger(n) && n > 0 ? n : null;
}

export function n(v) {
  if (v === null || v === undefined || v === '') return null;
  const value = Number(v);
  return Number.isFinite(value) ? value : null;
}
