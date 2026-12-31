# Alexa Skill Store (pt-BR)

The public name is **Lexafin**. Keep **minha biblioteca** as the pt-BR invocation name in the interaction model. It is an independent integration, not officially affiliated with Jellyfin or Amazon.

## Configuration checklist

- In **Build → Interaction Model**, import `models/pt-BR.json`, save and build successfully.
- In **Build → Interfaces**, enable Audio Player.
- In **Build → Endpoint**, use the deployed HTTPS origin plus `/alexa` and a certificate from a trusted certification authority.
- In **Test**, enable Development and use the same Amazon account on the Alexa app and Echo.
- Under **Distribution → Skill Preview → Portuguese (BR)**, enter the following metadata.

| Field | Value |
| --- | --- |
| Public Name | Lexafin |
| One Sentence Description | Ouça músicas, artistas, álbuns e playlists da sua biblioteca Jellyfin na Alexa. |
| Category | Music & Audio → Podcasts & Streaming Services → Streaming Services |
| Keywords | jellyfin, música, biblioteca musical, streaming, álbuns, playlists, favoritos |
| Privacy Policy URL | `https://YOUR_PUBLIC_ORIGIN/privacy` |
| Terms of Use URL | `https://YOUR_PUBLIC_ORIGIN/terms` |
| Small Skill Icon | [108 × 108 PNG](../assets/skill/icon-108.png) |
| Large Skill Icon | [512 × 512 PNG](../assets/skill/icon-512.png) |

The original voice-integration icon uses Jellyfin’s published purple/cyan brand palette, with a distinct speech mark. The icons have a transparent border with the recommended padding. [Vector source](../assets/skill/icon.svg).

### Detailed description

Com o Lexafin, ouça sua coleção musical do Jellyfin na Alexa. Peça suas músicas, artistas, álbuns, playlists e favoritos, embaralhe a biblioteca ou crie mixes.

Para começar, vincule uma conta comum do seu servidor Jellyfin acessível por HTTPS. O Quick Connect permite autorizar o acesso sem informar a senha à integração. O áudio é reproduzido diretamente do seu servidor.

Integração independente, sem afiliação oficial com Jellyfin ou Amazon.

### Example phrases

1. Alexa, abrir minha biblioteca
2. Alexa, pedir à minha biblioteca para tocar meus favoritos
3. Alexa, pedir à minha biblioteca para embaralhar a biblioteca

The second and third utterances match `PlayFavoritesIntent` and `PlayRandomIntent` in the interaction model. Test each on a linked real device before submitting for certification.

## Privacy and compliance

The bridge collects account identifiers needed to link the Alexa and Jellyfin accounts. It does not contain advertising, shopping actions or paid features and is not directed at children. The public privacy and terms pages describe the implemented data flows and service limitations. Before submitting, the operator must confirm the published contact, actual infrastructure/logging retention and deletion procedures, including delivery of the skill-disabled event.

Review the export-compliance declaration personally before accepting it. The certification team requires a separate demo Jellyfin instance, non-administrator test credentials, and music that is authorized for that use. Provide credentials only in the private certification test fields, never in source control. For initial distribution choose Brazil, then run the validation and functional tests. Do not submit before verification on a physical Echo.

See the [official Alexa store details guide](https://developer.amazon.com/en-US/docs/alexa/devconsole/launch-your-skill.html).

## Account-linking UI and QA

The login, Quick Connect, privacy and terms pages display Lexafin. The Jellyfin device list still identifies the client as `Alexa Jellyfin Bridge`. Changing the public name does not require a new skill, a new account link or a change to the endpoint.

The sign-in and Quick Connect form templates are in `src/oauth-ui.js` and use no external assets or scripts. Recoverable failures return an HTML page with a visible, accessible notice and no upstream response details. Administrator accounts remain blocked; a rejected fresh Jellyfin session is closed on a best-effort basis. The server address is preserved only when it passed the original URL normalization. Invalid OAuth requests and invalid CSRF remain HTTP errors.
