import { jsonRequest,normalizeServer } from './net.js';
import { unique } from './sequence.js';
const id=x=>encodeURIComponent(x);
export class Jellyfin {
 constructor({server,userId,token,deviceId},request=jsonRequest) {Object.assign(this,{server:normalizeServer(server),userId,token,deviceId,request});}
 api(path,options={}) { const auth=`MediaBrowser Client="Alexa Jellyfin Bridge", Device="Alexa", DeviceId="${encodeURIComponent(this.deviceId)}", Version="0.2.0"${this.token?`, Token="${encodeURIComponent(this.token)}"`:""}`; return this.request(this.server,path,{...options,headers:{Authorization:auth}}); }
 async login(username,password){return this.api('Users/AuthenticateByName',{method:'POST',body:{Username:username,Pw:password}});}
 async quickStart(){return this.api('QuickConnect/Initiate',{method:'POST'});}
 async quickStatus(secret){return this.api('QuickConnect/Connect',{query:{secret}});}
 async logout(){return this.api('Sessions/Logout',{method:'POST'});}
 async quickFinish(secret){return this.api('Users/AuthenticateWithQuickConnect',{method:'POST',body:{Secret:secret}});}
 async item(trackId){return this.api(`Items/${id(trackId)}`,{query:{userId:this.userId}});}
 async search(type,query){ const data=await this.api('Items',{query:{userId:this.userId,recursive:true,includeItemTypes:type,searchTerm:query,limit:15,enableImages:false}}); const items=(data?.Items??[]).filter(t=>!(type==='Playlist'&&t.Name?.startsWith('Alexa session '))); const norm=s=>s?.normalize('NFD').replace(/\p{Diacritic}/gu,'').toLowerCase(); return items.find(t=>norm(t.Name)===norm(query))??items[0]; }
 async all(path,query){const items=[];const limit=500; for(let startIndex=0;startIndex<50000;startIndex+=limit){const result=await this.api(path,{query:{...query,userId:this.userId,startIndex,limit,enableImages:false,enableUserData:false}});const page=result?.Items??[];items.push(...page);if(page.length<limit||items.length>=result.TotalRecordCount)return items;}throw Error('Library too large for this version');}
 async source(ctx){const q={recursive:true,includeItemTypes:'Audio',sortBy:'SortName',sortOrder:'Ascending'}; switch(ctx.sourceType){case 'song':return [await this.item(ctx.sourceId)];case 'session':case 'playlist':return unique(await this.all(`Playlists/${id(ctx.sourceId)}/Items`,{}));case 'album':Object.assign(q,{parentId:ctx.sourceId,sortBy:'ParentIndexNumber,IndexNumber,SortName'});break;case 'artist':q.artistIds=ctx.sourceId;break;case 'favorites':q.isFavorite=true;break;} return unique(await this.all('Items',q));}
 async findSession(sessionId){const name=`Alexa session ${sessionId}`;const result=await this.api('Items',{query:{userId:this.userId,recursive:true,includeItemTypes:'Playlist',searchTerm:name,limit:20}});return result?.Items?.find(x=>x.Name===name);}
 async createSession(sessionId,items){const result=await this.api('Playlists',{method:'POST',body:{Name:`Alexa session ${sessionId}`,Ids:items.map(t=>t.Id),UserId:this.userId,MediaType:'Audio',IsPublic:false}});if(!result?.Id)throw Error('Playlist creation failed');return result.Id;}
 async append(playlistId,trackId){return this.api(`Playlists/${id(playlistId)}/Items`,{method:'POST',query:{ids:trackId,userId:this.userId}});}
 async move(playlistId,entryId,newIndex){return this.api(`Playlists/${id(playlistId)}/Items/${id(entryId)}/Move/${newIndex}`,{method:'POST'});}
 async mix(trackId){const result=await this.api(`Items/${id(trackId)}/InstantMix`,{query:{userId:this.userId,limit:100}});return unique(result?.Items??[]);}
 stream(trackId){const u=new URL(`Audio/${id(trackId)}/stream.mp3`,`${this.server}/`);u.search=new URLSearchParams({static:'false',audioCodec:'mp3',audioBitRate:'192000',audioChannels:'2',ApiKey:this.token});return u.href;}
 report(kind,trackId,offset=0){const path=kind==='start'?'Sessions/Playing':kind==='stop'?'Sessions/Playing/Stopped':'Sessions/Playing/Progress';return this.api(path,{method:'POST',body:{ItemId:trackId,PositionTicks:Math.max(0,Math.round(offset))*10000,CanSeek:true,PlayMethod:'Transcode'}});}
}
