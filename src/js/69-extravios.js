/* Extravio é um registro administrativo independente da foto das planilhas. */
const UIextravio={busca:'',situacao:'ativos',desconto:'',regiao:'',pagina:1};
function referenciaExtravio(i,tipo=i.tipo){
 const ref=tipo==='novas'?String(i.tipoEnvio||'SEM TIPO'):String(i.k||'').replace(/^rmdf-/,'');
 return JSON.stringify([tipo,i.regiao,i.tid,i.mat,ref,i.episodio||'legado:'+String(i.desde||'')]);
}
function extravioAtual(i,tipo=i.tipo){
 if(!podeAdministrar())return null;
 const ref=referenciaExtravio(i,tipo);
 return (E.extravios||[]).find(p=>p.referencia===ref)||null;
}
function saldoExtravioAtivo(i,tipo=i.tipo){
 const p=extravioAtual(i,tipo);
 return p?.ativo?Math.min(i.qtd,Math.max(0,p.qtd-(i.perdaBaixada||0))):0;
}
function moedaExtravio(centavos){return new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL'}).format((centavos||0)/100);}
function valorExtravioCentavos(v){
 const s=String(v??'').trim().replace(',','.');
 if(!/^\d{1,8}(?:\.\d{1,2})?$/.test(s))throw new Error('Informe um valor unitário válido em reais, com até duas casas decimais.');
 const n=Math.round(Number(s)*100);
 if(!Number.isSafeInteger(n)||n<=0)throw new Error('O valor unitário deve ser maior que zero.');
 return n;
}
async function carregarExtravios(){
 E.extravios=[];E.extraviosErro='';
 if(!podeAdministrar())return;
 const uid=identidadeAtual().uid;
 try{const docs=await Armazem.consultar('extravios',{servidor:true});if(podeAdministrar()&&identidadeAtual().uid===uid)E.extravios=docs;}
 catch(e){if(podeAdministrar()&&identidadeAtual().uid===uid)E.extraviosErro='Não foi possível consultar os extravios. Confira sua conexão e as permissões.';}
}
function assinarExtravios(){
 if(!podeAdministrar())return;
 let vigente=true;const uid=identidadeAtual().uid;
 const parar=Armazem.ouvirColecao('extravios',docs=>{
  if(!vigente||!podeAdministrar()||identidadeAtual().uid!==uid)return;
  E.extravios=docs;E.extraviosErro='';mudou();
 });
 E.ouvintes.push(()=>{vigente=false;parar();});
}
function limparExtravios(){E.extravios=[];E.extraviosErro='';Object.assign(UIextravio,{busca:'',situacao:'ativos',desconto:'',regiao:'',pagina:1});}
function estoqueExtravios(){
 return [['usadas',E.usadas],['rmdf',E.rmdf],['novas',E.novas]].flatMap(([tipo,lista])=>(lista||[]).map(i=>({...i,tipo})));
}
function rotuloExtravio(p){
 if(!p.ativo)return 'Cancelado / encontrado';
 return p.desconto==='sim'?'Desconto realizado':'Desconto pendente';
}
function checkboxExtravio(i,tipo=i.tipo){
 if(!podeAdministrar())return '';
 const p=extravioAtual(i,tipo),ativo=p?.ativo;
 return '<label class="extravio-checkbox"><input type="checkbox" data-mudar="extravio-marcar" data-ref="'+esc(referenciaExtravio(i,tipo))+'" '+(ativo?'checked':'')+' aria-label="Marcar peça como perdida"><span>'+(ativo?'Perdida ('+p.qtd+')':'Perdida')+'</span></label>'+(ativo?'<small class="sub-celula">'+esc(rotuloExtravio(p))+' · '+esc(moedaExtravio(p.valorCentavos*p.qtd))+'</small><button class="btn pequeno" data-acao="extravio-editar" data-id="'+esc(p.id)+'">Editar extravio</button>':'');
}
function fonteExtravio(p){
 const i=estoqueExtravios().find(i=>referenciaExtravio(i)===p.referencia);
 if(!i)return 'Não consta na foto atual';
 const saldo=saldoExtravioAtivo(i);
 return saldo>0?'Consta no relatório · '+saldo+' registrada(s) como perdida(s)':'Consta no relatório · perda já baixada ou cancelada';
}
function extraviosFiltrados(){
 const f=UIextravio;
 return (E.extravios||[]).filter(p=>(!f.situacao||(f.situacao==='ativos')===p.ativo)&&(!f.desconto||p.desconto===f.desconto)&&(!f.regiao||f.regiao===p.regiao)&&(!f.busca||normBusca([p.nome,p.tid,p.mat,p.descricao,p.nf,p.remessa,p.chamado].join(' ')).includes(normBusca(f.busca)))).sort((a,b)=>comparar(b.em,a.em)||comparar(a.nome,b.nome));
}
function renderExtravios(){
 exigirAdministrador();
 const f=UIextravio,lista=extraviosFiltrados(),ativos=lista.filter(p=>p.ativo);
 const qtd=somar(ativos,p=>p.qtd),total=somar(ativos,p=>p.valorCentavos*p.qtd),descontado=somar(ativos.filter(p=>p.desconto==='sim'),p=>p.valorCentavos*p.qtd);
 const select=(campo,rotulo,opts)=>'<label class="campo"><span>'+rotulo+'</span><select data-extravio-filtro="'+campo+'">'+opts.map(([v,t])=>'<option value="'+esc(v)+'" '+(f[campo]===v?'selected':'')+'>'+esc(t)+'</option>').join('')+'</select></label>';
 f.pagina=Math.min(f.pagina,Math.max(1,Math.ceil(lista.length/50)));
 return '<section class="extravio-area"><header class="colaboradores-intro"><div><span class="sobretitulo">CONTROLE PATRIMONIAL</span><h2>Peças perdidas</h2><p>Registro independente do estoque: acompanhe os valores, descontos e o histórico sem perder informações em novos uploads.</p></div><button class="btn" data-acao="ir" data-pagina="inventario">Localizar peças no inventário</button></header>'+
 (E.extraviosErro?'<p role="alert" class="ferias-conflito">'+esc(E.extraviosErro)+' <button class="btn pequeno" data-acao="extravio-recarregar">Tentar novamente</button></p>':'')+
 '<div class="ferias-filtros"><label class="campo"><span>Busca</span><input type="search" data-extravio-busca value="'+esc(f.busca)+'" placeholder="Técnico, código, chamado ou remessa"></label>'+select('regiao','Centro de Custo',[['','Todos'],...['PR','SC','RS'].map(r=>[r,r])])+select('situacao','Situação',[['ativos','Perdas ativas'],['cancelados','Cancelados / encontrados'],['','Todos']])+select('desconto','Desconto',[['','Todos'],['nao','Não descontado'],['sim','Descontado']])+'</div><div data-extravio-resultados>'+tabelaExtravios(lista,qtd,total,descontado)+'</div></section>';
}
function tabelaExtravios(lista=extraviosFiltrados(),qtd=somar(lista.filter(p=>p.ativo),p=>p.qtd),total=somar(lista.filter(p=>p.ativo),p=>p.valorCentavos*p.qtd),descontado=somar(lista.filter(p=>p.ativo&&p.desconto==='sim'),p=>p.valorCentavos*p.qtd)){
 const f=UIextravio;f.pagina=Math.min(f.pagina,Math.max(1,Math.ceil(lista.length/50)));
 return '<dl class="consulta-metricas"><div><dt>Peças perdidas</dt><dd>'+fmtNum(qtd)+'</dd></div><div><dt>Valor total</dt><dd>'+moedaExtravio(total)+'</dd></div><div><dt>Descontado</dt><dd>'+moedaExtravio(descontado)+'</dd></div><div><dt>Pendente de desconto</dt><dd>'+moedaExtravio(total-descontado)+'</dd></div></dl><div class="consulta-resultados-topo"><span class="nota">'+lista.length+' registros · o upload nunca exclui um extravio</span><button class="btn" data-acao="extravio-exportar" '+(!lista.length?'disabled':'')+'>Exportar Excel</button></div><div class="tabela-rolagem"><table class="tabela"><thead><tr><th>Técnico / Centro de Custo</th><th>Material / referência</th><th>Qtd.</th><th>Valor unitário</th><th>Total</th><th>Desconto</th><th>Fonte atual</th><th>Ações</th></tr></thead><tbody>'+
 (lista.slice((f.pagina-1)*50,f.pagina*50).map(p=>'<tr><td><strong>'+esc(p.nome)+'</strong><small class="sub-celula">'+esc(p.regiao)+'</small></td><td><strong class="mono">'+esc(p.mat)+'</strong><small class="sub-celula">'+esc(p.descricao)+' · '+esc(rotuloTipoPeca(p.tipo))+'</small><small class="sub-celula">'+esc([p.chamado,p.nf,p.remessa].filter(Boolean).join(' · '))+'</small></td><td>'+fmtNum(p.qtd)+'</td><td>'+moedaExtravio(p.valorCentavos)+'</td><td>'+moedaExtravio(p.valorCentavos*p.qtd)+'</td><td>'+pill(p.ativo?(p.desconto==='sim'?'ok':'alerta'):'neutro',rotuloExtravio(p))+'<small class="sub-celula">'+esc(fmtDataHora(p.em))+'</small></td><td>'+esc(fonteExtravio(p))+'</td><td><button class="btn pequeno" data-acao="extravio-editar" data-id="'+esc(p.id)+'">Editar / ver histórico</button></td></tr>').join('')||'<tr><td colspan="8">Nenhum extravio neste filtro.</td></tr>')+'</tbody></table></div>'+paginacao(lista.length,f.pagina,50,'extravio')+'<p class="nota">O valor total é o valor unitário multiplicado pela quantidade perdida. Marcar como descontado registra a informação; não executa desconto em folha. As quantidades da planilha de origem continuam disponíveis para conferência.</p>';
}
function prepararExtravios(){
 const raiz=document.querySelector('.extravio-area');if(!raiz)return;
 const atualizar=()=>{raiz.querySelector('[data-extravio-resultados]').innerHTML=tabelaExtravios();};
 raiz.querySelector('[data-extravio-busca]')?.addEventListener('input',e=>{UIextravio.busca=e.target.value;UIextravio.pagina=1;atualizar();});
 raiz.querySelectorAll('[data-extravio-filtro]').forEach(el=>el.addEventListener('change',()=>{UIextravio[el.dataset.extravioFiltro]=el.value;UIextravio.pagina=1;atualizar();}));
}
async function idExtravio(ref){
 const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(ref));
 return Array.from(new Uint8Array(bytes),n=>n.toString(16).padStart(2,'0')).join('');
}
async function salvarExtravio(p,d,versao){
 exigirAdministrador();
 const id=await idExtravio(p.referencia),caminho='extravios/'+id;
 const criar=anterior=>{
  if((anterior?.versao||0)!==versao)throw new Error('Este extravio mudou em outra sessão. Reabra o registro antes de salvar.');
  if(anterior&&anterior.referencia!==p.referencia)throw new Error('Referência divergente.');
  return {...p,...d,id,versao:versao+1,evento:crypto.randomUUID(),por:identidadeAtual(),em:carimboServidor()};
 };
 if(Acesso.modo==='firebase'){
  await Acesso.fs.runTransaction(async tx=>{
   const ref=Acesso.fs.doc(caminho),s=await tx.get(ref),registro=criar(s.exists?s.data():null);
   tx.set(ref,registro);tx.set(Acesso.fs.doc('historico_extravios/'+registro.evento),registro);
  });
 }else{
  const registro=criar(await Armazem.ler(caminho));await Armazem.gravar(caminho,registro);await Armazem.gravar('historico_extravios/'+registro.evento,registro);
 }
 await carregarExtravios();mudou();
}
async function modalExtravio(i,registro){
 exigirAdministrador();
 if(E.extraviosErro){await carregarExtravios();if(!podeAdministrar())return;if(E.extraviosErro)throw new Error(E.extraviosErro);}
 const atual=registro||(i?extravioAtual(i):null);
 if(!i&&!atual)return;
 const base=atual?Object.fromEntries(['referencia','tipo','tid','regiao','mat','nome','descricao','qtdOrigem','nf','remessa','chamado','desde','episodio'].map(k=>[k,atual[k]])):{
  referencia:referenciaExtravio(i),tipo:i.tipo,tid:i.tid,regiao:i.regiao,mat:i.mat,nome:nomeTecnico(i.tid),descricao:E.catalogo[i.mat]||'',qtdOrigem:i.qtd,
  nf:i.nf||'',remessa:i.remessa||'',chamado:i.chamado||'',desde:i.desde||'',episodio:i.episodio||''
 };
 const m=abrirModal({administrativo:true,titulo:'Registro de peça perdida',subtitulo:base.nome+' · '+base.regiao+' · '+rotuloTipoPeca(base.tipo),largura:'larga',corpo:
  '<p><strong>'+esc(base.mat)+'</strong> · '+esc(base.descricao)+'</p><form class="form" data-extravio-form><label class="check-inline"><input type="checkbox" name="ativo" '+(!atual||atual.ativo?'checked':'')+'> Marcar como perdida</label><fieldset class="extravio-campos" data-extravio-campos><legend>Informações do extravio</legend><div class="ferias-campos"><label class="campo"><span>Quantidade perdida</span><input type="number" name="qtd" min="1" max="'+base.qtdOrigem+'" step="1" value="'+(atual?.qtd||1)+'"></label><label class="campo"><span>Valor unitário (R$)</span><input name="valor" inputmode="decimal" placeholder="0,00" value="'+(atual?(atual.valorCentavos/100).toFixed(2).replace('.',','):'')+'"></label><label class="campo"><span>Desconto realizado?</span><select name="desconto"><option value="">Selecione</option><option value="nao" '+(atual?.desconto==='nao'?'selected':'')+'>Não descontado</option><option value="sim" '+(atual?.desconto==='sim'?'selected':'')+'>Descontado</option></select></label></div><p class="extravio-total" data-extravio-total aria-live="polite"></p></fieldset><label class="campo"><span>Observação / justificativa</span><textarea name="observacao" maxlength="500" rows="3">'+esc(atual?.observacao||'')+'</textarea></label><p class="nota">O registro e as revisões ficam guardados mesmo se a peça deixar de aparecer nas próximas planilhas. Para peças novas, o estoque é agregado por material e tipo de envio; uma saída não confirma o destino físico. Desmarcar uma perda existente cancela o registro, sem apagar o histórico.</p><p role="alert" data-extravio-erro></p></form><div data-extravio-historico></div>',
  rodape:'<button class="btn" data-fechar>Cancelar</button><button class="btn prim" data-extravio-salvar>Salvar extravio</button>'});
 const form=m.el.querySelector('form'),campos=form.querySelector('[data-extravio-campos]'),btn=m.el.querySelector('[data-extravio-salvar]');
 const atualizar=()=>{
  const on=form.elements.ativo.checked;campos.hidden=!on;
  campos.querySelectorAll('input,select').forEach(e=>{e.required=on;e.disabled=!on;});
  let total='';try{total='Valor total: '+moedaExtravio(valorExtravioCentavos(form.elements.valor.value)*Number(form.elements.qtd.value));}catch{}
  form.querySelector('[data-extravio-total]').textContent=total;
  btn.disabled=!atual&&!on;
 };
 atualizar();form.addEventListener('input',atualizar);form.addEventListener('change',atualizar);
 if(atual)Armazem.consultar('historico_extravios',{onde:[['id','==',atual.id]],servidor:true}).then(docs=>{
  if(!m.el.isConnected||!podeAdministrar())return;
  m.el.querySelector('[data-extravio-historico]').innerHTML='<details><summary>Histórico de alterações ('+docs.length+')</summary><ol>'+docs.sort((a,b)=>b.versao-a.versao).map(d=>'<li>'+esc(fmtDataHora(d.em))+' · '+esc(rotuloExtravio(d))+' · '+fmtNum(d.qtd)+' un. · '+esc(moedaExtravio(d.valorCentavos*d.qtd))+' · '+esc(d.por?.email||'')+(d.observacao?'<br>'+esc(d.observacao):'')+'</li>').join('')+'</ol></details>';
 }).catch(()=>{if(m.el.isConnected)m.el.querySelector('[data-extravio-historico]').textContent='Histórico indisponível no momento.';});
 const salvar=async()=>{
  if(btn.disabled||!form.reportValidity())return;btn.disabled=true;
  try{
   const ativo=form.elements.ativo.checked,qtd=ativo?Number(form.elements.qtd.value):atual.qtd,valorCentavos=ativo?valorExtravioCentavos(form.elements.valor.value):atual.valorCentavos,desconto=ativo?form.elements.desconto.value:atual.desconto;
   if(!Number.isSafeInteger(qtd)||qtd<1||qtd>base.qtdOrigem||!['sim','nao'].includes(desconto))throw new Error('Revise quantidade, valor e situação do desconto.');
   const observacao=form.elements.observacao.value.trim();
   if(!ativo&&!observacao)throw new Error('Informe a justificativa para cancelar a perda.');
   await salvarExtravio(base,{ativo,qtd,valorCentavos,desconto,observacao},atual?.versao||0);m.fechar();toast(ativo?'Extravio salvo no histórico.':'Extravio cancelado, histórico preservado.');renderizar(true);
  }catch(e){m.el.querySelector('[data-extravio-erro]').textContent=e.message;btn.disabled=false;}
 };
 btn.addEventListener('click',salvar);form.addEventListener('submit',e=>{e.preventDefault();salvar();});
}
async function selecionarExtravio(el){
 exigirAdministrador();
 const i=estoqueExtravios().find(p=>referenciaExtravio(p)===el.dataset.ref);
 if(!i){renderizar(true);throw new Error('A peça não consta mais no estoque atual. Atualize a lista.');}
 const p=extravioAtual(i);el.checked=!!p?.ativo;
 await modalExtravio(i,p);
}
async function editarExtravio(id){
 exigirAdministrador();const p=(E.extravios||[]).find(p=>p.id===id);if(!p)throw new Error('Extravio não encontrado.');
 await modalExtravio(null,p);
}
async function exportarExtravios(){
 exigirAdministrador();const colunas=['Técnico','Centro de Custo','Tipo','Código','Descrição','Chamado','NF','Remessa','Quantidade','Valor unitário (R$)','Total (R$)','Desconto','Situação','Atualizado em','Responsável pelo registro','Observação','Fonte atual'].map((titulo,n)=>({titulo,largura:[0,4,15].includes(n)?36:22,tipo:[8,9,10].includes(n)?'numero':'texto'}));
 await exportarExcel('pecas-perdidas-'+hojeISO()+'.xlsx',[{nome:'Extravios',colunas,linhas:extraviosFiltrados().map(p=>[p.nome,p.regiao,rotuloTipoPeca(p.tipo),p.mat,p.descricao,p.chamado,p.nf,p.remessa,p.qtd,p.valorCentavos/100,p.valorCentavos*p.qtd/100,p.desconto==='sim'?'Sim':'Não',rotuloExtravio(p),p.em,p.por?.email||'',p.observacao,fonteExtravio(p)])}]);
}
