// Diagnóstico somente leitura; não inclui nomes, materiais, arquivos ou dados pessoais nos logs.
import {readFile} from 'node:fs/promises';
import {initializeApp,cert} from 'firebase-admin/app';
import {getFirestore} from 'firebase-admin/firestore';
try{
 const cfg=JSON.parse(await readFile(new URL('../firebase-config.json',import.meta.url),'utf8')),cred=JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT||'{}');
 if(cred.project_id!==cfg.projectId)throw new Error('Projeto incompatível.');
 const db=getFirestore(initializeApp({credential:cert(cred),projectId:cfg.projectId}));
 const [idx,portal,rev,cad,cat,imps]=await Promise.all([db.doc('dados/indice').get(),db.doc('portal/controle').get(),db.doc('cadastro/controle_pessoas').get(),db.doc('cadastro/tecnicos').get(),db.doc('dados/catalogo').get(),db.collection('importacoes').orderBy('em','desc').limit(3).get()]);
 const d=idx.data()||{},p=portal.data()||{},refs=Object.values(d.arquivos||{}).filter(x=>x?.gen);
 const bytes=x=>Buffer.byteLength(JSON.stringify(x||{}),'utf8');
 const ultimo=imps.docs[0]?.data();
 const totalPartes=refs.reduce((s,x)=>s+(x.partes||0),0);
 const cadastros=cad.data()?.t||{},autorizados=d.autorizados||{},bloqueados=d.gruposBloqueados||{};
 const ativo=tid=>{const c=cadastros[tid];return !!c&&c.pessoaSincronizada===true&&c.pessoaAtiva===true&&!c.excluido;};
 const esperados={'novas:PR':'16abt11o2tl','usadas:PR':'znml07wihb','rmdf:PR':'28d5kagewea','novas:SC':'1bahu5pix50','usadas:SC':'izfh5j3c9m','rmdf:SC':'tv0qvbcsl3','novas:RS':'urabbhzbvb','usadas:RS':'20prcae47ln','rmdf:RS':'23bog9wlkwk'};
 const linhas=Object.entries(d.arquivos||{}).filter(([k,x])=>/^(novas|usadas|rmdf):(PR|SC|RS)$/.test(k)&&x?.gen);
 const dec=l=>Array.isArray(l)?l:l?.cp_lista||[];
 const grupos=await Promise.all(linhas.map(async ([chave,x])=>{
  const [tipo,regiao]=chave.split(':'),prefixo=tipo==='novas'?'n':tipo==='usadas'?'u':'r';
  const docs=await Promise.all(Array.from({length:x.partes||0},(_,i)=>db.doc('dados/'+prefixo+'-'+regiao+'-'+x.gen+'-'+i).get()));
  let qtd=0,visivel=0,semRef=0,fora=0,excluidaLimite=0,regiaoDivergente=0;
  for(const doc of docs)for(const l of doc.data()?.itens||[]){
   const a=dec(l),tid=a[tipo==='novas'?0:1],q=Number(a[tipo==='novas'?3:7])||0,meta=a[tipo==='novas'?7:13]||{};
   qtd+=q;if(!meta.ref)semRef+=q;
   if(!ativo(tid))fora+=q;
   if(cadastros[tid]?.regiao!==regiao)regiaoDivergente+=q;
   if(d.integridade!==1||(!bloqueados[chave]&&meta.ref&&meta.matricula&&autorizados[regiao+'--'+tid]===meta.matricula))visivel+=q;
  }
  return {chave,hashConfere:x.hash===esperados[chave],qtdIndice:x.qtd,qtdGravada:qtd,visivel,semRef,fora,regiaoDivergente,bloqueado:!!bloqueados[chave],partesAusentes:docs.filter(x=>!x.exists).length};
 }));
 const lotes=imps.docs.map(doc=>{const x=doc.data();return {em:x.em,versao:x.versaoIndice??null,integridade:x.integridade||0,arquivos:(x.arquivos||[]).map(r=>{
   const motivos={};for(const i of r.ignoradasDetalhes||[]){const k=i.motivo||'desconhecido';motivos[k]=(motivos[k]||0)+(i.qtd||0);}
   const chave=r.tipo+':'+r.regiao;
   return {chave,hashConfere:r.hash===esperados[chave],linhas:r.linhas,qtd:r.qtd,ignoradas:r.ignoradas||0,qtdIgnorada:r.qtdIgnorada||0,saidasConferencia:r.saidasConferenciaQtd||0,bloqueado:!!r.bloqueado,amostraMotivos:motivos};
 })};});
 console.log('AUDITORIA_SALDOS '+JSON.stringify({grupos,lotes}));

 const recibo=d.loteRigoroso?await db.doc('importacoes/'+d.loteRigoroso).get():null;
 console.log('AUDITORIA_IMPORTACAO '+JSON.stringify({versaoEstoque:d.versao||0,versaoPortal:p.versao||0,integridade:d.integridade||0,revisaoCadastro:rev.data()?.revisao||0,revisaoValidada:d.revisaoCadastro??null,totalPlanilhas:refs.length,totalPartes,bytesCadastro:bytes(cad.data()),bytesCatalogo:bytes(cat.data()),bytesIndice:bytes(d),ultimoLote:ultimo?{em:ultimo.em,versao:ultimo.versaoIndice??null,desfeito:!!ultimo.desfeito,arquivos:(ultimo.arquivos||[]).length}:null,reciboIndiceConfere:recibo?recibo.exists&&recibo.data().versaoIndice===d.versao:null,manutencao:(await db.doc('manutencao/limpeza-pecas').get()).exists}));
}catch(e){console.error('Não foi possível concluir a auditoria somente leitura.');process.exitCode=1;}
