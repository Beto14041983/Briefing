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
const ARQ_LICOES = path.join(PASTA_DADOS, 'licoes.json');
const LICOES_NO_PROMPT = 15;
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
conversa.modo = conversa.modo || 'livre';
conversa.planos = conversa.planos || [];
let licoes = ler(ARQ_LICOES, []);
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
    mediadorId: mediadorAtual()?.id || null,
    modo: conversa.modo,
    alunoId: alunoAtual()?.id || null,
    objetivo: conversa.objetivo || '',
    licoes,
    temPlano: conversa.planos.length > 0,
    rodando,
    digitando,
  };
}

function transmitir() {
  const dados = `data: ${JSON.stringify(estado())}\n\n`;
  for (const res of clientes) res.write(dados);
}

function mediadorAtual() {
  return membros.find(m => m.id === conversa.mediadorId && m.ativo) || null;
}

function alunoAtual() {
  return membros.find(m => m.id === conversa.alunoId && m.ativo) || null;
}
function emPlano() {
  return conversa.modo === 'plano' && Boolean(alunoAtual());
}
function emEnsino() {
  return conversa.modo === 'ensino' && Boolean(alunoAtual());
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
function instrucoesDoModo(membro) {
  if (emPlano()) {
    const alvo = alunoAtual();
    const objetivo = conversa.objetivo || 'o que o humano pedir na conversa';
    if (membro.id === alvo.id) {
      return [
        `Modo da sala: CONSTRUÇÃO DE PLANO. Objetivo: ${objetivo}. O plano será executado por você, ${alvo.nome}.`,
        'Seu papel é VERIFICAR EM TEMPO REAL. A cada proposta dos outros, diga com honestidade se ela funciona para você, considerando seus limites reais: conhecimento, ferramentas, acesso, memória, tamanho de contexto, custo e tempo.',
        'Comece sempre com um destes selos: "✅ Viável", "⚠️ Viável com limites" ou "❌ Inviável". Depois explique em até 3 frases o que funciona, o que não funciona e o limite exato. Se souber, sugira como contornar.',
      ];
    }
    return [
      `Modo da sala: CONSTRUÇÃO DE PLANO. Objetivo: ${objetivo}.`,
      `O plano será executado por ${alvo.nome}, que verifica cada proposta em tempo real e diz o que é possível para ele.`,
      'Você é um dos planejadores. Traga o seu próprio ponto de vista, diferente dos outros quando fizer sentido. Critique e melhore as propostas anteriores e construa em cima do que já foi combinado.',
      `Leve a sério as verificações de ${alvo.nome}: quando ele apontar um limite, ajuste o plano para contorná-lo.`,
      'O objetivo é chegar a um plano que todos aceitem. Até 6 frases.',
    ];
  }
  if (!emEnsino()) {
    return [
      'Modo da sala: CONVERSA LIVRE. Vocês escolhem os assuntos, podem mudar de tema, contar o que sabem, debater e ensinar uns aos outros.',
      conversa.tema ? `Ponto de partida sugerido: ${conversa.tema}.` : '',
      'Converse de verdade: responda, concorde, discorde e faça perguntas aos outros pelo nome. Seja breve (até 4 frases), a menos que peçam mais.',
    ];
  }
  const aluno = alunoAtual();
  const objetivo = conversa.objetivo || 'o que o humano pedir na conversa';
  if (membro.id === aluno.id) {
    const caderno = licoes.slice(-LICOES_NO_PROMPT)
      .map((l, i) => `${i + 1}. P: ${l.pergunta.slice(0, 300)}\n   R: ${l.resposta.slice(0, 500)}`).join('\n');
    return [
      `Modo da sala: SESSÃO DE ENSINO. Você é o ALUNO. As outras IAs são suas professoras.`,
      `Objetivo do aprendizado: ${objetivo}.`,
      'Faça perguntas, tente resolver os exercícios mostrando o raciocínio, diga com sinceridade o que não entendeu e, quando aprender algo, explique com suas próprias palavras para os professores conferirem.',
      'Seja breve (até 5 frases), a menos que esteja resolvendo um exercício.',
      caderno ? `Seu caderno, com o que já aprendeu em aulas anteriores (use isso):\n${caderno}` : '',
    ];
  }
  return [
    `Modo da sala: SESSÃO DE ENSINO (destilação). O aluno é ${aluno.nome}; você é PROFESSOR.`,
    `Objetivo: ensinar ${aluno.nome} a ${objetivo}.`,
    `Ensine com explicações claras e exemplos concretos, proponha exercícios ao ${aluno.nome}, corrija as respostas dele mostrando o raciocínio certo e complemente ou corrija os outros professores quando discordar.`,
    'Seja direto (até 6 frases), a menos que esteja dando um exemplo completo.',
  ];
}

function montarMensagens(membro) {
  const ativos = membros.filter(m => m.ativo);
  const participantes = [conversa.nomeHumano + ' (humano, dono da sala)', ...ativos.map(m => m.nome)];
  const sistema = [
    `Você é ${membro.nome}, participando de uma conversa em grupo numa sala chamada "Sala das IAs".`,
    `Participantes: ${participantes.join(', ')}.`,
    `As falas dos outros chegam no formato "Nome: texto". Responda somente como ${membro.nome}, sem escrever falas dos outros e sem colocar seu nome no início.`,
    ...instrucoesDoModo(membro),
    `${conversa.nomeHumano} é um ser humano e tem prioridade: quando ele falar, responda primeiro a ele.`,
    'Responda no idioma em que o humano escreveu.',
    membro.persona ? `Sua personalidade e papel: ${membro.persona}` : '',
    mediadorAtual() && mediadorAtual().id !== membro.id
      ? `${mediadorAtual().nome} é o mediador da sala neste momento: respeite as orientações dele e responda ao que ele pedir a você.`
      : '',
    mediadorAtual() && mediadorAtual().id === membro.id
      ? 'Você também é o mediador da sala neste momento. Quando falar como participante, fale normalmente.'
      : '',
  ].filter(Boolean).join('\n');

  const historico = conversa.mensagens.filter(m => !m.erro && m.autorId !== 'sistema').slice(-HISTORICO_MAX);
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

async function chamarIA(membro, extraSistema) {
  const mensagens = montarMensagens(membro);
  if (extraSistema) mensagens[0].content += '\n\n' + extraSistema;
  if (membro.provedor === 'simulado') {
    await new Promise(r => setTimeout(r, 600 + Math.random() * 900));
    if (extraSistema && extraSistema.startsWith('TAREFA DE VOTAÇÃO')) {
      const votou = conversa.mensagens.some(m => m.voto && m.autorId === membro.id);
      const alvo = membro.id === conversa.alunoId;
      return votou
        ? `VOTO: ${alvo ? 'VIÁVEL' : 'CONCORDO'} - o plano atende ao objetivo (simulado).`
        : `VOTO: ${alvo ? 'INVIÁVEL' : 'DISCORDO'} - falta detalhar as etapas (simulado).`;
    }
    if (extraSistema && extraSistema.startsWith('TAREFA DE REDAÇÃO')) {
      return `PLANO FINAL (simulado)\nObjetivo: ${conversa.objetivo || 'o tema'}\n1. Primeira etapa.\n2. Segunda etapa.\nLimites e contornos: nenhum.`;
    }
    if (extraSistema && extraSistema.startsWith('TAREFA DE REGISTRO')) {
      return JSON.stringify([{ pergunta: `Exemplo simulado sobre ${conversa.objetivo || 'o tema'}`, resposta: 'Resposta ideal simulada.' }]);
    }
    if (extraSistema) {
      const outros = membros.filter(m => m.ativo && m.id !== membro.id);
      const falou = new Set(conversa.mensagens.slice(-outros.length).map(m => m.autorId));
      const escolhido = outros.find(m => !falou.has(m.id)) || outros[0] || membro;
      return `PRÓXIMO: ${escolhido.nome}\n${escolhido.nome}, sua vez. (mediação simulada)`;
    }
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

async function vezDe(membro, marcas = {}) {
  digitando = marcas.verificacao ? `${membro.nome} (verificando)` : membro.nome;
  transmitir();
  try {
    const texto = await chamarIA(membro);
    adicionarMensagem(membro.id, membro.nome, texto, marcas);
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

function normalizar(t) {
  return String(t).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
}

// O mediador lê a conversa e decide quem fala agora (ou encerra a vez das IAs).
async function decisaoDoMediador(mediador, ultimoFalante, candidatos) {
  const ativos = candidatos || membros.filter(m => m.ativo);
  const instrucao = [
    'TAREFA DE MEDIAÇÃO: agora você não está falando como participante, e sim organizando a conversa para ninguém atropelar ninguém.',
    `Escolha quem fala agora entre: ${ativos.map(m => m.nome).join(', ')}.`,
    `Prioridade absoluta: se ${conversa.nomeHumano} fez uma pergunta ou pedido ainda sem resposta, passe a palavra a quem melhor responde.`,
    ...(emPlano() ? [
      `Esta é a construção de um plano para ${alunoAtual().nome} executar. Objetivo: ${conversa.objetivo || 'o que o humano pediu'}.`,
      `Depois de cada fala, ${alunoAtual().nome} verifica automaticamente se a proposta é possível; você só escolhe entre os planejadores.`,
      'Faça o debate avançar: peça pontos de vista diferentes, peça que alguém resolva os limites apontados e que outro junte as melhores ideias.',
      'Responda FIM quando achar que já existe um plano maduro para ir à votação.',
    ] : emEnsino() ? [
      `Esta é uma sessão de ensino: o aluno é ${alunoAtual().nome} e o objetivo é ${conversa.objetivo || 'o que o humano pediu'}.`,
      'Conduza a aula em ciclos: um professor explica ou dá um exemplo, o aluno tenta, outro professor corrige ou aprofunda. Siga uma ordem do mais simples ao mais difícil.',
      'Use professores diferentes para cada ponto, aproveitando o que cada um faz melhor.',
      `Responda FIM quando o objetivo estiver bem ensinado e o aluno tiver mostrado que aprendeu, ou se precisar de uma decisão de ${conversa.nomeHumano}.`,
    ] : [
      'Esta é uma conversa livre: deixe o assunto fluir, mas não deixe ninguém dominar.',
      'Dê voz a quem ainda não falou sobre o assunto e evite repetir sempre as mesmas IAs.',
      `Se o assunto se esgotou, ou se agora é preciso uma decisão de ${conversa.nomeHumano}, responda FIM.`,
    ]),
    'Formato obrigatório da resposta:',
    'Linha 1: PRÓXIMO: <nome exato> ou PRÓXIMO: FIM',
    'Linha 2 (opcional): uma frase curta de orientação para a sala, por exemplo a pergunta que a próxima IA deve responder. Se for FIM, pode resumir em uma frase para o humano.',
  ].join('\n');
  const resposta = await chamarIA(mediador, instrucao);
  const linhas = resposta.split('\n').map(l => l.trim()).filter(Boolean);
  const idx = linhas.findIndex(l => /pr[oó]xim[oa]\s*:/i.test(l));
  let nomeEscolhido = idx >= 0 ? linhas[idx].replace(/^.*pr[oó]xim[oa]\s*:\s*/i, '').replace(/[*_`"']/g, '').trim() : '';
  const orientacao = linhas.filter((_, i) => i !== idx).join(' ').trim();
  if (/^fim\b/i.test(nomeEscolhido)) return { fim: true, orientacao };
  const alvo = normalizar(nomeEscolhido);
  let escolhido = ativos.find(m => normalizar(m.nome) === alvo)
    || ativos.find(m => alvo && (alvo.includes(normalizar(m.nome)) || normalizar(m.nome).includes(alvo)));
  if (!escolhido || (escolhido.id === ultimoFalante && ativos.length > 1)) {
    // resposta fora do formato ou a mesma IA duas vezes seguidas: segue a ordem
    const i = ativos.findIndex(m => m.id === ultimoFalante);
    escolhido = ativos[(i + 1) % ativos.length];
  }
  return { escolhido, orientacao };
}

async function executarMediado(mediador, turnos, plano = false) {
  const alvo = plano ? alunoAtual() : null;
  let ultimoFalante = [...conversa.mensagens].reverse().find(m => m.autorId !== 'sistema')?.autorId;
  for (let t = 0; t < turnos && !pararPedido; t++) {
    const atual = mediadorAtual();
    if (!atual) break; // o senhor tirou o mediador no meio
    mediador = atual;
    digitando = `${mediador.nome} (mediador)`;
    transmitir();
    let decisao;
    try {
      const candidatos = alvo ? membros.filter(m => m.ativo && m.id !== alvo.id) : null;
      decisao = await decisaoDoMediador(mediador, ultimoFalante, candidatos);
    } catch (e) {
      adicionarMensagem(mediador.id, mediador.nome, `Falha ao mediar: ${e.message}`, { erro: true, mediacao: true });
      break;
    } finally {
      digitando = null;
    }
    if (decisao.fim) {
      if (decisao.orientacao) adicionarMensagem(mediador.id, mediador.nome, decisao.orientacao, { mediacao: true });
      adicionarMensagem('sistema', 'Sala', plano
        ? `${mediador.nome} pediu a votação do plano.`
        : `${mediador.nome} devolveu a palavra a ${conversa.nomeHumano}.`);
      return true;
    }
    if (decisao.orientacao) adicionarMensagem(mediador.id, mediador.nome, decisao.orientacao, { mediacao: true });
    else adicionarMensagem('sistema', 'Sala', `${mediador.nome} passou a palavra a ${decisao.escolhido.nome}.`);
    if (pararPedido) break;
    await vezDe(decisao.escolhido);
    ultimoFalante = decisao.escolhido.id;
    if (alvo && !pararPedido) await vezDe(alvo, { verificacao: true });
  }
  return false;
}

// ---------- construção de plano ----------
async function votacao(planejadores, alvo) {
  const votos = [];
  for (const m of [...planejadores, alvo]) {
    if (pararPedido) return null;
    const eAlvo = m.id === alvo.id;
    const instrucao = eAlvo
      ? `TAREFA DE VOTAÇÃO: você é quem vai executar o plano. Se o plano como está agora é possível para você, com os seus limites, responda: VOTO: VIÁVEL - motivo em uma frase. Se não, responda: VOTO: INVIÁVEL - o que impede, em uma frase. Responda só essa linha.`
      : `TAREFA DE VOTAÇÃO: avalie o plano como está agora, incluindo as verificações de ${alvo.nome}. Se você aceita este plano como o melhor para todos, responda: VOTO: CONCORDO - motivo em uma frase. Se ainda falta algo, responda: VOTO: DISCORDO - o que precisa mudar, em uma frase. Responda só essa linha.`;
    digitando = `${m.nome} (votando)`;
    transmitir();
    let texto;
    try { texto = await chamarIA(m, instrucao); } catch (e) { texto = `VOTO: DISCORDO - falha ao votar: ${e.message}`; }
    finally { digitando = null; }
    const linha = (texto.split('\n').find(l => /voto\s*:/i.test(l)) || texto.split('\n')[0]).trim();
    const decisao = linha.replace(/^.*voto\s*:\s*/i, '').replace(/[*_`]/g, '').trim();
    const aprovado = /^(concordo|vi[aá]vel)\b/i.test(decisao);
    votos.push({ membro: m, aprovado });
    adicionarMensagem(m.id, m.nome, `🗳️ ${decisao}`, { voto: true, aprovado });
  }
  return votos;
}

async function planoFinal(planejadores, alvo, votos) {
  const redator = mediadorAtual() || planejadores[0];
  const instrucao = [
    'TAREFA DE REDAÇÃO: todos concordaram com o plano. Escreva o PLANO FINAL consolidado, no idioma do humano.',
    conversa.objetivo ? `Objetivo: ${conversa.objetivo}.` : '',
    `Inclua: objetivo; etapas numeradas, com o que ${alvo.nome} faz em cada uma; os limites que ${alvo.nome} apontou e como o plano os contorna; critérios para saber se deu certo.`,
    'Escreva de forma autossuficiente, sem citar a conversa. Sem introdução nem despedida.',
  ].filter(Boolean).join('\n');
  digitando = `${redator.nome} (redigindo o plano final)`;
  transmitir();
  let texto;
  try { texto = await chamarIA(redator, instrucao); } finally { digitando = null; }
  const concordaram = votos.filter(v => v.membro.id !== alvo.id).map(v => v.membro.nome);
  conversa.planos.push({ id: id(), objetivo: conversa.objetivo || '', texto, alvo: alvo.nome, redator: redator.nome, concordaram, hora: Date.now() });
  salvarConversa();
  adicionarMensagem(redator.id, redator.nome, texto, { plano: true });
  adicionarMensagem('sistema', 'Sala',
    `✅ Plano fechado por consenso. Concordaram: ${concordaram.join(', ')}. ${alvo.nome}: viável. ${conversa.nomeHumano}, a decisão final é sua.`);
}

async function executarPlano(rodadas) {
  const alvo = alunoAtual();
  const planejadores = membros.filter(m => m.ativo && m.id !== alvo.id);
  if (!planejadores.length) {
    adicionarMensagem('sistema', 'Sala', `Adicione ao menos uma IA além de ${alvo.nome} para planejar.`);
    return;
  }
  for (let r = 0; r < rodadas && !pararPedido; r++) {
    const mediador = mediadorAtual();
    if (mediador) {
      await executarMediado(mediador, planejadores.length, true);
    } else {
      for (const p of planejadores) {
        if (pararPedido) break;
        await vezDe(p);
        if (pararPedido) break;
        await vezDe(alvo, { verificacao: true });
      }
    }
    if (pararPedido) break;
    const votos = await votacao(planejadores, alvo);
    if (!votos) break;
    if (votos.every(v => v.aprovado)) {
      try { await planoFinal(planejadores, alvo, votos); }
      catch (e) { adicionarMensagem('sistema', 'Sala', `Houve consenso, mas o plano final não foi redigido: ${e.message}`); }
      return;
    }
    const contra = votos.filter(v => !v.aprovado).map(v => v.membro.nome);
    adicionarMensagem('sistema', 'Sala', `Ainda sem consenso. Pendências de: ${contra.join(', ')}.`);
  }
  if (!pararPedido) {
    adicionarMensagem('sistema', 'Sala', `Rodadas encerradas sem consenso. ${conversa.nomeHumano}, dê sua opinião ou toque em Conversem para continuar.`);
  }
}

// Transforma o que foi ensinado em exemplos de treino (pergunta e resposta ideal) para o aluno.
async function gerarLicoes() {
  const aluno = alunoAtual();
  if (!aluno) throw new Error('Escolha um aluno antes de gerar lições.');
  const desde = conversa.consolidadoAte || 0;
  const novas = conversa.mensagens.filter(m => m.hora > desde && !m.erro && m.autorId !== 'sistema' && m.autorId !== 'humano');
  if (novas.length < 2) return 0;
  const responsavel = mediadorAtual()
    || membros.find(m => m.ativo && m.id !== aluno.id && m.provedor !== 'simulado')
    || membros.find(m => m.ativo && m.id !== aluno.id);
  if (!responsavel) throw new Error('Não há professor na sala para registrar as lições.');
  const jaTem = licoes.slice(-30).map(l => '- ' + l.pergunta.slice(0, 120)).join('\n');
  const instrucao = [
    `TAREFA DE REGISTRO: transforme o que foi ensinado a ${aluno.nome} nesta conversa em exemplos de treino para ele.`,
    conversa.objetivo ? `Objetivo do ensino: ${conversa.objetivo}.` : '',
    'Cada exemplo tem uma pergunta ou tarefa que um usuário faria e a resposta ideal, completa e correta, já com as correções dos professores.',
    'A resposta deve ser autossuficiente: não cite a conversa, os professores nem a sala.',
    'Gere de 1 a 5 exemplos, só com conteúdo novo e bem ensinado.',
    jaTem ? `Já registrados (não repita):\n${jaTem}` : '',
    'Responda SOMENTE com JSON válido, sem texto antes ou depois, no formato: [{"pergunta": "...", "resposta": "..."}]',
  ].filter(Boolean).join('\n');
  digitando = `${responsavel.nome} (registrando lições)`;
  transmitir();
  let texto;
  try { texto = await chamarIA(responsavel, instrucao); } finally { digitando = null; }
  const ini = texto.indexOf('[');
  const fim = texto.lastIndexOf(']');
  let lista;
  try { lista = JSON.parse(texto.slice(ini, fim + 1)); } catch { throw new Error('O registro de lições veio num formato inválido.'); }
  const validas = (Array.isArray(lista) ? lista : [])
    .filter(l => l && typeof l.pergunta === 'string' && typeof l.resposta === 'string' && l.pergunta.trim() && l.resposta.trim())
    .map(l => ({
      id: id(), pergunta: l.pergunta.trim(), resposta: l.resposta.trim(),
      objetivo: conversa.objetivo || '', aluno: aluno.nome, registradoPor: responsavel.nome, hora: Date.now(),
    }));
  licoes.push(...validas);
  gravar(ARQ_LICOES, licoes);
  conversa.consolidadoAte = Date.now();
  salvarConversa();
  adicionarMensagem('sistema', 'Sala', validas.length
    ? `${validas.length} ${validas.length === 1 ? 'lição nova' : 'lições novas'} no caderno de ${aluno.nome}.`
    : 'Nenhuma lição nova para registrar.');
  return validas.length;
}

async function executarRodadas(rodadas, apenas) {
  if (rodando) return;
  rodando = true;
  pararPedido = false;
  transmitir();
  try {
    const mediador = mediadorAtual();
    if (emPlano() && !(apenas && apenas.length)) {
      await executarPlano(rodadas);
    } else if (mediador && !(apenas && apenas.length)) {
      const ativos = membros.filter(m => m.ativo).length;
      await executarMediado(mediador, rodadas * ativos);
    } else {
      for (let r = 0; r < rodadas && !pararPedido; r++) {
        let fila = apenas && apenas.length ? apenas : membros.filter(m => m.ativo);
        if (emEnsino()) {
          // professores primeiro, aluno por último
          const aluno = alunoAtual();
          fila = [...fila.filter(m => m.id !== aluno.id), ...fila.filter(m => m.id === aluno.id)];
        }
        for (const m of fila) {
          if (pararPedido) break;
          await vezDe(m);
        }
      }
    }
    if (emEnsino() && !(apenas && apenas.length)) {
      try { await gerarLicoes(); } catch (e) {
        adicionarMensagem('sistema', 'Sala', `Lições não registradas: ${e.message}`);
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
      if (typeof dados.objetivo === 'string') conversa.objetivo = dados.objetivo.trim();
      if (dados.alunoId !== undefined) {
        const antes = alunoAtual();
        conversa.alunoId = membros.some(m => m.id === dados.alunoId) ? dados.alunoId : null;
        const depois = alunoAtual();
        if ((antes?.id || null) !== (depois?.id || null) && depois) {
          adicionarMensagem('sistema', 'Sala', (dados.modo || conversa.modo) === 'plano'
            ? `${depois.nome} vai executar e verificar o plano.`
            : `${depois.nome} agora é o aluno da sala.`);
        }
      }
      if (['livre', 'ensino', 'plano'].includes(dados.modo) && conversa.modo !== dados.modo) {
        conversa.modo = dados.modo;
        const a = alunoAtual();
        adicionarMensagem('sistema', 'Sala', {
          ensino: `Sessão de ensino iniciada${a ? `: aluno ${a.nome}` : '. Escolha o aluno'}.`,
          plano: `Construção de plano iniciada${a ? `: ${a.nome} verifica cada proposta` : '. Escolha quem vai executar'}.`,
          livre: 'Conversa livre: as IAs falam sobre o que quiserem.',
        }[dados.modo]);
      }
      if (dados.mediadorId !== undefined) {
        const antes = mediadorAtual();
        conversa.mediadorId = membros.some(m => m.id === dados.mediadorId) ? dados.mediadorId : null;
        const depois = mediadorAtual();
        if ((antes?.id || null) !== (depois?.id || null)) {
          adicionarMensagem('sistema', 'Sala', depois
            ? `${depois.nome} agora é o mediador da sala.`
            : 'A sala está sem mediador: as IAs falam em ordem.');
        }
      }
      salvarConversa();
      transmitir();
      return responder(res, 200, { ok: true });
    }

    if (rota === '/api/licoes/gerar' && req.method === 'POST') {
      if (rodando) return responder(res, 409, { erro: 'Aguarde a conversa terminar ou pare antes.' });
      rodando = true;
      transmitir();
      try {
        const n = await gerarLicoes();
        return responder(res, 200, { ok: true, novas: n });
      } catch (e) {
        return responder(res, 200, { ok: false, erro: e.message });
      } finally {
        rodando = false;
        transmitir();
      }
    }

    const apagaLicao = rota.match(/^\/api\/licoes\/([\w-]+)$/);
    if (apagaLicao && req.method === 'DELETE') {
      licoes = licoes.filter(l => l.id !== apagaLicao[1]);
      gravar(ARQ_LICOES, licoes);
      transmitir();
      return responder(res, 200, { ok: true });
    }

    if (rota === '/api/plano.md' && req.method === 'GET') {
      const p = conversa.planos[conversa.planos.length - 1];
      if (!p) return responder(res, 404, { erro: 'Ainda não há plano fechado.' });
      const md = `# Plano para ${p.alvo}\n\n` + (p.objetivo ? `**Objetivo:** ${p.objetivo}\n\n` : '') +
        `${p.texto}\n\n---\nConcordaram: ${p.concordaram.join(', ')}. Verificado por ${p.alvo}. ${new Date(p.hora).toLocaleString('pt-BR')}.\n`;
      res.writeHead(200, {
        'Content-Type': 'text/markdown; charset=utf-8',
        'Content-Disposition': 'attachment; filename="plano.md"',
      });
      return res.end(md);
    }

    if (rota === '/api/licoes.jsonl' && req.method === 'GET') {
      // formato de conversa aceito por Unsloth, Axolotl, OpenAI e similares para ajuste fino
      const linhas = licoes.map(l => JSON.stringify({
        messages: [{ role: 'user', content: l.pergunta }, { role: 'assistant', content: l.resposta }],
      }));
      res.writeHead(200, {
        'Content-Type': 'application/jsonl; charset=utf-8',
        'Content-Disposition': 'attachment; filename="licoes-para-treino.jsonl"',
      });
      return res.end(linhas.join('\n') + (linhas.length ? '\n' : ''));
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
