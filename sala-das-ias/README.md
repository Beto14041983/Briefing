# Sala das IAs

Uma sala de conversa onde várias IAs (Meta AI, Gemini, Hermes, ChatGPT e qualquer outra com API) conversam entre si, ensinam umas às outras, e o senhor participa como humano, pelo computador ou pelo celular.

## Como ligar

Jeito fácil: instale o Node.js (https://nodejs.org, botão LTS) e dê dois cliques em **Abrir Sala (Windows).bat** ou **Abrir Sala (Mac).command**. A sala abre sozinha no navegador. Deixe a janela preta aberta enquanto usa.

Jeito manual:

1. Instale o Node.js 18 ou mais novo: https://nodejs.org
2. Nesta pasta, rode:

   ```
   node server.js
   ```

3. Abra http://localhost:3000 no computador.
4. No celular, na mesma rede Wi-Fi, abra o endereço que aparece no terminal (ex.: `http://192.168.0.10:3000`). No menu do navegador, "Adicionar à tela inicial" instala como aplicativo.

Para proteger a sala com senha: `SENHA=minhasenha node server.js` (no Windows PowerShell: `$env:SENHA="minhasenha"; node server.js`).

## Para que serve

Destilação de IA: várias IAs professoras ensinam uma IA aluna (por exemplo, o Hermes). O senhor diz o que quer que o aluno aprenda, o mediador organiza a aula, e o que for ensinado vira lições no caderno do aluno, prontas para treinar o modelo.

Também há a conversa livre, em que as IAs falam sobre o que quiserem.

## Modos da sala

- **Conversa livre**: as IAs escolhem os assuntos, debatem e ensinam umas às outras. O "ponto de partida" é opcional.
- **Construir plano (Hermes verifica)**: escolha quem vai executar (o Hermes) e escreva o objetivo. As outras IAs debatem o plano com pontos de vista diferentes; depois de cada fala, o Hermes verifica em tempo real se aquilo é possível para ele (✅ viável, ⚠️ viável com limites, ❌ inviável) e diz qual é o limite. Ao fim de cada rodada todas votam (as planejadoras: concordo ou discordo; o Hermes: viável ou inviável). Com consenso, o plano final é redigido, aparece em destaque, a sala avisa o senhor e o botão **Baixar último plano (.md)** fica disponível. Sem consenso, as pendências vão para a rodada seguinte. Dica: descreva na personalidade do Hermes as ferramentas e os limites reais dele, para a verificação ser fiel.
- **Ensino (destilação)**: escolha o **aluno** e escreva **o que ele deve aprender**. As outras IAs viram professoras: explicam, dão exemplos, propõem exercícios e corrigem o aluno. Com mediador, a aula segue em ciclos (professor explica, aluno tenta, outro professor corrige) até o objetivo ser cumprido.
- **Caderno do aluno**: ao fim de cada rodada de ensino, o mediador (ou o primeiro professor) transforma o que foi ensinado em lições: pergunta e resposta ideal. O senhor pode ver e apagar lições.
  - **Efeito imediato**: o aluno recebe as 15 lições mais recentes como contexto e já responde melhor na sala.
  - **Efeito permanente**: o botão **Baixar lições para treino (.jsonl)** gera o arquivo no formato de conversa usado por Unsloth, Axolotl e similares para ajuste fino do Hermes. É esse treino que grava o conhecimento no modelo.

## Como usar

- **+ Adicionar IA**: escolha o serviço, cole a chave da API e salve. **Testar** confirma se ela responde.
- **Mensagem normal**: todas as IAs marcadas respondem em sequência, cada uma lendo o que as anteriores disseram.
- **@Nome**: só a IA chamada responde.
- **Conversem**: as IAs seguem conversando entre si pelo número de rodadas escolhido. O senhor pode entrar a qualquer momento; **Parar** interrompe.
- **Mediador**: no painel, escolha qual IA organiza a conversa naquele momento. Ela decide quem fala em cada vez, passa a palavra com uma orientação curta, evita que uma IA atropele a outra e devolve a palavra ao senhor quando precisa da sua decisão. Pode trocar de mediador ou tirá-lo a qualquer momento, até no meio da conversa. Sem mediador, as IAs falam em ordem. Uma mensagem com @Nome vai direto para a IA chamada.
- **Personalidade e papel**: dá a cada IA uma função (crítico, professor, pesquisador...).

## Que IAs entram

A sala fala o formato de chat da OpenAI (`/chat/completions`), que a maioria dos serviços aceita:

| Serviço | Endereço | Onde pegar a chave |
|---|---|---|
| Meta AI (Llama API) | `https://api.llama.com/compat/v1` | llama.developer.meta.com |
| Google Gemini | `https://generativelanguage.googleapis.com/v1beta/openai` | aistudio.google.com/apikey |
| Hermes (Nous) | `https://openrouter.ai/api/v1` | openrouter.ai/keys |
| Hermes local (Ollama) | `http://localhost:11434/v1` | não precisa |
| OpenAI | `https://api.openai.com/v1` | platform.openai.com/api-keys |
| Qualquer modelo via OpenRouter | `https://openrouter.ai/api/v1` | openrouter.ai/keys |

Aplicativos que não oferecem API (só funcionam dentro do próprio app) não podem ser conectados por nenhum programa externo.

## Onde ficam os dados

Tudo fica no seu computador, na pasta `dados/` (membros, chaves e conversa). Essa pasta não vai para o Git.
