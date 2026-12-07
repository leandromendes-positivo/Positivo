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
 const pendentesCadastro=new Set([...porNome.keys()].filter(k=>!nomes.has(k)));
 return {autorizados,nomes,novos,avisos,pendentesCadastro};
}
function dadosPecaRigorosa(i,tipo,p){
 return {tid:p.tid,matricula:p.matricula,regiao:p.regiao,mat:docImportacao(i.mat),nf:docImportacao(i.nf),remessa:docImportacao(i.remessa),chamado:chamadoImportacao(i.chamado),tipoEnvio:String(i.tipoEnvio||(tipo==='novas'?'SEM TIPO':'')).trim().toUpperCase(),dataFT:i.dataFT||'',matSol:docImportacao(i.matSol),qtd:i.qtd};
}
function identidadePecaRigorosa(i,tipo){
 return JSON.stringify([i.matricula,i.tid,i.regiao,tipo,i.mat,i.nf||'',i.remessa||'',i.chamado||'',i.tipoEnvio||'',tipo==='usadas'?i.dataFT||'':'']);
}
// Campos obrigatórios para contar uma unidade: responsável autorizado, material e quantidade.
// Chamado, NF, remessa, tipo de envio e Data FT são preservados quando disponíveis.
function motivoLinhaRigorosa(i,tipo){
 if(i.problemaLeitura||!i.mat||i.mat==='0'||i.mat==='ID_NUMERICO_IMPRECISO'||/^\d+(?:[.,]\d+)?[Ee][+-]?\d+$/.test(i.mat)||!Number.isSafeInteger(i.qtd)||i.qtd<0)return 'Material ou quantidade inválida';
 return '';
}
function dataFTValidaImportacao(v){
 return !!v&&/^\d{4}-\d{2}-\d{2} (?:[01]\d|2[0-3]):[0-5]\d$/.test(v)&&somaDias(v.slice(0,10),0)===v.slice(0,10)&&v.slice(0,10)<=hojeISO();
}
function alertasReferenciaImportacao(i,tipo){
 const avisos=[],bloqueios=[];
 const anotar=(texto,bloquear=false)=>{avisos.push(texto);if(bloquear)bloqueios.push(texto);};
 if(ppImportacao(i.tipoEnvio)&&!i.chamado)anotar('PP sem chamado informado na origem');
 if(!i.nf&&!i.remessa&&!i.chamado)anotar('Sem NF, remessa ou chamado — identidade física inconclusiva',true);
 if(tipo==='novas'&&(!i.tipoEnvio||i.tipoEnvio==='SEM TIPO'))anotar('Tipo de envio não informado');
 if(tipo==='usadas'&&!dataFTValidaImportacao(i.dataFT))anotar('Data FT ausente ou inválida — conferir prazo',true);
 if([i.nf,i.remessa,i.chamado].some(v=>v&&(/^\d+(?:[.,]\d+)?[Ee][+-]?\d+$/.test(v)||v==='ID_NUMERICO_IMPRECISO'||v.length>120)))anotar('Documento em formato impreciso — confira na origem',true);
 return {avisos,bloqueios};
}
function assinaturaQuantidadesPorTecnico(linhas){
 const m=new Map();
 for(const i of linhas){const k=JSON.stringify([i.tid,i.matricula||'',i.regiao]);m.set(k,(m.get(k)||0)+i.qtd);}
 return JSON.stringify([...m].sort(([a],[b])=>a.localeCompare(b)));
}
// Confere a identidade real dos documentos e materiais, não apenas o total por técnico.
function assinaturaReferenciasImportacao(linhas,tipo){
 const mapa=new Map();
 for(const i of linhas){const k=identidadePecaRigorosa(i,tipo);mapa.set(k,(mapa.get(k)||0)+i.qtd);}
 return JSON.stringify([...mapa].sort(([a],[b])=>a.localeCompare(b)));
}
// Verificação de ida e volta da representação persistida (inclui alertas e documentos).
function assinaturaSaldoCompletoImportacao(linhas,tipo){
 return JSON.stringify(linhas.map(i=>JSON.stringify([
  identidadePecaRigorosa(i,tipo),i.k||'',i.ref||'',i.idRef||'',i.episodio||'',
  i.qtd,i.linhasOrigem||i.linhas||1,i.desde||'',i.bloqueioCobranca||'',
  [...(i.alertasOrigem||[])].sort(),
  ...(tipo==='novas'?[i.linhas||1]:[i.dataFT||'',i.matSol||'',i.qtdUso||i.qtd])
 ])).sort());
}
async function analisarRelatorioRigoroso(lido,autorizacao){
 const aceitos=[],ignorados=[],pendenciasOrigem=[],grupos=new Map(),declarados=[],problemas=[],foraPorResponsavel=new Map();
 let reconhecidos=0,zeros=0,qtdOrigem=0,qtdForaCadastro=0,linhasForaCadastro=0,qtdInvalida=0;
 for(const it of lido.itens||[]){
  const qtd=Number.isSafeInteger(it.qtd)&&it.qtd>0?it.qtd:0;qtdOrigem+=qtd;
  if(!Number.isSafeInteger(it.qtd)||it.qtd<0)qtdInvalida++;
  const chave=lido.regiao+'|'+nomeImportacao(it.tecNome);
  const p=nomeValidoImportacao(it.tecNome)?autorizacao.nomes.get(chave):null;
  if(!p){
   if(autorizacao.pendentesCadastro?.has(chave)){problemas.push('Linha '+(it.linhaOrigem||'?')+': técnico ativo sem vínculo inequívoco ('+String(it.tecNome||'')+').');continue;}
   qtdForaCadastro+=qtd;linhasForaCadastro++;
   // Preserva a conciliação dos responsáveis declarados sem criar técnicos nem atribuir estoque indevidamente.
   const nomeValido=nomeValidoImportacao(it.tecNome),nomeOrigem=nomeValido?String(it.tecNome).trim().slice(0,120):'Identificações numéricas, vazias ou inválidas';
   const motivoFora=nomeValido&&[...autorizacao.nomes.values()].some(t=>t.chave===nomeImportacao(it.tecNome))?'Centro de Custo divergente':nomeValido?'Nome sem vínculo ativo neste Centro de Custo':'Responsável não identificado como técnico';
   const chaveFora=JSON.stringify([nomeOrigem,motivoFora]);
   const f=foraPorResponsavel.get(chaveFora)||{nome:nomeOrigem,motivo:motivoFora,qtd:0,linhas:0};
   f.qtd+=qtd;f.linhas++;foraPorResponsavel.set(chaveFora,f);
   ignorados.push({linha:it.linhaOrigem||0,tecnico:String(it.tecNome||'').slice(0,120),mat:String(it.mat||'').slice(0,120),qtd,chamado:String(it.chamado||'').slice(0,120),motivo:'Técnico não autorizado, identificação numérica ou nome divergente',categoria:'fora_cadastro'});continue;
  }
  reconhecidos++;
  const i={...it,...dadosPecaRigorosa(it,lido.tipo,p),tecChave:p.chave,tecNome:p.nome};
  const motivo=motivoLinhaRigorosa(i,lido.tipo);
  if(motivo){problemas.push('Linha '+(it.linhaOrigem||'?')+' ('+p.nome+'): '+motivo+'.');continue;}
  if(i.qtd===0){zeros++;continue;}
  const alertas=alertasReferenciaImportacao(i,lido.tipo);
  i.alertasOrigem=alertas.avisos;i.bloqueiosOrigem=alertas.bloqueios;
  if(lido.tipo==='usadas'&&!dataFTValidaImportacao(i.dataFT))i.dataFT='';
  i.ref=identidadePecaRigorosa(i,lido.tipo);
  declarados.push(i);
  if(!grupos.has(i.ref))grupos.set(i.ref,[]);
  grupos.get(i.ref).push(i);
 }
 if(problemas.length)throw new Error(lido.nome+': '+problemas.slice(0,8).join(' ')+' ('+problemas.length+' linhas a conferir). Nenhum saldo foi alterado; corrija os dados essenciais antes de importar.');
 for(const [ref,lista] of grupos){
  const i={...lista[0],qtd:somar(lista,x=>x.qtd),linhasOrigem:lista.length,alertasOrigem:[...new Set(lista.flatMap(x=>x.alertasOrigem))],bloqueiosOrigem:[...new Set(lista.flatMap(x=>x.bloqueiosOrigem))]};
  if(!Number.isSafeInteger(i.qtd)||i.qtd<=0)throw new Error('Quantidade consolidada inválida em '+lido.nome+'. Nenhum saldo foi alterado.');
  if(lista.length>1){i.alertasOrigem.push('Referências iguais consolidadas pela soma das quantidades');i.bloqueiosOrigem.push('Unidades indistinguíveis — conferir movimentação antes de cobrar');}
  i.idRef=await assinaturaImportacaoRigorosa(ref);aceitos.push(i);
  // A pendência é uma anotação sobre o saldo existente, nunca uma peça excluída.
  if(i.alertasOrigem.length)pendenciasOrigem.push({...i,motivoOrigem:i.alertasOrigem.join(' · ')});
 }
 const hashRigoroso=await assinaturaImportacaoRigorosa(aceitos.map(i=>[i.ref,i.qtd]).sort((a,b)=>a[0].localeCompare(b[0])));
 const qtdAceita=somar(aceitos,i=>i.qtd),qtdPendente=somar(pendenciasOrigem,i=>i.qtd),qtdBloqueada=somar(aceitos.filter(i=>i.bloqueiosOrigem.length),i=>i.qtd);
 const motivos={};for(const i of ignorados){const m=motivos[i.motivo]||(motivos[i.motivo]={linhas:0,qtd:0,categoria:i.categoria});m.linhas++;m.qtd+=i.qtd;}
 for(const i of pendenciasOrigem)for(const motivo of i.alertasOrigem){const m=motivos[motivo]||(motivos[motivo]={linhas:0,qtd:0,categoria:'incluida_com_alerta'});m.linhas+=i.linhasOrigem;m.qtd+=i.qtd;}
 if(qtdOrigem!==qtdAceita+qtdForaCadastro||assinaturaQuantidadesPorTecnico(declarados)!==assinaturaQuantidadesPorTecnico(aceitos)||assinaturaReferenciasImportacao(declarados,lido.tipo)!==assinaturaReferenciasImportacao(aceitos,lido.tipo))throw new Error('Divergência interna na soma por técnico de '+lido.nome+'. Nenhum saldo foi alterado.');
 const porTecnico={};for(const i of aceitos){const t=porTecnico[i.tid]||(porTecnico[i.tid]={matricula:i.matricula,qtd:0,linhas:0,qtdComAlerta:0,qtdBloqueada:0});t.qtd+=i.qtd;t.linhas+=i.linhasOrigem;if(i.alertasOrigem.length)t.qtdComAlerta+=i.qtd;if(i.bloqueiosOrigem.length)t.qtdBloqueada+=i.qtd;}
 const conciliacao={politica:2,qtdOrigem,qtdAceita,qtdForaCadastro,qtdPendente:0,qtdComAlerta:qtdPendente,qtdBloqueada,qtdCadastrados:qtdAceita,linhasOrigem:(lido.itens||[]).length,linhasAceitas:declarados.length,linhasForaCadastro,linhasPendentes:0,linhasQuantidadeInvalida:qtdInvalida,linhasZeradas:zeros,porTecnico,foraCadastroPorResponsavel:[...foraPorResponsavel.values()].sort((a,b)=>b.qtd-a.qtd||a.nome.localeCompare(b.nome)),motivos:Object.entries(motivos).map(([motivo,v])=>({motivo,...v}))};
 // Um relatório integral contendo apenas responsáveis fora da relação representa zero peças autorizadas.
 // A confirmação explícita do lote continua obrigatória.
 return {...lido,itens:aceitos,ignoradosRigorosos:ignorados,pendenciasOrigem,conciliacao,reconhecidos,zeros,bloqueado:false,hashRigoroso};
}
// Permite manter o vínculo se um documento opcional for preenchido ou ficar em branco,
// somente com coincidência documental inequívoca e sem mesclar chamados diferentes.
function referenciaComplementarImportacao(a,b,tipo){
 if(a.tid!==b.tid||a.regiao!==b.regiao||a.mat!==b.mat||(a.matricula||b.matricula)!==b.matricula||(a.tipoEnvio||'')!==(b.tipoEnvio||''))return false;
 if(!a.nf&&!a.remessa||!b.nf&&!b.remessa)return false;
 if(!(a.nf&&a.nf===b.nf||a.remessa&&a.remessa===b.remessa))return false;
 for(const k of ['nf','remessa','chamado',...(tipo==='usadas'?['dataFT']:[])])if(a[k]&&b[k]&&a[k]!==b[k])return false;
 return true;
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
 const vistos=new Set(),novasPorRef=new Map(),antUsados=new Set();
 const atuais=lido.itens;
 const livresAnt=[...porRef.values()].filter(x=>!atuais.some(i=>i.ref===x.ref));
 const livresNovos=atuais.filter(x=>!porRef.has(x.ref));
 for(const i of atuais){
  let ant=porRef.get(i.ref);
  if(!ant){const candidatos=livresAnt.filter(x=>referenciaComplementarImportacao(x,i,tipo));if(candidatos.length===1&&livresNovos.filter(x=>referenciaComplementarImportacao(candidatos[0],x,tipo)).length===1)ant=candidatos[0];}
  if(ant)antUsados.add(ant.ref);
  const leg=legados.filter(u=>u.tid===i.tid&&u.mat===i.mat&&(tipo==='novas'?u.tipoEnvio===i.tipoEnvio:u.nf===i.nf&&u.remessa===i.remessa&&u.chamado===i.chamado&&(tipo!=='usadas'||(u.dataFT||'')===(i.dataFT||''))));
  const candidato=leg.length===1&&lido.itens.filter(x=>x.tid===i.tid&&x.mat===i.mat&&(tipo==='novas'?x.tipoEnvio===i.tipoEnvio:x.ref===i.ref)).length===1&&leg[0].qtd===i.qtd?leg[0]:null;
  if(candidato)vistos.add(candidato);
  const historico=revisoes.filter(r=>r.tipo===tipo&&r.motivo==='saida'&&(r.ref===i.ref||referenciaComplementarImportacao(r,i,tipo)));
  if((!ant&&historico.length)||(ant&&i.qtd>ant.qtd&&historico.length))reentradas.push({tecnico:i.tecNome,regiao:R,tipo,mat:i.mat,chamado:i.chamado,nf:i.nf,remessa:i.remessa,qtd:i.qtd,antes:ant?.qtd||0});
  const continua=ant&&i.qtd<=ant.qtd;
  const episodio=continua?ant.episodio||lote:lote;
  const k=continua?ant.k:'p-'+i.idRef+'-'+episodio;
  const linha={k,ref:i.ref,idRef:i.idRef,episodio,tid:i.tid,matricula:i.matricula,regiao:R,mat:i.mat,nf:i.nf,remessa:i.remessa,chamado:i.chamado,desde:continua?ant.desde:candidato?.desde||hoje,qtd:i.qtd,linhasOrigem:i.linhasOrigem||1,alertasOrigem:i.alertasOrigem||[],
    ...(tipo==='novas'?{tipoEnvio:i.tipoEnvio,linhas:i.linhasOrigem||1}:{dataFT:i.dataFT||null,tipoEnvio:i.tipoEnvio||'',matSol:i.matSol||'',qtdUso:Math.max(i.qtd,ant?.qtdUso||0)})};
  // Perdas legadas ou não atribuíveis a uma referência exata bloqueiam cobrança; nunca redistribuir a perda.
  const perdidas=ativosExtravios.filter(p=>p.tid===i.tid&&p.regiao===R&&p.mat===i.mat&&p.tipo===tipo);
  const bloqueios=[...(i.bloqueiosOrigem||[])];if(perdidas.length)bloqueios.push('Há extravio ativo deste material; conferir antes de cobrar');
  if(bloqueios.length)linha.bloqueioCobranca=bloqueios.join(' · ');
  novas.push(linha);novasPorRef.set(ant?.ref||i.ref,linha);
 }
 for(const i of legados)if(!vistos.has(i))conferencias.push(dadosSaidaRigorosa(i,tipo,lote,hoje,agoraS,'legado',i.qtd,0));
 for(const [ref,ant] of porRef){
  const saldo=novasPorRef.get(ref)?.qtd||0,qtd=Math.max(0,ant.qtd-saldo);
  // Uma referência incompleta na foto atual não prova que a anterior saiu.
  const inconclusiva=!!ant.bloqueioCobranca||novasPorRef.get(ref)?.bloqueioCobranca||(!antUsados.has(ref)&&atuais.some(i=>referenciaComplementarImportacao(ant,i,tipo)));
  if(qtd)conferencias.push(dadosSaidaRigorosa(ant,tipo,lote,hoje,agoraS,inconclusiva?'referencia_incompleta_anterior':'saida',qtd,saldo));
 }
 if(assinaturaQuantidadesPorTecnico(novas)!==assinaturaQuantidadesPorTecnico(lido.itens)||assinaturaReferenciasImportacao(novas,tipo)!==assinaturaReferenciasImportacao(lido.itens,tipo))throw new Error('O saldo calculado não corresponde às quantidades por técnico de '+lido.nome+'. Nenhum saldo foi alterado.');
 const entradas=novas.length-antUsados.size;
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
