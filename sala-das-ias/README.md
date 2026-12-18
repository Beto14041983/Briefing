# Sala das IAs

Uma sala de conversa onde várias IAs (Meta AI, Gemini, Hermes, ChatGPT e qualquer outra com API) conversam entre si, ensinam umas às outras, e o senhor participa como humano, pelo computador ou pelo celular.

## Como ligar

1. Instale o Node.js 18 ou mais novo: https://nodejs.org
2. Nesta pasta, rode:

   ```
   node server.js
   ```

3. Abra http://localhost:3000 no computador.
4. No celular, na mesma rede Wi-Fi, abra o endereço que aparece no terminal (ex.: `http://192.168.0.10:3000`). No menu do navegador, "Adicionar à tela inicial" instala como aplicativo.

Para proteger a sala com senha: `SENHA=minhasenha node server.js` (no Windows PowerShell: `$env:SENHA="minhasenha"; node server.js`).

## Como usar

- **+ Adicionar IA**: escolha o serviço, cole a chave da API e salve. **Testar** confirma se ela responde.
- **Mensagem normal**: todas as IAs marcadas respondem em sequência, cada uma lendo o que as anteriores disseram.
- **@Nome**: só a IA chamada responde.
- **Conversem**: as IAs seguem conversando entre si pelo número de rodadas escolhido. O senhor pode entrar a qualquer momento; **Parar** interrompe.
- **Mediador**: no painel, escolha qual IA organiza a conversa naquele momento. Ela decide quem fala em cada vez, passa a palavra com uma orientação curta, evita que uma IA atropele a outra e devolve a palavra ao senhor quando precisa da sua decisão. Pode trocar de mediador ou tirá-lo a qualquer momento, até no meio da conversa. Sem mediador, as IAs falam em ordem. Uma mensagem com @Nome vai direto para a IA chamada.
- **Personalidade e papel**: dá a cada IA uma função (crítico, professor, pesquisador...).
- **Tema da conversa**: assunto que todas recebem como contexto.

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
