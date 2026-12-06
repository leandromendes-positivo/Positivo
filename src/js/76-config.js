/* ==========================================================================
   Página: Configurações (regras, mensagens, notificação e dados).
   ========================================================================== */

function renderConfig() {
  const D = derivar();
  const c = E.config;
  const ignorados = new Set(c.tiposIgnorados || []);
  const tipos = D.tiposEnvio.length ? D.tiposEnvio : ["BACKUP", "PP", "REP. BACKUP"];
  const exemplo = D.cobrarTec.find(t=>t.usadas.length) || D.tecnicos.find(t=>t.usadas.length);
  const previa = exemplo ? montarMensagem(exemplo, exemplo.itensCobrar.some(i=>i.tipo==='usadas') ? exemplo.itensCobrar.filter(i=>i.tipo==='usadas') : exemplo.usadas, c.msgCobranca) : "";

  return `<div class="grade-config">
    ${cartao("Regras do controle", `<form class="form" data-form="regras">
      <div class="campos-2">
        <label class="campo"><span>Prazo geral para devolver peças usadas e RMDF</span><div class="com-sufixo"><input type="number" min="1" max="90" name="prazo" value="${esc(c.prazo)}" required><em>dias</em></div><small>Vale para quem não tem prazo próprio no cadastro do técnico.</small></label>
        <label class="campo"><span>Avisar "vence em breve" a partir de</span><div class="com-sufixo"><input type="number" min="0" max="90" name="alerta" value="${esc(c.alerta)}" required><em>dias</em></div><small>Para lembrar o técnico antes de atrasar.</small></label>
        <label class="campo"><span>Prazo geral observado de peças novas</span><div class="com-sufixo"><input type="number" min="1" max="90" name="prazoNovas" value="${esc(c.prazoNovas)}" required><em>dias</em></div><small>O primeiro relatório acompanhado conta como dia 1. Prazos próprios do técnico prevalecem.</small></label>
        <label class="campo"><span>Limite máximo de peças novas por técnico</span><div class="com-sufixo"><input type="number" min="0" max="10000" name="meta" value="${esc(c.meta)}" required><em>peças</em></div><small>Até o limite, inclusive zero, está regular. Pode ser personalizado por técnico; 0 desativa o limite.</small></label>
      </div>
      <fieldset class="campo"><legend>Tipos de envio que contam no estoque de novas</legend>
        <div class="checks">${tipos.map((t) => `<label class="check-inline"><input type="checkbox" name="tipo" value="${esc(t)}" ${ignorados.has(t) ? "" : "checked"}> ${tagTipoEnvio(t)}</label>`).join("")}</div>
        <small>Desmarque um tipo (por exemplo PP, peça enviada para um chamado específico) se ele não deve contar no limite.</small>
      </fieldset>
      <div class="form-acoes"><button class="btn prim" type="submit">Salvar regras</button></div>
    </form>`)}

    ${cartao("Mensagens de cobrança", `<form class="form" data-form="mensagens">
      ${D.tecnicos.some(t => t.retornos.length) ? `<div class="config-email"><div>${icone('email')}<strong>Cobrança por Outlook</strong></div><p>Prepare um e-mail com destinatário, assunto e peças preenchidos. O envio é confirmado por você no Outlook.</p><label class="campo"><span>Técnico destinatário</span><select data-email-tecnico>${D.tecnicos.filter(t => t.retornos.length).map(t => `<option value="${esc(t.tid)}">${esc(t.nome)}</option>`).join('')}</select></label><button type="button" class="btn prim" data-acao="preparar-email">${icone('email')}Preparar e-mail</button></div>` : ''}
      <p class="nota">Os modelos abaixo são usados no WhatsApp. O e-mail tem assunto, resumo e relação completa de peças; você pode revisar o texto antes de abrir o Outlook.</p>
      <label class="campo"><span>Cobrança (peças atrasadas)</span><textarea name="msgCobranca" rows="8">${esc(c.msgCobranca)}</textarea></label>
      <label class="campo"><span>Lembrete (peças que vencem em breve)</span><textarea name="msgLembrete" rows="5">${esc(c.msgLembrete)}</textarea></label>
      <p class="nota">Campos que o sistema preenche: <span class="mono">{saudacao}</span> <span class="mono">{nome}</span> <span class="mono">{nome_completo}</span> <span class="mono">{qtd}</span> <span class="mono">{lista}</span> <span class="mono">{prazo}</span> <span class="mono">{regiao}</span></p>
      ${previa ? `<details class="previa"><summary>Ver exemplo com ${esc(exemplo.nome)}</summary><pre class="msg-previa"></pre></details>` : ""}
      <div class="form-acoes"><button class="btn fantasma" type="button" data-acao="restaurar-msgs">Voltar ao texto padrão</button><button class="btn prim" type="submit">Salvar mensagens</button></div>
    </form>`)}

    ${cartao("Aviso diário", `<div class="texto-cartao">
      ${Acesso.modo === "claude" ? `<p>Todo dia útil de manhã, o Claude lê o resumo deste painel e manda para o seu <strong>celular e e-mail</strong> a lista de técnicos que você deve cobrar, quantas peças e há quantos dias.</p>
      <p>O resumo é atualizado sozinho a cada importação e a cada cobrança ou previsão registrada aqui. Para mudar o horário ou os dias do aviso, peça ao Claude na conversa onde este painel foi criado.</p>`
      : `<p>Todo dia útil às 7h55, o GitHub (Actions) lê o resumo deste painel no Firebase e manda por <strong>e-mail</strong> a lista de técnicos que você deve cobrar, quantas peças e há quantos dias.</p>
      <p>O resumo é atualizado sozinho a cada importação e a cada cobrança ou previsão registrada aqui. O envio usa os segredos do repositório (conta de serviço do Firebase e senha de app do Gmail); o passo a passo está no README.</p>`}
      <p class="nota">${Armazem.online ? `${icone("ok")}Resumo salvo online.` : `${icone("alerta")}Sem banco de dados nesta visualização: o resumo não está sendo salvo.`}</p>
    </div>`)}

    ${cartao("Banco de dados", cartaoBanco())}

    ${cartao("Seus dados", `<div class="texto-cartao">
      <p>${Armazem.online ? `${icone("nuvem")} Os dados ficam salvos online, junto com este painel, e aparecem em qualquer dispositivo onde você abrir o link.` : `${icone("alerta")} Esta visualização não tem acesso ao banco de dados: nada do que você importar será salvo.`}</p>
      <ul class="lista-dados">
        <li><strong>${fmtNum(E.usadas.length)}</strong> linhas de peças usadas e <strong>${fmtNum(E.novas.length)}</strong> materiais em estoque de novas e <strong>${fmtNum(E.rmdf.length)}</strong> registros de peças RMDF</li>
        <li><strong>${fmtNum(Object.keys(E.cadastro).length)}</strong> técnicos no cadastro</li>
        <li><strong>${fmtNum(E.devolucoes.length)}</strong> devoluções e <strong>${fmtNum(E.importacoes.length)}</strong> importações nos últimos meses</li>
      </ul>
      <div class="form-acoes"><button class="btn" data-acao="exportar-tudo">${icone("baixar")}Baixar tudo em Excel</button></div>
    </div>`)}
  </div>`;
  // (a prévia da mensagem entra por textContent em posRender)
}

function cartaoBanco() {
  if (Acesso.modo === "claude") {
    return `<div class="texto-cartao"><p>${icone("nuvem")}Os dados ficam no banco do próprio painel publicado no Claude.</p></div>`;
  }
  if (Acesso.modo === "firebase" && Armazem.online) {
    return `<div class="texto-cartao">
      <p>${icone("nuvem")}Os dados ficam no Firebase, projeto <span class="mono">${esc(Acesso.projeto)}</span>.</p>
      <p>Conectado como <strong>${esc((Acesso.usuario && Acesso.usuario.email) || "")}</strong>.</p>
      ${Acesso.configLocal ? `<p class="nota">${icone("info")}A configuração do Firebase está guardada só neste navegador. Para valer em todos os aparelhos, ela precisa entrar no arquivo firebase-config.json do repositório.</p>` : ""}
      <div class="form-acoes">${Acesso.configLocal ? `<button class="btn fantasma" data-acao="apagar-config-firebase">Esquecer configuração</button>` : ""}<button class="btn" data-acao="sair">Sair desta conta</button></div>
    </div>`;
  }
  if (window.claude) {
    return `<div class="texto-cartao"><p>${icone("alerta")}Esta visualização do Claude não tem acesso ao banco de dados.</p></div>`;
  }
  return `<div class="form">
    <p class="texto-cartao">${Acesso.erroFirebase ? `${icone("alerta")}Não consegui ligar o Firebase: ${esc(Acesso.erroFirebase)}` : "Para guardar os dados, ligue o painel a um projeto do Firebase."} Cole abaixo o bloco <span class="mono">firebaseConfig</span> do console do Firebase (Configurações do projeto → Seus apps).</p>
    <label class="campo"><span>Configuração do Firebase</span><textarea id="config-firebase" rows="7" placeholder="const firebaseConfig = {&#10;  apiKey: &quot;…&quot;,&#10;  authDomain: &quot;…&quot;,&#10;  projectId: &quot;…&quot;,&#10;  appId: &quot;…&quot;&#10;};"></textarea></label>
    <div class="form-acoes">${Acesso.erroFirebase ? `<button class="btn fantasma" data-acao="apagar-config-firebase">Esquecer configuração</button>` : ""}<button class="btn prim" data-acao="salvar-config-firebase">Salvar e conectar</button></div>
  </div>`;
}

function posRenderConfig() {
  const D = derivar();
  const exemplo = D.cobrarTec.find(t=>t.usadas.length) || D.tecnicos.find(t=>t.usadas.length);
  const pre = document.querySelector(".msg-previa");
  if (pre && exemplo) pre.textContent = montarMensagem(exemplo, exemplo.itensCobrar.some(i=>i.tipo==='usadas') ? exemplo.itensCobrar.filter(i=>i.tipo==='usadas') : exemplo.usadas, E.config.msgCobranca);
}

async function salvarFormulario(form) {
  const dados = new FormData(form);
  if (form.dataset.form === "regras") {
    const prazo = Math.max(1, parseInt(dados.get("prazo"), 10) || 7);
    const alerta = Math.min(prazo, Math.max(0, parseInt(dados.get("alerta"), 10) || 0));
    const meta = Math.max(0, parseInt(dados.get("meta"), 10) || 0);
    const marcados = new Set(dados.getAll("tipo"));
    const todos = [...form.querySelectorAll('input[name="tipo"]')].map((i) => i.value);
    const tiposIgnorados = todos.filter((t) => !marcados.has(t));
    const prazoNovas = Math.max(1, Math.min(90, parseInt(dados.get("prazoNovas"), 10) || 7));
    await salvarConfig({ prazo, prazoNovas, alerta, meta, tolerancia: 0, tiposIgnorados });
    toast("Regras salvas. Os números foram recalculados.");
  } else if (form.dataset.form === "mensagens") {
    await salvarConfig({ msgCobranca: String(dados.get("msgCobranca") || ""), msgLembrete: String(dados.get("msgLembrete") || "") });
    toast("Mensagens salvas.");
  }
}

async function exportarTudo() {
  const D = derivar();
  const cob = [];
  for (const [tid, a] of Object.entries(E.acomp)) for (const c of a.cobrancas || []) cob.push([nomeTecnico(tid), c.em, CANAIS[c.canal] || c.canal, c.pecas, c.previsao, c.obs, c.tipo==='mistas'?'Mistas':rotuloTipoPeca(c.tipo,true)]);
  cob.sort((a, b) => comparar(b[1], a[1]));
  await exportarExcel(`controle-de-pecas-${D.hoje}.xlsx`, [
    abaExportacaoRmdf(),
    {
      nome: "Peças usadas",
      colunas: [{ titulo: "Técnico", largura: 30 }, { titulo: "Centro de Custo", largura: 20 }, { titulo: "Chamado", largura: 14 }, { titulo: "Material", largura: 11 }, { titulo: "Descrição", largura: 40 }, { titulo: "Data FT", largura: 12, tipo: "data" }, { titulo: "Dias", largura: 7, tipo: "numero" }, { titulo: "Situação", largura: 16 }, { titulo: "Previsão", largura: 12, tipo: "data" }, { titulo: "Observação", largura: 30 }, { titulo: "Qtd", largura: 6, tipo: "numero" }],
      linhas: [...D.itens].sort((a, b) => b.dias - a.dias).map((i) => [i.nome, i.regiao, i.chamado, i.mat, i.desc, i.dataFT, i.dias, STATUS[i.status].rotulo, i.previsao, i.obs, i.qtd]),
    },
    {
      nome: "Estoque por técnico",
      colunas: [{ titulo: "Técnico", largura: 30 }, { titulo: "Centro de Custo", largura: 20 }, { titulo: "Peças novas", largura: 10, tipo: "numero" }, { titulo: "Limite máximo", largura: 16, tipo: "numero" }, { titulo: "Situação", largura: 16 }],
      linhas: D.tecnicos.filter((t) => t.estoqueConhecido || t.temDados).map((t) => [t.nome, t.regiao, t.estoqueConhecido ? t.novasQtd : "", t.meta ? t.meta : "", STATUS_NOVAS[t.statusNovas].rotulo]),
    },
    {
      nome: "Devolvidas",
      colunas: [{ titulo: "Técnico", largura: 30 }, { titulo: "Centro de Custo", largura: 20 }, { titulo: "Chamado", largura: 14 }, { titulo: "Material", largura: 11 }, { titulo: "Descrição", largura: 40 }, { titulo: "Data FT", largura: 12, tipo: "data" }, { titulo: "Saiu do relatório", largura: 16, tipo: "data" }, { titulo: "Dias com o técnico", largura: 10, tipo: "numero" }, { titulo: "Quantidade", largura: 10, tipo: "numero" }, {titulo:"Tipo",largura:12}],
      linhas: [...E.devolucoes].sort((a, b) => comparar(b.em, a.em)).map((d) => [nomeTecnico(d.tid), d.regiao, d.chamado, d.mat, E.catalogo[d.mat] || "", d.dataFT, d.em, d.dias, d.qtd, rotuloTipoPeca(d.tipo)]),
    },
    {
      nome: "Saídas de novas",
      colunas: [{ titulo: "Técnico", largura: 30 }, { titulo: "Centro de Custo", largura: 20 }, { titulo: "Material", largura: 14 }, { titulo: "Descrição", largura: 40 }, { titulo: "Quantidade", largura: 10, tipo: "numero" }, { titulo: "Primeira observação", largura: 18, tipo: "data" }, { titulo: "Saída observada", largura: 18, tipo: "data" }, { titulo: "Dias observados", largura: 12, tipo: "numero" }, { titulo: "Destino", largura: 24 }, { titulo: "Condição da devolução", largura: 36 }, { titulo: "Classificado por", largura: 32 }, { titulo: "Classificado em", largura: 23 }, { titulo: "Observação da classificação", largura: 45 }],
      linhas: [...E.movimentos].sort((a,b) => comparar(b.em,a.em)).map((m) => [nomeTecnico(m.tid),m.regiao,m.mat,E.catalogo[m.mat] || '',m.qtd,m.desde,m.em,m.dias,DESTINOS_NOVAS[m.destino] || m.destino,condicaoDevolucao(m),m.classificadoPor?.email || '',m.classificadoEm || '',m.observacaoClassificacao || '']),
    },
    {
      nome: "Cobranças",
      colunas: [{ titulo: "Técnico", largura: 30 }, { titulo: "Quando", largura: 16, tipo: "data" }, { titulo: "Canal", largura: 14 }, { titulo: "Peças", largura: 7, tipo: "numero" }, { titulo: "Previsão informada", largura: 12, tipo: "data" }, { titulo: "Observação", largura: 40 }, { titulo: "Tipo de peça", largura: 14 }],
      linhas: cob,
    },
  ]);
}
