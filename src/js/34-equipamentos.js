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
async function salvarEquipamentosTecnico(tid,campos,versao){
 exigirAdministrador();
 if(!/^[A-Z0-9_.-]{1,120}$/.test(tid)||!E.cadastro[tid])throw new Error('O técnico não está mais disponível no cadastro.');
 const dados=validarEquipamentosTecnico(campos),path='equipamentos_tecnicos/'+tid;
 const montar=anterior=>{
  if((anterior?.versao||0)!==versao)throw new Error('Os equipamentos foram alterados em outra sessão. Reabra o cadastro antes de editar.');
  return {...dados,tid,versao:versao+1,atualizadoEm:carimboServidor(),atualizadoPor:identidadeAtual()};
 };
 if(Acesso.modo==='firebase'){
  await Acesso.fs.runTransaction(async tx=>{
   const ref=Acesso.fs.doc(path),[snap,cadastro]=await Promise.all([tx.get(ref),tx.get(Acesso.fs.doc('cadastro/tecnicos'))]);
   if(!cadastro.data()?.t?.[tid])throw new Error('O cadastro do técnico não está mais disponível.');
   tx.set(ref,montar(snap.exists?snap.data():null));
  });
 }else{
  await Armazem.gravar(path,montar(await Armazem.ler(path)));
 }
}
function formularioEquipamentosTecnico(){
 return '<section class="cadastro-tecnico-painel" id="tec-painel-equip" role="tabpanel" aria-labelledby="tec-tab-equip" data-tec-painel="equipamentos" hidden><div class="equipamentos-intro"><h3>Equipamentos corporativos</h3><p>Registre os equipamentos sob responsabilidade deste técnico. Os dados não são substituídos por novas planilhas de peças.</p></div><p data-equip-status role="status">Selecione a aba para consultar.</p><button type="button" class="btn pequeno" data-equip-recarregar hidden>Tentar novamente</button><form class="form" data-equip-form hidden>'+Object.entries(CAMPOS_EQUIPAMENTOS).map(([tipo,campos])=>'<fieldset class="equipamento-grupo"><legend>'+(tipo==='notebook'?'Notebook':'Celular')+'</legend><div class="campos-2">'+campos.map(([k,rotulo,max,placeholder])=>'<label class="campo"><span>'+esc(rotulo)+'</span>'+(tipo==='notebook'&&k==='armazenamento'?seletorArmazenamentoEquipamento():'<input type="text" name="'+tipo+'_'+k+'" maxlength="'+max+'" autocomplete="off" placeholder="'+esc(placeholder)+'">')+'</label>').join('')+'</div></fieldset>').join('')+'<p class="nota">Campos não informados podem ficar em branco. Identificadores são armazenados como texto, inclusive zeros à esquerda.</p><p role="alert" data-equip-erro></p></form></section>';
}
function prepararEquipamentosTecnico(m,tid,abaInicial='geral',aoSalvarEquipamentos=null){
 const form=m.el.querySelector('[data-equip-form]'),status=m.el.querySelector('[data-equip-status]'),retry=m.el.querySelector('[data-equip-recarregar]'),save=m.el.querySelector('[data-equip-salvar]'),geral=m.el.querySelector('[data-salvar]'),abas=[...m.el.querySelectorAll('[data-tec-aba]')];
 let versao=0,carregado=false,carregando=false,salvando=false;
 const carregar=async()=>{
  if(carregando||salvando)return;exigirAdministrador();carregando=true;carregado=false;save.disabled=true;retry.hidden=true;form.hidden=true;status.hidden=false;status.textContent='Consultando equipamentos...';
  try{
   const d=await Armazem.ler('equipamentos_tecnicos/'+tid,{servidor:true});
   if(!m.el.isConnected||!podeAdministrar())return;
   versao=d?.versao||0;
   for(const [tipo,campos] of Object.entries(CAMPOS_EQUIPAMENTOS))for(const [k] of campos){
    const el=form.elements[tipo+'_'+k],v=d?.[tipo]?.[k]||'';
    if(tipo==='notebook'&&k==='armazenamento')preencherArmazenamentoEquipamento(el,v);else el.value=v;
   }
   form.hidden=false;carregado=true;save.disabled=false;
   status.textContent=d?.atualizadoEm?'Última atualização: '+fmtDataHora(d.atualizadoEm):'Nenhum equipamento cadastrado. Preencha os dados disponíveis.';
   form.querySelector('[data-equip-erro]').textContent='';
  }catch(e){if(m.el.isConnected){status.textContent='Não foi possível consultar os equipamentos. Confira a conexão e as permissões.';retry.hidden=false;}}
  finally{carregando=false;}
 };
 const selecionar=aba=>{
  for(const b of abas){const ativo=b.dataset.tecAba===aba;b.setAttribute('aria-selected',String(ativo));b.tabIndex=ativo?0:-1;}
  m.el.querySelectorAll('[data-tec-painel]').forEach(p=>{p.hidden=p.dataset.tecPainel!==aba;});
  geral.hidden=aba!=='geral';save.hidden=aba!=='equipamentos';if(aba==='equipamentos'&&!carregado)carregar();
 };
 abas.forEach(b=>{b.addEventListener('click',()=>selecionar(b.dataset.tecAba));b.addEventListener('keydown',e=>{if(['ArrowLeft','ArrowRight','Home','End'].includes(e.key)){e.preventDefault();const outro=e.key==='Home'?abas[0]:e.key==='End'?abas.at(-1):abas[(abas.indexOf(b)+1)%abas.length];selecionar(outro.dataset.tecAba);outro.focus();}});});
 retry.addEventListener('click',carregar);
 const salvar=async()=>{
  if(!carregado||salvando||!form.reportValidity())return;
  const dados=Object.fromEntries(Object.entries(CAMPOS_EQUIPAMENTOS).map(([tipo,campos])=>[tipo,Object.fromEntries(campos.map(([k])=>[k,form.elements[tipo+'_'+k].value]))]));
  const erro=form.querySelector('[data-equip-erro]');erro.textContent='';salvando=true;save.disabled=true;
  try{await salvarEquipamentosTecnico(tid,dados,versao);versao++;leiturasEquipamentosFicha.delete(identidadeAtual().uid+'|'+tid);toast('Equipamentos salvos.');m.fechar();if(UI.pagina==='tecnicos'&&UI.tid===tid)renderizar(true);if(typeof aoSalvarEquipamentos==='function')aoSalvarEquipamentos();}
  catch(e){erro.textContent=e.code==='permission-denied'||e.code==='sem_permissao'?'Não foi possível salvar. Confira as permissões de administrador.':e.message;}
  finally{salvando=false;if(m.el.isConnected)save.disabled=!carregado;}
 };
 save.addEventListener('click',salvar);form.addEventListener('submit',e=>{e.preventDefault();salvar();});
 selecionar(abaInicial==='equipamentos'?'equipamentos':'geral');
}


// Consulta direta na ficha. Requisições simultâneas compartilham apenas a leitura em andamento.
const leiturasEquipamentosFicha=new Map();
const requisicoesEquipamentosFicha=new WeakMap();
function painelEquipamentosFicha(tid){
 if(!podeAdministrar())return '';
 return '<section class="ficha-equipamentos" aria-label="Cadastro de equipamentos do técnico" data-ficha-equipamentos="'+esc(tid)+'"><header><div><h3>Cadastro de equipamentos do técnico</h3><p>Notebook e celular corporativos sob responsabilidade deste técnico.</p></div><button type="button" class="btn pequeno" data-acao="editar-equipamentos-tecnico" data-tid="'+esc(tid)+'">'+icone('lapis')+' Cadastrar / editar equipamentos</button></header><div class="ficha-equipamentos-dados" data-ficha-equip-dados aria-live="polite" aria-busy="true"><p class="nota">Consultando equipamentos...</p></div></section>';
}
function textoMatchcodeEquipamentos(d,tid,tipo='',campo=''){
 const grupos=Object.entries(CAMPOS_EQUIPAMENTOS).filter(([k])=>!tipo||k===tipo);
 if(campo)return tipo&&grupos[0]?.[1].some(([k])=>k===campo)?valorCampoEquipamento(d,tipo,campo):'';
 const blocos=grupos.map(([k,campos])=>{
  const linhas=campos.filter(([f])=>!!valorCampoEquipamento(d,k,f)).map(([f,rotulo])=>rotulo+': '+valorCampoEquipamento(d,k,f));
  return linhas.length?[(k==='notebook'?'NOTEBOOK CORPORATIVO':'CELULAR CORPORATIVO'),...linhas].join('\n'):'';
 }).filter(Boolean);
 return blocos.length?['Técnico: '+nomeTecnico(tid),...blocos].join('\n\n'):'';
}
function resumoEquipamentosFicha(d,tid){
 const grupos=Object.entries(CAMPOS_EQUIPAMENTOS);
 const temGrupo=(tipo,campos)=>campos.some(([k])=>!!valorCampoEquipamento(d,tipo,k));
 const preenchido=grupos.some(([tipo,campos])=>temGrupo(tipo,campos));
 const copiar=(tipo,campo,rotulo,habilitado,classe='btn pequeno')=>'<button type="button" class="'+classe+'" data-equip-copiar="'+esc(tipo)+'" data-equip-campo="'+esc(campo)+'" title="'+esc(rotulo)+'" aria-label="'+esc(rotulo)+'" '+(habilitado?'':'disabled')+'>'+icone('copiar')+(campo?'':' '+esc(rotulo))+'</button>';
 return '<div class="ficha-equipamentos-matchcode"><div><strong>Matchcode de equipamentos</strong><small>Copie os dados cadastrados com um clique.</small></div>'+copiar('','','Copiar todos os equipamentos',preenchido)+'</div><div class="ficha-equipamentos-grade">'+grupos.map(([tipo,campos])=>'<article><div class="ficha-equipamentos-grupo"><h4>'+(tipo==='notebook'?'Notebook corporativo':'Celular corporativo')+'</h4>'+copiar(tipo,'',tipo==='notebook'?'Copiar notebook':'Copiar celular',temGrupo(tipo,campos))+'</div><dl>'+campos.map(([k,rotulo])=>'<div><dt>'+esc(rotulo)+'</dt><dd class="ficha-equipamentos-valor"><span>'+esc(valorCampoEquipamento(d,tipo,k)||'Não informado')+'</span>'+copiar(tipo,k,'Copiar '+rotulo,!!valorCampoEquipamento(d,tipo,k),'btn-icone equip-copiar-campo')+'</dd></div>').join('')+'</dl></article>').join('')+'</div><p class="nota ficha-equipamentos-nota">'+(preenchido?(d?.atualizadoEm?'Última atualização: '+esc(fmtDataHora(d.atualizadoEm)):'Dados cadastrados.'):'Nenhum equipamento cadastrado. Utilize Cadastrar / editar equipamentos para preencher os dados.')+'</p>';
}
async function prepararFichaEquipamentos(tid,forcar=false,raiz=document){
 if(!podeAdministrar())return;
 const painel=raiz.querySelector('[data-ficha-equipamentos]');
 if(!painel||painel.dataset.fichaEquipamentos!==tid)return;
 const alvo=painel.querySelector('[data-ficha-equip-dados]'),uid=identidadeAtual().uid,chave=uid+'|'+tid;
 const requisicao={};requisicoesEquipamentosFicha.set(alvo,requisicao);alvo.onclick=null;
 if(forcar){alvo.setAttribute('aria-busy','true');alvo.innerHTML='<p class="nota">Consultando equipamentos...</p>';}
 let leitura=leiturasEquipamentosFicha.get(chave);
 if(!leitura||forcar){
  leitura=Armazem.ler('equipamentos_tecnicos/'+tid,{servidor:true});
  leiturasEquipamentosFicha.set(chave,leitura);
  const limpar=()=>{if(leiturasEquipamentosFicha.get(chave)===leitura)leiturasEquipamentosFicha.delete(chave);};
  leitura.then(limpar,limpar);
 }
 const vigente=()=>requisicoesEquipamentosFicha.get(alvo)===requisicao&&painel.isConnected&&podeAdministrar()&&identidadeAtual().uid===uid&&painel.dataset.fichaEquipamentos===tid;
 try{
  const dados=await leitura;
  if(vigente()){
   alvo.innerHTML=resumoEquipamentosFicha(dados,tid);
   alvo.onclick=e=>{
    const b=e.target.closest('[data-equip-copiar]');if(!b||b.disabled||!vigente())return;
    const txt=textoMatchcodeEquipamentos(dados,tid,b.dataset.equipCopiar,b.dataset.equipCampo);
    if(txt)void copiarTexto(txt);
   };
  }
 }catch(e){
  if(vigente())alvo.innerHTML='<p role="alert" class="nota">Não foi possível consultar os equipamentos. Verifique a conexão e as permissões.</p><button type="button" class="btn pequeno" data-acao="recarregar-equipamentos-tecnico" data-tid="'+esc(tid)+'">Tentar novamente</button>';
 }finally{if(vigente())alvo.setAttribute('aria-busy','false');}
}
