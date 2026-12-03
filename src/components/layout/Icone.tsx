/** Ícones lineares (24×24, traço) usados no layout. Sem dependências externas. */
const caminhos = {
  busca: 'M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14Zm9 16-4.35-4.35',
  cliente: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8Zm-7 8a7 7 0 0 1 14 0',
  filial: 'M4 20V9l8-5 8 5v11M9 20v-6h6v6M3 20h18',
  pagamento: 'M3 7h18v10H3zM3 11h18M7 15h3',
  documento: 'M7 3h7l5 5v13H7zM14 3v5h5M10 13h6M10 17h6',
  check: 'M5 12.5 10 17l9-10',
  salvar: 'M5 4h11l3 3v13H5zM8 4v5h7V4M8 20v-6h8v6',
  copiar: 'M9 9h10v11H9zM5 15V4h10'
} as const;

export type NomeIcone = keyof typeof caminhos;

export function Icone({ nome, tamanho = 18 }: { nome: NomeIcone; tamanho?: number }) {
  return (
    <svg width={tamanho} height={tamanho} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={caminhos[nome]} />
    </svg>
  );
}
