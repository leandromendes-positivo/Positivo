/* Cadastro central de colaboradores. Não modifica saldos, históricos ou permissões. */
const idCadastroPessoa=p=>String(p?.idPessoa||p?.id||p?.matricula||'').trim().toUpperCase();
const matCadastro=v=>String(v??'').trim().toUpperCase();
function fichaFonteCadastro(p){
 const id=idCadastroPessoa(p);
 return /^[A-Z0-9_-]{1,40}$/.test(id)&&matCadastro(p.matricula)===id&&p.nome&&['PR','SC','RS'].includes(p.regiao);
}
function vinculoCadastroTecnico(p,cadastro,pessoas){
 const id=idCadastroPessoa(p),nome=chaveTexto(p.nome),regiao=p.regiao,linhas=Object.entries(cadastro||{}).filter(([tid,c])=>c);
 const donos=linhas.filter(([tid,c])=>matCadastro(c.pessoaId||c.matricula)===id);
 if(donos.some(([tid,c])=>c.pessoaId&&c.matricula&&matCadastro(c.pessoaId)!==matCadastro(c.matricula)))return {erro:'identidade_divergente'};
 if(donos.length===1)return {tid:donos[0][0]};
 if(donos.length>1)return {erro:'matricula_ambigua'};
 const nomes=linhas.filter(([tid,c])=>c.regiao===regiao&&chaveTexto(c.nome||c.chave)===nome);
 if(nomes.length>1||nomes.some(([tid,c])=>!!(c.pessoaId||c.matricula)))return {erro:'nome_ou_vinculo_divergente'};
 if((pessoas||[]).some(q=>idCadastroPessoa(q)!==id&&q.regiao===regiao&&chaveTexto(q.nome)===nome))return {erro:'homonimo'};
 if(nomes.length===1)return {tid:nomes[0][0]};
 return {};
}
function planejarSincronizacaoTecnicos(pessoas,cadastro,opcoes={}){
 const lista=(pessoas||[]).filter(fichaFonteCadastro),resultado={...cadastro},alteracoes={},vinculos={},pendencias=[];
 const ativos=lista.filter(p=>p.ativo===true&&p.area==='tecnico');
 const ids=new Set(),destinos=new Set();
 for(const p of ativos){
  const id=idCadastroPessoa(p);if(opcoes.somenteId&&opcoes.somenteId!==id)continue;
  const v=vinculoCadastroTecnico(p,cadastro,lista);
  if(v.erro){pendencias.push(v.erro);continue;}
  let tid=v.tid;
  if(!tid){
   const preferido=idSeguro(chaveTexto(p.nome));tid=Object.hasOwn(resultado,preferido)?'PESSOA_'+id:preferido;
   if(Object.hasOwn(resultado,tid)){pendencias.push('id_reservado');continue;}
  }
  if(destinos.has(tid)){pendencias.push('destino_duplicado');continue;}
  destinos.add(tid);ids.add(id);vinculos[id]=tid;
  const anterior=resultado[tid]||{},novo=!resultado[tid];
  const preservar=k=>String(p[k]||anterior[k]||'');
  const d={...(novo?{apelido:'',meta:null,obs:''}:anterior),nome:String(p.nome).trim(),chave:chaveTexto(p.nome),regiao:p.regiao,tipo:'tecnico',
   matricula:id,matriculaAtual:matCadastro(p.matriculaAtual)||id,pessoaId:id,pessoaSincronizada:true,pessoaAtiva:true,
   telefone:preservar('telefone'),email:preservar('email'),localidade:['capital','interior'].includes(p.localidade)?p.localidade:preservar('localidade')};
  if(!['capital','interior',''].includes(d.localidade))d.localidade='';
  if(!novo&&opcoes.anteriorPessoa){
   // Atualiza somente contatos efetivamente editados na ficha central, preservando os demais.
   for(const k of ['telefone','email','localidade']){if(String(p[k]||'')===String(opcoes.anteriorPessoa[k]||''))d[k]=anterior[k]||String(p[k]||'');else d[k]=String(p[k]||'');}
  }
  if(opcoes.camposOperacionais)d.apelido=anterior.apelido||'';
  if(opcoes.camposOperacionais)for(const k of ['apelido','meta','obs','prazoUsadas','prazoNovas'])if(Object.hasOwn(opcoes.camposOperacionais,k))d[k]=opcoes.camposOperacionais[k];
  resultado[tid]=d;
  if(JSON.stringify(anterior)!==JSON.stringify(d))alteracoes[tid]=d;
 }
 // Fora da lista autorizada: não apagar, reativar, mover peças ou revogar acesso automaticamente.
 for(const [tid,c] of Object.entries(cadastro||{})){
  if(destinos.has(tid))continue;
  const id=matCadastro(c.pessoaId||c.matricula);
  if(opcoes.somenteId&&id!==opcoes.somenteId)continue;
  if(!opcoes.somenteId||id===opcoes.somenteId){
   const d={...c,pessoaSincronizada:false,pessoaAtiva:false};
   if(JSON.stringify(c)!==JSON.stringify(d)){resultado[tid]=d;alteracoes[tid]=d;}
  }
 }
 return {cadastro:resultado,alteracoes,vinculos,pendencias,ativos:ativos.length};
}
function dadosCadastraisFerias(p,f){
 if(!f||matCadastro(f.matricula)!==idCadastroPessoa(p))return null;
 const area=['tecnico','administrativo'].includes(p.area)?p.area:'';
 const d={...f,nome:String(p.nome).trim(),regiao:p.regiao};
 if(area){d.area=area;d.localidade=area==='tecnico'&&['capital','interior'].includes(p.localidade)?p.localidade:'';}
 else if(!['tecnico','administrativo'].includes(d.area)){delete d.area;delete d.localidade;}
 return d;
}
function planejamentoSincronizacaoFerias(pessoas,ferias){
 const porId=new Map(pessoas.filter(fichaFonteCadastro).map(p=>[idCadastroPessoa(p),p])),alteracoes=[];
 for(const f of ferias){
  const p=porId.get(matCadastro(f.matricula));
  if(!p||f.arquivado)continue;
  const d=dadosCadastraisFerias(p,f);
  if(['nome','regiao','area','localidade'].some(k=>d[k]!==f[k]))alteracoes.push({id:f.id,dados:d});
 }
 return alteracoes;
}

// Fonte comum para a relação atual: nunca ressuscitar nomes de históricos/planilhas.
function cadastroCentralEmUso(cadastro=E.cadastro){
 return (typeof E!=='undefined'&&E.integridadeObrigatoria===true)||Object.values(cadastro||{}).some(c=>c&&Object.hasOwn(c,'pessoaSincronizada'));
}
function tecnicoNaRelacaoAtual(tid,cadastro=E.cadastro){
 const c=cadastro?.[tid];
 if(!c||c.excluido===true||!['PR','SC','RS'].includes(c.regiao))return false;
 if(!cadastroCentralEmUso(cadastro))return c.pessoaSincronizada!==false;
 return c.pessoaSincronizada===true&&c.pessoaAtiva===true&&!!c.pessoaId&&matCadastro(c.matricula)===matCadastro(c.pessoaId);
}
// Mesma seleção para todas as visualizações de saldo, sem apagar dados de origem.
function pecaDaRelacaoAtual(i,cadastro=E.cadastro){
 if(!cadastroCentralEmUso(cadastro))return true;
 const c=cadastro?.[i.tid];
 return tecnicoNaRelacaoAtual(i.tid,cadastro)&&i.regiao===c.regiao&&(!i.matricula||matCadastro(i.matricula)===matCadastro(c.pessoaId||c.matricula));
}
function tecnicosDaRelacaoAtual(D=derivar()){
 return D.tecnicos.filter(t=>tecnicoNaRelacaoAtual(t.tid));
}
function assinaturaRelacaoAtual(cadastro=E.cadastro){
 return JSON.stringify(Object.entries(cadastro||{}).filter(([tid])=>tecnicoNaRelacaoAtual(tid,cadastro)).map(([tid,c])=>[tid,c.nome,c.regiao,c.matriculaAtual||c.matricula||'']).sort((a,b)=>a[0].localeCompare(b[0])));
}
async function conferirRelacaoParaExportar(assinatura){
 if(Acesso.modo!=='firebase')return;
 const doc=await Armazem.ler('cadastro/tecnicos',{servidor:true});
 if(!doc||assinaturaRelacaoAtual(doc.t||{})!==assinatura)throw new Error('A relação de técnicos foi atualizada. Reabra os relatórios antes de exportar.');
}
