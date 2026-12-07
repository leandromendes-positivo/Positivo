/* Indicadores de gestão: quantidades do relatório, nunca projeções simuladas. */
function indicadoresOperacionais(D) {
  const k = D.kpi;
  const estoque = estoqueConhecidoPainel(D);
  const prazo = Number(D.cfg.prazo);
  return {
    noPrazo: k.retornos ? (k.retornos - k.atrasadas) / k.retornos : null,
    idadeMedia: k.retornos ? somar(D.retornos, (i) => i.dias * i.qtd) / k.retornos : null,
    criticas: somar(D.retornos.filter((i) => i.dias > (i.prazo || prazo) * 2), (i) => i.qtd),
    semContatoHoje: D.cobrarTec.filter((t) => !t.ultimaCobranca || t.ultimaCobranca.em.slice(0, 10) !== D.hoje).length,
    agendadas: somar(D.retornos.filter((i) => i.previsao && i.previsao >= D.hoje), (i) => i.qtd),
    excesso: somar(estoque.acima, (t) => Math.max(0, t.novasQtd - t.meta)),
    estoque,
  };
}

function kpiOperacional({ tipo, rotulo, valor, unidade, sub, rodape, acao, icone: ic, legenda, partes = [] }) {
  const total = somar(partes, (p) => p.valor);
  return `<button type="button" class="kpi kpi-operacional kpi-${tipo}" ${acao}>
    <span class="kpi-imagem" aria-hidden="true"><span class="kpi-arte"></span></span><span class="kpi-reflexo" aria-hidden="true"></span>
    <span class="kpi-cabecalho"><span class="kpi-icone">${icone(ic)}</span><span class="kpi-rotulo">${esc(rotulo)}</span></span>
    <span class="kpi-leitura"><span><span class="kpi-valor">${valor}</span><span class="kpi-unidade">${esc(unidade)}</span></span></span>
    <span class="kpi-sub">${sub}</span>
    <span class="kpi-composicao"><span class="kpi-legenda">${esc(legenda)}</span>
      <span class="kpi-trilho ${total ? "" : "sem-valor"}" aria-hidden="true">${partes.map((p) => `<i style="--parte:${total ? p.valor / total * 100 : 0}%;--cor:var(--${p.cor})"></i>`).join("")}</span>
      <span class="kpi-partes">${partes.map((p) => `<span><strong>${p.valor == null ? "—" : fmtNum(p.valor)}</strong><span><i style="background:var(--${p.cor})" aria-hidden="true"></i>${esc(p.nome)}</span></span>`).join("")}</span>
    </span>
    <span class="kpi-rodape"><span>${esc(rodape)}</span><span class="kpi-abrir" aria-hidden="true">${icone("seta")}</span></span>
  </button>`;
}

function leituraOperacional(D) {
  const fs = D.frescor, atuais = fs.filter((f) => f.em && f.dias === 0).length;
  const ultima = fs.filter((f) => f.em).map((f) => f.em).sort().at(-1);
  return `<div class="leitura-operacional"><span>${icone("arquivo")}<strong>Posição dos relatórios</strong>${ultima ? `Atualizada ${fmtQuando(ultima)}` : "Aguardando primeira importação"}</span><button data-acao="ir" data-pagina="importar" class="leitura-status ${fs.length && atuais === fs.length ? "completa" : "incompleta"}"><i></i>${atuais}/${fs.length} planilhas de hoje${icone("direita")}</button></div>`;
}

function faixaGestao(D) {
  const a = indicadoresOperacionais(D);
  const itens = [
    ["Dentro do prazo", a.noPrazo == null ? "—" : fmtPct(a.noPrazo), "Respeita o prazo de cada técnico", "ok"],
    ["Idade média das pendências", a.idadeMedia == null ? "—" : `${fmtNum1(a.idadeMedia)} <small>dias</small>`, "Ponderada pela quantidade de peças", "azul"],
    ["Atraso crítico", fmtNum(a.criticas), "Mais de duas vezes o prazo do técnico", "crit"],
    ["Devolvidas em 7 dias", D.kpi.temHistoricoDev ? fmtNum(D.kpi.devolvidas7) : "—", "Confirmadas em nova importação", "ok"],
  ];
  return `<section class="faixa-gestao" aria-label="Indicadores de prazo e devolução">${itens.map(([nome, valor, ajuda, tom]) => `<div class="gestao-item ${tom}"><span>${nome}</span><strong>${valor}</strong><small>${ajuda}</small></div>`).join("")}</section>`;
}

function barraPrioridade(D) {
  const a = indicadoresOperacionais(D);
  return `<section class="barra-prioridade"><span class="prioridade-sinal">${icone("sino")}</span><div><strong>${a.semContatoHoje ? `${plural(a.semContatoHoje, "técnico ainda sem contato", "técnicos ainda sem contato")} hoje` : D.kpi.cobrarTecnicos ? "Todos da fila já foram contatados hoje" : "Nenhum técnico para cobrar agora"}</strong><span>${plural(D.kpi.prevVencida, "peça com previsão vencida", "peças com previsão vencida")} · ${plural(D.kpi.cobrarPecas, "peça na fila de cobrança", "peças na fila de cobrança")}</span></div><button class="btn prim" data-acao="painel-cobrancas" data-aba="cobrar">Abrir fila de cobrança ${icone("seta")}</button></section>`;
}

function cabecalhoSecao(pagina, D) {
  if (pagina === "painel" || (pagina === "tecnicos" && UI.tid)) return "";
  const a = indicadoresOperacionais(D), k = D.kpi;
  const tecs = tecnicosDaRelacaoAtual(D),semWhats=pagina==='tecnicos'?tecnicosSemWhatsApp(D).length:0;
  const textos = {
    cobrancas: ["Acompanhamento de devoluções", "Registre cada contato e acompanhe as datas combinadas.", [["Na fila", fmtNum(k.cobrarTecnicos), "técnicos"], ["Sem contato hoje", fmtNum(a.semContatoHoje), "na fila atual"], ["Previsões vencidas", fmtNum(k.prevVencida), "peças"]]],
    novas: ["Acompanhamento de peças novas", "Consulte peças sob responsabilidade dos técnicos, prazos e saídas registradas.", [["Peças novas", fmtNum(somar(D.tecnicos,t=>t.novasTodas)), "saldo físico validado"]]],
    usadas: ["Rastreabilidade das peças", "Consulte chamados, idade, previsões e histórico de devoluções.", [["Em aberto",fmtNum(k.usadas),"peças usadas"],["Acima do prazo",fmtNum(somar(D.itens.filter(i=>i.atrasada),i=>i.qtd)),"respeita prazos individuais"],["Idade média",k.usadas?fmtNum1(somar(D.itens,i=>i.dias*i.qtd)/k.usadas):"—","dias por peça"]]],
    rmdf: ["Peças com defeito · RMDF", "Peças recebidas como novas e identificadas com defeito no atendimento.", [["Com o técnico",fmtNum(k.rmdf),"peças RMDF"],["Acima do prazo",fmtNum(somar(D.rmdf.filter(i=>i.atrasada),i=>i.qtd)),"peças"],["Prazo de devolução",fmtNum(D.cfg.prazo),"dias · respeita o prazo individual"]]],
    estoque: ["Controle do limite de estoque", "Estoque menor é bem-vindo. A atenção está em quem ultrapassou o limite máximo.", [["Dentro do limite", a.estoque.temRelatorio ? fmtNum(a.estoque.dentro.length) : "—", "técnicos"], ["Peças em excesso", a.estoque.temRelatorio ? fmtNum(a.excesso) : "—", "para recolher ou redistribuir"]]],
    tecnicos: ["Equipe em campo", "Cadastro, contatos e desempenho de cada técnico em um só lugar.", [["Em operação", fmtNum(tecs.length), "técnicos ativos"], ["Com pendências", fmtNum(tecs.filter((t) => t.nCobrar).length), "técnicos a cobrar"], ["Sem WhatsApp", fmtNum(semWhats), semWhats?"Ver técnicos e cadastrar":"Todos os contatos completos"]]],
    importar: ["Atualização da operação", "Envie os relatórios de novas, usadas e RMDF. O sistema identifica as mudanças.", [["Arquivos do dia", fmtNum(D.frescor.filter((f) => f.em && f.dias === 0).length), `de ${D.frescor.length} acompanhados`], ["Importações", fmtNum(E.importacoes.filter((i) => !i.desfeito).length), "no histórico"]]],
    config: ["Parâmetros da operação", "Defina prazos, limites e mensagens utilizados no acompanhamento.", [["Prazo de devolução", fmtNum(D.cfg.prazo), "dias"], ["Limite de novas", D.cfg.meta ? fmtNum(D.cfg.meta) : "Sem limite", "máximo por técnico"]]],
  };
  const [titulo, texto, dados] = textos[pagina] || [];
  if (!titulo) return "";
  return `<section class="secao-resumo"><div class="secao-apresentacao"><span class="secao-marcador">${icone(PAGINAS[pagina].icone)}</span><div><h2>${titulo}</h2><p>${texto}</p></div>${imagemCabecalho()}</div><dl>${dados.map(([nome, n, unidade]) => `<div><dt>${nome}</dt><dd>${n}</dd>${pagina==="tecnicos"&&nome==="Sem WhatsApp"&&semWhats?`<button type="button" class="btn pequeno resumo-whats-atalho" data-acao="ver-tecnicos-sem-whats" data-origem="resumo">Ver ${semWhats===1?"técnico":"técnicos"} ${icone("direita")}</button>`:`<small>${unidade}</small>`}</div>`).join("")}</dl></section>`;
}
