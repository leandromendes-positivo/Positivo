/* ==========================================================================
   Importação diária.

   Cada planilha é a FOTO do momento de uma região: o que está nela continua
   com o técnico; o que sumiu desde a última importação saiu (peça usada
   devolvida / saída de peça nova a classificar). A foto é gravada em partes com uma
   "geração" nova e só vira a atual quando o índice aponta para ela, então
   uma falha no meio do caminho não deixa os dados pela metade.
   ========================================================================== */

const LIMITE_PARTE = 150000; // caracteres por documento (o banco aceita até 256 KiB)

function dividirEmPartes(linhas) {
  const partes = [];
  let atual = [], tam = 0;
  for (const l of linhas) {
    const t = JSON.stringify(l).length + 1;
    if (atual.length && tam + t > LIMITE_PARTE) { partes.push(atual); atual = []; tam = 0; }
    atual.push(l);
    tam += t;
  }
  if (atual.length || !partes.length) partes.push(atual);
  return partes;
}

/** Calcula a nova foto de uma planilha e o que mudou em relação à anterior. */
function compararFoto(lido, hoje, agoraS, lote, foto = E, extravios = []) {
  const R = lido.regiao;
  if (lido.tipo === "usadas" || lido.tipo === 'rmdf') {
    const anteriores = new Map((foto[lido.tipo] || []).filter((u) => u.regiao === R).map((u) => [u.k, u]));
    const ocorrencias = new Map();
    const novas = [];
    let entradas = 0, mantidos = 0;
    for (const it of lido.itens) {
      const base = [R, it.tecChave, it.nf, it.remessa, it.mat, it.chamado, it.dataFT || ""].join("|");
      const n = ocorrencias.get(base) || 0;
      ocorrencias.set(base, n + 1);
      const k = hash36(base) + (n ? "." + n : "");
      const ant = anteriores.get(k);
      if (ant) mantidos++; else entradas++;
      novas.push({
        k, tid: idSeguro(it.tecChave), regiao: R, nf: it.nf, remessa: it.remessa, mat: it.mat,
        chamado: it.chamado, dataFT: it.dataFT, qtd: it.qtd, desde: ant ? ant.desde : hoje, ...(ant ? (ant.episodio?{episodio:ant.episodio}:{}) : {episodio:lote}), ...(ant?.perdaBaixada?{perdaBaixada:ant.perdaBaixada}:{}),
        qtdUso: Math.max(it.qtd, ant ? ant.qtdUso || ant.qtd : 0),
        matSol: it.matSol && it.matSol !== it.mat ? it.matSol : "",
      });
    }
    const quantidades = new Map(novas.map((u) => [u.k, u.qtd]));
    const saidas = [...anteriores.values()].map((u) => ({ ...u, qtd: Math.max(0, u.qtd - (quantidades.get(u.k) || 0)), qtdUso: u.qtdUso || u.qtd })).filter((u) => u.qtd > 0);
    const perdas = new Map(extravios.filter(p=>p.ativo).map(p=>[p.referencia,p]));
    const saidasPerdidas = [];
    const porChave = new Map(novas.map(u=>[u.k,u]));
    for(const u of saidas){
      if(typeof referenciaExtravio !== 'function')continue;
      const p=perdas.get(referenciaExtravio(u,lido.tipo)),qtd=Math.min(u.qtd,Math.max(0,(p?.qtd||0)-(u.perdaBaixada||0)));
      if(qtd>0){saidasPerdidas.push({id:p.id,qtd,tipo:lido.tipo,regiao:R,mat:u.mat,tid:u.tid,k:u.k});const atual=porChave.get(u.k);if(atual)atual.perdaBaixada=(u.perdaBaixada||0)+qtd;}
      u.qtdDevolvida=u.qtd-qtd;
    }
    const devolvidas = saidas.filter(u=>(u.qtdDevolvida??u.qtd)>0).map((u) => [
      u.k, u.tid, u.mat, u.chamado, u.dataFT || "", u.qtdDevolvida ?? u.qtd, agoraS,
      Math.max(0, diffDias((u.dataFT || u.desde).slice(0, 10), hoje)), R, lote,
      u.qtdUso, prazoDoTecnico(u.tid), u.desde, u.nf || "", u.remessa || "",
      ...(lido.tipo === 'rmdf' ? ['rmdf'] : []),
    ]);
    return {
      linhas: novas, devolvidas, movimentos: [], saidasPerdidas,
      resumo: { entradas, mantidos, saidas: saidas.length, saidasQtd: somar(saidas, (u) => u.qtd), saidasPerdidasQtd: somar(saidasPerdidas,p=>p.qtd), saidasDevolvidasQtd: somar(devolvidas,d=>d[5]), qtd: somar(novas, (u) => u.qtd), itens: novas.length },
    };
  }
  // novas: agrega por técnico + material + tipo de envio
  const anteriores = new Map(foto.novas.filter((n) => n.regiao === R).map((n) => [`${n.tid}|${n.mat}|${n.tipoEnvio}`, n]));
  const primeiraObservacao = new Map();
  for (const n of anteriores.values()) {
    const chave = `${n.tid}|${n.mat}`, anterior = primeiraObservacao.get(chave);
    if (!anterior || n.desde < anterior) primeiraObservacao.set(chave, n.desde);
  }
  const agg = new Map();
  for (const it of lido.itens) {
    const tid = idSeguro(it.tecChave);
    const chave = `${tid}|${it.mat}|${it.tipoEnvio}`;
    let a = agg.get(chave);
    if (!a) {
      const ant = anteriores.get(chave);
      agg.set(chave, (a = { tid, regiao: R, mat: it.mat, tipoEnvio: it.tipoEnvio, qtd: 0, linhas: 0, desde: ant ? ant.desde : primeiraObservacao.get(`${tid}|${it.mat}`) || hoje, ...(ant ? (ant.episodio?{episodio:ant.episodio}:{}) : {episodio:lote}) }));
    }
    a.qtd += it.qtd;
    a.linhas++;
  }
  let entradas = 0, alterados = 0;
  for (const [chave, a] of agg) {
    const ant = anteriores.get(chave);
    if (!ant) entradas++;
    else if (ant.qtd !== a.qtd) alterados++;
  }
  const saidas = [...anteriores.keys()].filter((c) => !agg.has(c)).length;
  const linhas = [...agg.values()];
  // Tipo de envio pode mudar sem saída física; compare o total por técnico/material.
  const agruparSaldo = (lista) => {
    const mapa = new Map();
    for (const n of lista) {
      const chave = `${n.tid}|${n.mat}`;
      const a = mapa.get(chave) || { ...n, qtd: 0 };
      a.qtd += n.qtd; if (n.desde < a.desde) a.desde = n.desde;
      mapa.set(chave, a);
    }
    return mapa;
  };
  const saldosAntes = agruparSaldo([...anteriores.values()]), saldosDepois = agruparSaldo(linhas);
  const movimentos = [];
  for (const [chave, ant] of saldosAntes) {
    const qtd = ant.qtd - (saldosDepois.get(chave)?.qtd || 0);
    if (qtd > 0) movimentos.push({ k: `${lote}-${hash36(R + '|' + chave)}`, lote, tid: ant.tid, regiao: R, mat: ant.mat, qtd, desde: ant.desde,
      ...(hoje >= INICIO_CONTAGEM_NOVAS ? {contagemDesde:inicioContagemNova(ant.desde, hoje)} : {}),
      em: agoraS, dias: diasComPecaNova(ant.desde, hoje), prazo: prazoDoTecnico(ant.tid, 'novas'), destino: "pendente" });
  }
  return {
    linhas, devolvidas: [], movimentos,
    resumo: {
      entradas, alterados, saidas, qtd: somar(linhas, (n) => n.qtd), itens: linhas.length,
      qtdAntes: somar([...anteriores.values()], (n) => n.qtd),
    },
  };
}

/** Na mesma atualização, a entrada em RMDF reclassifica a saída de novas, sem devolução fictícia. */
function reconciliarRmdfNoLote(fotos, fotoBase) {
  for(const [chave,r] of fotos){
    if(!chave.startsWith('rmdf:'))continue;
    const uf=chave.split(':')[1], novas=fotos.get(`novas:${uf}`);if(!novas)continue;
    const antes=new Map((fotoBase.rmdf||[]).filter(i=>i.regiao===uf).map(i=>[i.k,i.qtd])), entradas=new Map();
    // Entrada e devolução do mesmo material podem acontecer juntas em referências diferentes.
    for(const i of r.linhas){const k=JSON.stringify([i.tid,i.mat]);entradas.set(k,(entradas.get(k)||0)+Math.max(0,i.qtd-(antes.get(i.k)||0)));}
    novas.movimentos=novas.movimentos.flatMap(m=>{
      const k=JSON.stringify([m.tid,m.mat]),q=Math.min(m.qtd,entradas.get(k)||0);if(!q)return [m];
      entradas.set(k,entradas.get(k)-q);
      const reclassificada={...m,k:`${m.k}-rmdf`,qtd:q,destino:'rmdf',origemClassificacao:'importacao'};
      return q===m.qtd?[reclassificada]:[reclassificada,{...m,qtd:m.qtd-q}];
    });
  }
}

/** Saldo oficial e arquivo de saídas entram juntos no Firebase. */
// Recibo de importação: o índice e o lote são confirmados na mesma transação.
// Nunca repetir uma gravação cujo resultado ainda não foi confirmado pelo servidor.
let importacaoPendenteLocal=null;
function chaveReciboImportacao(){return 'cp-importacao-pendente-v1:'+Acesso.projeto+':'+identidadeAtual().uid;}
function guardarReciboPendente(recibo){
 importacaoPendenteLocal=recibo;
 try{if(recibo)sessionStorage.setItem(chaveReciboImportacao(),JSON.stringify(recibo));else sessionStorage.removeItem(chaveReciboImportacao());}catch{}
}
function lerReciboPendente(){
 try{const r=JSON.parse(sessionStorage.getItem(chaveReciboImportacao())||'null');if(r&&/^L[A-Za-z0-9_-]{8,80}$/.test(r.lote)&&Number.isSafeInteger(r.versao))return r;}catch{}
 const r=importacaoPendenteLocal;return r&&r.chave===chaveReciboImportacao()?r:null;
}
async function consultarReciboImportacao(r){
 const doc=await Armazem.ler('importacoes/'+r.lote,{servidor:true});
 if(!doc)return null;
 if(doc.versaoIndice!==r.versao||doc.integridade!==1||doc.desfeito)throw new Error('O recibo da importação não corresponde ao lote esperado. Nenhum novo lote foi iniciado.');
 return doc;
}
async function recuperarImportacaoPendente(aoProgresso){
 if(Acesso.modo!=='firebase')return null;
 const r=lerReciboPendente();if(!r)return null;
 aoProgresso('Verificando se a tentativa anterior foi concluída…');
 let doc;
 try{doc=await consultarReciboImportacao(r);}
 catch(e){throw Object.assign(new Error('Não foi possível confirmar o resultado do lote anterior. A próxima tentativa consultará o recibo antes de gravar; nenhum novo lote foi iniciado.'),{code:'importacao_indeterminada',amigavel:true});}
 if(!doc){guardarReciboPendente(null);return null;}
 guardarReciboPendente(null);
 const avisos=[...(doc.avisos||[]),'O lote anterior já estava confirmado no servidor. Não foi gravado novamente.'];
 try{await carregarTudo();if(typeof E!=='undefined'&&E.status!=='pronto')throw new Error('Atualização da tela incompleta');}catch(e){avisos.push('Recarregue a tela para consultar os saldos já gravados.');}
 return {lote:r.lote,resultados:doc.arquivos||[],avisos,devolvidas:doc.devolvidas||0,conferencias:doc.conferencias||0,recuperado:true};
}
function tamanhoImportacao(v){return new TextEncoder().encode(JSON.stringify(codificarFS(v))).length;}
function validarTamanhoImportacao(registro,docs,extra={}){
 if(tamanhoImportacao(registro)>800000||docs.length>440||docs.some(([,d])=>tamanhoImportacao(d)>800000)||tamanhoImportacao([registro,docs,extra])>6000000)throw new Error('O lote excede o limite seguro de gravação. Importe um tipo e Centro de Custo por vez. Nenhum saldo foi alterado.');
}

async function confirmarImportacaoNoBanco({ indice, registro, lote, devolvidas, movimentos, hoje, portal, conferencias=[], cadastroRigoroso=null, fontesRigorosas=[], catalogoRigoroso=null, aoProgresso=()=>{} }) {
  const docs = [];
  if (devolvidas.length) dividirEmPartes(devolvidas).forEach((itens,n)=>docs.push([`devolucoes/${lote}-${n}`,{data:hoje,lote,itens,atualizadoEm:agoraISO()}]));
  if (movimentos.length) dividirEmPartes(movimentos).forEach((itens,n)=>docs.push([`movimentos/${lote}-${n}`,{data:hoje,lote,itens}]));
  if(conferencias.length)dividirEmPartes(conferencias).forEach((itens,n)=>docs.push([`conferencias_importacao/${lote}-${n}`,{lote,data:hoje,itens:itens.map((i,k)=>({...i,id:`${lote}-${n}-${k}`}))}]));
  if (indice.integridade===1)validarTamanhoImportacao(registro,docs,{indice,portal,cadastro:cadastroRigoroso?.dados||{},catalogo:catalogoRigoroso?.novos||{}});
  else if (docs.length > 450 || JSON.stringify(docs).length > 8000000) throw new Error('Este lote é muito grande. Importe menos regiões por vez.');
  if (Acesso.modo === 'firebase') {
    const ref=Acesso.fs.doc('dados/indice'),reciboRef=Acesso.fs.doc('importacoes/'+lote);
    const recibo=indice.integridade===1?{lote,versao:indice.versao,chave:chaveReciboImportacao()}:null;
    if(recibo)guardarReciboPendente(recibo);
    try{
    await Acesso.fs.runTransaction(async tx => {
      const [atual,existente]=await Promise.all([tx.get(ref),tx.get(reciboRef)]);
      if(existente.exists){
        if(recibo&&existente.data()?.versaoIndice===indice.versao&&existente.data()?.integridade===1)return;
        throw new Error('Já existe um registro para este lote. Nenhum saldo foi alterado.');
      }
      if(cadastroRigoroso){
        const cadRef=Acesso.fs.doc('cadastro/tecnicos'),controleRef=Acesso.fs.doc('cadastro/controle_pessoas'),[cad,controle]=await Promise.all([tx.get(cadRef),tx.get(controleRef)]);
        if((controle.data()?.revisao||0)!==indice.revisaoCadastro)throw new Error('A lista de pessoas foi alterada durante a importação. Reabra e confira o lote.');
        if(assinaturaRegistroImportacao(decodificarFS(cad.data()?.t||{}))!==cadastroRigoroso.assinatura)throw new Error('Cadastro operacional alterado durante a importação. Reabra e confira o lote.');
        const fichas=await Promise.all(fontesRigorosas.map(f=>tx.get(Acesso.fs.doc(f.path))));
        for(let n=0;n<fontesRigorosas.length;n++){
          const doc=fichas[n],f=fontesRigorosas[n];
          if(!doc.exists||assinaturaFonteImportacao(doc.data())!==f.assinatura)throw new Error('O cadastro de pessoas mudou durante a importação. Reabra e confira o lote.');
        }
        if(catalogoRigoroso){
          const catRef=Acesso.fs.doc('dados/catalogo'),cat=await tx.get(catRef);
          const m=decodificarFS(cat.data()?.m||{});
          for(const [mat,antes] of Object.entries(catalogoRigoroso.antes))if((m[mat]??null)!==antes)throw new Error('O catálogo de materiais mudou durante a importação. Confira novamente o lote.');
          if(Object.keys(catalogoRigoroso.novos).length)tx.set(catRef,{m:codificarFS(catalogoRigoroso.novos)},{merge:true});
        }
        if(assinaturaRegistroImportacao(cadastroRigoroso.dados)!==cadastroRigoroso.assinatura)tx.set(cadRef,{...cad.data(),t:codificarFS(cadastroRigoroso.dados)});
      }
      if ((atual.data()?.versao || 0) !== (indice.versao - 1)) throw Object.assign(new Error('Outra pessoa importou planilhas durante esta atualização. Recarregue e importe novamente.'), { amigavel: true });
      for (const [c,d] of docs) tx.set(Acesso.fs.doc(c),codificarFS(d));
      tx.set(Acesso.fs.doc(`importacoes/${lote}`),codificarFS(registro));
      if (portal) tx.set(Acesso.fs.doc('portal/controle'),portal);
      if(indice.integridade===1)tx.set(ref,codificarFS(mesclarIndiceRigoroso(decodificarFS(atual.data()||{}),indice)));
      else tx.set(ref,codificarFS(indice),{merge:true});
    });
    }catch(e){
      if(!recibo)throw e;
      // Uma rejeição do cliente não prova que a transação falhou no servidor.
      aoProgresso('Confirmando o recibo do lote no servidor…');
      let confirmado;
      try{confirmado=await consultarReciboImportacao(recibo);}catch{
        throw Object.assign(new Error('O resultado da gravação ainda não pôde ser confirmado. Use Tentar de novo para consultar o recibo antes de iniciar outro lote.'),{code:'importacao_indeterminada',amigavel:true});
      }
      if(!confirmado){guardarReciboPendente(null);throw e;}
    }
  } else {
    const gravados=[];
    try {
      for (const [c,d] of docs) { await Armazem.gravar(c,d);gravados.push(c); }
      await Armazem.gravar(`importacoes/${lote}`,registro);gravados.push(`importacoes/${lote}`);
      if(indice.integridade===1)await Armazem.gravar('dados/indice',mesclarIndiceRigoroso(await Armazem.ler('dados/indice')||{},indice));
      else await Armazem.mesclar('dados/indice',indice,E.existe.indice);
    } catch(e) { for(const c of gravados) await Armazem.apagar(c);throw e; }
  }
  return {
    devolucoes:docs.filter(([c])=>c.startsWith('devolucoes/')).flatMap(([c,d])=>d.itens.map(l=>decodificarDevolucao(l,c.split('/')[1]))),
    movimentos:docs.filter(([c])=>c.startsWith('movimentos/')).flatMap(([c,d])=>d.itens.map(m=>({...m,doc:c.split('/')[1]}))),
  };
}

/**
 * Importa um conjunto de planilhas já lidas.
 * aoProgresso(texto) recebe mensagens para a tela.
 */
async function importarLote(lidos, aoProgresso = () => {}, opcoes = {}) {
  exigirAdministrador();
  const pendente=await recuperarImportacaoPendente(aoProgresso);if(pendente)return pendente;
  const rigorosa=Acesso.modo==='firebase'||opcoes.rigoroso===true||E.indice.integridade===1;
  const hoje = hojeISO();
  const dataRelatorio=rigorosa?(opcoes.dataRelatorio||''):hoje;
  if(rigorosa&&(!/^\d{4}-\d{2}-\d{2}$/.test(dataRelatorio)||dataRelatorio>hoje||somaDias(dataRelatorio,0)!==dataRelatorio))throw new Error('Informe a data real da foto exportada (até hoje). Nenhum saldo foi alterado.');
  const agoraS = agoraISO();
  const lote = "L" + carimbo() + Math.random().toString(36).slice(2, 6);
  const gen = "g" + carimbo() + crypto.randomUUID().replaceAll("-", "");
  const avisos = [];

  // Capture uma foto consistente, independente das atualizações do listener.
  const indiceBase = structuredClone((Armazem.online ? await Armazem.ler('dados/indice',{servidor:true}) : E.indice) || { arquivos: {}, anterior: {} });
  const fotoBase = { usadas: E.usadas, novas: E.novas, rmdf: E.rmdf||[] };
  if (Armazem.online) {
    aoProgresso('Conferindo o estoque anterior…');
    const entradas = Object.entries(indiceBase.arquivos || {}).filter(([,ent]) => ent && ent.gen);
    const listas = await Promise.all(entradas.map(([chave,ent]) => lerArquivoDoIndice(chave,ent,true)));
    fotoBase.usadas = []; fotoBase.novas = []; fotoBase.rmdf = [];
    entradas.forEach(([chave],i) => fotoBase[chave.split(':')[0]].push(...listas[i]));
  }

  let autorizacao=null,cadastroBase=E.cadastro,catalogoBase=E.catalogo,fontesRigorosas=[],revisoes=[],historicoImportacoes=[],revisaoCadastro=0;
  const bloqueados={...(indiceBase.gruposBloqueados||{})},conciliacoes={...(indiceBase.conciliacoes||{})};
  if(rigorosa){
    aoProgresso('Validando a lista de colaboradores cadastrados…');
    revisaoCadastro=(await Armazem.ler('cadastro/controle_pessoas',{servidor:true}))?.revisao||0;
    const [pessoas,ferias,cad,revisoesDocs,historico,cat]=await Promise.all([Armazem.consultar('pessoas',{servidor:true}),Armazem.consultar('ferias',{servidor:true}),Armazem.ler('cadastro/tecnicos',{servidor:true}),Armazem.consultar('conferencias_importacao',{servidor:true}),Armazem.consultar('importacoes',{servidor:true}),Armazem.ler('dados/catalogo',{servidor:true})]);
    cadastroBase=cad?.t||{};catalogoBase=cat?.m||{};
    autorizacao=autorizacoesImportacao(pessoas,ferias,cadastroBase);
    if(!Object.keys(autorizacao.autorizados).length)throw new Error('Nenhum técnico ativo com matrícula, nome e Centro de Custo autorizado em Pessoas. Confira os cadastros antes de importar.');
    avisos.push(...autorizacao.avisos);
    // A transação verifica as fichas usadas na autorização. Dados de férias legados permanecem preservados.
    fontesRigorosas=pessoas.filter(p=>Object.values(autorizacao.autorizados).includes(p.matricula)).map(p=>{const {id,...d}=p;return {path:'pessoas/'+id,assinatura:assinaturaFonteImportacao(d)};});
    for(const f of ferias.filter(f=>Object.values(autorizacao.autorizados).includes(String(f.matricula||'').trim().toUpperCase())&&!pessoas.some(p=>p.matricula===f.matricula))){const {id,...d}=f;fontesRigorosas.push({path:'ferias/'+id,assinatura:assinaturaFonteImportacao(d)});}
    revisoes=revisoesDocs.flatMap(d=>d.itens||[]);
    historicoImportacoes=historico;
  }
  const grupos = new Map();
  const recebidosRigorosos=[];
  for (const l of lidos) {
    if (!["usadas","novas","rmdf"].includes(l.tipo) || !Object.hasOwn(UFS,l.regiao) || regiaoDesativada(l.regiao)) throw new Error("Tipo ou Centro de Custo inválidos na importação.");
    const chave = `${l.tipo}:${l.regiao}`;
    if (grupos.has(chave)) throw new Error(`Há mais de uma planilha de ${l.tipo} do Centro de Custo ${l.regiao}. Remova a duplicada; nenhum saldo foi atualizado.`);
    if(rigorosa){
      if(recebidosRigorosos.some(x=>x.chave===chave))throw new Error('Há mais de um relatório de '+chave+' no lote.');
      const atual=indiceBase.arquivos?.[chave],r=await analisarRelatorioRigoroso(l,autorizacao);
      if(atual?.dataRelatorio&&dataRelatorio<atual.dataRelatorio)throw new Error('A data do relatório '+l.nome+' é anterior à última foto aceita.');
      const antigo=r.itens.length>0&&historicoImportacoes.some(h=>!h.desfeito&&(h.arquivos||[]).some(x=>!x.bloqueado&&x.tipo===l.tipo&&x.regiao===l.regiao&&((x.hashRigoroso&&x.hashRigoroso===r.hashRigoroso&&r.hashRigoroso!==atual?.hashRigoroso)||(x.hash&&x.hash===l.hash&&l.hash!==atual?.hash))));
      if(antigo||(r.itens.length>0&&l.hash&&indiceBase.anterior?.[chave]?.hash===l.hash&&atual?.hash!==l.hash))throw new Error('Relatório já substituído detectado: '+l.nome+'. Exporte uma nova foto atual do sistema. Nenhum saldo foi alterado.');
      recebidosRigorosos.push({chave,rel:r});
      bloqueados[chave]=r.bloqueado;
      conciliacoes[chave]={...r.conciliacao,lote,dataRelatorio,bloqueado:r.bloqueado};
      if(!r.bloqueado)grupos.set(chave,r);
      continue;
    }
    grupos.set(chave, l);
  }

  const anterioresReenviadas=[...grupos.entries()].filter(([chave,l])=>l.hash&&indiceBase.arquivos?.[chave]?.hash&&indiceBase.anterior?.[chave]?.hash===l.hash&&indiceBase.arquivos[chave].hash!==l.hash).map(([chave,l])=>({chave,nome:l.nome}));
  if(!rigorosa&&anterioresReenviadas.length&&!(await opcoes.confirmarAnterior?.(anterioresReenviadas)))throw new Error('O arquivo coincide com uma versão anterior do estoque. Confirme que o relatório é atual antes de substituir os saldos.');
  // técnicos novos e descrições de material
  const novosTecs = rigorosa?{...autorizacao.novos}:{};
  const novosMats = {};
  for (const l of grupos.values()) {
    for (const it of l.itens) {
      const tid = rigorosa?it.tid:idSeguro(it.tecChave);
      if(rigorosa){if(it.desc&&catalogoBase[it.mat]!==it.desc)novosMats[it.mat]=it.desc;continue;}
      if (!E.cadastro[tid] && !novosTecs[tid]) {
        novosTecs[tid] = {
          chave: it.tecChave, nome: it.tecNome, apelido: "", regiao: l.regiao,
          tipo: "tecnico",
          meta: null, telefone: "", email: "", obs: "", criadoEm: agoraS,
        };
      } else if (E.cadastro[tid] && !E.cadastro[tid].regiao && !novosTecs[tid]) {
        novosTecs[tid] = { regiao: l.regiao };
      }
      if (it.desc && E.catalogo[it.mat] !== it.desc) novosMats[it.mat] = it.desc;
    }
  }

  // Nomes normalizados não podem colidir com outro identificador já cadastrado.
  const identidades = new Map();
  if(!rigorosa)for (const l of grupos.values()) for (const it of l.itens) {
    const tid=idSeguro(it.tecChave), anterior=identidades.get(tid) || E.cadastro[tid]?.chave;
    if (anterior && anterior!==it.tecChave) throw new Error('Dois técnicos geraram o mesmo identificador. Corrija os nomes na origem antes de importar.');
    identidades.set(tid,it.tecChave);
  }
  // novas fotos
  const resultados = [];
  const devolvidas = [];
  const movimentos = [];
  const fotos = new Map(),conferencias=[],reentradas=[];
  // Falhar com segurança se não for possível consultar perdas registradas antes da conciliação.
  const extravios = typeof referenciaExtravio === 'function' ? await Armazem.consultar('extravios',{servidor:true}) : [];
  for (const [chave, l] of grupos) {
    const r = rigorosa?await compararFotoRigorosa(l,hoje,agoraS,lote,fotoBase,autorizacao,revisoes,extravios):compararFoto(l, hoje, agoraS, lote, fotoBase, extravios);
    if(rigorosa){conferencias.push(...r.conferencias);reentradas.push(...r.reentradas);}
    fotos.set(chave, r);
    resultados.push({ nome: l.nome, regiao: l.regiao, tipo: l.tipo, linhas: l.linhasLidas, avisos: l.avisos||[], ...(rigorosa?{hash:l.hash||'',hashRigoroso:l.hashRigoroso,dataRelatorio,ignoradasDetalhes:l.ignoradosRigorosos.filter(i=>i.categoria==='pendencia_origem').slice(0,40),conciliacao:l.conciliacao}:{}), ...r.resumo });
  }
  if(!rigorosa)reconciliarRmdfNoLote(fotos, fotoBase);
  else {
    // Alertas sobre referências são registrados à parte; as peças continuam no saldo.
    for(const {rel:l} of recebidosRigorosos)for(const i of l.pendenciasOrigem||[]){const d=dadosSaidaRigorosa(i,l.tipo,lote,hoje,agoraS,'referencia_incompleta',i.qtd,i.qtd);conferencias.push({...d,linhaOrigem:i.linhaOrigem||0,detalheMotivo:i.motivoOrigem,descricao:String(i.desc||'').slice(0,300)});}
    for(const {rel:l} of recebidosRigorosos.filter(x=>x.rel.bloqueado))resultados.push({nome:l.nome,regiao:l.regiao,tipo:l.tipo,linhas:l.linhasLidas,hash:l.hash||'',hashRigoroso:l.hashRigoroso,dataRelatorio,bloqueado:true,qtd:0,ignoradas:l.ignoradosRigorosos.length,qtdIgnorada:somar(l.ignoradosRigorosos,i=>i.qtd),ignoradasDetalhes:l.ignoradosRigorosos.filter(i=>i.categoria==='pendencia_origem').slice(0,40),conciliacao:l.conciliacao,avisos:['Nenhum saldo válido: o relatório anterior foi preservado e este grupo foi suspenso das cobranças.']});
    if(!(await opcoes.confirmarIntegridade?.({resultados,conferencias:conferencias.length,dataRelatorio,avisos,reentradas})))throw new Error('Importação não confirmada. Nenhum saldo foi alterado.');
    if(reentradas.length&&!(await opcoes.confirmarReentrada?.(reentradas)))throw new Error('Referências anteriormente retiradas reapareceram. Confira os documentos de entrada antes de importar.');
  }
  for(const r of fotos.values()){devolvidas.push(...r.devolvidas);movimentos.push(...r.movimentos);}
  const cadastroAntes=Object.fromEntries(Object.keys(novosTecs).map(tid=>[tid,structuredClone(cadastroBase[tid]||null)]));
  const cadastroImportado=Object.fromEntries(Object.entries(novosTecs).map(([tid,c])=>[tid,{...cadastroAntes[tid],...c}]));
  const catalogoAntes=Object.fromEntries(Object.keys(novosMats).map(mat=>[mat,catalogoBase[mat]??null]));

  // ---------------------------------------------------------- gravação
  if (Object.keys(novosTecs).length && (!rigorosa||Acesso.modo!=='firebase')) {
    aoProgresso("Cadastrando técnicos novos…");
    await Armazem.mesclar("cadastro/tecnicos", { t: novosTecs }, E.existe.cadastro);
    E.existe.cadastro = true;
  }
  if (Object.keys(novosMats).length && (!rigorosa||Acesso.modo!=='firebase')) {
    aoProgresso("Atualizando o catálogo de materiais…");
    await Armazem.mesclar("dados/catalogo", { m: novosMats }, E.existe.catalogo);
    E.existe.catalogo = true;
  }

  const entradasIndice = {}, anteriores = {}, apagar = [];
  let n = 0;
  for (const [chave, r] of fotos) {
    const [tipo, regiao] = chave.split(":");
    const l = grupos.get(chave);
    n++;
    aoProgresso(`Salvando ${tipo} de ${regiao} (${n} de ${fotos.size})…`);
    const codificadas = r.linhas.map(tipo === "novas" ? codificarNova : codificarUsada);
    if(rigorosa){
      const volta=codificadas.map(x=>tipo==='novas'?decodificarNova(x,regiao):decodificarUsada(x,regiao));
      if(assinaturaQuantidadesPorTecnico(volta)!==assinaturaQuantidadesPorTecnico(l.itens)||assinaturaReferenciasImportacao(volta,tipo)!==assinaturaReferenciasImportacao(l.itens,tipo)||assinaturaSaldoCompletoImportacao(volta,tipo)!==assinaturaSaldoCompletoImportacao(r.linhas,tipo))throw new Error('Falha na conferência dos dados a gravar de '+l.nome+'. Nenhum saldo foi alterado.');
    }
    const partes = dividirEmPartes(codificadas);
    for (let i = 0; i < partes.length; i++) {
      await Armazem.gravar(caminhoParte(tipo, regiao, gen, i), { tipo, regiao, gen, parte: i, total: partes.length, itens: partes[i] });
    }
    if(rigorosa&&Acesso.modo==='firebase'){
      const gravadas=await lerArquivoDoIndice(chave,{gen,partes:partes.length,itens:codificadas.length,qtd:r.resumo.qtd,politicaQuantidades:2},true);
      if(assinaturaQuantidadesPorTecnico(gravadas)!==assinaturaQuantidadesPorTecnico(r.linhas)||assinaturaSaldoCompletoImportacao(gravadas,tipo)!==assinaturaSaldoCompletoImportacao(r.linhas,tipo))throw new Error('O banco não confirmou as quantidades e documentos de '+l.nome+'. Nenhum saldo oficial foi alterado.');
    }
    const atual = (indiceBase.arquivos || {})[chave] || null;
    const anterior = (indiceBase.anterior || {})[chave] || null;
    entradasIndice[chave] = {
      gen, partes: partes.length, itens: codificadas.length, qtd: r.resumo.qtd, linhas: l.linhasLidas,
      em: agoraS, arquivo: l.nome, hash: l.hash||'', lote, ...(rigorosa?{hashRigoroso:l.hashRigoroso,dataRelatorio,politicaQuantidades:2}:{}),
    };
    anteriores[chave] = atual;
    // a geração anterior à anterior não é mais necessária (o desfazer volta só um passo)
    if (anterior && anterior.gen && anterior.gen !== gen && (!atual || anterior.gen !== atual.gen)) {
      for (let i = 0; i < (anterior.partes || 0); i++) apagar.push(caminhoParte(tipo, regiao, anterior.gen, i));
    }
  }

  aoProgresso("Atualizando o índice…");
  const versao = (indiceBase.versao || 0) + 1;
  const registro = { ...(rigorosa?{integridade:1,versaoIndice:versao,dataRelatorio,conferencias:conferencias.length,reentradasConfirmadas:reentradas.slice(0,100)}:{}), extraviosObservados:[...fotos.values()].flatMap(r=>r.saidasPerdidas||[]), em: agoraS, por: E.usuario.id || '', arquivos: resultados, avisos, chaves: [...fotos.keys()], devolvidas: somar(devolvidas,d=>d[5]), desfeito: false,
    cadastroAntes,cadastroImportado,catalogoAntes,catalogoImportado:{...novosMats} };
  aoProgresso('Preparando os saldos individuais dos técnicos…');
  const fotoPortal = {usadas:[...fotoBase.usadas],novas:[...fotoBase.novas],rmdf:[...fotoBase.rmdf]};
  for(const [chave,r] of fotos) {
    const [tipo,regiao]=chave.split(':');
    fotoPortal[tipo]=[...fotoPortal[tipo].filter(x=>x.regiao!==regiao),...r.linhas];
  }
  const cadastroPortal=structuredClone(cadastroBase);
  for(const [tid,c] of Object.entries(novosTecs))cadastroPortal[tid]={...cadastroPortal[tid],...c};
  const controleRigoroso=rigorosa?{integridade:1,politicaQuantidades:2,loteRigoroso:lote,revisaoCadastro,autorizados:autorizacao.autorizados,gruposBloqueados:bloqueados,conciliacoes}:{};
  if(rigorosa){for(const tipo of ['usadas','novas','rmdf'])fotoPortal[tipo]=fotoPortal[tipo].filter(i=>filtroPecaRigorosa(i,tipo,controleRigoroso));
    for(const [chave,l] of grupos){const [tipo,regiao]=chave.split(':');if(assinaturaQuantidadesPorTecnico(fotoPortal[tipo].filter(i=>i.regiao===regiao))!==assinaturaQuantidadesPorTecnico(l.itens)||assinaturaReferenciasImportacao(fotoPortal[tipo].filter(i=>i.regiao===regiao),tipo)!==assinaturaReferenciasImportacao(l.itens,tipo))throw new Error('O saldo individual não corresponde à planilha de '+l.nome+'. Nenhum saldo oficial foi alterado.');}
  }
  const portal=await prepararSaldosTecnicos(fotoPortal.usadas,fotoPortal.novas,cadastroPortal,{...catalogoBase,...novosMats},versao,fotoPortal.rmdf);
  const reversivel=Object.fromEntries([...fotos.keys()].map(c=>[c,!rigorosa]));
  aoProgresso('Confirmando o lote, o índice e as referências no banco…');
  const arquivo = await confirmarImportacaoNoBanco({ indice: { arquivos: entradasIndice, anterior: anteriores, reversivel, versao, atualizadoEm: agoraS, origemSessao: Acesso.sessao,...controleRigoroso }, registro, lote, devolvidas, movimentos, hoje, portal,conferencias, cadastroRigoroso:rigorosa&&Acesso.modo==='firebase'?{assinatura:assinaturaRegistroImportacao(cadastroBase),dados:cadastroPortal}:null,fontesRigorosas,catalogoRigoroso:rigorosa&&Acesso.modo==='firebase'?{antes:catalogoAntes,novos:novosMats}:null,aoProgresso });
  E.existe.indice = true;if(rigorosa){E.existe.cadastro=true;E.existe.catalogo=true;E.revisaoCadastro=revisaoCadastro;}

  // a partir daqui a nova foto é a oficial: atualiza a memória
  if ((E.indice.versao || 0) > versao) { try{await carregarFotos(E.indice);await carregarHistoricos();mudou();}catch{avisos.push('Importação confirmada. Recarregue a tela para consultar a versão mais recente.');}if(rigorosa&&Acesso.modo==='firebase')guardarReciboPendente(null);return { lote, resultados, avisos, devolvidas: registro.devolvidas,conferencias:conferencias.length }; }
  E.indice = {
    ...E.indice, versao, atualizadoEm: agoraS,...controleRigoroso,
    arquivos: { ...(E.indice.arquivos || {}), ...entradasIndice },
    anterior: { ...(E.indice.anterior || {}), ...anteriores },
    reversivel: {...E.indice.reversivel,...reversivel},
  };
  E.catalogo = { ...E.catalogo, ...novosMats };
  const cadastro = { ...cadastroBase };
  for (const [tid, c] of Object.entries(novosTecs)) cadastro[tid] = { ...(cadastro[tid] || {}), ...c };
  E.cadastro = cadastro;
  for (const [chave, r] of fotos) {
    const [tipo, regiao] = chave.split(":");
    E[tipo] = [...E[tipo].filter(x => x.regiao !== regiao), ...r.linhas];
  }
  E.devolucoes.push(...arquivo.devolucoes);
  E.movimentos.push(...arquivo.movimentos);
  E.importacoes = [{ id: lote, ...registro }, ...E.importacoes];
  mudou();

  aoProgresso("Registrando o histórico…");
  for (const c of apagar) { try { await Armazem.apagar(c); } catch (e) { console.warn("limpeza", c, e); } }
  try{await gravarHistoricoDoDia();}catch(e){console.warn('historico',e);avisos.push('O lote foi confirmado. O resumo diário não pôde ser atualizado nesta tentativa.');}
  try { await Armazem.gravar("resumo/atual", montarResumo()); } catch (e) { console.warn("resumo", e);avisos.push('O lote foi confirmado. Os indicadores serão recalculados na próxima atualização.'); }
  mudou();
  if(rigorosa&&Acesso.modo==='firebase')guardarReciboPendente(null);
  return { lote, resultados, avisos, devolvidas: registro.devolvidas,conferencias:conferencias.length };
}

/** Volta a foto anterior das planilhas de uma importação (só a mais recente). */
async function desfazerImportacao(imp) {
  exigirAdministrador();
  const chaves = validarReversaoImportacao(imp,E.indice), versaoAnterior = E.indice.versao || 0;
  const arquivos = {}, anterior = {}, reversivel = {};
  for (const chave of chaves) {
    arquivos[chave] = E.indice.anterior?.[chave] || null; anterior[chave] = null;
    reversivel[chave]=false;
  }
  let devs = await Armazem.consultar('devolucoes',{onde:[['lote','==',imp.id]],preservarHistorico:true});
  if (!devs.length && imp.devolvidas) devs = (await Armazem.consultar('devolucoes',{preservarHistorico:true})).filter(d=>(d.itens||[]).some(l=>l[9]===imp.id));
  const movs = await Armazem.consultar('movimentos',{onde:[['lote','==',imp.id]],preservarHistorico:true});
  const alteracoes = devs.map(d=>[`devolucoes/${d.id}`,{...d,itens:(d.itens||[]).filter(l=>l[9]!==imp.id)}]);
  const fotosRestauradas={usadas:[],novas:[],rmdf:[]};
  for(const [chave,ent]of Object.entries({...E.indice.arquivos,...arquivos}))if(ent?.gen)fotosRestauradas[chave.split(':')[0]].push(...await lerArquivoDoIndice(chave,ent));
  const [cadSnap,catSnap,usuarios,agendas,contatos,anotacoes]=await Promise.all([
    Armazem.ler('cadastro/tecnicos'),Armazem.ler('dados/catalogo'),...['usuarios','agendamentos','contatos','anotacoes'].map(c=>Armazem.consultar(c))
  ]);
  const cadastroBase=cadSnap?.t||{},catalogoBase=catSnap?.m||{};
  const limpeza=planejarLimpezaImportacao(imp,{cadastro:cadastroBase,catalogo:catalogoBase,fotos:fotosRestauradas,usuarios,registros:[...agendas,...contatos,...anotacoes,...E.devolucoes,...E.movimentos]});
  const indice = {arquivos,anterior,reversivel,versao:versaoAnterior+1,atualizadoEm:agoraISO(),origemSessao:Acesso.sessao};
  const registro = {desfeito:true,desfeitoEm:agoraISO(),desfeitoPor:identidadeAtual(),cadastrosRemovidos:limpeza.removidos,backupReversao:{arquivos:Object.fromEntries(chaves.map(c=>[c,E.indice.arquivos[c]])),
    cadastroAntes:Object.fromEntries([...limpeza.removidos,...limpeza.restaurados].map(tid=>[tid,cadastroBase[tid]])),catalogoAntes:Object.fromEntries(Object.keys(imp.catalogoAntes||{}).map(mat=>[mat,catalogoBase[mat]??null]))}};
  if(Acesso.modo==='firebase') {
    const portal=await prepararSaldosTecnicos(fotosRestauradas.usadas,fotosRestauradas.novas,limpeza.cadastro,limpeza.catalogo,indice.versao,fotosRestauradas.rmdf);
    await Acesso.fs.runTransaction(async tx=>{
      const ref = Acesso.fs.doc('dados/indice'),cadRef=Acesso.fs.doc('cadastro/tecnicos'),catRef=Acesso.fs.doc('dados/catalogo');
      const [atual,cadAtual,catAtual]=await Promise.all([tx.get(ref),tx.get(cadRef),tx.get(catRef)]);
      if((atual.data()?.versao||0)!==versaoAnterior) throw new Error('As planilhas foram atualizadas em outra sessão. Recarregue antes de desfazer.');
      if(assinaturaRegistroImportacao(decodificarFS(cadAtual.data()?.t||{}))!==assinaturaRegistroImportacao(cadastroBase)||assinaturaRegistroImportacao(decodificarFS(catAtual.data()?.m||{}))!==assinaturaRegistroImportacao(catalogoBase))throw new Error('O cadastro foi editado durante a reversão. Recarregue antes de desfazer.');
      for(const [c,d] of alteracoes) {
        const {id,...doc}=d;
        if(doc.itens.length)tx.set(Acesso.fs.doc(c),codificarFS(doc));else tx.delete(Acesso.fs.doc(c));
      }
      for(const m of movs)tx.delete(Acesso.fs.doc(`movimentos/${m.id}`));
      tx.set(Acesso.fs.doc('portal/controle'),portal);
      tx.set(Acesso.fs.doc(`importacoes/${imp.id}`),codificarFS(registro),{merge:true});
      tx.set(cadRef,{...cadAtual.data(),t:codificarFS(limpeza.cadastro)});tx.set(catRef,{...catAtual.data(),m:limpeza.catalogo});
      tx.set(ref,codificarFS(indice),{merge:true});
    });
  } else {
    for(const [c,d] of alteracoes) {const {id,...doc}=d;if(doc.itens.length)await Armazem.gravar(c,doc);else await Armazem.apagar(c);}
    for(const m of movs)await Armazem.apagar(`movimentos/${m.id}`);
    await Armazem.mesclar(`importacoes/${imp.id}`,registro,true);
    await Armazem.gravar('cadastro/tecnicos',{...cadSnap,t:limpeza.cadastro});await Armazem.gravar('dados/catalogo',{...catSnap,m:limpeza.catalogo});
    await Armazem.mesclar('dados/indice',indice,true);
  }
  E.cadastro=limpeza.cadastro;E.catalogo=limpeza.catalogo;
  E.indice={...E.indice,...indice,arquivos:{...E.indice.arquivos,...arquivos},anterior:{...E.indice.anterior,...anterior},reversivel:{...E.indice.reversivel,...reversivel}};
  await Promise.all([carregarFotos(),carregarHistoricos()]); mudou();
  await gravarHistoricoDoDia();
  try {await Armazem.gravar('resumo/atual',montarResumo());}catch(e){console.warn('resumo',e);}
  mudou();
  return {cadastrosRemovidos:limpeza.removidos.length};
}
