/* Integridade de importação. A planilha nunca é uma fonte de autorização de pessoas.
   Identidades completas, episódios independentes e saídas observadas (não comprovantes de devolução). */
const chaveAutorizacaoImportacao=(tid,regiao)=>regiao+'--'+tid;
const textoIdentidadeImportacao=v=>String(v??'').trim();
const nomeValidoImportacao=v=>{const s=textoIdentidadeImportacao(v);return /[\p{L}]/u.test(s)&&!/\d/u.test(s)&&!/^(SEM NOME|NAO INFORMADO|N\/A|NULL|UNDEFINED|NENHUM)$/i.test(chaveTexto(s));};
const nomeImportacao=v=>chaveTexto(textoIdentidadeImportacao(v));
const ppImportacao=v=>/(^|[^A-Z0-9])P\.?P\.?([^A-Z0-9]|$)/.test(String(v||'').toUpperCase());
const docImportacao=v=>textoIdentidadeImportacao(v).replace(/^(?:[-–—]+|N\/A|NULL|UNDEFINED)$/i,'');
const chamadoImportacao=v=>{const d=docImportacao(v);return d&&d!=='0'?d:'';};
const assinaturaImportacaoRigorosa=async v=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(typeof v==='string'?v:JSON.stringify(v)))),b=>b.toString(16).padStart(2,'0')).join('');
function assinaturaFonteImportacao(p){
 return JSON.stringify([p?.matricula||'',p?.matriculaAtual||'',p?.nome||'',p?.regiao||'',p?.area||'',p?.ativo??null,p?.arquivado??null,p?.ciclo||'']);
}
function pessoasAutorizadasImportacao(pessoas,ferias){
 const mapa=new Map();
 // Os ciclos legados só autorizam quem foi explicitamente cadastrado como técnico.
 for(const f of [...(ferias||[])].sort((a,b)=>Number(!!b.arquivado)-Number(!!a.arquivado)||String(a.ciclo||'').localeCompare(String(b.ciclo||'')))){
  const m=String(f.matricula||'').trim().toUpperCase();
  if(m)mapa.set(m,{matricula:m,nome:f.nome,regiao:String(f.regiao||'').split(' ')[0].toUpperCase(),area:f.area||'',ativo:!f.arquivado});
 }
 for(const p of pessoas||[]){const m=String(p.matricula||'').trim().toUpperCase();if(m&&(!p.id||p.id===m))mapa.set(m,{...p,matricula:m});}
 return [...mapa.values()].filter(p=>p.ativo===true&&p.area==='tecnico'&&['PR','SC','RS'].includes(p.regiao)&&/^[A-Z0-9_-]{1,40}$/.test(p.matricula)&&nomeValidoImportacao(p.nome));
}
function autorizacoesImportacao(pessoas,ferias,cadastro){
 const central=typeof cadastroCentralEmUso==='function'&&cadastroCentralEmUso(cadastro);
 const aprovados=pessoasAutorizadasImportacao(pessoas,central?[]:ferias),porNome=new Map(),porId=new Map(),avisos=[];
 for(const p of aprovados){
  const nome=nomeImportacao(p.nome),k=p.regiao+'|'+nome;
  if(!porNome.has(k))porNome.set(k,[]);porNome.get(k).push(p);
 }
 const autorizados={},nomes=new Map(),novos={};
 for(const [chave,lista] of porNome){
  if(lista.length!==1){avisos.push('Homônimos no mesmo Centro de Custo: '+chave+' (nenhuma associação automática).');continue;}
  const p=lista[0],nome=nomeImportacao(p.nome);
  const candidatos=Object.entries(cadastro||{}).filter(([tid,c])=>central?String(c.pessoaId||'').toUpperCase()===p.matricula:nomeImportacao(c.nome||c.chave||'')===nome&&c.regiao===p.regiao);
  if(central&&(candidatos.length!==1||!tecnicoNaRelacaoAtual(candidatos[0][0],cadastro))){avisos.push('Técnico sem vínculo operacional ativo e inequívoco: '+chave);continue;}
  if(candidatos.length>1){avisos.push('Cadastro operacional ambíguo: '+chave);continue;}
  const tid=candidatos[0]?.[0]||idSeguro(nome),c=cadastro?.[tid];
  if(c&&(nomeImportacao(c.nome||c.chave||'')!==nome||c.regiao!==p.regiao||c.excluido===true||(c.matricula&&String(c.matricula).toUpperCase()!==p.matricula))){avisos.push('Cadastro operacional divergente ou excluído: '+chave);continue;}
  const entrada={tid,matricula:p.matricula,regiao:p.regiao,nome:p.nome,chave:nome};
  if(!porId.has(tid))porId.set(tid,[]);porId.get(tid).push(entrada);
 }
 for(const [tid,lista] of porId){
  if(lista.length!==1){avisos.push('Identificador de técnico compartilhado entre cadastros: '+tid);continue;}
  const p=lista[0];autorizados[chaveAutorizacaoImportacao(tid,p.regiao)]=p.matricula;nomes.set(p.regiao+'|'+p.chave,p);
  if(!cadastro?.[tid])novos[tid]={nome:p.nome,chave:p.chave,matricula:p.matricula,regiao:p.regiao,tipo:'tecnico',apelido:'',meta:null,telefone:'',email:'',obs:''};else if(!cadastro[tid].matricula)novos[tid]={matricula:p.matricula};
 }
 return {autorizados,nomes,novos,avisos};
}
function dadosPecaRigorosa(i,tipo,p){
 return {tid:p.tid,matricula:p.matricula,regiao:p.regiao,mat:docImportacao(i.mat),nf:docImportacao(i.nf),remessa:docImportacao(i.remessa),chamado:chamadoImportacao(i.chamado),tipoEnvio:String(i.tipoEnvio||(tipo==='novas'?'SEM TIPO':'')).trim().toUpperCase(),dataFT:i.dataFT||'',matSol:docImportacao(i.matSol),qtd:i.qtd};
}
function identidadePecaRigorosa(i,tipo){
 return JSON.stringify([i.matricula,i.tid,i.regiao,tipo,i.mat,i.nf||'',i.remessa||'',i.chamado||'',i.tipoEnvio||'',tipo==='usadas'?i.dataFT||'':'']);
}
function motivoLinhaRigorosa(i,tipo){
 if(i.problemaLeitura)return i.problemaLeitura;
 if(!i.mat||!Number.isSafeInteger(i.qtd)||i.qtd<0)return 'Material ou quantidade inválida';
 if(i.qtd===0)return '';
 if(tipo==='novas'&&(!i.tipoEnvio||i.tipoEnvio==='SEM TIPO'))return 'Nova sem tipo de envio identificado';
 if(!i.nf&&!i.remessa&&!i.chamado)return 'Sem NF, remessa ou chamado para distinguir a peça';
 if(tipo==='usadas'&&(!i.dataFT||!/^\d{4}-\d{2}-\d{2} (?:[01]\d|2[0-3]):[0-5]\d$/.test(i.dataFT)||somaDias(i.dataFT.slice(0,10),0)!==i.dataFT.slice(0,10)||i.dataFT.slice(0,10)>hojeISO()))return 'Usada sem Data FT válida';
 if(ppImportacao(i.tipoEnvio)&&!/^\d{1,32}$/.test(i.chamado||''))return 'PP sem número de chamado válido';
 if([i.mat,i.nf,i.remessa,i.chamado].some(v=>v&&(/^\d+(?:[.,]\d+)?[Ee][+-]?\d+$/.test(v)||v==='ID_NUMERICO_IMPRECISO'||v.length>120)))return 'Identificador inválido ou em notação científica';
 return '';
}
async function analisarRelatorioRigoroso(lido,autorizacao){
 const aceitos=[],ignorados=[],pendenciasOrigem=[],grupos=new Map();let reconhecidos=0,zeros=0,qtdOrigem=0,qtdForaCadastro=0,linhasForaCadastro=0,qtdInvalida=0;
 for(const it of lido.itens||[]){
  const qtd=Number.isSafeInteger(it.qtd)&&it.qtd>0?it.qtd:0;qtdOrigem+=qtd;
  if(!Number.isSafeInteger(it.qtd)||it.qtd<0)qtdInvalida++;
  const p=nomeValidoImportacao(it.tecNome)?autorizacao.nomes.get(lido.regiao+'|'+nomeImportacao(it.tecNome)):null;
  const rejeitar=(motivo,categoria)=>ignorados.push({linha:it.linhaOrigem||0,tecnico:String(it.tecNome||'').slice(0,120),mat:String(it.mat||'').slice(0,120),qtd,chamado:String(it.chamado||'').slice(0,120),motivo,categoria});
  if(!p){qtdForaCadastro+=qtd;linhasForaCadastro++;rejeitar('Técnico não autorizado, identificação numérica ou nome divergente','fora_cadastro');continue;}
  reconhecidos++;
  const i={...it,...dadosPecaRigorosa(it,lido.tipo,p),tecChave:p.chave,tecNome:p.nome};
  const motivo=motivoLinhaRigorosa(i,lido.tipo);if(motivo){rejeitar(motivo,'pendencia_origem');pendenciasOrigem.push({...i,qtd,motivoOrigem:motivo});continue;}
  if(i.qtd===0){zeros++;continue;}
  i.ref=identidadePecaRigorosa(i,lido.tipo);
  if(!grupos.has(i.ref))grupos.set(i.ref,[]);
  grupos.get(i.ref).push(i);
 }
 for(const [ref,lista] of grupos){
  // Duplicatas indistinguíveis não são somadas: a origem deve informar a quantidade consolidada.
  if(lista.length>1){for(const i of lista){const motivo='Referência duplicada e indistinguível — conferir quantidade na origem';ignorados.push({linha:i.linhaOrigem||0,tecnico:i.tecNome,mat:i.mat,qtd:i.qtd,chamado:i.chamado,motivo,categoria:'pendencia_origem'});pendenciasOrigem.push({...i,motivoOrigem:motivo});}continue;}
  const i=lista[0];i.idRef=await assinaturaImportacaoRigorosa(ref);aceitos.push(i);
 }
 const hashRigoroso=await assinaturaImportacaoRigorosa(aceitos.map(i=>[i.ref,i.qtd]).sort((a,b)=>a[0].localeCompare(b[0])));
 const qtdAceita=somar(aceitos,i=>i.qtd),qtdPendente=somar(pendenciasOrigem,i=>i.qtd);
 const motivos={};for(const i of ignorados){const m=motivos[i.motivo]||(motivos[i.motivo]={linhas:0,qtd:0,categoria:i.categoria});m.linhas++;m.qtd+=i.qtd;}
 if(qtdOrigem!==qtdAceita+qtdForaCadastro+qtdPendente)throw new Error('Divergência interna na soma da planilha. Nenhum saldo foi alterado.');
 const conciliacao={qtdOrigem,qtdAceita,qtdForaCadastro,qtdPendente,qtdCadastrados:qtdAceita+qtdPendente,linhasOrigem:(lido.itens||[]).length,linhasAceitas:aceitos.length,linhasForaCadastro,linhasPendentes:pendenciasOrigem.length,linhasQuantidadeInvalida:qtdInvalida,linhasZeradas:zeros,motivos:Object.entries(motivos).map(([motivo,v])=>({motivo,...v}))};
 const bloqueado=!!((lido.itens||[]).length&&!aceitos.length&&!zeros);
 return {...lido,itens:aceitos,ignoradosRigorosos:ignorados,pendenciasOrigem,conciliacao,reconhecidos,zeros,bloqueado,hashRigoroso};
}
function pecaAutorizadaRigorosa(i,autorizados){
 return Object.hasOwn(autorizados||{},chaveAutorizacaoImportacao(i.tid,i.regiao))&&(!i.matricula||autorizados[chaveAutorizacaoImportacao(i.tid,i.regiao)]===i.matricula);
}
function filtroPecaRigorosa(i,tipo,indice=E.indice){
 if(indice?.integridade!==1)return true;
 return !!i.matricula&&pecaAutorizadaRigorosa(i,indice.autorizados)&&!indice.gruposBloqueados?.[tipo+':'+i.regiao]&&!!i.ref;
}
function dadosSaidaRigorosa(i,tipo,lote,hoje,agoraS,motivo,qtd,saldoApos){
 return {tipo,tid:String(i.tid||''),matricula:String(i.matricula||''),regiao:String(i.regiao||''),mat:String(i.mat||''),nf:String(i.nf||''),remessa:String(i.remessa||''),chamado:String(i.chamado||''),tipoEnvio:String(i.tipoEnvio||''),dataFT:String(i.dataFT||''),desde:String(i.desde||hoje),k:String(i.k||''),ref:String(i.ref||''),idRef:String(i.idRef||''),episodio:String(i.episodio||''),qtd,qtdOrigem:i.qtd,saldoApos,motivo,status:'pendente',lote,em:agoraS,data:hoje};
}
async function compararFotoRigorosa(lido,hoje,agoraS,lote,foto,autorizacao,revisoes=[],extravios=[]){
 const tipo=lido.tipo,R=lido.regiao,anteriores=(foto[tipo]||[]).filter(i=>i.regiao===R),novas=[],conferencias=[],reentradas=[];
 const porRef=new Map(),legados=[];
 for(const i of anteriores){
  if(!pecaAutorizadaRigorosa(i,autorizacao.autorizados)){conferencias.push(dadosSaidaRigorosa(i,tipo,lote,hoje,agoraS,'fora_cadastro',i.qtd,0));continue;}
  if(!i.ref){legados.push(i);continue;}
  if(porRef.has(i.ref))throw new Error('O saldo anterior contém referências duplicadas. Nenhum saldo foi alterado.');
  porRef.set(i.ref,i);
 }
 const ativosExtravios=extravios.filter(p=>p.ativo);
 const vistos=new Set(),novasPorRef=new Map();
 for(const i of lido.itens){
  const ant=porRef.get(i.ref);
  const leg=legados.filter(u=>u.tid===i.tid&&u.mat===i.mat&&(tipo==='novas'?u.tipoEnvio===i.tipoEnvio:u.nf===i.nf&&u.remessa===i.remessa&&u.chamado===i.chamado&&(tipo!=='usadas'||(u.dataFT||'')===(i.dataFT||''))));
  const candidato=leg.length===1&&lido.itens.filter(x=>x.tid===i.tid&&x.mat===i.mat&&(tipo==='novas'?x.tipoEnvio===i.tipoEnvio:x.ref===i.ref)).length===1&&leg[0].qtd===i.qtd?leg[0]:null;
  if(candidato)vistos.add(candidato);
  const historico=revisoes.filter(r=>r.ref===i.ref&&r.motivo==='saida');
  if((!ant&&historico.length)||(ant&&i.qtd>ant.qtd&&historico.length))reentradas.push({tecnico:i.tecNome,regiao:R,tipo,mat:i.mat,chamado:i.chamado,nf:i.nf,remessa:i.remessa,qtd:i.qtd,antes:ant?.qtd||0});
  const continua=ant&&i.qtd<=ant.qtd;
  const episodio=continua?ant.episodio||lote:lote;
  const k=continua?ant.k:'p-'+i.idRef+'-'+episodio;
  const linha={k,ref:i.ref,idRef:i.idRef,episodio,tid:i.tid,matricula:i.matricula,regiao:R,mat:i.mat,nf:i.nf,remessa:i.remessa,chamado:i.chamado,desde:continua?ant.desde:candidato?.desde||hoje,qtd:i.qtd,
    ...(tipo==='novas'?{tipoEnvio:i.tipoEnvio,linhas:1}:{dataFT:i.dataFT||null,tipoEnvio:i.tipoEnvio||'',matSol:i.matSol||'',qtdUso:Math.max(i.qtd,ant?.qtdUso||0)})};
  // Perdas legadas ou não atribuíveis a uma referência exata bloqueiam cobrança; nunca redistribuir a perda.
  const perdidas=ativosExtravios.filter(p=>p.tid===i.tid&&p.regiao===R&&p.mat===i.mat&&p.tipo===tipo);
  if(perdidas.length)linha.bloqueioCobranca='Há extravio ativo deste material; conferir antes de cobrar';
  novas.push(linha);novasPorRef.set(i.ref,linha);
 }
 for(const i of legados)if(!vistos.has(i))conferencias.push(dadosSaidaRigorosa(i,tipo,lote,hoje,agoraS,'legado',i.qtd,0));
 for(const [ref,ant] of porRef){
  const saldo=novasPorRef.get(ref)?.qtd||0,qtd=Math.max(0,ant.qtd-saldo);
  // Uma referência incompleta na foto atual não prova que a anterior saiu.
  const inconclusiva=(lido.pendenciasOrigem||[]).some(i=>i.tid===ant.tid&&(!i.mat||i.mat===ant.mat));
  if(qtd)conferencias.push(dadosSaidaRigorosa(ant,tipo,lote,hoje,agoraS,inconclusiva?'referencia_incompleta_anterior':'saida',qtd,saldo));
 }
 const entradas=novas.filter(i=>!porRef.has(i.ref)).length;
 return {linhas:novas,devolvidas:[],movimentos:[],conferencias,reentradas,resumo:{entradas,mantidos:novas.length-entradas,alterados:novas.filter(i=>porRef.has(i.ref)&&porRef.get(i.ref).qtd!==i.qtd).length,saidas:conferencias.filter(i=>i.motivo==='saida').length,saidasQtd:0,saidasDevolvidasQtd:0,saidasConferenciaQtd:somar(conferencias.filter(i=>i.motivo==='saida'),i=>i.qtd),qtd:somar(novas,i=>i.qtd),itens:novas.length,ignoradas:lido.ignoradosRigorosos.length,qtdIgnorada:somar(lido.ignoradosRigorosos,i=>i.qtd)}};
}
function pecaCobravelRigorosa(i){
 if(typeof cadastroCentralEmUso==='function'&&cadastroCentralEmUso()&&!tecnicoNaRelacaoAtual(i.tid))return false;
 if(E.indice?.integridade!==1)return !E.integridadeObrigatoria;
 if((E.revisaoCadastro||0)!==(E.indice.revisaoCadastro||0)||E.cadastro?.[i.tid]?.excluido)return false;
 if(!filtroPecaRigorosa(i,i.tipo||'usadas')||i.bloqueioCobranca)return false;
 if(typeof extravioAtual==='function'&&podeAdministrar()&&extravioAtual(i,i.tipo)?.ativo)return false;
 return true;
}
function assinaturaCobrancaRigorosa(tid,itens){
 return JSON.stringify([E.indice.versao||0,tid,itens.map(i=>[i.tipo||'usadas',i.k,i.ref||'',i.qtd]).sort((a,b)=>String(a[1]).localeCompare(String(b[1])))]);
}
function validarCobrancaAtualRigorosa(tid,itens,versao){
 if(E.indice?.integridade!==1){if(E.integridadeObrigatoria)throw new Error('Valide as planilhas atuais antes de cobrar.');return true;}
 if((E.revisaoCadastro||0)!==(E.indice.revisaoCadastro||0))throw new Error('A relação de técnicos mudou. Importe novamente as fotos atuais antes de cobrar.');
 if(E.indice.versao!==versao)throw new Error('O estoque foi atualizado após abrir a cobrança. Feche e gere novamente.');
 const t=derivar().mapa.get(tid),atuais=t?pecasCobranca(t,'todas'):[];
 for(const i of itens){const atual=atuais.find(x=>x.k===i.k&&x.tipo===(i.tipo||'usadas')&&x.tid===tid);
  if(!atual||!pecaCobravelRigorosa(atual)||i.qtd>atual.qtd||i.ref!==atual.ref)throw new Error('Uma peça não está mais no saldo atual ou está bloqueada. Gere a cobrança novamente.');
 }
 return true;
}

async function verificarCobrancaNoServidor(tid,itens,versao){
 validarCobrancaAtualRigorosa(tid,itens,versao);
 if(Acesso.modo!=='firebase'||(E.indice?.integridade!==1&&!E.integridadeObrigatoria))return true;
 const [indice,rev,cad]=await Promise.all([Armazem.ler('dados/indice',{servidor:true}),Armazem.ler('cadastro/controle_pessoas',{servidor:true}),Armazem.ler('cadastro/tecnicos',{servidor:true})]);
 if(typeof cadastroCentralEmUso==='function'&&cadastroCentralEmUso(cad?.t||{})&&!tecnicoNaRelacaoAtual(tid,cad?.t||{}))throw new Error('O técnico não integra mais a relação ativa. Nenhuma cobrança foi gerada.');
 if((indice?.versao||0)!==versao||(indice?.integridade===1&&(rev?.revisao||0)!==(indice.revisaoCadastro||0)))throw new Error('O estoque ou a relação de técnicos mudou no servidor. Gere uma nova cobrança.');
 // Também recusa itens que saíram ou deixaram de estar autorizados no índice oficial.
 for(const i of itens)if(indice?.integridade===1&&!filtroPecaRigorosa(i,i.tipo||'usadas',indice))throw new Error('Uma peça não está mais autorizada para cobrança.');
 return true;
}
function mesclarIndiceRigoroso(anterior,indice){
 return {...anterior,...indice,arquivos:{...(anterior?.arquivos||{}),...indice.arquivos},anterior:{...(anterior?.anterior||{}),...indice.anterior},reversivel:{...(anterior?.reversivel||{}),...indice.reversivel}};
}
