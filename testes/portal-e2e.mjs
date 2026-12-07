// Fluxo completo em Auth/Firestore locais: cadastro, importação, painel, resposta, desfazer e revogar.
import {createRequire} from 'node:module';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {prepararEmulador} from './emulador.mjs';
const require=createRequire(`${process.env.PW_PATH||'/workspace/positivo-tools/node_modules/playwright'}/package.json`);
const {chromium}=require('playwright');
const {initializeTestEnvironment}=require('@firebase/rules-unit-testing');
const env=await initializeTestEnvironment({projectId:'demo-controle-pecas',firestore:{host:'127.0.0.1',port:8080,rules:fs.readFileSync('firestore.rules','utf8')}});
await prepararEmulador();
const browser=await chromium.launch({executablePath:process.env.CHROMIUM||undefined});const erros=[],diagnosticos=[];
async function abrir(email){
 const ctx=await browser.newContext({viewport:{width:1360,height:1000},locale:'pt-BR'});
 await ctx.route('https://www.gstatic.com/firebasejs/**',r=>r.fulfill({path:path.resolve(process.env.FIREBASE_SDK_DIR||'seguranca/node_modules/firebase',r.request().url().split('/').at(-1)),contentType:'application/javascript'}));
 const p=await ctx.newPage();p.on('pageerror',e=>erros.push(e.message));p.on('console',m=>{if(m.type()==='error')diagnosticos.push(m.text());});
 await p.addInitScript(email=>{window.CP_FIREBASE={apiKey:'chave-de-teste',projectId:'demo-controle-pecas',authDomain:'demo-controle-pecas.firebaseapp.com'};window.__CP_FIREBASE_EMULADOR__=true;window.__CP_LOGIN_TESTE__={sub:'uid-'+email,email,email_verified:true};},email);
 await p.goto(process.env.URL_PAINEL_TESTE||'http://127.0.0.1:8003/pagina-completa.html');await p.waitForFunction(()=>['pronto','erro'].includes(E.status));
 assert.equal(await p.evaluate(()=>E.status),'pronto',await p.locator('#conteudo').innerText());return p;
}
try{
 const admin=await abrir('teste@exemplo.com');
 await admin.evaluate(async()=>{
  const pessoa={area:'tecnico',localidade:'',ativo:true,nascimento:'',admissao:'',email:'',telefone:'',telegram:'',cep:'',logradouro:'',numero:'',complemento:'',bairro:'',cidade:'',estado:''};
  await salvarPessoa({...pessoa,nome:'ANA PORTAL',matricula:'FICHA-EQ',regiao:'PR'},0);
  await salvarPessoa({...pessoa,nome:'BIA PORTAL',matricula:'FICHA-BIA',regiao:'SC'},0);
  window.__importarRigoroso=lidos=>importarLote(lidos,()=>{},{dataRelatorio:hojeISO(),confirmarIntegridade:()=>true,confirmarReentrada:()=>true});
  window.__itemPortal=(regiao,tipo,mat,qtd,versao=1)=>({tipo,regiao,nome:`${regiao}-${tipo}.csv`,hash:mat+'-'+versao,linhasLidas:1,avisos:[],itens:[{tecNome:regiao==='SC'?'BIA PORTAL':'ANA PORTAL',tecChave:regiao==='SC'?'BIA PORTAL':'ANA PORTAL',mat,desc:`Peça ${mat}`,qtd,nf:'NF'+versao,remessa:'REM'+versao,chamado:'100'+versao,dataFT:'2026-10-19 10:00',qtdUso:qtd,tipoEnvio:tipo==='novas'?'BACKUP':''}]});
  const u=__itemPortal('PR','usadas','USADA-PR',2);
  for(const nome of ['CADASTRO ERRADO','123456'])u.itens.push({...u.itens[0],tecNome:nome,tecChave:nome,mat:'FORA-'+nome});u.linhasLidas=3;
  const r=await __importarRigoroso([u,__itemPortal('PR','novas','NOVA-PR',5),__itemPortal('SC','usadas','SEGREDO-SC',9)]);
  if(r.resultados.find(i=>i.tipo==='usadas'&&i.regiao==='PR').ignoradas!==2||E.cadastro.CADASTRO_ERRADO||E.usadas.length!==2)throw new Error('Filtro de autorização não funcionou.');
  if(!opcoesVinculoTecnico().some(t=>t.id==='SC--BIA_PORTAL'))throw new Error('O estoque da segunda UF precisa estar disponível para vínculo explícito.');
  irPara('usuarios');
 });
 // Equipamentos ficam em aba própria e persistem no banco sem misturar estoque.
 await admin.evaluate(()=>irPara('tecnicos',{tid:'ANA_PORTAL'}));
 const fichaEquip=admin.locator('[data-ficha-equipamentos="ANA_PORTAL"]');await fichaEquip.waitFor();
 await fichaEquip.getByText('Nenhum equipamento cadastrado.',{exact:false}).waitFor();
 await fichaEquip.locator('[data-acao="editar-equipamentos-tecnico"]').click();
 assert.equal(await admin.locator('[data-tec-aba="equipamentos"]').getAttribute('aria-selected'),'true');
 const equipamento=admin.locator('[data-equip-form]');await equipamento.waitFor();
 const dadosEquip={notebook_modelo:'Notebook teste',notebook_armazenamento:'512 GB',notebook_ti:'0012912',notebook_hostname:'PC-TESTE',celular_modelo:'Celular teste',celular_serial:'000123XYZ'};
 for(const [k,v] of Object.entries(dadosEquip)){
  const campo=equipamento.locator('[name="'+k+'"]');
  if(k==='notebook_armazenamento')await campo.selectOption(v);else await campo.fill(v);
 }
 assert.deepEqual(await equipamento.locator('select[name="notebook_armazenamento"] option').evaluateAll(xs=>xs.map(x=>x.value)),['','32 GB','60 GB','64 GB','120 GB','128 GB','240 GB','250 GB','256 GB','480 GB','500 GB','512 GB','960 GB','1 TB','2 TB','4 TB','8 TB']);
 await admin.locator('[data-equip-salvar]').click();await equipamento.waitFor({state:'detached'});
 assert.equal(await admin.evaluate(async()=>(await Armazem.ler('equipamentos_tecnicos/ANA_PORTAL',{servidor:true})).notebook.ti),'0012912');
 await fichaEquip.getByText('0012912',{exact:true}).waitFor();
 await fichaEquip.getByText('000123XYZ',{exact:true}).waitFor();
 assert.match(await fichaEquip.innerText(),/512 GB/);
 await admin.evaluate(()=>{window.__equipCopias=[];Object.defineProperty(navigator.clipboard,'writeText',{configurable:true,value:async v=>{window.__equipCopias.push(v);}});});
 await fichaEquip.locator('[data-equip-copiar="notebook"][data-equip-campo="ti"]').click();
 await fichaEquip.locator('[data-equip-copiar="notebook"][data-equip-campo=""]').click();
 await fichaEquip.locator('[data-equip-copiar="celular"][data-equip-campo=""]').click();
 await fichaEquip.locator('[data-equip-copiar=""][data-equip-campo=""]').click();
 const copias=await admin.evaluate(()=>window.__equipCopias);
 assert.equal(copias[0],'0012912');assert.match(copias[1],/Capacidade de armazenamento: 512 GB/);assert.doesNotMatch(copias[1],/CELULAR CORPORATIVO/);assert.match(copias[2],/000123XYZ/);assert.match(copias[3],/NOTEBOOK CORPORATIVO/);assert.match(copias[3],/CELULAR CORPORATIVO/);
 // Contato Telegram opcional, persistente e disponível no Matchcode da ficha.
 await admin.evaluate(()=>modalPessoa(pessoasEquipe().find(p=>p.matricula==='FICHA-EQ')));
 const pessoaForm=admin.locator('.pessoas-form');
 await pessoaForm.locator('[name="nome"]').fill('ANA PORTAL');
 await pessoaForm.locator('[name="regiao"]').selectOption('PR');
 await pessoaForm.locator('[name="area"]').selectOption('tecnico');
 await pessoaForm.locator('[name="telegram"]').fill('tecnico_teste');
 await admin.locator('[data-pessoa-salvar]').click();await pessoaForm.waitFor({state:'detached'});
 assert.equal(await admin.evaluate(async()=>(await Armazem.ler('pessoas/FICHA-EQ',{servidor:true})).telegram),'@tecnico_teste');
 await admin.evaluate(()=>irPara('colaboradores'));
 await admin.waitForFunction(()=>pessoasEquipe().some(p=>p.matricula==='FICHA-EQ'));
 await admin.locator('[data-pessoas-busca]').fill('@tecnico_teste');
 assert.equal(await admin.locator('[data-pessoa="ficha"][data-id="FICHA-EQ"]').count(),0,'Telegram não participa da busca');
 await admin.locator('[data-pessoas-busca]').fill('FICHA-EQ');
 await admin.evaluate(()=>prepararPessoas());
 await admin.locator('[data-pessoa="ficha"][data-id="FICHA-EQ"]').click();
 assert.equal(await admin.locator('.ficha-colaborador-modal').count(),1);
 const fichaTelegram=admin.locator('.ficha-colaborador-modal');
 await fichaTelegram.getByText('@tecnico_teste',{exact:true}).waitFor();
 await fichaTelegram.locator('[data-copiar-campo="telegram"]').click();
 assert.equal(await admin.evaluate(()=>window.__equipCopias.at(-1)),'@tecnico_teste');
 await fichaTelegram.locator('.modal-topo [data-fechar]').click();
 // A ficha em Pessoas deve consultar exatamente os mesmos equipamentos, sem segunda gravação.
 await admin.evaluate(()=>fichaPessoa({nome:'ANA PORTAL',matricula:'FICHA-EQ',regiao:'PR',area:'tecnico',ativo:true}));
 const fichaPessoaModal=admin.locator('.ficha-colaborador-modal');
 const submenu=fichaPessoaModal.locator('.pessoa-ficha-submenu');
 assert.equal(await submenu.locator('[data-pessoa-aba="dados"]').getAttribute('aria-selected'),'true');
 assert.equal(await fichaPessoaModal.locator('.pessoa-equipamentos-painel').isVisible(),false);
 await submenu.locator('[data-pessoa-aba="equipamentos"]').click();
 const equipPessoa=fichaPessoaModal.locator('.pessoa-equipamentos-painel');
 await equipPessoa.getByText('0012912',{exact:true}).waitFor();await equipPessoa.getByText('000123XYZ',{exact:true}).waitFor();
 assert.equal(await fichaPessoaModal.locator('.pessoas-ficha').isVisible(),false);
 await equipPessoa.locator('[data-equip-copiar="notebook"][data-equip-campo="ti"]').click();
 assert.equal(await admin.evaluate(()=>window.__equipCopias.at(-1)),'0012912');
 await equipPessoa.locator('[data-acao="editar-equipamentos-tecnico"]').click();
 const editarPessoa=admin.locator('[data-equip-form]');await editarPessoa.waitFor();
 assert.equal(await editarPessoa.locator('[name="notebook_armazenamento"]').inputValue(),'512 GB');
 await editarPessoa.locator('[name="notebook_hostname"]').fill('PC-ATUALIZADO');
 await admin.locator('[data-equip-salvar]').click();await editarPessoa.waitFor({state:'detached'});
 await equipPessoa.getByText('PC-ATUALIZADO',{exact:true}).waitFor();
 assert.equal(await admin.evaluate(async()=>(await Armazem.ler('equipamentos_tecnicos/ANA_PORTAL',{servidor:true})).notebook.hostname),'PC-ATUALIZADO');
 await submenu.locator('[data-pessoa-aba="dados"]').click();assert.equal(await fichaPessoaModal.locator('.pessoas-ficha').isVisible(),true);
 await fichaPessoaModal.locator('.modal-topo [data-fechar]').click();
 // Colaborador novo, sem cadastro operacional nem peças: equipamentos por identidade privada.
 await admin.evaluate(async()=>{
  const base=pessoasEquipe().find(p=>p.matricula==='FICHA-EQ');
  await salvarPessoa({nome:'SEM CORRESPONDENCIA',matricula:'FICHA-SEM-EQ',regiao:'RS',area:'tecnico',localidade:'',ativo:true,nascimento:'',admissao:'',email:'',telefone:'',telegram:'',cep:'',logradouro:'',numero:'',complemento:'',bairro:'',cidade:'',estado:''},0);
  const p=pessoasEquipe().find(p=>p.matricula==='FICHA-SEM-EQ');
  if(!tecnicoEquipamentosDaPessoa(p))throw new Error('O técnico cadastrado deve existir antes de importar peças');
  fichaPessoa(p);
 });
 await fichaPessoaModal.locator('[data-pessoa-aba="equipamentos"]').click();
 await fichaPessoaModal.getByText('Nenhum equipamento cadastrado.',{exact:false}).waitFor();
 await fichaPessoaModal.locator('[data-acao="editar-equipamentos-tecnico"]').click();
 const novoEquip=admin.locator('[data-equip-form]');await novoEquip.waitFor();
 await novoEquip.locator('[name="notebook_modelo"]').fill('Positivo teste independente');
 await novoEquip.locator('[name="notebook_armazenamento"]').selectOption('256 GB');
 await novoEquip.locator('[name="notebook_ti"]').fill('00000027');
 await novoEquip.locator('[name="celular_serial"]').fill('000SERIE27');
 await admin.locator('[data-equip-salvar]').click();await novoEquip.waitFor({state:'detached'});
 await fichaPessoaModal.getByText('00000027',{exact:true}).waitFor();
 await fichaPessoaModal.locator('[data-equip-copiar="notebook"][data-equip-campo="ti"]').click();
 assert.equal(await admin.evaluate(()=>window.__equipCopias.at(-1)),'00000027');
 assert.equal(await admin.evaluate(async()=>(await Armazem.ler('equipamentos_tecnicos/SEM_CORRESPONDENCIA',{servidor:true})).celular.serial),'000SERIE27');
 await fichaPessoaModal.locator('.modal-topo [data-fechar]').click();

 await admin.evaluate(()=>irPara('usuarios'));
 await admin.locator('[data-acao="novo-acesso-tecnico"]').click();await admin.locator('.modal [name="email"]').fill('ana@empresa.com');await admin.locator('.modal [name="gerarSenha"]').uncheck();await admin.locator('.modal [name="tecnicoId"]').selectOption('PR--ANA_PORTAL');await admin.locator('.modal [data-salvar]').click();
 await admin.waitForFunction(()=>E.usuarios.some(u=>u.email==='ana@empresa.com'&&u.perfil==='tecnico'));
 const duplicado=await admin.evaluate(async()=>{try{await salvarUsuario('duplicado@empresa.com','tecnico',true,'PR--ANA_PORTAL');return '';}catch(e){return e.message;}});assert.match(duplicado,/já está vinculado/);
 const tec=await abrir('ana@empresa.com');
 await tec.getByText('USADA-PR',{exact:true}).waitFor();
 assert.equal(await tec.evaluate(()=>UI.pagina),'meu-painel');assert.deepEqual(await tec.evaluate(()=>[E.usadas.length,E.novas.length,Object.keys(E.cadastro).length,E.usuarios.length,E.ferias.length]),[0,0,0,0,0]);
 assert.equal(await tec.locator('[data-nav="importar"]').count(),0);assert.match(await tec.locator('#conteudo').innerText(),/USADA-PR/);assert.doesNotMatch(await tec.locator('#conteudo').innerText(),/SEGREDO-SC/);
 const negados=await tec.evaluate(async()=>{
  const respostas=[];for(const p of ['dados/indice','cadastro/tecnicos','usuarios/teste@exemplo.com']){try{await Acesso.fs.doc(p).get({source:'server'});respostas.push(false);}catch(e){respostas.push(e.code==='permission-denied');}}
  try{await Acesso.fs.collection(`saldos_tecnicos/SC--BIA_PORTAL/geracoes/${PortalTecnico.controle.geracao}/pecas`).get({source:'server'});respostas.push(false);}catch(e){respostas.push(e.code==='permission-denied');}
  return respostas;
 });assert.deepEqual(negados,[true,true,true,true]);
 const nova=await tec.evaluate(()=>PortalTecnico.pecas.find(p=>p.tipo==='novas').id);await tec.locator(`[data-peca="${nova}"]`).click();
 await tec.locator('.modal [name="quantidadeDevolver"]').fill('2');await tec.evaluate(()=>document.querySelector('#portal-declaracao').elements.previsao.value='2026-10-25');
 await tec.locator('.modal [name="quantidadeRmdf"]').fill('1');await tec.locator('.modal [name="rmdf"]').selectOption('aplicado');await tec.locator('.modal [name="protocolo"]').fill('RMDF-123');await tec.locator('.modal [data-enviar]').click();
 await tec.waitForFunction(()=>PortalTecnico.declaracoes.some(d=>d.protocolo==='RMDF-123'));
 assert.equal(await tec.evaluate(()=>PortalTecnico.pecas.find(p=>p.tipo==='novas').quantidade),5,'declaração não altera saldo');
 await admin.evaluate(()=>irPara('respostas-tecnicos'));await admin.waitForFunction(()=>RespostasTecnicos.eventos.some(d=>d.protocolo==='RMDF-123'));await admin.locator('#conteudo .portal-historico').waitFor();assert.match(await admin.locator('#conteudo').innerText(),/ana@empresa.com/);
 await tec.locator('[data-acao="portal-historico"]').click();await tec.locator('.modal').waitFor();assert.match(await tec.locator('.modal').innerText(),/RMDF-123/);await tec.locator('.modal [data-fechar]').first().click();
 // Esvaziar uma UF elimina o saldo publicado dela, sem copiar o saldo de outra UF.
 await admin.evaluate(async()=>{window.__zerarPortal=await __importarRigoroso(['usadas','novas'].map(tipo=>({tipo,regiao:'PR',nome:`PR-${tipo}.csv`,hash:'vazio-'+tipo,linhasLidas:0,avisos:[],itens:[]})));});
 await tec.waitForFunction(()=>E.status==='pronto'&&PortalTecnico.pecas.length===0);assert.doesNotMatch(await tec.locator('#conteudo').innerText(),/SEGREDO-SC/);
 const antiga=await admin.evaluate(async()=>{try{await __importarRigoroso([__itemPortal('PR','usadas','USADA-PR',2)]);return '';}catch(e){return e.message;}});assert.match(antiga,/Relatório já substituído/);
 const conferidas=await admin.evaluate(async()=>{
  const docs=await Armazem.consultar('conferencias_importacao',{servidor:true}),d=docs.find(d=>d.itens.some(i=>i.mat==='USADA-PR'&&i.motivo==='saida')),i=d.itens.find(i=>i.mat==='USADA-PR');
  if(E.devolucoes.some(x=>x.mat==='USADA-PR'))throw new Error('Baixa presumida indevida');
  const decisao={destino:'devolvida',comprovante:'NF DEV-001 - recebimento confirmado',dataBaixa:hojeISO(),condicao:''};
  await salvarDecisaoConferencia(d.id,i.id,decisao);
  let duplicada=false;try{await salvarDecisaoConferencia(d.id,i.id,decisao);}catch{duplicada=true;}
  return [duplicada,E.devolucoes.filter(x=>x.mat==='USADA-PR').reduce((s,x)=>s+x.qtd,0)];
 });assert.deepEqual(conferidas,[true,2]);
 await admin.evaluate(async()=>{
  await __importarRigoroso([__itemPortal('PR','usadas','USADA-PR',2,2),__itemPortal('PR','novas','NOVA-PR',5,2)]);irPara('importar');
 });
 assert.deepEqual(await admin.evaluate(()=>[E.catalogo['NOVA-PR'],E.novas.length,E.usadas.length]),['Peça NOVA-PR',1,2]);
 await tec.waitForFunction(()=>E.status==='pronto'&&PortalTecnico.pecas.length===2);
 // Excluir o cadastro usa uma transação para guardar o nome e desativar o acesso vinculado.
 await admin.evaluate(()=>irPara('tecnicos'));await admin.locator('[data-acao="editar-tecnico"][data-tid="ANA_PORTAL"][title="Editar cadastro"]').click();await admin.locator('.tecnico-situacao-admin summary').click();await admin.locator('[data-acao="excluir-tecnico"][data-tid="ANA_PORTAL"]').click();await admin.locator('.modal [data-ok]').click();
 await admin.waitForFunction(()=>E.cadastro.ANA_PORTAL.excluido===true);
 try {await tec.waitForFunction(()=>E.status==='erro'&&Acesso.perfil===null);} catch(e) {
  const estado=await tec.evaluate(()=>({status:E.status,perfil:Acesso.perfil,erro:E.erro,pecas:PortalTecnico.pecas.length}));
  const cadastro=await admin.evaluate(async()=>(await Acesso.fs.doc('usuarios/ana@empresa.com').get({source:'server'})).data().ativo);
  const propriaLeitura=await tec.evaluate(async()=>{try{return {email:identidadeAtual().email,perfil:(await Acesso.fs.doc(`usuarios/${identidadeAtual().email}`).get({source:'server'})).data()};}catch(e){return {code:e.code,message:e.message};}});
  throw new Error(`A sessão deve ser bloqueada após revogação. Estado fictício: ${JSON.stringify({estado,ativoNoBanco:cadastro,propriaLeitura,erros,diagnosticos:diagnosticos.slice(-8)})}`);
 }
 assert.equal(await tec.evaluate(()=>PortalTecnico.pecas.length),0);
 assert.equal(await admin.evaluate(async()=>(await Armazem.ler('usuarios/ana@empresa.com')).ativo),false);
 assert.equal(await admin.evaluate(()=>E.novas[0].qtd),5,'excluir cadastro não baixa as peças pendentes');
 const bloqueado=await admin.evaluate(async()=>{try{await salvarUsuario('ana@empresa.com','tecnico',true,'PR--ANA_PORTAL');return '';}catch(e){return e.message;}});assert.match(bloqueado,/Reative o cadastro/);
 await admin.evaluate(()=>alterarExclusaoTecnico('ANA_PORTAL',false));
 assert.equal(await admin.evaluate(async()=>(await Armazem.ler('usuarios/ana@empresa.com')).ativo),false,'reativar cadastro não reabre acesso automaticamente');
 // Exclusão de usuário principal: confirmação explícita, vínculo liberado, patrimônio preservado.
 await admin.evaluate(()=>irPara('usuarios'));
 await admin.waitForFunction(()=>E.usuarios.some(u=>u.email==='ana@empresa.com'));
 await admin.locator('[data-acao="editar-usuario"][data-email="ana@empresa.com"]').click();
 const detalhe=admin.locator('.usuario-exclusao-admin');assert.equal(await detalhe.evaluate(el=>el.open),false);
 await detalhe.locator('summary').click();await detalhe.locator('[data-excluir-usuario]').click();
 const excluir=admin.locator('[data-confirmar-excluir-usuario]');assert.equal(await excluir.isDisabled(),true);
 await admin.locator('[name="emailConfirmacao"]').fill('ana@empresa.com');await excluir.click();
 await admin.waitForFunction(()=>!E.usuarios.some(u=>u.email==='ana@empresa.com'));
 await admin.locator('.modal-fundo').waitFor({state:'detached'});
 assert.deepEqual(await admin.evaluate(async()=>[await Armazem.ler('usuarios/ana@empresa.com',{servidor:true}),await Armazem.ler('vinculos_tecnicos/PR--ANA_PORTAL',{servidor:true}),(await Armazem.ler('equipamentos_tecnicos/ANA_PORTAL',{servidor:true})).celular.serial,E.novas[0].qtd]),[null,null,'000123XYZ',5]);
 // Todos os campos da ficha são editáveis; matrícula preserva a identidade de estoque e patrimônio.
 const antesMat=await admin.evaluate(()=>({k:E.novas[0].k,ref:E.novas[0].ref,tid:E.novas[0].tid,qtd:E.novas[0].qtd}));
 await admin.evaluate(()=>modalPessoa(pessoasEquipe().find(p=>p.matricula==='FICHA-EQ')));
 const edit=admin.locator('.pessoas-form'),mat=edit.locator('[name="matricula"]');await edit.waitFor();
 assert.equal(await mat.evaluate(el=>!el.readOnly&&!el.disabled),true);
 await mat.fill('FICHA-BIA');await admin.locator('[data-pessoa-salvar]').click();
 await edit.locator('[data-pessoa-erro]').getByText('Esta matrícula já pertence',{exact:false}).waitFor();
 await mat.fill('00073501');
 const campos={nome:'ANA PORTAL CORRIGIDA',email:'ana.teste@example.com',telefone:'41999999999',telegram:'ana_teste',cep:'80000-001',logradouro:'Rua Teste',numero:'007',complemento:'Bloco B',bairro:'Centro',cidade:'Curitiba',estado:'PR'};
 for(const [k,v] of Object.entries(campos))await edit.locator('[name="'+k+'"]').fill(v);
 await edit.locator('[name="localidade"]').selectOption('interior');
 await admin.evaluate(()=>{for(const [k,v] of Object.entries({nascimento:'1990-01-02',admissao:'2020-02-03'})){const el=document.querySelector('.pessoas-form [name="'+k+'"]');el.value=v;el.dispatchEvent(new Event('input',{bubbles:true}));}});
 await admin.locator('[data-pessoa-salvar]').click();await edit.waitFor({state:'detached'});
 const depoisMat=await admin.evaluate(async()=>{
  const p=pessoasEquipe().find(x=>x.matricula==='00073501'),raw=await Armazem.ler('pessoas/FICHA-EQ',{servidor:true});
  return {p,raw,qtd:E.novas[0].qtd,tid:tecnicoEquipamentosDaPessoa(p),serial:(await Armazem.ler('equipamentos_tecnicos/ANA_PORTAL',{servidor:true})).celular.serial,contagem:pessoasEquipe().filter(p=>p.idPessoa==='FICHA-EQ').length};
 });
 assert.equal(depoisMat.p.matricula,'00073501');assert.equal(depoisMat.raw.matricula,'FICHA-EQ');assert.equal(depoisMat.raw.matriculaAtual,'00073501');
 assert.equal(depoisMat.tid,'ANA_PORTAL');assert.equal(depoisMat.qtd,antesMat.qtd);assert.equal(depoisMat.serial,'000123XYZ');assert.equal(depoisMat.contagem,1);
 for(const [k,v] of Object.entries(campos))assert.equal(depoisMat.raw[k],k==='telegram'?'@'+v:v);
 assert.equal(depoisMat.raw.nascimento,'1990-01-02');assert.equal(depoisMat.raw.admissao,'2020-02-03');assert.equal(depoisMat.raw.localidade,'interior');
 await admin.evaluate(async()=>{
  await __importarRigoroso(['usadas','novas'].map(tipo=>{const a=__itemPortal('PR',tipo,tipo==='novas'?'NOVA-PR':'USADA-PR',tipo==='novas'?5:2,2);a.itens[0].tecNome='ANA PORTAL CORRIGIDA';return a;}));
 });
 assert.deepEqual(await admin.evaluate(()=>({k:E.novas[0].k,ref:E.novas[0].ref,tid:E.novas[0].tid,qtd:E.novas[0].qtd})),antesMat);
 await admin.evaluate(()=>modalPessoa(pessoasEquipe().find(p=>p.matricula==='00073501')));
 assert.equal(await edit.locator('[name="matricula"]').inputValue(),'00073501');assert.equal(await edit.locator('[name="numero"]').inputValue(),'007');
 await admin.locator('.modal [data-fechar]').first().click();
 // Após a primeira importação, a ficha operacional consulta o mesmo patrimônio.
 await admin.evaluate(async()=>{
  const a=__itemPortal('RS','rmdf','PRIMEIRA-PECA-RS',1,3);a.itens[0].tecNome='SEM CORRESPONDENCIA';a.itens[0].tecChave='SEM CORRESPONDENCIA';a.itens[0].dataFT='';
  await __importarRigoroso([a]);irPara('tecnicos',{tid:'SEM_CORRESPONDENCIA'});
 });
 const equipIntegrado=admin.locator('[data-ficha-equipamentos="SEM_CORRESPONDENCIA"]');
 await equipIntegrado.getByText('00000027',{exact:true}).waitFor();
 await equipIntegrado.locator('[data-acao="editar-equipamentos-tecnico"]').click();
 await admin.locator('[data-equip-form] [name="notebook_hostname"]').fill('PC-INTEGRADO');
 await admin.locator('[data-equip-salvar]').click();await admin.locator('[data-equip-form]').waitFor({state:'detached'});
 await equipIntegrado.getByText('PC-INTEGRADO',{exact:true}).waitFor();
 assert.equal(await admin.evaluate(async()=>(await Armazem.ler('equipamentos_tecnicos/SEM_CORRESPONDENCIA',{servidor:true})).notebook.hostname),'PC-INTEGRADO');
 assert.equal(await admin.evaluate(()=>Armazem.ler('equipamentos_pessoas/FICHA-SEM-EQ',{servidor:true})),null);
 // Reproduz uma ficha antiga aberta antes da normalização e edições concorrentes.
 const concorrente=await abrir('teste@exemplo.com');
 const alterarRemoto=async dados=>concorrente.evaluate(async dados=>{
  const p=await lerPessoaParaEdicao({idPessoa:'FICHA-EQ',matricula:'FICHA-EQ',versao:1});
  await salvarPessoa({...p,...dados},p.versao,p);
 },dados);
 await admin.evaluate(()=>modalPessoa({...pessoasEquipe().find(p=>p.idPessoa==='FICHA-EQ'),versao:0,telefone:''}));
 await edit.waitFor();
 assert.equal(await edit.locator('[name="matricula"]').inputValue(),'00073501','edição sempre lê a ficha atual pelo ID permanente');
 assert.equal(await edit.locator('[name="telefone"]').inputValue(),'41999999999');
 await edit.locator('[name="telefone"]').fill('41911111111');
 await alterarRemoto({complemento:'Alteração independente'});
 await admin.locator('[data-pessoa-salvar]').click();await edit.waitFor({state:'detached'});
 assert.deepEqual(await admin.evaluate(async()=>{const d=await Armazem.ler('pessoas/FICHA-EQ',{servidor:true});return [d.telefone,d.complemento]}),['41911111111','Alteração independente']);
 await admin.evaluate(()=>modalPessoa(pessoasEquipe().find(p=>p.idPessoa==='FICHA-EQ')));
 await edit.waitFor();await edit.locator('[name="telefone"]').fill('41922222222');await edit.locator('[name="bairro"]').fill('Bairro digitado');
 await alterarRemoto({telefone:'41933333333'});
 await admin.locator('[data-pessoa-salvar]').click();
 const conflitos=admin.locator('[data-pessoa-conflitos]');await conflitos.waitFor();
 assert.equal(await edit.locator('[name="bairro"]').inputValue(),'Bairro digitado');
 assert.equal(await admin.evaluate(async()=>(await Armazem.ler('pessoas/FICHA-EQ',{servidor:true})).telefone),'41933333333');
 await conflitos.locator('[data-pessoa-escolha="telefone"]').selectOption('meu');await conflitos.locator('[data-pessoa-aplicar-escolhas]').click();
 await admin.locator('[data-pessoa-salvar]').click();await edit.waitFor({state:'detached'});
 assert.deepEqual(await admin.evaluate(async()=>{const d=await Armazem.ler('pessoas/FICHA-EQ',{servidor:true});return [d.telefone,d.bairro,d.complemento,d.matriculaAtual]}),['41922222222','Bairro digitado','Alteração independente','00073501']);
 await concorrente.context().close();
 // Cadastro central: técnico sem peças, edição compartilhada e férias preservadas.
 await admin.evaluate(async()=>{
  const base={area:'tecnico',localidade:'capital',ativo:true,nascimento:'',admissao:'',email:'teste.cadastro@example.com',telefone:'41912345678',telegram:'',cep:'',logradouro:'',numero:'',complemento:'',bairro:'',cidade:'',estado:''};
  await salvarPessoa({...base,nome:'TECNICO CENTRAL',matricula:'CENTRAL-01',regiao:'PR'},0);
  await salvarPessoa({...base,area:'administrativo',localidade:'',nome:'ADMINISTRATIVO CENTRAL',matricula:'CENTRAL-02',regiao:'PR'},0);
  await salvarFerias({nome:'TECNICO CENTRAL',matricula:'CENTRAL-01',regiao:'PR',area:'tecnico',localidade:'capital',ciclo:'2027',status:'confirmado',direito:30,vendidos:5,obs:'Cobertura fictícia',periodos:[{inicio:'2027-03-01',fim:'2027-03-10',retorno:''}]},0);
  irPara('tecnicos');
 });
 const lista=admin.locator('[data-acao="tecnico"][data-tid="TECNICO_CENTRAL"]');await lista.waitFor();
 assert.equal(await admin.locator('[data-acao="tecnico"][data-tid="ADMINISTRATIVO_CENTRAL"]').count(),0);
 await admin.evaluate(()=>salvarTecnico('TECNICO_CENTRAL',{telefone:'41987654321',email:'contato.central@example.com',localidade:'interior',meta:12,prazoUsadas:8}));
 let ver=await admin.evaluate(async()=>{const p=await lerPessoaParaEdicao({idPessoa:'CENTRAL-01',versao:1});const f=E.ferias.find(f=>f.matricula==='CENTRAL-01');return [p.telefone,p.email,p.localidade,f.localidade,f.periodos[0].inicio,f.direito,f.vendidos,E.cadastro.TECNICO_CENTRAL.meta,E.cadastro.TECNICO_CENTRAL.prazoUsadas];});
 assert.deepEqual(ver,['41987654321','contato.central@example.com','interior','interior','2027-03-01',30,5,12,8]);
 await admin.evaluate(async()=>{const p=await lerPessoaParaEdicao({idPessoa:'CENTRAL-01',versao:1});await salvarPessoa({...p,nome:'TECNICO CENTRAL CORRIGIDO',matricula:'00001234'},p.versao,p);irPara('cadastros-ferias');});
 await admin.getByText('00001234',{exact:true}).waitFor();
 assert.equal(await admin.evaluate(()=>E.cadastro.TECNICO_CENTRAL.nome),'TECNICO CENTRAL CORRIGIDO');
 assert.equal(await admin.evaluate(()=>E.cadastro.TECNICO_CENTRAL.matricula),'CENTRAL-01');
 await admin.getByText('Sem planejamento',{exact:true}).first().waitFor();
 // Atalho do aviso: lista exata, gravação de contato nas duas fichas, sem revalidar estoque.
 await admin.evaluate(async()=>{
  const base={area:'tecnico',localidade:'capital',ativo:true,nascimento:'',admissao:'',email:'',telefone:'',telegram:'',cep:'',logradouro:'',numero:'',complemento:'',bairro:'',cidade:'',estado:''};
  await salvarPessoa({...base,nome:'WHATS TESTE',matricula:'WHATS-01',regiao:'PR'},0);
  Object.assign(UI.tc,{busca:'FILTRO SEM RESULTADO',regiao:'SC'});irPara('tecnicos');
 });
 const qtdWhats=await admin.evaluate(()=>tecnicosSemWhatsApp().length);
 await admin.locator('.secao-resumo [data-acao="ver-tecnicos-sem-whats"]').click();
 const janelaWhats=admin.locator('.whatsapp-pendencias-modal');
 assert.equal(await janelaWhats.locator('[data-whats-tid]').count(),qtdWhats);
 const pendencia=janelaWhats.locator('[data-whats-tid="WHATS_TESTE"]');
 await pendencia.waitFor();assert.match(await pendencia.innerText(),/WHATS-01/);
 const revAntes=await admin.evaluate(async()=>(await Armazem.ler('cadastro/controle_pessoas',{servidor:true})).revisao);
 await pendencia.locator('[name="telefone"]').fill('123');await pendencia.getByRole('button',{name:'Salvar número'}).click();
 await pendencia.getByText('Informe um telefone brasileiro válido',{exact:false}).waitFor();
 await pendencia.locator('[name="telefone"]').fill('(41) 91234-5678');await pendencia.getByRole('button',{name:'Salvar número'}).click();
 await pendencia.waitFor({state:'detached'});
 assert.equal(await janelaWhats.locator('[data-whats-tid]').count(),qtdWhats-1);
 assert.deepEqual(await admin.evaluate(async()=>{
  const [p,c,r]=await Promise.all([Armazem.ler('pessoas/WHATS-01',{servidor:true}),Armazem.ler('cadastro/tecnicos',{servidor:true}),Armazem.ler('cadastro/controle_pessoas',{servidor:true})]);return [p.telefone,c.t.WHATS_TESTE.telefone,r.revisao];
 }),['5541912345678','5541912345678',revAntes]);
 await janelaWhats.locator('.modal-topo [data-fechar]').click();
 // Conferência quantitativa: PP sem chamado não desaparece do diagnóstico nem vira baixa.
 const resultadoConciliacao=await admin.evaluate(async()=>{
  const a=__itemPortal('RS','novas','PP-PENDENTE-TESTE',3,19);
  a.itens[0].tecNome='SEM CORRESPONDENCIA';a.itens[0].tipoEnvio='PP';a.itens[0].chamado='';
  a.itens.push({...a.itens[0],mat:'BACKUP-VALIDO-TESTE',tipoEnvio:'BACKUP',qtd:5,nf:'NF19B'});
  a.itens.push({...a.itens[0],tecNome:'999999999',qtd:8});
  a.linhasLidas=3;
  const r=await __importarRigoroso([a]),c=(await Armazem.ler('dados/indice',{servidor:true})).conciliacoes['novas:RS'];
  const docs=await Armazem.consultar('conferencias_importacao',{servidor:true});
  const pendencias=docs.flatMap(d=>d.itens).filter(i=>i.lote===r.lote&&i.motivo==='referencia_incompleta');
  irPara('importar');return [c.qtdOrigem,c.qtdAceita,c.qtdForaCadastro,c.qtdComAlerta,c.qtdCadastrados,pendencias.length,pendencias[0].detalheMotivo, E.novas.some(i=>i.mat==='PP-PENDENTE-TESTE'),dadosPdfTecnico('SEM_CORRESPONDENCIA','RS').grupos.find(g=>g.tipo==='novas').quantidade];
 });assert.deepEqual(resultadoConciliacao,[16,8,8,3,8,1,'PP sem chamado informado na origem',true,8]);
 await admin.locator('.conciliacao-importacao').waitFor();
 assert.deepEqual(erros,[]);console.log('Portal E2E: cadastro e vínculo exclusivo, login real no emulador, isolamento por UF, devolução/RMDF, histórico, importação vazia, reversão dos saldos e cadastros, exclusão/reativação e revogação passaram.');
}finally{await browser.close();await env.cleanup();}
