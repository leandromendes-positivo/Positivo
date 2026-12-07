// Auditoria somente leitura. Não imprime nomes, matrículas, identificadores ou documentos.
import {readFile} from 'node:fs/promises';
import {initializeApp,cert} from 'firebase-admin/app';
import {getFirestore} from 'firebase-admin/firestore';
try{
const cfg=JSON.parse(await readFile(new URL('../firebase-config.json',import.meta.url),'utf8'));
const cred=JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT||'{}');
if(cred.project_id!==cfg.projectId)throw new Error('Credencial incompatível.');
const db=getFirestore(initializeApp({credential:cert(cred),projectId:cfg.projectId}));
const [p,f,c,ep,et]=await Promise.all([db.collection('pessoas').get(),db.collection('ferias').get(),db.doc('cadastro/tecnicos').get(),db.collection('equipamentos_pessoas').get(),db.collection('equipamentos_tecnicos').get()]);
const norm=v=>String(v??'').trim().toUpperCase(),nome=v=>norm(v).normalize('NFD').replace(/\p{M}/gu,'').replace(/\s+/g,' ');
const equipe=new Map(),privados=new Set(),matriculas=new Map(),legados=new Set();
for(const d of [...f.docs].sort((a,b)=>Number(!!b.data().arquivado)-Number(!!a.data().arquivado)||String(a.data().ciclo||'').localeCompare(String(b.data().ciclo||'')))){const x=d.data(),id=norm(x.matricula);if(!id)continue;legados.add(id);equipe.set(id,{id,nome:x.nome,regiao:norm(x.regiao).match(/^[A-Z]{2}\b/)?.[0]||'',area:x.area||'',ativo:!x.arquivado});}
let chavesDivergentes=0,camposAusentes=0;
const campos=['nome','matricula','regiao','area','localidade','ativo','nascimento','admissao','email','telefone','cep','logradouro','numero','complemento','bairro','cidade','estado'];
for(const d of p.docs){const x=d.data();if(d.id!==norm(x.matricula)){chavesDivergentes++;continue;}privados.add(d.id);if(campos.some(k=>!Object.hasOwn(x,k)))camposAusentes++;equipe.set(d.id,{...x,id:d.id,regiao:norm(x.regiao)});}
const cadastro=Object.entries(c.data()?.t||{}),nomes=new Map(),pessoal=new Set(ep.docs.map(d=>d.id)),operacional=new Set(et.docs.map(d=>d.id));
for(const x of equipe.values()){const mat=norm(x.matriculaAtual||x.id);matriculas.set(mat,(matriculas.get(mat)||0)+1);const k=x.regiao+'|'+nome(x.nome);nomes.set(k,(nomes.get(k)||0)+1);}
let semVinculo=0,ambiguos=0,duploPatrimonio=0,semArea=0,semCentro=0,matriculaInvalida=0,ativos=0;
for(const x of equipe.values()){
 if(x.ativo)ativos++;
 if(!['tecnico','administrativo'].includes(x.area))semArea++;
 if(!['PR','SC','RS'].includes(x.regiao))semCentro++;
 if(!/^[A-Z0-9_-]{1,40}$/.test(x.id))matriculaInvalida++;
 const porMat=cadastro.filter(([id,t])=>norm(t.matricula)===x.id);
 const porNome=cadastro.filter(([id,t])=>t.regiao===x.regiao&&nome(t.nome)===nome(x.nome)&&!t.matricula);
 const valido=porMat.length===1?porMat:porMat.length===0&&nomes.get(x.regiao+'|'+nome(x.nome))===1&&porNome.length===1?porNome:[];
 if(x.area==='tecnico'&&!valido.length){semVinculo++;if(porMat.length>1||porNome.length>1||nomes.get(x.regiao+'|'+nome(x.nome))>1)ambiguos++;}
 if(valido.length&&pessoal.has(x.id)&&operacional.has(valido[0][0]))duploPatrimonio++;
}
console.log('AUDITORIA_CADASTROS '+JSON.stringify({total:equipe.size,ativos,fichasPrivadas:privados.size,apenasFerias:[...legados].filter(id=>!privados.has(id)).length,camposAusentes,chavesDivergentes,matriculasDuplicadas:[...matriculas.values()].filter(n=>n>1).length,semArea,semCentro,matriculaInvalida,semVinculo,ambiguos,duploPatrimonio,registrosEquipamentosPessoais:pessoal.size,registrosEquipamentosOperacionais:operacional.size}));
}catch(e){console.error('Auditoria não concluída. Nenhum dado foi alterado.');process.exitCode=1;}
