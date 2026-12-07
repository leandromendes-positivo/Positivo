// Atualização autorizada dos cadastros existentes. Nenhuma alteração de estoque, usuários, direitos ou equipamentos.
import {readFile} from 'node:fs/promises';
import vm from 'node:vm';
import {randomUUID,createHash} from 'node:crypto';
import {initializeApp,cert} from 'firebase-admin/app';
import {getFirestore,FieldValue} from 'firebase-admin/firestore';
try{
 const cfg=JSON.parse(await readFile(new URL('../firebase-config.json',import.meta.url),'utf8')),cred=JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT||'{}');
 if(cred.project_id!==cfg.projectId||process.env.SINCRONIZAR_CADASTROS_AUTORIZACAO!=='cadastros-equipe-2026-12-06')throw new Error('Autorização incompatível.');
 const db=getFirestore(initializeApp({credential:cert(cred),projectId:cfg.projectId}));
 const ctx=vm.createContext({});
 for(const arq of ['00-util.js','38-sincronizacao-cadastros.js'])vm.runInContext(await readFile(new URL('../src/js/'+arq,import.meta.url),'utf8'),ctx);
 const planoTecnicos=vm.runInContext('planejarSincronizacaoTecnicos',ctx),planoFerias=vm.runInContext('planejamentoSincronizacaoFerias',ctx),ativo=vm.runInContext('tecnicoNaRelacaoAtual',ctx);
 const alvo=process.env.ALVO_CADASTRO_SHA256||'';
 const hashNome=x=>createHash('sha256').update(String(x||'').trim().normalize('NFD').replace(/\p{M}/gu,'').replace(/\s+/g,' ').toUpperCase()).digest('hex');
 const resultado=await db.runTransaction(async tx=>{
  const cadRef=db.doc('cadastro/tecnicos'),revRef=db.doc('cadastro/controle_pessoas');
  const [p,f,cad,rev,ctrl,manut]=await Promise.all([tx.get(db.collection('pessoas')),tx.get(db.collection('ferias')),tx.get(cadRef),tx.get(revRef),tx.get(db.doc('seguranca/controle')),tx.get(db.doc('manutencao/limpeza-pecas'))]);
  if(manut.exists)throw new Error('Manutenção em andamento.');
  const email=ctrl.data()?.administradorPrincipal;if(!email)throw new Error('Administrador principal indisponível.');
  const rows=s=>s.docs.map(d=>({...d.data(),id:d.id}));
  const pessoas=rows(p),ferias=rows(f),antes=cad.data()?.t||{},t=planoTecnicos(pessoas,antes),ciclos=planoFerias(pessoas,ferias);
  if(pessoas.length>200||ciclos.length>200)throw new Error('Escopo de sincronização excedido.');
  // Conservar todos os documentos operacionais não vinculados e as chaves existentes.
  const novos=Object.keys(t.alteracoes).filter(k=>!Object.hasOwn(antes,k)).length;
  const por={uid:'sincronizacao-cadastro',email};
  if(Object.keys(t.alteracoes).length)tx.set(cadRef,{...cad.data(),t:t.cadastro});
  for(const f of ciclos){
   const d={...f.dados,versao:(f.dados.versao||0)+1,evento:randomUUID(),atualizadoEm:FieldValue.serverTimestamp(),atualizadoPor:por};
   tx.set(db.doc('ferias/'+f.id),d);tx.create(db.doc('historico_ferias/'+d.evento),d);
  }
  // Somente uma alteração cadastral de identidade exige nova validação de estoque. Não alterar o índice nem as peças.
  const identidadeAlterada=Object.entries(t.alteracoes).some(([tid,v])=>{const a=antes[tid];return !a||['nome','regiao','matricula','pessoaAtiva'].some(k=>v[k]!==a[k]&&(k!=='pessoaAtiva'||a[k]!==undefined));});
  if(identidadeAlterada)tx.set(revRef,{revisao:(rev.data()?.revisao||0)+1});
  const alvoPessoas=alvo?pessoas.filter(p=>hashNome(p.nome)===alvo):[];
  const visiveis=Object.entries(t.cadastro).filter(([tid])=>ativo(tid,t.cadastro));
  return { ...(alvo?{alvoCadastrado:alvoPessoas.length,alvoTecnicoAtivo:alvoPessoas.filter(p=>p.ativo===true&&p.area==='tecnico').length,alvoVinculado:alvoPessoas.filter(p=>!!t.vinculos[p.id]).length,alvoNaRelacao:alvoPessoas.filter(p=>t.vinculos[p.id]&&ativo(t.vinculos[p.id],t.cadastro)).length}:{}),tecnicosNaRelacao:visiveis.length,cadastrosForaDaRelacao:Object.keys(t.cadastro).length-visiveis.length,colaboradores:pessoas.length,tecnicosAtivos:t.ativos,vinculados:Object.keys(t.vinculos).length,novos,cadastrosAtualizados:Object.keys(t.alteracoes).length,semVinculo:t.pendencias.length,ciclosAtualizados:ciclos.length,totalCiclos:ferias.length,semCiclo:pessoas.filter(p=>p.ativo&&!ferias.some(f=>String(f.matricula).trim().toUpperCase()===p.id)).length,estoqueRevalidar:identidadeAlterada};
 });
 console.log('SINCRONIZACAO_CADASTROS '+JSON.stringify(resultado));
}catch(e){console.error('Sincronização não concluída. A transação não confirmou alterações parciais.');process.exitCode=1;}
