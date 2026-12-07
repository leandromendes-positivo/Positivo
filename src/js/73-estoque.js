/* ==========================================================================
   Página: Estoque de peças novas — limite máximo por técnico.
   ========================================================================== */

function filtrarEstoque(D, s = UI.es) {
  const busca = normBusca(s.busca);
  return D.tecnicos.filter(t => (t.estoqueConhecido || t.temDados)
    && (!s.regiao || t.regiao === s.regiao) && (!s.status || t.statusNovas === s.status)
    && (!busca || normBusca(t.nome + ' ' + t.nomeOriginal).includes(busca)));
}

function renderEstoque() {
  const D = derivar();
  const s = UI.es;
  const estoque = estoqueConhecidoPainel(D);
  const conhecidas = new Set(D.frescor.filter((f) => f.tipo === "novas" && f.em).map((f) => f.regiao));
  if (!estoque.temRelatorio) {
    return vazio("caixa", "Sem peças novas importadas", "Importe as planilhas de peças novas para identificar estoques acima do limite máximo.", `<button class="btn prim" data-acao="ir" data-pagina="importar">Importar planilhas</button>`);
  }
  const cfg = D.cfg;
  const base = D.tecnicos.filter((t) => (t.estoqueConhecido || t.temDados));
  let lista = filtrarEstoque(D, s);
  lista = ordenarLista(lista, s.ordem, { nome: (t) => t.nome, novasQtd: (t) => t.novasQtd, dif: (t) => t.excessoNovas, itens: (t) => t.novasItens });
  const tipos = D.tiposEnvio;
  const k = { novas: estoque.total, novasTecnicos: estoque.tecnicos.length, mediaNovas: estoque.tecnicos.length ? estoque.total / estoque.tecnicos.length : 0, dentro: estoque.dentro.length, acima: estoque.acima.length };
  const contagem = (st) => base.filter((t) => (!s.regiao || t.regiao === s.regiao) && t.statusNovas === st).length;

  const kpis = `<div class="kpis kpis-4">
    ${kpi({ rotulo: "Peças novas para o limite", valor: fmtNum(k.novas), sub: `Saldo físico validado: ${fmtNum(somar(D.tecnicos,t=>t.novasTodas))} · exclui tipos configurados do limite` })}
    ${kpi({ rotulo: "Média por técnico", valor: fmtNum1(k.mediaNovas), sub: cfg.meta ? `limite padrão: ${cfg.meta} peças por técnico` : "sem limite padrão configurado" })}
    ${kpi({ rotulo: "Dentro do limite", valor: fmtNum(k.dentro), classe: "bom", sub: "estoque menor, inclusive zero, está regular", acao: `data-acao="status-es" data-status="ideal"` })}
    ${kpi({ rotulo: "Acima do limite", valor: fmtNum(k.acima), classe: k.acima ? "grave" : "", sub: "excesso para recolher ou redistribuir", acao: `data-acao="status-es" data-status="acima"` })}
  </div>`;

  const filtros = `<div class="barra-filtros">
    <div class="chips">
      <button class="chip${!s.status ? " ativo" : ""}" data-acao="status-es" data-status="">Todos</button>
      <button class="chip${s.status === "ideal" ? " ativo" : ""}" data-acao="status-es" data-status="ideal">Dentro do limite <span>${contagem("ideal")}</span></button>
      <button class="chip${s.status === "acima" ? " ativo" : ""}" data-acao="status-es" data-status="acima">Acima do limite <span>${contagem("acima")}</span></button>
      <button class="chip${s.status === "sem_meta" ? " ativo" : ""}" data-acao="status-es" data-status="sem_meta">Sem limite <span>${contagem("sem_meta")}</span></button>
      <button class="chip${s.status === "sem_dados" ? " ativo" : ""}" data-acao="status-es" data-status="sem_dados">Sem relatório <span>${contagem("sem_dados")}</span></button>
    </div>
    <select data-mudar="regiao-es" aria-label="Região"><option value="">Todas as regiões</option>${D.regioes.map((r) => `<option value="${esc(r)}"${s.regiao === r ? " selected" : ""}>${esc(r)}</option>`).join("")}</select>
    <label class="busca-campo">${icone("busca")}<input type="search" placeholder="Buscar técnico" value="${esc(s.busca)}" data-digitar="busca-es" aria-label="Buscar técnico"></label>
    <button class="btn" data-acao="devolucoes-novas">${icone("retorno")}Devoluções de novas</button>
    <button class="btn" data-acao="exportar-estoque">${icone("baixar")}Exportar</button>
  </div>`;

  const tabela = lista.length ? `<div class="tabela-rolagem"><table class="tabela tabela-estoque">
    <thead><tr>
      ${thOrdenavel("Técnico", "nome", s.ordem, "es")}
      <th>Centro de Custo</th>
      ${thOrdenavel("Novas para o limite", "novasQtd", s.ordem, "es")}
      ${thOrdenavel("Itens", "itens", s.ordem, "es", "num")}
      ${tipos.map((t) => `<th class="num">${esc(t)}</th>`).join("")}
      <th class="num">Limite máximo</th>${thOrdenavel("Excesso", "dif", s.ordem, "es", "num")}<th>Situação</th>
      <th></th>
    </tr></thead>
    <tbody>${lista.map((t) => {
      const aberto = s.abertos.has(t.tid);
      return `<tr class="${aberto ? "aberta" : ""}">
        <td><span class="celula-tec">${avatar(t.nome, t.tipo)}<button class="link-forte" data-acao="tecnico" data-tid="${esc(t.tid)}">${esc(t.nome)}</button></span></td>
        <td>${regiaoTag(t.regiao)}</td>
        <td>${conhecidas.has(t.regiao) ? medidorEstoque(t) : `<span class="nota">Sem relatório</span>`}</td>
        <td class="num">${conhecidas.has(t.regiao) ? fmtNum(t.novasItens) : "—"}</td>
        ${tipos.map((tp) => `<td class="num">${t.porTipo[tp] ? fmtNum(t.porTipo[tp]) : `<span class="apagado">—</span>`}</td>`).join("")}
        <td class="num">${t.meta ? fmtNum(t.meta) : "Sem limite"}${t.metaPropria != null ? `<small class="sub-celula">personalizado</small>` : ""}</td>
        <td class="num ${t.excessoNovas ? "txt-grave" : ""}">${t.estoqueConhecido && t.meta ? fmtNum(t.excessoNovas) : "—"}</td>
        <td>${conhecidas.has(t.regiao) ? pillNovas(t) : pill("neutro", "Sem relatório", "arquivo")}</td>
        <td>${t.novasLinhas.length ? `<button class="btn pequeno" data-acao="cobrar" data-aba="novas" data-tid="${esc(t.tid)}">${icone("mensagem")}Cobrar novas</button>` : ""}<button class="btn-icone" data-acao="abrir-es" data-tid="${esc(t.tid)}" aria-expanded="${aberto}" aria-label="Ver peças">${icone(aberto ? "cima" : "baixo")}</button></td>
      </tr>${aberto ? `<tr class="detalhe"><td colspan="${8 + tipos.length}">${tabelaLinhasNovas(t)}</td></tr>` : ""}`;
    }).join("")}</tbody></table></div>` : vazio("filtro", "Ninguém com estes filtros", "Mude os filtros acima.");

  return `${kpis}${filtros}${tabela}`;
}

function tabelaLinhasNovas(t) {
  if (!t.estoqueConhecido) return `<p class="nota">Sem relatório de peças novas para esta região.</p>`;
  const linhas = [...t.novasLinhas].sort((a, b) => b.qtd - a.qtd);
  if (!linhas.length) return `<p class="nota">Sem peças novas no relatório.</p>`;
  return `<table class="tabela compacta interna">
    <thead><tr><th>Material</th><th>Tipo</th><th>Chamado / documentos</th><th class="num">Qtd</th><th class="num">Linhas</th><th>Com o técnico</th>${podeAdministrar()?'<th>Extravio</th>':''}</tr></thead>
    <tbody>${linhas.slice(0, 200).map((n) => `<tr class="${n.conta ? "" : "apagado"}">
      <td><span class="mat"><span class="mono">${esc(n.mat)}</span>${esc(n.desc)}</span></td>
      <td>${tagTipoEnvio(n.tipoEnvio)}${n.conta ? "" : ` <small>não conta no limite</small>`}</td>
      <td>${n.chamado?`<span class="mono">${esc(n.chamado)}</span>`:'—'}${n.nf?`<small class="sub-celula">NF ${esc(n.nf)}</small>`:''}${n.remessa?`<small class="sub-celula">Remessa ${esc(n.remessa)}</small>`:''}</td>
      <td class="num"><strong>${fmtNum(n.qtd)}</strong></td>
      <td class="num">${fmtNum(n.linhas)}</td>
      <td class="nowrap">${marcadorTempoPeca(n, 'novas')}<small class="sub-celula">Desde ${fmtData(n.contagemDesde)}</small></td>${podeAdministrar()&&typeof checkboxExtravio==='function'?`<td>${checkboxExtravio(n,'novas')}</td>`:''}
    </tr>`).join("")}</tbody></table>${linhas.length > 200 ? `<p class="nota">Mostrando 200 de ${fmtNum(linhas.length)} materiais. Exporte para ver todos.</p>` : ""}`;
}

async function exportarEstoque() {
  const D = derivar();
  const tipos = D.tiposEnvio;
  const tecs = D.tecnicos.filter((t) => t.novasLinhas.length || (t.estoqueConhecido || t.temDados));
  const resumo = tecs.map((t) => [t.nome, t.regiao, t.estoqueConhecido ? t.novasTodas : "", t.estoqueConhecido ? t.novasQtd : "", t.estoqueConhecido ? t.novasItens : "", ...tipos.map((tp) => t.porTipo[tp] || 0), t.meta ? t.meta : "", t.estoqueConhecido && t.meta ? t.excessoNovas : "", STATUS_NOVAS[t.statusNovas].rotulo]);
  const linhas = [];
  for (const t of tecs) for (const n of t.novasLinhas) linhas.push([t.nome, t.regiao, n.mat, n.desc, n.tipoEnvio, n.qtd, n.linhas, n.contagemDesde, n.dias,String(n.chamado||''),String(n.nf||''),String(n.remessa||''),(n.alertasOrigem||[]).join(' · ')]);
  await exportarExcel(`estoque-novas-${D.hoje}.xlsx`, [
    {
      nome: "Por técnico",
      colunas: [{ titulo: "Técnico", largura: 30 }, { titulo: "Centro de Custo", largura: 20 }, { titulo: "Peças novas (saldo físico)", largura: 18, tipo: "numero" }, { titulo: "Peças novas (contam no limite)", largura: 18, tipo: "numero" }, { titulo: "Itens", largura: 8, tipo: "numero" },
        ...tipos.map((tp) => ({ titulo: tp, largura: 11, tipo: "numero" })), { titulo: "Limite máximo", largura: 16, tipo: "numero" }, { titulo: "Excesso", largura: 10, tipo: "numero" }, { titulo: "Situação", largura: 16 }],
      linhas: resumo,
    },
    {
      nome: "Materiais",
      colunas: [{ titulo: "Técnico", largura: 30 }, { titulo: "Centro de Custo", largura: 20 }, { titulo: "Material", largura: 11 }, { titulo: "Descrição", largura: 42 }, { titulo: "Tipo", largura: 12 }, { titulo: "Qtd", largura: 7, tipo: "numero" }, { titulo: "Linhas no relatório", largura: 9, tipo: "numero" }, { titulo: "Contagem desde o relatório de", largura: 18, tipo: "data" }, { titulo: "Dias com o técnico", largura: 18, tipo: "numero" },{titulo:"Chamado",largura:22},{titulo:"Nota fiscal",largura:22},{titulo:"Remessa",largura:22},{titulo:"Alertas de referência",largura:42}],
      linhas,
    },
  ]);
}
