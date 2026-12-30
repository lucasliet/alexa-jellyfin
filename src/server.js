import express from 'express';
import Alexa from 'ask-sdk-core';
import adapterModule from 'ask-sdk-express-adapter';
import {rateLimit} from 'express-rate-limit';
import {createDB} from './db.js';
import {makeCodec} from './crypto.js';
import {installOAuth,connectionFor} from './oauth.js';
import {Jellyfin} from './jellyfin.js';
import {createPlayer} from './player.js';
const required=name=>{const value=process.env[name];if(!value)throw Error(`Missing ${name}`);return value;};
const key=Buffer.from(required('TOKEN_ENCRYPTION_KEY'),'hex');const playbackKey=Buffer.from(required('PLAYBACK_SIGNING_KEY'),'hex');if(key.length!==32||playbackKey.length!==32||key.equals(playbackKey))throw Error('Provide two separate 32-byte hex keys');
const publicUrl=new URL(required('PUBLIC_URL'));if(publicUrl.protocol!=='https:'||publicUrl.port||publicUrl.pathname!=='/'||publicUrl.username||publicUrl.password||publicUrl.search||publicUrl.hash)throw Error('PUBLIC_URL must be HTTPS origin');
const config={key,clientId:required('OAUTH_CLIENT_ID'),clientSecret:required('OAUTH_CLIENT_SECRET'),redirects:new Set(required('ALEXA_REDIRECT_URIS').split(',').map(s=>s.trim()))};for(const r of config.redirects){const u=new URL(r);if(u.protocol!=='https:'||u.username||u.password||u.hash)throw Error('Invalid redirect configuration');}
const pool=await createDB(required('DATABASE_URL'));const player=createPlayer({codec:makeCodec(playbackKey)});const skillId=required('ALEXA_SKILL_ID');const app=express();app.disable('x-powered-by');app.set('trust proxy',Number(process.env.TRUST_PROXY_HOPS??1));
const skill=Alexa.SkillBuilders.custom().withSkillId(skillId).addRequestHandlers({canHandle:()=>true,async handle({requestEnvelope:e}){const user=e.context?.System?.user??e.session?.user;const voice=['IntentRequest','LaunchRequest'].includes(e.request.type);try{if(e.request.type==='AlexaSkillEvent.SkillDisabled'){if(user?.userId)await pool.query('DELETE FROM connections WHERE alexa_user=$1',[user.userId]);return {};}const access=user?.accessToken??e.request?.body?.accessToken;const c=await connectionFor(pool,access,key,user?.userId);if(e.request.type.startsWith('AlexaSkillEvent.'))return {};if(!c)return voice?{card:{type:'LinkAccount'},outputSpeech:{type:'PlainText',text:'Vincule seu Jellyfin no aplicativo Alexa.'},shouldEndSession:true}:{};return await player(e,new Jellyfin(c),c.id);}catch(err){console.error('Skill operation failed:',err.name);return voice?{outputSpeech:{type:'PlainText',text:'Não foi possível completar o comando. Verifique seu servidor Jellyfin.'},shouldEndSession:true}:{};}}}).create();
const {ExpressAdapter}=adapterModule;app.post('/alexa',...new ExpressAdapter(skill,true,true).getRequestHandlers());
app.use(express.urlencoded({extended:false,limit:'16kb'}));
// Express 4 does not forward rejected async handlers automatically.
const safeApp={get:(path,...handlers)=>app.get(path,...handlers.map(wrap)),post:(path,...handlers)=>app.post(path,...handlers.map(wrap))};function wrap(fn){return (req,res,next)=>Promise.resolve().then(()=>fn(req,res,next)).catch(next);}
const limiter=rateLimit({windowMs:60000,limit:30,standardHeaders:true,legacyHeaders:false});installOAuth(safeApp,{pool,config,limiter});
app.get('/health',wrap(async(_req,res)=>{await pool.query('SELECT 1');res.json({status:'ok'});}));
app.get('/',(_req,res)=>res.type('text').send('Alexa Jellyfin Bridge — configure pelo aplicativo Alexa.'));
const contact=required('PRIVACY_CONTACT');
app.get('/privacy',(_req,res)=>res.type('text').send(`Política de privacidade preliminar — confirme antes de publicar.\nArmazenamos URL do servidor, identificadores, token Jellyfin criptografado e credenciais OAuth derivadas. Não armazenamos senhas ou áudio. O token de reprodução Jellyfin é enviado à Amazon na URL do áudio. O Jellyfin armazena o histórico e playlists de sessão. Para exclusão ou dúvidas: ${contact}. Desativar a skill revoga os vínculos locais quando o evento é recebido; revogue também o dispositivo Alexa Jellyfin no Jellyfin.`));
app.get('/terms',(_req,res)=>res.type('text').send(`Termos preliminares — confirme antes de publicar. Integração independente, sem afiliação com Jellyfin ou Amazon. Use apenas conteúdo que você tem direito de acessar. O servidor Jellyfin deve estar publicamente acessível por HTTPS. Contato: ${contact}.`));
app.use((err,_req,res,_next)=>{console.error('HTTP operation failed:',err.name);if(!res.headersSent)res.status(500).type('text').send('Internal error');});
const timer=setInterval(()=>{pool.query('DELETE FROM auth_flows WHERE expires_at<now(); DELETE FROM auth_codes WHERE expires_at<now(); DELETE FROM oauth_tokens WHERE refresh_expires_at<now(); DELETE FROM connections c WHERE NOT EXISTS (SELECT 1 FROM auth_codes a WHERE a.connection_id=c.id) AND NOT EXISTS (SELECT 1 FROM oauth_tokens t WHERE t.connection_id=c.id) AND c.created_at<now()-interval \'15 minutes\'').catch(()=>console.error('Auth cleanup failed'));},3600000);timer.unref();
const server=app.listen(Number(process.env.PORT??3000),'0.0.0.0',()=>console.log('Alexa Jellyfin bridge ready'));process.on('SIGTERM',()=>{server.close(()=>pool.end());});
