// Execução única autorizada: somente cria fichas privadas ausentes e preserva todos os ciclos.
import {readFile} from 'node:fs/promises';
import {initializeApp,cert} from 'firebase-admin/app';
import {getFirestore,FieldValue} from 'firebase-admin/firestore';
import {planejarNormalizacao} from './normalizacao-pessoas.mjs';
try {
 const cfg=JSON.parse(await readFile(new URL('../firebase-config.json',import.meta.url),'utf8')),cred=JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT||'{}');
 if(cred.project_id!==cfg.projectId||process.env.NORMALIZAR_PESSOAS_AUTORIZACAO!=='fichas-legadas-2026-12-06')throw new Error('Autorização incompatível.');
 const db=getFirestore(initializeApp({credential:cert(cred),projectId:cfg.projectId}));
 const resultado=await db.runTransaction(async tx=>{
  const [p,f,alias,ctrl,rev,manut]=await Promise.all([tx.get(db.collection('pessoas')),tx.get(db.collection('ferias')),tx.get(db.collection('matriculas_pessoas')),tx.get(db.doc('seguranca/controle')),tx.get(db.doc('cadastro/controle_pessoas')),tx.get(db.doc('manutencao/limpeza-pecas'))]);
  if(manut.exists)throw new Error('Manutenção ativa.');
  const email=ctrl.data()?.administradorPrincipal;if(!email)throw new Error('Administrador principal indisponível.');
  const rows=s=>s.docs.map(d=>({...d.data(),id:d.id}));
  const plano=planejarNormalizacao(rows(p),rows(f),rows(alias));
  if(plano.aCriar.length>100)throw new Error('Quantidade excede o escopo de normalização.');
  // A criação usa as mesmas identidades da fonte legada, sem deduzir área ou criar cadastro de estoque.
  for(const x of plano.aCriar)tx.create(db.doc('pessoas/'+x.id),{...x.dados,atualizadoPor:{uid:'normalizacao-cadastro',email},atualizadoEm:FieldValue.serverTimestamp()});
  if(plano.aCriar.some(x=>x.dados.area==='tecnico'&&x.dados.ativo))tx.set(db.doc('cadastro/controle_pessoas'),{revisao:(rev.data()?.revisao||0)+1});
  return {criadas:plano.aCriar.length,semArea:plano.aCriar.filter(x=>!x.dados.area).length,pendencias:plano.pendencias.length};
 });
 console.log('NORMALIZACAO_CADASTROS '+JSON.stringify(resultado));
}catch(e){console.error('Normalização não concluída; nenhuma gravação parcial foi confirmada.');process.exitCode=1;}
