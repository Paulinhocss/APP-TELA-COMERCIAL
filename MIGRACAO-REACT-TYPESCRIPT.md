# MIGRACAO REACT + TYPESCRIPT

Data: 29/09/2026

A base anterior em HTML/JavaScript foi preservada no historico Git e na branch:

backup/pre-react-typescript

## Estrutura nova

- index.html: entrada do Vite
- src/main.tsx: bootstrap React
- src/App.tsx: roteamento simples da homologacao
- src/pages: paginas React
- src/legacy: adaptadores TypeScript para a logica ja homologada
- src/server/server.ts: API Express/SQL Server em TypeScript
- vite.config.ts: Vite com proxy de /api para a porta 3010

## Diretriz daqui em diante

Nao criar novas regras em HTML com script inline.
Toda funcionalidade nova deve nascer em React + TypeScript.
Quando uma area existente for alterada, migrar aquele bloco do adaptador legado para componente/hook tipado sempre que for seguro.

## Fase 3 · layout moderno e componentes (03/12/2026)

- `src/components/layout`: `BarraSuperior` (VANGUARD | TELA COMERCIAL) e `Icone`.
- `src/components/comercial`: `CabecalhoOrcamento` (cliente, filial, pagamento), `BuscaCatalogo` (consulta somente leitura em `/api/produtos/pesquisar/texto`), `EntradaSolicitacao`, `ResumoOrcamento` (rodapé fixo) e `CartaoIndicador`.
- `src/legacy/ponteComercial.ts`: o motor homologado publica um resumo somente leitura (evento `comercial:resumo`) ao final de `renderResumo()`; o React apenas lê. Nenhuma regra de preço, alçada ou gravação mudou.
- `src/hooks/useResumoComercial.ts`, `src/services/catalogo.ts`, `src/types/comercial.ts`, `src/utils/formatacao.ts`.
- Estilos saíram da string TS para `src/styles/solicitacao.css` (regras legadas) + `src/styles/tela-comercial.css` (tema escuro e componentes novos).
- O campo `#filial` passou para o cartão de filial no topo, com o mesmo ID e o mesmo gatilho `alterarFilialOrcamento` no evento change.
- Páginas carregadas por rota (`React.lazy`), para o CSS de uma tela não afetar a outra.
- `package-lock.json` passa a ser versionado (`npm ci` reproduzível).

## Fase 3 · servidor modular e regras testadas (03/12/2026)

O antigo `src/server/server.ts` (2.040 linhas) foi dividido sem alterar código de negócio
(as 1.718 linhas de lógica foram movidas idênticas; as 18 rotas mantêm a mesma ordem):

- `server.ts`: só sobe a porta. `env.ts` carrega o `.env` antes de tudo. `app.ts` monta o Express.
- `db/conexao.ts`: pool SQL Server.
- `domain/`: funções puras (`solicitacao.ts` interpretação/score, `motorPreco.ts` motor S2.1 e múltiplos, `rascunho.ts`).
- `repositories/`: leituras SQL (`produtos`, `clientes`, `pagamento`, `alcada`).
- `services/homologacao.ts`: Deak × TESTE.
- `routes/`: uma função `registrarRotasX(app)` por área.

No front, as regras puras do motor homologado (cálculo do item, margem S2.2, alçada,
mínimo/múltiplo) foram para `src/domain/orcamento.ts`, tipadas; o legado chama esse módulo.
Testes: `npm test` (node:test via tsx).
