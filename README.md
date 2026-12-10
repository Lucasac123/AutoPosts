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
