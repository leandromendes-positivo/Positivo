/* ==========================================================================
   Página: Importar planilhas (arrastar e soltar) e histórico de importações.
   ========================================================================== */

async function receberArquivos(lista) {
  exigirAdministrador();
  const arquivos = [...lista].filter((f) => f && f.name);
  if (!arquivos.length) return;
  if (UI.im.processando||UI.im.revertendo||UI.im.lendo||UI.im.validando) { toast("Aguarde a operação de importação terminar.", "info"); return; }
  UI.im.resultado = null;
  UI.im.erro = null;
  irPara("importar");
  const fila = [];
  UI.im.lendo=true;
  try { for (const f of arquivos) {
    const it = { arquivo: f, nome: f.name, regiao: "", tipo: "", lido: null, erro: null, precisa: null };
    try {
      it.lido = await lerRelatorio(f);
      it.regiao = it.lido.regiao;
      it.tipo = it.lido.tipo;
    } catch (e) {
      it.erro = e instanceof ErroLeitura ? e.message : `Não consegui ler o arquivo (${e.message}).`;
      it.precisa = (e.extra && e.extra.precisa) || null;
      it.tipo = (e.extra && e.extra.tipo) || tipoDoNome(f.name) || "";
      it.regiao = regiaoDoNome(f.name) || "";
    }
    fila.push(it);
  }
  } finally { UI.im.lendo=false; }
  UI.im.fila = fila;
  UI.im.dataRelatorio=Acesso.modo==='firebase'?hojeISO():'';
  renderizar(true);
  if (Acesso.modo!=='firebase'&&fila.every(i=>i.lido && tipoDoNome(i.nome)===i.tipo) && !fila.some(i=>i.tipo==='rmdf')) await executarImportacao();
}

async function executarImportacao() {
  const s = UI.im;
  if(s.processando||s.revertendo||s.lendo||s.validando)return;
  s.validando=true;
  try { for (const it of s.fila) {
    if (it.lido && it.lido.regiao === it.regiao && it.lido.tipo === it.tipo) continue;
    if (!it.regiao || !it.tipo) { it.lido=null; continue; }
    try {
      it.lido = await lerRelatorio(it.arquivo, { regiao: it.regiao, tipo: it.tipo });
      it.erro = null; it.precisa = null;
    } catch (e) {
      it.lido = null;
      it.erro = e instanceof ErroLeitura ? e.message : `Não consegui ler o arquivo (${e.message}).`;
    }
  }
  } finally {s.validando=false;}
  const prontos = s.fila.filter((i) => i.lido);
  if (!prontos.length) { renderizar(true); return; }
  if(prontos.length!==s.fila.length){s.erro='Há arquivos com erro ou sem classificação. Corrija ou remova cada arquivo antes de importar o lote completo. Nenhum saldo foi atualizado.';renderizar(true);return;}
  const chaves=prontos.map(i=>i.lido.tipo+':'+i.lido.regiao);
  if(new Set(chaves).size!==chaves.length){s.erro='Há arquivos duplicados para o mesmo tipo e Centro de Custo. Remova o relatório antigo antes de importar. Nenhum saldo foi atualizado.';renderizar(true);return;}
  if(Acesso.modo==='firebase'||E.indice.integridade===1){
    const campo=document.querySelector('[data-mudar="data-relatorio-rigoroso"]');
    if(campo)s.dataRelatorio=campo.value;
    if(!/^\d{4}-\d{2}-\d{2}$/.test(s.dataRelatorio||'')||s.dataRelatorio>hojeISO()||somaDias(s.dataRelatorio,0)!==s.dataRelatorio){s.erro='Informe a data real da exportação dos relatórios (até hoje). Nenhum saldo foi alterado.';renderizar(true);document.querySelector('[data-mudar="data-relatorio-rigoroso"]')?.focus();return;}
  }
  s.erro=null;
  s.processando = true;
  s.progresso = "Lendo as planilhas…";
  renderizar(true);
  try {
    const r = await importarLote(prontos.map((i) => i.lido), (msg) => {
      s.progresso = msg;
      const el = document.querySelector("[data-progresso]");
      if (el) el.textContent = msg;
    },{dataRelatorio:s.dataRelatorio||'',confirmarIntegridade:({resultados,conferencias,dataRelatorio,avisos})=>confirmar({titulo:'Validar foto integral dos relatórios',texto:'Data real: '+fmtData(dataRelatorio)+'. '+resultados.map(r=>r.regiao+' / '+r.tipo+': '+fmtNum(r.qtd)+' peças aceitas'+(r.conciliacao?', '+fmtNum(r.conciliacao.qtdComAlerta||0)+' incluídas com alerta (já no saldo), '+fmtNum(r.conciliacao.qtdForaCadastro)+' fora do cadastro':', '+fmtNum(r.ignoradas||0)+' linhas ignoradas')+(r.bloqueado?' (grupo suspenso)':'')).join(' · ')+'. '+conferencias+' saídas/divergências para conferência; nenhuma devolução automática. '+avisos.slice(0,5).join(' · ')+' Confirme somente se a exportação for integral e atual.',ok:'Confirmar foto integral'}),confirmarReentrada:linhas=>confirmar({titulo:'Referências que reapareceram',texto:'Estas referências já saíram ou tiveram quantidade reduzida: '+linhas.slice(0,12).map(i=>i.tecnico+' / '+i.mat+' / '+[i.chamado,i.nf,i.remessa].filter(Boolean).join(' / ')+' / '+i.qtd+' un.').join(' · ')+'. Confira a entrada real no sistema de origem. Não confirme uma planilha antiga.',ok:'Confirmar nova entrada comprovada',perigo:true}),confirmarAnterior:arquivos=>confirmar({titulo:'Confirme a data dos relatórios',texto:'Estes arquivos coincidem com a foto anterior, diferente da atual: '+arquivos.map(a=>a.nome).join(', ')+'. Um arquivo antigo pode reabrir peças já devolvidas. Confirme somente se os arquivos foram exportados novamente e representam o saldo atual.',ok:'Confirmar relatório atual'})});
    s.resultado = r;
    if(!r.recuperado)s.fila = s.fila.filter((i) => !i.lido);
    else {const recebidos=new Map((r.resultados||[]).map(x=>[x.tipo+':'+x.regiao,x.hash]));s.fila=s.fila.filter(i=>!i.lido?.hash||recebidos.get(i.lido.tipo+':'+i.lido.regiao)!==i.lido.hash);s.erro=null;}
    const D = derivar();
    if(r.recuperado)toast('Importação anterior confirmada. Confira a fila antes de iniciar outro lote.','info');
    else toast(`Importação concluída: ${plural(prontos.length, "planilha", "planilhas")}. ${D.kpi.cobrarTecnicos ? `${plural(D.kpi.cobrarTecnicos, "técnico", "técnicos")} para cobrar.` : "Ninguém para cobrar."}`);
  } catch (e) {
    console.error(e);
    s.erro = mensagemErroImportacao(e,s.progresso);
  }
  s.processando = false;
  renderizar(true);
}

function mensagemErroImportacao(e,etapa=''){
 const codigo=e?.original?.code||e?.code||'';
 if(e?.amigavel&&!['unavailable','deadline-exceeded','resource_exhausted','invalid_argument','invalid-argument','sem_permissao','permission-denied','unauthenticated'].includes(codigo))return e.message;
 if(!codigo)return e?.message||'Falha inesperada ao validar a importação.';
 if(['permission-denied','unauthenticated','sem_permissao'].includes(codigo))return 'O Firebase recusou a operação na etapa: '+etapa+'. Verifique a sessão e as permissões. Nenhum lote não confirmado foi considerado concluído.';
 if(['unavailable','deadline-exceeded','resource_exhausted'].includes(codigo))return 'Falha de comunicação com o banco na etapa: '+etapa+'. Tente novamente; o sistema verifica o recibo antes de repetir uma gravação.';
 if(['aborted','failed-precondition'].includes(codigo))return 'O banco não confirmou a transação na etapa: '+etapa+'. Confira se houve outra importação ou alteração cadastral. '+(e.message||'');
 return 'Falha na etapa: '+etapa+'. '+(e.message||erroAmigavel(e).message)+' ('+codigo+')';
}
function zonaSoltar(grande) {
  return `<label class="zona-soltar${grande ? " grande" : ""}" data-zona>
    ${icone("upload")}
    <strong>Arraste as planilhas do dia aqui</strong>
    <span>Pode soltar todas de uma vez: Novas, Usadas e RMDF de cada região (CSV do sistema ou .xlsx)</span>
    <span class="btn prim">Escolher arquivos</span>
    <input type="file" multiple accept=".csv,.txt,.xlsx,.xls" data-entrada-arquivos hidden>
  </label>`;
}

function renderImportar() {
  const D = derivar();
  const s = UI.im;
  const partes = [];
  if(s.resultado&&E.importacoes.find(i=>i.id===s.resultado.lote)?.desfeito)s.resultado=null;
  if (!Armazem.online) {
    const [titulo, texto] = textoSemBanco();
    partes.push(`<div class="faixa alerta compacta">${icone("alerta")}<div><strong>${esc(titulo)}</strong><span>${esc(texto)}</span></div></div>`);
  }
  partes.push(cartaoReversaoImportacao());
  if(Acesso.modo==='firebase'||E.indice.integridade===1){partes.push('<div class="faixa info compacta"><div><strong>Importação rigorosa · somente colaboradores ativos cadastrados em Pessoas</strong><span>Nome completo + Centro de Custo + matrícula autorizada. Saídas são conferidas antes de virar devolução. Relatórios antigos são bloqueados. PP sem chamado permanece no estoque; os documentos são preservados como constam na origem.</span></div></div>');partes.push(painelConciliacaoImportacao());partes.push(painelConferenciasRigorosas());UI.posRender=prepararConferenciasRigorosas;}
  if (s.processando) {
    partes.push(`<div class="cartao processando"><div class="girando" aria-hidden="true"></div><div><strong>Importando…</strong><p data-progresso>${esc(s.progresso)}</p></div></div>`);
  } else {
    partes.push(zonaSoltar(!E.usadas.length && !E.novas.length && !E.rmdf.length));
  }
  if (s.erro) partes.push(`<div class="faixa crit compacta">${icone("alerta")}<div><strong>A importação não terminou</strong><span>${esc(s.erro)}</span></div><button class="btn" data-acao="tentar-importar">Tentar de novo</button></div>`);
  if (s.fila.length && !s.processando) partes.push(cartaoFila());
  if (s.resultado) partes.push(cartaoResultado(s.resultado));
  partes.push(`<div class="grade-2">${cartao("Última atualização de cada planilha", tabelaFrescor(D), { sub: "Importe todo dia para os prazos ficarem certos" })}${cartao("Como nomear os arquivos", `<div class="dicas-nome">
      <p>O sistema sugere a região e o tipo pelo nome do arquivo e confere pelas colunas. Confirme os dois antes de substituir o estoque:</p>
      <ul><li><span class="mono">PR Novas.csv</span> · <span class="mono">PR Usadas.csv</span> · <span class="mono">PR RMDF.csv</span></li><li><span class="mono">RS Novas.csv</span> · <span class="mono">RS Usadas.csv</span> · <span class="mono">RS RMDF.csv</span></li><li><span class="mono">SC Novas.csv</span> · <span class="mono">SC Usadas.csv</span> · <span class="mono">SC RMDF.csv</span></li></ul>
      <p>Cada planilha substitui somente a foto anterior do mesmo tipo e Centro de Custo. RMDF identifica peças novas que apresentaram defeito no atendimento e integra o estoque do técnico. ${Acesso.modo==='firebase'||E.indice.integridade===1?'Saídas das planilhas ficam em conferência; somente devoluções comprovadas entram no histórico.':'Peças usadas ou RMDF que saem da planilha contam como devolvidas na demonstração legada.'}</p><p><strong>Dias com peças novas:</strong> a contagem começou em ${fmtData(INICIO_CONTAGEM_NOVAS)}. A primeira aparição acompanhada é o dia 1; o mesmo material nos relatórios seguintes do técnico mantém a data inicial. Reenviar no mesmo dia não soma dias. Se o material sair e depois voltar, começa uma nova contagem.</p></div>`)}</div>`);
  partes.push(cartao("Histórico de importações", tabelaImportacoes(), { sub: E.indice.integridade===1?"Histórico de fotos validadas e conferências; corrija com uma nova exportação integral":"Desfazer volta as planilhas daquela importação para a versão anterior" }));
  return partes.join("");
}

function cartaoFila() {
  const s = UI.im;
  const pendentes = s.fila.filter((i) => !i.lido);
  const novos=Acesso.modo==='firebase'?[]:[...new Map(s.fila.flatMap(i=>i.lido?.itens||[]).filter(i=>!E.cadastro[idSeguro(i.tecChave)]).map(i=>[i.tecChave,i.tecNome])).values()];
  return cartao(pendentes.length ? "Confira antes de importar" : "Prontas para importar", `${Acesso.modo==='firebase'?`<label class="campo"><span>Data real da exportação (mesma para todos os arquivos do lote)</span><input type="date" data-mudar="data-relatorio-rigoroso" value="${esc(s.dataRelatorio||'')}" max="${hojeISO()}" required><small>Confira a data antes de confirmar. Hoje é sugerido para facilitar; altere se a exportação for de outro dia. Use apenas arquivos integrais.</small></label>`:''}${novos.length?`<div class="faixa info compacta"><div><strong>${plural(novos.length,'novo cadastro de técnico','novos cadastros de técnicos')}</strong><span>Confira os responsáveis antes de confirmar: ${novos.slice(0,12).map(esc).join(' · ')}${novos.length>12?` · e mais ${novos.length-12}`:''}.</span></div></div>`:''}${s.fila.some(i=>i.tipo==='rmdf')?'<p class="nota">RMDF foi reconhecido como peças com defeito. Confira os tipos e os Centros de Custo antes de confirmar.</p>':''}<div class="tabela-rolagem"><table class="tabela compacta">
    <thead><tr><th>Arquivo</th><th>Região</th><th>Tipo</th><th class="num">Linhas</th><th>Situação</th><th>Ações</th></tr></thead>
    <tbody>${s.fila.map((it, n) => `<tr>
      <td class="mono">${esc(it.nome)}</td>
      <td><select data-mudar="fila-regiao" data-n="${n}" aria-label="Região"><option value="">Escolha…</option>${Object.keys(UFS).map((u) => `<option value="${u}"${it.regiao === u ? " selected" : ""}>${u}</option>`).join("")}</select></td>
      <td><select data-mudar="fila-tipo" data-n="${n}" aria-label="Tipo"><option value="">Escolha…</option><option value="novas"${it.tipo === "novas" ? " selected" : ""}>Novas</option><option value="usadas"${it.tipo === "usadas" ? " selected" : ""}>Usadas</option><option value="rmdf"${it.tipo === "rmdf" ? " selected" : ""}>RMDF</option></select></td>
      <td class="num">${it.lido ? fmtNum(it.lido.linhasLidas) : "—"}</td>
      <td>${it.lido ? pill("ok", "Pronto", "ok") : pill(it.precisa ? "alerta" : "crit", it.erro || "Escolha região e tipo", "alerta")}${(it.lido?.avisos||[]).map(a=>`<small class="aviso-linha">${esc(a)}</small>`).join('')}</td><td><button type="button" class="btn pequeno" data-acao="remover-arquivo-fila" data-n="${n}">Remover</button></td>
    </tr>`).join("")}</tbody></table></div>`, {
    acoes: `<button class="btn fantasma" data-acao="limpar-fila">Cancelar</button><button class="btn prim" data-acao="tentar-importar" ${s.fila.some((i) => i.lido || (i.regiao && i.tipo && i.precisa)) ? "" : "disabled"}>${icone("upload")}Importar</button>`,
  });
}

// O saldo visível usa exatamente a mesma fonte dos relatórios individuais.
function auditoriaSaldoExibidoImportacao(grupos,D){
 const saldos=new Map();
 const fontes={novas:D.tecnicos.flatMap(t=>t.novasLinhas),usadas:D.itens,rmdf:D.rmdf};
 for(const [tipo,linhas] of Object.entries(fontes))for(const i of linhas){
  const chave=tipo+':'+i.regiao,tec=saldos.get(chave)||new Map();
  tec.set(i.tid,(tec.get(i.tid)||0)+i.qtd);saldos.set(chave,tec);
 }
 return new Map(grupos.map(([chave,c])=>{
  const atual=saldos.get(chave)||new Map(),total=somar([...atual.values()],v=>v);
  const divergencias=c.porTecnico? [...new Set([...Object.keys(c.porTecnico),...atual.keys()])].map(tid=>({tid,esperado:c.porTecnico[tid]?.qtd||0,exibido:atual.get(tid)||0})).filter(t=>t.esperado!==t.exibido):[];
  return [chave,{total,divergencias,confere:c.qtdAceita==null?null:total===c.qtdAceita&&!divergencias.length}];
 }));
}
// Totais completos, não apenas as primeiras 40 linhas ignoradas.
function painelConciliacaoImportacao(){
 const atuais={...(E.indice.conciliacoes||{})};
 // Para a foto anterior à conciliação detalhada, exibe somente os totais que foram
 // efetivamente gravados. Não extrapola a amostra de 40 linhas para o total.
 for(const [chave,ent] of Object.entries(E.indice.arquivos||{})){
  if(atuais[chave]||!ent?.lote)continue;
  const imp=(E.importacoes||[]).find(i=>i.id===ent.lote&&i.integridade===1);
  const r=imp?.arquivos?.find(r=>r.tipo+':'+r.regiao===chave&&r.hash===ent.hash);
  if(!r||r.bloqueado||!Number.isSafeInteger(r.qtd)||!Number.isSafeInteger(r.qtdIgnorada))continue;
  atuais[chave]={qtdOrigem:r.qtd+r.qtdIgnorada,qtdAceita:r.qtd,qtdNaoAceita:r.qtdIgnorada,detalhamentoPendente:true};
 }
 const grupos=Object.entries(atuais).filter(([k])=>/^(novas|usadas|rmdf):(PR|SC|RS)$/.test(k)).sort(([a],[b])=>comparar(a,b));
 if(!grupos.length)return '<div class="faixa info compacta"><div><strong>Conciliação das quantidades</strong><span>Reimporte os relatórios integrais atuais para conferir o saldo por técnico e restaurar as peças que a regra anterior excluiu indevidamente.</span></div></div>';
 const exibido=E.status==='pronto'?auditoriaSaldoExibidoImportacao(grupos,derivar()):new Map();
 const fmt=v=>v==null?'—':fmtNum(v);
 const naoAceita=c=>c.qtdNaoAceita??((c.qtdForaCadastro||0)+(c.qtdPendente||0));
 const cols=['qtdOrigem','qtdForaCadastro','qtdCadastrados','qtdComAlerta','qtdAceita'];
 const total=k=>grupos.some(([,c])=>c[k]==null)?null:somar(grupos,([,c])=>c[k]);
 return '<section class="cartao conciliacao-importacao"><header class="cartao-topo"><div><h2>Conciliação das quantidades importadas</h2><p>Quantidade da planilha = saldo dos técnicos autorizados + peças fora do cadastro. Alertas de referência não retiram peças do saldo.</p></div></header><div class="cartao-corpo">'+(grupos.some(([,c])=>c.politica!==2)?'<p class="nota">Há relatórios gravados pela regra anterior. Reimporte os arquivos integrais atuais para recuperar as peças excluídas indevidamente. Os totais abaixo ainda refletem o último lote confirmado.</p>':'')+'<div class="tabela-rolagem"><table class="tabela compacta"><thead><tr><th>Centro de Custo / Tipo</th><th class="num">Total na planilha</th><th class="num">Fora do cadastro</th><th class="num">Dos técnicos cadastrados</th><th class="num">Incluídas com alerta</th><th class="num">Saldo aceito</th><th class="num">Saldo nos relatórios</th><th class="num">Não aceitas</th><th>Conferência</th></tr></thead><tbody>'+grupos.map(([chave,c])=>'<tr><td>'+esc(chave.split(':')[1])+' · '+esc(rotuloTipoPeca(chave.split(':')[0],true))+(c.porTecnico?'<details><summary>Ver totais por técnico</summary>'+Object.entries(c.porTecnico).sort(([a],[b])=>comparar(nomeTecnico(a),nomeTecnico(b))).map(([tid,t])=>'<p class="nota">'+esc(nomeTecnico(tid))+' · '+fmt(t.qtd)+' peças'+(t.qtdComAlerta?' ('+fmt(t.qtdComAlerta)+' com alerta)':'')+'</p>').join('')+'</details>':'')+(c.foraCadastroPorResponsavel?.length?'<details><summary>Responsáveis fora da relação</summary>'+c.foraCadastroPorResponsavel.map(t=>'<p class="nota">'+esc(t.nome)+' · '+fmt(t.qtd)+' unidades · '+esc(t.motivo)+'</p>').join('')+'</details>':'')+'</td>'+cols.map(k=>'<td class="num">'+(k==='qtdAceita'?'<strong>'+fmt(c[k])+'</strong>':fmt(c[k]))+'</td>').join('')+'<td class="num"><strong>'+fmt(exibido.get(chave)?.total)+'</strong></td><td class="num">'+fmt(naoAceita(c))+'</td><td>'+(exibido.get(chave)?.confere===false?'<p role="alert" class="nota"><strong>Divergência entre o saldo importado e os relatórios.</strong> Confira a relação atual e a última importação.</p>'+exibido.get(chave).divergencias.map(t=>'<p class="nota">'+esc(nomeTecnico(t.tid))+' · importado '+fmt(t.esperado)+' / exibido '+fmt(t.exibido)+'</p>').join(''):exibido.get(chave)?.confere===true?'<p class="nota">Saldo exibido conferido.</p>':'')+(c.detalhamentoPendente?'Detalhamento na próxima importação.':(c.bloqueado?'Grupo suspenso. ':'')+(c.linhasQuantidadeInvalida?c.linhasQuantidadeInvalida+' linhas com quantidade inválida; total parcial. ':'')+'<details><summary>Motivos</summary>'+((c.motivos||[]).map(m=>'<p class="nota">'+esc(m.motivo)+' · '+fmt(m.linhas)+' linhas · '+fmt(m.qtd)+' unidades</p>').join('')||'<p class="nota">Nenhuma diferença.</p>')+'</details>')+'</td></tr>').join('')+'<tr><th>Total</th>'+cols.map(k=>'<td class="num"><strong>'+fmt(total(k))+'</strong></td>') .join('')+'<td class="num"><strong>'+fmt(exibido.size?somar([...exibido.values()],a=>a.total):null)+'</strong></td><td class="num"><strong>'+fmt(somar(grupos,([,c])=>naoAceita(c)))+'</strong></td><td>Último relatório de cada grupo</td></tr></tbody></table></div><p class="nota">Alertas são um subconjunto do saldo aceito, não uma quantidade a subtrair. Quantidades essenciais inválidas bloqueiam o lote antes da gravação.</p></div></section>';
}
function cartaoResultado(r) {
  const linhas = r.resultados.map((x) => {
    const usadas = x.tipo === "usadas";
    const rmdf = x.tipo === "rmdf";
    const mud = usadas || rmdf
      ? `${x.entradas ? pill("alerta", `+${fmtNum(x.entradas)} novas pendências`, "mais") : ""}${(x.saidasDevolvidasQtd??x.saidasQtd??x.saidas) ? pill("ok", `${fmtNum(x.saidasDevolvidasQtd??x.saidasQtd??x.saidas)} devolvidas`, "retorno") : ""}${x.saidasPerdidasQtd?pill("alerta",`${fmtNum(x.saidasPerdidasQtd)} saídas com extravio registrado`,"alerta"):""}${!x.entradas && !x.saidas ? pill("neutro", "Sem mudanças", "ok") : ""}`
      : `${x.entradas ? pill("info", `+${fmtNum(x.entradas)} itens novos`, "mais") : ""}${x.saidas ? pill("neutro", `${fmtNum(x.saidas)} itens saíram`, "retorno") : ""}${x.alterados ? pill("neutro", `${fmtNum(x.alterados)} com quantidade alterada`, "lapis") : ""}${!x.entradas && !x.saidas && !x.alterados ? pill("neutro", "Sem mudanças", "ok") : ""}`;
    return `<tr>
      <td class="mono">${esc(x.nome)}</td><td>${regiaoTag(x.regiao)}</td><td>${x.tipo === "rmdf" ? "RMDF" : usadas ? "Usadas" : "Novas"}</td>
      <td class="num">${fmtNum(x.linhas)}</td>
      <td class="num">${fmtNum(x.qtd)}${!usadas && x.qtdAntes != null && x.qtdAntes !== x.qtd ? ` <small>(antes ${fmtNum(x.qtdAntes)})</small>` : ""}</td>
      <td><div class="pills">${mud}</div>${x.conciliacao?`<small class="aviso-linha">Planilha: ${fmtNum(x.conciliacao.qtdOrigem)} · cadastrados: ${fmtNum(x.conciliacao.qtdCadastrados)} · alertas: ${fmtNum(x.conciliacao.qtdComAlerta??x.conciliacao.qtdPendente)} · fora do cadastro: ${fmtNum(x.conciliacao.qtdForaCadastro)}</small>`:x.ignoradas?`<small class="aviso-linha">${fmtNum(x.ignoradas)} linhas ignoradas · ${fmtNum(x.qtdIgnorada||0)} unidades</small>`:''}${x.saidasConferenciaQtd?`<small class="aviso-linha">${fmtNum(x.saidasConferenciaQtd)} unidades aguardando conferência</small>`:''}${x.ignoradasDetalhes?.length?`<details><summary>Ver exemplos ignorados</summary>${x.ignoradasDetalhes.map(i=>`<p class="nota">${esc(i.tecnico)} · ${esc(i.mat)} · ${esc(i.chamado||'')} — ${esc(i.motivo)}</p>`).join('')}</details>`:''}${(x.avisos || []).map((a) => `<small class="aviso-linha">${icone("info")}${esc(a)}</small>`).join("")}</td>
    </tr>`;
  }).join("");
  const D = derivar();
  return `<section class="cartao cartao-separado resultado">
    <header class="cartao-topo"><div><h2>${icone("ok")}Importação concluída</h2><p>${plural(r.resultados.length, "planilha", "planilhas")}${r.devolvidas ? ` · ${plural(r.devolvidas, "peça usada devolvida", "peças usadas devolvidas")} desde a importação anterior` : ""}</p></div>
    <div class="cartao-acoes"><button class="btn" data-acao="ir" data-pagina="painel">Ver painel</button>${podeDesfazer(E.importacoes.find(i=>i.id===r.lote))?`<button class="btn" data-acao="desfazer" data-id="${esc(r.lote)}" ${UI.im.revertendo?'disabled':''}>${icone('desfazer')}Desfazer esta importação</button>`:''}<button class="btn prim" data-acao="ir" data-pagina="cobrancas">${icone("sino")}Cobranças de hoje (${D.kpi.cobrarTecnicos})</button></div>${imagemCabecalho()}</header>
    <div class="cartao-corpo">${(r.avisos || []).map((a) => `<p class="aviso-linha">${icone("info")}${esc(a)}</p>`).join("")}
    <div class="tabela-rolagem"><table class="tabela compacta"><thead><tr><th>Arquivo</th><th>Centro de Custo</th><th>Tipo</th><th class="num">Linhas</th><th class="num">Peças</th><th>O que mudou</th></tr></thead><tbody>${linhas}</tbody></table></div>
    </div></section>`;
}

function tabelaFrescor(D) {
  const regioes = [...new Set(D.frescor.map((f) => f.regiao))];
  if (!regioes.length) return `<p class="nota">Nenhuma planilha importada ainda.</p>`;
  const celula = (f) => {
    if (!f || !f.em) return `<span class="frescor nunca">${icone("alerta")}nunca</span>`;
    const cls = f.dias === 0 ? "hoje" : f.dias === 1 ? "ontem" : "velha";
    return `<span class="frescor ${cls}" title="${esc(f.arquivo)}">${icone(f.dias === 0 ? "ok" : "relogio")}${fmtQuando(f.em)}</span>`;
  };
  return `<div class="tabela-rolagem"><table class="tabela compacta"><thead><tr><th>Região</th><th>Novas</th><th>Usadas</th><th>RMDF</th></tr></thead><tbody>
    ${regioes.map((r) => `<tr><td>${regiaoTag(r)} ${esc(UFS[r] || "")}</td><td>${celula(D.frescor.find((f) => f.regiao === r && f.tipo === "novas"))}</td><td>${celula(D.frescor.find((f) => f.regiao === r && f.tipo === "usadas"))}</td><td>${celula(D.frescor.find(f=>f.regiao===r&&f.tipo==="rmdf"))}</td></tr>`).join("")}
  </tbody></table></div>`;
}

function podeDesfazer(imp) {
  try{validarReversaoImportacao(imp,E.indice);return true;}catch{return false;}
}
function cartaoReversaoImportacao(){
  const imp=[...E.importacoes].sort((a,b)=>comparar(b.em,a.em))[0];if(!imp)return '';
  if(E.indice.integridade===1)return '<p class="nota">Para corrigir uma importação rigorosa, utilize uma nova exportação integral e a conferência de saídas. Restaurar uma foto anterior poderia reativar peças já retiradas.</p>';
  const disponivel=podeDesfazer(imp);
  return `<section class="cartao reversao-importacao"><header class="cartao-topo"><div><h2>${icone('desfazer')}Desfazer última importação</h2><p>${fmtDataHora(imp.em)} · ${plural((imp.chaves||[]).length,'planilha','planilhas')}${imp.desfeito?' · já desfeita':''}</p></div><div class="cartao-acoes"><button class="btn" data-acao="desfazer" data-id="${esc(imp.id)}" ${!disponivel||UI.im.processando||UI.im.revertendo?'disabled':''}>${icone('desfazer')}${UI.im.revertendo?'Restaurando…':'Desfazer última importação'}</button></div></header><div class="cartao-corpo"><p class="nota">${imp.desfeito?'A última importação já foi revertida.':disponivel?'Restaura os saldos e as datas anteriores e remove cadastros criados por engano que não tenham outros registros a preservar.':'A versão anterior desta importação não está disponível para reversão.'}</p></div></section>`;
}

function tabelaImportacoes() {
  const imps = E.importacoes.slice(0, 30);
  if (!imps.length) return `<p class="nota">Nenhuma importação ainda.</p>`;
  return `<div class="tabela-rolagem"><table class="tabela compacta">
    <thead><tr><th>Quando</th><th>Planilhas</th><th class="num">Linhas</th><th class="num">Devolvidas</th><th></th></tr></thead>
    <tbody>${imps.map((imp) => `<tr class="${imp.desfeito ? "apagado" : ""}">
      <td class="nowrap">${fmtDataHora(imp.em)}</td>
      <td>${(imp.arquivos || []).map((a) => `<span class="tag">${esc(a.regiao)} ${a.tipo === "rmdf" ? "RMDF" : a.tipo === "usadas" ? "usadas" : "novas"}</span>`).join(" ")}${imp.desfeito ? ` <small>desfeita</small>` : ""}</td>
      <td class="num">${fmtNum(somar(imp.arquivos || [], (a) => a.linhas || 0))}</td>
      <td class="num">${fmtNum(imp.devolvidas || 0)}</td>
      <td>${podeDesfazer(imp) ? `<button class="btn pequeno fantasma" data-acao="desfazer" data-id="${esc(imp.id)}" ${UI.im.revertendo?'disabled':''}>${icone("desfazer")}Desfazer</button>` : ""}</td>
    </tr>`).join("")}</tbody></table></div>`;
}
