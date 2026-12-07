/* Conferência documental independente dos saldos: observação e decisão imutáveis. */
const UIConferencias={docs:[],decisoes:[],busca:'',status:'pendentes',carregando:false,erro:'',chave:'',pagina:1};
function limparConferenciasRigorosas(){Object.assign(UIConferencias,{docs:[],decisoes:[],busca:'',status:'pendentes',carregando:false,erro:'',chave:'',pagina:1});}
async function carregarConferenciasRigorosas(forcar=false){
 if(!podeAdministrar())return;
 const uid=identidadeAtual().uid,chave=uid+'|'+(E.indice.versao||0);
 if(UIConferencias.carregando||!forcar&&UIConferencias.chave===chave)return;
 UIConferencias.carregando=true;UIConferencias.erro='';
 try{
  const [docs,decisoes]=await Promise.all([Armazem.consultar('conferencias_importacao',{servidor:true}),Armazem.consultar('decisoes_conferencia',{servidor:true})]);
  if(!podeAdministrar()||identidadeAtual().uid!==uid)return;
  UIConferencias.docs=docs;UIConferencias.decisoes=decisoes;UIConferencias.chave=chave;
 }catch(e){if(podeAdministrar()&&identidadeAtual().uid===uid)UIConferencias.erro='Não foi possível consultar as conferências. Confira a conexão e as permissões.';}
 finally{UIConferencias.carregando=false;if(UI.pagina==='importar'&&podeAdministrar())renderizar(true);}
}
function linhasConferenciasRigorosas(){
 const decisoes=new Map(UIConferencias.decisoes.map(d=>[d.id,d])),busca=normBusca(UIConferencias.busca);
 return UIConferencias.docs.flatMap(d=>(d.itens||[]).map(i=>({...i,doc:d.id,decisao:decisoes.get(i.id)}))).filter(i=>i.motivo!=='referencia_incompleta'||E.indice.conciliacoes?.[i.tipo+':'+i.regiao]?.lote===i.lote).filter(i=>(UIConferencias.status==='todos'||(UIConferencias.status==='pendentes')===!i.decisao)&&(!busca||normBusca([nomeTecnico(i.tid),i.mat,i.chamado,i.nf,i.remessa,i.regiao,i.matricula].join(' ')).includes(busca))).sort((a,b)=>comparar(b.em,a.em)||comparar(a.id,b.id));
}
const DESTINOS_CONFERENCIA={devolvida:'Devolução comprovada',uso:'Uso comprovado',rmdf:'RMDF comprovado',extravio:'Extravio conferido',transferencia:'Transferência / ajuste',divergencia:'Divergência encerrada'};
function rotuloConferenciaRigorosa(i){
 if(i.decisao)return DESTINOS_CONFERENCIA[i.decisao.destino]||'Conferida';
 if(i.motivo==='referencia_incompleta')return i.detalheMotivo||'Referência incompleta na origem';
 if(i.motivo==='referencia_incompleta_anterior')return 'Saldo anterior com referência inconclusiva · não autoriza baixa';
 return i.motivo==='fora_cadastro'?'Fora do cadastro autorizado':i.motivo==='legado'?'Saldo anterior sem referência inequívoca':'Saída observada · pendente';
}
function painelConferenciasRigorosas(){
 if(!podeAdministrar()||(Acesso.modo!=='firebase'&&E.indice.integridade!==1))return '';
 const s=UIConferencias;
 return '<section class="cartao conferencias-rigorosas"><header class="cartao-topo"><div><h2>Conferência de saídas e divergências</h2><p>As pendências de origem do último relatório ficam separadas das saídas. Corrija os documentos na origem; nenhuma referência incompleta permite cobrança ou baixa.</p></div><button class="btn pequeno" data-acao="conferencia-recarregar" '+(s.carregando?'disabled':'')+'>Atualizar</button></header><div class="cartao-corpo">'+
 (s.erro?'<p role="alert" class="nota">'+esc(s.erro)+'</p>':'')+
 '<div class="barra-filtros"><label class="campo"><span>Pesquisar referência ou técnico</span><input type="search" data-conferencia-busca value="'+esc(s.busca)+'" placeholder="Nome, material, chamado, NF ou remessa"></label><label class="campo"><span>Situação</span><select data-mudar="conferencia-status">'+[['pendentes','Pendentes'],['resolvidas','Conferidas'],['todos','Todas']].map(([v,n])=>'<option value="'+v+'" '+(s.status===v?'selected':'')+'>'+n+'</option>').join('')+'</select></label></div>'+
 '<div data-conferencia-resultados>'+tabelaConferenciasRigorosas()+'</div></div></section>';
}
function tabelaConferenciasRigorosas(lista=linhasConferenciasRigorosas()){
 const s=UIConferencias,paginas=Math.max(1,Math.ceil(lista.length/50));s.pagina=Math.min(s.pagina,paginas);
 if(s.carregando&&!s.docs.length)return '<p class="nota">Consultando conferências...</p>';
 return '<p class="nota">'+lista.length+' registros · '+fmtNum(somar(lista,i=>i.qtd))+' unidades neste filtro</p><div class="tabela-rolagem"><table class="tabela compacta"><thead><tr><th>Responsável</th><th>Peça / referência</th><th>Tipo</th><th>Qtd.</th><th>Observada em</th><th>Situação</th><th>Ações</th></tr></thead><tbody>'+
 (lista.slice((s.pagina-1)*50,s.pagina*50).map(i=>'<tr><td><strong>'+esc(nomeTecnico(i.tid))+'</strong><small class="sub-celula">'+esc(i.regiao)+(i.matricula?' · '+esc(i.matricula):'')+'</small></td><td><strong class="mono">'+esc(i.mat)+'</strong><small class="sub-celula">'+esc(E.catalogo[i.mat]||i.descricao||'')+'</small><small class="sub-celula">'+esc([i.chamado?'Chamado '+i.chamado:'',i.nf?'NF '+i.nf:'',i.remessa?'Remessa '+i.remessa:'',i.tipoEnvio].filter(Boolean).join(' · '))+'</small></td><td>'+esc(rotuloTipoPeca(i.tipo))+'</td><td>'+fmtNum(i.qtd)+'</td><td>'+fmtData(i.data)+'</td><td>'+pill(i.decisao?'ok':'alerta',rotuloConferenciaRigorosa(i))+(i.decisao?'<small class="sub-celula">'+esc(i.decisao.comprovante)+'</small>':'')+'</td><td>'+(i.motivo==='referencia_incompleta'?'<span class="nota">Corrigir na origem'+(i.linhaOrigem?' · linha '+i.linhaOrigem:'')+'</span>':!i.decisao?'<button class="btn pequeno" data-acao="conferencia-resolver" data-doc="'+esc(i.doc)+'" data-id="'+esc(i.id)+'">Conferir</button>':'<span class="nota">'+esc(i.decisao.por?.email||'')+'</span>')+'</td></tr>').join('')||'<tr><td colspan="7">Nenhuma conferência neste filtro.</td></tr>')+'</tbody></table></div><div class="form-acoes"><button class="btn pequeno" data-acao="conferencia-pagina" data-delta="-1" '+(s.pagina===1?'disabled':'')+'>Anterior</button><span>Página '+s.pagina+' de '+paginas+'</span><button class="btn pequeno" data-acao="conferencia-pagina" data-delta="1" '+(s.pagina===paginas?'disabled':'')+'>Próxima</button></div>';
}
function prepararConferenciasRigorosas(){
 const raiz=document.querySelector('.conferencias-rigorosas');if(!raiz||raiz.dataset.preparada)return;raiz.dataset.preparada='1';
 const busca=raiz.querySelector('[data-conferencia-busca]');
 busca?.addEventListener('input',()=>{UIConferencias.busca=busca.value;UIConferencias.pagina=1;raiz.querySelector('[data-conferencia-resultados]').innerHTML=tabelaConferenciasRigorosas();});
 if(!UIConferencias.erro)void carregarConferenciasRigorosas();
}
function validarDecisaoConferencia(i,d){
 if(!i||i.status!=='pendente'||i.motivo==='referencia_incompleta')throw new Error('Corrija a referência no relatório de origem. Este registro não autoriza baixa.');
 if(!Object.hasOwn(DESTINOS_CONFERENCIA,d.destino)||i.motivo!=='saida'&&d.destino!=='divergencia')throw new Error('Esta divergência não autoriza uma baixa.');
 if(i.tipo!=='novas'&&['uso','rmdf'].includes(d.destino))throw new Error('Classificação incompatível com o tipo da peça.');
 if(!String(d.comprovante||'').trim()||d.comprovante.length>500)throw new Error('Informe o comprovante ou justificativa (até 500 caracteres).');
 if(!/^\d{4}-\d{2}-\d{2}$/.test(d.dataBaixa)||somaDias(d.dataBaixa,0)!==d.dataBaixa||d.dataBaixa>hojeISO()||d.dataBaixa<(i.desde||'').slice(0,10))throw new Error('Informe uma data válida, entre a primeira observação e hoje.');
 if(i.tipo==='novas'&&d.destino==='devolvida'&&!['nova','rmdf'].includes(d.condicao))throw new Error('Informe a condição do retorno ao estoque.');
}
async function salvarDecisaoConferencia(doc,id,d){
 exigirAdministrador();const path='conferencias_importacao/'+doc,decisao='decisoes_conferencia/'+id,indice=await Armazem.ler('dados/indice',{servidor:true}),original=await Armazem.ler(path,{servidor:true});
 const evento=original?.itens?.find(i=>i.id===id);validarDecisaoConferencia(evento,d);
 if(await Armazem.ler(decisao,{servidor:true}))throw new Error('Esta conferência já foi resolvida.');
 const chave=evento.tipo+':'+evento.regiao,ent=indice?.arquivos?.[chave];
 const atuais=ent?.gen?await lerArquivoDoIndice(chave,ent,true):[];
 if(d.destino==='devolvida'&&atuais.filter(i=>i.ref&&i.ref===evento.ref).reduce((s,i)=>s+i.qtd,0)>evento.saldoApos)throw new Error('A referência reapareceu no estoque. Confira a entrada antes de declarar a devolução.');
 const por=identidadeAtual(),agora=agoraISO(),em=d.dataBaixa+' '+agora.slice(11,16),dias=Math.max(0,diffDias((evento.tipo==='usadas'&&evento.dataFT?evento.dataFT:evento.desde).slice(0,10),d.dataBaixa));
 const resultado={doc,evento,destino:d.destino,comprovante:d.comprovante,dataBaixa:d.dataBaixa,condicao:d.condicao||'',por,em:carimboServidor()};
 let historico=null;
 if(d.destino==='devolvida'&&evento.tipo!=='novas'){
  const l=[evento.k,evento.tid,evento.mat,evento.chamado,evento.dataFT,evento.qtd,em,dias,evento.regiao,evento.lote,evento.qtdOrigem,prazoDoTecnico(evento.tid,evento.tipo),evento.desde,evento.nf,evento.remessa,evento.tipo,{ref:evento.ref,idRef:evento.idRef,comprovante:d.comprovante,conferencia:id}];
  historico=['devolucoes/'+id,{data:d.dataBaixa,lote:evento.lote,itens:[l],atualizadoEm:agora}];
 }else if(evento.tipo==='novas'&&['devolvida','uso','rmdf','transferencia'].includes(d.destino)){
  const mov={...evento,k:id,pecaK:evento.k,em,dias,prazo:prazoDoTecnico(evento.tid,'novas'),destino:d.destino==='devolvida'?'devolucao':d.destino,condicaoDevolucao:d.condicao||'',classificadoEm:agora,classificadoPor:por,observacaoClassificacao:d.comprovante,rigorosa:true,conferencia:id};
  historico=['movimentos/'+id,{data:d.dataBaixa,lote:evento.lote,itens:[mov]}];
 }
 if(Acesso.modo==='firebase'){
  await Acesso.fs.runTransaction(async tx=>{
   const ref=Acesso.fs.doc(path),dr=Acesso.fs.doc(decisao),ir=Acesso.fs.doc('dados/indice'),[s,v,idx]=await Promise.all([tx.get(ref),tx.get(dr),tx.get(ir)]);
   if(v.exists||(idx.data()?.versao||0)!==(indice?.versao||0)||assinaturaRegistroImportacao(decodificarFS(s.data()?.itens||[]).find(x=>x.id===id))!==assinaturaRegistroImportacao(evento))throw new Error('O estoque ou a conferência mudou. Reabra o registro.');
   if(historico){const hr=Acesso.fs.doc(historico[0]),hs=await tx.get(hr);if(hs.exists)throw new Error('Já existe histórico para esta saída.');tx.set(hr,codificarFS(historico[1]));}
   tx.set(dr,resultado);
  });
 }else{
  if(historico)await Armazem.gravar(historico[0],historico[1]);await Armazem.gravar(decisao,resultado);
 }
 await carregarHistoricos();mudou();UIConferencias.chave='';await carregarConferenciasRigorosas(true);
}
function modalConferenciaRigorosa(doc,id){
 exigirAdministrador();
 const i=linhasConferenciasRigorosas().find(x=>x.doc===doc&&x.id===id);if(!i||i.decisao)throw new Error('Conferência não disponível.');
 const destinos=i.motivo!=='saida'?['divergencia']:['devolvida',...(i.tipo==='novas'?['uso','rmdf']:[]),'transferencia','extravio','divergencia'];
 const m=abrirModal({administrativo:true,titulo:'Conferir saída de peça',subtitulo:nomeTecnico(i.tid)+' · '+i.regiao,corpo:'<p><strong>'+esc(i.mat)+'</strong> · '+fmtNum(i.qtd)+' un. · '+esc(rotuloConferenciaRigorosa(i))+'</p><p class="nota">'+esc([i.chamado?'Chamado '+i.chamado:'',i.nf?'NF '+i.nf:'',i.remessa?'Remessa '+i.remessa:''].filter(Boolean).join(' · '))+'</p><form class="form" data-form-conferencia><label class="campo"><span>Resultado da conferência</span><select name="destino">'+destinos.map(v=>'<option value="'+v+'">'+DESTINOS_CONFERENCIA[v]+'</option>').join('')+'</select></label><label class="campo" data-conferencia-condicao hidden><span>Condição do retorno</span><select name="condicao"><option value="nova">Nova</option><option value="rmdf">RMDF aplicado</option></select></label><label class="campo"><span>Data efetiva do evento / conferência</span><input type="date" name="dataBaixa" max="'+hojeISO()+'" min="'+esc((i.desde||'').slice(0,10))+'" required></label><label class="campo"><span>Comprovante ou justificativa (NF, lote, chamado, protocolo)</span><textarea name="comprovante" maxlength="500" required rows="3"></textarea></label><p class="nota">Confirme uma devolução somente com evidência correspondente ao técnico, material e referência. Uma conferência não pode ser resolvida duas vezes.</p><p role="alert" data-conferencia-erro></p></form>',rodape:'<button class="btn" data-fechar>Cancelar</button><button class="btn prim" data-conferencia-salvar>Salvar conferência</button>'});
 const f=m.el.querySelector('form'),b=m.el.querySelector('[data-conferencia-salvar]'),cond=m.el.querySelector('[data-conferencia-condicao]');
 const ajustar=()=>{cond.hidden=!(i.tipo==='novas'&&f.destino.value==='devolvida');};f.destino.addEventListener('change',ajustar);ajustar();
 b.addEventListener('click',async()=>{if(b.disabled||!f.reportValidity())return;b.disabled=true;try{await salvarDecisaoConferencia(doc,id,{destino:f.destino.value,comprovante:f.comprovante.value.trim(),dataBaixa:f.dataBaixa.value,condicao:cond.hidden?'':f.condicao.value});m.fechar();toast('Conferência registrada.');}catch(e){m.el.querySelector('[data-conferencia-erro]').textContent=e.message;b.disabled=false;}});
 f.addEventListener('submit',e=>{e.preventDefault();b.click();});
}
