// Sala das IAs: servidor sem dependências (Node 18+).
// Guarda os membros e a conversa em ./dados, conversa com cada IA pelo
// formato de chat compatível com OpenAI e transmite tudo aos navegadores por SSE.

const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const PORT = Number(process.env.PORT || 3000);
const SENHA = process.env.SENHA || '';
const PASTA_DADOS = path.join(__dirname, 'dados');
const PASTA_PUBLICA = path.join(__dirname, 'public');
const ARQ_MEMBROS = path.join(PASTA_DADOS, 'membros.json');
const ARQ_CONVERSA = path.join(PASTA_DADOS, 'conversa.json');
const HISTORICO_MAX = 40;

fs.mkdirSync(PASTA_DADOS, { recursive: true });

function ler(arquivo, padrao) {
  try { return JSON.parse(fs.readFileSync(arquivo, 'utf8')); } catch { return padrao; }
}
function gravar(arquivo, dados) {
  fs.writeFileSync(arquivo, JSON.stringify(dados, null, 2));
}

let membros = ler(ARQ_MEMBROS, []);
let conversa = ler(ARQ_CONVERSA, { mensagens: [], nomeHumano: 'Senhor', tema: '' });
let rodando = false;
let pararPedido = false;
let digitando = null;
const clientes = new Set();

// ---------- utilidades ----------
const id = () => crypto.randomBytes(6).toString('hex');

function membroPublico(m) {
  const { chave, ...resto } = m;
  return { ...resto, temChave: Boolean(chave) };
}

function estado() {
  return {
    membros: membros.map(membroPublico),
    mensagens: conversa.mensagens,
    nomeHumano: conversa.nomeHumano,
    tema: conversa.tema,
    rodando,
    digitando,
  };
}

function transmitir() {
  const dados = `data: ${JSON.stringify(estado())}\n\n`;
  for (const res of clientes) res.write(dados);
}

function salvarConversa() { gravar(ARQ_CONVERSA, conversa); }
function salvarMembros() { gravar(ARQ_MEMBROS, membros); }

function adicionarMensagem(autorId, autorNome, texto, extra = {}) {
  const msg = { id: id(), autorId, autorNome, texto, hora: Date.now(), ...extra };
  conversa.mensagens.push(msg);
  salvarConversa();
  transmitir();
  return msg;
}

// ---------- conversa com as IAs ----------
function montarMensagens(membro) {
  const ativos = membros.filter(m => m.ativo);
  const participantes = [conversa.nomeHumano + ' (humano, dono da sala)', ...ativos.map(m => m.nome)];
  const sistema = [
    `Você é ${membro.nome}, participando de uma conversa em grupo numa sala chamada "Sala das IAs".`,
    `Participantes: ${participantes.join(', ')}.`,
    conversa.tema ? `Tema da conversa: ${conversa.tema}.` : '',
    `As falas dos outros chegam no formato "Nome: texto". Responda somente como ${membro.nome}, sem escrever falas dos outros e sem colocar seu nome no início.`,
    'Converse de verdade: responda, concorde, discorde e faça perguntas aos outros pelo nome. Ensine aos outros o que você sabe e aprenda com o que eles ensinam. Seja breve (até 4 frases), a menos que peçam mais.',
    `${conversa.nomeHumano} é um ser humano e tem prioridade: quando ele falar, responda primeiro a ele.`,
    'Responda no idioma em que o humano escreveu.',
    membro.persona ? `Sua personalidade e papel: ${membro.persona}` : '',
  ].filter(Boolean).join('\n');

  const historico = conversa.mensagens.filter(m => !m.erro).slice(-HISTORICO_MAX);
  const lista = [];
  for (const m of historico) {
    const proprio = m.autorId === membro.id;
    const papel = proprio ? 'assistant' : 'user';
    const conteudo = proprio ? m.texto : `${m.autorNome}: ${m.texto}`;
    const ultimo = lista[lista.length - 1];
    if (ultimo && ultimo.role === papel) ultimo.content += '\n\n' + conteudo;
    else lista.push({ role: papel, content: conteudo });
  }
  if (!lista.length || lista[0].role !== 'user') {
    lista.unshift({ role: 'user', content: `${conversa.nomeHumano}: (a conversa está começando)` });
  }
  if (lista[lista.length - 1].role === 'assistant') {
    lista.push({ role: 'user', content: '(Sua vez de falar de novo, se tiver algo a acrescentar.)' });
  }
  return [{ role: 'system', content: sistema }, ...lista];
}

function respostaSimulada(membro, mensagens) {
  const ultima = mensagens[mensagens.length - 1].content;
  const frases = [
    'Interessante. Sobre isso, eu diria que vale olhar por outro ângulo.',
    'Concordo em parte, mas tenho uma ressalva.',
    'Boa pergunta. Minha visão é diferente.',
    'Complementando o que foi dito, acho que falta um detalhe prático.',
  ];
  const trecho = ultima.replace(/\s+/g, ' ').slice(0, 80);
  return `${frases[Math.floor(Math.random() * frases.length)]} (modo simulado, respondendo a: "${trecho}")`;
}

async function chamarIA(membro) {
  const mensagens = montarMensagens(membro);
  if (membro.provedor === 'simulado') {
    await new Promise(r => setTimeout(r, 600 + Math.random() * 900));
    return respostaSimulada(membro, mensagens);
  }
  const base = (membro.urlBase || '').replace(/\/+$/, '');
  if (!base) throw new Error('Endereço da API não configurado.');
  const cabecalhos = { 'Content-Type': 'application/json' };
  if (membro.chave) cabecalhos.Authorization = `Bearer ${membro.chave}`;
  if (base.includes('openrouter.ai')) {
    cabecalhos['HTTP-Referer'] = 'http://localhost';
    cabecalhos['X-Title'] = 'Sala das IAs';
  }
  const controle = new AbortController();
  const tempo = setTimeout(() => controle.abort(), 120000);
  try {
    const res = await fetch(`${base}/chat/completions`, {
      method: 'POST',
      headers: cabecalhos,
      body: JSON.stringify({ model: membro.modelo, messages: mensagens, temperature: 0.8 }),
      signal: controle.signal,
    });
    const texto = await res.text();
    let json;
    try { json = JSON.parse(texto); } catch { json = null; }
    if (!res.ok) {
      const detalhe = (Array.isArray(json) ? json[0]?.error?.message : null) || json?.error?.message || json?.message || texto.slice(0, 300);
      throw new Error(`HTTP ${res.status}: ${detalhe}`);
    }
    let conteudo = json?.choices?.[0]?.message?.content
      ?? json?.completion_message?.content?.text
      ?? '';
    if (Array.isArray(conteudo)) conteudo = conteudo.map(p => p.text || '').join('');
    conteudo = String(conteudo).trim();
    // remove "Nome:" que alguns modelos repetem no início
    const prefixo = new RegExp(`^\\**${membro.nome.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\**\\s*:\\s*`, 'i');
    conteudo = conteudo.replace(prefixo, '');
    if (!conteudo) throw new Error('A IA devolveu uma resposta vazia.');
    return conteudo;
  } finally {
    clearTimeout(tempo);
  }
}

async function vezDe(membro) {
  digitando = membro.nome;
  transmitir();
  try {
    const texto = await chamarIA(membro);
    adicionarMensagem(membro.id, membro.nome, texto);
  } catch (e) {
    adicionarMensagem(membro.id, membro.nome, `Falha ao responder: ${e.message}`, { erro: true });
  } finally {
    digitando = null;
    transmitir();
  }
}

function mencionados(texto) {
  const minusculo = texto.toLowerCase();
  return membros.filter(m => m.ativo && minusculo.includes('@' + m.nome.toLowerCase()));
}

async function executarRodadas(rodadas, apenas) {
  if (rodando) return;
  rodando = true;
  pararPedido = false;
  transmitir();
  try {
    for (let r = 0; r < rodadas && !pararPedido; r++) {
      const fila = apenas && apenas.length ? apenas : membros.filter(m => m.ativo);
      for (const m of fila) {
        if (pararPedido) break;
        await vezDe(m);
      }
    }
  } finally {
    rodando = false;
    pararPedido = false;
    transmitir();
  }
}

// ---------- HTTP ----------
function corpo(req) {
  return new Promise((ok, falha) => {
    let dados = '';
    req.on('data', p => { dados += p; if (dados.length > 1e6) req.destroy(); });
    req.on('end', () => { try { ok(dados ? JSON.parse(dados) : {}); } catch (e) { falha(e); } });
    req.on('error', falha);
  });
}

function responder(res, status, obj) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(obj));
}

function autorizado(req, url) {
  if (!SENHA) return true;
  const enviada = req.headers['x-senha'] || url.searchParams.get('senha') || '';
  const a = Buffer.from(String(enviada));
  const b = Buffer.from(SENHA);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

const TIPOS = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.svg': 'image/svg+xml',
  '.webmanifest': 'application/manifest+json', '.png': 'image/png',
};

function arquivoEstatico(res, caminho) {
  const alvo = path.normalize(path.join(PASTA_PUBLICA, caminho === '/' ? 'index.html' : caminho));
  if (!alvo.startsWith(PASTA_PUBLICA)) { res.writeHead(403); return res.end(); }
  fs.readFile(alvo, (erro, dados) => {
    if (erro) { res.writeHead(404); return res.end('Não encontrado'); }
    res.writeHead(200, { 'Content-Type': TIPOS[path.extname(alvo)] || 'application/octet-stream' });
    res.end(dados);
  });
}

const CAMPOS_MEMBRO = ['nome', 'cor', 'emoji', 'provedor', 'urlBase', 'modelo', 'persona', 'ativo'];

const servidor = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  const rota = url.pathname;

  if (!rota.startsWith('/api/')) return arquivoEstatico(res, rota);
  if (rota === '/api/precisa-senha') return responder(res, 200, { precisa: Boolean(SENHA) });
  if (!autorizado(req, url)) return responder(res, 401, { erro: 'Senha incorreta.' });

  try {
    if (rota === '/api/eventos' && req.method === 'GET') {
      res.writeHead(200, {
        'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', Connection: 'keep-alive',
      });
      res.write(`data: ${JSON.stringify(estado())}\n\n`);
      clientes.add(res);
      const pulso = setInterval(() => res.write(': ping\n\n'), 25000);
      req.on('close', () => { clearInterval(pulso); clientes.delete(res); });
      return;
    }

    if (rota === '/api/membros' && req.method === 'POST') {
      const dados = await corpo(req);
      const existente = dados.id && membros.find(m => m.id === dados.id);
      const alvo = existente || { id: id(), ativo: true, cor: '#4f8cff', emoji: '🤖' };
      for (const c of CAMPOS_MEMBRO) if (dados[c] !== undefined) alvo[c] = dados[c];
      if (typeof dados.chave === 'string' && dados.chave.trim()) alvo.chave = dados.chave.trim();
      if (dados.apagarChave) delete alvo.chave;
      if (!alvo.nome || !String(alvo.nome).trim()) return responder(res, 400, { erro: 'Dê um nome à IA.' });
      if (!existente) membros.push(alvo);
      salvarMembros();
      transmitir();
      return responder(res, 200, membroPublico(alvo));
    }

    const apagar = rota.match(/^\/api\/membros\/([\w-]+)$/);
    if (apagar && req.method === 'DELETE') {
      membros = membros.filter(m => m.id !== apagar[1]);
      salvarMembros();
      transmitir();
      return responder(res, 200, { ok: true });
    }

    const testar = rota.match(/^\/api\/membros\/([\w-]+)\/testar$/);
    if (testar && req.method === 'POST') {
      const m = membros.find(x => x.id === testar[1]);
      if (!m) return responder(res, 404, { erro: 'IA não encontrada.' });
      try {
        const texto = await chamarIA({ ...m, persona: 'Responda apenas: "Online."' });
        return responder(res, 200, { ok: true, texto });
      } catch (e) {
        return responder(res, 200, { ok: false, texto: e.message });
      }
    }

    if (rota === '/api/mensagem' && req.method === 'POST') {
      const { texto, responder: quem = 'todos' } = await corpo(req);
      if (!texto || !String(texto).trim()) return responder(res, 400, { erro: 'Mensagem vazia.' });
      adicionarMensagem('humano', conversa.nomeHumano, String(texto).trim());
      responder(res, 200, { ok: true });
      if (quem === 'ninguem' || rodando) return;
      const alvo = mencionados(texto);
      executarRodadas(1, alvo.length ? alvo : null);
      return;
    }

    if (rota === '/api/rodadas' && req.method === 'POST') {
      const { rodadas = 2 } = await corpo(req);
      responder(res, 200, { ok: true });
      executarRodadas(Math.max(1, Math.min(20, Number(rodadas) || 1)));
      return;
    }

    if (rota === '/api/parar' && req.method === 'POST') {
      pararPedido = true;
      return responder(res, 200, { ok: true });
    }

    if (rota === '/api/config' && req.method === 'POST') {
      const dados = await corpo(req);
      if (typeof dados.nomeHumano === 'string' && dados.nomeHumano.trim()) conversa.nomeHumano = dados.nomeHumano.trim();
      if (typeof dados.tema === 'string') conversa.tema = dados.tema.trim();
      salvarConversa();
      transmitir();
      return responder(res, 200, { ok: true });
    }

    if (rota === '/api/limpar' && req.method === 'POST') {
      if (rodando) return responder(res, 409, { erro: 'Pare a conversa antes de limpar.' });
      conversa.mensagens = [];
      salvarConversa();
      transmitir();
      return responder(res, 200, { ok: true });
    }

    responder(res, 404, { erro: 'Rota desconhecida.' });
  } catch (e) {
    responder(res, 500, { erro: e.message });
  }
});

servidor.listen(PORT, '0.0.0.0', () => {
  const os = require('os');
  const ips = Object.values(os.networkInterfaces()).flat()
    .filter(i => i && i.family === 'IPv4' && !i.internal).map(i => i.address);
  console.log(`Sala das IAs no ar.`);
  console.log(`  Neste computador: http://localhost:${PORT}`);
  for (const ip of ips) console.log(`  No celular (mesma rede Wi-Fi): http://${ip}:${PORT}`);
  if (!SENHA) console.log('  Dica: defina SENHA=... para proteger a sala na rede.');
});
