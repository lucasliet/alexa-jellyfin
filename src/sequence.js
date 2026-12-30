import { createHash } from 'node:crypto';
export const rank=(seed,id)=>`${createHash('sha256').update(`${seed}:${id}`).digest('hex')}:${id}`;
export function adjacent(items,context,direction=1) {
 if(context.mode==='shuffle') { const cursor=context.trackId?rank(context.seed,context.trackId):null; let best=null, bestRank=null; for(const t of items) { const r=rank(context.seed,t.Id); if(cursor&&(direction===1?r<=cursor:r>=cursor)) continue; if(bestRank===null||(direction===1?r<bestRank:r>bestRank)){best=t;bestRank=r;} } return best; }
 const i=context.trackId?items.findIndex(t=>t.Id===context.trackId):-1;
 if(context.trackId&&i<0)return null;
 return items[i+direction]??null;
}
export function unique(items) {return [...new Map(items.filter(t=>t?.Id&&(!t.Type||t.Type==='Audio')).map(t=>[t.Id,t])).values()];}
export function ordered(items,ctx) { const list=unique(items); return ctx.mode==='shuffle'?list.sort((a,b)=>{const x=rank(ctx.seed,a.Id),y=rank(ctx.seed,b.Id);return x<y?-1:x>y?1:0;}):list; }
