import {atenderContas,authAdministrativa,credencialLiberada} from './contas.mjs';
import {firestoreREST,tokenServico} from './firestore.mjs';
import {transporteEmail} from './email.mjs';
import {processarAniversarios} from '../aviso/aniversarios.mjs';
import {processarTestesFerias} from '../aviso/testes-ferias.mjs';
import {createHash} from 'node:crypto';
import {manutencaoAtiva} from '../aviso/escopo-operacao.mjs';
import {hojeBrasilia} from '../aviso/data-brasilia.mjs';
import {processarLembretes,destinatariosLembretes} from '../aviso/lembretes-ferias.mjs';
// Cache somente da credencial de serviço, nunca de permissões ou de tokens do usuário.
let credencialContasCache=null;
async function tokenContas(cred){
 const chave=createHash('sha256').update(JSON.stringify([cred.project_id,cred.client_email,cred.private_key])).digest('hex');
 if(credencialContasCache?.chave===chave&&credencialContasCache.expira>Date.now())return credencialContasCache.promessa;
 const entrada={chave,expira:Date.now()+5*60000,promessa:null};
 entrada.promessa=tokenServico(cred,fetch,'https://www.googleapis.com/auth/cloud-platform').catch(e=>{if(credencialContasCache===entrada)credencialContasCache=null;throw e;});
 credencialContasCache=entrada;return entrada.promessa;
}
export function origemPermitida(req,env){
 try{return new URL(env.PAINEL_URL).origin===req.headers.get('Origin')&&new URL(env.PAINEL_URL).protocol==='https:';}catch{return false;}
}
export async function autenticar(req,env,db,fetcher=fetch){
 const bearer=req.headers.get('Authorization')||'';
 if(!/^Bearer [A-Za-z0-9_.-]{1,10000}$/.test(bearer))throw new Error('Não autorizado');
 const idToken=bearer.slice(7);
 const r=await fetcher('https://identitytoolkit.googleapis.com/v1/accounts:lookup?key='+encodeURIComponent(env.FIREBASE_API_KEY),{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({idToken}),signal:AbortSignal.timeout(10000)});
 if(!r.ok)throw new Error('Não autorizado');
 const u=(await r.json()).users?.[0];
 // A API verifica assinatura/expiração; as claims só são lidas após essa validação.
 const claims=JSON.parse(Buffer.from(idToken.split('.')[1],'base64url').toString());
 if(!u?.localId||u.disabled||!u.emailVerified||claims.sub!==u.localId||claims.aud!==env.FIREBASE_PROJECT_ID||claims.iss!==`https://securetoken.google.com/${env.FIREBASE_PROJECT_ID}`||!Number.isFinite(claims.auth_time)||claims.auth_time<Number(u.validSince||0))throw new Error('Não autorizado');
 const email=u.email?.toLowerCase();if(!email||email.includes('/'))throw new Error('Não autorizado');
 const conexao=typeof db==='function'?await db():db;
 const perfil=(await conexao.doc('usuarios/'+email).get()).data();
 if(!perfil?.ativo||!['usuario','administrador'].includes(perfil.perfil))throw new Error('Não autorizado');
 if(!await credencialLiberada(conexao,{uid:u.localId,email,claims,usuario:u}))throw new Error('Não autorizado');
 return {uid:u.localId,email};
}
export function limitarTeste(db,uid){
 return {...db,collection:p=>p==='testes_lembretes_ferias'?{get:async()=>{
  const s=await db.doc(p+'/'+uid).get();return {docs:s.exists?[s]:[]};
 }}:db.collection(p)};
}
// Faz o processamento completo só quando o dia, as preferências elegíveis ou
// a programação mudam. A revisão usa uma consulta de 1 documento e uma contagem.
export async function deveProcessarLembretes(db,agora=new Date()){
 const hoje=hojeBrasilia(agora),horario=new Intl.DateTimeFormat('en-GB',{timeZone:'America/Sao_Paulo',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(agora);
 const grupos=await destinatariosLembretes(db);
 const elegiveis=[...grupos].map(([email,inscricoes])=>[email,inscricoes.filter(s=>horario>=(s.horario||'07:55')).map(s=>[s.id,s.versao||0,s.horario||'07:55',s.antecedencia||10]).sort()]).filter(([,i])=>i.length).sort();
 if(!elegiveis.length)return null;
 const ref=db.doc('operacoes_lembretes_ferias/cloudflare-agendamento');
 const [revisao,ultimo]=await Promise.all([db.revisaoFerias(),ref.get()]);
 const assinatura=createHash('sha256').update(JSON.stringify(['alteracoes-v1',hoje,elegiveis,revisao])).digest('hex');
 return ultimo.data()?.assinatura===assinatura?null:{ref,assinatura,hoje,horario};
}
async function abrir(env){
 const cred=JSON.parse(env.FIREBASE_SERVICE_ACCOUNT||'null');
 if(!cred||cred.project_id!==env.FIREBASE_PROJECT_ID)throw new Error('Projeto inválido');
 return {db:firestoreREST(env.FIREBASE_PROJECT_ID,await tokenServico(cred)),transporte:transporteEmail(env),remetente:env.EMAIL_REMETENTE,painel:env.PAINEL_URL};
}
async function disponivel(env,servico){
 if(env.ATIVAR_SERVICO!=='true')throw new Error('Serviço não ativado');
 if(await manutencaoAtiva(servico.db))throw new Error('Serviço em manutenção.');
 const painel=new URL(env.PAINEL_URL),worker=new URL(env.WORKER_URL);
 if(painel.protocol!=='https:'||worker.protocol!=='https:'||worker.pathname!=='/'||worker.search||worker.hash)throw new Error('URL inválida');
 await servico.transporte.verify();
 await servico.db.doc('servicos/lembretes-ferias').set({executor:'cloudflare',endpointTeste:worker.origin+'/testar',habilitado:true,motivo:'disponivel',verificadoEm:new Date().toISOString()},{merge:true});
}
export default {
 async fetch(req,env,ctx){
  if(!origemPermitida(req,env))return new Response(null,{status:403});
  const headers={'Access-Control-Allow-Origin':new URL(env.PAINEL_URL).origin,'Access-Control-Allow-Methods':'POST, OPTIONS','Access-Control-Allow-Headers':'Authorization, Content-Type','Vary':'Origin','Cache-Control':'no-store'};
  const caminho=new URL(req.url).pathname;
  if(!['/testar','/contas/situacao','/contas/primeiro-acesso','/contas/temporaria','/contas/recuperar','/contas/redefinir'].includes(caminho))return new Response(null,{status:404,headers});
  if(req.method==='OPTIONS')return new Response(null,{status:204,headers});
  if(req.method!=='POST')return new Response(null,{status:405,headers});
  if(caminho.startsWith('/contas/'))return atenderContas(req,env,async()=>{
   const cred=JSON.parse(env.FIREBASE_SERVICE_ACCOUNT||'null');if(cred?.project_id!==env.FIREBASE_PROJECT_ID)throw new Error('Projeto inválido');
   const token=await tokenContas(cred);
   return {db:firestoreREST(env.FIREBASE_PROJECT_ID,token),authAdmin:authAdministrativa(env.FIREBASE_PROJECT_ID,token),transporte:{sendMail:mensagem=>transporteEmail(env).sendMail(mensagem)},remetente:env.EMAIL_REMETENTE};
  },headers,ctx);
  if(env.ATIVAR_SERVICO!=='true')return Response.json({erro:'Serviço ainda não ativado'},{status:503,headers});
  // O endpoint não aceita destinatário nem UID no corpo. Usa somente o pedido
  // que as regras do Firestore já autorizaram para a própria conta.
  let servico,identidade;
  try{identidade=await autenticar(req,env,async()=>{servico=await abrir(env);return servico.db;});}catch{return Response.json({erro:'Acesso não autorizado ou serviço indisponível'},{status:403,headers});}
  const processamento=(async()=>{
  try{
   const assinatura=(await servico.db.doc('lembretes_ferias/'+identidade.uid).get()).data();
   if(assinatura?.titular!==identidade.email||assinatura.uid!==identidade.uid)return Response.json({erro:'Salve sua inscrição antes de testar'},{status:403,headers});
   await servico.transporte.verify();
   const resultado=await processarTestesFerias({...servico,db:limitarTeste(servico.db,identidade.uid)},true);
   return Response.json({processado:true,enviados:resultado.enviados},{headers});
  }catch{return Response.json({erro:'Não foi possível confirmar o envio. Consulte o status no painel.'},{status:503,headers});}
  })();
  ctx?.waitUntil(processamento);return processamento;
 },
 async scheduled(_evento,env){
  if(env.ATIVAR_SERVICO!=='true')return;
  let servico;
  try{
  servico=await abrir(env);
  await disponivel(env,servico);
  await processarTestesFerias(servico,true);
  try { await processarAniversarios(servico); } catch(e) { console.error('Processamento de aniversários indisponível'); }
  const janela=await deveProcessarLembretes(servico.db);
  if(!janela)return;
  const resultado=await processarLembretes({...servico,hoje:janela.hoje,horario:janela.horario,painel:env.PAINEL_URL.replace(/\/$/,'')+'/'});
  if(!resultado.falhas&&!resultado.pendentes)await janela.ref.set({assinatura:janela.assinatura,processadoEm:new Date().toISOString()});
  await servico.db.doc('servicos/lembretes-ferias').set({ultimoProcessamento:new Date().toISOString(),ultimaExecucaoSemFalhas:!resultado.falhas&&!resultado.pendentes},{merge:true});
  }catch{
   if(servico)try{await servico.db.doc('servicos/lembretes-ferias').set({habilitado:false,ultimaExecucaoSemFalhas:false,motivo:'falha_cloudflare',verificadoEm:new Date().toISOString()},{merge:true});}catch{}
   throw new Error('Serviço Cloudflare indisponível. Confira a configuração e os registros privados de envio.');
  }
 }
};
