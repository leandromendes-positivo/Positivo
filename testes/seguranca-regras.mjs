// Testes adversariais das regras reais, sem usar a interface como barreira.
import { createRequire } from 'node:module';
import fs from 'node:fs';
import assert from 'node:assert/strict';
const require=createRequire(`${process.env.PW_PATH || '/workspace/positivo-tools/node_modules/playwright'}/package.json`);
const { initializeTestEnvironment,assertSucceeds,assertFails }=require('@firebase/rules-unit-testing');
const firebase=require('firebase/compat/app');require('firebase/compat/firestore');
const {getCountFromServer}=require('firebase/firestore');
const stamp=()=>firebase.firestore.FieldValue.serverTimestamp();
const env=await initializeTestEnvironment({projectId:'demo-controle-seguranca',firestore:{host:'127.0.0.1',port:8080,rules:fs.readFileSync('firestore.rules','utf8')}});
const conta=(uid,email,provider='google.com',verified=true)=>env.authenticatedContext(uid,{email,email_verified:verified,firebase:{sign_in_provider:provider}}).firestore();
const dono=conta('dono','dono@empresa.com'),operador=conta('ana','ana.silva@empresa.com','microsoft.com');
const outro=conta('rui','rui@outlook.com');
const administradorSecundario=conta('gestor','gestor@empresa.com');
const por={uid:'dono',email:'dono@empresa.com'};
const usuario=(email,perfil='usuario',principal=false)=>({email,perfil,ativo:true,principal,criadoEm:stamp(),atualizadoEm:stamp(),criadoPor:por,atualizadoPor:por});
try {
 await env.clearFirestore();
 await env.withSecurityRulesDisabled(async c=>{
  const db=c.firestore();
  await db.doc('usuarios/dono@empresa.com').set(usuario('dono@empresa.com','administrador',true));
  await db.doc('usuarios/ana.silva@empresa.com').set(usuario('ana.silva@empresa.com'));
  await db.doc('usuarios/gestor@empresa.com').set(usuario('gestor@empresa.com','administrador'));
  await db.doc('dados/indice').set({arquivos:{}});
 });
 for(const db of [env.unauthenticatedContext().firestore(),outro,conta('ana','ana.silva@empresa.com','microsoft.com',false),conta('ana','ana.silva@empresa.com','password')]) {
  await assertFails(db.doc('dados/indice').get());
  await assertFails(db.doc('usuarios/rui@outlook.com').set(usuario('rui@outlook.com','administrador')));
 }
 await assertSucceeds(operador.doc('dados/indice').get());

 // Equipamentos privados e independentes dos dados de estoque.
 await env.withSecurityRulesDisabled(async c=>{
  const db=c.firestore();await db.doc('cadastro/tecnicos').set({t:{'T-EQUIP':{nome:'Técnico fictício',regiao:'PR'}}});
  await db.doc('usuarios/excluir@empresa.com').set(usuario('excluir@empresa.com','tecnico'));
  await db.doc('usuarios/excluir@empresa.com').update({tecnicoId:'PR--T-EQUIP'});
  await db.doc('vinculos_tecnicos/PR--T-EQUIP').set({email:'excluir@empresa.com',tid:'T-EQUIP',regiao:'PR'});
 });
 const equip={tid:'T-EQUIP',notebook:{modelo:'Notebook teste',armazenamento:'SSD 256 GB',ti:'0012912',hostname:'TESTE-001'},celular:{modelo:'Celular teste',serial:'000001ABC'},versao:1,atualizadoEm:stamp(),atualizadoPor:por};
 const equipamento=dono.doc('equipamentos_tecnicos/T-EQUIP');
 await assertSucceeds(equipamento.set(equip));await assertSucceeds(equipamento.get());
 await assertFails(operador.doc('equipamentos_tecnicos/T-EQUIP').get());await assertFails(operador.doc('equipamentos_tecnicos/T-EQUIP').set(equip));
 await assertFails(conta('excluir','excluir@empresa.com').doc('equipamentos_tecnicos/T-EQUIP').get());
 await assertFails(equipamento.set({...equip,notebook:{...equip.notebook,ti:123},versao:2}));
 const equip2={...equip,notebook:{...equip.notebook,armazenamento:'512 GB'},versao:2,atualizadoEm:stamp(),atualizadoPor:{uid:'gestor',email:'gestor@empresa.com'}};
 await assertSucceeds(administradorSecundario.doc('equipamentos_tecnicos/T-EQUIP').set(equip2));
 await assertFails(equipamento.delete());assert.equal((await equipamento.get()).data().notebook.ti,'0012912');
 // Exclusão do acesso: apenas o principal, com auditoria e liberação atômica do vínculo.
 const emailExcluir='excluir@empresa.com';
 const remover=(db,autor,{vinculo=true,auditoria=true,email=emailExcluir,perfil='tecnico',tecnicoId='PR--T-EQUIP'}={})=>{
  const b=db.batch();
  if(vinculo)b.delete(db.doc('vinculos_tecnicos/PR--T-EQUIP'));
  if(auditoria)b.set(db.doc('auditoria_exclusao_usuarios/'+email),{email,perfil,ativoAnterior:true,tecnicoId,por:autor,em:stamp()});
  b.delete(db.doc('usuarios/'+email));return b.commit();
 };
 await assertFails(remover(administradorSecundario,{uid:'gestor',email:'gestor@empresa.com'}));
 await assertFails(remover(operador,{uid:'ana',email:'ana.silva@empresa.com'}));
 await assertFails(remover(dono,por,{vinculo:false}));
 await assertFails(remover(dono,por,{auditoria:false}));
 await assertFails(remover(dono,por,{email:'dono@empresa.com',perfil:'administrador',tecnicoId:'',vinculo:false}));
 await assertSucceeds(remover(dono,por));
 assert.equal((await dono.doc('usuarios/'+emailExcluir).get()).exists,false);
 assert.equal((await dono.doc('vinculos_tecnicos/PR--T-EQUIP').get()).exists,false);
 assert.equal((await dono.doc('auditoria_exclusao_usuarios/'+emailExcluir).get()).data().email,emailExcluir);
 await assertFails(administradorSecundario.doc('auditoria_exclusao_usuarios/'+emailExcluir).get());
 await assertFails(conta('excluir',emailExcluir).doc('dados/indice').get());
 assert.equal((await equipamento.get()).data().celular.serial,'000001ABC');


 const ficha={nome:'Pessoa fictícia',matricula:'123',regiao:'PR',area:'tecnico',localidade:'capital',ativo:true,nascimento:'1990-01-01',admissao:'2020-01-01',email:'',telefone:'',cep:'',logradouro:'',numero:'',complemento:'',bairro:'',cidade:'',estado:'',versao:1,atualizadoEm:stamp(),atualizadoPor:por};
 await assertSucceeds(dono.doc('pessoas/123').set(ficha));
 await assertSucceeds(dono.doc('pessoas/123').get());
 await assertFails(operador.doc('pessoas/123').get());
 await assertFails(operador.collection('pessoas').get());
 await assertFails(operador.doc('pessoas/123').set(ficha));
 await assertFails(dono.doc('pessoas/123').update({nome:'Sem versão'}));
 await assertSucceeds(dono.doc('pessoas/123').update({nome:'Pessoa atualizada',versao:2,atualizadoEm:stamp(),atualizadoPor:por}));
 await assertFails(dono.doc('pessoas/123').update({telegram:'https://t.me/teste',versao:3,atualizadoEm:stamp(),atualizadoPor:por}));
 await assertSucceeds(dono.doc('pessoas/123').update({telegram:'@tecnico_teste',versao:3,atualizadoEm:stamp(),atualizadoPor:por}));
 assert.equal((await dono.doc('pessoas/123').get()).data().telegram,'@tecnico_teste');
 await assertFails(operador.doc('pessoas/123').get());
 await assertFails(dono.doc('pessoas/123').set({...ficha,versao:4,atualizadoEm:stamp(),atualizadoPor:por}));
 await assertSucceeds(dono.doc('pessoas/123').update({telegram:'',versao:4,atualizadoEm:stamp(),atualizadoPor:por}));
 // Correção de matrícula: a chave da ficha permanece e a reserva não pode ser reutilizada.
 await assertFails(dono.doc('pessoas/123').update({matriculaAtual:'00124',versao:5,atualizadoEm:stamp(),atualizadoPor:por}));
 const alias=dono.doc('matriculas_pessoas/00124'),corrigida={matriculaAtual:'00124',versao:5,atualizadoEm:stamp(),atualizadoPor:por};
 const loteMat=dono.batch();loteMat.update(dono.doc('pessoas/123'),corrigida);
 loteMat.set(alias,{pessoa:'123',matricula:'00124',por,em:stamp()});
 loteMat.set(dono.doc('historico_matriculas/teste-matricula'),{pessoa:'123',anterior:'123',atual:'00124',por,em:stamp()});
 await assertSucceeds(loteMat.commit());
 assert.equal((await dono.doc('pessoas/123').get()).data().matricula,'123');
 assert.equal((await dono.doc('pessoas/123').get()).data().matriculaAtual,'00124');
 await assertFails(dono.doc('pessoas/00124').set({...ficha,matricula:'00124',versao:1,atualizadoEm:stamp()}));
 await assertFails(alias.delete());await assertFails(alias.update({pessoa:'outra'}));
 await assertFails(operador.doc('matriculas_pessoas/00124').get());
 await assertFails(operador.doc('historico_matriculas/teste-matricula').get());
 await assertFails(dono.doc('pessoas/123').set({...ficha,telegram:'',versao:6,atualizadoEm:stamp()}));
 await assertSucceeds(dono.doc('pessoas/123').update({matriculaAtual:'123',versao:6,atualizadoEm:stamp(),atualizadoPor:por}));
 await assertFails(dono.doc('pessoas/00124').set({...ficha,matricula:'00124',versao:1,atualizadoEm:stamp()}));
 // Equipamento vinculado à ficha privada, sem depender de cadastro de estoque.
 const {tid:_tidEquip,...eqPessoaBase}=equip;
 const eqPessoa={...eqPessoaBase,pessoaId:'123',origemFerias:'',versao:1,atualizadoEm:stamp(),atualizadoPor:por};
 const patrim=dono.doc('equipamentos_pessoas/123');
 await assertSucceeds(patrim.set(eqPessoa));await assertSucceeds(patrim.get());
 await assertFails(operador.doc('equipamentos_pessoas/123').get());
 await assertFails(operador.doc('equipamentos_pessoas/123').set(eqPessoa));
 await assertFails(dono.doc('equipamentos_pessoas/SEM-FICHA').set({...eqPessoa,pessoaId:'SEM-FICHA',atualizadoEm:stamp()}));
 await assertFails(patrim.set({...eqPessoa,pessoaId:'OUTRO',versao:2,atualizadoEm:stamp()}));
 await assertSucceeds(patrim.set({...eqPessoa,notebook:{...eqPessoa.notebook,hostname:'PC-CORRIGIDO'},versao:2,atualizadoEm:stamp()}));
 await assertFails(patrim.delete());
 // Uma ficha legada sem área pode ser completada aos poucos, sem liberar importação.
 await assertFails(dono.doc('pessoas/SEM-AREA').set({...ficha,matricula:'SEM-AREA',area:'',localidade:'',versao:1,atualizadoEm:stamp()}));
 await env.withSecurityRulesDisabled(async c=>{await c.firestore().doc('pessoas/LEGADO-AREA').set({...ficha,matricula:'LEGADO-AREA',matriculaAtual:'LEGADO-AREA',area:'',localidade:'',versao:1});});
 await assertSucceeds(dono.doc('pessoas/LEGADO-AREA').update({telefone:'41999999999',versao:2,atualizadoEm:stamp(),atualizadoPor:por}));
 await assertSucceeds(dono.doc('pessoas/LEGADO-AREA').update({area:'tecnico',versao:3,atualizadoEm:stamp(),atualizadoPor:por}));
 await assertFails(dono.doc('pessoas/LEGADO-AREA').update({area:'',versao:4,atualizadoEm:stamp(),atualizadoPor:por}));
 await assertFails(dono.doc('pessoas/123').delete());
 await assertFails(dono.doc('envios_aniversarios/2026-12-06').set({estado:'enviado'}));


 const perdaId='a'.repeat(64),e1='00000000-0000-4000-8000-000000000001',e2='00000000-0000-4000-8000-000000000002';
 const perda={id:perdaId,referencia:'referencia-teste',tipo:'usadas',tid:'ANA',regiao:'PR',mat:'100',nome:'Pessoa fictícia',descricao:'Peça fictícia',qtdOrigem:3,nf:'',remessa:'',chamado:'',desde:'2026-12-06',episodio:'L1',ativo:true,qtd:2,valorCentavos:5680,desconto:'nao',observacao:'',versao:1,evento:e1,por,em:stamp()};
 await assertFails(dono.doc('extravios/'+perdaId).set(perda));
 const lotePerda=dono.batch();lotePerda.set(dono.doc('extravios/'+perdaId),perda);lotePerda.set(dono.doc('historico_extravios/'+e1),perda);await assertSucceeds(lotePerda.commit());
 await assertSucceeds(dono.doc('extravios/'+perdaId).get());await assertFails(operador.doc('extravios/'+perdaId).get());await assertFails(operador.collection('extravios').get());
 await assertFails(dono.doc('extravios/'+perdaId).delete());await assertFails(dono.doc('historico_extravios/'+e1).delete());await assertFails(dono.doc('extravios/'+perdaId).update({valorCentavos:1}));
 const revisaoPerda={...perda,desconto:'sim',dataDesconto:'2026-12-05',versao:2,evento:e2,em:stamp()};
 const rejeitarSemData=dono.batch();const semData={...revisaoPerda,dataDesconto:''};rejeitarSemData.set(dono.doc('extravios/'+perdaId),semData);rejeitarSemData.set(dono.doc('historico_extravios/'+e2),semData);await assertFails(rejeitarSemData.commit());
 const loteRevisao=dono.batch();loteRevisao.set(dono.doc('extravios/'+perdaId),revisaoPerda);loteRevisao.set(dono.doc('historico_extravios/'+e2),revisaoPerda);await assertSucceeds(loteRevisao.commit());
 await assertSucceeds(dono.doc('historico_extravios/'+e1).get());await assertFails(operador.doc('historico_extravios/'+e1).get());
 const e3='00000000-0000-4000-8000-000000000003';
 const achada={...revisaoPerda,ativo:false,dataComunicacao:'2026-12-01',encerramento:'encontrada',tipoRetorno:'rmdf',dataEncontrada:'2026-12-06',observacao:'Encontrada',versao:3,evento:e3,em:stamp()};
 const salvarRecuperacao=(d)=>{const b=dono.batch();b.set(dono.doc('extravios/'+perdaId),d);b.set(dono.doc('historico_extravios/'+d.evento),d);return b.commit();};
 await assertFails(salvarRecuperacao({...achada,tipoRetorno:'outro'}));await assertFails(salvarRecuperacao({...achada,dataEncontrada:''}));await assertFails(salvarRecuperacao({...achada,ativo:true}));
 await assertSucceeds(salvarRecuperacao(achada));const pRecuperada=(await dono.doc('extravios/'+perdaId).get()).data();assert.equal(pRecuperada.tipoRetorno,'rmdf');assert.equal(pRecuperada.desconto,'sim');assert.equal(pRecuperada.valorCentavos,5680);assert.equal(pRecuperada.dataDesconto,'2026-12-05');
 await assertFails(operador.doc('historico_extravios/'+e3).get());await assertSucceeds(dono.doc('historico_extravios/'+e3).get());


 // E-mail/telefone do técnico são contatos operacionais, sem vínculo com usuários.
 await assertSucceeds(dono.doc('cadastro/tecnicos').set({t:{tecnico1:{nome:'Técnico fictício',email:'tecnico@empresa.com',telefone:'41999999999'}}}));
 for(const provedor of ['google.com','microsoft.com']) {
  const tecnico=conta('tecnico','tecnico@empresa.com',provedor);
  assert.equal((await assertSucceeds(tecnico.doc('usuarios/tecnico@empresa.com').get())).exists,false,'contato não cria usuário');
  await assertFails(tecnico.doc('dados/indice').get());
  await assertFails(tecnico.doc('cadastro/tecnicos').get());
  await assertFails(tecnico.doc('usuarios/tecnico@empresa.com').set(usuario('tecnico@empresa.com','administrador')));
 }
 await assertSucceeds(operador.doc('usuarios/ana.silva@empresa.com').get());
 await assertFails(operador.collection('usuarios').get());
 await assertFails(operador.doc('usuarios/dono@empresa.com').get());
 // Consultas filtradas, agregações e IDs conhecidos também não revelam cadastros a usuários comuns.
 for(const db of [operador,outro,env.unauthenticatedContext().firestore()]) {
  await assertFails(db.collection('usuarios').where('ativo','==',true).limit(1).get());
  await assertFails(db.collection('usuarios').where('email','==','dono@empresa.com').get());
  await assertFails(getCountFromServer(db.collection('usuarios')._delegate));
  await assertFails(db.doc('usuarios/gestor@empresa.com').get());
 }
 await assertSucceeds(administradorSecundario.collection('usuarios').get());
 const principal=administradorSecundario.doc('usuarios/dono@empresa.com');
 const cadastroPrincipal=(await assertSucceeds(principal.get())).data();
 const gestor={uid:'gestor',email:'gestor@empresa.com'};
 for(const alteracao of [
  {ativo:false},{perfil:'usuario'},{principal:false},{email:'troca@empresa.com'},
  {nome:'Outro nome'},{criadoEm:stamp()},{}
 ]) await assertFails(principal.update({...alteracao,atualizadoEm:stamp(),atualizadoPor:gestor}));
 await assertFails(principal.delete());
 await assertFails(principal.set({...cadastroPrincipal,ativo:false,atualizadoEm:stamp(),atualizadoPor:gestor}));
 await assertFails(principal.set({ativo:false,atualizadoEm:stamp(),atualizadoPor:gestor},{merge:true}));
 const loteProtegido=administradorSecundario.batch();
 loteProtegido.delete(principal);loteProtegido.set(principal,{...cadastroPrincipal,principal:false,atualizadoEm:stamp(),atualizadoPor:gestor});
 await assertFails(loteProtegido.commit());
 assert.deepEqual((await principal.get()).data(),cadastroPrincipal,'tentativas não alteram o cadastro principal');
 await assertFails(administradorSecundario.doc('usuarios/falso-principal@empresa.com').set({...usuario('falso-principal@empresa.com','administrador',true),criadoPor:gestor,atualizadoPor:gestor}));
 await assertFails(administradorSecundario.doc('usuarios/gestor@empresa.com').update({principal:true,atualizadoEm:stamp(),atualizadoPor:gestor}));
 await assertFails(administradorSecundario.doc('usuarios/gestor@empresa.com').update({perfil:'usuario',atualizadoEm:stamp(),atualizadoPor:gestor}));
 await assertFails(administradorSecundario.doc('usuarios/gestor@empresa.com').update({ativo:false,atualizadoEm:stamp(),atualizadoPor:gestor}));
 await assertFails(administradorSecundario.doc('seguranca/controle').set({versao:2,administradorPrincipal:'gestor@empresa.com'}));
 await assertFails(operador.doc('usuarios/ana.silva@empresa.com').update({perfil:'administrador',atualizadoEm:stamp(),atualizadoPor:{uid:'ana',email:'ana.silva@empresa.com'}}));
 // Minha conta permite apenas o próprio nome; os demais campos são protegidos no banco.
 const cadastroAntes=(await operador.doc('usuarios/ana.silva@empresa.com').get()).data();
 const minhaConta=operador.doc('usuarios/ana.silva@empresa.com');
 const nomeAtualizado=nome=>({nome,atualizadoEm:stamp(),atualizadoPor:{uid:'ana',email:'ana.silva@empresa.com'}});
 await assertSucceeds(minhaConta.update(nomeAtualizado('Ana Júlia D’Ávila')));
 const cadastroDepois=(await minhaConta.get()).data();
 assert.equal(cadastroDepois.nome,'Ana Júlia D’Ávila');
 for(const chave of ['email','perfil','ativo','principal','criadoEm','criadoPor']) assert.deepEqual(cadastroDepois[chave],cadastroAntes[chave]);
 await assertSucceeds(dono.doc('usuarios/dono@empresa.com').update({nome:'Leandro Mendes',atualizadoEm:stamp(),atualizadoPor:por}));
 for(const nome of ['', ' ', ' Ana', 'Ana ', '<img src=x>', 'Ana\nSilva', 'Ana\u0000Silva', 'A'.repeat(81), 123, null]) {
  await assertFails(minhaConta.update(nomeAtualizado(nome)));
 }
 for(const alteracao of [
  {perfil:'administrador'}, {ativo:false}, {principal:true}, {email:'outra@empresa.com'},
  {criadoEm:stamp()}, {criadoPor:{uid:'ana',email:'ana.silva@empresa.com'}}, {campoExtra:true},
  {nome:firebase.firestore.FieldValue.delete()},
  {atualizadoEm:firebase.firestore.Timestamp.fromDate(new Date('2000-01-01'))},
  {atualizadoPor:por}
 ]) await assertFails(minhaConta.update({...nomeAtualizado('Ana Silva'),...alteracao}));
 await assertFails(minhaConta.update({nome:'Sem auditoria'}));
 await assertFails(operador.doc('usuarios/dono@empresa.com').update(nomeAtualizado('Outro nome')));
 await assertSucceeds(dono.doc('usuarios/ana.silva@empresa.com').update({nome:'Nome pelo administrador',atualizadoEm:stamp(),atualizadoPor:por}));
 await assertSucceeds(dono.doc('usuarios/ana.silva@empresa.com').update({nome:'Ana Júlia D’Ávila',atualizadoEm:stamp(),atualizadoPor:por}));
 for(const db of [outro,conta('ana','ana.silva@empresa.com','microsoft.com',false),conta('ana','ana.silva@empresa.com','password')]) {
  await assertFails(db.doc('usuarios/ana.silva@empresa.com').update(nomeAtualizado('Sem permissão')));
 }
 // A administração continua gerenciando permissões sem apagar o nome ou a data original.
 await assertSucceeds(dono.doc('usuarios/ana.silva@empresa.com').update({perfil:'administrador',atualizadoEm:stamp(),atualizadoPor:por}));
 await assertSucceeds(dono.doc('usuarios/ana.silva@empresa.com').update({perfil:'usuario',atualizadoEm:stamp(),atualizadoPor:por}));
 assert.equal((await minhaConta.get()).data().nome,'Ana Júlia D’Ávila');
 assert.deepEqual((await minhaConta.get()).data().criadoEm,cadastroAntes.criadoEm);
 for(const path of ['cadastro/tecnicos','config/geral','dados/indice','importacoes/teste','movimentos/teste','resumo/atual','seguranca/controle','acompanhamento/t1']) await assertFails(operador.doc(path).set({teste:true}));
 await assertSucceeds(dono.doc('usuarios/rui@outlook.com').set(usuario('rui@outlook.com')));
 await assertFails(dono.doc('usuarios/dono@empresa.com').update({ativo:false,atualizadoEm:stamp(),atualizadoPor:por}));
 await assertFails(dono.doc('usuarios/dono@empresa.com').update({principal:false,atualizadoEm:stamp(),atualizadoPor:por}));
 await assertFails(dono.doc('usuarios/rui@outlook.com').delete());
 await assertSucceeds(outro.doc('dados/indice').get());
 await assertSucceeds(operador.doc('contatos/formal-t1').set({tid:'t1',canal:'email',previsao:'',obs:'Cobrança formal enviada',pecas:20,itens:['p1'],uid:'ana',email:'ana.silva@empresa.com',em:stamp()}));
 const confirmacao={tipo:'usadas',mat:'001',regiao:'PR',quantidade:1,qtdRmdf:0,contatoId:'formal-t1',referenciaEmail:'Re: Devolução — 09/10, 10h',observacao:'',dataReferencia:'2026-10-09',lotesReferencia:[]};
 const agenda=(peca,versao=1,previsao='2026-10-10',anterior='')=>({peca,tid:'t1',versao,previsao,anterior,evento:crypto.randomUUID(),uid:'ana',email:'ana.silva@empresa.com',em:stamp(),...(previsao?{confirmacao}: {})});
 const gravar=(db,d)=>{const b=db.batch();b.set(db.doc(`agendamentos/${d.peca}`),d);b.set(db.doc(`auditoria_agendamentos/${d.evento}`),d);return b.commit();};
 let d=agenda('p1');
 const {confirmacao:semConfirmacao,...semEmail}=d;
 await assertFails(gravar(operador,semEmail));
 await assertFails(gravar(operador,{...d,confirmacao:{...confirmacao,qtdRmdf:1}}));
 await assertFails(gravar(operador,{...d,confirmacao:{...confirmacao,referenciaEmail:''}}));
 await assertFails(gravar(operador,{...d,confirmacao:{...confirmacao,contatoId:'inexistente'}}));
 await assertSucceeds(operador.doc('contatos/so-whats').set({tid:'t1',canal:'whatsapp',previsao:'',obs:'Aviso',pecas:1,itens:['p1'],uid:'ana',email:'ana.silva@empresa.com',em:stamp()}));
 await assertFails(gravar(operador,{...d,confirmacao:{...confirmacao,contatoId:'so-whats'}}));
 await assertSucceeds(operador.doc('contatos/outro-tecnico').set({tid:'t2',canal:'email',previsao:'',obs:'Formal',pecas:1,itens:['p1'],uid:'ana',email:'ana.silva@empresa.com',em:stamp()}));
 await assertFails(gravar(operador,{...d,confirmacao:{...confirmacao,contatoId:'outro-tecnico'}}));
 await assertFails(operador.doc('agendamentos/p1').set(d)); // sem evento de auditoria
 await assertFails(gravar(operador,{...d,uid:'dono',email:'dono@empresa.com'}));
 await assertFails(gravar(operador,{...d,em:firebase.firestore.Timestamp.fromDate(new Date('2000-01-01'))}));
 await assertSucceeds(gravar(operador,d));
 await assertFails(operador.doc(`auditoria_agendamentos/${d.evento}`).update({previsao:'2030-01-01'}));
 await assertFails(dono.doc(`auditoria_agendamentos/${d.evento}`).delete());
 await assertFails(operador.doc('agendamentos/p1').delete());
 await assertFails(gravar(operador,agenda('p1',2,'2026-10-11',''))); // anterior adulterado
 await assertSucceeds(gravar(operador,agenda('p1',2,'2026-10-11','2026-10-10')));
 await assertFails(gravar(operador,agenda('p1',2,'2026-10-12','2026-10-11'))); // versão antiga
 await assertSucceeds(gravar(operador,agenda('p1',3,'','2026-10-11')));
 assert.equal((await operador.doc('agendamentos/p1').get()).data().previsao,'');
 // O tamanho real dos lotes permanece dentro do limite de consultas das regras.
 const lote=operador.batch();for(let n=0;n<8;n++){const x=agenda(`lote-${n}`);lote.set(operador.doc(`agendamentos/${x.peca}`),x);lote.set(operador.doc(`auditoria_agendamentos/${x.evento}`),x);}await assertSucceeds(lote.commit());
 await assertSucceeds(operador.doc('contatos/c1').set({tid:'t1',canal:'ligacao',previsao:'',obs:'Ligação registrada',pecas:1,itens:['p1'],uid:'ana',email:'ana.silva@empresa.com',em:stamp()}));
 const contatoNova={tid:'t1',tipo:'novas',canal:'email',previsao:'',obs:'RMDF será aplicado',pecas:2,itens:['nova-p1'],uid:'ana',email:'ana.silva@empresa.com',em:stamp()};
 await assertSucceeds(operador.doc('contatos/nova').set(contatoNova));
 await assertFails(operador.doc('contatos/tipo-invalido').set({...contatoNova,tipo:'administrador'}));
 await assertFails(operador.doc('contatos/autor-invalido').set({...contatoNova,uid:'dono',email:'dono@empresa.com'}));
 await assertFails(operador.doc('contatos/c1').update({obs:'reescrever'}));
 await assertSucceeds(dono.doc('usuarios/ana.silva@empresa.com').update({ativo:false,atualizadoEm:stamp(),atualizadoPor:por}));
 await assertFails(operador.doc('dados/indice').get({source:'server'}));
 await assertFails(minhaConta.update(nomeAtualizado('Conta desativada')));
 // Remover o perfil administrativo ou desativá-lo bloqueia imediatamente a gestão no servidor.
 await assertSucceeds(dono.doc('usuarios/gestor@empresa.com').update({perfil:'usuario',atualizadoEm:stamp(),atualizadoPor:por}));
 await assertFails(administradorSecundario.collection('usuarios').get({source:'server'}));
 await assertFails(administradorSecundario.doc('usuarios/rui@outlook.com').update({ativo:false,atualizadoEm:stamp(),atualizadoPor:gestor}));
 await assertSucceeds(dono.doc('usuarios/gestor@empresa.com').update({perfil:'administrador',ativo:false,atualizadoEm:stamp(),atualizadoPor:por}));
 await assertFails(administradorSecundario.collection('usuarios').get({source:'server'}));
 await assertFails(administradorSecundario.doc('usuarios/rui@outlook.com').update({ativo:false,atualizadoEm:stamp(),atualizadoPor:gestor}));
 await assertFails(gravar(operador,agenda('bloqueada')));
 console.log('PASSOU: edição exclusiva do próprio nome, cadastro e permissões protegidos, contatos de técnicos não autorizam acesso nem criam usuários, Google/Microsoft, verificação de e-mail, acesso individual, perfis, antiescalação, revogação, autor e horário autenticados, auditoria imutável, concorrência e lotes.');
} finally {await env.cleanup();}
