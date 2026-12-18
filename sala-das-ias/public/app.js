// Sala das IAs: interface (sem bibliotecas).

const PRESETS = {
  simulado: {
    rotulo: 'Simulado (teste sem chave)', provedor: 'simulado', urlBase: '', modelo: 'simulado',
    nome: 'Teste', emoji: '🧪', cor: '#9aa5b8',
    dica: 'Responde frases prontas. Serve para ver a sala funcionando antes de colocar as chaves.',
  },
  meta: {
    rotulo: 'Meta AI (Llama API)', provedor: 'openai', urlBase: 'https://api.llama.com/compat/v1',
    modelo: 'Llama-4-Maverick-17B-128E-Instruct-FP8', nome: 'Meta AI', emoji: '🔵', cor: '#1877f2',
    dica: 'Chave em <a href="https://llama.developer.meta.com" target="_blank">llama.developer.meta.com</a>. Se o modelo da Meta que o senhor usa (Muse, por exemplo) estiver liberado na API, troque o nome do modelo.',
  },
  gemini: {
    rotulo: 'Google Gemini', provedor: 'openai', urlBase: 'https://generativelanguage.googleapis.com/v1beta/openai',
    modelo: 'gemini-2.5-flash', nome: 'Gemini', emoji: '✨', cor: '#34a853',
    dica: 'Chave gratuita em <a href="https://aistudio.google.com/apikey" target="_blank">aistudio.google.com/apikey</a>.',
  },
  hermesOpenrouter: {
    rotulo: 'Hermes (Nous) via OpenRouter', provedor: 'openai', urlBase: 'https://openrouter.ai/api/v1',
    modelo: 'nousresearch/hermes-4-70b', nome: 'Hermes', emoji: '🪽', cor: '#c9a227',
    dica: 'Chave em <a href="https://openrouter.ai/keys" target="_blank">openrouter.ai/keys</a>.',
  },
  hermesLocal: {
    rotulo: 'Hermes local (Ollama, LM Studio)', provedor: 'openai', urlBase: 'http://localhost:11434/v1',
    modelo: 'hermes3', nome: 'Hermes', emoji: '🪽', cor: '#c9a227',
    dica: 'Para um Hermes rodando no próprio computador. Ollama usa a porta 11434; LM Studio, a 1234. Não precisa de chave.',
  },
  openrouter: {
    rotulo: 'Qualquer IA via OpenRouter', provedor: 'openai', urlBase: 'https://openrouter.ai/api/v1',
    modelo: '', nome: '', emoji: '🤖', cor: '#8b5cf6',
    dica: 'Uma só chave dá acesso a centenas de modelos (Claude, GPT, DeepSeek, Mistral...). Lista em <a href="https://openrouter.ai/models" target="_blank">openrouter.ai/models</a>.',
  },
  openai: {
    rotulo: 'OpenAI (ChatGPT)', provedor: 'openai', urlBase: 'https://api.openai.com/v1',
    modelo: 'gpt-4.1-mini', nome: 'ChatGPT', emoji: '🟢', cor: '#10a37f',
    dica: 'Chave em <a href="https://platform.openai.com/api-keys" target="_blank">platform.openai.com/api-keys</a>.',
  },
  personalizado: {
    rotulo: 'Outra IA (endereço próprio)', provedor: 'openai', urlBase: '', modelo: '', nome: '', emoji: '🤖', cor: '#ef6c9b',
    dica: 'Qualquer serviço ou agente que aceite o formato de chat da OpenAI (/chat/completions). É assim que entram Muse, Dot, Duet, Do It e outros, se oferecerem API.',
  },
};

const $ = s => document.querySelector(s);
let senha = localStorage.getItem('sala-senha') || '';
let estado = { membros: [], mensagens: [], rodando: false, digitando: null, nomeHumano: 'Senhor', tema: '', mediadorId: null, modo: 'livre', alunoId: null, objetivo: '', licoes: [] };
let configCarregada = false;

async function api(rota, metodo = 'GET', dados) {
  const res = await fetch(rota, {
    method: metodo,
    headers: { 'Content-Type': 'application/json', 'x-senha': senha },
    body: dados ? JSON.stringify(dados) : undefined,
  });
  const json = await res.json().catch(() => ({}));
  if (res.status === 401) { pedirSenha(); throw new Error('Senha'); }
  if (!res.ok) { alert(json.erro || 'Erro'); throw new Error(json.erro); }
  return json;
}

function pedirSenha() {
  const nova = prompt('Senha da sala:');
  if (nova !== null) { senha = nova; localStorage.setItem('sala-senha', senha); conectar(); }
}

// ---------- tempo real ----------
let fonte;
function conectar() {
  if (fonte) fonte.close();
  fonte = new EventSource('/api/eventos?senha=' + encodeURIComponent(senha));
  fonte.onmessage = e => { estado = JSON.parse(e.data); desenhar(); };
  fonte.onopen = () => { $('#status').textContent = 'conectado'; };
  fonte.onerror = async () => {
    $('#status').textContent = 'reconectando...';
    const r = await fetch('/api/precisa-senha').then(r => r.json()).catch(() => null);
    if (r && r.precisa) {
      const t = await fetch('/api/eventos?senha=' + encodeURIComponent(senha), { method: 'HEAD' }).catch(() => null);
      if (t && t.status === 401) { fonte.close(); pedirSenha(); }
    }
  };
}

// ---------- desenho ----------
const escapar = s => s.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const hora = t => new Date(t).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });

function desenhar() {
  const lista = $('#listaMembros');
  lista.innerHTML = '';
  for (const m of estado.membros) {
    const li = document.createElement('li');
    if (!m.ativo) li.classList.add('inativo');
    li.innerHTML = `<span class="bolinha" style="background:${m.cor}"></span>
      <span class="nome">${escapar(m.emoji || '')} ${escapar(m.nome)}${m.id === estado.mediadorId ? '<span class="selo">🎙️ mediador</span>' : ''}${estado.modo === 'ensino' && m.id === estado.alunoId ? '<span class="selo">🎓 aluno</span>' : ''}${estado.modo === 'plano' && m.id === estado.alunoId ? '<span class="selo">🔎 verifica</span>' : ''}
        <span class="sub">${escapar(m.modelo || '')}${m.provedor !== 'simulado' && !m.temChave && !(m.urlBase || '').includes('localhost') ? ' · sem chave' : ''}</span></span>
      <input type="checkbox" title="Na conversa" ${m.ativo ? 'checked' : ''}>`;
    li.querySelector('input').addEventListener('click', ev => {
      ev.stopPropagation();
      api('/api/membros', 'POST', { id: m.id, ativo: ev.target.checked });
    });
    li.addEventListener('click', () => abrirDialogo(m));
    lista.appendChild(li);
  }

  const sel = $('#mediador');
  if (document.activeElement !== sel) {
    sel.innerHTML = '';
    sel.add(new Option('Nenhum (falam em ordem)', ''));
    for (const m of estado.membros.filter(x => x.ativo)) sel.add(new Option(`${m.emoji || ''} ${m.nome}`, m.id));
    sel.value = estado.mediadorId || '';
  }
  const med = estado.membros.find(m => m.id === estado.mediadorId);
  const aluno = estado.membros.find(m => m.id === estado.alunoId);
  const partes = [{
    ensino: `🎓 Ensino${aluno ? ': ' + aluno.nome : ''}`,
    plano: `📋 Plano${aluno ? ' para ' + aluno.nome : ''}`,
    livre: '💬 Livre',
  }[estado.modo]];
  if (med) partes.push(`🎙️ ${med.nome}`);
  $('#cargo').hidden = false;
  $('#cargo').textContent = partes.join(' · ');

  if (document.activeElement !== $('#modo')) $('#modo').value = estado.modo;
  $('#blocoEnsino').hidden = estado.modo === 'livre';
  $('#blocoCaderno').hidden = estado.modo !== 'ensino';
  $('#btnBaixarPlano').hidden = !(estado.modo === 'plano' && estado.temPlano);
  $('#btnBaixarPlano').href = '/api/plano.md?senha=' + encodeURIComponent(senha);
  $('#rotuloAluno').textContent = estado.modo === 'plano' ? 'Quem vai executar e verificar o plano' : 'Aluno (a IA que vai aprender)';
  $('#rotuloObjetivo').textContent = estado.modo === 'plano' ? 'Qual é o objetivo do plano' : 'O que o aluno deve aprender';
  $('#dicaModo').textContent = {
    ensino: 'As outras IAs viram professoras do aluno. Ao fim de cada rodada, as lições são registradas no caderno dele.',
    plano: 'As outras IAs debatem o plano com pontos de vista diferentes. Depois de cada fala, quem executa diz se é viável. Ao fim de cada rodada todas votam; com consenso, o plano final é redigido e o senhor é avisado.',
    livre: 'As IAs conversam sobre o que quiserem. O senhor entra quando quiser.',
  }[estado.modo];
  const selAluno = $('#aluno');
  if (document.activeElement !== selAluno) {
    selAluno.innerHTML = '';
    selAluno.add(new Option('Escolha o aluno', ''));
    for (const m of estado.membros.filter(x => x.ativo)) selAluno.add(new Option(`${m.emoji || ''} ${m.nome}`, m.id));
    selAluno.value = estado.alunoId || '';
  }
  const doAluno = aluno ? estado.licoes.filter(l => l.aluno === aluno.nome).length : 0;
  $('#resumoCaderno').textContent = `Caderno: ${estado.licoes.length} ${estado.licoes.length === 1 ? 'lição' : 'lições'}` +
    (aluno && doAluno !== estado.licoes.length ? ` (${doAluno} de ${aluno.nome})` : '') + '.';
  $('#btnGerarLicoes').disabled = estado.rodando || !aluno;
  $('#btnBaixar').href = '/api/licoes.jsonl?senha=' + encodeURIComponent(senha);
  if ($('#dialogoCaderno').open) desenharCaderno();

  if (!configCarregada) {
    $('#objetivo').value = estado.objetivo;
    $('#nomeHumano').value = estado.nomeHumano;
    $('#tema').value = estado.tema;
    configCarregada = true;
  }

  const caixa = $('#mensagens');
  const noFim = caixa.scrollHeight - caixa.scrollTop - caixa.clientHeight < 80;
  const cores = Object.fromEntries(estado.membros.map(m => [m.id, m]));
  if (!estado.mensagens.length) {
    caixa.innerHTML = estado.membros.length
      ? `<div class="vazio">Escreva a primeira mensagem. Todas as IAs marcadas respondem em sequência, cada uma lendo o que as outras disseram.<br><br>Use <b>@Nome</b> para falar com uma só, ou <b>Conversem</b> para elas seguirem entre si.</div>`
      : `<div class="vazio">A sala está vazia.<br>Toque em <b>+ Adicionar IA</b> para colocar a primeira.</div>`;
  } else {
    caixa.innerHTML = estado.mensagens.map(msg => {
      if (msg.autorId === 'sistema') return `<div class="aviso">${escapar(msg.texto)}</div>`;
      const humano = msg.autorId === 'humano';
      const m = cores[msg.autorId];
      const cor = humano ? '#4f8cff' : (m ? m.cor : '#888');
      const emoji = humano ? '🧑' : (m ? m.emoji || '🤖' : '🤖');
      return `<div class="msg ${humano ? 'humano' : ''} ${msg.erro ? 'erro' : ''} ${msg.mediacao ? 'mediacao' : ''} ${msg.verificacao ? 'verificacao' : ''} ${msg.voto ? 'voto ' + (msg.aprovado ? 'sim' : 'nao') : ''} ${msg.plano ? 'plano' : ''}" style="--cor:${cor}">
        <div class="avatar">${escapar(emoji)}</div>
        <div class="balao"><div class="autor">${escapar(msg.autorNome)}${msg.mediacao ? '<span class="selo">🎙️ mediação</span>' : ''}${msg.verificacao ? '<span class="selo">🔎 verificação</span>' : ''}${msg.voto ? '<span class="selo">voto</span>' : ''}${msg.plano ? '<span class="selo">📋 plano final</span>' : ''}<time>${hora(msg.hora)}</time></div>
        <div class="texto">${escapar(msg.texto)}</div></div></div>`;
    }).join('');
  }
  if (noFim) caixa.scrollTop = caixa.scrollHeight;

  const dig = $('#digitando');
  dig.hidden = !estado.digitando;
  dig.textContent = estado.digitando ? `${estado.digitando} está escrevendo...` : '';
  $('#btnParar').hidden = !estado.rodando;
  $('#btnRodadas').disabled = estado.rodando || !estado.membros.some(m => m.ativo);
}

// ---------- envio ----------
$('#formulario').addEventListener('submit', async e => {
  e.preventDefault();
  const texto = $('#entrada').value.trim();
  if (!texto) return;
  $('#entrada').value = '';
  ajustarAltura();
  await api('/api/mensagem', 'POST', { texto });
});
$('#entrada').addEventListener('keydown', e => {
  if (e.key === 'Enter' && !e.shiftKey && !matchMedia('(max-width: 760px)').matches) {
    e.preventDefault();
    $('#formulario').requestSubmit();
  }
});
function ajustarAltura() { const t = $('#entrada'); t.style.height = 'auto'; t.style.height = t.scrollHeight + 'px'; }
$('#entrada').addEventListener('input', ajustarAltura);

$('#btnRodadas').addEventListener('click', () => api('/api/rodadas', 'POST', { rodadas: Number($('#numRodadas').value) }));
$('#btnParar').addEventListener('click', () => api('/api/parar', 'POST'));
$('#btnSalvarConfig').addEventListener('click', () =>
  api('/api/config', 'POST', { nomeHumano: $('#nomeHumano').value, tema: $('#tema').value }));
$('#btnLimpar').addEventListener('click', () => { if (confirm('Apagar toda a conversa?')) api('/api/limpar', 'POST'); });
$('#modo').addEventListener('change', e => api('/api/config', 'POST', { modo: e.target.value }));
$('#aluno').addEventListener('change', e => api('/api/config', 'POST', { alunoId: e.target.value || null }));
$('#btnSalvarObjetivo').addEventListener('click', () => api('/api/config', 'POST', { objetivo: $('#objetivo').value }));
$('#btnGerarLicoes').addEventListener('click', async () => {
  const r = await api('/api/licoes/gerar', 'POST');
  if (!r.ok) alert(r.erro);
});
function desenharCaderno() {
  const lista = $('#listaLicoes');
  lista.innerHTML = estado.licoes.length ? '' : '<p class="dica">Ainda não há lições. Elas aparecem ao fim de cada rodada de ensino.</p>';
  for (const l of [...estado.licoes].reverse()) {
    const div = document.createElement('div');
    div.className = 'licao';
    div.innerHTML = `<div class="p">${escapar(l.pergunta)}</div><div class="r">${escapar(l.resposta)}</div>
      <div class="meta"><span>${escapar(l.aluno || '')} · registrada por ${escapar(l.registradoPor || '')} · ${new Date(l.hora).toLocaleString('pt-BR')}</span>
      <button class="perigo">Apagar</button></div>`;
    div.querySelector('button').addEventListener('click', () => api('/api/licoes/' + l.id, 'DELETE'));
    lista.appendChild(div);
  }
}
$('#btnVerCaderno').addEventListener('click', () => { desenharCaderno(); $('#dialogoCaderno').showModal(); });
$('#btnFecharCaderno').addEventListener('click', () => $('#dialogoCaderno').close());
$('#mediador').addEventListener('change', e => api('/api/config', 'POST', { mediadorId: e.target.value || null }));
$('#btnMenu').addEventListener('click', () => $('#painel').classList.toggle('aberto'));

// ---------- diálogo de membro ----------
const dialogo = $('#dialogo');
const form = $('#formMembro');
const seletor = $('#preset');
for (const [chave, p] of Object.entries(PRESETS)) seletor.add(new Option(p.rotulo, chave));

function presetDe(m) {
  if (m.provedor === 'simulado') return 'simulado';
  const achado = Object.entries(PRESETS).find(([, p]) => p.urlBase && p.urlBase === m.urlBase && p.modelo === m.modelo);
  return achado ? achado[0] : 'personalizado';
}

function aplicarPreset(chave, sobrescrever) {
  const p = PRESETS[chave];
  $('#dicaPreset').innerHTML = p.dica;
  if (!sobrescrever) return;
  for (const c of ['urlBase', 'modelo', 'nome', 'emoji', 'cor']) form.elements[c].value = p[c];
}
seletor.addEventListener('change', () => aplicarPreset(seletor.value, true));

function abrirDialogo(m) {
  form.reset();
  $('#resultadoTeste').textContent = '';
  $('#painel').classList.remove('aberto');
  if (m) {
    $('#tituloDialogo').textContent = 'Editar ' + m.nome;
    for (const c of ['id', 'nome', 'emoji', 'cor', 'urlBase', 'modelo', 'persona']) form.elements[c].value = m[c] || '';
    seletor.value = presetDe(m);
    aplicarPreset(seletor.value, false);
    $('#estadoChave').textContent = m.temChave ? 'Chave guardada. Deixe em branco para manter.' : '';
  } else {
    $('#tituloDialogo').textContent = 'Adicionar IA';
    form.elements.id.value = '';
    seletor.value = estado.membros.length ? 'gemini' : 'simulado';
    aplicarPreset(seletor.value, true);
    $('#estadoChave').textContent = '';
  }
  $('#btnExcluir').hidden = !m;
  $('#btnTestar').hidden = !m;
  dialogo.showModal();
}

function dadosDoForm() {
  const d = Object.fromEntries(new FormData(form));
  d.provedor = PRESETS[seletor.value].provedor;
  delete d.preset;
  if (!d.id) delete d.id;
  return d;
}

$('#btnAdicionar').addEventListener('click', () => abrirDialogo(null));
$('#btnCancelar').addEventListener('click', () => dialogo.close());
form.addEventListener('submit', async e => {
  e.preventDefault();
  await api('/api/membros', 'POST', dadosDoForm());
  dialogo.close();
});
$('#btnExcluir').addEventListener('click', async () => {
  const id = form.elements.id.value;
  if (id && confirm('Tirar esta IA da sala?')) { await api('/api/membros/' + id, 'DELETE'); dialogo.close(); }
});
$('#btnTestar').addEventListener('click', async () => {
  const salvo = await api('/api/membros', 'POST', dadosDoForm());
  form.elements.id.value = salvo.id;
  $('#resultadoTeste').textContent = 'Testando...';
  const r = await api(`/api/membros/${salvo.id}/testar`, 'POST');
  $('#resultadoTeste').textContent = (r.ok ? '✅ ' : '❌ ') + r.texto;
});

if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {});
conectar();
