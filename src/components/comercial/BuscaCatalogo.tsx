import { useEffect, useRef, useState, type FormEvent } from 'react';
import { pesquisarCatalogo } from '../../services/catalogo';
import type { ProdutoCatalogo } from '../../types/comercial';
import { Icone } from '../layout/Icone';

type Estado =
  | { tipo: 'ocioso' }
  | { tipo: 'carregando' }
  | { tipo: 'erro'; mensagem: string }
  | { tipo: 'ok'; termo: string; itens: ProdutoCatalogo[] };

/**
 * Consulta rápida ao catálogo (somente leitura). A inclusão de itens no
 * orçamento continua pelo fluxo homologado da solicitação.
 */
export function BuscaCatalogo() {
  const [termo, setTermo] = useState('');
  const [estado, setEstado] = useState<Estado>({ tipo: 'ocioso' });
  const [copiado, setCopiado] = useState<number | null>(null);
  const controle = useRef<AbortController | null>(null);

  useEffect(() => () => controle.current?.abort(), []);

  async function pesquisar(e?: FormEvent) {
    e?.preventDefault();
    const t = termo.trim();
    if (t.length < 2) {
      setEstado({ tipo: 'erro', mensagem: 'Informe ao menos 2 caracteres.' });
      return;
    }
    controle.current?.abort();
    controle.current = new AbortController();
    setEstado({ tipo: 'carregando' });
    try {
      const itens = await pesquisarCatalogo(t, controle.current.signal);
      setEstado({ tipo: 'ok', termo: t, itens });
    } catch (err) {
      if ((err as Error).name === 'AbortError') return;
      setEstado({ tipo: 'erro', mensagem: (err as Error).message });
    }
  }

  async function copiarCodigo(codigo: number) {
    try {
      await navigator.clipboard.writeText(String(codigo));
      setCopiado(codigo);
      window.setTimeout(() => setCopiado((c) => (c === codigo ? null : c)), 1500);
    } catch {
      /* área de transferência indisponível: ignora */
    }
  }

  const limpar = () => {
    controle.current?.abort();
    setTermo('');
    setEstado({ tipo: 'ocioso' });
  };

  return (
    <section className="tc-busca" aria-label="Consulta de catálogo">
      <form className="tc-busca-barra" onSubmit={pesquisar} role="search">
        <span className="tc-busca-icone"><Icone nome="busca" /></span>
        <input
          type="search"
          value={termo}
          onChange={(e) => setTermo(e.target.value)}
          onKeyDown={(e) => e.key === 'Escape' && limpar()}
          placeholder="Buscar por código, descrição ou fabricante"
          aria-label="Buscar por código, descrição ou fabricante"
        />
        <button type="submit" className="tc-btn tc-btn-primario" disabled={estado.tipo === 'carregando'}>
          {estado.tipo === 'carregando' ? 'Buscando…' : 'Buscar'}
        </button>
      </form>

      {estado.tipo === 'erro' && <div className="tc-busca-msg bad">{estado.mensagem}</div>}

      {estado.tipo === 'ok' && (
        <div className="tc-busca-resultados">
          <div className="tc-busca-resultados-head">
            <span>
              {estado.itens.length ? `${estado.itens.length}${estado.itens.length === 80 ? '+' : ''} resultado(s) para “${estado.termo}”` : `Nada encontrado para “${estado.termo}”`}
            </span>
            <span className="hint">Consulta somente leitura · para orçar, cole a solicitação abaixo</span>
            <button type="button" className="tc-btn tc-btn-ghost tc-btn-sm" onClick={limpar}>Fechar</button>
          </div>
          {estado.itens.length > 0 && (
            <div className="tc-tabela-wrap">
              <table className="tc-tabela">
                <thead>
                  <tr><th>Código</th><th>Produto</th><th>Fabricante</th><th>Ref. fabricante</th><th aria-label="Ações" /></tr>
                </thead>
                <tbody>
                  {estado.itens.map((p) => (
                    <tr key={`${p.CodProduto_ID}-${p.CodFabricante_ID}`}>
                      <td className="tc-mono">{p.CodProduto_ID}</td>
                      <td>{p.DescricaoProduto}</td>
                      <td>{p.NomeFabricante}</td>
                      <td className="tc-mono tc-muted">{p.RefFabricante || '—'}</td>
                      <td>
                        <button type="button" className="tc-btn tc-btn-ghost tc-btn-sm" onClick={() => copiarCodigo(p.CodProduto_ID)} title="Copiar código">
                          {copiado === p.CodProduto_ID ? <><Icone nome="check" tamanho={14} /> Copiado</> : <><Icone nome="copiar" tamanho={14} /> Código</>}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
