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
 const recibo=d.loteRigoroso?await db.doc('importacoes/'+d.loteRigoroso).get():null;
 console.log('AUDITORIA_IMPORTACAO '+JSON.stringify({versaoEstoque:d.versao||0,versaoPortal:p.versao||0,integridade:d.integridade||0,revisaoCadastro:rev.data()?.revisao||0,revisaoValidada:d.revisaoCadastro??null,totalPlanilhas:refs.length,totalPartes,bytesCadastro:bytes(cad.data()),bytesCatalogo:bytes(cat.data()),bytesIndice:bytes(d),ultimoLote:ultimo?{em:ultimo.em,versao:ultimo.versaoIndice??null,desfeito:!!ultimo.desfeito,arquivos:(ultimo.arquivos||[]).length}:null,reciboIndiceConfere:recibo?recibo.exists&&recibo.data().versaoIndice===d.versao:null,manutencao:(await db.doc('manutencao/limpeza-pecas').get()).exists}));
}catch(e){console.error('Não foi possível concluir a auditoria somente leitura.');process.exitCode=1;}
