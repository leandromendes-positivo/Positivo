/* ==========================================================================
   Aplicativo: navegação, eventos globais e inicialização.
   ========================================================================== */

const UI = {
  pagina: "painel",
  tid: null,
  posRender: null,
  cob: { tipo: "retornos", resposta: "aguardando", somenteMeus: false, aba: "cobrar", foco: "", regiao: "", busca: "", ordem: "dias", abertos: new Set() },
  us: { aba: "pendentes", status: "todas", regiao: "", tid: "", busca: "", faixa: null, ordem: { campo: "dias", dir: "desc" }, pagina: 1, paginaDev: 1, sel: new Set() },
  es: { regiao: "", status: "", busca: "", ordem: { campo: "novasQtd", dir: "desc" }, abertos: new Set() },
  tc: { regiao: "", busca: "", mostrarSemDados: false, situacao:'ativos', ordem: { campo: "nome", dir: "asc" } },
  ficha: { tid: null, aba: "usadas", pagina: 1 },
  im: { fila: [], processando: false, revertendo:false, progresso: "", resultado: null, erro: null },
};

const PAGINAS = {
  'meu-painel': {tecnico:true,titulo:'Minhas peças',icone:'caixa',render:renderPortalTecnico},
  'respostas-tecnicos': {titulo:'Respostas dos técnicos',icone:'retorno',render:renderRespostasTecnicos,depois:carregarRespostasTecnicos},
  painel: { titulo: "Controle operacional", nav: "Visão geral", icone: "painel", render: renderPainel, depois: desenharPainel },
  cobrancas: { titulo: "Cobranças", icone: "sino", render: renderCobrancas },
  novas: { titulo: "Peças novas", icone: "caixa", render: renderConsulta },
  usadas: { titulo: "Peças usadas", icone: "retorno", render: renderUsadas },
  consulta: { titulo: "Consulta de peças", nav: "Consulta avançada", icone: "busca", render: renderConsulta },
  inventario: { titulo: "Histórico de inventário", icone: "caixa", render: renderInventario },
  extravios: { admin:true, titulo: "Peças extraviadas", icone: "alerta", render: renderExtravios, depois: prepararExtravios },
  rmdf: { titulo: 'Peças RMDF', icone: 'retorno', render: renderRmdf },
  estoque: { titulo: "Estoque de novas", icone: "caixa", render: renderEstoque },
  tecnicos: { titulo: "Técnicos", icone: "pessoas", render: renderTecnicos },
  ferias: { titulo: "Férias da equipe", icone: "calendario", render: renderFerias, depois: prepararTelaFerias },
  colaboradores: { admin: true, titulo: "Colaboradores", icone: "pessoas", render: renderPessoas, depois: prepararPessoas },
  aniversariantes: { admin: true, titulo: "Aniversariantes", icone: "sino", render: renderAniversariantes, depois: prepararPessoas },
  "cadastros-ferias": { titulo: "Cadastros por ciclo de férias", nav: "Ciclos de férias", icone: "calendario", render: renderColaboradoresCadastrados, depois: prepararTelaFerias },
  relatorios: { titulo: "Relatórios", icone: "grafico", render: renderRelatorios },
  importar: { admin: true, titulo: "Importar planilhas", icone: "upload", render: renderImportar },
  config: { admin: true, titulo: "Configurações", icone: "ajustes", render: renderConfig, depois: posRenderConfig },
  usuarios: { admin: true, titulo: "Usuários e permissões", nav: "Cadastro de usuários", icone: "pessoas", render: renderUsuarios },
  conta: { titulo: "Minha conta", icone: "pessoa", render: renderConta },
};

function paginasVizinhas() {
  if (UI.pagina === 'tecnicos' && UI.tid) return { anterior: 'tecnicos', proxima: null };
  const paginas = Object.keys(PAGINAS).filter(paginaPermitida);
  const atual = paginas.indexOf(UI.pagina);
  return { anterior: paginas[atual - 1], proxima: paginas[atual + 1] };
}
function atualizarNavegacaoSecoes() {
  const destinos = paginasVizinhas();
  document.querySelectorAll('[data-navegacao-secoes]').forEach(nav => {
    const compacto = nav.classList.contains('navegacao-secoes-topo');
    nav.hidden = E.status !== 'pronto';
    const chave = `${destinos.anterior || ''}|${destinos.proxima || ''}`;
    if (nav.dataset.destinos === chave) return;
    nav.dataset.destinos = chave;
    nav.innerHTML = ['anterior', 'proxima'].map(direcao => {
      const id = destinos[direcao], nome = id ? PAGINAS[id].nav || PAGINAS[id].titulo : '';
      const anterior = direcao === 'anterior', titulo = id ? `${anterior ? 'Voltar para' : 'Avançar para'} ${nome}` : anterior ? 'Primeira seção' : 'Última seção';
      const seta = icone(anterior ? 'esquerda' : 'direita');
      const rotulo = `<span><small>${anterior ? 'Anterior' : 'Próxima'}</small><strong>${esc(nome || '—')}</strong></span>`;
      return `<button type="button" class="${compacto ? 'btn-icone' : 'btn'}" data-acao="navegar-secao" data-direcao="${direcao}" ${!id ? 'disabled' : ''} aria-label="${esc(titulo)}" title="${esc(titulo)}">${compacto ? seta : anterior ? seta + rotulo : rotulo + seta}</button>`;
    }).join('');
  });
}

function irPara(pagina, { tid = null } = {}) {
  MenuLateral.fechar({ restaurarFoco: false });
  if (!paginaPermitida(pagina)) pagina = perfilTecnico() ? "meu-painel" : "painel";
  UI.pagina = pagina;
  UI.tid = pagina === "tecnicos" ? tid : null;
  try { history.replaceState(null, "", "#" + pagina); } catch (_) { /* moldura sem histórico */ }
  renderizar(true);
  window.scrollTo({ top: 0 });
  Dica.esconder();
}

function limparFiltrosForaDaOperacao() {
  const filtros = [UI.cob, UI.us, UI.es, UI.tc, UIpainel, UIranking, UIrmdf,
    UIconsulta.filtros, UIconsultaNovas.filtros, UIrelatorios.filtros, UIrelatorios.rascunho,
    UIferias, UIcolaboradores, UIpdfTecnico];
  for (const filtro of filtros) if (filtro) {
    for (const campo of ['regiao', 'uf']) if (regiaoDesativada(filtro[campo])) filtro[campo] = '';
  }
}

let renderPendente = false;
function renderizar(forcar = false) {
  if (!document.querySelector('.app[data-acesso-liberado]')) return;
  const conteudo = document.getElementById("conteudo");
  if (!conteudo) return;
  const ativo = document.activeElement;
  const seletorFoco = ativo && conteudo.contains(ativo)
    ? [...ativo.attributes].filter((a) => a.name.startsWith("data-")).map((a) => `[${a.name}="${CSS.escape(a.value)}"]`).join("") : "";
  // não atrapalha quem está digitando: refaz a tela quando sair do campo
  const editando = ativo && conteudo.contains(ativo) && (ativo.closest('.pesquisa-controle') || (/^(INPUT|TEXTAREA|SELECT)$/.test(ativo.tagName) && ativo.type !== 'checkbox'));
  if (!forcar && (Calendarios.ativo() || editando)) {
    renderPendente = true;
    return;
  }
  renderPendente = false;
  limparFiltrosForaDaOperacao();
  Pesquisas.fechar(conteudo);
  if (!paginaPermitida(UI.pagina)) UI.pagina = perfilTecnico() ? 'meu-painel' : 'painel';
  atualizarMoldura();
  if (E.status === "carregando" && !E.usadas.length && !E.novas.length) {
    conteudo.innerHTML = `<div class="carregando"><div class="girando"></div><p>Carregando os dados…</p></div>`;
    return;
  }
  if (E.status === "erro") {
    const outraConta = E.erroCodigo === "sem_permissao" && Acesso.modo === "firebase";
    conteudo.innerHTML = vazio("alerta", outraConta ? "Conta sem acesso" : "Não consegui carregar os dados",
      esc(E.erro || "") + (outraConta && Acesso.usuario ? `<br><span class="mono">${esc(Acesso.usuario.email)}</span>` : ""),
      outraConta ? `<button class="btn prim" data-acao="sair">Entrar com outra conta</button>${Acesso.usuario && !Acesso.usuario.verificado ? '<button class="btn" data-acao="verificar-email">Enviar confirmação de e-mail</button><button class="btn" data-acao="recarregar">Já confirmei meu e-mail</button>' : ''}` : `<button class="btn prim" data-acao="recarregar">Tentar de novo</button>`);
    return;
  }
  if (PAGINAS[UI.pagina]?.admin && !podeAdministrar()) UI.pagina = 'painel';
  atualizarNavegacaoSecoes();
  const p = PAGINAS[UI.pagina];
  UI.posRender = null;
  conteudo.dataset.pagina = UI.pagina;
  const recuperacoes = ['novas','usadas','rmdf','estoque','inventario'].includes(UI.pagina) && typeof painelRecuperacoesExtravio==='function' ? painelRecuperacoesExtravio(UI.pagina==='estoque'?'novas':UI.pagina==='inventario'?'':UI.pagina) : '';
  conteudo.innerHTML = (perfilTecnico() || UI.pagina === 'respostas-tecnicos' ? '' : cabecalhoSecao(UI.pagina, derivar())) + recuperacoes + p.render();
  Calendarios.preparar(conteudo);
  Pesquisas.preparar(conteudo);
  if (!podeAdministrar()) {
    document.querySelectorAll('[data-acao="editar-tecnico"], [data-acao="editar-prazos"], [data-acao="consulta-classificar"], [data-acao="desfazer"], [data-acao="excluir-tecnico"], [data-acao="reativar-tecnico"]').forEach(el=>el.disabled=true);
  }
  if (p.depois) p.depois();
  if (UI.posRender) UI.posRender();
  Movimento.preparar();
  if (seletorFoco && !ativo.isConnected) {
    const substituto = conteudo.querySelector(ativo.localName + seletorFoco);
    if (substituto && !substituto.disabled && substituto.getClientRects().length) substituto.focus({ preventScroll: true });
  }
}

function atualizarMoldura() {
  Notificacoes.atualizar();
  atualizarNavegacaoSecoes();
  const D = E.status === "pronto" && !perfilTecnico() ? derivar() : null;
  document.getElementById("entrada-topo").closest("label").hidden = !podeAdministrar() || ["ferias", "colaboradores", "aniversariantes", "cadastros-ferias"].includes(UI.pagina);
  const p = PAGINAS[UI.pagina];
  const titulo = document.getElementById("titulo");
  titulo.closest('.topo').dataset.pagina = UI.pagina;
  const grupo = document.getElementById('topo-grupo');
  grupo.textContent = ['ferias','colaboradores','aniversariantes','cadastros-ferias'].includes(UI.pagina) ? 'Gestão de pessoas' : p.admin ? 'Administração' : UI.pagina === 'conta' ? 'Minha conta' : ['consulta', 'inventario', 'extravios', 'relatorios'].includes(UI.pagina) ? 'Análises e consultas' : ['estoque', 'tecnicos'].includes(UI.pagina) ? 'Recursos' : 'Monitoramento';
  const marca = document.getElementById('topo-icone'), simbolo = UI.tid ? 'pessoa' : p.icone;
  if (marca.dataset.icone !== simbolo) { marca.innerHTML = icone(simbolo); marca.dataset.icone = simbolo; }
  const tituloTexto = UI.tid && D && D.mapa.get(UI.tid) ? "Ficha do técnico" : p.titulo;
  if (titulo) titulo.textContent = tituloTexto;
  const sub = document.getElementById("subtitulo");
  if (sub) sub.textContent = fmtDataExtensa(hojeISO()).replace(/^./, (c) => c.toUpperCase());
  document.querySelectorAll("[data-nav]").forEach((a) => {
    const ativo = a.dataset.nav === UI.pagina;
    a.classList.toggle("ativo", ativo);
    if (ativo) a.setAttribute("aria-current", "page"); else a.removeAttribute("aria-current");
  });
  const cont = document.getElementById("contador-cobrancas");
  if (cont) {
    const n = D ? D.kpi.cobrarTecnicos : 0;
    cont.textContent = n ? String(n) : "";
    cont.hidden = !n;
  }
  const fr = document.getElementById("rail-frescor");
  if (fr && perfilTecnico()) fr.innerHTML = '';
  if (fr && D) {
    const regioes = [...new Set(D.frescor.map((f) => f.regiao))];
    fr.innerHTML = regioes.length ? `<span class="rail-rotulo">Planilhas</span>${regioes.map((r) => {
      const fs = D.frescor.filter((f) => f.regiao === r);
      const pior = Math.max(...fs.map((f) => (f.dias == null ? 99 : f.dias)));
      const cls = pior === 0 ? "hoje" : pior === 1 ? "ontem" : "velha";
      const quando = pior === 0 ? "hoje" : pior === 1 ? "ontem" : pior >= 99 ? "faltando" : `há ${pior} dias`;
      return `<span class="rail-uf ${cls}" title="${esc(UFS[r] || r)}: ${quando}"><i></i>${esc(r)}<em>${quando}</em></span>`;
    }).join("")}` : "";
  }
  const aviso = document.getElementById("aviso-armazem");
  if (aviso) {
    const soLeitura = Armazem.online && E.usuario.podeEscrever === false;
    aviso.hidden = (Armazem.online && !soLeitura) || E.status === "carregando";
    if (!aviso.hidden) {
      const [titulo, texto] = soLeitura
        ? ["Acesso só de leitura", "Você pode consultar o painel, mas importar planilhas e registrar cobranças fica com quem tem acesso de edição."]
        : textoSemBanco();
      aviso.querySelector("strong").textContent = titulo;
      aviso.querySelector("span").textContent = texto;
    }
  }
  const conta = document.getElementById("rail-conta");
  if (conta) {
    conta.hidden = !(Acesso.modo === "firebase" && Acesso.usuario);
    if (!conta.hidden) {
      conta.innerHTML = `<button class="conta-menu" data-acao="ir" data-pagina="conta" aria-label="Abrir minha conta">${avatar(Acesso.usuario.nome,'tecnico')}<span><strong>${esc(Acesso.usuario.nome)}</strong><small>${esc(Acesso.usuario.email)}</small><em>${esc(PERFIS[Acesso.perfil?.perfil] || 'Sem acesso')}</em></span>${icone('direita')}</button>`;
    }
  }
}

// ------------------------------------------------------------- ações
function itensSelecionados() {
  const D = derivar();
  return D.itens.filter((i) => UI.us.sel.has(i.k));
}

const ACOES = {
  'novo-acesso-tecnico': () => modalUsuario('', 'tecnico'),
  'portal-informar': el => modalDeclaracaoTecnico(el.dataset.peca),
  'portal-historico': () => modalEventosTecnico(),
  'respostas-atualizar': () => { RespostasTecnicos.chave='';carregarRespostasTecnicos(); },
  "relatorios-exportar": el => exportarRelatorio(el.dataset.formato),
  'pdf-tecnico-baixar': el=>exportarPdfTecnico(el.dataset.tid,el.dataset.uf),
  'pdf-tecnico-pagina': el=>{UIpdfTecnico.pagina=Math.max(1,UIpdfTecnico.pagina+Number(el.dataset.delta));renderizar(true);},
  "relatorios-pecas": () => modalPecasRelatorio(),
  "relatorios-atualizar": () => { relatorioHistorico.chave = ''; renderizar(true); },
  "relatorios-limpar": () => { UIrelatorios.filtros = filtrosIniciaisRelatorio(); UIrelatorios.rascunho = null; UIrelatorios.pagina = 1; renderizar(true); },
  "relatorios-periodo": el => periodoRapidoRelatorio(el.dataset.periodo),
  notificacoes: () => Notificacoes.abrir(),
  'limpar-foco-cobranca': () => { UI.cob.foco = ''; renderizar(true); },
  'limpar-meus-registros': () => { UI.cob.somenteMeus = false; renderizar(true); },
  "navegar-secao": el => {
    const pagina = paginasVizinhas()[el.dataset.direcao];
    if (!pagina) return;
    irPara(pagina);
    const titulo = document.getElementById('titulo');
    titulo.setAttribute('tabindex', '-1'); titulo.focus({ preventScroll: true });
  },
  "menu-lateral": () => MenuLateral.alternar(),
  "ranking-filtro": (el) => alterarFiltroRanking(el.dataset.campo, el.dataset.valor),
  "ranking-recarregar": () => { limparHistoricoRanking(); renderizar(true); },
  "ranking-detalhe": (el) => modalRanking(el.dataset.tid, el.dataset.modo),
  "ranking-completo": (el) => modalRankingCompleto(el.dataset.modo),
  "consultar-saidas": () => { UIconsulta.filtros = { ...FILTROS_CONSULTA, tipo: 'novas', origem: 'saida', situacao: 'pendente', regiao: UIranking.regiao }; UIconsulta.pagina = 1; UIconsulta.visao = 'pecas'; irPara('consulta'); },
  "consulta-remover": (el) => { estadoConsulta().filtros[el.dataset.campo] = FILTROS_CONSULTA[el.dataset.campo]; estadoConsulta().pagina = 1; renderizar(true); },
  "consulta-limpar": () => { estadoConsulta().filtros = padroesConsulta(); estadoConsulta().pagina = 1; renderizar(true); },
  "consulta-visao": (el) => { estadoConsulta().visao = el.dataset.valor; if (estadoConsulta().visao === 'tecnicos' && estadoConsulta().ordem === 'material') estadoConsulta().ordem = 'tecnico'; estadoConsulta().pagina = 1; renderizar(true); },
  "consulta-responsavel": (el) => { estadoConsulta().filtros.tid = el.dataset.tid; estadoConsulta().visao = 'pecas'; estadoConsulta().pagina = 1; renderizar(true); },
  "consulta-exportar": () => exportarConsulta(),
  "consulta-classificar": (el) => modalClassificarSaida(el.dataset.k),
  "extravio-editar": el=>editarExtravio(el.dataset.id),
  "extravio-encontrado": el=>editarExtravio(el.dataset.id,true),
  "extravio-recuperadas": el=>{Object.assign(UIextravio,{situacao:'encontradas',tipoRetorno:el.dataset.tipo||'',busca:'',regiao:'',desconto:'',pagina:1});irPara('extravios');},
  "extravio-exportar": ()=>exportarExtravios(),
  "extravio-recarregar": async()=>{await carregarExtravios();mudou();renderizar(true);},
  "painel-usadas": (el) => {
    Object.assign(UI.us, { aba: "pendentes", status: el.dataset.status || "todas", faixa: null, tid: "", regiao: "", busca: "", pagina: 1 });
    UI.us.sel.clear(); irPara("usadas");
  },
  "painel-novas": () => { Object.assign(UIconsultaNovas,{filtros:{...FILTROS_CONSULTA,tipo:"novas",origem:"atual"},pagina:1,visao:"pecas",ordem:"tecnico",avancados:false}); irPara("novas"); },
  "painel-rmdf": () => { Object.assign(UIrmdf,{regiao:"",busca:"",status:"todas",aba:"pendentes",pagina:1}); irPara("rmdf"); },
  "painel-estoque": () => { Object.assign(UI.es, { regiao: "", status: "", busca: "" }); irPara("estoque"); },
  "painel-cobrancas": (el) => abrirCobrancasPainel(el.dataset.aba || "cobrar"),
  "termometro-abrir": el => abrirFatorTermometro(el.dataset.fator || el.dataset.prioridade),
  "painel-zoom": (el) => ajustarZoomMapa(Number(el.dataset.passo)),
  "painel-fila": (el) => atualizarFiltroPainel("fila", el.dataset.fila, `[data-acao="painel-fila"][data-fila="${el.dataset.fila}"]`),
  "painel-dia": (el) => navegarAgenda(el.dataset.dia),
  "agenda-semana": (el) => navegarAgenda(somaDias(UIpainel.dia || hojeISO(), Number(el.dataset.passo) * 7), { passo: Number(el.dataset.passo) }),
  "agenda-hoje": (el) => navegarAgenda(hojeISO(), { foco: `${el.closest('.agenda-navegar') ? '.agenda-navegar' : '.agenda-prioridades'} [data-acao="agenda-hoje"]` }),
  "agenda-proxima": (el) => navegarAgenda(el.dataset.dia),
  "agenda-sem-previsao": () => { Object.assign(UI.cob,{tipo:"todas",aba:"sem_previsao",somenteMeus:false,foco:"",regiao:"",busca:""});irPara("cobrancas"); },
  "agenda-vencidas": () => navegarAgenda(UIpainel.dia || hojeISO(), { vencidas: !UIpainel.agendaVencidas, foco: '[data-acao="agenda-vencidas"]' }),
  "agenda-reagendar": (el) => agirCompromissoAgenda(el, 'reagendar'),
  "agenda-mensagem": (el) => agirCompromissoAgenda(el, 'mensagem'),
  "painel-regiao": (el) => atualizarFiltroPainel("regiao", el.dataset.regiao, `.mapa-regioes [data-regiao="${el.dataset.regiao}"]`),
  "painel-mapa-modo": (el) => atualizarFiltroPainel("mapaModo", el.dataset.modo, `[data-acao="painel-mapa-modo"][data-modo="${el.dataset.modo}"]`),
  "painel-periodo": (el) => atualizarFiltroPainel("periodo", Number(el.dataset.periodo), `[data-acao="painel-periodo"][data-periodo="${el.dataset.periodo}"]`),
  "painel-regiao-abrir": () => {
    if(UIpainel.mapaModo==="rmdf"){UIrmdf.regiao=UIpainel.regiao;UIrmdf.aba="pendentes";UIrmdf.status="cobrar";UIrmdf.pagina=1;irPara("rmdf");return;}
    if (UIpainel.mapaModo === "novas") {
      Object.assign(UI.es, { regiao: UIpainel.regiao, status: "", busca: "" });
      irPara("estoque");
    } else {
      Object.assign(UI.us, { regiao: UIpainel.regiao, status: "todas", busca: "", faixa: null, tid: "", pagina: 1, aba: "pendentes" });
      irPara("usadas");
    }
  },
  "painel-excesso": () => {
    Object.assign(UI.es, { regiao: "", status: "acima", busca: "" });
    irPara("estoque");
  },
  tema: () => Tema.alternar(),
  ir: (el) => irPara(el.dataset.pagina),
  recarregar: () => E.status === "erro" ? location.reload() : carregarTudo(),
  sair: () => sairDoFirebase(),
  "verificar-email": async el => { el.disabled=true; try { await Acesso.auth.currentUser.sendEmailVerification();toast('Confira a caixa de entrada e confirme seu e-mail.'); } catch(e) {toast('Não foi possível enviar agora. Aguarde e tente novamente.','erro');el.disabled=false;} },
  "salvar-config-firebase": () => {
    const campo = document.getElementById("config-firebase");
    const cfg = lerTextoConfig(campo && campo.value);
    if (!cfg) { toast("Não encontrei apiKey e projectId no texto colado. Copie o bloco firebaseConfig inteiro.", "erro"); return; }
    if (!salvarConfigLocal(cfg)) { toast("Este navegador não deixou guardar a configuração.", "erro"); return; }
    location.reload();
  },
  "apagar-config-firebase": () => { apagarConfigLocal(); location.reload(); },
  tecnico: (el) => { irPara("tecnicos", { tid: el.dataset.tid }); },
  "voltar-tecnicos": () => irPara("tecnicos"),
  cobrar: (el) => modalCobrar(el.dataset.tid, el.dataset.aba || "cobrar"),
  "inventario-tecnico": el => { UIinventario.tid=el.dataset.tid;UIinventario.tipo='';UIinventario.estado='';UIinventario.busca='';UIinventario.pagina=1;irPara('inventario'); },
  "devolucoes-novas": () => { Object.assign(UIinventario,{tid:'',tipo:'novas',estado:'devolvidas',busca:'',pagina:1});irPara('inventario'); },
  "inventario-atualizar": () => carregarInventario(),
  "inventario-exportar": () => exportarInventario(),
  "ver-acesso-gerado": el => { exigirAdministrador();const d=resultadosEnviosAcesso().get(el.dataset.email)?.acesso;if(d)mostrarAcessoGerado({...d});else toast('Gere uma nova senha temporária para consultar o acesso.','info'); },
  "novo-usuario": () => modalUsuario(),
  "editar-usuario": el => modalUsuario(el.dataset.email),
  "enviar-senha-usuario": el => enviarSenhaUsuario(el.dataset.email),
  "historico-agenda": el => modalHistoricoAgenda(el.dataset.tid),
  "editar-tecnico": (el) => modalTecnico(el.dataset.tid),
  "ver-tecnicos-sem-whats": () => modalTecnicosSemWhatsApp(),
  "cadastrar-whats-tecnico": el => {exigirAdministrador();modalTecnicosSemWhatsApp(el.dataset.tid);},
  "editar-equipamentos-tecnico": el => modalTecnico(el.dataset.tid,false,"equipamentos"),
  "recarregar-equipamentos-tecnico": el => prepararFichaEquipamentos(el.dataset.tid,true),
  "editar-prazos": (el) => modalTecnico(el.dataset.tid, true),
  "previsao-tecnico": (el) => {
    const D = derivar();
    const t = D.mapa.get(el.dataset.tid);
    if (!t) return;
    let itens = itensDaAba(t, el.dataset.aba || "cobrar", D.hoje);
    if (!itens.length) itens = t.retornos;
    modalPrevisao(itens, `Previsão de ${t.nome}`);
  },
  "tipo-cob": el => { UI.cob.tipo=el.dataset.tipo;UI.cob.foco='';UI.cob.abertos.clear();renderizar(true); },
  "resposta-filtro": el => { UI.cob.resposta=el.dataset.v;renderizar(true); },
  "confirmar-retorno": el => {
    const D=derivar(),t=D.mapa.get(el.dataset.tid);if(!t)return;
    const itens=UI.pagina==='cobrancas'&&UI.cob.aba==='respostas'?acompanhamentoRespostas(D,UI.cob.tipo).filter(i=>i.tid===t.tid&&(!UI.cob.somenteMeus||respostaDoUsuario(i))&&(UI.cob.resposta==='pendentes'?i.estadoResposta==='formalizar'||(i.estadoResposta==='aguardando'&&i.diasResposta>=1):i.estadoResposta===UI.cob.resposta)):itensDaAba(t,UI.cob.aba,D.hoje,UI.cob.tipo,UI.cob.somenteMeus);
    modalConfirmacao(t.tid,itens.length?itens.map(i=>i.k):null);
  },
  "cobrar-filtrado": el => {const D=derivar(),t=D.mapa.get(el.dataset.tid);if(t)modalCobrar(t.tid,UI.cob.aba,itensDaAba(t,UI.cob.aba,D.hoje,UI.cob.tipo,UI.cob.somenteMeus));},
  "email-formal": el => {const D=derivar(),t=D.mapa.get(el.dataset.tid);if(t)modalCobrar(t.tid,'todos',pecasCobranca(t,UI.cob.tipo),'email');},
  "abrir-cob": (el) => { const s = UI.cob.abertos; s.has(el.dataset.tid) ? s.delete(el.dataset.tid) : s.add(el.dataset.tid); renderizar(true); },
  "aba-cob": (el) => { UI.cob.aba = el.dataset.aba; UI.cob.foco = ''; UI.cob.somenteMeus = false; renderizar(true); },
  "regiao-cob": (el) => { UI.cob.regiao = el.dataset.regiao; renderizar(true); },
  "copiar-resumo": () => copiarTexto(resumoTexto()),
  "exportar-cobrancas": () => exportarCobrancas(),
  "filtrar-usadas": (el) => { Object.assign(UI.us, { aba: "pendentes", status: el.dataset.status, faixa: null, pagina: 1 }); irPara("usadas"); },
  "aba-us": (el) => { UI.us.aba = el.dataset.aba; renderizar(true); },
  "status-us": (el) => { UI.us.status = el.dataset.status; UI.us.pagina = 1; renderizar(true); },
  "limpar-faixa": () => { UI.us.faixa = null; renderizar(true); },
  "exportar-usadas": () => exportarUsadas(),
  "lote-previsao": () => modalPrevisao(itensSelecionados()),
  "lote-cobranca": () => {
    const itens = itensSelecionados();
    const porTec = agrupar(itens, (i) => i.tid);
    if (porTec.size !== 1) { toast("Para registrar cobrança, selecione peças de um técnico só.", "info"); return; }
    modalCobrar([...porTec.keys()][0], "selecao", itens);
  },
  "lote-limpar": () => { UI.us.sel.clear(); renderizar(true); },
  pagina: (el) => {
    const alvo = el.dataset.alvo, p = Math.max(1, +el.dataset.p);
    if (alvo === "us") UI.us.pagina = p;
    else if (alvo === "dev") UI.us.paginaDev = p;
    else if (alvo === "ficha") UI.ficha.pagina = p;
    else if (alvo === "consulta") estadoConsulta().pagina = p;
    else if (alvo === "inventario") UIinventario.pagina = p;
    else if (alvo === "extravio") UIextravio.pagina = p;
    else if (alvo === "relatorios") UIrelatorios.pagina = p;
    renderizar(true);
  },
  ordenar: (el) => {
    const mapa = { us: UI.us, es: UI.es, tc: UI.tc };
    const s = mapa[el.dataset.alvo];
    if (!s) return;
    const campo = el.dataset.campo;
    s.ordem = s.ordem.campo === campo ? { campo, dir: s.ordem.dir === "asc" ? "desc" : "asc" } : { campo, dir: ["dias", "novasQtd", "usadas", "atrasadas", "maxDias", "novas", "itens"].includes(campo) ? "desc" : "asc" };
    renderizar(true);
  },
  "status-es": (el) => { UI.es.status = UI.es.status === el.dataset.status && el.dataset.status ? "" : el.dataset.status; if (UI.pagina !== "estoque") irPara("estoque"); else renderizar(true); },
  "abrir-es": (el) => { const s = UI.es.abertos; s.has(el.dataset.tid) ? s.delete(el.dataset.tid) : s.add(el.dataset.tid); renderizar(true); },
  "rmdf-pagina": el=>{UIrmdf.pagina=Math.max(1,UIrmdf.pagina+Number(el.dataset.delta));renderizar(true);},
  'rmdf-aba': el=>{UIrmdf.aba=el.dataset.aba;UIrmdf.pagina=1;renderizar(true);},
  'rmdf-previsao': el=>{const i=derivar().rmdf.find(i=>i.k===el.dataset.k);if(i)modalPrevisao([i],'Previsão de devolução · RMDF');},
  'rmdf-cobrar': el=>{const i=derivar().rmdf.find(i=>i.k===el.dataset.k);if(i)modalCobrar(i.tid,'cobrar',[i]);},
  "exportar-rmdf": ()=>exportarRmdf(),
  "exportar-estoque": () => exportarEstoque(),
  "exportar-tecnicos": () => exportarTecnicos(),
  'tecnicos-situacao': el=>{UI.tc.situacao=el.dataset.situacao;renderizar(true);},
  'excluir-tecnico': el=>modalExcluirTecnico(el.dataset.tid),
  'reativar-tecnico': el=>modalExcluirTecnico(el.dataset.tid,true),
  "aba-ficha": (el) => { UI.ficha.aba = el.dataset.aba; UI.ficha.pagina = 1; renderizar(true); },
  "tentar-importar": () => executarImportacao(),
  "conferencia-recarregar": ()=>carregarConferenciasRigorosas(true),
  "conferencia-resolver": el=>modalConferenciaRigorosa(el.dataset.doc,el.dataset.id),
  "conferencia-pagina": el=>{UIConferencias.pagina=Math.max(1,UIConferencias.pagina+Number(el.dataset.delta));renderizar(true);},
  "limpar-fila": () => { UI.im.fila = []; UI.im.erro=null; renderizar(true); },
  "remover-arquivo-fila": el=>{UI.im.fila.splice(Number(el.dataset.n),1);UI.im.erro=null;renderizar(true);},
  desfazer: async (el) => {
    exigirAdministrador();if(UI.im.processando||UI.im.revertendo)return;
    const imp = E.importacoes.find((i) => i.id === el.dataset.id);
    if (!imp) return;
    const ok = await confirmar({
      titulo: "Desfazer esta importação?",
      texto: `As ${plural((imp.chaves||[]).length,'planilha','planilhas')} de ${fmtDataHora(imp.em)} voltam aos saldos e datas anteriores. As saídas produzidas por esse lote são removidas e os cadastros criados nele, sem outros registros válidos, também serão removidos. Previsões, cobranças e edições manuais serão preservadas.`,
      ok: "Desfazer importação", perigo: true,
    });
    if (!ok) return;
    try {
      UI.im.revertendo=true;renderizar(true);
      const r=await desfazerImportacao(imp);
      UI.im.resultado = null;
      toast(`Importação desfeita.${r?.cadastrosRemovidos?` ${plural(r.cadastrosRemovidos,'cadastro indevido removido','cadastros indevidos removidos')}.`:''}`);
    } catch (e) { toast(erroAmigavel(e).message, "erro"); }
    finally{UI.im.revertendo=false;renderizar(true);}
  },
  "restaurar-msgs": async () => {
    await salvarConfig({ msgCobranca: PADROES.msgCobranca, msgLembrete: PADROES.msgLembrete });
    toast("Mensagens voltaram ao texto padrão.");
    renderizar(true);
  },
  "exportar-tudo": () => exportarTudo(),
  "preparar-email": el => modalCobrar(el.closest('form').querySelector('[data-email-tecnico]').value, 'cobrar', null, 'email'),
  "alternar-tabela": (el) => { const s = UIpainel.tabelas; s.has(el.dataset.grafico) ? s.delete(el.dataset.grafico) : s.add(el.dataset.grafico); renderizar(true); },
  menu: () => MenuLateral.alternarMovel(),
};

const MUDANCAS = {
  "extravio-marcar": el=>selecionarExtravio(el),
  "ranking-regiao": (el) => { UIranking.regiao = el.value; renderizar(true); },
  "consulta-ordem": (el) => { estadoConsulta().ordem = el.value; estadoConsulta().pagina = 1; renderizar(true); },
  "previsao-item": async el => {
    const i=derivar().retornos.find(i=>i.k===el.dataset.k);if(!i)return;
    const data=el.value;el.value=i.previsao || '';modalConfirmacao(i.tid,[i.k],data);
  },
  "obs-item": async (el) => {
    const D = derivar();
    const item = D.retornos.find((i) => i.k === el.dataset.k && i.tid === el.dataset.tid);
    if (!item || (item.obs || "") === el.value.trim()) return;
    try { await definirObs(item, el.value.trim()); toast("Observação salva."); } catch (e) { toast(erroAmigavel(e).message, "erro"); }
  },
  "ordem-cob": (el) => { UI.cob.ordem = el.value; renderizar(true); },
  "regiao-us": (el) => { UI.us.regiao = el.value; UI.us.pagina = 1; renderizar(true); },
  "tecnico-us": (el) => { UI.us.tid = el.value; UI.us.pagina = 1; renderizar(true); },
  marcar: (el) => { el.checked ? UI.us.sel.add(el.dataset.k) : UI.us.sel.delete(el.dataset.k); renderizar(true); },
  "marcar-pagina": (el) => {
    document.querySelectorAll('[data-mudar="marcar"]').forEach((c) => { el.checked ? UI.us.sel.add(c.dataset.k) : UI.us.sel.delete(c.dataset.k); });
    renderizar(true);
  },
  "regiao-es": (el) => { UI.es.regiao = el.value; renderizar(true); },
  "inventario-filtro": el => { UIinventario[el.dataset.campo]=el.value;UIinventario.pagina=1;renderizar(true); },
  "rmdf-regiao": el=>{UIrmdf.regiao=el.value;UIrmdf.pagina=1;renderizar(true);},
  'rmdf-status': el=>{UIrmdf.status=el.value;UIrmdf.pagina=1;renderizar(true);},
  'pdf-tecnico-uf': el=>{UIpdfTecnico.uf=el.value;UIpdfTecnico.pagina=1;renderizar(true);},
  'relatorios-situacao': el=>alterarSituacaoRelatorios(el.value),
  "regiao-tc": (el) => { UI.tc.regiao = el.value; renderizar(true); },
  "sem-dados-tc": (el) => { UI.tc.mostrarSemDados = el.checked; renderizar(true); },
  "data-relatorio-rigoroso": el=>{UI.im.dataRelatorio=el.value;},
  "conferencia-status": el=>{UIConferencias.status=el.value;UIConferencias.pagina=1;renderizar(true);},
  "fila-regiao": (el) => { const it = UI.im.fila[+el.dataset.n]; if (it) { it.regiao = el.value; renderizar(true); } },
  "fila-tipo": (el) => { const it = UI.im.fila[+el.dataset.n]; if (it) { it.tipo = el.value; renderizar(true); } },
};

const DIGITACAO = {
  "busca-cob": (v) => { UI.cob.busca = v; },
  "busca-us": (v) => { UI.us.busca = v; UI.us.pagina = 1; },
  "busca-es": (v) => { UI.es.busca = v; },
  "inventario-busca": v => { UIinventario.busca=v;UIinventario.pagina=1; },
  "rmdf-busca": v=>{UIrmdf.busca=v;UIrmdf.pagina=1;},
  'pdf-tecnico-busca': v=>{UIpdfTecnico.busca=v;UIpdfTecnico.pagina=1;},
  "busca-tc": (v) => { UI.tc.busca = v; },
};
const aplicarBusca = debounce((campo) => {
  if (!campo.isConnected) return;
  if (document.activeElement !== campo) { renderizar(); return; }
  const pos = campo.selectionStart;
  const chave = campo.dataset.digitar;
  const estado = Pesquisas.estado(campo);
  renderizar(true);
  const novo = document.querySelector(`[data-digitar="${chave}"]`);
  if (novo) {
    novo.focus({ preventScroll: true });
    try { novo.setSelectionRange(pos, pos); } catch (_) {}
    Pesquisas.restaurar(novo, estado);
  }
}, 220);

function ligarEventos() {
  document.addEventListener("click", (ev) => {
    const alvo = ev.target.closest("[data-acao]");
    if (!alvo || alvo.disabled) return;
    if (perfilTecnico() && !['tema','ir','sair','recarregar','menu-lateral','navegar-secao','portal-informar','portal-historico'].includes(alvo.dataset.acao)) return;
    const f = ACOES[alvo.dataset.acao];
    if (f) { ev.preventDefault(); Promise.resolve().then(()=>f(alvo, ev)).catch(e=>toast(e.code ? erroAmigavel(e).message : e.message,"erro")); }
  });
  document.addEventListener("change", (ev) => {
    const el = ev.target;
    if (el.matches("[data-entrada-arquivos]")) { receberArquivos(el.files).catch(e=>toast(erroAmigavel(e).message,"erro")); el.value = ""; return; }
    const f = el.dataset && MUDANCAS[el.dataset.mudar];
    if (f) Promise.resolve().then(()=>f(el, ev)).catch(e=>toast(e.code ? erroAmigavel(e).message : e.message,"erro"));
  });
  document.addEventListener("input", (ev) => {
    const el = ev.target;
    if (el.id === 'conta-nome') {
      UIconta.nome = el.value; UIconta.erro = ''; UIconta.salvo = false;
      el.form.querySelectorAll('.conta-feedback').forEach(p => p.hidden = true);
      return;
    }
    if (ev.isComposing || Pesquisas.compondo(el)) return;
    if (el.closest('[data-form="relatorios"]')) {
      UIrelatorios.rascunho = Object.fromEntries(new FormData(el.form));
      el.form.querySelector('[role="alert"]').textContent = '';
      return;
    }
    if (el.dataset.rankingData) {
      UIranking.rascunho = { ...(UIranking.rascunho || UIranking), [el.dataset.rankingData]: el.value };
      el.closest('form').querySelector('[role="alert"]').textContent = '';
      return;
    }
    const f = el.dataset && DIGITACAO[el.dataset.digitar];
    if (f) { f(el.value); aplicarBusca(el); }
  });
  document.addEventListener("submit", (ev) => {
    const form = ev.target.closest("[data-form]");
    if (!form) return;
    ev.preventDefault();
    if (form.dataset.form === 'consulta') { aplicarConsulta(form); return; }
    if (form.dataset.form === 'relatorios') { aplicarFiltrosRelatorio(form); return; }
    if (form.dataset.form === 'ranking-intervalo') { aplicarIntervaloRanking(form); return; }
    if (form.dataset.form === 'minha-conta') { salvarMinhaConta(form).catch(e => toast(erroAmigavel(e).message, 'erro')); return; }
    salvarFormulario(form).catch((e) => toast(erroAmigavel(e).message, "erro"));
  });
  document.addEventListener("focusout", () => {
    setTimeout(() => {
      const a = document.activeElement;
      const conteudo = document.getElementById("conteudo");
      if (renderPendente && !(a && conteudo && conteudo.contains(a) && (a.closest('.pesquisa-controle') || /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName)))) renderizar();
    }, 50);
  });
  document.addEventListener("keydown", (ev) => {
    if (ev.key === "/" && !document.querySelector('.principal').inert && !/^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement.tagName) && !document.querySelector(".modal-fundo")) {
      const busca = document.querySelector("#conteudo .busca-campo input");
      if (busca) { ev.preventDefault(); busca.focus(); }
    }
  });

  // arrastar e soltar em qualquer lugar da página
  let profundidade = 0;
  const camada = document.getElementById("soltar");
  const temArquivos = (ev) => ev.dataTransfer && [...(ev.dataTransfer.types || [])].includes("Files");
  window.addEventListener("dragenter", (ev) => { if (!temArquivos(ev)) return; profundidade++; camada.hidden = false; });
  window.addEventListener("dragleave", () => { profundidade = Math.max(0, profundidade - 1); if (!profundidade) camada.hidden = true; });
  window.addEventListener("dragover", (ev) => { if (temArquivos(ev)) ev.preventDefault(); });
  window.addEventListener("drop", (ev) => {
    if (!temArquivos(ev)) return;
    ev.preventDefault();
    profundidade = 0;
    camada.hidden = true;
    receberArquivos(ev.dataTransfer.files).catch(e=>toast(erroAmigavel(e).message,"erro"));
  });

  // gráficos acompanham a largura do cartão
  let largura = 0;
  const redesenhar = debounce(() => {
    const w = document.getElementById("conteudo").clientWidth;
    if (Math.abs(w - largura) < 4) return;
    largura = w;
    const p = PAGINAS[UI.pagina];
    if (p.depois && E.status === "pronto") p.depois();
  }, 120);
  if (window.ResizeObserver) new ResizeObserver(redesenhar).observe(document.getElementById("conteudo"));
  else window.addEventListener("resize", redesenhar);

  // virada do dia com a página aberta: recalcula os prazos
  let dia = hojeISO();
  setInterval(() => { if (hojeISO() !== dia) { dia = hojeISO(); mudou(); } }, 60000);
}

function montarMoldura() {
  document.getElementById("nav").innerHTML = Object.entries(PAGINAS).filter(([id])=>paginaPermitida(id)).map(([id, p]) =>
    `${id === "painel" ? '<span class="nav-grupo">Monitoramento</span>' : id === "estoque" ? '<span class="nav-grupo">Recursos</span>' : id === "ferias" ? '<span class="nav-grupo">Pessoas</span>' : id === "relatorios" ? '<span class="nav-grupo">Análises</span>' : id === "importar" ? '<span class="nav-grupo">Administração</span>' : ""}<a href="#${id}" data-nav="${id}" data-acao="ir" data-pagina="${id}">${icone(p.icone)}<span>${esc(p.nav || p.titulo)}</span>${id === "cobrancas" ? `<b class="nav-contador" id="contador-cobrancas" hidden></b>` : ""}</a>`
  ).join("");
}

async function iniciar() {
  MenuLateral.iniciar();
  Camadas.iniciar();
  RolagemHorizontal.iniciar();
  montarMoldura();
  ligarEventos();
  Notificacoes.iniciar();
  aoMudar.add(debounce(() => renderizar(), 40));
  const inicial = (location.hash || "").replace("#", "");
  if (Object.hasOwn(PAGINAS, inicial)) UI.pagina = inicial;
  renderizar(true);
  try { await Armazem.iniciar(); }
  catch (e) { montarTelaAcesso('Não foi possível verificar o acesso','Confira a conexão e tente novamente.','<button class="btn prim" onclick="location.reload()">Tentar novamente</button>'); return; }
  montarMoldura();
  if (Acesso.modo === 'firebase' && !Acesso.perfil) { bloquearSessao(Acesso.negado); return; }
  if (Acesso.modo === "firebase" && Acesso.usuario) {
    E.usuario.id = Acesso.usuario.uid;
    E.usuario.email = Acesso.usuario.email;
  } else {
    try {
      const u = window.claude && window.claude.use ? await window.claude.use("user") : null;
      if (u) {
        E.usuario.id = await u.id();
        E.usuario.podeEscrever = await u.can("data.write");
      }
    } catch (_) { /* sem identidade: segue sem */ }
  }
  const estrutura=document.querySelector('.app');
  estrutura.setAttribute('data-acesso-liberado','');estrutura.removeAttribute('inert');estrutura.removeAttribute('aria-hidden');
  const telaAcesso=document.getElementById('acesso');telaAcesso.hidden=true;telaAcesso.innerHTML='';
  await carregarTudo();
  if (!E.usadas.length && !E.novas.length && UI.pagina === "painel") renderizar(true);
}

if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", iniciar);
else iniciar();
