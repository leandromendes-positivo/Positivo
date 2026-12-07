/* Cadastro privado: a chave original é permanente; a matrícula exibida pode ser corrigida. */
const CAMPOS_PESSOAS = [
 ['Dados pessoais',[['nome','Nome completo'],['nascimento','Data de nascimento','date'],['email','E-mail','email'],['telefone','Telefone','tel'],['telegram','@Telegram']]],
 ['Dados profissionais',[['matricula','Matrícula'],['regiao','Centro de Custo','regiao'],['admissao','Data de admissão','date'],['area','Área','area'],['localidade','Localidade','localidade'],['ativo','Situação','ativo']]],
 ['Endereço residencial',[['cep','CEP'],['logradouro','Logradouro'],['numero','Número'],['complemento','Complemento'],['bairro','Bairro'],['cidade','Cidade'],['estado','Estado']]]
];
const UIPessoas={busca:'',regiao:'',situacao:'ativo',mes:''};
function chavePessoa(m){return String(m||'').trim().toUpperCase();}
function identidadePessoa(p){return chavePessoa(p?.idPessoa||p?.id||p?.matricula);}
function matriculaExibicaoPessoa(m){
 const k=chavePessoa(m),p=(E.pessoas||[]).find(p=>chavePessoa(p.matricula)===k);
 return chavePessoa(p?.matriculaAtual)||k;
}
function matriculaInternaPessoa(m){
 const k=chavePessoa(m),p=(E.pessoas||[]).find(p=>chavePessoa(p.matriculaAtual||p.matricula)===k);
 return p?chavePessoa(p.matricula):k;
}
function matriculaEmUsoPessoa(nova,origem,pessoas,ferias,cadastro={}){
 const n=chavePessoa(nova),o=chavePessoa(origem);
 return (pessoas||[]).some(p=>chavePessoa(p.matricula)!==o&&(chavePessoa(p.matricula)===n||chavePessoa(p.matriculaAtual)===n))
  || (n!==o&&(ferias||[]).some(f=>chavePessoa(f.matricula)===n))
  || (n!==o&&Object.values(cadastro||{}).some(c=>chavePessoa(c.matricula)===n));
}

function dataPessoaValida(d){return typeof d==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(d)&&d>='1900-01-01'&&d<=hojeISO()&&somaDias(d,0)===d;}
function anosPessoa(d,hoje=hojeISO()){if(!d||!dataPessoaValida(d))return '—';return Number(hoje.slice(0,4))-Number(d.slice(0,4))-(hoje.slice(5)<d.slice(5)?1:0);}
function diaAniversarioPessoa(nascimento,ano){if(!nascimento)return '';const md=nascimento.slice(5);return ano+'-'+(md==='02-29'&&somaDias(ano+'-02-28',1).slice(5)==='03-01'?'02-28':md);}
// Uma ficha usa os mesmos campos e os mesmos controles, independentemente da origem.
function normalizarFichaPessoa(p){
 const dados={};
 for(const [grupo,campos] of CAMPOS_PESSOAS)for(const [k] of campos)dados[k]=k==='ativo'?p.ativo===true:String(p[k]??'');
 return {...p,...dados};
}
function pessoasDaBase(pessoas,ferias){
 const mapa=new Map();
 for(const f of [...(ferias||[])].sort((a,b)=>Number(!!b.arquivado)-Number(!!a.arquivado)||comparar(a.ciclo,b.ciclo))){
   const k=chavePessoa(f.matricula);if(!k)continue;
   mapa.set(k,{idPessoa:k,origemFerias:f.id,matricula:k,nome:f.nome,regiao:ufFerias(f.regiao),area:f.area||'',localidade:localidadeFerias(f)||'',ativo:!f.arquivado,versao:0});
 }
 for(const p of pessoas||[]){if(p.id===chavePessoa(p.matricula))mapa.set(p.id,{...p,idPessoa:p.id,matricula:chavePessoa(p.matriculaAtual||p.matricula)});}
 return [...mapa.values()].map(normalizarFichaPessoa).sort((a,b)=>comparar(a.nome,b.nome));
}
function pessoasEquipe(){return pessoasDaBase(podeAdministrar()?E.pessoas:[],E.ferias);}
function aniversariantesPessoa(hoje=hojeISO()){
 const ano=hoje.slice(0,4),prox=String(Number(ano)+1);
 return pessoasEquipe().filter(p=>p.ativo&&dataPessoaValida(p.nascimento)).map(p=>{
  const este=diaAniversarioPessoa(p.nascimento,ano),dia=este>=hoje?este:diaAniversarioPessoa(p.nascimento,prox);
  return {...p,dia,este};
 }).sort((a,b)=>comparar(a.dia,b.dia)||comparar(a.nome,b.nome));
}
async function carregarPessoasPrivadas(){
 E.pessoasErro='';
 if(!podeAdministrar()){E.pessoas=[];return;}
 const uid=identidadeAtual().uid;
 try{const docs=await Armazem.consultar('pessoas',{servidor:true});if(podeAdministrar()&&identidadeAtual().uid===uid)E.pessoas=docs;}
 catch(e){if(podeAdministrar()&&identidadeAtual().uid===uid)E.pessoasErro='Cadastro privado indisponível. Confira as regras de acesso e tente novamente.';}
}
function assinarPessoasPrivadas(){
 if(!podeAdministrar())return;
 let vigente=true;const uid=identidadeAtual().uid;
 const parar=Armazem.ouvirColecao('pessoas',docs=>{
   if(!vigente||!podeAdministrar()||identidadeAtual().uid!==uid)return;
   E.pessoas=docs;E.pessoasErro='';mudou();
 });
 E.ouvintes.push(()=>{vigente=false;parar();});
}
function limparPessoasPrivadas(){E.pessoas=[];E.pessoasErro='';Object.assign(UIPessoas,{busca:'',regiao:'',situacao:'ativo',mes:''});}
function pessoasMenu(atual){
 return '<nav class="pessoas-menu" aria-label="Gestão de pessoas">'+[['colaboradores','pessoas','Colaboradores','Cadastro e matchcode'],['ferias','calendario','Controle de férias','Programação e ciclos'],['aniversariantes','sino','Aniversariantes','Datas e alertas']].filter(([id])=>id==='ferias'||podeAdministrar()).map(([id,ic,t,d])=>'<button type="button" class="pessoas-menu-item" data-acao="ir" data-pagina="'+id+'" aria-current="'+(atual===id?'page':'false')+'">'+icone(ic)+'<span><strong>'+t+'</strong><small>'+d+'</small></span></button>').join('')+'</nav>';
}
function pessoasAviso(){return E.pessoasErro?'<p role="alert" class="ferias-conflito">'+esc(E.pessoasErro)+'</p>':'';}
function pessoasValor(p,k){
 const v=p[k];if(k==='ativo')return v===false?'Inativo':'Ativo';
 if(k==='nascimento'||k==='admissao')return v?fmtData(v):'';
 if(k==='area')return AREAS_FERIAS[v]||'';
 if(k==='localidade')return LOCALIDADES_FERIAS[v]||'';
 return String(v??'');
}
function pessoasLinhas(p){
 return CAMPOS_PESSOAS.flatMap(([grupo,campos])=>campos.map(([k,t])=>({k,t,v:pessoasValor(p,k),grupo})));
}
function pessoasFiltradas(){
 return pessoasEquipe().filter(p=>(!UIPessoas.busca||normBusca(p.nome+' '+p.matricula+' '+(p.email||'')).includes(normBusca(UIPessoas.busca)))&&(!UIPessoas.regiao||p.regiao===UIPessoas.regiao)&&(!UIPessoas.situacao||(UIPessoas.situacao==='ativo')===p.ativo));
}
function pessoasTabela(){
 const lista=pessoasFiltradas();
 return '<div class="colaboradores-resumo"><strong>'+lista.length+' colaboradores</strong><span>Um cadastro por matrícula</span></div><div class="colaboradores-tabela"><table><thead><tr><th>Colaborador</th><th>Matrícula</th><th>Centro de Custo</th><th>Admissão</th><th>E-mail</th><th>Situação</th><th>Ações</th></tr></thead><tbody>'+ (lista.map(p=>'<tr><th scope="row">'+esc(p.nome)+'<small>'+esc(perfilFerias(p))+'</small></th><td class="mono">'+esc(p.matricula)+'</td><td>'+esc(p.regiao||'—')+'</td><td>'+esc(pessoasValor(p,'admissao')||'—')+'</td><td>'+esc(p.email||'—')+'</td><td>'+pill(p.ativo?'ok':'neutro',p.ativo?'Ativo':'Inativo')+'</td><td><div class="colaboradores-acoes"><button class="btn pequeno" data-pessoa="ficha" data-id="'+esc(p.matricula)+'">Abrir ficha</button><button class="btn pequeno" data-pessoa="editar" data-id="'+esc(p.matricula)+'">Editar dados</button><button class="btn pequeno" data-pessoa="copiar" data-id="'+esc(p.matricula)+'">Copiar dados</button></div></td></tr>').join('')||'<tr><td colspan="7">Nenhum colaborador neste recorte.</td></tr>')+'</tbody></table></div>';
}
function renderPessoas(){
 if(!podeAdministrar())return '<p>Cadastro completo disponível apenas à administração.</p>';
 return '<section class="ferias pessoas-area">'+pessoasMenu('colaboradores')+'<header class="colaboradores-intro"><div><h2>Colaboradores</h2><p>Ficha individual, dados profissionais, endereço e matchcode. Os ciclos de férias continuam independentes.</p></div><button class="btn prim" data-pessoa="novo">'+icone('mais')+' Novo colaborador</button></header>'+pessoasAviso()+'<div class="ferias-filtros"><label class="campo"><span>Matchcode · busca instantânea</span><input type="search" data-pessoas-busca value="'+esc(UIPessoas.busca)+'" placeholder="Nome, matrícula ou e-mail"></label><label class="campo"><span>Centro de Custo</span><select data-pessoas-regiao><option value="">Todos</option>'+UFS_FERIAS.map(r=>'<option '+(UIPessoas.regiao===r?'selected':'')+'>'+r+'</option>').join('')+'</select></label><label class="campo"><span>Situação</span><select data-pessoas-situacao>'+[['','Todos'],['ativo','Ativos'],['inativo','Inativos']].map(([v,t])=>'<option value="'+v+'" '+(UIPessoas.situacao===v?'selected':'')+'>'+t+'</option>').join('')+'</select></label></div><div data-pessoas-tabela>'+pessoasTabela()+'</div></section>';
}
function renderAniversariantes(){
 if(!podeAdministrar())return '';
 const hoje=hojeISO(),todos=aniversariantesPessoa(hoje),mes=UIPessoas.mes||hoje.slice(5,7);
 const hojeLista=todos.filter(p=>p.dia===hoje),mesLista=todos.filter(p=>p.este.slice(5,7)===mes).sort((a,b)=>comparar(a.este,b.este)),proximos=todos.filter(p=>p.dia>hoje&&diffDias(hoje,p.dia)<=30);
 const lista=ps=>ps.length?ps.map(p=>'<div class="pessoas-aniv-linha"><div><strong>'+esc(p.nome)+'</strong><small>'+esc(p.regiao||'—')+' · '+esc(p.matricula)+'</small></div><span>'+esc(fmtData(diaAniversarioPessoa(p.nascimento,hoje.slice(0,4))).slice(0,5))+'</span><button class="btn pequeno" data-pessoa="ficha" data-id="'+esc(p.matricula)+'">Ficha</button></div>').join(''):'<p class="nota">Nenhum aniversariante neste período.</p>';
 return '<section class="ferias pessoas-area">'+pessoasMenu('aniversariantes')+'<header class="colaboradores-intro"><div><h2>Aniversariantes</h2><p>Notificações internas no dia do aniversário e resumo por e-mail para a administração principal às 07h55 (Brasília).</p></div></header>'+pessoasAviso()+'<div class="pessoas-aniv-grade"><article><h3>Hoje · '+hojeLista.length+'</h3>'+lista(hojeLista)+'</article><article><h3>Próximos 30 dias · '+proximos.length+'</h3>'+lista(proximos)+'</article><article><label class="campo"><span>Aniversariantes do mês</span><select data-pessoas-mes>'+Array.from({length:12},(_,i)=>{const v=String(i+1).padStart(2,'0');return '<option value="'+v+'" '+(v===mes?'selected':'')+'>'+new Intl.DateTimeFormat('pt-BR',{month:'long',timeZone:'UTC'}).format(new Date(Date.UTC(2024,i,1)))+'</option>';}).join('')+'</select></label>'+lista(mesLista)+'</article></div><p class="nota">Colaboradores sem nascimento cadastrado: '+pessoasEquipe().filter(p=>p.ativo&&!p.nascimento).length+'. Aniversários de 29/02 são lembrados em 28/02 nos anos não bissextos.</p></section>';
}
function copiarPessoa(p,grupo){
 exigirAdministrador();const linhas=pessoasLinhas(p).filter(l=>l.v&&(!grupo||l.grupo===grupo));
 return copiarTexto(linhas.map(l=>l.t+': '+l.v).join('\n'));
}
// Pessoas é indexado por matrícula; o estoque é indexado por identificador do relatório.
 // Reutilize o patrimônio existente somente quando a correspondência é inequívoca.
function tecnicoEquipamentosDaPessoa(p,cadastro=E.cadastro,equipe=pessoasEquipe()){
 const nome=chaveTexto(p.nome||''),mat=identidadePessoa(p),regiao=String(p.regiao||'').toUpperCase();
 const registros=Object.entries(cadastro||{}).filter(([tid,c])=>c);
 const porMatricula=registros.filter(([tid,c])=>mat&&chavePessoa(c.matricula)===mat);
 if(porMatricula.length===1)return porMatricula[0][0];
 if(porMatricula.length>1||!nome||!regiao)return '';
 const homonimos=equipe.filter(q=>identidadePessoa(q)!==mat&&chaveTexto(q.nome||'')===nome&&q.regiao===regiao);
 if(homonimos.length)return '';
 const porNome=registros.filter(([tid,c])=>c.regiao===regiao&&c.nome&&chaveTexto(c.nome)===nome&&!c.matricula);
 return porNome.length===1?porNome[0][0]:'';
}
function prepararEquipamentosPessoa(m,p,abaInicial='dados'){
 const topo=m.el.querySelector('.modal-topo'),corpo=m.el.querySelector('.modal-corpo');
 const tabs=document.createElement('nav');tabs.className='pessoa-ficha-submenu';tabs.setAttribute('role','tablist');tabs.setAttribute('aria-label','Seções da ficha do colaborador');
 const prefixo=topo.querySelector('h2').id;
 tabs.innerHTML='<button type="button" role="tab" data-pessoa-aba="dados" id="'+prefixo+'-dados-tab" aria-controls="'+prefixo+'-dados" aria-selected="true">Dados cadastrais</button><button type="button" role="tab" data-pessoa-aba="equipamentos" id="'+prefixo+'-equip-tab" aria-controls="'+prefixo+'-equip" aria-selected="false" tabindex="-1">'+icone('caixa')+' Equipamentos</button>';
 topo.insertBefore(tabs,topo.querySelector('[data-fechar]'));topo.classList.add('pessoa-ficha-topo');
 const dados=corpo.querySelector('.pessoas-ficha');dados.id=prefixo+'-dados';dados.setAttribute('role','tabpanel');dados.setAttribute('aria-labelledby',prefixo+'-dados-tab');
 const equip=document.createElement('section');equip.className='pessoa-equipamentos-painel';equip.id=prefixo+'-equip';equip.setAttribute('role','tabpanel');equip.setAttribute('aria-labelledby',prefixo+'-equip-tab');equip.hidden=true;corpo.appendChild(equip);
 const botoes=[...tabs.querySelectorAll('[data-pessoa-aba]')],pessoaId=identidadePessoa(p),chave='pessoa:'+pessoaId;
 const atualizar=()=>{
  if(!m.el.isConnected||!podeAdministrar())return;
  equip.innerHTML=painelEquipamentosFicha(chave);
  prepararFichaEquipamentos(chave,true,equip,p);
 };
 const selecionar=aba=>{
  if(!m.el.isConnected||!podeAdministrar())return;
  const mostrarEquip=aba==='equipamentos';
  for(const b of botoes){const ativo=b.dataset.pessoaAba===aba;b.setAttribute('aria-selected',String(ativo));b.tabIndex=ativo?0:-1;}
  dados.hidden=mostrarEquip;equip.hidden=!mostrarEquip;
  for(const b of m.el.querySelectorAll('[data-editar-pessoa],[data-copiar-todos]'))b.hidden=mostrarEquip;
  if(mostrarEquip)atualizar();else equip.replaceChildren();
  corpo.scrollTop=0;
 };
 for(const b of botoes){
  b.addEventListener('click',()=>selecionar(b.dataset.pessoaAba));
  b.addEventListener('keydown',e=>{if(!['ArrowLeft','ArrowRight','Home','End'].includes(e.key))return;e.preventDefault();const outro=e.key==='Home'?botoes[0]:e.key==='End'?botoes.at(-1):botoes[(botoes.indexOf(b)+1)%botoes.length];selecionar(outro.dataset.pessoaAba);outro.focus();});
 }
 equip.addEventListener('click',e=>{
  const b=e.target.closest('button');if(!b||!podeAdministrar())return;
  if(b.hasAttribute('data-pessoa-equip-atualizar')){atualizar();return;}
  if(!['editar-equipamentos-tecnico','recarregar-equipamentos-tecnico'].includes(b.dataset.acao))return;
  e.preventDefault();e.stopPropagation();
  if(b.dataset.tid!==chave)return;
  if(b.dataset.acao==='recarregar-equipamentos-tecnico')prepararFichaEquipamentos(chave,true,equip,p);
  else modalEquipamentosPessoa(p,()=>{if(!equip.hidden)atualizar();});
 });
 selecionar(abaInicial);
}
function fichaPessoa(p){
 exigirAdministrador();
 p=normalizarFichaPessoa(pessoasEquipe().find(q=>identidadePessoa(q)===identidadePessoa(p))||p);
 const linhas=pessoasLinhas(p);
 const corpo='<div class="pessoas-ficha"><header><span class="ferias-avatar">'+esc(p.nome.split(/\s+/).slice(0,2).map(n=>n[0]).join(''))+'</span><div><h3>'+esc(p.nome)+'</h3><p>'+esc(p.matricula)+' · '+esc(p.regiao||'Sem centro de custo')+'</p></div>'+pill(p.ativo?'ok':'neutro',p.ativo?'Ativo':'Inativo')+'</header><div class="pessoas-metricas"><div><small>Idade</small><strong>'+anosPessoa(p.nascimento)+'</strong></div><div><small>Tempo de empresa (anos completos)</small><strong>'+anosPessoa(p.admissao)+'</strong></div></div>'+CAMPOS_PESSOAS.map(([grupo])=>'<section><div class="pessoas-ficha-titulo"><h4>'+grupo+'</h4><button class="btn pequeno" data-copiar-grupo="'+esc(grupo)+'">Copiar grupo</button></div><div class="pessoas-ficha-grade">'+linhas.filter(l=>l.grupo===grupo).map(l=>'<div><small>'+l.t+'</small><strong>'+esc(l.v||'Não informado')+'</strong><button type="button" class="btn pequeno" data-copiar-campo="'+l.k+'" '+(!l.v?'disabled':'')+' aria-label="Copiar '+l.t+'">Copiar</button></div>').join('')+'</div></section>').join('')+'<section><h4>Férias vinculadas</h4>'+ (E.ferias.filter(f=>chavePessoa(f.matricula)===identidadePessoa(p)).map(f=>'<p>'+esc(f.ciclo)+' · '+esc(situacaoFerias(f))+' <button class="btn pequeno" data-pessoa-ferias="'+esc(f.id)+'">Ver / editar ciclo</button></p>').join('')||'<p class="nota">Sem ciclos cadastrados.</p>')+'<button class="btn" data-pessoa-ferias-novo>Programar férias</button></section></div>';
 const m=abrirModal({administrativo:true,titulo:'Ficha do colaborador',largura:'larga ficha-colaborador-modal',corpo,rodape:'<button class="btn" data-fechar>Fechar</button><button class="btn" data-editar-pessoa>Editar dados</button><button class="btn prim" data-copiar-todos>'+icone('copiar')+' Copiar todos os dados</button>'});
 prepararEquipamentosPessoa(m,p);
 m.el.addEventListener('click',e=>{if(!podeAdministrar()){m.fechar();return;}const b=e.target.closest('button');if(!b)return;if(b.hasAttribute('data-copiar-todos'))copiarPessoa(p);if(b.dataset.copiarGrupo)copiarPessoa(p,b.dataset.copiarGrupo);if(b.dataset.copiarCampo){const l=linhas.find(x=>x.k===b.dataset.copiarCampo);if(l?.v)copiarTexto(l.v);}if(b.hasAttribute('data-editar-pessoa')){m.fechar();modalPessoa(p);}if(b.dataset.pessoaFerias){const f=E.ferias.find(x=>x.id===b.dataset.pessoaFerias);if(f){m.fechar();modalFerias(f);}}if(b.hasAttribute('data-pessoa-ferias-novo')){m.fechar();modalFerias(undefined,p);}});
}
// Aceita o nome de usuário com ou sem @; não é necessário informar o telefone.
function normalizarTelegramPessoa(valor){
 const v=String(valor??'').trim();
 if(!v)return '';
 const usuario=v.startsWith('@')?v.slice(1):v;
 if(!/^[A-Za-z0-9_]{1,32}$/.test(usuario))throw new Error('Informe o @ do Telegram usando apenas letras, números e _ (até 32 caracteres), ou deixe em branco.');
 return '@'+usuario;
}
const LIMITES_PESSOA={nome:120,matricula:40,email:254,telefone:40,telegram:33,cep:9,logradouro:160,numero:30,complemento:100,bairro:100,cidade:100,estado:2};
function validarPessoa(p,permitirAreaPendente=false){
 if(!/^[A-Z0-9_-]{1,40}$/.test(p.matricula)||!p.nome||p.nome.length>120)throw new Error('Informe nome e matrícula válidos (letras, números, hífen ou sublinhado).');
 if(!UFS_FERIAS.includes(p.regiao)||(!Object.hasOwn(AREAS_FERIAS,p.area)&&!(permitirAreaPendente&&p.area==='')))throw new Error('Selecione Centro de Custo e área.');
 if(p.localidade&&!Object.hasOwn(LOCALIDADES_FERIAS,p.localidade)||p.area!=='tecnico'&&p.localidade)throw new Error('Localidade inválida.');
 if(typeof p.ativo!=='boolean')throw new Error('Selecione a situação do colaborador.');
 for(const [k,max] of Object.entries(LIMITES_PESSOA))if(p[k]!=null&&(typeof p[k]!=='string'||p[k].length>max))throw new Error('Revise '+(CAMPOS_PESSOAS.flatMap(g=>g[1]).find(c=>c[0]===k)?.[1]||k)+'.');
 for(const k of ['nascimento','admissao'])if(p[k]&&!dataPessoaValida(p[k]))throw new Error('Revise as datas de nascimento e admissão.');
 if(p.nascimento&&p.admissao&&p.admissao<p.nascimento)throw new Error('A admissão não pode anteceder o nascimento.');
 if(p.email&&!emailValido(p.email))throw new Error('Informe um e-mail válido.');
 if(p.cep&&!/^\d{5}-?\d{3}$/.test(p.cep))throw new Error('Informe um CEP válido.');
 if(p.estado&&!/^[A-Z]{2}$/.test(p.estado))throw new Error('Informe a sigla do estado do endereço.');
 return p;
}
function montarDadosPessoa(p,anterior,origem,versao){
 if((anterior?.versao||0)!==versao)throw Object.assign(new Error('Cadastro alterado em outra sessão.'),{code:'cadastro_concorrente'});
 const campos=CAMPOS_PESSOAS.flatMap(g=>g[1].map(c=>c[0])),d={};
 for(const k of campos)if(k!=='matricula'&&k!=='ativo'){
  const v=Object.hasOwn(p,k)?p[k]:anterior?.[k];
  d[k]=String(v??'').trim();
 }
 d.matricula=chavePessoa(p.matricula);d.ativo=p.ativo??anterior?.ativo??true;
 d.email=d.email.toLowerCase();d.estado=d.estado.toUpperCase();d.telegram=normalizarTelegramPessoa(d.telegram);
 if(d.area!=='tecnico')d.localidade='';
 validarPessoa(d,!!anterior&&anterior.area==='');
 return {...d,matricula:origem,matriculaAtual:d.matricula,versao:versao+1,atualizadoEm:carimboServidor(),atualizadoPor:identidadeAtual()};
}
// O identificador da peça e os documentos de equipamento/férias nunca mudam por causa de uma correção cadastral.
async function salvarPessoa(p,versao=0,original=null,opcoes={}){
 exigirAdministrador();
 const nova=chavePessoa(p.matricula),origem=identidadePessoa(original)||nova;
 if(!/^[A-Z0-9_-]{1,40}$/.test(nova)||!/^[A-Z0-9_-]{1,40}$/.test(origem))throw new Error('Informe uma matrícula válida.');
 const caminho='pessoas/'+origem,aliasPath='matriculas_pessoas/'+nova;
 const revisar=!!original&&nova!==chavePessoa(original.matricula);
 // A consulta inclui cadastros legados por ciclo para evitar colisão mesmo sem ficha privada.
 const revInicial=(await Armazem.ler('cadastro/controle_pessoas',{servidor:true}))?.revisao||0;
 const [pessoas,ferias,cadastroDoc]=await Promise.all([Armazem.consultar('pessoas',{servidor:true,preservarHistorico:true}),Armazem.consultar('ferias',{servidor:true,preservarHistorico:true}),Armazem.ler('cadastro/tecnicos',{servidor:true,preservarHistorico:true})]);
 if(matriculaEmUsoPessoa(nova,origem,pessoas,ferias,cadastroDoc?.t))throw new Error('Esta matrícula já pertence a outro colaborador. Nenhum dado foi alterado.');
 if(!original&&!versao&&ferias.some(f=>chavePessoa(f.matricula)===origem))throw new Error('Matrícula já cadastrada no controle de férias. Abra a ficha existente.');
 const preparar=(anterior,destino,alias,cad)=>{
  if(destino&&nova!==origem||alias&&alias.pessoa!==origem)throw new Error('Esta matrícula está vinculada a outro colaborador ou reservada no histórico.');
  const d=montarDadosPessoa({...p,matricula:nova},anterior,origem,versao);
  const antes=anterior||original;
  const fontes=[...pessoas.filter(q=>idCadastroPessoa(q)!==origem),{...d,id:origem}];
  const plano=planejarSincronizacaoTecnicos(fontes,cad?.t||{},{somenteId:origem,anteriorPessoa:antes,camposOperacionais:opcoes.camposOperacionais});
  if(opcoes.tid&&plano.vinculos[origem]!==opcoes.tid)throw new Error('O vínculo operacional mudou. Reabra o cadastro.');
  const cadastro=Object.keys(plano.alteracoes).length?{...cad,t:plano.cadastro}:null;
  return {d,cadastro,alterouMatricula:(anterior?.matriculaAtual||anterior?.matricula||origem)!==nova};
 };
 if(Acesso.modo==='firebase'){
  await Acesso.fs.runTransaction(async tx=>{
   const ref=Acesso.fs.doc(caminho),controle=Acesso.fs.doc('cadastro/controle_pessoas'),alias=Acesso.fs.doc(aliasPath),dest=Acesso.fs.doc('pessoas/'+nova),cad=Acesso.fs.doc('cadastro/tecnicos');
   const [snap,rev,reserva,alvo,operacional]=await Promise.all([tx.get(ref),tx.get(controle),tx.get(alias),tx.get(dest),tx.get(cad)]);
   if((rev.data()?.revisao||0)!==revInicial)throw Object.assign(new Error('A relação de colaboradores mudou durante a edição.'),{code:'cadastro_concorrente'});
   const anterior=snap.data()||null,{d,cadastro,alterouMatricula}=preparar(anterior,alvo.data(),reserva.data(),operacional.data());
   const ciclos=ferias.filter(f=>!f.arquivado&&matCadastro(f.matricula)===origem);
   const atualizados=await Promise.all(ciclos.map(f=>tx.get(Acesso.fs.doc('ferias/'+f.id))));
   const planos=planejamentoSincronizacaoFerias([{...d,id:origem}],atualizados.filter(s=>s.exists).map(s=>({...s.data(),id:s.id})));
   tx.set(ref,d);
   for(const f of planos){
    const novo={...f.dados,versao:(f.dados.versao||0)+1,evento:crypto.randomUUID(),atualizadoEm:carimboServidor(),atualizadoPor:identidadeAtual()};
    tx.set(Acesso.fs.doc('ferias/'+f.id),novo);tx.set(Acesso.fs.doc('historico_ferias/'+novo.evento),novo);
   }
   if(nova!==origem&&!reserva.exists)tx.set(alias,{pessoa:origem,matricula:nova,por:identidadeAtual(),em:carimboServidor()});
   if(alterouMatricula)tx.set(Acesso.fs.doc('historico_matriculas/'+crypto.randomUUID()),{pessoa:origem,anterior:anterior?.matriculaAtual||anterior?.matricula||origem,atual:nova,por:identidadeAtual(),em:carimboServidor()});
   if(cadastro)tx.set(cad,cadastro);
   if(cadastro||alterouMatricula||assinaturaFonteImportacao(anterior)!==assinaturaFonteImportacao(d))tx.set(controle,{revisao:(rev.data()?.revisao||0)+1});
  });
 }else{
  const anterior=await Armazem.ler(caminho),reserva=await Armazem.ler(aliasPath),alvo=await Armazem.ler('pessoas/'+nova),{d,cadastro,alterouMatricula}=preparar(anterior,alvo,reserva,cadastroDoc);
  await Armazem.gravar(caminho,d);
  if(nova!==origem&&!reserva)await Armazem.gravar(aliasPath,{pessoa:origem,matricula:nova,por:identidadeAtual(),em:carimboServidor()});
  if(alterouMatricula)await Armazem.gravar('historico_matriculas/'+crypto.randomUUID(),{pessoa:origem,anterior:anterior?.matriculaAtual||anterior?.matricula||origem,atual:nova,por:identidadeAtual(),em:carimboServidor()});
  if(cadastro){await Armazem.gravar('cadastro/tecnicos',cadastro);E.cadastro=cadastro.t;}
  for(const f of planejamentoSincronizacaoFerias([{...d,id:origem}],ferias)){const novo={...f.dados,versao:(f.dados.versao||0)+1,evento:crypto.randomUUID(),atualizadoEm:carimboServidor(),atualizadoPor:identidadeAtual()};await Armazem.gravar('ferias/'+f.id,novo);await Armazem.gravar('historico_ferias/'+novo.evento,novo);}
 }
 // A transação já foi confirmada: uma falha posterior de atualização da tela não é falha de gravação.
 try {
  await carregarPessoasPrivadas();E.ferias=await Armazem.consultar('ferias',{servidor:true});
  if(Acesso.modo==='firebase'){const [cad,rev]=await Promise.all([Armazem.ler('cadastro/tecnicos',{servidor:true}),Armazem.ler('cadastro/controle_pessoas',{servidor:true})]);E.cadastro=cad?.t||E.cadastro;E.revisaoCadastro=rev?.revisao||0;}
 }catch(e){toast('Cadastro gravado. Não foi possível atualizar a tela; recarregue os dados.','info');}
 if(revisar&&normBusca(UIPessoas.busca)===normBusca(original.matricula))UIPessoas.busca=nova;
 mudou();return nova;
}
// Leitura atual pela identidade permanente, nunca pela matrícula exibida editável.
async function lerPessoaParaEdicao(original){
 exigirAdministrador();
 const id=identidadePessoa(original);
 if(!/^[A-Z0-9_-]{1,40}$/.test(id))throw new Error('Identidade do colaborador inválida.');
 const raw=await Armazem.ler('pessoas/'+id,{servidor:true,preservarHistorico:true});
 if(raw){
  if(chavePessoa(raw.matricula)!==id)throw new Error('Identidade divergente. Nenhuma alteração foi realizada.');
  return normalizarFichaPessoa({...raw,id,idPessoa:id,matricula:chavePessoa(raw.matriculaAtual||raw.matricula)});
 }
 if(original.versao>0)throw new Error('O cadastro original não está disponível. Nenhum dado foi alterado.');
 // Fichas exclusivamente de férias continuam editáveis, inclusive se a origem foi atualizada.
 const ferias=await Armazem.consultar('ferias',{servidor:true,preservarHistorico:true});
 const legado=pessoasDaBase([],ferias).find(p=>identidadePessoa(p)===id);
 if(!legado)throw new Error('O colaborador não está mais disponível. Nenhum dado foi alterado.');
 return legado;
}
function valoresEdicaoPessoa(p){
 const d={};
 for(const [,campos] of CAMPOS_PESSOAS)for(const [k] of campos)d[k]=k==='ativo'?p[k]===true||p[k]==='true':String(p[k]??'').trim();
 d.matricula=chavePessoa(d.matricula);d.estado=d.estado.toUpperCase();d.email=d.email.toLowerCase();
 if(d.telegram)d.telegram=normalizarTelegramPessoa(d.telegram);
 if(d.area!=='tecnico')d.localidade='';
 return d;
}
// Conciliação de três versões: original visto, formulário digitado e ficha atual do servidor.
// Alterações independentes são combinadas; conflitos reais não são sobrescritos automaticamente.
function conciliarEdicaoPessoa(base,digitado,atual){
 const b=valoresEdicaoPessoa(base),d=valoresEdicaoPessoa(digitado),a=valoresEdicaoPessoa(atual);
 const resultado={...a},conflitos=[];
 for(const k of Object.keys(d)){
  if(d[k]===b[k])continue;
  if(a[k]===b[k]||a[k]===d[k])resultado[k]=d[k];
  else conflitos.push({k,meu:d[k],servidor:a[k]});
 }
 // Área e localidade formam uma unidade semântica. Não descartar mudança concorrente de localidade.
 const mudou=(x,y)=>x.area!==y.area||x.localidade!==y.localidade;
 if(mudou(d,b)&&mudou(a,b)&&mudou(d,a)){
  for(const k of ['area','localidade']){
   if(d[k]!==a[k]&&!conflitos.some(c=>c.k===k))conflitos.push({k,meu:d[k],servidor:a[k]});
   resultado[k]=a[k];
  }
 }
 return {resultado,conflitos};
}
async function salvarPessoaComConciliacao(digitado,base){
 exigirAdministrador();
 if(!base){await salvarPessoa(digitado,0,null);return {salvo:true};}
 const uid=identidadeAtual().uid;
 for(let tentativa=0;tentativa<3;tentativa++){
  const atual=await lerPessoaParaEdicao(base);
  if(!podeAdministrar()||identidadeAtual().uid!==uid)throw new Error('A sessão foi alterada. Nenhum dado foi salvo.');
  const {resultado,conflitos}=conciliarEdicaoPessoa(base,digitado,atual);
  if(conflitos.length)return {salvo:false,atual,resultado,conflitos};
  try{
   await salvarPessoa(resultado,atual.versao||0,atual);return {salvo:true};
  }catch(e){if(e.code!=='cadastro_concorrente')throw e;}
 }
 throw new Error('O cadastro continua sendo atualizado por outra sessão. Seus dados digitados foram mantidos; tente salvar novamente.');
}
async function modalPessoa(atual){
 exigirAdministrador();
 const uid=identidadeAtual().uid;
 if(atual){
  try{atual=await lerPessoaParaEdicao(atual);}catch(e){toast('Não foi possível abrir a versão atual do cadastro. '+e.message,'erro');return;}
  if(!podeAdministrar()||identidadeAtual().uid!==uid)return;
 }
 let base=atual?normalizarFichaPessoa(atual):null;
 const p=base||{ativo:true},areaPendente=!!base&&p.versao>0&&p.area==='',selects={regiao:UFS_FERIAS.map(r=>[r,r]),area:Object.entries(AREAS_FERIAS),localidade:Object.entries(LOCALIDADES_FERIAS),ativo:[['true','Ativo'],['false','Inativo']]};
 const limites=LIMITES_PESSOA;
 const campo=([k,t,tipo='text'])=>'<label class="campo"><span>'+t+'</span>'+ (selects[tipo]?'<select name="'+k+'" '+((['regiao','ativo'].includes(k)||k==='area'&&!areaPendente)?'required':'')+'>'+(tipo==='ativo'?'':'<option value="">'+(tipo==='area'&&areaPendente?'Não informada':'Selecione')+'</option>')+selects[tipo].map(([v,n])=>'<option value="'+esc(v)+'" '+(String(p[k])===v?'selected':'')+'>'+esc(n)+'</option>').join('')+'</select>':'<input name="'+k+'" type="'+tipo+'" value="'+esc(p[k]||'')+'" '+(limites[k]?'maxlength="'+limites[k]+'"':'')+' '+(['nome','matricula'].includes(k)?'required':'')+' '+(k==='telegram'?'placeholder="@usuario" autocomplete="off" autocapitalize="none" spellcheck="false"':'')+' '+(tipo==='date'?'min="1900-01-01" max="'+hojeISO()+'"':'')+'>')+'</label>';
 const m=abrirModal({administrativo:true,titulo:atual?'Editar ficha do colaborador':'Novo colaborador',subtitulo:'Dados privados · acesso exclusivo da administração',largura:'larga',corpo:'<form class="form pessoas-form">'+CAMPOS_PESSOAS.map(([grupo,campos])=>'<fieldset><legend>'+grupo+'</legend><div class="ferias-campos">'+campos.map(campo).join('')+'</div>'+(grupo==='Dados profissionais'?'<p class="nota">A matrícula pode ser corrigida. O vínculo interno, equipamentos e históricos são preservados.'+(areaPendente?' Área não informada: selecione Técnico ou Administrativo quando confirmar essa informação. A importação de peças exige a área Técnico.':'')+'</p>':'')+'</fieldset>').join('')+'<p role="alert" data-pessoa-erro></p></form><section class="pessoa-conflitos-edicao" data-pessoa-conflitos hidden></section>',rodape:'<button class="btn" data-fechar>Cancelar</button><button class="btn prim" data-pessoa-salvar>Salvar cadastro</button>'});
 const form=m.el.querySelector('form'),b=m.el.querySelector('[data-pessoa-salvar]'),painel=m.el.querySelector('[data-pessoa-conflitos]'),erro=m.el.querySelector('[data-pessoa-erro]');
 let conciliacao=null;
 const ler=()=>valoresEdicaoPessoa(Object.fromEntries(new FormData(form)));
 const limpar=()=>{conciliacao=null;painel.hidden=true;painel.replaceChildren();};
 const preencher=(d)=>{
  for(const [k,v] of Object.entries(d)){const el=form.elements[k];if(el){el.value=String(v);el.dispatchEvent(new Event('input',{bubbles:false}));}}
  form.elements.area.required=!(base&&base.versao>0&&base.area==='');
 };
 const rotulo=k=>CAMPOS_PESSOAS.flatMap(g=>g[1]).find(c=>c[0]===k)?.[1]||k;
 const formatar=(k,v)=>k==='ativo'?(v?'Ativo':'Inativo'):k==='area'?(AREAS_FERIAS[v]||'Não informada'):k==='localidade'?(LOCALIDADES_FERIAS[v]||'Não informada'):v||'Não informado';
 const mostrar=r=>{
  conciliacao=r;erro.textContent='';painel.hidden=false;
  painel.innerHTML='<h3>Confira os campos alterados em outra sessão</h3><p>Os outros dados digitados foram preservados. Escolha qual valor manter em cada campo e depois salve novamente.</p>'+r.conflitos.map(c=>'<label class="campo"><span>'+esc(rotulo(c.k))+'</span><select data-pessoa-escolha="'+esc(c.k)+'"><option value="">Escolher valor</option><option value="servidor">Atual: '+esc(formatar(c.k,c.servidor))+'</option><option value="meu">Meu: '+esc(formatar(c.k,c.meu))+'</option></select></label>').join('')+'<button type="button" class="btn" data-pessoa-aplicar-escolhas>Aplicar escolhas</button><p role="alert" data-pessoa-escolha-erro></p>';
  painel.scrollIntoView({block:'nearest'});
  painel.querySelector('[data-pessoa-aplicar-escolhas]').addEventListener('click',()=>{
   if(!conciliacao)return;
   const escolhas=[...painel.querySelectorAll('[data-pessoa-escolha]')];
   if(escolhas.some(el=>!el.value)){painel.querySelector('[data-pessoa-escolha-erro]').textContent='Escolha um valor em todos os campos divergentes.';return;}
   const r=conciliacao,d={...r.resultado};
   for(const el of escolhas){const c=r.conflitos.find(x=>x.k===el.dataset.pessoaEscolha);d[c.k]=el.value==='meu'?c.meu:c.servidor;}
   base=r.atual;limpar();preencher(d);erro.textContent='';toast('Escolhas aplicadas. Confira os dados e clique em Salvar cadastro.');
  });
 };
 form.addEventListener('input',()=>{if(conciliacao)limpar();});
 form.addEventListener('change',()=>{if(conciliacao)limpar();});
 const salvar=async()=>{
  if(b.disabled||!form.reportValidity())return;b.disabled=true;erro.textContent='';
  const grupos=[...form.querySelectorAll('fieldset')];
  try{
   const d=ler();grupos.forEach(g=>g.disabled=true);
   if(!base&&pessoasEquipe().some(x=>x.matricula===d.matricula))throw new Error('Matrícula já cadastrada. Localize a ficha para editar.');
   const r=await salvarPessoaComConciliacao(d,base);
   if(!r.salvo){mostrar(r);return;}
   m.fechar();toast('Cadastro salvo.');
  }catch(e){if(m.el.isConnected)erro.textContent=['permission-denied','sem_permissao'].includes(e.code)?'Não foi possível salvar o cadastro. Verifique as permissões e a versão do sistema; nenhuma alteração parcial foi aplicada.':e.message;}
  finally{if(m.el.isConnected){b.disabled=false;grupos.forEach(g=>g.disabled=false);}}
 };
 b.addEventListener('click',salvar);form.addEventListener('submit',e=>{e.preventDefault();salvar();});
}
function prepararPessoas(){
 const raiz=document.querySelector('.pessoas-area');if(!raiz||raiz.dataset.pessoasPreparada==='true')return;
 raiz.dataset.pessoasPreparada='true';
 const atualizar=()=>{const t=raiz.querySelector('[data-pessoas-tabela]');if(t)t.innerHTML=pessoasTabela();};
 raiz.querySelector('[data-pessoas-busca]')?.addEventListener('input',e=>{UIPessoas.busca=e.target.value;atualizar();});
 for(const [k,sel] of [['regiao','regiao'],['situacao','situacao'],['mes','mes']])raiz.querySelector('[data-pessoas-'+sel+']')?.addEventListener('change',e=>{UIPessoas[k]=e.target.value;if(k==='mes')renderizar(true);else atualizar();});
 raiz.addEventListener('click',e=>{const b=e.target.closest('[data-pessoa]');if(!b||!podeAdministrar())return;if(b.dataset.pessoa==='novo')return modalPessoa();const p=pessoasEquipe().find(x=>x.matricula===b.dataset.id);if(!p)return;if(b.dataset.pessoa==='ficha')fichaPessoa(p);else if(b.dataset.pessoa==='editar')modalPessoa(p);else if(b.dataset.pessoa==='copiar')copiarPessoa(p);});
}
