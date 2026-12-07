/* Gestão de pessoas e férias. Cadastro direto, sem dependência de planilhas. */
const UIferias = { busca: '', uf: '', ano: '', situacao: '', mes: '', arquivados: false };
const UIcolaboradores = { busca: '', uf: '', area: '', situacao: '' };
const UFS_FERIAS = ['PR', 'SC', 'RS'];
const AREAS_FERIAS = { administrativo: 'Administrativo', tecnico: 'Técnico' };
const LOCALIDADES_FERIAS = { interior: 'Interior', capital: 'Capital' };
function localidadeFerias(f) {
  if (f.area === 'administrativo') return '';
  if (Object.hasOwn(f, 'localidade')) return f.localidade;
  return /\binterior\b/i.test(f.regiao) ? 'interior' : /\bcapital\b/i.test(f.regiao) ? 'capital' : '';
}
function perfilFerias(f) {
  const area = AREAS_FERIAS[f.area] || 'Área não informada';
  const localidade = localidadeFerias(f);
  return area + (f.area === 'tecnico' && localidade ? ` · ${LOCALIDADES_FERIAS[localidade]}` : '');
}
/** Próxima saída por colaborador, considerando toda a equipe ativa e o dia local da operação. */
function agendaEquipeFerias(hoje = hojeISO(), lista = E.ferias) {
  const ps = periodosFerias(lista);
  const unicos = linhas => { const vistos = new Set(); return linhas.filter(p => { if (vistos.has(p.registro.matricula)) return false; vistos.add(p.registro.matricula); return true; }); };
  return {
    atuais: unicos(ps.filter(p => p.inicio <= hoje && retornoFerias(p) > hoje).sort((a,b) => comparar(retornoFerias(a), retornoFerias(b)) || comparar(a.registro.nome,b.registro.nome))),
    proximas: unicos(ps.filter(p => p.inicio > hoje).sort((a,b) => comparar(a.inicio,b.inicio) || comparar(a.registro.nome,b.registro.nome))),
    iniciando: unicos(ps.filter(p => p.inicio === hoje).sort((a,b) => comparar(a.registro.nome,b.registro.nome))),
  };
}
function destaquesFerias() {
  const hoje = hojeISO(), agenda = agendaEquipeFerias(hoje);
  const linha = (p, atual) => {
    const falta = diffDias(hoje,p.inicio), retorno = retornoFerias(p);
    return `<li><div class="ferias-destaque-pessoa"><strong>${esc(nomeBonito(p.registro.nome))}</strong><span>${esc(ufFerias(p.registro.regiao) || 'Centro de Custo não informado')} · ${esc(perfilFerias(p.registro))}</span></div><div class="ferias-destaque-datas"><strong>${atual ? `Retorna ${fmtData(retorno)}` : `Sai ${fmtData(p.inicio)}`}</strong><span>${atual ? `Desde ${fmtData(p.inicio)} · ${diasFerias(p)} dias de férias` : `${falta === 1 ? 'Amanhã' : `Em ${falta} dias`} · retorno ${fmtData(retorno)}`}</span></div></li>`;
  };
  const lista = (linhas, atual) => linhas.length ? `<ul>${linhas.slice(0,5).map(p=>linha(p,atual)).join('')}</ul>${linhas.length>5?`<details><summary>Ver mais ${linhas.length-5} ${atual?'colaboradores':'saídas'}</summary><ul>${linhas.slice(5).map(p=>linha(p,atual)).join('')}</ul></details>`:''}` : `<p class="ferias-destaque-vazio">${atual?'Nenhum colaborador está de férias hoje.':'Não há próximas saídas programadas.'}</p>`;
  return `<section class="ferias-destaques" aria-label="Férias atuais e próximas saídas"><article class="ferias-destaque atuais"><header><h3>${icone('calendario')} Em férias agora</h3><span>${agenda.atuais.length}</span></header>${lista(agenda.atuais,true)}</article><article class="ferias-destaque proximas"><header><h3>${icone('relogio')} Próximos a sair de férias</h3><span>${agenda.proximas.length}</span></header>${lista(agenda.proximas,false)}<p class="nota">Avisos no sino: 30 dias antes, reforço em 7 e 1 dia e no dia da saída.</p></article></section>`;
}
function dataFeriasValida(d) { return typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d) && somaDias(d, 0) === d && d >= '2000-01-01' && d <= '2100-12-31'; }
function ufFerias(r) { return String(r || '').trim().toUpperCase().match(/^[A-Z]{2}\b/)?.[0] || ''; }
function diasFerias(p) { return diffDias(p.inicio, p.fim) + 1; }
function retornoFerias(p) { return p.retorno || somaDias(p.fim, 1); }
function periodosFerias(lista = E.ferias) { return lista.filter(f => !f.arquivado && f.status !== 'cancelado').flatMap(f => f.periodos.map((p, indice) => ({ ...p, registro: f, indice }))); }
function conflitosFerias(f, lista = E.ferias) {
  if (f.arquivado || f.status === 'cancelado') return [];
  const mesmaCobertura=outro=>{
    if(f.area==='administrativo'||outro.area==='administrativo')return f.area==='administrativo'&&outro.area==='administrativo';
    const local=localidadeFerias(f),localOutro=localidadeFerias(outro);
    // Sem localidade informada, mantém o alerta para não presumir uma cobertura.
    return !(f.area!=='administrativo'&&outro.area!=='administrativo'&&local&&localOutro&&local!==localOutro);
  };
  return periodosFerias(lista).filter(p => mesmaCobertura(p.registro) && p.registro.id !== f.id && p.registro.matricula !== f.matricula && ufFerias(f.regiao) && ufFerias(f.regiao) === ufFerias(p.registro.regiao) && f.periodos.some(q => q.inicio <= p.fim && p.inicio <= q.fim));
}
function situacaoFerias(f, hoje = hojeISO()) {
  if (f.arquivado) return 'Fora da lista';
  if (f.status === 'cancelado') return 'Cancelado';
  if (!f.periodos.length) return 'Sem programação';
  if (f.periodos.some(p => p.inicio <= hoje && retornoFerias(p) > hoje)) return 'Em férias';
  return f.periodos.every(p => retornoFerias(p) <= hoje) ? 'Concluído' : 'Programado';
}
function validarFerias(f) {
  if(regiaoDesativada(f.regiao))throw new Error('Selecione um Centro de Custo da operação atual.');
  for (const [chave, limite] of [['nome',120],['matricula',40],['ciclo',40]]) if (!String(f[chave] || '').trim() || f[chave].length > limite) throw new Error('Informe nome, matrícula e ciclo de referência válidos.');
  if (!/^[A-Za-z0-9_-]+$/.test(f.matricula)) throw new Error('Use apenas letras, números, hífen ou sublinhado na matrícula.');
  if (f.regiao.length > 40 || f.obs.length > 1000 || !['planejado','confirmado','cancelado'].includes(f.status)) throw new Error('Revise região, situação e observações.');
  if (Object.hasOwn(f, 'area') || Object.hasOwn(f, 'localidade')) {
    if (!UFS_FERIAS.includes(f.regiao)) throw new Error('Selecione o Centro de Custo: PR, SC ou RS.');
    if (!Object.hasOwn(AREAS_FERIAS, f.area)) throw new Error('Selecione a área: Administrativo ou Técnico.');
    if (f.area === 'tecnico' ? f.localidade !== '' && !Object.hasOwn(LOCALIDADES_FERIAS, f.localidade) : f.localidade !== '') throw new Error('Localidade inválida. Use Interior, Capital ou deixe sem informar para técnicos.');
  }
  if (!Number.isInteger(f.direito) || f.direito < 1 || f.direito > 60 || !Number.isInteger(f.vendidos) || f.vendidos < 0 || f.vendidos > 20) throw new Error('Revise o direito em dias e os dias vendidos.');
  if (!Array.isArray(f.periodos) || f.periodos.length > 3) throw new Error('Informe até três períodos.');
  f.periodos.forEach((p,i) => {
    if (!dataFeriasValida(p.inicio) || !dataFeriasValida(p.fim) || p.fim < p.inicio || diasFerias(p) > 60) throw new Error(`Revise as datas do ${i+1}º período (até 60 dias).`);
    if (p.retorno && (!dataFeriasValida(p.retorno) || p.retorno <= p.fim)) throw new Error('O retorno deve ser posterior ao fim das férias.');
    if (f.periodos.some((q,j) => j < i && p.inicio <= q.fim && q.inicio <= p.fim)) throw new Error('Os períodos da mesma pessoa não podem se sobrepor.');
  });
  if (f.periodos.reduce((s,p) => s + diasFerias(p),0) + f.vendidos > f.direito) throw new Error('A soma das férias com os dias vendidos ultrapassa o direito informado.');
  return f;
}
async function salvarFerias(f, versao = 0) {
  exigirAdministrador();
  if(typeof matriculaInternaPessoa==='function')f={...f,matricula:matriculaInternaPessoa(f.matricula)};
  if(Acesso.modo==='firebase'){const reserva=await Armazem.ler('matriculas_pessoas/'+String(f.matricula||'').trim().toUpperCase(),{servidor:true});if(reserva){const pessoa=await Armazem.ler('pessoas/'+reserva.pessoa,{servidor:true});if(!pessoa||chaveTexto(pessoa.nome)!==chaveTexto(f.nome))throw new Error('A matrícula está vinculada a outro colaborador. Confira o cadastro em Pessoas.');f={...f,matricula:reserva.pessoa};}}
  const anteriorLocal=E.ferias.find(x=>x.id===f.id);
  if(anteriorLocal&&String(anteriorLocal.matricula).trim().toUpperCase()!==String(f.matricula).trim().toUpperCase()&&(E.pessoas||[]).some(p=>String(p.matricula).trim().toUpperCase()===String(anteriorLocal.matricula).trim().toUpperCase()))throw new Error('Para corrigir a matrícula de um colaborador já vinculado, use Pessoas → Colaboradores → Editar dados. O ciclo de férias será preservado.');
  validarFerias(f);
  if (E.ferias.some(x => x.id !== f.id && x.matricula === f.matricula && normBusca(x.ciclo) === normBusca(f.ciclo))) throw new Error("Já existe um planejamento para esta matrícula e ciclo. Edite o cadastro existente.");
  const id = f.id || crypto.randomUUID(), caminho = `ferias/${id}`;
  const criar = anterior => {
    if ((anterior?.versao || 0) !== versao) throw new Error('Este planejamento mudou em outra sessão. Reabra o cadastro para não perder alterações.');
    return { ...f, id, evento: crypto.randomUUID(), versao: versao + 1, atualizadoPor: identidadeAtual(), atualizadoEm: carimboServidor() };
  };
  if (Acesso.modo === 'firebase') await Acesso.fs.runTransaction(async tx => {
    const ref = Acesso.fs.doc(caminho), controle=Acesso.fs.doc('cadastro/controle_pessoas'),pessoaRef=Acesso.fs.doc('pessoas/'+String(f.matricula).trim().toUpperCase()),[snap,rev,pessoaSnap]=await Promise.all([tx.get(ref),tx.get(controle),tx.get(pessoaRef)]),anterior=snap.exists?snap.data():null;
    if(pessoaSnap.exists){const atual=dadosCadastraisFerias({...pessoaSnap.data(),id:pessoaSnap.id},f);if(atual&&['nome','regiao','area','localidade'].some(k=>String(atual[k]||'')!==String(f[k]||'')))throw new Error('A identificação mudou. Edite os dados cadastrais na ficha de Colaboradores e reabra o planejamento.');}
    const d=criar(anterior);
    tx.set(ref,d); tx.set(Acesso.fs.doc(`historico_ferias/${d.evento}`),d);
    if(assinaturaFonteImportacao(anterior)!==assinaturaFonteImportacao(d))tx.set(controle,{revisao:(rev.data()?.revisao||0)+1});
  });
  else {
    const d = criar(await Armazem.ler(caminho));
    await Armazem.gravar(caminho,d); await Armazem.gravar(`historico_ferias/${d.evento}`,d);
  }
  E.ferias = await Armazem.consultar('ferias'); mudou();
}
/** Exclusão do cadastro de férias; auditoria e outros cadastros do painel são preservados. */
async function excluirCadastroFerias(f) {
  exigirAdministrador();
  if (!f?.id) throw new Error('Cadastro não encontrado. Atualize a lista.');
  const caminho = `ferias/${f.id}`;
  const conferir = atual => {
    if (!atual || atual.versao !== f.versao) throw new Error('Este cadastro mudou em outra sessão. Atualize a lista antes de excluir.');
    return {cadastroId:f.id,versao:atual.versao,por:identidadeAtual(),em:carimboServidor()};
  };
  if (Acesso.modo === 'firebase') await Acesso.fs.runTransaction(async tx => {
    const ref = Acesso.fs.doc(caminho),controle=Acesso.fs.doc('cadastro/controle_pessoas'),[snap,rev]=await Promise.all([tx.get(ref),tx.get(controle)]),atual = snap.exists ? snap.data() : null;
    const registro = conferir(atual);
    tx.set(Acesso.fs.doc(`exclusoes_ferias/${atual.evento}`),registro);
    tx.delete(ref);tx.set(controle,{revisao:(rev.data()?.revisao||0)+1});
  });
  else {
    const atual = await Armazem.ler(caminho), registro = conferir(atual);
    await Armazem.gravar(`exclusoes_ferias/${atual.evento}`,registro);
    await Armazem.apagar(caminho);
  }
  E.ferias = await Armazem.consultar('ferias'); mudou();
}
function listaFeriasFiltrada() {
  return E.ferias.filter(f => (UIferias.arquivados ? f.arquivado : !f.arquivado) && (!UIferias.mes || f.periodos.some(p => p.inicio <= fimMesFerias(UIferias.ano, UIferias.mes) && p.fim >= `${UIferias.ano}-${UIferias.mes}-01`)) && (!UIferias.busca || normBusca(`${f.nome} ${f.matricula} ${typeof matriculaExibicaoPessoa==='function'?matriculaExibicaoPessoa(f.matricula):''}`).includes(normBusca(UIferias.busca))) && (!UIferias.uf || (UIferias.uf === '?' ? !ufFerias(f.regiao) : ufFerias(f.regiao) === UIferias.uf)) && (!UIferias.ano || f.periodos.some(p => p.inicio <= `${UIferias.ano}-12-31` && p.fim >= `${UIferias.ano}-01-01`)) && (!UIferias.situacao || (UIferias.situacao === 'conflito' ? conflitosFerias(f).length : situacaoFerias(f) === UIferias.situacao)))
    .sort((a,b) => comparar(a.periodos[0]?.inicio || '9999',b.periodos[0]?.inicio || '9999') || comparar(a.nome,b.nome));
}
function renderFerias() {
  const lista = listaFeriasFiltrada(), ps = periodosFerias(), hoje = hojeISO(), ativos = E.ferias.filter(f=>!f.arquivado);
  const anos = [...new Set(E.ferias.flatMap(f => f.periodos.flatMap(p => Array.from({length:Number(p.fim.slice(0,4))-Number(p.inicio.slice(0,4))+1},(_,i)=>Number(p.inicio.slice(0,4))+i))))].sort();
  const opcoes = (valores, atual) => valores.map(([v,n]) => `<option value="${esc(v)}" ${String(atual)===String(v)?'selected':''}>${esc(n)}</option>`).join('');
  return `<section class="ferias">${pessoasMenu('ferias')}<div class="ferias-abertura"><div><span class="ferias-eyebrow">GESTÃO DE COLABORADORES</span><h2>Férias da equipe</h2><p>Controle de períodos, datas de retorno e cobertura por região.</p><div class="ferias-acoes">${podeAdministrar()?'<button class="btn prim" data-ferias="novo">'+icone('mais')+' Programar férias</button>':''}<button class="btn" data-acao="ir" data-pagina="cadastros-ferias">Colaboradores</button><button class="btn" data-ferias="lembretes">${icone('sino')} Lembretes por e-mail</button></div></div></div>
  ${Acesso.modo !== 'firebase'?'<p class="aviso">Demonstração: alterações ficam somente nesta página.</p>':''}
  ${destaquesFerias()}
  <div class="ferias-kpis">${[['Equipe cadastrada',new Set(ativos.map(f=>f.matricula)).size,'colaboradores ativos'],['Em férias hoje',new Set(ps.filter(p=>p.inicio<=hoje && retornoFerias(p)>hoje).map(p=>p.registro.matricula)).size,'com retorno acompanhado'],['Saídas em 30 dias',ps.filter(p=>p.inicio>hoje && p.inicio<=somaDias(hoje,30)).length,'próximos períodos'],['Conflitos de cobertura',ativos.filter(f=>conflitosFerias(f).length).length,'planejamentos a revisar']].map(([t,n,sub],i)=>`<div><strong>${n}</strong><span>${t}</span><small>${sub}</small></div>`).join('')}</div>
  ${renderFeriasPorEstado()}
  ${mapaAnualFerias()}
  <div class="ferias-secao-titulo"><div><span class="ferias-eyebrow">${UIferias.arquivados?'ARQUIVO':'CADASTROS'}</span><h3>${UIferias.arquivados?'Colaboradores retirados':'Colaboradores'}</h3></div><div class="ferias-lista-opcoes"><span>${lista.length} cadastros neste recorte</span><button class="link" data-acao="ir" data-pagina="cadastros-ferias">Colaboradores</button></div></div>
  <form class="ferias-filtros"><label class="campo"><span>Colaborador ou matrícula</span><input name="busca" value="${esc(UIferias.busca)}" type="search"></label><label class="campo"><span>Ano dos períodos</span><select name="ano">${opcoes([['','Todos'],...anos.map(a=>[a,a])],UIferias.ano)}</select></label><label class="campo"><span>Centro de Custo</span><select name="uf">${opcoes([['','Todos'],...UFS_FERIAS.map(x=>[x,x]),['?','Sem região']],UIferias.uf)}</select></label><label class="campo"><span>Situação</span><select name="situacao">${opcoes([['','Todas'],...['Sem programação','Programado','Em férias','Concluído','Cancelado'].map(x=>[x,x]),['conflito','Com conflito']],UIferias.situacao)}</select></label><button class="btn" type="submit">Aplicar filtros</button><button class="btn" type="button" data-ferias="limpar">Limpar</button></form>
  <p class="nota">${lista.length} de ${E.ferias.length} cadastros.${UIferias.mes?` Mês selecionado: ${UIferias.mes}/${UIferias.ano}.`:""} Dias corridos, incluindo início e fim. Retorno padrão no dia seguinte, ajustável à escala. Conflitos consideram períodos simultâneos no mesmo Centro de Custo e área: administrativo com administrativo; técnicos da capital e do interior são avaliados separadamente. Para técnicos sem localidade informada, o alerta é mantido. São avisos de cobertura, sem bloquear a programação. O cálculo considera toda a equipe, mesmo fora dos filtros.</p>
  <div class="ferias-lista">${lista.map(f=>{
    const conflitos=conflitosFerias(f), total=f.periodos.reduce((s,p)=>s+diasFerias(p),0), saldo=f.direito-total-f.vendidos;
    return `<article class="ferias-card ${conflitos.length?'tem-conflito':''}"><header><span class="ferias-avatar" aria-hidden="true">${esc(f.nome.split(/\s+/).filter(Boolean).map(x=>x[0]).slice(0,2).join(''))}</span><div><h3>${esc(f.nome)}</h3><p>Matrícula ${esc(typeof matriculaExibicaoPessoa==='function'?matriculaExibicaoPessoa(f.matricula):f.matricula)} · ${esc(f.regiao || 'Centro de Custo não informado')} · ${esc(perfilFerias(f))} · Ciclo ${esc(f.ciclo)}</p></div>${pill(conflitos.length?'alerta':situacaoFerias(f)==='Em férias'?'info':'neutro',situacaoFerias(f))}</header><div class="ferias-periodos">${f.periodos.map((p,i)=>`<div><strong>${i+1}º período · ${diasFerias(p)} dias</strong><span>${fmtData(p.inicio)} a ${fmtData(p.fim)}</span><span>Retorno: <b>${fmtData(retornoFerias(p))}</b>${p.retorno?' · ajustado':''}</span></div>`).join('')}</div><p><b>${total} dias programados</b> · ${f.vendidos} vendidos · ${saldo} a programar de ${f.direito} dias · ${f.status==='confirmado'?'Confirmado':f.status==='cancelado'?'Cancelado':'Planejamento'}</p>
    ${conflitos.length?`<p class="ferias-conflito">${icone('alerta')} Coincide com ${[...new Set(conflitos.map(p=>`${p.registro.nome} (${fmtData(p.inicio)} a ${fmtData(p.fim)})`))].map(esc).join('; ')}.</p>`:''}${!ufFerias(f.regiao)?'<p class="ferias-conflito">Informe a região para verificar conflitos de cobertura.</p>':''}${f.obs?`<p class="ferias-observacao">${esc(f.obs)}</p>`:''}<footer>${podeAdministrar()?`<button class="btn pequeno" data-ferias="editar" data-id="${esc(f.id)}">Editar férias</button>`:''}<button class="btn pequeno" data-ferias="historico" data-id="${esc(f.id)}">Histórico</button></footer></article>`;
  }).join('') || vazio('calendario','Nenhum planejamento encontrado',E.ferias.length?'Revise os filtros para consultar a equipe.':'Adicione um colaborador diretamente por aqui.')}</div></section>`;
}
/** Relação completa, independente dos filtros e datas da programação de férias. */
function renderColaboradoresCadastrados() {
  const f = UIcolaboradores;
  const pessoas=podeAdministrar()&&typeof pessoasEquipe==='function'?pessoasEquipe():[];
  const semCiclo=pessoas.filter(p=>p.ativo&&!E.ferias.some(f=>String(f.matricula).trim().toUpperCase()===identidadePessoa(p))).map(p=>({...p,id:'sem-ciclo:'+identidadePessoa(p),matricula:identidadePessoa(p),semCiclo:true,arquivado:false,ciclo:'—'}));
  const registros = [...E.ferias,...semCiclo].filter(c => (!f.busca || normBusca(`${c.nome} ${c.matricula} ${typeof matriculaExibicaoPessoa==='function'?matriculaExibicaoPessoa(c.matricula):''}`).includes(normBusca(f.busca)))
    && (!f.uf || (f.uf === '?' ? !ufFerias(c.regiao) : ufFerias(c.regiao) === f.uf))
    && (!f.area || (f.area === '?' ? !c.area : c.area === f.area))
    && (!f.situacao || (f.situacao === 'retirado' ? c.arquivado : !c.arquivado)))
    .sort((a,b) => comparar(a.nome,b.nome) || comparar(a.matricula,b.matricula) || comparar(a.ciclo,b.ciclo));
  const opcoes = (lista, atual) => lista.map(([v,n])=>`<option value="${esc(v)}" ${v===atual?'selected':''}>${esc(n)}</option>`).join('');
  return `<section class="ferias colaboradores-cadastro"><header class="colaboradores-intro"><div><h2>Colaboradores</h2><p>Consulte e gerencie os cadastros da equipe, incluindo pessoas sem férias programadas, com férias canceladas ou retiradas da lista ativa.</p></div><div class="ferias-acoes">${podeAdministrar()?'<button class="btn prim" data-ferias="novo">'+icone('mais')+' Adicionar colaborador</button>':''}<button class="btn" data-acao="ir" data-pagina="ferias">Ver programação de férias</button></div></header>
  <form class="ferias-filtros"><label class="campo"><span>Nome ou matrícula</span><input type="search" name="busca" value="${esc(f.busca)}"></label><label class="campo"><span>Centro de Custo</span><select name="uf">${opcoes([['','Todos'],...UFS_FERIAS.map(x=>[x,x]),['?','Não informada']],f.uf)}</select></label><label class="campo"><span>Área</span><select name="area">${opcoes([['','Todas'],...Object.entries(AREAS_FERIAS),['?','Não informada']],f.area)}</select></label><label class="campo"><span>Situação do cadastro</span><select name="situacao">${opcoes([['','Todos'],['ativo','Ativos'],['retirado','Retirados']],f.situacao)}</select></label><button class="btn" type="submit">Aplicar filtros</button><button class="btn" type="button" data-ferias="limpar-cadastro">Limpar</button></form>
  <div class="colaboradores-resumo"><strong>${new Set(registros.map(c=>c.matricula)).size} colaboradores</strong><span>${registros.filter(c=>!c.semCiclo).length} ciclos · ${registros.filter(c=>c.semCiclo).length} sem planejamento</span></div>
  <p class="nota">As ações se aplicam ao ciclo indicado em cada linha. Retirar mantém o cadastro para reativação; excluir remove definitivamente o cadastro de férias daquele ciclo, preservando o histórico e os cadastros de peças.</p>
  <div class="colaboradores-tabela" tabindex="0" role="region" aria-label="Relação de colaboradores cadastrados"><table><caption class="sr-only">Todos os cadastros de colaboradores por ciclo de férias</caption><thead><tr><th scope="col">Colaborador</th><th scope="col">Matrícula</th><th scope="col">Centro de Custo</th><th scope="col">Área e localidade</th><th scope="col">Ciclo</th><th scope="col">Situação</th><th scope="col">Ações</th></tr></thead><tbody>${registros.map(c=>`<tr data-colaborador="${esc(c.id)}"><th scope="row">${esc(nomeBonito(c.nome))}</th><td class="mono">${esc(typeof matriculaExibicaoPessoa==='function'?matriculaExibicaoPessoa(c.matricula):c.matricula)}</td><td>${esc(ufFerias(c.regiao)||'Não informada')}</td><td>${esc(perfilFerias(c))}</td><td>${esc(c.ciclo)}</td><td>${pill(c.arquivado?'neutro':'ok',c.arquivado?'Retirado':'Ativo')}<small>${esc(c.semCiclo?'Sem planejamento':situacaoFerias(c))}</small></td><td><div class="colaboradores-acoes">${c.semCiclo?`<button class="btn pequeno" data-ferias="novo-pessoa" data-id="${esc(c.matricula)}">Programar férias</button><button class="btn pequeno" data-ferias="dados-pessoa" data-id="${esc(c.matricula)}">Editar dados</button>`:podeAdministrar()?`<button class="btn pequeno" data-ferias="editar" data-id="${esc(c.id)}">Editar cadastro</button><button class="btn pequeno" data-ferias="retirar" data-id="${esc(c.id)}">${c.arquivado?'Reativar':'Retirar da lista'}</button><button class="btn pequeno perigo" data-ferias="excluir" data-id="${esc(c.id)}">Excluir cadastro</button>`:''}${!c.semCiclo?`<button class="btn pequeno" data-ferias="historico" data-id="${esc(c.id)}">Histórico</button>`:''}</div></td></tr>`).join('')||'<tr><td colspan="7">Nenhum colaborador encontrado. Revise os filtros ou adicione um cadastro.</td></tr>'}</tbody></table></div></section>`;
}
function prepararTelaFerias() {
  const raiz=document.querySelector('.ferias');
  if (!raiz || raiz.dataset.eventosFerias === 'prontos') return;
  raiz.dataset.eventosFerias = 'prontos';
  prepararFeriasPorEstado();
  raiz.querySelector('form').addEventListener('submit',e=>{e.preventDefault();Object.assign(UI.pagina==='cadastros-ferias'?UIcolaboradores:UIferias,Object.fromEntries(new FormData(e.target)));renderizar(true);});
  raiz.addEventListener('click',e=>{
    const b=e.target.closest('[data-ferias]'); if(!b)return;
    Promise.resolve().then(async()=>{
      if(b.dataset.ferias==='lembretes')await modalLembretesFerias();
      if(b.dataset.ferias==='novo')modalFerias();
      if(['novo-pessoa','dados-pessoa'].includes(b.dataset.ferias)){const p=pessoasEquipe().find(p=>identidadePessoa(p)===b.dataset.id);if(!p)throw new Error('Colaborador não encontrado.');if(b.dataset.ferias==='novo-pessoa')modalFerias(undefined,p);else await modalPessoa(p);}
      if(b.dataset.ferias==='editar')modalFerias(E.ferias.find(f=>f.id===b.dataset.id));
      if(b.dataset.ferias==='limpar'){Object.assign(UIferias,{busca:'',uf:'',ano:'',situacao:'',mes:''});renderizar(true);}
      if(b.dataset.ferias==='limpar-cadastro'){Object.assign(UIcolaboradores,{busca:'',uf:'',area:'',situacao:''});renderizar(true);}
      if(b.dataset.ferias==='mes'){UIferias.mes=UIferias.mes===b.dataset.mes?'':b.dataset.mes;UIferias.ano=b.dataset.ano;renderizar(true);}
      if(b.dataset.ferias==='ano'){UIferias.ano=String(Number(b.dataset.ano)+Number(b.dataset.passo));UIferias.mes='';renderizar(true);}
      if(b.dataset.ferias==='retirar'){
        exigirAdministrador();const f=E.ferias.find(f=>f.id===b.dataset.id);
        if(await confirmar({titulo:f.arquivado?'Reativar colaborador?':'Retirar colaborador da lista?',texto:f.arquivado?`${f.nome} voltará para a lista e para os alertas de cobertura.`:`${f.nome} sairá da lista ativa e dos alertas. Datas e histórico serão preservados.`,ok:f.arquivado?'Reativar':'Retirar da lista'}))await salvarFerias({...f,arquivado:!f.arquivado},f.versao);
      }
      if(b.dataset.ferias==='excluir'){
        exigirAdministrador();const f=E.ferias.find(f=>f.id===b.dataset.id);
        if(!f)throw new Error('Cadastro não encontrado. Atualize a lista.');
        if(b.disabled)return;b.disabled=true;
        try {
          if(await confirmar({titulo:'Excluir cadastro de férias?',texto:`Excluir ${f.nome} (matrícula ${f.matricula}, ciclo ${f.ciclo})? O cadastro e seus períodos serão removidos definitivamente desta lista, do calendário e dos avisos. O histórico será preservado. Cadastros de peças e outros ciclos não serão alterados.`,ok:'Excluir cadastro',perigo:true})){
            await excluirCadastroFerias(f);toast('Cadastro de férias excluído.');
          }
        } finally {if(b.isConnected)b.disabled=false;}
      }
      if(b.dataset.ferias==='historico')await abrirHistoricoFerias(b.dataset.id);
    }).catch(e=>toast(e.message,'erro'));
  });

}
function modalFerias(atual, pessoa) {
  exigirAdministrador();
  const vinculo=pessoa||(atual&&typeof pessoasEquipe==='function'?pessoasEquipe().find(p=>identidadePessoa(p)===String(atual.matricula).trim().toUpperCase()&&p.versao>0):null);
  const f=atual?(vinculo?{...atual,nome:vinculo.nome,regiao:vinculo.regiao,area:vinculo.area||atual.area,localidade:vinculo.localidade||''}:atual):{nome:vinculo?.nome||'',matricula:vinculo?.matricula||'',regiao:vinculo?.regiao||'',area:vinculo?.area||'',localidade:vinculo?.localidade||'',ciclo:String(new Date().getFullYear()),status:'planejado',direito:30,vendidos:0,obs:'',periodos:[]};
  const campo=(nome,titulo,tipo='text',valor=f[nome]??'',extra='')=>`<label class="campo"><span>${titulo}</span><input name="${nome}" type="${tipo}" value="${esc(valor)}" ${extra}></label>`;
  const m=abrirModal({administrativo:true,titulo:atual?'Editar colaborador e férias':'Adicionar colaborador',largura:'larga',corpo:`<form class="form ferias-form">${vinculo?`<div class="faixa neutra compacta"><div><strong>Dados vinculados a Colaboradores</strong><span>Edite a identificação na ficha única; as datas, dias e observações permanecem editáveis aqui.</span></div><button type="button" class="btn pequeno" data-ferias-editar-pessoa>Editar dados cadastrais</button></div>`:""}${campo('nome','Nome do colaborador','text',f.nome,'required maxlength="120" list="ferias-tecnicos"')}<datalist id="ferias-tecnicos">${Object.values(E.cadastro).map(t=>`<option value="${esc(t.nome)}">${esc(t.regiao)}</option>`).join('')}</datalist><div class="ferias-campos">${campo('matricula','Matrícula','text',typeof matriculaExibicaoPessoa==='function'?matriculaExibicaoPessoa(f.matricula):f.matricula,'required maxlength="40"')}<label class="campo"><span>Centro de Custo</span><select name="regiao" required><option value="">Selecione o Centro de Custo</option>${UFS_FERIAS.map(uf=>`<option value="${uf}" ${ufFerias(f.regiao)===uf?'selected':''}>${uf}</option>`).join('')}</select></label><label class="campo"><span>Área do colaborador</span><select name="area" required><option value="">Selecione a área</option>${Object.entries(AREAS_FERIAS).map(([v,n])=>`<option value="${v}" ${f.area===v?'selected':''}>${n}</option>`).join('')}</select></label><label class="campo" data-ferias-localidade ${f.area==='tecnico'?'':'hidden'}><span>Localidade do técnico (opcional)</span><select name="localidade" ${f.area==='tecnico'?'':'disabled'}><option value="">Não informada</option>${Object.entries(LOCALIDADES_FERIAS).map(([v,n])=>`<option value="${v}" ${localidadeFerias(f)===v?'selected':''}>${n}</option>`).join('')}</select></label>${campo('direito','Direito em dias','number',f.direito,'required min="1" max="60"')}${campo('vendidos','Dias vendidos','number',f.vendidos,'required min="0" max="20"')}<label class="campo"><span>Confirmação</span><select name="status">${[['planejado','Planejado'],['confirmado','Confirmado'],['cancelado','Cancelado']].map(([v,n])=>`<option value="${v}" ${f.status===v?'selected':''}>${n}</option>`).join('')}</select></label></div><p class="nota">Cadastre até três períodos. Pode cadastrar a pessoa sem datas e programar depois. Informe a saída e a quantidade de dias em cada período. O último dia e o retorno previsto são calculados automaticamente. Para remover um período, limpe a saída. Confirme as regras trabalhistas com o RH.</p>${[0,1,2].map(i=>`<fieldset><legend>${i+1}º período</legend><div class="ferias-campos">${campo(`inicio${i}`,'Saída','date',f.periodos[i]?.inicio||'')}${campo(`dias${i}`,'Dias de descanso neste período','number',f.periodos[i]?diasFerias(f.periodos[i]):i===0?Math.max(0,f.direito-f.vendidos)||'':'','min="1" max="60" step="1"')}${campo(`fim${i}`,'Último dia de férias (calculado)','date',f.periodos[i]?.fim||'','readonly')}${campo(`retorno${i}`,'Retorno ajustado (opcional)','date',f.periodos[i]?.retorno||'')}</div><p class="nota" data-ferias-retorno="${i}" aria-live="polite"></p></fieldset>`).join('')}<label class="campo"><span>Observações e cobertura</span><textarea name="obs" maxlength="1000">${esc(f.obs)}</textarea></label><p class="nota" data-ferias-resumo aria-live="polite"></p><p class="ferias-conflito" data-ferias-erro role="alert"></p></form>`,rodape:'<button class="btn" data-fechar>Cancelar</button><button class="btn prim" data-ferias-salvar>Salvar planejamento</button>'});
  const form=m.el.querySelector('form'),botao=m.el.querySelector('[data-ferias-salvar]');
  if(vinculo){m.el.querySelector('[data-ferias-editar-pessoa]')?.addEventListener('click',()=>{m.fechar();modalPessoa(vinculo);});}
  const origemDados=()=>vinculo?{nome:vinculo.nome,matricula:identidadePessoa(vinculo),regiao:vinculo.regiao,area:vinculo.area||f.area,localidade:vinculo.localidade||''}:null;
  const ler=()=>{const d=Object.fromEntries(new FormData(form));return {...(atual?{id:atual.id,...(atual.arquivado?{arquivado:true}:{})}:{}),nome:d.nome.trim(),matricula:typeof matriculaInternaPessoa==='function'?matriculaInternaPessoa(d.matricula):d.matricula.trim(),regiao:d.regiao,area:d.area,localidade:d.area==='tecnico'?(d.localidade||''):'',ciclo:atual?.ciclo||[0,1,2].map(i=>d[`inicio${i}`]).filter(dataFeriasValida).sort()[0]?.slice(0,4)||f.ciclo,direito:Number(d.direito),vendidos:Number(d.vendidos),status:d.status,obs:d.obs.trim(),periodos:[0,1,2].filter(i=>d[`inicio${i}`]||d[`fim${i}`]||d[`retorno${i}`]).map(i=>({inicio:d[`inicio${i}`],fim:d[`fim${i}`],retorno:d[`retorno${i}`]})).sort((a,b)=>comparar(a.inicio,b.inicio))};};
  const calcularPeriodos=(origem='')=>{
    const ativo=[0,1,2].filter(i=>form.elements[`inicio${i}`].value);
    const disponiveis=Number(form.elements.direito.value)-Number(form.elements.vendidos.value);
    const ajustarUltimo=['direito','vendidos'].includes(origem);
    if(ajustarUltimo&&ativo.length){
      const ultimo=ativo.at(-1),outros=ativo.filter(i=>i!==ultimo).reduce((s,i)=>s+Number(form.elements[`dias${i}`].value||0),0);
      form.elements[`dias${ultimo}`].value=Math.max(0,disponiveis-outros);
    }else if(ajustarUltimo&&!ativo.length)form.elements.dias0.value=disponiveis>0?disponiveis:'';
    for(const i of [0,1,2]){
      const inicio=form.elements[`inicio${i}`],dias=form.elements[`dias${i}`],fim=form.elements[`fim${i}`],retorno=form.elements[`retorno${i}`];
      if(origem===`inicio${i}`&&!inicio.value){dias.value='';retorno.value='';retorno.dispatchEvent(new Event('input'));}
      if(inicio.value&&!dias.value&&origem===`inicio${i}`){
        const usados=ativo.filter(j=>j!==i).reduce((s,j)=>s+Number(form.elements[`dias${j}`].value||0),0);
        dias.value=Math.max(0,disponiveis-usados);
      }
      dias.required=!!inicio.value;
      const quantidade=Number(dias.value);
      fim.value=dataFeriasValida(inicio.value)&&Number.isInteger(quantidade)&&quantidade>=1&&quantidade<=60?somaDias(inicio.value,quantidade-1):'';
      fim.dispatchEvent(new Event('input'));
      m.el.querySelector(`[data-ferias-retorno="${i}"]`).textContent=fim.value?`Retorno previsto: ${fmtData(somaDias(fim.value,1))}${retorno.value?' · Retorno ajustado: '+fmtData(retorno.value):''}`:'';
    }
  };
  const resumo=(evento)=>{calcularPeriodos(evento?.target?.name||'');try{const d=validarFerias(ler()),cs=conflitosFerias(d);m.el.querySelector('[data-ferias-resumo]').textContent=`${d.periodos.reduce((s,p)=>s+diasFerias(p),0)} dias corridos · ${d.vendidos} vendidos · ${d.periodos.map(p=>`retorno ${fmtData(retornoFerias(p))}`).join(' / ')}${cs.length?' · Atenção: coincide com '+[...new Set(cs.map(p=>p.registro.nome))].join(', '):''}`;}catch(e){m.el.querySelector('[data-ferias-resumo]').textContent=e.message;}};
  const trocarArea = () => {
    const tecnico = form.elements.area.value === 'tecnico';
    const campoLocalidade = form.querySelector('[data-ferias-localidade]');
    campoLocalidade.hidden = !tecnico;
    form.elements.localidade.disabled = !tecnico; form.elements.localidade.required = false;
    if (!tecnico) form.elements.localidade.value = '';
    resumo();
  };
  form.elements.area.addEventListener('change',trocarArea);
  form.addEventListener('input',resumo);resumo();
  const salvar=async()=>{
    calcularPeriodos();
    if(botao.disabled||!form.reportValidity())return;botao.disabled=true;
    try{const d=validarFerias(ler());const central=origemDados();if(central&&['nome','matricula','regiao','area','localidade'].some(k=>String(d[k]||'')!==String(central[k]||'')))throw new Error('Use Editar dados cadastrais para alterar a identificação do colaborador. O planejamento digitado foi mantido.');if(E.ferias.some(x=>x.id!==d.id&&x.matricula===d.matricula&&normBusca(x.ciclo)===normBusca(d.ciclo)))throw new Error('Já existe um planejamento para esta matrícula e ciclo. Edite o cadastro existente.');await salvarFerias(d,atual?.versao||0);m.fechar();toast('Planejamento de férias salvo.');}
    catch(e){m.el.querySelector('[data-ferias-erro]').textContent=e.message;botao.disabled=false;}
  };
  botao.addEventListener('click',salvar);form.addEventListener('submit',e=>{e.preventDefault();salvar();});
}
function fimMesFerias(ano, mes) {
  return new Date(Date.UTC(Number(ano),Number(mes),0)).toISOString().slice(0,10);
}
function mapaAnualFerias() {
  const contagem = new Map();
  for(const p of periodosFerias())contagem.set(p.inicio.slice(0,4),(contagem.get(p.inicio.slice(0,4))||0)+1);
  const ano=UIferias.ano || [...contagem].sort((a,b)=>b[1]-a[1])[0]?.[0] || hojeISO().slice(0,4);
  const meses=['Jan','Fev','Mar','Abr','Mai','Jun','Jul','Ago','Set','Out','Nov','Dez'];
  return `<section class="ferias-mapa" aria-label="Mapa anual de ausências"><div class="ferias-mapa-topo"><div><span class="ferias-eyebrow">CALENDÁRIO ANUAL</span><h3>Programação anual</h3><p>Selecione um mês para ver quem estará fora.</p></div><div class="ferias-ano"><button class="btn-icone" data-ferias="ano" data-ano="${ano}" data-passo="-1" aria-label="Ano anterior">${icone('esquerda')}</button><strong>${ano}</strong><button class="btn-icone" data-ferias="ano" data-ano="${ano}" data-passo="1" aria-label="Próximo ano">${icone('direita')}</button></div></div><div class="ferias-meses">${meses.map((nome,i)=>{
    const mes=String(i+1).padStart(2,'0'),inicio=`${ano}-${mes}-01`,fim=fimMesFerias(ano,mes),ps=periodosFerias().filter(p=>p.inicio<=fim&&p.fim>=inicio);
    const pessoas=new Set(ps.map(p=>p.registro.matricula)).size;
    const dias=Number(fim.slice(-2));
    return `<button class="ferias-mes ${UIferias.ano===ano&&UIferias.mes===mes?'selecionado':''}" data-ferias="mes" data-mes="${mes}" data-ano="${ano}" aria-pressed="${UIferias.ano===ano&&UIferias.mes===mes}" aria-label="${nome} de ${ano}: ${pessoas} colaboradores com férias"><span>${nome}</span><strong>${pessoas || '—'}</strong><div class="ferias-dias" aria-hidden="true">${Array.from({length:dias},(_,d)=>{const dia=`${ano}-${mes}-${String(d+1).padStart(2,'0')}`,fora=ps.filter(p=>p.inicio<=dia&&p.fim>=dia);return `<i class="${fora.length?'ocupado':''} ${fora.some(p=>ufFerias(p.registro.regiao) && fora.some(q=>q.registro.matricula!==p.registro.matricula && ufFerias(q.registro.regiao)===ufFerias(p.registro.regiao)))?'coincidente':''}"></i>`;}).join('')}</div><small>${pessoas===1?'pessoa':'pessoas'}</small></button>`;
  }).join('')}</div><p class="ferias-legenda"><span>● Período de férias</span><span>● Conflitos de cobertura</span>As ausências consideram toda a equipe ativa.</p></section>`;
}
