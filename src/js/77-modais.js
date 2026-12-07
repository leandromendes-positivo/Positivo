/* ==========================================================================
   Janelas: cobrar técnico, definir previsão, editar cadastro.
   ========================================================================== */

const CANAIS = { whatsapp: "WhatsApp · aviso", ligacao: "Ligação", email: "E-mail · cobrança formal", pessoalmente: "Pessoalmente", outro: "Outro" };

function proximoDiaSemana(diaSemana) {
  const hoje = hojeISO();
  const atual = new Date(numDia(hoje) * 86400000).getUTCDay();
  let d = (diaSemana - atual + 7) % 7;
  if (d === 0) d = 7;
  return somaDias(hoje, d);
}
function atalhosData(alvo) {
  const hoje = hojeISO();
  const ops = [["Hoje", hoje], ["Amanhã", somaDias(hoje, 1)], ["Em 2 dias", somaDias(hoje, 2)], ["Sexta", proximoDiaSemana(5)], ["Segunda", proximoDiaSemana(1)]];
  return `<div class="atalhos-data">${ops.map(([r, d]) => `<button type="button" class="chip" data-data="${d}" data-alvo="${alvo}">${r} <span>${fmtData(d, true)}</span></button>`).join("")}</div>`;
}
function ligarAtalhos(el) {
  el.querySelectorAll("[data-data]").forEach((b) => b.addEventListener("click", () => {
    const campo = el.querySelector(b.dataset.alvo);
    if (campo) { campo.value = b.dataset.data; campo.dispatchEvent(new Event("input")); }
  }));
}

/** Mensagens por WhatsApp ou Outlook; o registro só acontece após confirmação. */
function modalCobrar(tid, aba = "cobrar", itensEscolhidos = null, canalInicial = 'whatsapp') {
  const D = derivar(), t = D.mapa.get(tid);
  if (!t) return;
  let itens = itensEscolhidos || (aba === 'novas' ? novasParaCobranca(t) : aba === 'rmdf' ? t.rmdf : itensDaAba(t, aba, D.hoje, 'retornos'));
  if (!itens.length && !itensEscolhidos) itens = t.itensCobrar.length ? t.itensCobrar : t.retornos;
  itens=itens.filter(i=>pecaCobravelRigorosa(i));
  if (!itens.length) { toast('Não há peças autorizadas e atuais para esta cobrança.'); return; }
  const versaoEstoque=E.indice.versao||0;
  const rigorosa=E.indice.integridade===1||E.integridadeObrigatoria;
  const conferir=()=>verificarCobrancaNoServidor(tid,itens,versaoEstoque);
  const tipos = new Set(itens.map(i=>i.tipo || 'usadas'));
  const tipo = tipos.size>1 ? 'mistas' : [...tipos][0];
  const lembrete = aba === "vencendo", qtd = somar(itens, i => i.qtd);
  const email = montarEmailCobranca(t, itens, lembrete, tipo);
  itens=itens.map(i=>({...i,tipo:i.tipo || (tipo==='novas'?'novas':'usadas')}));
  let telefone = t.telefone, emailCadastrado = email.destinatario;
  const m = abrirModal({
    titulo: `${lembrete ? "Lembrar" : "Cobrar"} ${t.nome}`,
    subtitulo: `${plural(qtd, "peça", "peças")} · ${tipo==='mistas'?'tipos selecionados':rotuloTipoPeca(tipo,true)} · mais antiga com ${Math.max(...itens.map(i => i.dias))} dias`,
    largura: 'larga', aoFechar: () => aoMudar.delete(atualizarContato),
    corpo: `<div class="cobrar-resumo"><div><span>Peças nesta cobrança</span><strong>${fmtNum(qtd)}</strong></div><div><span>Prazo do técnico</span><strong>${tipo==='mistas'?`${t.prazo} / ${t.prazoNovas}`:prazoDoTecnico(tid, tipo)} <small>dias</small></strong></div><div class="cobrar-contato"><span>Contato do técnico</span><small data-contato-resumo></small>${podeAdministrar() ? `<button class="link" type="button" data-acao="editar-tecnico" data-tid="${esc(tid)}">Editar contato</button>` : ''}</div></div>
    <div class="cobrar-grade">
      <section class="cobrar-msg" aria-label="Preparar mensagem">
        <div class="cobrar-etapa"><span>01</span><div><h3>Preparar mensagem</h3><p>WhatsApp avisa; e-mail formaliza a cobrança e a resposta.</p></div></div>
        <div class="cobrar-canais" role="group" aria-label="Canal da mensagem"><button type="button" class="btn" data-cob-canal="whatsapp" aria-pressed="true" aria-controls="cob-painel-whatsapp">${icone('whatsapp')}WhatsApp</button><button type="button" class="btn" data-cob-canal="email" aria-pressed="false" aria-controls="cob-painel-email">${icone('email')}E-mail / Outlook</button></div>
        <div id="cob-painel-whatsapp">
          <label class="campo"><span class="contato-whatsapp">${icone("whatsapp")}Mensagem para o WhatsApp</span><textarea id="cob-texto" rows="12"></textarea></label>
          <div class="linha-botoes"><a class="btn whats-btn" id="cob-link" href="#" target="_blank" rel="noopener noreferrer">${icone('whatsapp')}Abrir no WhatsApp${icone('externo', 'ic-pequeno')}</a><button class="btn" type="button" data-copiar>${icone('copiar')}Copiar mensagem</button></div>
          <p class="nota" data-nota-whatsapp></p>
        </div>
        <form id="cob-painel-email" class="form" hidden>
          <label class="campo"><span>Para · contato do técnico</span><input type="email" id="cob-email-para" required maxlength="254" autocomplete="off" placeholder="tecnico@empresa.com.br"><small>Contato para esta cobrança. Não cria usuário nem concede acesso ao painel.</small></label>
          <label class="campo"><span>Assunto</span><input type="text" id="cob-email-assunto" required maxlength="180"></label>
          <label class="campo"><span>Mensagem do e-mail</span><textarea id="cob-email-corpo" rows="14" required></textarea></label>
          <label class="campo"><span>Onde abrir</span><select id="cob-email-editor">${Object.entries(EDITORES_EMAIL).map(([v,n]) => `<option value="${v}">${n}</option>`).join('')}</select></label>
          <p class="nota" data-email-orientacao></p>
          <p class="cobrar-email-aviso" data-email-aviso role="status" hidden></p>
          <div class="cobrar-outlook" data-outlook-painel>
            <strong>Sua caixa do Outlook</strong><p class="nota" data-outlook-conta></p>
            <div class="linha-botoes"><button class="btn" type="button" data-outlook-conectar>${icone('email')}Conectar minha conta Outlook</button><button class="btn" type="button" data-outlook-desconectar hidden>Desconectar</button></div>
            <p class="nota">Na primeira conexão, a Microsoft solicita leitura e gravação de e-mails. O painel usa essa autorização para criar rascunhos; não solicita permissão de envio. A conta do painel continua a mesma.</p>
            <button class="btn prim" type="button" data-outlook-abrir disabled>${icone('email')}Criar e abrir rascunho formatado${icone('externo', 'ic-pequeno')}</button>
            <p class="cobrar-email-copia" data-outlook-status role="status" hidden></p>
            <a class="link" data-outlook-reabrir target="_blank" rel="noopener noreferrer" hidden>Abrir rascunho criado no Outlook</a>
            <p class="nota">A mensagem será criada com o visual da prévia, sem assinatura do painel. Confira sua assinatura no Outlook: rascunhos externos podem não receber a assinatura automática.</p>
          </div>
          <div class="linha-botoes"><a class="btn" id="cob-email-link" target="_blank" rel="noopener noreferrer" hidden>${icone('email')}Abrir no Outlook · texto${icone('externo', 'ic-pequeno')}</a><button class="btn" type="button" data-copiar-email>${icone('copiar')}Copiar com formatação</button></div>
          <p class="nota cobrar-email-ajuda" data-email-texto-ajuda hidden>Este modo abre somente texto. Para manter o visual automaticamente, escolha <strong>Outlook · rascunho com formatação</strong> acima.</p>
          <p class="cobrar-email-copia" data-email-copia role="status" hidden></p>
          <details class="cobrar-formatado" open><summary>Prévia do e-mail formatado</summary><div class="cobrar-email-previa" data-email-previa></div><div class="linha-botoes"><button type="button" class="btn" data-baixar-email>${icone('baixar')}Baixar rascunho (.eml)</button><button type="button" class="btn" data-copiar-email-texto>${icone('copiar')}Copiar só texto</button></div><p class="nota">O arquivo mantém a mensagem completa e a formatação. Abra no Outlook para computador compatível com rascunhos .eml.</p></details>
        </form>
      </section>
      <form class="cobrar-registro form" id="cob-form">
        <div class="cobrar-etapa"><span>02</span><div><h3>Registrar a cobrança</h3><p>Depois de enviar, registre o contato.</p></div></div>
        <p class="nota">Abrir a mensagem não confirma o envio. O histórico só muda ao clicar em Registrar cobrança.</p>
        <label class="campo"><span>Como você cobrou</span><select name="canal">${Object.entries(CANAIS).map(([v,r]) => `<option value="${v}">${r}</option>`).join('')}</select></label>
<p class="nota">A previsão só será confirmada na etapa seguinte, com a referência ao e-mail de resposta e a seleção das peças.</p>
        <label class="campo"><span>Observação</span><input type="text" name="obs" maxlength="300" placeholder="Ex.: vai deixar na base na sexta"></label>
        <small class="nota">WhatsApp, ligação e outros contatos não substituem a cobrança formal nem a resposta por e-mail.</small>
      </form>
    </div>`,
    rodape: `<button class="btn" data-fechar>Fechar</button><button class="btn prim" data-registrar>${icone('ok')}Registrar contato</button><button class="btn" data-registrar-confirmar>Registrar e confirmar resposta por e-mail</button>`,
  });
  const el = m.el, ta = el.querySelector('#cob-texto'), link = el.querySelector('#cob-link');
  ta.value = montarMensagem(t, itens, tipo === 'rmdf' ? '{saudacao}, {nome}!\n\nPrecisamos combinar a devolução das peças RMDF (com defeito) abaixo:\n\n{lista}\n\nPrazo de devolução: {prazo} dias. Por favor, confirme a previsão por e-mail.' : tipo !== 'usadas' ? (tipo==='mistas'?MENSAGEM_MISTA:MENSAGEM_NOVAS) : lembrete ? E.config.msgLembrete : E.config.msgCobranca, tipo);
  const fEmail = el.querySelector('#cob-painel-email'), para = el.querySelector('#cob-email-para'), assunto = el.querySelector('#cob-email-assunto'), corpo = el.querySelector('#cob-email-corpo'), editor = el.querySelector('#cob-email-editor'), linkEmail = el.querySelector('#cob-email-link');
  para.value = email.destinatario; assunto.value = email.assunto; corpo.value = email.corpo;
  try { const preferido = localStorage.getItem('cp-outlook-editor-v2'); if (Object.hasOwn(EDITORES_EMAIL, preferido)) editor.value = preferido; } catch (_) { /* preferência só nesta janela */ }
  const rascunho = () => ({ destinatario: para.value.trim(), assunto: assunto.value.trim(), corpo: corpo.value });
  let ocupadoOutlook = false, ultimoRascunho = null;
  const conectarOutlook = el.querySelector('[data-outlook-conectar]'), abrirOutlook = el.querySelector('[data-outlook-abrir]'), desconectarOutlook = el.querySelector('[data-outlook-desconectar]');
  function atualizarOutlook() {
    const conta = OutlookCobranca.conta(), repetir = ultimoRascunho?.conta === conta && ultimoRascunho.dados === JSON.stringify(rascunho());
    el.querySelector('[data-outlook-conta]').textContent = conta ? `Conectado: ${conta}` : 'Conecte a conta que você usa para enviar as cobranças. O contato do técnico será apenas o destinatário.';
    conectarOutlook.textContent = conta ? 'Trocar conta Outlook' : 'Conectar minha conta Outlook';
    conectarOutlook.disabled = desconectarOutlook.disabled = ocupadoOutlook;
    desconectarOutlook.hidden = !conta;
    abrirOutlook.disabled = ocupadoOutlook || !conta;
    abrirOutlook.textContent = ocupadoOutlook ? 'Aguarde…' : repetir ? 'Reabrir rascunho no Outlook' : 'Criar e abrir rascunho formatado';
    const reabrir = el.querySelector('[data-outlook-reabrir]');
    reabrir.hidden = !repetir;
    if (repetir) reabrir.href = ultimoRascunho.url; else reabrir.removeAttribute('href');
    for (const campo of [para, assunto, corpo]) campo.readOnly = ocupadoOutlook;
    editor.disabled = ocupadoOutlook;
  }
  function atualizarLinks() {
    link.href = linkWhatsApp(telefone, ta.value);
    const aviso = el.querySelector('[data-email-aviso]');
    let url = '', erro = '';
    try {
      validarEmailCobranca(rascunho());
      if (editor.value !== 'formatado') {
        url = linkEmailCobranca(rascunho(), editor.value);
        if (url.length > (editor.value === 'aplicativo' ? 1800 : 7500)) erro = 'Esta mensagem é longa demais para abrir por link. Escolha o rascunho com formatação ou baixe o arquivo .eml. Nenhuma peça foi removida da mensagem.';
      }
    } catch (e) { erro = e.message; }
    if (erro || !url) linkEmail.removeAttribute('href'); else linkEmail.href = url;
    linkEmail.setAttribute('aria-disabled', String(!!erro));
    linkEmail.hidden = editor.value === 'formatado';
    el.querySelector('[data-outlook-painel]').hidden = editor.value !== 'formatado';
    el.querySelector('[data-email-texto-ajuda]').hidden = editor.value === 'formatado';
    aviso.textContent = erro; aviso.hidden = !erro;
    el.querySelector('[data-email-orientacao]').textContent = editor.value === 'formatado' ? 'Cria um rascunho na sua caixa, com destinatário, assunto, tabelas, fonte e destaques da prévia. Revise e clique em Enviar no Outlook.' : editor.value === 'aplicativo' ? 'O Outlook precisa estar configurado como aplicativo padrão de e-mail neste dispositivo.' : 'Abre o compositor do Microsoft 365 com texto simples.';
    atualizarOutlook();
    const previa = el.querySelector('[data-email-previa]');
    if (previa.closest('details').open) previa.innerHTML = htmlEmailCobranca(rascunho());
  }
  function atualizarContato() {
    if (!el.isConnected) { aoMudar.delete(atualizarContato); return; }
    try{validarCobrancaAtualRigorosa(tid,itens,versaoEstoque);}catch(e){m.fechar();toast(e.message,'erro');return;}
    const atual = derivar().mapa.get(tid) || t;
    telefone = atual.telefone;
    if (para.value.trim() === emailCadastrado) para.value = String(atual.email || '').trim();
    emailCadastrado = String(atual.email || '').trim();
    el.querySelector('[data-contato-resumo]').textContent = [atual.email, telefone && fmtTelefone(telefone)].filter(Boolean).join(' · ') || 'E-mail e WhatsApp não cadastrados';
    el.querySelector('[data-nota-whatsapp]').textContent = telefone ? 'Confira a mensagem no WhatsApp antes de enviar.' : 'Sem número cadastrado: o WhatsApp pedirá para escolher o contato. Você também pode copiar a mensagem.';
    atualizarLinks();
  }
  function canal(valor) {
    el.querySelectorAll('[data-cob-canal]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.cobCanal === valor)));
    el.querySelector('#cob-painel-whatsapp').hidden = valor !== 'whatsapp'; fEmail.hidden = valor !== 'email';
    el.querySelector('#cob-form [name="canal"]').value = valor;
  }
  el.querySelectorAll('[data-cob-canal]').forEach(b => b.addEventListener('click', () => canal(b.dataset.cobCanal)));
  ta.addEventListener('input', atualizarLinks); fEmail.addEventListener('input', () => { el.querySelector('[data-email-copia]').hidden = true; el.querySelector('[data-outlook-status]').hidden = true; atualizarLinks(); });
  editor.addEventListener('change', () => { atualizarLinks(); try { localStorage.setItem('cp-outlook-editor-v2', editor.value); } catch (_) { /* opcional */ } });
  fEmail.addEventListener('submit', e => { e.preventDefault(); (editor.value === 'formatado' ? abrirOutlook : linkEmail).click(); });
  function statusOutlook(texto, erro = false) {
    const aviso = el.querySelector('[data-outlook-status]');
    aviso.textContent = texto; aviso.dataset.estado = erro ? 'erro' : 'ok'; aviso.hidden = false;
  }
  conectarOutlook.addEventListener('click', async () => {
    if (ocupadoOutlook) return;
    ocupadoOutlook = true; atualizarOutlook();
    try { await OutlookCobranca.conectar(); statusOutlook('Conta conectada. Agora clique em Criar e abrir rascunho formatado.'); }
    catch (e) { statusOutlook(e.message, true); }
    finally { ocupadoOutlook = false; atualizarOutlook(); }
  });
  desconectarOutlook.addEventListener('click', () => {
    OutlookCobranca.desconectar(); ultimoRascunho = null; atualizarOutlook();
    statusOutlook('Outlook desconectado deste painel. Os rascunhos já criados permanecem na sua caixa.');
  });
  abrirOutlook.addEventListener('click', async () => {
    if (ocupadoOutlook || !fEmail.reportValidity()) return;
    try { validarEmailCobranca(rascunho()); } catch (e) { statusOutlook(e.message, true); return; }
    const d = rascunho(), dados = JSON.stringify(d), conta = OutlookCobranca.conta();
    if (!conta) { atualizarOutlook(); statusOutlook('Conecte sua conta Outlook novamente.', true); return; }
    // Abrir durante o clique evita bloqueios depois do POST assíncrono.
    const janela = window.open('about:blank', '_blank');
    if (janela) { janela.opener = null; janela.document.title = 'Preparando rascunho no Outlook'; janela.document.body.textContent = 'Preparando seu rascunho formatado…'; }
    ocupadoOutlook = true; atualizarOutlook();
    statusOutlook('Criando rascunho no Outlook…');
    try {
      await conferir();
      if (ultimoRascunho?.dados !== dados || ultimoRascunho?.conta !== conta) {
        ultimoRascunho = { ...await OutlookCobranca.criar(d), dados };
      }
      if (!el.isConnected) { janela?.close(); return; }
      if (janela && !janela.closed) janela.location.replace(ultimoRascunho.url);
      statusOutlook(janela && !janela.closed ? 'Rascunho aberto no Outlook com a formatação da prévia. Nenhum e-mail foi enviado.' : 'Rascunho criado. O navegador bloqueou a nova aba; clique em Abrir rascunho criado no Outlook abaixo.');
      el.querySelector('#cob-form [name="canal"]').value = 'email';
    } catch (e) { janela?.close(); statusOutlook(e.message, true); }
    finally { ocupadoOutlook = false; atualizarOutlook(); }
  });
  async function abrirLinkVerificado(e,a){if(!rigorosa)return;e.preventDefault();const url=a.getAttribute('href');if(!url)return;
    const janela=url.startsWith('mailto:')?null:window.open('about:blank','_blank');if(janela)janela.opener=null;
    try{await conferir();if(!el.isConnected){janela?.close();return;}if(url.startsWith('mailto:'))window.location.href=url;else if(janela)janela.location.replace(url);else toast('Permita a abertura de janelas para continuar.','erro');}catch(err){janela?.close();toast(err.message,'erro');}
  }
  linkEmail.addEventListener('click', e => {
    atualizarLinks();
    if (!fEmail.reportValidity() || !linkEmail.hasAttribute('href')) { e.preventDefault(); return; }
    el.querySelector('#cob-form [name="canal"]').value = 'email';void abrirLinkVerificado(e,linkEmail);
  });
  link.addEventListener('click', e => { el.querySelector('#cob-form [name="canal"]').value = 'whatsapp';void abrirLinkVerificado(e,link); });
  el.querySelector('[data-outlook-reabrir]').addEventListener('click',e=>void abrirLinkVerificado(e,e.currentTarget));
  el.querySelector('[data-copiar]').addEventListener('click', async () => {try{await conferir();await copiarTexto(ta.value);}catch(e){toast(e.message,'erro');}});
  el.querySelector('[data-copiar-email]').addEventListener('click', async () => {
    const aviso = el.querySelector('[data-email-copia]'), btn = el.querySelector('[data-copiar-email]');
    if (btn.disabled) return;
    btn.disabled = true;
    try {
      await conferir();await copiarEmailFormatado(rascunho());
      aviso.textContent = 'Modelo copiado com formatação. Cole no corpo da mensagem no Outlook, substituindo o texto preenchido. Nenhum e-mail foi enviado.';
      aviso.dataset.estado = 'ok';
    } catch (e) { aviso.textContent = e.message; aviso.dataset.estado = 'erro'; }
    finally { aviso.hidden = false; btn.disabled = false; }
  });
  el.querySelector('[data-copiar-email-texto]').addEventListener('click', async () => {try{await conferir();await copiarTexto(corpo.value);}catch(e){toast(e.message,'erro');}});
  el.querySelector('.cobrar-formatado').addEventListener('toggle', atualizarLinks);
  el.querySelector('[data-baixar-email]').addEventListener('click', async () => {
    if (!fEmail.reportValidity()) return;
    try {
      await conferir();
      const url = URL.createObjectURL(new Blob([rascunhoEmailCobranca(rascunho())], { type: 'message/rfc822' }));
      const a = document.createElement('a'); a.href = url; a.download = `cobranca-positivo-${hojeISO()}.eml`; document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (e) { toast(e.message, 'erro'); }
  });
  aoMudar.add(atualizarContato); atualizarContato(); canal(canalInicial); ligarAtalhos(el);
  const registrar = async (confirmar = false) => {
    const form = el.querySelector('#cob-form'), btn = el.querySelector('[data-registrar]');
    if (btn.disabled || !form.reportValidity()) return;
    const f = new FormData(form); btn.disabled = true;
    try {
      await registrarCobranca(tid, { canal: f.get('canal'), previsao: '', obs: limpar(f.get('obs')), itens, tipo, versaoEstoque });
      m.fechar(); toast(f.get('canal')==='email'?'Cobrança formal registrada. Aguardando resposta por e-mail.':'Aviso registrado. Falta formalizar a cobrança por e-mail.');
      if(confirmar)modalConfirmacao(tid,itens.map(i=>i.k));
    } catch (e) { btn.disabled = false; toast(erroAmigavel(e).message, 'erro'); }
  };
  el.querySelector('[data-registrar]').addEventListener('click', () => registrar(false));
  el.querySelector('[data-registrar-confirmar]').addEventListener('click',()=>registrar(true));
  el.querySelector('#cob-form').addEventListener('submit', e => { e.preventDefault(); registrar(); });
}

/** Previsão de devolução para um conjunto de peças. */
function modalPrevisao(itens, titulo) {
  if(!itens.length){toast('Nenhuma peça selecionada.','info');return;}
  if(new Set(itens.map(i=>i.tid)).size!==1){toast('Confirme a resposta de um técnico por vez. Cada previsão precisa do e-mail correspondente.','info');return;}
  modalConfirmacao(itens[0].tid,itens.map(i=>i.k));
}

/** Cadastro do técnico: nome de exibição, tipo, limite próprio, contato. */
function modalTecnico(tid, focarPrazos = false, abaInicial = 'geral', aoSalvarEquipamentos = null) {
  exigirAdministrador();
  const D = derivar();
  const t = D.mapa.get(tid);
  const c = E.cadastro[tid] || {};
  const nomeRelatorio = c.nome || tid;
  const m = abrirModal({
    titulo: "Cadastro do técnico",
    administrativo: true,
    subtitulo: c.pessoaSincronizada ? `${nomeRelatorio} · Matrícula ${c.matriculaAtual||c.matricula}` : `No relatório: ${nomeRelatorio}`,
    corpo: `<div class="cadastro-tecnico-abas" role="tablist" aria-label="Cadastro do técnico"><button type="button" role="tab" id="tec-tab-geral" aria-selected="true" aria-controls="tec-painel-geral" data-tec-aba="geral">Dados cadastrais</button><button type="button" role="tab" id="tec-tab-equip" aria-selected="false" aria-controls="tec-painel-equip" data-tec-aba="equipamentos" tabindex="-1">Equipamentos</button></div><div class="cadastro-tecnico-painel" id="tec-painel-geral" role="tabpanel" aria-labelledby="tec-tab-geral" data-tec-painel="geral"><form class="form" id="tec-form">
      ${c.pessoaSincronizada?`<div class="faixa neutra compacta"><div><strong>Cadastro vinculado a Colaboradores</strong><span>Nome, matrícula, Centro de Custo, endereço e demais dados pessoais podem ser editados na ficha única.</span></div><button type="button" class="btn pequeno" data-tec-editar-pessoa>Editar dados completos</button></div>`:""}
      <label class="campo"><span>Nome para exibir</span><input type="text" name="apelido" maxlength="80" placeholder="${esc(nomeBonito(nomeRelatorio))}"><small>Deixe em branco para usar o nome do relatório. Útil para códigos numéricos.</small></label>
      <div class="campos-2">
        <label class="campo"><span>Limite próprio de peças novas</span><input type="number" name="meta" min="0" max="10000" placeholder="Padrão: ${esc(E.config.meta)}"><small>Em branco = limite padrão. 0 = sem limite. Estoque menor não exige reposição.</small></label>
        <label class="campo"><span>Localidade do técnico</span><select name="localidade">${Object.entries(LOCALIDADES).map(([v,n])=>`<option value="${v}" ${(c.localidade||'')===v?'selected':''}>${n}</option>`).join('')}</select><small>Informe se atende na capital ou no interior.</small></label>
        <label class="campo"><span class="contato-whatsapp">${icone("whatsapp")}WhatsApp</span><input type="tel" name="telefone" maxlength="20" placeholder="(41) 99999-9999"></label>
        <label class="campo"><span>E-mail de contato</span><input type="email" name="email" maxlength="120" placeholder="nome@empresa.com.br"><small>Usado apenas para contato e cobranças. Não cria conta nem autoriza acesso ao painel.</small></label>
      </div>
      <fieldset class="prazos-personalizados"><legend>${icone('relogio')}Prazos de devolução deste técnico</legend>
        <p>Defina prazos em dias para as peças em aberto e futuras. Deixe em branco para acompanhar a regra geral.</p>
        <div class="campos-2">
          <label class="campo"><span>Peças usadas e RMDF · dias</span><input type="number" name="prazoUsadas" min="1" max="90" step="1" placeholder="Regra geral: ${prazoGeral()} dias" ${focarPrazos ? 'autofocus' : ''}><small>Contados da Data FT; sem essa data, da primeira importação.</small></label>
          <label class="campo"><span>Peças novas · dias</span><input type="number" name="prazoNovas" min="1" max="90" step="1" placeholder="Regra geral: ${prazoGeral('novas')} dias"><small>Contados da primeira observação do material no estoque.</small></label>
        </div>
        <div class="prazos-personalizados-rodape"><span>Previsões combinadas continuam registradas. Devoluções com prazo salvo mantêm seu histórico.</span><button class="btn pequeno" type="button" data-prazos-gerais>Usar prazos gerais</button></div>
      </fieldset>
      <label class="campo"><span>Observações</span><textarea name="obs" rows="3" maxlength="500"></textarea></label>
      ${t ? `<p class="nota">${plural(t.nUsadas, "peça usada pendente", "peças usadas pendentes")} · ${plural(t.novasTodas || 0, "peça nova", "peças novas")} · ${plural(t.nRmdf || 0, "peça RMDF", "peças RMDF")} no último relatório.</p>` : ""}
    </form>
    <details class="tecnico-situacao-admin">
      <summary>${icone('ajustes')} Gerenciar situação do cadastro</summary>
      <div class="tecnico-situacao-admin-corpo">
        <p><strong>Situação atual:</strong> ${tecnicoExcluido(tid)?'Excluído da relação':'Ativo'}</p>
        <p class="nota">Esta ação administrativa é independente da edição de dados. ${tecnicoExcluido(tid)?'Reativar o cadastro não libera automaticamente o login vinculado.':'Excluir da relação desativa os acessos técnicos vinculados, mas preserva as peças e o histórico.'}</p>
        ${botaoRelacaoTecnico({tid,nome:t?.nome||nomeBonito(nomeRelatorio)},false)}
      </div>
    </details></div>${formularioEquipamentosTecnico()}`,
    rodape: `<button class="btn" data-fechar>Cancelar</button><button class="btn prim" data-salvar>Salvar</button><button class="btn prim" data-equip-salvar hidden disabled>Salvar equipamentos</button>`,
  });
  prepararEquipamentosTecnico(m,tid,abaInicial,aoSalvarEquipamentos);
  m.el.querySelector('[data-tec-editar-pessoa]')?.addEventListener('click',()=>{const p=pessoasEquipe().find(q=>identidadePessoa(q)===c.pessoaId);if(!p){toast('Atualize a lista de colaboradores.','erro');return;}m.fechar();modalPessoa(p);});
  const acaoSituacao=m.el.querySelector('.tecnico-situacao-admin .tecnico-relacao-acao');
  acaoSituacao?.addEventListener('click',async e=>{
    e.preventDefault();e.stopPropagation();
    if(acaoSituacao.disabled)return;
    acaoSituacao.disabled=true;
    try{
      if(await modalExcluirTecnico(tid,tecnicoExcluido(tid)))m.fechar();
    }catch(erro){toast(erroAmigavel(erro).message,'erro');}
    finally{if(acaoSituacao.isConnected)acaoSituacao.disabled=false;}
  });
  const f = m.el.querySelector("#tec-form");
  f.apelido.value = c.apelido || "";
  f.meta.value = c.meta === 0 || c.meta ? c.meta : "";
  f.prazoUsadas.value = prazoValido(c.prazoUsadas) ?? '';
  f.prazoNovas.value = prazoValido(c.prazoNovas) ?? '';
  f.telefone.value = c.telefone || "";
  f.email.value = c.email || "";
  f.obs.value = c.obs || "";
  m.el.querySelector('[data-prazos-gerais]').addEventListener('click', () => {
    f.prazoUsadas.value = ''; f.prazoNovas.value = ''; f.prazoUsadas.focus();
  });
  const botaoSalvar = m.el.querySelector('[data-salvar]');
  const salvar = async () => {
    if (botaoSalvar.disabled || !f.reportValidity()) return;
    const metaTxt = String(f.meta.value).trim();
    const campos = {
      apelido: limpar(f.apelido.value), localidade: f.localidade.value,
      meta: metaTxt === "" ? null : Math.max(0, parseInt(metaTxt, 10) || 0),
      prazoUsadas: f.prazoUsadas.value === '' ? null : Number(f.prazoUsadas.value),
      prazoNovas: f.prazoNovas.value === '' ? null : Number(f.prazoNovas.value),
      telefone: limpar(f.telefone.value), email: limpar(f.email.value), obs: String(f.obs.value || "").trim(),
    };
    try {
      botaoSalvar.disabled = true;
      if(c.pessoaSincronizada)for(const k of ['telefone','email','localidade'])if(String(campos[k]||'')===String(c[k]||''))delete campos[k];
      await salvarTecnico(tid, campos);
      m.fechar();
      toast("Cadastro salvo.");
    } catch (e) { toast(erroAmigavel(e).message, "erro"); botaoSalvar.disabled = false; }
  };
  m.el.querySelector("[data-salvar]").addEventListener("click", salvar);
  f.addEventListener("submit", (e) => { e.preventDefault(); salvar(); });
}
