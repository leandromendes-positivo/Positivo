/* Equipamentos do técnico: documento independente das importações de estoque. */
const CAMPOS_EQUIPAMENTOS={
 notebook:[['modelo','Modelo do notebook',120,'Ex.: Positivo Motion'],['armazenamento','Capacidade de armazenamento',60,'Ex.: 256 GB'],['ti','T.I. da máquina',60,'Ex.: 0012912'],['hostname','Hostname da máquina',120,'Ex.: NOME-DO-NOTEBOOK']],
 celular:[['modelo','Modelo do aparelho',120,'Ex.: Positivo Twist'],['serial','Número de série',120,'Informe o número de série']]
};
// Capacidades de armazenamento (SSD), sem repetir a tecnologia no cadastro.
const OPCOES_ARMAZENAMENTO=['32 GB','60 GB','64 GB','120 GB','128 GB','240 GB','250 GB','256 GB','480 GB','500 GB','512 GB','960 GB','1 TB','2 TB','4 TB','8 TB'];
function capacidadeArmazenamentoEquipamento(valor){
 const v=String(valor||'').trim();
 const m=v.match(/^(?:SSD\s+)?(\d+)\s*(GB|TB)(?:\s+SSD)?$/i);
 if(!m)return v;
 const capacidade=m[1]+' '+m[2].toUpperCase();
 return OPCOES_ARMAZENAMENTO.includes(capacidade)?capacidade:v;
}
function seletorArmazenamentoEquipamento(){
 return '<select name="notebook_armazenamento"><option value="">Não informado</option>'+OPCOES_ARMAZENAMENTO.map(v=>'<option value="'+esc(v)+'">'+esc(v)+'</option>').join('')+'</select>';
}
function preencherArmazenamentoEquipamento(select,valor){
 select.querySelectorAll('[data-equip-armazenamento-legado]').forEach(o=>o.remove());
 const v=capacidadeArmazenamentoEquipamento(valor);
 if(v&&![...select.options].some(o=>o.value===v)){
  const o=document.createElement('option');o.value=v;o.textContent=v+' (cadastro anterior)';o.dataset.equipArmazenamentoLegado='';select.appendChild(o);
 }
 select.value=v;
}
function valorCampoEquipamento(d,tipo,campo){
 const v=String(d?.[tipo]?.[campo]||'');
 return tipo==='notebook'&&campo==='armazenamento'?capacidadeArmazenamentoEquipamento(v):v;
}
function validarEquipamentosTecnico(campos){
 const dados={};
 for(const [tipo,lista] of Object.entries(CAMPOS_EQUIPAMENTOS)){
  dados[tipo]={};
  for(const [k,rotulo,max] of lista){
   const v=String(campos[tipo]?.[k]||'').trim();
   if(v.length>max||/[\u0000-\u001f\u007f]/.test(v))throw new Error('Revise '+rotulo+'.');
   dados[tipo][k]=v;
  }
 }
 return dados;
}
// A ficha de Pessoas é a origem do vínculo; não depende de ter peças em estoque.
async function contextoEquipamentos(tid,pessoa=null){
 exigirAdministrador();
 const online=Acesso.modo==='firebase',pessoaId=pessoa?identidadePessoa(pessoa):'';
 const rev=online?(await Armazem.ler('cadastro/controle_pessoas',{servidor:true}))?.revisao||0:0;
 const [cadDoc,pessoas,ferias]=online?await Promise.all([Armazem.ler('cadastro/tecnicos',{servidor:true,preservarHistorico:true}),Armazem.consultar('pessoas',{servidor:true}),Armazem.consultar('ferias',{servidor:true})]):[{t:E.cadastro},E.pessoas||[],E.ferias||[]];
 const cadastro=cadDoc?.t||{},equipe=pessoasDaBase(pessoas,ferias);
 let atual=null;
 if(pessoa){
  atual=equipe.find(q=>identidadePessoa(q)===pessoaId);
  if(!atual)throw new Error('O colaborador não está mais disponível. Reabra a ficha.');
  tid=tecnicoEquipamentosDaPessoa(atual,cadastro,equipe);
 }else{
  if(!/^[A-Z0-9_.-]{1,120}$/.test(tid)||!cadastro[tid])throw new Error('O técnico não está mais disponível no cadastro.');
  const vinculados=equipe.filter(q=>tecnicoEquipamentosDaPessoa(q,cadastro,equipe)===tid);
  if(vinculados.length===1)atual=vinculados[0];
 }
 const id=atual?identidadePessoa(atual):'',pessoal=id?'equipamentos_pessoas/'+id:'',operacional=tid?'equipamentos_tecnicos/'+tid:'';
 const caminhos=[pessoal,operacional].filter(Boolean);
 if(!caminhos.length)throw new Error('Cadastro de equipamentos indisponível. Reabra a ficha do colaborador.');
 const docs=await Promise.all(caminhos.map(path=>Armazem.ler(path,{servidor:true,preservarHistorico:true})));
 const existentes=Object.fromEntries(caminhos.map((path,n)=>[path,docs[n]]));
 // Preserva o documento operacional existente. Um patrimônio pessoal criado antes da primeira
 // importação passa a ser a fonte comum nas duas telas. Nunca mescla registros por semelhança.
 const path=pessoal&&existentes[pessoal]?pessoal:operacional||pessoal;
 const fonte=atual?(atual.origemFerias?'ferias/'+atual.origemFerias:'pessoas/'+id):'';
 if(online&&((await Armazem.ler('cadastro/controle_pessoas',{servidor:true}))?.revisao||0)!==rev)throw new Error('A relação de colaboradores mudou. Tente novamente.');
 return {path,tid,pessoaId:id,pessoa:atual,fonte,rev,cadastroAssinatura:assinaturaRegistroImportacao(cadastro),caminhos,existentes,dados:existentes[path],conflito:!!(pessoal&&operacional&&existentes[pessoal]&&existentes[operacional])};
}
async function salvarEquipamentosTecnico(tid,campos,versao,pessoa=null,esperado=null){
 exigirAdministrador();
 const dados=validarEquipamentosTecnico(campos),ctx=await contextoEquipamentos(tid,pessoa),{path}=ctx;
 if(esperado&&(esperado.path!==path||esperado.pessoaId!==ctx.pessoaId||esperado.tid!==ctx.tid))throw new Error('O vínculo do colaborador mudou. Reabra o cadastro antes de editar.');
 const montar=anterior=>{
  if((anterior?.versao||0)!==versao)throw new Error('Os equipamentos foram alterados em outra sessão. Reabra o cadastro antes de editar.');
  const identidade=path.startsWith('equipamentos_pessoas/')?{pessoaId:ctx.pessoaId,origemFerias:ctx.pessoa?.origemFerias||anterior?.origemFerias||''}:{tid:ctx.tid};
  return {...dados,...identidade,versao:versao+1,atualizadoEm:carimboServidor(),atualizadoPor:identidadeAtual()};
 };
 if(Acesso.modo==='firebase'){
  await Acesso.fs.runTransaction(async tx=>{
   const cad=Acesso.fs.doc('cadastro/tecnicos'),ctrl=Acesso.fs.doc('cadastro/controle_pessoas'),refs=ctx.caminhos.map(path=>Acesso.fs.doc(path)),fonte=ctx.fonte?Acesso.fs.doc(ctx.fonte):null;
   const [cadastro,rev,...snaps]=await Promise.all([tx.get(cad),tx.get(ctrl),...refs.map(ref=>tx.get(ref)),...(fonte?[tx.get(fonte)]:[])]);
   if((rev.data()?.revisao||0)!==ctx.rev||assinaturaRegistroImportacao(decodificarFS(cadastro.data()?.t||{}))!==ctx.cadastroAssinatura)throw new Error('O cadastro mudou. Reabra a ficha.');
   if(fonte){
    const s=snaps[refs.length],d=s?.data();
    if(!d||chavePessoa(d.matricula)!==ctx.pessoaId)throw new Error('O cadastro do colaborador mudou. Reabra a ficha.');
   }
   for(let n=0;n<refs.length;n++){
    const antes=ctx.existentes[ctx.caminhos[n]],agora=snaps[n].data();
    if((antes?.versao||0)!==(agora?.versao||0)||!!antes!==!!agora)throw new Error('Os equipamentos foram alterados em outra sessão. Reabra o cadastro.');
   }
   const n=ctx.caminhos.indexOf(path);tx.set(refs[n],montar(snaps[n].data()||null));
  });
 }else await Armazem.gravar(path,montar(await Armazem.ler(path,{preservarHistorico:true})));
}
function formularioEquipamentosTecnico(){
 return '<section class="cadastro-tecnico-painel" id="tec-painel-equip" role="tabpanel" aria-labelledby="tec-tab-equip" data-tec-painel="equipamentos" hidden><div class="equipamentos-intro"><h3>Equipamentos corporativos</h3><p>Registre os equipamentos sob responsabilidade deste técnico. Os dados não são substituídos por novas planilhas de peças.</p></div><p data-equip-status role="status">Selecione a aba para consultar.</p><button type="button" class="btn pequeno" data-equip-recarregar hidden>Tentar novamente</button><form class="form" data-equip-form hidden>'+Object.entries(CAMPOS_EQUIPAMENTOS).map(([tipo,campos])=>'<fieldset class="equipamento-grupo"><legend>'+(tipo==='notebook'?'Notebook':'Celular')+'</legend><div class="campos-2">'+campos.map(([k,rotulo,max,placeholder])=>'<label class="campo"><span>'+esc(rotulo)+'</span>'+(tipo==='notebook'&&k==='armazenamento'?seletorArmazenamentoEquipamento():'<input type="text" name="'+tipo+'_'+k+'" maxlength="'+max+'" autocomplete="off" placeholder="'+esc(placeholder)+'">')+'</label>').join('')+'</div></fieldset>').join('')+'<p class="nota">Campos não informados podem ficar em branco. Identificadores são armazenados como texto, inclusive zeros à esquerda.</p><p role="alert" data-equip-erro></p></form></section>';
}
function prepararEquipamentosTecnico(m,tid,abaInicial='geral',aoSalvarEquipamentos=null,pessoa=null){
 const form=m.el.querySelector('[data-equip-form]'),status=m.el.querySelector('[data-equip-status]'),retry=m.el.querySelector('[data-equip-recarregar]'),save=m.el.querySelector('[data-equip-salvar]'),geral=m.el.querySelector('[data-salvar]'),abas=[...m.el.querySelectorAll('[data-tec-aba]')];
 let versao=0,carregado=false,carregando=false,salvando=false,ctx=null;
 const carregar=async()=>{
  if(carregando||salvando)return;exigirAdministrador();carregando=true;carregado=false;save.disabled=true;retry.hidden=true;form.hidden=true;status.hidden=false;status.textContent='Consultando equipamentos...';
  try{
   ctx=await contextoEquipamentos(tid,pessoa);const d=ctx.dados;
   if(!m.el.isConnected||!podeAdministrar())return;
   versao=d?.versao||0;
   for(const [tipo,campos] of Object.entries(CAMPOS_EQUIPAMENTOS))for(const [k] of campos){
    const el=form.elements[tipo+'_'+k],v=d?.[tipo]?.[k]||'';
    if(tipo==='notebook'&&k==='armazenamento')preencherArmazenamentoEquipamento(el,v);else el.value=v;
   }
   form.hidden=false;carregado=true;save.disabled=false;
   status.textContent=(d?.atualizadoEm?'Última atualização: '+fmtDataHora(d.atualizadoEm):'Nenhum equipamento cadastrado. Preencha os dados disponíveis.')+(ctx.conflito?' Existe um registro operacional anterior separado; foi preservado sem mesclagem.':'');
   form.querySelector('[data-equip-erro]').textContent='';
  }catch(e){if(m.el.isConnected){status.textContent='Não foi possível consultar os equipamentos. '+(e.message||'Confira a conexão e as permissões.');retry.hidden=false;}}
  finally{carregando=false;}
 };
 const selecionar=aba=>{
  for(const b of abas){const ativo=b.dataset.tecAba===aba;b.setAttribute('aria-selected',String(ativo));b.tabIndex=ativo?0:-1;}
  m.el.querySelectorAll('[data-tec-painel]').forEach(p=>{p.hidden=p.dataset.tecPainel!==aba;});
  if(geral)geral.hidden=aba!=='geral';save.hidden=aba!=='equipamentos';if(aba==='equipamentos'&&!carregado)carregar();
 };
 abas.forEach(b=>{b.addEventListener('click',()=>selecionar(b.dataset.tecAba));b.addEventListener('keydown',e=>{if(['ArrowLeft','ArrowRight','Home','End'].includes(e.key)){e.preventDefault();const outro=e.key==='Home'?abas[0]:e.key==='End'?abas.at(-1):abas[(abas.indexOf(b)+1)%abas.length];selecionar(outro.dataset.tecAba);outro.focus();}});});
 retry.addEventListener('click',carregar);
 const salvar=async()=>{
  if(!carregado||salvando||!form.reportValidity())return;
  const dados=Object.fromEntries(Object.entries(CAMPOS_EQUIPAMENTOS).map(([tipo,campos])=>[tipo,Object.fromEntries(campos.map(([k])=>[k,form.elements[tipo+'_'+k].value]))]));
  const erro=form.querySelector('[data-equip-erro]');erro.textContent='';salvando=true;save.disabled=true;
  try{await salvarEquipamentosTecnico(tid,dados,versao,pessoa,ctx);versao++;leiturasEquipamentosFicha.delete(identidadeAtual().uid+'|'+tid);toast('Equipamentos salvos.');m.fechar();if(UI.pagina==='tecnicos'&&UI.tid===tid)renderizar(true);if(typeof aoSalvarEquipamentos==='function')aoSalvarEquipamentos();}
  catch(e){erro.textContent=e.code==='permission-denied'||e.code==='sem_permissao'?'Não foi possível salvar. Confira as permissões de administrador.':e.message;}
  finally{salvando=false;if(m.el.isConnected)save.disabled=!carregado;}
 };
 save.addEventListener('click',salvar);form.addEventListener('submit',e=>{e.preventDefault();salvar();});
 selecionar(abaInicial==='equipamentos'?'equipamentos':'geral');
}


function modalEquipamentosPessoa(pessoa,aoSalvar){
 exigirAdministrador();
 const m=abrirModal({administrativo:true,titulo:'Cadastro de equipamentos do técnico',subtitulo:pessoa.nome+' · '+pessoa.matricula,largura:'larga',corpo:formularioEquipamentosTecnico(),rodape:'<button class="btn" data-fechar>Cancelar</button><button class="btn prim" data-equip-salvar disabled>Salvar equipamentos</button>'});
 prepararEquipamentosTecnico(m,'pessoa:'+identidadePessoa(pessoa),'equipamentos',aoSalvar,pessoa);
}

// Consulta direta na ficha. Requisições simultâneas compartilham apenas a leitura em andamento.
const leiturasEquipamentosFicha=new Map();
const requisicoesEquipamentosFicha=new WeakMap();
function painelEquipamentosFicha(tid){
 if(!podeAdministrar())return '';
 return '<section class="ficha-equipamentos" aria-label="Cadastro de equipamentos do técnico" data-ficha-equipamentos="'+esc(tid)+'"><header><div><h3>Cadastro de equipamentos do técnico</h3><p>Notebook e celular corporativos sob responsabilidade deste técnico.</p></div><button type="button" class="btn pequeno" data-acao="editar-equipamentos-tecnico" data-tid="'+esc(tid)+'">'+icone('lapis')+' Cadastrar / editar equipamentos</button></header><div class="ficha-equipamentos-dados" data-ficha-equip-dados aria-live="polite" aria-busy="true"><p class="nota">Consultando equipamentos...</p></div></section>';
}
function textoMatchcodeEquipamentos(d,tid,tipo='',campo='',nomePessoa=''){
 const grupos=Object.entries(CAMPOS_EQUIPAMENTOS).filter(([k])=>!tipo||k===tipo);
 if(campo)return tipo&&grupos[0]?.[1].some(([k])=>k===campo)?valorCampoEquipamento(d,tipo,campo):'';
 const blocos=grupos.map(([k,campos])=>{
  const linhas=campos.filter(([f])=>!!valorCampoEquipamento(d,k,f)).map(([f,rotulo])=>rotulo+': '+valorCampoEquipamento(d,k,f));
  return linhas.length?[(k==='notebook'?'NOTEBOOK CORPORATIVO':'CELULAR CORPORATIVO'),...linhas].join('\n'):'';
 }).filter(Boolean);
 return blocos.length?['Técnico: '+(nomePessoa||nomeTecnico(tid)),...blocos].join('\n\n'):'';
}
function resumoEquipamentosFicha(d,tid){
 const grupos=Object.entries(CAMPOS_EQUIPAMENTOS);
 const temGrupo=(tipo,campos)=>campos.some(([k])=>!!valorCampoEquipamento(d,tipo,k));
 const preenchido=grupos.some(([tipo,campos])=>temGrupo(tipo,campos));
 const copiar=(tipo,campo,rotulo,habilitado,classe='btn pequeno')=>'<button type="button" class="'+classe+'" data-equip-copiar="'+esc(tipo)+'" data-equip-campo="'+esc(campo)+'" title="'+esc(rotulo)+'" aria-label="'+esc(rotulo)+'" '+(habilitado?'':'disabled')+'>'+icone('copiar')+(campo?'':' '+esc(rotulo))+'</button>';
 return '<div class="ficha-equipamentos-matchcode"><div><strong>Matchcode de equipamentos</strong><small>Copie os dados cadastrados com um clique.</small></div>'+copiar('','','Copiar todos os equipamentos',preenchido)+'</div><div class="ficha-equipamentos-grade">'+grupos.map(([tipo,campos])=>'<article><div class="ficha-equipamentos-grupo"><h4>'+(tipo==='notebook'?'Notebook corporativo':'Celular corporativo')+'</h4>'+copiar(tipo,'',tipo==='notebook'?'Copiar notebook':'Copiar celular',temGrupo(tipo,campos))+'</div><dl>'+campos.map(([k,rotulo])=>'<div><dt>'+esc(rotulo)+'</dt><dd class="ficha-equipamentos-valor"><span>'+esc(valorCampoEquipamento(d,tipo,k)||'Não informado')+'</span>'+copiar(tipo,k,'Copiar '+rotulo,!!valorCampoEquipamento(d,tipo,k),'btn-icone equip-copiar-campo')+'</dd></div>').join('')+'</dl></article>').join('')+'</div><p class="nota ficha-equipamentos-nota">'+(preenchido?(d?.atualizadoEm?'Última atualização: '+esc(fmtDataHora(d.atualizadoEm)):'Dados cadastrados.'):'Nenhum equipamento cadastrado. Utilize Cadastrar / editar equipamentos para preencher os dados.')+'</p>';
}
async function prepararFichaEquipamentos(tid,forcar=false,raiz=document,pessoa=null){
 if(!podeAdministrar())return;
 const painel=raiz.querySelector('[data-ficha-equipamentos]');
 if(!painel||painel.dataset.fichaEquipamentos!==tid)return;
 const alvo=painel.querySelector('[data-ficha-equip-dados]'),uid=identidadeAtual().uid,chave=uid+'|'+tid;
 const requisicao={};requisicoesEquipamentosFicha.set(alvo,requisicao);alvo.onclick=null;
 if(forcar){alvo.setAttribute('aria-busy','true');alvo.innerHTML='<p class="nota">Consultando equipamentos...</p>';}
 let leitura=leiturasEquipamentosFicha.get(chave);
 if(!leitura||forcar){
  leitura=contextoEquipamentos(tid,pessoa);
  leiturasEquipamentosFicha.set(chave,leitura);
  const limpar=()=>{if(leiturasEquipamentosFicha.get(chave)===leitura)leiturasEquipamentosFicha.delete(chave);};
  leitura.then(limpar,limpar);
 }
 const vigente=()=>requisicoesEquipamentosFicha.get(alvo)===requisicao&&painel.isConnected&&podeAdministrar()&&identidadeAtual().uid===uid&&painel.dataset.fichaEquipamentos===tid;
 try{
  const ctx=await leitura,dados=ctx.dados;
  if(vigente()){
   alvo.innerHTML=(ctx.conflito?'<p class="nota">Há também um registro operacional anterior, preservado separadamente para conferência. Nenhum dado foi mesclado.</p>':'')+resumoEquipamentosFicha(dados,tid);
   alvo.onclick=e=>{
    const b=e.target.closest('[data-equip-copiar]');if(!b||b.disabled||!vigente())return;
    const txt=textoMatchcodeEquipamentos(dados,tid,b.dataset.equipCopiar,b.dataset.equipCampo,ctx.pessoa?.nome||'');
    if(txt)void copiarTexto(txt);
   };
  }
 }catch(e){
  if(vigente())alvo.innerHTML='<p role="alert" class="nota">Não foi possível consultar os equipamentos. Verifique a conexão e as permissões.</p><button type="button" class="btn pequeno" data-acao="recarregar-equipamentos-tecnico" data-tid="'+esc(tid)+'">Tentar novamente</button>';
 }finally{if(vigente())alvo.setAttribute('aria-busy','false');}
}
