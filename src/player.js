import { random } from './crypto.js';
import { adjacent,ordered,unique } from './sequence.js';
const speech=text=>({outputSpeech:{type:'PlainText',text},shouldEndSession:true});
const ask=(text,reprompt)=>({outputSpeech:{type:'PlainText',text},reprompt:{outputSpeech:{type:'PlainText',text:reprompt}},shouldEndSession:false});
const examples='Diga, por exemplo, tocar aleatório ou tocar meus favoritos.';
const musicPrompt='O que você quer ouvir? '+examples;
const fail=(voice,text)=>voice?speech(text):{};
const stop=()=>({directives:[{type:'AudioPlayer.Stop'}]});
const intents={PlaySongIntent:['song','Audio'],PlayArtistIntent:['artist','MusicArtist'],PlayAlbumIntent:['album','MusicAlbum'],PlayPlaylistIntent:['playlist','Playlist'],ShufflePlaylistIntent:['playlist','Playlist'],ShuffleArtistIntent:['artist','MusicArtist'],ShuffleAlbumIntent:['album','MusicAlbum']};
export function createPlayer({codec}) {
 return async function player(envelope,jf,owner){const {request,context}=envelope;const voice=['LaunchRequest','IntentRequest'].includes(request.type);const device=context?.System?.device?.deviceId??'';if(!device)return fail(voice,'Dispositivo não identificado.');const currentToken=request.token??context?.AudioPlayer?.token;const old=codec.decode(currentToken,owner,device);const intent=request.intent?.name??request.type;const query=request.intent?.slots?.query?.value?.trim();const fresh=(sourceType,sourceId,mode='ordered')=>({sourceType,sourceId,mode,seed:random(16),sessionId:random(16)});
 function play(track,ctx,behavior='REPLACE_ALL',offset=0){const stream={url:jf.stream(track.Id),token:codec.encode({...ctx,trackId:track.Id},owner,device),offsetInMilliseconds:Math.max(0,Math.round(offset))};if(behavior==='ENQUEUE')stream.expectedPreviousToken=currentToken;return {...(voice?{shouldEndSession:true}:{}),directives:[{type:'AudioPlayer.Play',playBehavior:behavior,audioItem:{stream,metadata:{title:track.Name??'Música',subtitle:track.Artists?.join(', ')??''}}}]};}
 async function resolve(ctx){if(ctx.sourceType==='session')return ctx;const session=await jf.findSession(ctx.sessionId);return session?{...ctx,sourceType:'session',sourceId:session.Id,mode:'ordered'}:ctx;}
 async function advance(direction,behavior){if(!old)return fail(voice,'Não há reprodução ativa.');const ctx=await resolve(old);const next=adjacent(await jf.source(ctx),ctx,direction);return next?play(next,ctx,behavior):fail(voice,direction===1?'Fim da reprodução.':'Esta é a primeira faixa.');}
 if(request.type==='AudioPlayer.PlaybackNearlyFinished')return advance(1,'ENQUEUE');
 if(['AudioPlayer.PlaybackStarted','AudioPlayer.PlaybackStopped','AudioPlayer.PlaybackFinished'].includes(request.type)){if(old)try{await jf.report(request.type.endsWith('Started')?'start':'stop',old.trackId,request.offsetInMilliseconds??0);}catch{/* reporting cannot block playback */}return {};}
 if(request.type==='AudioPlayer.PlaybackFailed'||request.type==='SessionEndedRequest'||request.type==='System.ExceptionEncountered')return {};
 if(['AMAZON.PauseIntent','AMAZON.StopIntent','AMAZON.CancelIntent','PlaybackController.PauseCommandIssued'].includes(intent))return {...stop(),...(voice?{shouldEndSession:true}:{})};
 if(['AMAZON.NextIntent','PlaybackController.NextCommandIssued'].includes(intent))return advance(1,'REPLACE_ALL');
 if(['AMAZON.PreviousIntent','PlaybackController.PreviousCommandIssued'].includes(intent))return advance(-1,'REPLACE_ALL');
 if(['AMAZON.ResumeIntent','PlaybackController.PlayCommandIssued','AMAZON.RepeatIntent','AMAZON.StartOverIntent'].includes(intent)){if(!old)return fail(voice,'Não há reprodução para continuar.');const t=await jf.item(old.trackId);return play(t,old,'REPLACE_ALL',['AMAZON.RepeatIntent','AMAZON.StartOverIntent'].includes(intent)?0:context?.AudioPlayer?.offsetInMilliseconds??0);}
 if(['AMAZON.LoopOnIntent','AMAZON.LoopOffIntent','AMAZON.ShuffleOnIntent','AMAZON.ShuffleOffIntent'].includes(intent))return speech('Use embaralhar a biblioteca, álbum ou playlist para iniciar uma nova sequência. Alterar repetição durante a reprodução ainda não é suportado.');
 if(intent==='LaunchRequest'||intent==='AMAZON.HelpIntent')return ask(musicPrompt,examples);
 if(intent==='AMAZON.FallbackIntent')return ask('Não entendi o comando. '+musicPrompt,examples);
 if(intent==='AddSongIntent'||intent==='AddNextIntent'){
  if(!old||!query)return speech('Inicie uma reprodução e informe a música.');const added=await jf.search('Audio',query);if(!added)return speech('Não encontrei a música.');let ctx=await resolve(old);let list=ordered(await jf.source(ctx),ctx);if(list.some(t=>t.Id===added.Id))return speech('Essa faixa já faz parte da sequência.');const currentIndex=list.findIndex(t=>t.Id===old.trackId);if(currentIndex<0)return speech('A faixa atual não está mais na origem.');if(list.length>2000)return speech('A sequência é grande demais para editar nesta versão.');
  if(ctx.sourceType!=='session'){if(intent==='AddNextIntent')list.splice(currentIndex+1,0,added);else list.push(added);const playlistId=await jf.createSession(ctx.sessionId,list);ctx={...ctx,sourceType:'session',sourceId:playlistId,mode:'ordered'};}
  else {await jf.append(ctx.sourceId,added.Id);if(intent==='AddNextIntent'){const updated=await jf.source(ctx);const entry=updated.find(t=>t.Id===added.Id);if(!entry?.PlaylistItemId)return speech('Adicionei ao final, mas esta versão do Jellyfin não forneceu a referência para mover a faixa.');await jf.move(ctx.sourceId,entry.PlaylistItemId,currentIndex+1);}}
  const next=adjacent(await jf.source(ctx),ctx);return next?play(next,ctx,'REPLACE_ENQUEUED'):speech('Música adicionada.');
 }
 let ctx;if(intent==='PlayRandomIntent')ctx=fresh('library',undefined,'shuffle');else if(intent==='PlayFavoritesIntent'||intent==='ShuffleFavoritesIntent')ctx=fresh('favorites',undefined,intent.startsWith('Shuffle')?'shuffle':'ordered');else if(intent==='InstantMixIntent'){if(!query)return speech('Qual música devo usar para o mix?');const t=await jf.search('Audio',query);if(!t)return speech('Não encontrei a música.');const list=unique(await jf.mix(t.Id));if(!list.length)return speech('O Jellyfin não encontrou músicas relacionadas.');ctx=fresh('session',undefined);ctx.sourceId=await jf.createSession(ctx.sessionId,list);}else if(intents[intent]){if(!query)return speech('Informe o nome.');const [type,kind]=intents[intent];const t=await jf.search(kind,query);if(!t)return speech('Não encontrei na biblioteca.');ctx=fresh(type,t.Id,intent.startsWith('Shuffle')?'shuffle':'ordered');}else return fail(voice,'Não entendi o comando.');
 const first = adjacent(await jf.source(ctx), ctx);
 if (first) return play(first, ctx);
 if (ctx.sourceType === 'favorites') {
   return ask(
     'Não encontrei músicas favoritas nesta conta. Marque uma música com o coração no Jellyfin ou diga: tocar aleatório.',
     'Para ouvir outras músicas, diga: tocar aleatório.'
   );
 }
 return speech('Não encontrei músicas.');
 };
}
