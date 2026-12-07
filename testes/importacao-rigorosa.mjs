import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {webcrypto} from 'node:crypto';
const ctx=vm.createContext({crypto:webcrypto,TextEncoder,TextDecoder,console,Date,Map,Set,structuredClone,Uint8Array,ArrayBuffer});
const src=f=>fs.readFileSync('src/js/'+f,'utf8');
vm.runInContext(src('00-util.js')+'\n'+src('10-leitura.js')+'\n'+src('38-integridade-importacao.js')+'\n'+src('38-sincronizacao-cadastros.js'),ctx);
const result=await vm.runInContext(`(async()=>{
 const p=(nome,matricula,regiao='PR',ativo=true,area='tecnico')=>({nome,matricula,id:matricula,regiao,ativo,area});
 const a=autorizacoesImportacao([p('ANA TESTE','001'),p('BIA TESTE','002','SC'),p('DESLIGADO TESTE','003','PR',false),p('HOMONIMO TESTE','004'),p('HOMONIMO TESTE','005'),p('GESTOR TESTE','006','PR',true,'gestao')],[],{});
 const i=(tecNome,chamado='1001',extra={})=>({tecNome,mat:'123',nf:'NF1',remessa:'REM1',chamado,tipoEnvio:'PP',qtd:2,dataFT:'2025-11-03 10:30',...extra});
 const f=async(itens,tipo='novas',regiao='PR')=>analisarRelatorioRigoroso({tipo,regiao,itens},a);
 const r=await f([i('ANA TESTE'),i('ANA TESTE','1002'),i('9999'),i('BIA TESTE'),i('DESLIGADO TESTE'),i('GESTOR TESTE'),i('ANA TESTE',''),i('ANA TESTE','1003',{nf:'',remessa:'',qtd:1}),i('ANA TESTE','1004'),i('ANA TESTE','1004')]);
 const primeira=await compararFotoRigorosa(r,'2025-12-01','2025-12-01 10:00','L1',{novas:[],usadas:[],rmdf:[]},a);
 const r2=await f([i('ANA TESTE','1002'),i('ANA TESTE','1001',{qtd:1}),i('ANA TESTE','1003',{nf:'',remessa:'',qtd:1}),i('ANA TESTE',''),i('ANA TESTE','1004'),i('ANA TESTE','1004')]);
 const segunda=await compararFotoRigorosa(r2,'2025-12-02','2025-12-02 10:00','L2',{novas:primeira.linhas},a);
 const r3=await f([i('ANA TESTE','1001',{qtd:2}),i('ANA TESTE','1002'),i('ANA TESTE','1003',{nf:'',remessa:'',qtd:1}),i('ANA TESTE',''),i('ANA TESTE','1004'),i('ANA TESTE','1004')]);
 const terceira=await compararFotoRigorosa(r3,'2025-12-03','2025-12-03 10:00','L3',{novas:segunda.linhas},a,segunda.conferencias);
 const incompleta=await f([i('ANA TESTE','',{mat:'99',nf:'NF99',remessa:'R99',qtd:2})]);
 const fotoIncompleta=await compararFotoRigorosa(incompleta,'2025-12-01','2025-12-01 10:00','LX',{novas:[]},a);
 const complementada=await f([i('ANA TESTE','12345',{mat:'99',nf:'NF99',remessa:'R99',qtd:2})]);
 const inconclusiva=await compararFotoRigorosa(complementada,'2025-12-02','2025-12-02 10:00','LI',{novas:fotoIncompleta.linhas},a);
 let homonimo=false,invalida=false;
 try{await f([i('HOMONIMO TESTE')]);}catch{homonimo=true;}
 try{await f([i('ANA TESTE','123',{qtd:-1})]);}catch{invalida=true;}
 const semDocs=await f([i('ANA TESTE','',{nf:'',remessa:'',qtd:4})]);
 const fotoSemDocs=await compararFotoRigorosa(semDocs,'2025-12-01','2025-12-01 10:00','LD',{novas:[]},a);

 const central=autorizacoesImportacao([p('ANA TESTE','001'),p('BIA TESTE','002','SC')],[],{ANA:{nome:'ANA TESTE',regiao:'PR',pessoaId:'001',matricula:'001',pessoaSincronizada:true,pessoaAtiva:true},ANA_LEGADA:{nome:'ANA TESTE',regiao:'PR',pessoaSincronizada:false,pessoaAtiva:false}});
 const usada=await f([i('ANA TESTE','1001',{tipoEnvio:''}),i('ANA TESTE','1002',{dataFT:'',tipoEnvio:''})],'usadas');
 const rmdf=await f([i('ANA TESTE','1001',{dataFT:'',tipoEnvio:''})],'rmdf');
 const trocada=await f([i('ANA TESTE','1001')],'novas','SC');
 const zero=await f([i('9999')]);
 return {refsConferem:assinaturaReferenciasImportacao(r.itens,'novas')===assinaturaReferenciasImportacao(primeira.linhas,'novas'),refsDetectamChamado:assinaturaReferenciasImportacao(primeira.linhas,'novas')!==assinaturaReferenciasImportacao(primeira.linhas.map((i,n)=>n===0?{...i,chamado:'ALTERADO'}:i),'novas'),refsDetectamMaterial:assinaturaReferenciasImportacao(primeira.linhas,'novas')!==assinaturaReferenciasImportacao(primeira.linhas.map((i,n)=>n===0?{...i,mat:'ALTERADO'}:i),'novas'),foraDetalhado:somar(r.conciliacao.foraCadastroPorResponsavel,x=>x.qtd),homonimo,invalida,complementoPreservado:inconclusiva.linhas[0].k===fotoIncompleta.linhas[0].k,complementoChamado:inconclusiva.linhas[0].chamado,semDocs:fotoSemDocs.linhas[0].qtd,semDocsBloqueio:!!fotoSemDocs.linhas[0].bloqueioCobranca,ppSemChamado:primeira.linhas.find(i=>!i.chamado).qtd,ppCobravel:!primeira.linhas.find(i=>!i.chamado).bloqueioCobranca,duplicata:primeira.linhas.find(i=>i.chamado==='1004').qtd,conciliacao:r.conciliacao,pendentes:r.pendenciasOrigem.length,inconclusiva:inconclusiva.conferencias.map(i=>i.motivo),central:Object.keys(central.autorizados),autorizados:Object.keys(a.autorizados).length,aceitos:r.itens.length,ignorados:r.ignoradosRigorosos.length,chaves:new Set(primeira.linhas.map(x=>x.k)).size,saidas:segunda.conferencias,dev:segunda.devolvidas.length,continuou:primeira.linhas.find(x=>x.chamado==='1001').k===segunda.linhas.find(x=>x.chamado==='1001').k,reentrada:terceira.reentradas.length,novo:terceira.linhas.find(x=>x.chamado==='1001').k!==segunda.linhas.find(x=>x.chamado==='1001').k,usada:usada.itens.length,rmdf:rmdf.itens.length,diferentes:usada.itens[0].ref!==rmdf.itens[0].ref,trocada:trocada.itens.length,zero:zero.bloqueado};
})()`,ctx);
assert.equal(result.refsConferem,true);assert.equal(result.refsDetectamChamado,true);assert.equal(result.refsDetectamMaterial,true);assert.equal(result.foraDetalhado,8);
assert.equal(result.autorizados,2);assert.equal(result.aceitos,5);assert.equal(result.ignorados,4);assert.equal(result.chaves,5);
assert.equal(result.saidas.length,1);assert.equal(result.saidas[0].qtd,1);assert.equal(result.saidas[0].status,'pendente');assert.equal(result.dev,0);assert.equal(result.continuou,true);assert.equal(result.reentrada,1);assert.equal(result.novo,true);assert.equal(result.usada,2);assert.equal(result.rmdf,1);assert.equal(result.diferentes,true);assert.equal(result.trocada,0);assert.equal(result.zero,false);
assert.equal(result.conciliacao.qtdOrigem,19);assert.equal(result.conciliacao.qtdAceita,11);assert.equal(result.conciliacao.qtdPendente,0);assert.equal(result.conciliacao.qtdComAlerta,6);assert.equal(result.conciliacao.qtdForaCadastro,8);assert.equal(result.conciliacao.qtdCadastrados,11);assert.equal(result.pendentes,2);assert.deepEqual(Array.from(result.inconclusiva),[]);assert.equal(result.homonimo,true);assert.equal(result.invalida,true);assert.equal(result.complementoPreservado,true);assert.equal(result.complementoChamado,'12345');assert.equal(result.semDocs,4);assert.equal(result.semDocsBloqueio,true);assert.equal(result.ppSemChamado,2);assert.equal(result.ppCobravel,true);assert.equal(result.duplicata,4);assert.deepEqual(Array.from(result.central),['PR--ANA']);
console.log('Importação rigorosa: cadastro, homônimos, CC, PP, duplicatas, baixa parcial, reentrada e isolamento validados.');
