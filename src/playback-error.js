// Only emit fixed error categories and safe numeric HTTP statuses. Never log
// upstream bodies, URLs, exception messages or playback/session tokens.
export function playbackError(error) {
  const message = error instanceof Error ? error.message : '';
  const http = /^Jellyfin HTTP ([1-5]\d\d)$/.exec(message);
  if (http) {
    const status = Number(http[1]);
    const hint = status === 401 ? 'O Jellyfin recusou a autenticação. Verifique a vinculação da conta.'
      : status === 403 ? 'A conta Jellyfin não tem permissão para esta operação.'
      : status === 404 ? 'O recurso solicitado não foi encontrado no Jellyfin.'
      : status >= 500 ? 'O servidor Jellyfin retornou um erro. Tente novamente mais tarde.'
      : 'O Jellyfin recusou o comando. Verifique a versão e a configuração do servidor.';
    return {code: `JELLYFIN_HTTP_${status}`, message: hint};
  }
  if (message === 'Jellyfin timeout' || error?.code === 'ETIMEDOUT') return {code: 'JELLYFIN_TIMEOUT', message: 'O Jellyfin demorou demais para responder. Tente novamente.'};
  if (['ENOTFOUND','EAI_AGAIN','ECONNREFUSED','ECONNRESET'].includes(error?.code)) return {code: 'JELLYFIN_CONNECTION', message: 'Não consegui conectar ao Jellyfin. Verifique o endereço e a conexão do servidor.'};
  if (message === 'Library too large for this version') return {code: 'LIBRARY_LIMIT', message: 'A biblioteca é grande demais para esta consulta. Tente um artista, álbum ou playlist.'};
  return {code: 'UNEXPECTED_ERROR', message: 'Não foi possível completar o comando. Verifique seu servidor Jellyfin.'};
}
