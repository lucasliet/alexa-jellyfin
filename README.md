# Lexafin v0.2.0

Skill independente para ouvir sua biblioteca Jellyfin na Alexa. É uma Custom Skill em pt-BR, com Account Linking, múltiplos servidores Jellyfin e streaming direto. Não é uma Music Skill API nativa. Não há proxy de mídia, fila de reprodução no PostgreSQL ou FFmpeg próprio. A publicação depende da certificação da Amazon e de homologação real.

## Arquitetura

Alexa → HTTPS `/alexa` → adaptador → API REST Jellyfin. O player Alexa recebe uma URL HTTPS de áudio diretamente do Jellyfin. PostgreSQL contém somente vínculos, tokens OAuth, códigos e transações temporárias de vinculação. Os tokens Jellyfin ficam criptografados com AES-256-GCM; tokens OAuth ficam armazenados por hash. O token AudioPlayer assinado por HMAC é vinculado à conta e dispositivo e contém a origem, faixa atual, seed e identificador de sessão.

Shuffle: ordem lexicográfica por SHA256(seed:id), desempatada pelo próprio ID. A cada avanço, selecione o menor rank superior ao cursor. IDs únicos não se repetem em avanço contínuo, inclusive com alterações no conjunto de itens. Adições que caem antes do cursor podem ficar de fora; voltar e repetir faixa são ações intencionais. Não deduplica gravações iguais que tenham IDs diferentes. Cada consulta lê páginas de itens (500 por página, limite de 50 mil); em bibliotecas grandes pode ultrapassar a janela de resposta Alexa. Não há cache persistente.

Instant Mix: usa a recomendação do Jellyfin e cria playlist privada `Alexa session <id>`. Adicionar uma faixa cria uma playlist de sessão com a ordem atual (máximo de 2 mil faixas para edição) ou altera uma já criada. Não altera playlists originais. A skill procura a playlist da sessão mesmo quando o token atual ainda aponta para a origem anterior. Adições duplicadas são rejeitadas. `REPLACE_ENQUEUED` atualiza a próxima faixa sem interromper a atual. Não há limpeza automática de playlists; o usuário pode excluí-las no Jellyfin quando não estiverem em uso. Concorrência e permissões das APIs de playlist precisam ser homologadas, inclusive em múltiplos Echos. A reprodução normal deduplica IDs de playlists.

## Pré-requisitos

- Conta Amazon Developer, Echo registrado na conta para desenvolvimento e domínio HTTPS público para a skill.
- Dokploy com GitHub App já instalada e acesso ao repositório.
- Jellyfin com biblioteca musical, usuário não administrador, acesso externo por HTTPS na porta 443 e certificado confiável. Quick Connect opcional. Testar uma versão atual do Jellyfin antes de ampliar suporte.

## GitHub

Extraia o ZIP, entre no diretório e crie um repositório vazio no GitHub (por exemplo `alexa-jellyfin`). Não publique `.env`.

```sh
npm install --package-lock-only
npm ci
npm run check
npm test
git init -b main
git add .
git commit -m 'feat: set up Lexafin'
git remote add origin https://github.com/SEU_USUARIO/alexa-jellyfin.git
git push -u origin main
```

O CI executa testes, verificação sintática e build do Docker. O lockfile não acompanha o ZIP porque o registro npm estava inacessível; gere-o e versione-o antes de produção. Escolha uma licença antes de tornar o código público.

## Amazon: criar skill

Veja também [apresentação, ícones e checklist de publicação](docs/skill-store.md).

1. https://developer.amazon.com/alexa/console/ask → Create Skill.
2. Nome público **Lexafin**, invocação **“minha biblioteca”**, locale Portuguese (BR), Custom, Provision your own, Start from scratch (labels podem variar). Copie o Skill ID.
3. Build → Interfaces → Audio Player: habilite e salve.
4. Interaction Model → JSON Editor: importe `models/pt-BR.json`, salve e execute Build Model. Corrija eventuais conflitos de utterances detectados pela Amazon.
5. Build → Account Linking: habilite, obrigatório, Authorization Code Grant, PKCE S256 habilitado. Use Authorization URI `https://SEU_DOMINIO/oauth/authorize`, Access Token URI `https://SEU_DOMINIO/oauth/token`, client ID e secret próprios. Autenticação HTTP Basic. Scope opcional (não há escopos adicionais). Copie todos os Alexa Redirect URLs exatamente como exibidos; separe por vírgula em `ALEXA_REDIRECT_URIS`. Não confunda com a URL pública da skill. Se o console exigir um escopo, utilize `music` (o backend não aplica escopos distintos).

## Dokploy

1. Crie um Project/Environment e serviço Docker Compose. Em Source selecione GitHub, a instalação existente, seu repositório, branch main e Compose Path `./compose.yaml` (ou `compose.yaml`, conforme a interface). Se o repositório não aparecer, conceda acesso à GitHub App nas configurações da instalação.
2. Em Environment, ative Create .env file e cole os valores de `.env.example`. Gere quatro segredos independentes, cada um com `openssl rand -hex 32` (secret OAuth, duas chaves criptográficas, senha PostgreSQL). Use senha PostgreSQL hex para não precisar escapar caracteres da URI. Configure Skill ID, domínio, URLs de redirecionamento e e-mail real de privacidade. Não configure credenciais Jellyfin no ambiente.
3. Deploy. Em Networking/Domains adicione domínio HTTPS ao serviço `bridge`, porta interna 3000, path `/`, Let's Encrypt. Aponte DNS A/AAAA conforme sua infraestrutura. Configure a rede Traefik usando o recurso de domínios do Dokploy, não publique a porta do PostgreSQL. Não exponha porta 3000 diretamente. Configure `TRUST_PROXY_HOPS` para a topologia real de proxies (1 se somente Traefik).
4. Verifique `curl -fsS https://SEU_DOMINIO/health` (status ok). O Compose cria volume `pgdata`, serviço PostgreSQL e aplicação. Use backup do volume/banco e das chaves, não roteie `/oauth/token` por cache.
5. Habilite Autodeploy em Source. Se produção for pública, prefira branch protegida e deployment somente após CI, e teste em ambiente separado.

## Amazon: endpoint e eventos

Build → Endpoint → HTTPS, default region `https://SEU_DOMINIO/alexa`, certificado de autoridade confiável. Salve. Para desvinculação, assine `SKILL_ACCOUNT_LINKED` e `SKILL_DISABLED` no manifesto, usando ASK CLI (o console não oferece essa edição). Use `docs/skill-events.json` como valor de `manifest.events`, mantendo demais campos e endpoint HTTPS padrão. Consulte https://developer.amazon.com/en-US/docs/alexa/smapi/add-events-to-your-skill-with-smapi.html. Exemplo:

```sh
npm install -g ask-cli
ask configure
ask smapi get-skill-manifest -s "$SKILL_ID" -g development > skill.json
jq --slurpfile events docs/skill-events.json '.manifest.events = (($events[0]) + (.manifest.events // {}) | .subscriptions = $events[0].subscriptions)' skill.json > skill-updated.json
ask smapi update-skill-manifest -s "$SKILL_ID" -g development --manifest "$(cat skill-updated.json)"
```

Se a Amazon exigir endpoint específico de eventos, use o HTTPS de `/alexa` com configuração de certificado confiável suportada pelo manifesto. Confirme a entrega do evento. A desativação remove o vínculo local, mas o token Jellyfin existente precisa ser revogado no próprio Jellyfin. Os eventos podem não chegar; contato de exclusão é necessário. A política de privacidade e os termos públicos estão em `src/legal-ui.js`. Antes da submissão, confirme o contato, a retenção de logs/backups e a entrega dos eventos de desvinculação no ambiente real.

## Comandos em português

Diga “Alexa, abrir minha biblioteca” e aguarde a pergunta. Experimente:

- “Tocar aleatório” ou “tocar uma música” para embaralhar a biblioteca.
- “Tocar a música Matilda” para buscar apenas “Matilda”. Substitua pelo título desejado.
- “Tocar meus favoritos” ou “tocar a playlist Clássicos” para escolher a origem.

Depois de importar `models/pt-BR.json` e compilar o modelo, use o Utterance Profiler (pt-BR). Os dois primeiros pedidos devem cair em `PlayRandomIntent`. A busca por título deve cair em `PlaySongIntent` com `query=matilda`. O teste local não simula o reconhecimento da Alexa.

## Testes reais

Test → Development, aplicativo Alexa na mesma conta, Skills e Jogos → Suas skills → Desenvolvimento → Lexafin. Para abrir por voz, diga “Alexa, abrir minha biblioteca”. Ative e faça account linking. Informe URL pública do Jellyfin e Quick Connect; autorize o código pelo aplicativo Jellyfin e clique continuar. Alternativamente usuário/senha (não armazenamos senha). Rejeitamos administradores por segurança. Teste os comandos em Echo real:

- tocar uma faixa, álbum, artista, playlist e favoritos;
- embaralhar biblioteca e playlists, com pelo menos cinco faixas e verificar ausência de repetição;
- criar mix e confirmar que playlist de sessão é privada e ordenada;
- adicionar ao final e tocar a seguir, duas adições consecutivas, troca concorrente e dois Echos;
- pausar/retomar MP3 e FLAC transcodificado, pular, voltar e reiniciar faixa;
- desvincular, relincar, token expirado, Quick Connect desabilitado, servidor offline;
- rejeitar host privado, IPv6 local, DNS misto, redirect, conta administrativa e requisição Alexa inválida;
- confirmar no Jellyfin que o áudio sai diretamente e que relatórios start/stop são registrados. Não há telemetria contínua de progresso nem capas neste MVP.

## Publicação na Amazon

Prepare instância Jellyfin de demonstração isolada com músicas que você pode distribuir legalmente e conta não admin. Não use a biblioteca privada pessoal em certificação. Distribution → Skill Preview: nome, descrições, três frases válidas, ícones pequenos/grandes conforme requisitos atuais, categoria Music & Audio ou equivalente. Privacy & Compliance: declare os dados efetivamente processados e URLs HTTPS de política e termos revisados. Selecione Brasil e pt-BR inicialmente, disponibilidade pública. Em Testing Instructions forneça instruções e credenciais de demonstração apenas no campo privado para a equipe de certificação (nunca no GitHub). Faça Beta Test com convidados. Certification → Validation e Functional Tests; corrija os erros; Submit for Certification; escolha publicação automática ou manual após aprovação. Depois da aprovação e publicação, qualquer usuário no mercado suportado poderá ativar a skill. Não é possível garantir aprovação.

## Segurança e limites

O áudio sai direto do Jellyfin com `ApiKey` na URL porque AudioPlayer não oferece headers de autenticação arbitrários. A Amazon e intermediários do usuário podem receber o token de sessão, que não é limitado a uma faixa. Quick Connect não elimina esse risco. Use conta Jellyfin dedicada à música, e desative logging de query strings, request bodies e tokens no proxy e no Jellyfin. Revogue o dispositivo no Jellyfin em caso de desvinculação. Um plugin de URLs efêmeras seria alternativa futura, mas não faz parte da arquitetura acordada.

As consultas autenticadas usam `Authorization: MediaBrowser` com o token no mesmo cabeçalho; a reprodução direta usa `ApiKey`, compatível com Jellyfin 12 sem autorizações legadas. O backend valida assinatura/timestamp da Alexa pelo ASK SDK, Skill ID, PKCE S256, allowlist de redirects OAuth, CSRF, tokens aleatórios, expiração, rate limit por IP e validação/pinning de DNS para conexões HTTPS externas. Não segue redirects. Isso não substitui firewall de egress isolando as redes internas, revisão de segurança e testes de integração. OAuth é uma implementação estreita para uma única Alexa client registration, não um servidor OAuth/OIDC genérico; revisão independente antes da publicação. Não use a versão como produção pública antes dos testes. Eventos de reprodução podem chegar fora de ordem; `expectedPreviousToken` protege ENQUEUE, mas mutações concorrentes de playlists não são atomicamente coordenadas entre instâncias. O serviço não mantém fila, logo retomada após perda de contexto Alexa não é garantida. Multi-room e serviço padrão não suportados.

## Estado de validação

9 testes unitários aprovados no Node 22 e sintaxe de todos os arquivos JavaScript verificada. Testes de rede, OAuth/DB, SDK, Docker, skill model e Echo não foram executados: o ambiente não resolve registry.npmjs.org e não tem Docker. CI incluído para validação no GitHub. A versão usa JavaScript ESM para executar o núcleo sem transpiler; Docker usa Node 24. O código não foi enviado ao GitHub nem instalado no Dokploy.

Referências: https://developer.amazon.com/en-US/docs/alexa/custom-skills/audioplayer-interface-reference.html • https://developer.amazon.com/docs/alexaplus/account-linking/configure-authorization-code-grant • https://developer.amazon.com/en-US/docs/alexa/devconsole/test-and-submit-your-skill.html • https://typescript-sdk.jellyfin.org/ • https://docs.dokploy.com/docs/core/docker-compose
