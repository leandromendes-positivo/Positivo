/* ==========================================================================
   Página: Técnicos (cadastro) e ficha individual do técnico.
   ========================================================================== */

function botaoRelacaoTecnico(t, compacto = true) {
  if(!podeAdministrar())return '';
  const excluido=tecnicoExcluido(t.tid),rotulo=excluido?(compacto?'Reativar':'Reativar técnico'):(compacto?'Excluir':'Excluir da relação');
  return `<button type="button" class="btn tecnico-relacao-acao ${excluido?'tecnico-relacao-reativar':''}" data-acao="${excluido?'reativar-tecnico':'excluir-tecnico'}" data-tid="${esc(t.tid)}" aria-label="${excluido?'Reativar':'Excluir'} ${esc(t.nome)} ${excluido?'na':'da'} relação" title="${excluido?'Reativar técnico':'Excluir da relação'}">${icone(excluido?'desfazer':'lixeira')}<span>${rotulo}</span></button>`;
}

function filtrarTecnicos(D, s = UI.tc) {
  const busca = normBusca(s.busca);
  const excluidos=s.situacao==='excluidos';
  return D.tecnicos.filter(t => (excluidos?!!t.cad?.excluido:tecnicoNaRelacaoAtual(t.tid))&&(excluidos||t.cad.pessoaSincronizada===true||t.temDados || s.mostrarSemDados || !!busca)
    && (!s.regiao || t.regiao === s.regiao)
    && (!busca || normBusca(`${t.nome} ${t.nomeOriginal} ${t.cad.matriculaAtual||t.cad.matricula||''} ${t.telefone} ${t.email}`).includes(busca)));
}

// A mesma lista alimenta o contador e o atalho, independentemente dos filtros do estoque.
function numeroWhatsAppCadastravel(valor){
 const v=String(valor??'').trim();
 if(!/^\+?[\d\s().-]+$/.test(v))return '';
 let d=soDigitos(v);
 if(d.length===10||d.length===11)d='55'+d;
 return /^55[1-9]\d[1-9]\d{7,8}$/.test(d)?d:'';
}
function tecnicoAtivoParaContato(c){
 return !!c&&!c.excluido&&c.pessoaSincronizada!==false&&(c.pessoaSincronizada!==true||c.pessoaAtiva===true);
}
function tecnicosSemWhatsApp(D=derivar()){
 return tecnicosDaRelacaoAtual(D).filter(t=>!numeroWhatsAppCadastravel(t.telefone)).sort((a,b)=>comparar(a.nome,b.nome));
}
async function salvarWhatsAppPendente(tid,valor,esperado){
 exigirAdministrador();
 const numero=numeroWhatsAppCadastravel(valor);
 if(!numero)throw new Error('Informe um telefone brasileiro válido com DDD (10 ou 11 dígitos, mais o DDI 55 se desejar).');
 const conferir=(c,p,cadastro)=>{
  if(!tecnicoNaRelacaoAtual(tid,cadastro)||String(c.matricula||'')!==esperado.matricula||String(c.pessoaId||'')!==esperado.pessoaId||String(c.nome||'')!==esperado.nome||c.regiao!==esperado.regiao)throw new Error('O cadastro mudou. Feche e consulte novamente.');
  if(numeroWhatsAppCadastravel(c.telefone))throw new Error('Este técnico já possui um telefone válido. Atualize a lista; nenhum número foi substituído.');
  if(c.pessoaSincronizada&&(!p||p.matricula!==c.pessoaId||p.ativo!==true||p.area!=='tecnico'))throw new Error('O vínculo com Colaboradores mudou. Consulte novamente.');
  if(p&&numeroWhatsAppCadastravel(p.telefone))throw new Error('Já existe um número válido na ficha do colaborador. Confira o cadastro; nenhum dado foi substituído.');
 };
 if(Acesso.modo==='firebase'){
  await Acesso.fs.runTransaction(async tx=>{
   const ref=Acesso.fs.doc('cadastro/tecnicos'),snap=await tx.get(ref),c=snap.data()?.t?.[tid];
   const pessoaRef=c?.pessoaSincronizada&&c.pessoaId?Acesso.fs.doc('pessoas/'+c.pessoaId):null;
   const pessoaSnap=pessoaRef?await tx.get(pessoaRef):null,p=pessoaSnap?.data()||null;
   conferir(c,p,snap.data()?.t||{});
   // Só o telefone muda. Não alterar índice, peças, autorização ou configurações de cobrança.
   tx.set(ref,{...snap.data(),t:{...snap.data().t,[tid]:{...c,telefone:numero}}});
   if(pessoaRef)tx.update(pessoaRef,{telefone:numero,versao:(p.versao||0)+1,atualizadoEm:carimboServidor(),atualizadoPor:identidadeAtual()});
  });
  try{
   const [cad]=await Promise.all([Armazem.ler('cadastro/tecnicos',{servidor:true}),carregarPessoasPrivadas()]);
   if(cad)E.cadastro=cad.t||{};
  }catch(e){toast('Telefone salvo. Atualize a lista para consultar o cadastro.','info');}
 }else{
  const cad=await Armazem.ler('cadastro/tecnicos'),c=(cad?.t||E.cadastro)[tid],path=c?.pessoaSincronizada&&c.pessoaId?'pessoas/'+c.pessoaId:'',p=path?await Armazem.ler(path):null;
  conferir(c,p,cad?.t||E.cadastro);
  await Armazem.gravar('cadastro/tecnicos',{...cad,t:{...(cad?.t||E.cadastro),[tid]:{...c,telefone:numero}}});
  E.existe.cadastro=true;
  if(path)await Armazem.gravar(path,{...p,telefone:numero,versao:(p.versao||0)+1,atualizadoEm:carimboServidor(),atualizadoPor:identidadeAtual()});
  E.cadastro={...E.cadastro,[tid]:{...c,telefone:numero}};
  await carregarPessoasPrivadas();
 }
 mudou();agendarResumo();
 return numero;
}
function modalTecnicosSemWhatsApp(tid=''){
 const todos=tecnicosSemWhatsApp(),lista=tid?todos.filter(t=>t.tid===tid):todos,admin=podeAdministrar();
 const m=abrirModal({administrativo:admin,titulo:tid?'Cadastrar WhatsApp':'Técnicos sem WhatsApp cadastrado',subtitulo:'Identificação por nome, matrícula e Centro de Custo',largura:'larga whatsapp-pendencias-modal',corpo:'<p class="nota" data-whats-contagem>'+plural(lista.length,'técnico sem número válido','técnicos sem número válido')+'.'+(admin?' Informe o DDD e o telefone.':' Solicite o cadastro à administração.')+'</p><div class="whats-pendencias-lista" data-whats-lista>'+lista.map(t=>'<article class="whats-pendente" data-whats-tid="'+esc(t.tid)+'"><div class="whats-pendente-id"><strong>'+esc(t.nome)+'</strong><small>Matrícula: '+esc(t.cad.matriculaAtual||t.cad.matricula||'Não informada')+' · '+esc(t.regiao||'Sem Centro de Custo')+'</small></div>'+(admin?'<form class="whats-pendente-form"><label class="campo"><span>WhatsApp</span><input type="tel" name="telefone" maxlength="25" autocomplete="off" inputmode="tel" placeholder="(41) 99999-9999" value="'+esc(t.telefone||'')+'" required></label><button type="submit" class="btn prim pequeno">Salvar número</button><p role="alert" data-whats-erro></p></form>':'')+'</article>').join('')+'</div><p class="nota" data-whats-vazio '+(lista.length?'hidden':'')+'>Nenhum técnico pendente neste recorte.</p>',rodape:'<button class="btn" data-fechar>Fechar</button>'});
 const raiz=m.el.querySelector('[data-whats-lista]');
 for(const linha of raiz.querySelectorAll('[data-whats-tid]')){
  const t=lista.find(t=>t.tid===linha.dataset.whatsTid),f=linha.querySelector('form');if(!f)continue;
  const esperado={matricula:String(t.cad.matricula||''),pessoaId:String(t.cad.pessoaId||''),nome:String(t.cad.nome||''),regiao:t.cad.regiao},b=f.querySelector('button'),erro=f.querySelector('[data-whats-erro]');
  f.addEventListener('submit',async e=>{
   e.preventDefault();if(b.disabled||!f.reportValidity())return;
   b.disabled=true;erro.textContent='';
   try{
    await salvarWhatsAppPendente(t.tid,f.elements.telefone.value,esperado);
    if(!m.el.isConnected)return;
    linha.remove();
    const restantes=raiz.querySelectorAll('[data-whats-tid]').length;
    m.el.querySelector('[data-whats-contagem]').textContent=restantes?plural(restantes,'técnico sem número válido','técnicos sem número válido')+'.':'Todos os números deste recorte foram cadastrados.';
    m.el.querySelector('[data-whats-vazio]').hidden=restantes>0;
    toast('WhatsApp cadastrado com sucesso.');
   }catch(e){if(m.el.isConnected)erro.textContent=e.code?erroAmigavel(e).message:e.message;}
   finally{if(b.isConnected)b.disabled=false;}
  });
 }
}

function renderTecnicos() {
  if (UI.tid) return renderFicha(UI.tid);
  const D = derivar();
  const s = UI.tc;
  let lista = filtrarTecnicos(D, s);
  lista = ordenarLista(lista, s.ordem, {
    nome: (t) => t.nome, usadas: (t) => t.nUsadas, rmdf: t=>t.nRmdf, atrasadas: (t) => t.nAtrasadas, maxDias: (t) => t.maxDias,
    novas: (t) => t.novasTodas, media: (t) => t.mediaDiasDev,
  });
  const semDados = tecnicosDaRelacaoAtual(D).filter(t=>!t.temDados).length;
  const semWhats = tecnicosSemWhatsApp(D).length;

  return `
    <div class="abas" role="tablist" aria-label="Situação dos cadastros">${[['ativos','Ativos'],['excluidos','Excluídos da relação']].map(([valor,nome])=>`<button class="aba ${(s.situacao||'ativos')===valor?'ativa':''}" role="tab" aria-selected="${(s.situacao||'ativos')===valor}" data-acao="tecnicos-situacao" data-situacao="${valor}">${nome}<span class="contador">${(valor==='excluidos'?D.tecnicos.filter(t=>t.cad.excluido===true):tecnicosDaRelacaoAtual(D)).length}</span></button>`).join('')}</div>
    ${semWhats ? `<div class="faixa neutra compacta faixa-whats-pendentes" role="region" aria-label="WhatsApp pendente">${icone("whatsapp")}<div><strong>${plural(semWhats, "técnico está", "técnicos estão")} sem WhatsApp cadastrado</strong><span>Com o número salvo, o botão Cobrar abre a conversa já com a mensagem pronta.</span></div><button type="button" class="btn pequeno" data-acao="ver-tecnicos-sem-whats">${icone("pessoas")}Ver ${semWhats===1?"técnico":"técnicos"} (${fmtNum(semWhats)})</button></div>` : ""}
    <div class="barra-filtros">
      <select data-mudar="regiao-tc" aria-label="Região"><option value="">Todas as regiões</option>${D.regioes.map((r) => `<option value="${esc(r)}"${s.regiao === r ? " selected" : ""}>${esc(r)}</option>`).join("")}</select>
      <label class="busca-campo">${icone("busca")}<input type="search" placeholder="Buscar nome, matrícula, telefone ou e-mail" value="${esc(s.busca)}" data-digitar="busca-tc" aria-label="Buscar"></label>
      ${semDados&&s.situacao!=='excluidos' ? `<label class="check-inline"><input type="checkbox" data-mudar="sem-dados-tc" ${s.mostrarSemDados ? "checked" : ""}> Mostrar ${plural(semDados, "sem peças", "sem peças")} hoje</label>` : ""}
      <button class="btn" data-acao="exportar-tecnicos">${icone("baixar")}Exportar</button>
    </div>
    ${lista.length ? `<div class="tabela-rolagem"><table class="tabela">
      <thead><tr>
        ${thOrdenavel("Nome", "nome", s.ordem, "tc")}
        <th>Matrícula</th><th>Centro de Custo</th><th><span class="contato-whatsapp">${icone("whatsapp")}WhatsApp</span></th>
        ${thOrdenavel("Usadas", "usadas", s.ordem, "tc", "num")}<th class="num">RMDF</th>
        ${thOrdenavel("Atrasadas", "atrasadas", s.ordem, "tc", "num")}
        ${thOrdenavel("Mais antiga", "maxDias", s.ordem, "tc", "num")}
        ${thOrdenavel("Novas", "novas", s.ordem, "tc", "num")}
        <th class="num">Limite máximo</th>
        <th>Prazos de devolução</th>
        ${thOrdenavel("Devolução média", "media", s.ordem, "tc", "num")}
        <th></th>
      </tr></thead>
      <tbody>${lista.map((t) => `<tr>
        <td><span class="celula-tec">${avatar(t.nome, t.tipo)}<span><button class="link-forte" data-acao="tecnico" data-tid="${esc(t.tid)}">${esc(t.nome)}</button>${t.cad.apelido ? `<small class="sub-celula">${esc(t.nomeOriginal)}</small>` : ""}</span></span></td>
        <td class="mono">${esc(t.cad.matriculaAtual||t.cad.matricula||"—")}</td>
        <td>${regiaoTag(t.regiao)}<small class="sub-celula">${LOCALIDADES[t.localidade] || LOCALIDADES[""]}</small></td>
        <td>${numeroWhatsAppCadastravel(t.telefone) ? `<span class="mono nowrap">${esc(fmtTelefone(t.telefone))}</span>` : podeAdministrar()&&tecnicoNaRelacaoAtual(t.tid)?`<button class="btn pequeno" data-acao="cadastrar-whats-tecnico" data-tid="${esc(t.tid)}">Cadastrar</button>`:`<span class="nota">Não cadastrado</span>`}</td>
        <td class="num">${fmtNum(t.nUsadas)}</td><td class="num">${fmtNum(t.nRmdf)}</td>
        <td class="num ${t.nAtrasadas ? "txt-crit" : ""}">${fmtNum(t.nAtrasadas)}</td>
        <td class="num">${t.retornos.length ? `${t.maxDias} d` : "—"}</td>
        <td class="num">${t.estoqueConhecido ? fmtNum(t.novasTodas) : "—"}</td>
        <td class="num">${t.meta || "Sem limite"}</td>
        <td><button class="botao-prazos" data-acao="editar-prazos" data-tid="${esc(t.tid)}" aria-label="Personalizar prazos de ${esc(t.nome)}"><span>Usadas <strong>${t.prazo} dias</strong>${prazoValido(t.cad.prazoUsadas) !== null ? '<small>próprio</small>' : ''}</span><span>Novas <strong>${t.prazoNovas} dias</strong>${prazoValido(t.cad.prazoNovas) !== null ? '<small>próprio</small>' : ''}</span></button></td>
        <td class="num">${t.mediaDiasDev != null ? `${fmtNum1(t.mediaDiasDev)} d` : "—"}</td>
        <td><button class="btn-icone" data-acao="editar-tecnico" data-tid="${esc(t.tid)}" aria-label="Editar ${esc(t.nome)}" title="Editar cadastro">${icone("lapis")}</button></td>
      </tr>`).join("")}</tbody></table></div>` : vazio("pessoas", "Ninguém nesta lista", "Mude os filtros acima.")}`;
}

// ------------------------------------------------------------------ ficha
function renderFicha(tid) {
  const D = derivar();
  const t = D.mapa.get(tid);
  if (!t) {
    return `<button class="voltar" data-acao="voltar-tecnicos">${icone("retorno")}Técnicos</button>${vazio("pessoa", "Técnico não encontrado", "Ele pode ter saído dos relatórios.")}`;
  }
  const s = UI.ficha;
  if (s.tid !== tid) Object.assign(s, { tid, aba: t.usadas.length ? "usadas" : t.rmdf.length ? "rmdf" : "novas", pagina: 1 });
  const cobrancas = ((E.acomp[tid] && E.acomp[tid].cobrancas) || []).slice().reverse();
  const devs = E.devolucoes.filter((d) => d.tid === tid).sort((a, b) => comparar(b.em, a.em));

  const kpis = `<div class="kpis kpis-6">
    ${kpi({ rotulo: "Usadas e RMDF pendentes", valor: fmtNum(t.nRetornos), sub: t.nVencendo ? `${fmtNum(t.nVencendo)} vencem em breve` : "&nbsp;" })}
    ${kpi({ rotulo: `Atrasadas (+${t.prazo} dias)`, valor: fmtNum(t.nAtrasadas), classe: t.nAtrasadas ? "crit" : "", sub: t.nAguardando ? `${fmtNum(t.nAguardando)} com previsão` : "&nbsp;" })}
    ${kpi({ rotulo: "Peça mais antiga", valor: t.retornos.length ? `${t.maxDias} <small>dias</small>` : "—", sub: t.retornos.length ? `desde ${fmtData(t.retornos[0].dataFT||t.retornos[0].desde)}` : "&nbsp;" })}
    ${kpi({ rotulo: "Peças novas", valor: t.estoqueConhecido ? fmtNum(t.novasTodas) : "—", classe: t.statusNovas === "acima" ? "grave" : "", sub: `${t.estoqueConhecido?`${fmtNum(t.novasQtd)} contam no limite · `:""}${t.meta ? `limite ${t.meta} · ` : ""}${STATUS_NOVAS[t.statusNovas].rotulo.toLowerCase()}` })}
    ${kpi({ rotulo: "Tempo médio de devolução", valor: t.mediaDiasDev != null ? `${fmtNum1(t.mediaDiasDev)} <small>dias</small>` : "—", sub: "últimos 90 dias" })}
    ${kpi({ rotulo: "Devolvidas no prazo", valor: t.noPrazoDev != null ? fmtPct(t.noPrazoDev) : "—", sub: t.devolvidas90 ? `${plural(t.devolvidas90, "peça", "peças")} em 90 dias` : "sem devoluções ainda" })}
  </div>`;

  const abas = [
    ["usadas", `Peças usadas`, t.usadas.length],
    ["novas", "Estoque de novas", t.novasLinhas.length],
    ["rmdf", "Peças RMDF", t.rmdf.length],
    ["cobrancas", "Cobranças", cobrancas.length],
    ["devolvidas", "Devolvidas", devs.length],
  ];
  let corpo = "";
  if (s.aba === "usadas") corpo = tabelaUsadasFicha(t, D);
  else if (s.aba === "rmdf") corpo = t.rmdf.length ? tabelaPecasCobranca(t.rmdf) : vazio("ok","Nenhuma peça RMDF pendente","Sem peças com defeito no último relatório.");
  else if (s.aba === "novas") corpo = `<div class="linha-medidor">${medidorEstoque(t)}${pillNovas(t)}<span class="nota">${t.meta ? `Limite máximo: ${t.meta} peças${t.metaPropria != null ? " (personalizado)" : ""} · estoque menor está dentro do limite` : "Sem limite configurado"}</span></div><div class="tabela-rolagem">${tabelaLinhasNovas(t)}</div>`;
  else if (s.aba === "cobrancas") corpo = cobrancas.length ? `<ol class="linha-tempo">${cobrancas.map((c) => `<li>
      <span class="lt-quando">${fmtDataHora(c.em)}</span>
      <div><strong class="contato-canal">${c.canal === "whatsapp" ? icone("whatsapp") : ""}${esc(CANAIS[c.canal] || c.canal)} · ${c.tipo === "mistas" ? "Tipos selecionados" : `Peças ${rotuloTipoPeca(c.tipo,true)}`}</strong><small class="sub-celula">${esc(c.email ? primeiroNomeEmail(c.email) : "Sem autoria registrada")}</small> · ${plural(c.pecas || 0, "peça", "peças")}${c.previsao ? ` · previsão para ${fmtData(c.previsao)}` : ""}${c.obs ? `<p></p>` : ""}</div>
    </li>`).join("")}</ol>` : vazio("mensagem", "Nenhuma cobrança registrada", "Use o botão Cobrar para enviar a mensagem e registrar.");
  else corpo = devs.length ? `<div class="tabela-rolagem"><table class="tabela compacta"><thead><tr><th>Tipo</th><th>Chamado</th><th>Material</th><th>Data FT</th><th>Saiu do relatório</th><th class="num">Dias</th><th>Prazo</th></tr></thead><tbody>
      ${devs.slice(0, 200).map((d) => `<tr><td>${rotuloTipoPeca(d.tipo)}</td><td class="mono">${esc(d.chamado || "—")}</td><td><span class="mat"><span class="mono">${esc(d.mat)}</span>${esc(E.catalogo[d.mat] || "")}</span></td><td class="mono">${fmtData(d.dataFT)}</td><td>${fmtDataHora(d.em)}</td><td class="num"><strong>${d.dias}</strong></td><td>${d.dias <= prazoDaDevolucao(d) ? pill("ok", "No prazo", "ok") : pill("grave", "Atrasada", "relogio")}</td></tr>`).join("")}
    </tbody></table></div>` : vazio("retorno", "Nenhuma devolução registrada", "As peças que saírem dos relatórios de usadas e RMDF aparecem aqui.");

  const html = `
    <button class="voltar" data-acao="voltar-tecnicos">${icone("retorno")}Técnicos</button>
    <section class="ficha-topo">
      ${avatar(t.nome, t.tipo)}
      <div class="ficha-id">
        <h2>${esc(t.nome)}</h2>
        <p>${regiaoTag(t.regiao)}${t.cad.apelido ? ` · <span class="mono">${esc(t.nomeOriginal)}</span>` : ""}${t.telefone ? ` · <span class="mono contato-whatsapp" aria-label="WhatsApp: ${esc(fmtTelefone(t.telefone))}">${icone("whatsapp")}${esc(fmtTelefone(t.telefone))}</span>` : ""}${t.email ? ` · ${esc(t.email)}` : ""}</p>
        ${t.obs ? `<p class="ficha-obs"></p>` : ""}
      </div>
      <div class="ficha-acoes"><button class="btn" data-acao="inventario-tecnico" data-tid="${esc(t.tid)}">${icone("caixa")}Histórico de peças</button><button class="btn" data-acao="historico-agenda" data-tid="${esc(t.tid)}">${icone("calendario")}Histórico de agendamentos</button>
        ${t.novasLinhas.length ? `<button class="btn" data-acao="cobrar" data-aba="novas" data-tid="${esc(t.tid)}">${icone("mensagem")}Cobrar novas</button>` : ""}
        ${t.rmdf.length ? `<button class="btn" data-acao="cobrar" data-aba="rmdf" data-tid="${esc(t.tid)}">${icone("mensagem")}Cobrar RMDF</button>` : ""}
        ${t.retornos.length ? `<button class="btn prim" data-acao="cobrar" data-tid="${esc(t.tid)}" data-aba="${t.itensCobrar.length ? "cobrar" : "todos"}">${icone("mensagem")}Cobrar</button>` : ""}
        <button class="btn" data-acao="editar-tecnico" data-tid="${esc(t.tid)}">${icone("lapis")}Editar cadastro</button>
      </div>
      ${imagemCabecalho()}
    </section>
    ${painelEquipamentosFicha(t.tid)}
    <section class="ficha-prazos" aria-label="Prazos de devolução do técnico">${icone('relogio')}<div><h3>Prazos de devolução</h3><p>${LOCALIDADES[t.localidade] || LOCALIDADES[""]} · A regra pessoal prevalece sobre a geral.</p></div><dl>${[['usadas','Usadas e RMDF',t.prazo,t.cad.prazoUsadas],['novas','Novas',t.prazoNovas,t.cad.prazoNovas]].map(([tipo,nome,dias,proprio]) => `<div><dt>${nome}</dt><dd>${dias} dias <small>${prazoValido(proprio) !== null ? 'Personalizado' : 'Regra geral'}</small></dd></div>`).join('')}</dl><button class="btn pequeno" data-acao="editar-prazos" data-tid="${esc(t.tid)}">${icone('ajustes')}Alterar prazos</button></section>
    ${kpis}
    <div class="abas" role="tablist">${abas.map(([id, rot, n]) => `<button role="tab" class="aba${s.aba === id ? " ativa" : ""}" data-acao="aba-ficha" data-aba="${id}">${rot}<span class="contador">${fmtNum(n)}</span></button>`).join("")}</div>
    <div class="ficha-corpo">${corpo}</div>`;
  // textos livres entram por textContent depois da renderização
  UI.posRender = () => {
    if(podeAdministrar())prepararFichaEquipamentos(t.tid);
    const obs = document.querySelector(".ficha-obs");
    if (obs) obs.textContent = t.obs;
    document.querySelectorAll(".linha-tempo li").forEach((li, i) => {
      const p = li.querySelector("p");
      if (p) p.textContent = cobrancas[i].obs;
    });
  };
  return html;
}

function tabelaUsadasFicha(t, D) {
  if (!t.usadas.length) return vazio("ok", "Nenhuma peça usada pendente", "Este técnico não tem peças usadas no último relatório.");
  const s = UI.ficha;
  const lista = t.usadas;
  const paginas = Math.max(1, Math.ceil(lista.length / POR_PAGINA));
  if (s.pagina > paginas) s.pagina = paginas;
  const pagina = lista.slice((s.pagina - 1) * POR_PAGINA, s.pagina * POR_PAGINA);
  return `<div class="barra-filtros"><span class="nota">${plural(lista.length, "linha", "linhas")}, da mais antiga para a mais nova.</span>
    <button class="btn pequeno" data-acao="previsao-tecnico" data-tid="${esc(t.tid)}" data-aba="todos">${icone("calendario")}Previsão para todas</button></div>
    <div class="tabela-rolagem"><table class="tabela">
    <thead><tr><th>Chamado</th><th>Material</th><th>Data FT</th><th class="num">Dias</th><th>Situação</th><th>Previsão</th><th>Observação</th>${podeAdministrar()?'<th>Extravio</th>':''}</tr></thead>
    <tbody>${pagina.map((i) => `<tr>
      <td class="mono">${esc(i.chamado || "—")}</td>
      <td><span class="mat"><span class="mono">${esc(i.mat)}</span>${esc(i.desc)}</span></td>
      <td class="mono nowrap">${fmtData(i.dataFT)}</td>
      <td class="num">${marcadorTempoPeca(i)}</td>
      <td>${pillStatus(i, D.cfg)}</td>
      <td>${campoPrevisao(i)}</td>
      <td><input type="text" class="campo-obs" value="${esc(i.obs)}" placeholder="Anotar…" maxlength="300" data-mudar="obs-item" data-tid="${esc(i.tid)}" data-k="${esc(i.k)}" aria-label="Observação"></td>${podeAdministrar()&&typeof checkboxExtravio==='function'?`<td>${checkboxExtravio(i,'usadas')}</td>`:''}
    </tr>`).join("")}</tbody></table></div>
    ${paginacao(lista.length, s.pagina, POR_PAGINA, "ficha")}`;
}

async function exportarTecnicos() {
  const D = derivar();
  await exportarExcel(`tecnicos-${D.hoje}.xlsx`, [{
    nome: "Técnicos",
    colunas: [{ titulo: "Nome", largura: 30 }, { titulo: "Nome no relatório", largura: 30 }, { titulo: "Centro de Custo", largura: 20 },
      { titulo: "WhatsApp", largura: 16 }, { titulo: "E-mail", largura: 26 }, { titulo: "Usadas pendentes", largura: 10, tipo: "numero" },
      { titulo: "Peças RMDF", largura: 12, tipo: "numero" }, { titulo: "Atrasadas", largura: 10, tipo: "numero" }, { titulo: "Dias da mais antiga", largura: 10, tipo: "numero" }, { titulo: "Peças novas (saldo físico)", largura: 18, tipo: "numero" }, { titulo: "Novas para o limite", largura: 18, tipo: "numero" },
      { titulo: "Limite máximo", largura: 16, tipo: "numero" }, { titulo: "Situação do estoque", largura: 16 }, { titulo: "Devolução média (dias)", largura: 10, tipo: "numero" }, { titulo: "Observação", largura: 30 }, { titulo: "Prazo usadas (dias)", largura: 18, tipo: "numero" }, { titulo: "Regra usadas", largura: 16 }, { titulo: "Prazo novas (dias)", largura: 18, tipo: "numero" }, { titulo: "Regra novas", largura: 16 }, { titulo: "Capital / interior", largura: 18 }],
    linhas: (UI.tc.situacao==='excluidos'?D.tecnicos.filter(t=>t.cad.excluido===true):tecnicosDaRelacaoAtual(D)).map((t) => [t.nome, t.nomeOriginal, t.regiao, fmtTelefone(t.telefone), t.email, t.nUsadas, t.nRmdf, t.nAtrasadas, t.maxDias, t.estoqueConhecido ? t.novasTodas : "", t.estoqueConhecido ? t.novasQtd : "", t.meta ? t.meta : "", STATUS_NOVAS[t.statusNovas].rotulo, t.mediaDiasDev != null ? Math.round(t.mediaDiasDev * 10) / 10 : "", t.obs, t.prazo, prazoValido(t.cad.prazoUsadas) !== null ? "Personalizado" : "Geral", t.prazoNovas, prazoValido(t.cad.prazoNovas) !== null ? "Personalizado" : "Geral", LOCALIDADES[t.localidade] || LOCALIDADES[""]]),
  }]);
}
