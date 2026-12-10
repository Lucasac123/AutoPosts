# Agente de Carrosséis (PWA)

PWA que transforma painéis científicos (odontologia) em carrosséis do Instagram com um agente de IA que coordena o Canva IA — todo o fluxo acontece dentro do app.

## O que faz

- **Briefing**: tamanho do design, quantidade de slides, nível de raciocínio da IA, upload de fotos e arquivos.
- **Grill-me**: a IA entrevista você antes de gerar, até fechar o briefing.
- **Geração**: estrutura de slides (JSON) com legenda pronta; modo **swarm** opcional (3 IAs em paralelo + juiz).
- **Canva IA**: cria o design no Canva via Canva Connect API, com autopreenchimento por brand template (opcional).
- **Preview no app**: cada página exportada em PNG aparece dentro do próprio app (não abre o Canva).
- **Edição**: pedidos de edição em linguagem natural; a IA atualiza a estrutura e reaplica no Canva, mostrando o novo preview.
- **Download**: PNG, JPG ou PDF (um arquivo por slide quando PNG/JPG).
- **Busca na web**: com a opção marcada no briefing, o agente pesquisa (SearXNG → Wikipedia → OpenRouter `:online`) antes de responder.
- **Checagem de qualidade**: recomendações importantes vêm com uma linha "Checagem:" apontando suposições não verificadas (inspirado na skill `decision-quality-check`).
- **Avatar vivo estilo Muse**: orbe colorida com brilhinhos que pisca, flutua e acelera enquanto trabalha. Dá para trocar pedindo no chat ("troque seu avatar para um robô roxo com óculos"), por estilo pronto no painel do avatar (toque na cara dele, no topo) ou enviando uma foto. Fica salvo no dispositivo.
- **Animações de trabalho**: barra de progresso, bolhas de digitação, texto girando ("Lendo suas fotos…", "Falando com o Canva IA…") e esqueletos brilhando enquanto as páginas renderizam.
- **Roda na nuvem, sem este computador**: o app e as funções `/api/*` ficam na Vercel e as chamadas de IA/Canva saem de lá — celular ou laptop desligados não interrompem. A geração usa `/api/jobs`: o trabalho roda na Vercel, o app acompanha por polling e, se for fechado no meio, retoma sozinho ao reabrir (id salvo no aparelho). Para as chaves valerem em qualquer aparelho, cadastre-as como variáveis de ambiente na Vercel em vez de colar em cada dispositivo. Para o job sobreviver com garantia mesmo fechando o app, ligue um KV gratuito (Upstash/Vercel KV): defina `KV_REST_API_URL` e `KV_REST_API_TOKEN` (ou `UPSTASH_REDIS_REST_*`) — sem KV, o resultado fica na memória da instância (vale enquanto ela estiver quente) e a interface cai para a chamada direta se a nuvem falhar.

## IA sempre funcionando (fallback silencioso)

O backend tenta modelos em ordem e troca sozinho se um falhar (limite atingido, erro 429/5xx, resposta vazia):

1. OpenRouter (modelos gratuitos: Llama 3.3 70B, DeepSeek V3, Gemini Flash, Qwen, Mistral Small)
2. Mistral (mistral-small, open-mistral-nemo)
3. Google Gemini (gemini-2.0-flash, flash-lite)

## Configuração

Abra o app → ⚙ Configurações e cole:

- **Canva**: token de acesso do [Canva Connect](https://www.canva.dev/) (crie um app, faça OAuth; escopos: designs, assets, autofill, export).
- **OpenRouter** (`sk-or-…`) e/ou **Mistral** e/ou **Gemini**: pelo menos uma. As chaves ficam só no seu dispositivo (localStorage).

Opcional, em variáveis de ambiente da Vercel: `OPENROUTER_API_KEY`, `MISTRAL_API_KEY`, `GEMINI_API_KEY`, `CANVA_ACCESS_TOKEN` (servem de padrão para todos os visitantes).

## Stack

Frontend estático (HTML/CSS/JS, service worker, instalável) + funções serverless Node na Vercel (`/api/chat`, `/api/canva`), sem build.

## Desenvolvimento local

```bash
npx vercel dev
```
