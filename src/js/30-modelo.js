/* ==========================================================================
   Estado, carregamento, regras de negócio e números derivados.

   Documentos no banco:
     config/geral                regras e modelos de mensagem
     cadastro/tecnicos           { t: { tid: {chave,nome,apelido,regiao,tipo,meta,telefone,email,obs} } }
     dados/indice                arquivos importados por "tipo:regiao" (geração atual e anterior)
     dados/catalogo              { m: { codigoMaterial: descrição } }
     dados/<u|n|r>-<UF>-<geração>-<parte>   linhas compactas da foto atual
     acompanhamento/<tid>        previsões, observações e cobranças do técnico
     devolucoes/<AAAA-MM-DD>     peças usadas que saíram do relatório naquele dia
     movimentos/<lote-parte>     saídas de novas, com destino classificado pelo operador
     historico/<AAAA-MM-DD>      totais do dia por técnico (gráfico de evolução)
     importacoes/<lote>          registro de cada importação
     resumo/atual                resumo dos próximos 7 dias (lido pela notificação diária)
   ========================================================================== */

const ORIENTACAO_RMDF = 'Se alguma peça nova estiver com defeito, informe o código e a quantidade e avise se será aplicado RMDF ou se ele já foi aplicado.';
const ORIENTACAO_RESPOSTA_EMAIL = 'Formalize a previsão por e-mail, informando a data, os códigos e as quantidades que irá devolver. O WhatsApp serve apenas como aviso; a confirmação deve ser enviada por e-mail.';
const MENSAGEM_MISTA = '{saudacao}, {nome}!\n\nPrecisamos combinar a devolução das peças abaixo:\n\n{lista}';
const MENSAGEM_NOVAS = '{saudacao}, {nome}!\n\nPrecisamos combinar a devolução das seguintes peças novas sob sua responsabilidade:\n\n{lista}\n\nPrazo de devolução: {prazo} dias. Por favor, informe a data prevista para devolução.\n\nObrigado!';
const PADROES = {
  prazo: 7,          // dias máximos com peça usada ou RMDF
  prazoNovas: 7,     // dias desde a primeira observação de estoque novo
  alerta: 5,         // a partir de quantos dias avisar "vence em breve"
  meta: 10,          // limite máximo de peças novas por técnico (campo legado)
  tolerancia: 0,     // compatibilidade com configurações antigas; não altera o limite
  tiposIgnorados: [],
  msgCobranca:
    "{saudacao}, {nome}! Tudo bem?\n\n" +
    "No controle de peças consta que você está com {qtd} peça(s) usada(s) pendente(s) de devolução:\n\n" +
    "{lista}\n\n" +
    "O prazo para devolver é de {prazo} dias. Pode me passar uma previsão de quando vai devolver?\n\nObrigado!",
  msgLembrete:
    "{saudacao}, {nome}! Passando para lembrar das peças usadas que vencem o prazo de devolução nos próximos dias:\n\n" +
    "{lista}\n\nConsegue programar a devolução? Obrigado!",
};

const STATUS = {
  no_prazo: { rotulo: "No prazo", classe: "ok", icone: "ok" },
  vencendo: { rotulo: "Vence em breve", classe: "alerta", icone: "relogio" },
  atrasada: { rotulo: "Atrasada", classe: "crit", icone: "alerta" },
  aguardando: { rotulo: "Com previsão", classe: "info", icone: "calendario" },
  previsao_vencida: { rotulo: "Previsão vencida", classe: "crit", icone: "quebra" },
};
const STATUS_NOVAS = {
  ideal: { rotulo: "Dentro do limite", classe: "ok", icone: "ok" },
  acima: { rotulo: "Acima do limite", classe: "grave", icone: "sobe" },
  sem_meta: { rotulo: "Sem limite", classe: "neutro", icone: "info" },
  sem_dados: { rotulo: "Sem relatório", classe: "neutro", icone: "arquivo" },
};

const E = {
  status: "carregando",
  erro: null,
  config: { ...PADROES },
  existe: {},          // quais documentos fixos já existem no banco
  indice: { arquivos: {}, anterior: {} },
  catalogo: {},
  cadastro: {}, ferias: [], pessoas: [], pessoasErro: '', extravios: [], extraviosErro: '',
  usadas: [],
  novas: [],
  rmdf: [],
  acomp: {}, acompLegado: {}, agendamentos: [], contatos: [], anotacoes: [], usuarios: [],
  historico: [],
  devolucoes: [],
  movimentos: [],    // saídas de novas: destino informado pelo operador
  importacoes: [],
  usuario: { id: null, podeEscrever: null },
  rev: 0,
  ouvintes: [],
};
const aoMudar = new Set();
function mudou() { aplicarEscopoOperacao(); E.rev++; for (const f of aoMudar) f(); }

const caminhoParte = (tipo, regiao, gen, parte) => `dados/${tipo === "usadas" ? "u" : tipo === "rmdf" ? "r" : "n"}-${regiao}-${gen}-${parte}`;

function decodificarUsada(l, regiao) {
  return { k: l[0], tid: l[1], regiao, nf: l[2], remessa: l[3], mat: l[4], chamado: l[5], dataFT: l[6] || null, qtd: l[7], desde: l[8], matSol: l[9] || "", qtdUso: l[10] || l[7], ...(l[11]?{episodio:l[11]}:{}), ...(l[12]?{perdaBaixada:l[12]}:{}), ...(l[13]||{}) };
}
const codificarUsada = (u) => [u.k, u.tid, u.nf, u.remessa, u.mat, u.chamado, u.dataFT || "", u.qtd, u.desde, u.matSol || "", u.qtdUso || u.qtd, u.episodio || "", u.perdaBaixada || 0, ...(u.ref?[{ref:u.ref,idRef:u.idRef,matricula:u.matricula,tipoEnvio:u.tipoEnvio||'',linhasOrigem:u.linhasOrigem||1,alertasOrigem:u.alertasOrigem||[],...(u.bloqueioCobranca?{bloqueioCobranca:u.bloqueioCobranca}:{})}]:[])];
function decodificarNova(l, regiao) {
  return { tid: l[0], regiao, mat: l[1], tipoEnvio: l[2], qtd: l[3], linhas: l[4], desde: l[5], ...(l[6]?{episodio:l[6]}:{}), ...(l[7]||{}) };
}
const codificarNova = (n) => [n.tid, n.mat, n.tipoEnvio, n.qtd, n.linhas, n.desde, n.episodio || "", ...(n.ref?[{k:n.k,ref:n.ref,idRef:n.idRef,matricula:n.matricula,nf:n.nf||"",remessa:n.remessa||"",chamado:n.chamado||"",linhasOrigem:n.linhasOrigem||n.linhas||1,alertasOrigem:n.alertasOrigem||[],...(n.bloqueioCobranca?{bloqueioCobranca:n.bloqueioCobranca}:{})}]:[])];

/** Lê as partes de um arquivo do índice e devolve as linhas decodificadas. */
async function lerArquivoDoIndice(chave, ent, servidor = false) {
  const [tipo, regiao] = chave.split(":");
  const partes = await Promise.all(
    Array.from({ length: ent.partes || 0 }, (_, i) => Armazem.ler(caminhoParte(tipo, regiao, ent.gen, i), {servidor}))
  );
  if (partes.some((p,i) => !p || !Array.isArray(p.itens) || (p.gen && p.gen!==ent.gen) || (p.parte!=null && p.parte!==i) || (p.total!=null && p.total!==ent.partes))) throw Object.assign(new Error('Uma parte do estoque não está disponível. Recarregue antes de importar novamente.'), { amigavel: true });
  const linhas = [];
  for (const p of partes) if (p && Array.isArray(p.itens)) for (const l of p.itens) linhas.push(l);
  const decodificadas=linhas.map((l) => (tipo === "novas" ? decodificarNova(l, regiao) : decodificarUsada(l, regiao)));
  if(ent.politicaQuantidades===2&&(decodificadas.length!==ent.itens||somar(decodificadas,i=>i.qtd)!==ent.qtd))throw new Error('O saldo gravado de '+chave+' não corresponde ao índice. Recarregue o estoque.');
  return decodificadas;
}

async function lerFotosDoIndice(indice, servidor=false) {
  const fotos = {usadas:[],novas:[],rmdf:[]};
  const entradas = Object.entries(indice.arquivos || {}).filter(([, ent]) => ent && ent.gen);
  const listas = await Promise.all(entradas.map(([chave, ent]) => lerArquivoDoIndice(chave, ent, servidor)));
  entradas.forEach(([chave], i) => fotos[chave.split(":")[0]].push(...listas[i]));
  return fotos;
}
async function carregarFotos(indice = E.indice) {
  const fotos=await lerFotosDoIndice(indice);
  if ((E.indice.versao || 0) !== (indice.versao || 0)) return false;
  Object.assign(E,fotos);
  return true;
}

async function carregarHistoricos(versao = E.indice.versao || 0) {
  const corte = corteHistoricoAcompanhamento();
  const [hist, devs, imps, movs] = await Promise.all([
    Armazem.consultar("historico", { onde: [["data", ">=", corte]] }),
    Armazem.consultar("devolucoes", { onde: [["data", ">=", corte]] }),
    Armazem.consultar("importacoes", { ordem: ["em", "desc"], limite: 40 }),
    Armazem.consultar("movimentos", { onde: [["data", ">=", corte]] }),
  ]);
  if ((E.indice.versao || 0) !== versao) return false;
  E.historico = hist.sort((a, b) => comparar(a.data, b.data));
  E.devolucoes = [];
  for (const d of devs) for (const l of d.itens || []) {
    E.devolucoes.push(decodificarDevolucao(l, d.id));
  }
  E.movimentos = movs.flatMap((d) => (d.itens || []).map((m) => ({ ...m, doc: d.id })));
  E.importacoes = imps;
  return true;
}

function decodificarDevolucao(l, doc) {
  const tipo = l[15] === 'rmdf' ? 'rmdf' : 'usadas';
  return { k: tipo === 'rmdf' ? chavePecaRmdf(l[0]) : l[0], tipo, tid: l[1], mat: l[2], chamado: l[3], dataFT: l[4], qtd: l[5], em: l[6], dias: l[7], regiao: l[8], lote: l[9], doc,
    qtdUso: l[10] || null, prazo: l[11] || null, desde: l[12] || "", nf: l[13] || "", remessa: l[14] || "", ...(l[16]||{}) };
}

async function carregarTudo() {
  if (perfilTecnico()) {
    for (const parar of E.ouvintes) parar(); E.ouvintes = [];
    E.status='carregando';mudou();
    try { await carregarPortalTecnico(); } catch(e) { E.status='erro';E.erro=e.message;mudou(); }
    return;
  }
  E.status = "carregando";
  mudou();
  try {
    const [config, indice, catalogo, cadastro, acomp, controlePessoas, integridade] = await Promise.all([
      Armazem.ler("config/geral"),
      Armazem.ler("dados/indice"),
      Armazem.ler("dados/catalogo"),
      Armazem.ler("cadastro/tecnicos"),
      Armazem.consultar("acompanhamento"),
      Armazem.ler("cadastro/controle_pessoas"),
      Armazem.ler("seguranca/integridade_importacao"),
    ]);
    E.revisaoCadastro=controlePessoas?.revisao||0; E.integridadeObrigatoria=integridade?.versao===1;
    E.existe = { config: !!config, indice: !!indice, catalogo: !!catalogo, cadastro: !!cadastro };
    E.config = { ...PADROES, ...(config || {}) };
    E.indice = { arquivos: {}, anterior: {}, ...(indice || {}) };
    E.catalogo = (catalogo && catalogo.m) || {};
    E.cadastro = (cadastro && cadastro.t) || {};
    E.acompLegado = {};
    for (const a of acomp) E.acompLegado[a.id] = a;
    E.ferias = await Armazem.consultar("ferias");
    if (typeof carregarPessoasPrivadas === 'function') await carregarPessoasPrivadas();
    if (typeof carregarExtravios === 'function') await carregarExtravios();
    await carregarAcompanhamento();
    await Promise.all([carregarFotos(), carregarHistoricos()]);
    E.status = "pronto";
  } catch (e) {
    console.error(e);
    E.status = "erro";
    const amigavel = erroAmigavel(e);
    E.erro = amigavel.message;
    E.erroCodigo = amigavel.code;
  }
  mudou();
  assinarMudancas();
}

/** Mantém a tela em dia quando outro dispositivo importa ou edita. */
function assinarMudancas() {
  for (const parar of E.ouvintes) parar();
  E.ouvintes = [];
  if (!Armazem.online || perfilTecnico()) return;
  E.ouvintes.push(Armazem.ouvirColecao("ferias", docs => { E.ferias = docs; mudou(); }));
  E.ouvintes.push(Armazem.ouvirDoc("cadastro/controle_pessoas",d=>{E.revisaoCadastro=d?.revisao||0;mudou();}));
  if (typeof assinarPessoasPrivadas === 'function') assinarPessoasPrivadas();
  if (typeof assinarExtravios === 'function') assinarExtravios();
  let versaoSolicitada = E.indice.versao || 0, sincronizacaoAtiva=true;
  E.ouvintes.push(()=>{sincronizacaoAtiva=false;});
  const sincronizar = async (d,tentativa=0) => {
    const versao=d.versao||0;
    if(!sincronizacaoAtiva||versao!==versaoSolicitada||versao<=(E.indice.versao||0))return;
    const indice={arquivos:{},anterior:{},...d};
    try {
      const [cat,cad,fotos]=await Promise.all([Armazem.ler("dados/catalogo",{servidor:true}),Armazem.ler("cadastro/tecnicos",{servidor:true}),lerFotosDoIndice(indice,true)]);
      if(!sincronizacaoAtiva||versao!==versaoSolicitada||versao<=(E.indice.versao||0))return;
      // Aplicação atômica: índice e saldo pertencem à mesma versão.
      E.indice=indice; E.existe.indice=true; Object.assign(E,fotos);
      E.catalogo=(cat&&cat.m)||E.catalogo;if(cad)E.cadastro=cad.t||{};
      if(E.erroSincronizacao){E.erroSincronizacao=false;E.status='pronto';E.erro=null;E.erroCodigo=null;}
      mudou();
      try{await carregarHistoricos(versao);if(sincronizacaoAtiva&&versao===(E.indice.versao||0))mudou();}catch(e){console.warn('histórico',e);}
      if(typeof toast==='function'&&versao===(E.indice.versao||0))toast("Os dados foram atualizados em outro dispositivo.","info");
    }catch(e){
      if(!sincronizacaoAtiva||versao!==versaoSolicitada||versao<=(E.indice.versao||0))return;
      if(tentativa<2){setTimeout(()=>sincronizar(d,tentativa+1),1500*(tentativa+1));return;}
      E.erroSincronizacao=true;E.status='erro';E.erro='Não foi possível sincronizar a nova versão do estoque. Recarregue o painel antes de usar os saldos.';E.erroCodigo='unavailable';mudou();
    }
  };
  E.ouvintes.push(Armazem.ouvirDoc("dados/indice",d=>{
    if(!d||(d.versao||0)<=Math.max(versaoSolicitada,E.indice.versao||0))return;
    versaoSolicitada=d.versao||0;
    if(d.origemSessao&&d.origemSessao===Acesso.sessao)return;
    sincronizar(d);
  }));
  E.ouvintes.push(Armazem.ouvirDoc("cadastro/tecnicos", (d) => {
    if (!d) return;
    E.cadastro = d.t || {};
    E.existe.cadastro = true;
    mudou();
  }));
  E.ouvintes.push(Armazem.ouvirDoc("config/geral", (d) => {
    if (!d) return;
    E.config = { ...PADROES, ...d };
    E.existe.config = true;
    mudou();
  }));
  E.ouvintes.push(Armazem.ouvirColecao("acompanhamento", (docs) => {
    const novo = {};
    for (const a of docs) novo[a.id] = a;
    E.acompLegado = novo;
    combinarAcompanhamento();
    mudou();
  }));
  for (const colecao of ['agendamentos','contatos','anotacoes']) E.ouvintes.push(Armazem.ouvirColecao(colecao, docs => {
    E[colecao] = docs; combinarAcompanhamento(); mudou();
  }));
  if (podeAdministrar() && Acesso.modo === 'firebase') {
    let vigente = true;
    const parar = Armazem.ouvirColecao('usuarios', docs => {
      // Uma resposta já enfileirada não pode repor os cadastros após perder a permissão.
      if (!vigente || !podeAdministrar() || E.status !== 'pronto') return;
      E.usuarios = docs; mudou();
    });
    E.ouvintes.push(() => { vigente = false; parar(); });
  }
  E.ouvintes.push(Armazem.ouvirColecao("movimentos", (docs) => {
    E.movimentos = docs.flatMap((d) => (d.itens || []).map((m) => ({ ...m, doc: d.id })));
    mudou();
  }, (q) => q.where('data', '>=', corteHistoricoAcompanhamento())));
}

// ============================================================ regras

function nomeTecnico(tid) {
  const t = E.cadastro[tid];
  if (!t) return tid;
  return limpar(t.apelido) || nomeBonito(t.nome) || tid;
}
function rotuloTipoPeca(tipo, plural = false) {
  return tipo === 'rmdf' ? 'RMDF' : tipo === 'novas' ? plural ? 'Novas' : 'Nova' : plural ? 'Usadas' : 'Usada';
}
// RMDF legado usa a mesma chave de origem de usadas; o acompanhamento tem identidade própria.
function chavePecaRmdf(k) { return String(k).startsWith('rmdf-') ? String(k) : `rmdf-${k}`; }

/** Campos vazios herdam a regra geral; valores próprios são dias inteiros de 1 a 90. */
function prazoValido(valor) {
  const n = Number(valor);
  return valor !== null && valor !== '' && Number.isInteger(n) && n >= 1 && n <= 90 ? n : null;
}
function prazoGeral(tipo = 'usadas', cfg = E.config) {
  return prazoValido(tipo === 'novas' ? cfg.prazoNovas : cfg.prazo) || 7;
}
function prazoDoTecnico(tid, tipo = 'usadas', cfg = E.config) {
  const c = E.cadastro[tid] || {};
  return prazoValido(tipo === 'novas' ? c.prazoNovas : c.prazoUsadas) || prazoGeral(tipo, cfg);
}
function regrasDoTecnico(tid, cfg = E.config) {
  const geral = prazoGeral('usadas', cfg), prazo = prazoDoTecnico(tid, 'usadas', cfg);
  const alertaGeral = Math.min(geral, Math.max(0, Number.isFinite(Number(cfg.alerta)) ? Number(cfg.alerta) : 5));
  return { prazo, prazoNovas: prazoDoTecnico(tid, 'novas', cfg), alerta: Math.max(0, prazo - (geral - alertaGeral)) };
}
/** Nunca aplica um novo prazo pessoal retroativamente a uma devolução encerrada. */
function prazoDaDevolucao(item, tipo = 'usadas', cfg = E.config) {
  return prazoValido(item.prazo) || prazoGeral(tipo, cfg);
}
function temPrazosPersonalizados(tipo = 'usadas') {
  const campo = tipo === 'novas' ? 'prazoNovas' : 'prazoUsadas';
  return Object.values(E.cadastro).some((c) => prazoValido(c[campo]) !== null);
}

function statusUsada(dias, previsao, cfg, hoje) {
  if (previsao && previsao < hoje) return "previsao_vencida";
  if (dias > cfg.prazo) return previsao ? "aguardando" : "atrasada";
  if (dias >= cfg.alerta) return "vencendo";
  return "no_prazo";
}
// "meta" e "ideal" mantêm os identificadores existentes; agora representam teto e conformidade.
function statusNovas(qtd, meta) {
  if (!meta) return "sem_meta";
  if (qtd > meta) return "acima";
  return "ideal";
}

let cacheDerivado = null;

/** Todos os números da tela, recalculados quando algo muda. */
function derivar() {
  const hoje = hojeISO();
  if (cacheDerivado && cacheDerivado.rev === E.rev && cacheDerivado.hoje === hoje) return cacheDerivado;
  const cfg = E.config;
  const prazo = prazoGeral('usadas', cfg);
  const tecs = new Map();
  const saldoAtual=lista=>typeof pecaDaRelacaoAtual==='function'?lista.filter(i=>pecaDaRelacaoAtual(i)):lista;
  const novasAtuais=saldoAtual(E.novas);
  const regioesEstoque = new Set(Object.entries(E.indice.arquivos || {}).filter(([chave,ent]) => chave.startsWith('novas:') && ent?.em && !E.indice.gruposBloqueados?.[chave] && (E.indice.integridade!==1||!!ent.hashRigoroso)).map(([chave]) => chave.split(':')[1]));

  function tec(tid, regiao) {
    let t = tecs.get(tid);
    if (t) return t;
    const c = E.cadastro[tid] || {};
    const metaPropria = c.meta === 0 || c.meta ? Number(c.meta) : null;
    t = {
      tid, cad: c, ...regrasDoTecnico(tid, cfg),
      nome: limpar(c.apelido) || nomeBonito(c.nome) || tid,
      nomeOriginal: c.nome || tid, localidade: c.localidade || "",
      regiao: c.regiao || regiao || "",
      // Campo interno mantido por compatibilidade; todos são técnicos de campo.
      tipo: "tecnico",
      telefone: c.telefone || "", email: c.email || "", obs: c.obs || "",
      metaPropria,
      meta: metaPropria != null ? metaPropria : Number(cfg.meta) || 0,
      usadas: [], rmdf: [], retornos: [], novasLinhas: [],
      regioes: new Set(),
    };
    tecs.set(tid, t);
    return t;
  }

  // ---- peças usadas e novas identificadas com defeito (RMDF)
  const itens = [], rmdf = [], retornos = [];
  for (const [tipo, origem] of [['usadas', E.usadas], ['rmdf', E.rmdf]]) for (const linha of saldoAtual(origem)) {
    const u = tipo === 'rmdf' ? {...linha, k: chavePecaRmdf(linha.k)} : linha;
    const an = (E.acomp[u.tid] && E.acomp[u.tid].itens && E.acomp[u.tid].itens[u.k]) || {};
    const base = ((tipo==='rmdf'&&u.ref?u.desde:u.dataFT||u.desde) || hoje).slice(0, 10);
    const dias = Math.max(0, diffDias(base, hoje));
    const agenda = previsaoDaPeca({...u,tipo}), previsao = agenda.previsao;
    const t = tec(u.tid, u.regiao);
    const status = statusUsada(dias, agenda.qtdPrevista === u.qtd ? previsao : '', t, hoje);
    t.regioes.add(u.regiao);
    const item = {
      ...u, tipo, ...agenda, desc: E.catalogo[u.mat] || "", dias, previsao, obs: an.o || "",
      nCobrancas: an.c || 0, ultimaCobranca: an.uc || "", agendadoPor: an.agendadoPor || null, agendadoEm: an.agendadoEm || "",
      status, cobrar: status === "atrasada" || status === "previsao_vencida",
      prazo: t.prazo, alerta: t.alerta,
      atrasada: dias > t.prazo, atraso: Math.max(0, dias - t.prazo), venceEm: t.prazo - dias,
      nome: t.nome, tipoTec: t.tipo,
    };
    (tipo === 'rmdf' ? rmdf : itens).push(item);
    retornos.push(item); t[tipo].push(item); t.retornos.push(item);
  }

  // ---- peças novas
  const ignorados = new Set(cfg.tiposIgnorados || []);
  const tiposEnvio = new Map();
  for (const n of novasAtuais) {
    const t = tec(n.tid, n.regiao);
    t.regioes.add(n.regiao);
    tiposEnvio.set(n.tipoEnvio, (tiposEnvio.get(n.tipoEnvio) || 0) + n.qtd);
    t.novasLinhas.push({ ...n, prazo: t.prazoNovas, desc: E.catalogo[n.mat] || "", conta: !ignorados.has(n.tipoEnvio), contagemDesde: inicioContagemNova(n.desde, hoje), dias: diasComPecaNova(n.desde, hoje) });
  }
  // Todos os cadastros continuam disponíveis, inclusive sem peças e com tipo legado.
  for (const [tid, c] of Object.entries(E.cadastro)) if (!tecs.has(tid) && (typeof cadastroCentralEmUso==='function'&&cadastroCentralEmUso()?tecnicoNaRelacaoAtual(tid)||c.excluido===true:(c.pessoaSincronizada===true&&c.pessoaAtiva===true||E.indice.integridade!==1 || Object.hasOwn(E.indice.autorizados||{},chaveAutorizacaoImportacao(tid,c.regiao))))) tec(tid, c.regiao);

  // ---- histórico de devoluções (90 dias)
  const corte90 = somaDias(hoje, -90);
  const devPorTec = agrupar(E.devolucoes.filter((d) => d.em && d.em.slice(0, 10) >= corte90), (d) => d.tid);

  // ---- cobranças registradas
  const ultimaCob = (tid) => {
    const a = E.acomp[tid];
    const lista = ((a && a.cobrancas) || []).filter(c => c.tipo !== 'novas');
    return lista.length ? lista[lista.length - 1] : null;
  };

  const lista = [];
  for (const t of tecs.values()) {
    const u = t.retornos;
    t.usadas.sort((a,b)=>b.dias-a.dias);t.rmdf.sort((a,b)=>b.dias-a.dias);
    u.sort((a, b) => b.dias - a.dias || comparar(a.chamado, b.chamado));
    t.nUsadas = somar(t.usadas, (i) => i.qtd);
    t.nRmdf = somar(t.rmdf, (i) => i.qtd);
    t.nRetornos = t.nUsadas + t.nRmdf;
    t.itensCobrar = selecionarAbaCobranca(u,'cobrar',hoje);
    t.itensVencendo = selecionarAbaCobranca(u,'vencendo',hoje);
    t.itensAguardando = selecionarAbaCobranca(u,'aguardando',hoje);
    t.nCobrar = somar(t.itensCobrar, (i) => i.qtd);
    t.nAtrasadas = somar(u.filter((i) => i.atrasada), (i) => i.qtd);
    t.nVencendo = somar(t.itensVencendo, (i) => i.qtd);
    t.nAguardando = somar(t.itensAguardando, (i) => i.qtd);
    t.nPrevVencida = somar(selecionarAbaCobranca(u,'vencidas',hoje),i=>i.qtd);
    t.maxDias = u.length ? u[0].dias : 0;
    const futuras = u.map((i) => i.previsao).filter((p) => p && p >= hoje).sort();
    t.proxPrevisao = futuras[0] || "";
    t.previsoesHoje = selecionarAbaCobranca(pecasCobranca(t,'todas'),'previsoes',hoje);

    const contam = t.novasLinhas.filter((n) => n.conta);
    t.novasQtd = somar(contam, (n) => n.qtd);
    t.novasItens = contam.length;
    t.novasTodas = somar(t.novasLinhas, (n) => n.qtd);
    t.porTipo = {};
    for (const n of t.novasLinhas) t.porTipo[n.tipoEnvio] = (t.porTipo[n.tipoEnvio] || 0) + n.qtd;
    if (!t.regiao && t.regioes.size) t.regiao = [...t.regioes][0];
    t.estoqueConhecido = (typeof cadastroCentralEmUso!=='function'||!cadastroCentralEmUso()||tecnicoNaRelacaoAtual(t.tid))&&regioesEstoque.has(t.regiao)&&(!t.cad.pessoaSincronizada||E.indice.integridade!==1||Object.hasOwn(E.indice.autorizados||{},chaveAutorizacaoImportacao(t.tid,t.regiao)));
    t.statusNovas = !t.estoqueConhecido ? "sem_dados" : statusNovas(t.novasQtd, t.meta);
    t.excessoNovas = t.statusNovas === "acima" ? t.novasQtd - t.meta : 0;

    const cob = ultimaCob(t.tid);
    t.ultimaCobranca = cob;
    t.nCobrancas = ((E.acomp[t.tid] && E.acomp[t.tid].cobrancas) || []).length;

    const devs = devPorTec.get(t.tid) || [];
    t.devolvidas90 = somar(devs, (d) => d.qtd);
    t.mediaDiasDev = devs.length ? somar(devs, (d) => d.dias * d.qtd) / Math.max(1, t.devolvidas90) : null;
    t.noPrazoDev = devs.length ? somar(devs.filter((d) => d.dias <= prazoDaDevolucao(d)), (d) => d.qtd) / Math.max(1, t.devolvidas90) : null;

    t.temDados = u.length > 0 || t.novasLinhas.length > 0;
    lista.push(t);
  }
  lista.sort((a, b) => comparar(a.nome, b.nome));

  // ---- totais
  const tecnicos = lista;
  const estoqueTec = tecnicos.filter((t) => t.estoqueConhecido&&(!t.cad.excluido||t.temDados));
  const cobrarTec = lista.filter((t) => t.nCobrar > 0)
    .sort((a, b) => (b.nPrevVencida > 0) - (a.nPrevVencida > 0) || b.maxDias - a.maxDias || b.nCobrar - a.nCobrar);
  const corte7 = somaDias(hoje, -6);
  const dev7 = E.devolucoes.filter((d) => d.em && d.em.slice(0, 10) >= corte7);
  const total = somar(retornos, (i) => i.qtd);
  const kpi = {
    usadas: somar(itens, i => i.qtd), rmdf: somar(rmdf, i => i.qtd), retornos: total,
    usadasTecnicos: lista.filter((t) => t.nUsadas > 0).length,
    atrasadas: somar(retornos.filter((i) => i.atrasada), (i) => i.qtd),
    cobrarTecnicos: cobrarTec.length,
    cobrarPecas: somar(lista,t=>t.nCobrar),
    prevVencida: somar(lista,t=>t.nPrevVencida),
    vencendo: somar(retornos.filter((i) => i.status === "vencendo"), (i) => i.qtd),
    aguardando: somar(lista,t=>t.nAguardando),
    maisAntiga: retornos.reduce((m, i) => Math.max(m, i.dias), 0),
    previsoesHoje: lista.flatMap(t=>selecionarAbaCobranca(pecasCobranca(t,'todas'),'previsoes',hoje)),
    devolvidas7: somar(dev7, (d) => d.qtd),
    devolvidas7NoPrazo: somar(dev7.filter((d) => d.dias <= prazoDaDevolucao(d)), (d) => d.qtd),
    temHistoricoDev: E.importacoes.filter((i) => !i.desfeito).length > 1 || E.devolucoes.length > 0,
    novas: somar(estoqueTec, (t) => t.novasQtd),
    novasTecnicos: estoqueTec.length,
    ideal: estoqueTec.filter((t) => t.statusNovas === "ideal").length,
    acima: estoqueTec.filter((t) => t.statusNovas === "acima").length,
    excessoNovas: somar(estoqueTec, (t) => t.excessoNovas),
  };
  kpi.mediaNovas = estoqueTec.length ? kpi.novas / estoqueTec.length : 0;
  kpi.novasFisicas=somar(novasAtuais,i=>i.qtd);
  kpi.estoque = kpi.novasFisicas + total;

  // ---- faixas de idade (gráfico)
  const alerta = Math.min(Number(cfg.alerta) || 5, prazo);
  const faixas = [
    { rotulo: `0–${Math.max(0, alerta - 1)}`, min: 0, max: alerta - 1, status: "ok" },
    { rotulo: `${alerta}–${prazo}`, min: alerta, max: prazo, status: "alerta" },
    { rotulo: `${prazo + 1}–${prazo * 2}`, min: prazo + 1, max: prazo * 2, status: "grave" },
  ];
  let ini = prazo * 2 + 1;
  for (const fim of [30, 60, 90]) if (fim >= ini) { faixas.push({ rotulo: `${ini}–${fim}`, min: ini, max: fim, status: "crit" }); ini = fim + 1; }
  faixas.push({ rotulo: `+${ini - 1}`, min: ini, max: Infinity, status: "crit" });
  const prazosPessoais = temPrazosPersonalizados();
  for (const f of faixas) {
    f.valor = somar(retornos.filter((i) => i.dias >= f.min && i.dias <= f.max), (i) => i.qtd);
    if (prazosPessoais) f.status = 'info'; // uma faixa de idade pode conter prazos diferentes
  }

  // ---- por região
  const regioes = regioesOperacionais([...retornos.map((i) => i.regiao), ...E.novas.map((n) => n.regiao), ...regioesEstoque]);
  const porRegiao = regioes.map((r) => {
    const its = retornos.filter((i) => i.regiao === r);
    const q = (f) => somar(its.filter(f), (i) => i.qtd);
    const tr = estoqueTec.filter((t) => t.regiao === r);
    return {
      regiao: r,
      no_prazo: q((i) => i.status === "no_prazo"),
      vencendo: q((i) => i.status === "vencendo"),
      cobrar: q((i) => i.cobrar),
      aguardando: q((i) => i.status === "aguardando"),
      total: q(() => true),
      usadas: q(i => i.tipo === 'usadas'), rmdf: q(i => i.tipo === 'rmdf'),
      porTipo: Object.fromEntries(['usadas','rmdf'].map(tipo => {const xs=its.filter(i=>i.tipo===tipo);return [tipo,{total:somar(xs,i=>i.qtd),no_prazo:somar(xs.filter(i=>i.status==='no_prazo'),i=>i.qtd),vencendo:somar(xs.filter(i=>i.status==='vencendo'),i=>i.qtd),cobrar:somar(xs.filter(i=>i.cobrar),i=>i.qtd),aguardando:somar(xs.filter(i=>i.status==='aguardando'),i=>i.qtd)}];})),
      ideal: tr.filter((t) => t.statusNovas === "ideal").length,
      acima: tr.filter((t) => t.statusNovas === "acima").length,
      excessoNovas: somar(tr, (t) => t.excessoNovas),
      novas: somar(tr, (t) => t.novasQtd),
    };
  });

  // ---- atualização das planilhas
  const frescor = [];
  for (const r of regioesOperacionais([...regioes, ...Object.keys(E.indice.arquivos || {}).map((k) => k.split(":")[1])])) {
    for (const tipo of ["novas", "usadas", "rmdf"]) {
      const ent = (E.indice.arquivos || {})[`${tipo}:${r}`];
      frescor.push({ regiao: r, tipo, em: ent ? ent.em : null, dias: ent ? diffDias(ent.em.slice(0, 10), hoje) : null, arquivo: ent ? ent.arquivo : "" });
    }
  }
  frescor.sort((a, b) => comparar(a.regiao, b.regiao) || comparar(a.tipo, b.tipo));

  cacheDerivado = {
    rev: E.rev, hoje, cfg: { ...cfg, prazo, alerta }, itens, rmdf, retornos, tecnicos: lista, mapa: new Map(lista.map((t) => [t.tid, t])),
    cobrarTec, kpi, faixas, porRegiao, regioes, frescor,
    tiposEnvio: [...tiposEnvio.entries()].sort((a, b) => b[1] - a[1]).map(([t]) => t),
  };
  return cacheDerivado;
}

// ============================================================ mensagens

function montarMensagem(t, itens, modelo, tipo = 'usadas') {
  const max = 15;
  const ordenados = [...itens].sort((a, b) => b.dias - a.dias);
  let lista = ordenados.slice(0, max).map((i) =>
    `• ${i.desc || "Material"}${tipo==='mistas'?` (${rotuloTipoPeca(i.tipo)})`:''}\n  Código: ${i.mat} | Quantidade: ${fmtNum(i.qtd)}\n  ${i.chamado ? `Chamado: ${i.chamado} | ` : ''}${plural(i.dias, 'dia', 'dias')} com o técnico`
  ).join("\n\n");
  if (ordenados.length > max) lista += `\n\n+ ${plural(somar(ordenados.slice(max), i => i.qtd), 'peça', 'peças')} em ${plural(ordenados.length - max, 'registro adicional', 'registros adicionais')}.`;
  const valores = {
    saudacao: saudacao(), nome: primeiroNome(t.nome), nome_completo: t.nome,
    qtd: somar(itens, (i) => i.qtd), lista, prazo: prazoDoTecnico(t.tid, tipo), regiao: t.regiao,
  };
  return String(modelo || "").replace(/\{(\w+)\}/g, (m, k) => (k in valores ? valores[k] : m)) + (itens.some(i=>i.tipo==='novas') || tipo==='novas' ? `\n\n*Peças novas com defeito · RMDF*\n${ORIENTACAO_RMDF}` : '') + `\n\n*Confirmação por e-mail*\n${ORIENTACAO_RESPOSTA_EMAIL}`;
}

// ============================================================ resumo diário

/**
 * Projeta, para hoje e os próximos 6 dias, quem precisará ser cobrado se nada
 * mudar. A notificação diária só lê o dia corrente deste documento.
 */
function montarResumo() {
  const D = derivar();
  const cfg = D.cfg;
  const hoje = D.hoje;
  const dias = {};
  for (let n = 0; n < 7; n++) {
    const dia = somaDias(hoje, n);
    const cobrar = [];
    let pend = 0, atr = 0;
    for (const t of D.tecnicos) {
      let pecas = 0, maxDias = 0, vencidas = 0;
      for (const i of t.retornos) {
        const d = Math.max(0, diffDias((i.dataFT || i.desde).slice(0, 10), dia));
        pend += i.qtd;
        if (d > t.prazo) atr += i.qtd;
        const prevVencida = i.previsao && i.previsao < dia;
        const paraCobrar = (prevVencida ? i.qtdPrevista : 0) + (d>t.prazo ? i.qtd-i.qtdPrevista : 0);
        if (paraCobrar>0) {
          pecas += paraCobrar;
          if (prevVencida) vencidas += i.qtdPrevista;
          maxDias = Math.max(maxDias, d);
        }
      }
      if (pecas) {
        const uc = t.ultimaCobranca;
        cobrar.push({
          nome: t.nome, regiao: t.regiao, tipo: t.tipo, pecas, maxDias, prazo: t.prazo, previsaoVencida: vencidas,
          telefone: t.telefone ? fmtTelefone(t.telefone) : "",
          ultimaCobranca: uc ? uc.em : "", proxPrevisao: t.proxPrevisao || "",
        });
      }
    }
    cobrar.sort((a, b) => b.maxDias - a.maxDias || b.pecas - a.pecas);
    const previsoes = [];
    for (const t of D.tecnicos) {
      const pecas = somar(pecasCobranca(t,'todas').filter(i=>i.previsao===dia),i=>i.qtdPrevista);
      if (pecas) previsoes.push({ nome: t.nome, regiao: t.regiao, pecas });
    }
    dias[dia] = {
      cobrar: cobrar.slice(0, 60), totalTecnicos: cobrar.length,
      totalPecas: somar(cobrar, (c) => c.pecas), pendentes: pend, atrasadas: atr,
      previsoes: previsoes.slice(0, 30),
    };
  }
  const k = D.kpi;
  return {
    geradoEm: agoraISO(), hoje, regioes: D.regioes, prazo: cfg.prazo, meta: cfg.meta,
    dias,
    estoque: {
      regra: 'limite_maximo', excesso: k.excessoNovas,
      acima: k.acima, ideal: k.ideal, totalNovas: k.novas,
    },
    vencendoAmanha: somar(D.retornos.filter((i) => i.dias === i.prazo), (i) => i.qtd),
    previsoesHoje: k.previsoesHoje.length,
    atualizacao: D.frescor.map((f) => ({ arquivo: `${f.regiao} ${f.tipo}`, em: f.em || "" })),
  };
}

let gravandoResumo = null;
const agendarResumo = debounce(async () => {
  if (!Armazem.online || E.status !== "pronto" || !podeAdministrar()) return;
  try {
    gravandoResumo = Armazem.gravar("resumo/atual", montarResumo());
    await gravandoResumo;
  } catch (e) { console.warn("resumo", e); }
}, 2500);

/** Totais do dia para o gráfico de evolução (um documento por dia). */
function montarHistoricoDoDia(D = derivar()) {
  const t = {};
  for (const x of D.tecnicos) if (x.temDados) t[x.tid] = [x.nUsadas, x.nAtrasadas, x.maxDias, x.novasQtd, x.nRmdf];
  const doc = {
    data: D.hoje, em: agoraISO(), t, regioes: D.regioes,
    tot: {
      usadas: D.kpi.usadas, atrasadas: D.kpi.atrasadas, cobrarTec: D.kpi.cobrarTecnicos, cobrarPecas: D.kpi.cobrarPecas,
      novas: D.kpi.novas, ideal: D.kpi.ideal, acima: D.kpi.acima, excessoNovas: D.kpi.excessoNovas,
      rmdf: D.kpi.rmdf, retornos: D.kpi.retornos,
    },
  };
  return doc;
}
async function gravarHistoricoDoDia() {
  const D = derivar(), doc = montarHistoricoDoDia(D);
  await Armazem.gravar(`historico/${D.hoje}`, doc);
  E.historico = [...E.historico.filter((h) => h.data !== D.hoje), { id: D.hoje, ...doc }].sort((a, b) => comparar(a.data, b.data));
}

// ============================================================ edições

function docAcomp(tid) {
  return E.acomp[tid] || { itens: {}, cobrancas: [] };
}

/** Define (ou limpa, com "") a previsão de devolução de vários itens. */
async function definirPrevisao(itens, previsao) {
  await gravarAgendamentos(itens, previsao);
}

async function definirObs(item, texto) {
  const d = { tid: item.tid, peca: item.k, texto: String(texto || '').slice(0,1000), ...identidadeAtual(), em: carimboServidor() };
  if (Acesso.modo === 'firebase') await Acesso.fs.doc(`anotacoes/${item.k}`).set(d);
  else await Armazem.gravar(`anotacoes/${item.k}`, d);
  await carregarAcompanhamento(); mudou();
}

async function registrarCobranca(tid, { canal, previsao, obs, itens, tipo = 'usadas', versaoEstoque=E.indice.versao||0 }) {
  if(typeof verificarCobrancaNoServidor==='function')await verificarCobrancaNoServidor(tid,itens,versaoEstoque);
  if (!['novas','usadas','rmdf','mistas'].includes(tipo)) throw new Error('Tipo de cobrança inválido.');
  if (previsao) throw Object.assign(new Error('Registre a resposta por e-mail em Confirmar previsão, selecionando as peças.'), {amigavel:true});
  const detalhes=itens.map(i=>({k:i.k || chaveNovaCobranca(i),tipo:['novas','usadas','rmdf'].includes(i.tipo)?i.tipo:tipo==='novas'?'novas':tipo==='rmdf'?'rmdf':'usadas',mat:String(i.mat),qtd:i.qtd}));
  const contato = { tid, tipo, ordem:Date.now(), canal: canal || 'whatsapp', previsao: '', obs: String(obs || '').slice(0,300), pecas: somar(itens,i=>i.qtd), itens: detalhes.map(i=>i.k), detalhes, referencia: referenciaSaidas() };
  if (contato.itens.length > 500) throw new Error('Registre até 500 materiais por cobrança.');
  await gravarAgendamentos([], '', contato);
}

async function salvarTecnico(tid, campos) {
  exigirAdministrador();
  if ("localidade" in campos && !Object.hasOwn(LOCALIDADES, campos.localidade)) throw new Error("Selecione capital ou interior.");
  campos = { ...campos, tipo: "tecnico" };
  for (const campo of ['prazoUsadas', 'prazoNovas']) if (campo in campos) {
    if (campos[campo] === null || campos[campo] === '') campos[campo] = null;
    else {
      const valor = prazoValido(campos[campo]);
      if (valor === null) throw new Error('Informe um prazo inteiro entre 1 e 90 dias ou deixe em branco para usar a regra geral.');
      campos[campo] = valor;
    }
  }
  const c=E.cadastro[tid];
  if(c?.pessoaSincronizada&&c.pessoaId&&typeof lerPessoaParaEdicao==='function'){
    const p=await lerPessoaParaEdicao({idPessoa:c.pessoaId,matricula:c.pessoaId,versao:1});
    const operacionais={...campos};delete operacionais.tipo;
    const dados={...p};
    for(const k of ['telefone','email','localidade'])if(Object.hasOwn(operacionais,k)){dados[k]=operacionais[k];delete operacionais[k];}
    // Dados comuns e configurações individuais são gravados juntos na mesma transação.
    await salvarPessoa(dados,p.versao,p,{tid,camposOperacionais:operacionais});
    agendarResumo();return;
  }
  await Armazem.mesclar("cadastro/tecnicos", { t: { [tid]: campos } }, E.existe.cadastro);
  E.cadastro = { ...E.cadastro, [tid]: { ...(E.cadastro[tid] || {}), ...campos } };
  E.existe.cadastro = true;
  mudou();
  agendarResumo();
}

async function salvarConfig(campos) {
  exigirAdministrador();
  E.config = { ...E.config, ...campos };
  mudou();
  await Armazem.mesclar("config/geral", { ...campos, atualizadoEm: agoraISO() }, E.existe.config);
  E.existe.config = true;
  agendarResumo();
}
