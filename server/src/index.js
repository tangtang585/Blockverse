import { Server, Room } from 'colyseus';
import { WebSocketTransport } from '@colyseus/ws-transport';
import { Schema, MapSchema, type } from '@colyseus/schema';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { z } from 'zod';
import http from 'node:http';
import { randomUUID, randomBytes, createHash, timingSafeEqual } from 'node:crypto';

class Player extends Schema {
  constructor(){super();this.x=0;this.z=0;this.nickname='Guest';}
}
type('number')(Player.prototype,'x');
type('number')(Player.prototype,'z');
type('string')(Player.prototype,'nickname');

class WorldState extends Schema {
  constructor(){super();this.players=new MapSchema();}
}
type({map:Player})(WorldState.prototype,'players');

const onlinePlayers = new Map();
class WorldRoom extends Room {
  maxClients=24;
  onCreate(){this.setState(new WorldState());this.onMessage('move',(client,data)=>{const p=this.state.players.get(client.sessionId);if(!p||!data)return;p.x=Math.max(-22,Math.min(22,Number(data.x)||0));p.z=Math.max(-22,Math.min(22,Number(data.z)||0));});this.onMessage('nickname',(client,data)=>{const p=this.state.players.get(client.sessionId);if(p&&typeof data?.nickname==='string')p.nickname=data.nickname.slice(0,20);});}
  onJoin(client,options){const p=new Player();p.nickname=typeof options?.nickname==='string'?options.nickname.slice(0,20):'Guest';this.state.players.set(client.sessionId,p);onlinePlayers.set(client.sessionId,{id:client.sessionId,nickname:p.nickname});}
  onLeave(client){this.state.players.delete(client.sessionId);onlinePlayers.delete(client.sessionId);}
}

const studioWorld = { name:'Untitled World', parts:[], gui:[], updatedAt:new Date().toISOString() };
const publishedGames = new Map();
const supabaseUrl=(process.env.SUPABASE_URL||'').replace(/\/$/,'');
const supabaseServiceKey=process.env.SUPABASE_SERVICE_ROLE_KEY||'';
const hasPersistentGameStore=!!(supabaseUrl&&supabaseServiceKey);
async function databaseRequest(path,options={}){
  if(!hasPersistentGameStore)throw new Error('Permanent publishing needs SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY on Render.');
  const response=await fetch(supabaseUrl+'/rest/v1/'+path,{...options,headers:{apikey:supabaseServiceKey,Authorization:'Bearer '+supabaseServiceKey,'Content-Type':'application/json',Prefer:'return=representation',...(options.headers||{})}});
  const body=await response.text();
  if(!response.ok)throw new Error('Database request failed ('+response.status+'): '+body.slice(0,240));
  return body?JSON.parse(body):[];
}

const robloxOAuthStates=new Map();
const robloxOAuthClientId=process.env.ROBLOX_OAUTH_CLIENT_ID||'';
const robloxOAuthClientSecret=process.env.ROBLOX_OAUTH_CLIENT_SECRET||'';
const robloxOAuthRedirectUri=process.env.ROBLOX_OAUTH_REDIRECT_URI||'';
async function getBlockverseUser(req){
  const header=req.headers.authorization||'';
  const accessToken=header.startsWith('Bearer ')?header.slice(7):'';
  if(!accessToken||!supabaseUrl||!supabaseServiceKey)return null;
  const response=await fetch(supabaseUrl+'/auth/v1/user',{headers:{apikey:supabaseServiceKey,Authorization:'Bearer '+accessToken}});
  if(!response.ok)return null;
  const user=await response.json();
  return typeof user.id==='string'?user:null;
}
function robloxOAuthReady(){
  return !!(robloxOAuthClientId&&robloxOAuthClientSecret&&robloxOAuthRedirectUri&&hasPersistentGameStore);
}

const clamp = (n,min,max) => Math.max(min,Math.min(max,Number.isFinite(Number(n))?Number(n):0));
function cleanPart(input, existing={}) {
  const source={...existing,...(input||{})};
  const position=source.position||{};
  const size=source.size||{};
  const color=typeof source.color==='string'&&/^#[0-9a-fA-F]{6}$/.test(source.color)?source.color:'#7c83ff';
  return {
    id:typeof source.id==='string'&&source.id.length<80?source.id:randomUUID(),
    name:typeof source.name==='string'?source.name.slice(0,40):'Part',
    position:{x:clamp(position.x,-100,100),y:clamp(position.y,-10,100),z:clamp(position.z,-100,100)},
    size:{x:clamp(size.x??2,.2,20),y:clamp(size.y??2,.2,20),z:clamp(size.z??2,.2,20)},
    color
  };
}
function cleanWorld(input) {
  const parts=Array.isArray(input?.parts)?input.parts.slice(0,300).map(p=>cleanPart(p)):studioWorld.parts;
  studioWorld.name=typeof input?.name==='string'?input.name.slice(0,60):studioWorld.name;
  studioWorld.parts=parts;
  const gui=Array.isArray(input?.gui)?input.gui.slice(0,100):studioWorld.gui;
  studioWorld.gui=gui.map(item=>({id:typeof item.id==='string'?item.id.slice(0,80):randomUUID(),type:['frame','label','button'].includes(item.type)?item.type:'label',name:typeof item.name==='string'?item.name.slice(0,40):'UI Object',text:typeof item.text==='string'?item.text.slice(0,100):'',x:clamp(item.x,0,100),y:clamp(item.y,0,100),w:clamp(item.w,2,100),h:clamp(item.h,2,100),font:clamp(item.font??16,8,48),bg:typeof item.bg==='string'&&/^#[0-9a-fA-F]{6}$/.test(item.bg)?item.bg:'#26364f',fg:typeof item.fg==='string'&&/^#[0-9a-fA-F]{6}$/.test(item.fg)?item.fg:'#ffffff'}));
  studioWorld.updatedAt=new Date().toISOString();
  return studioWorld;
}
function toolText(value){return {content:[{type:'text',text:JSON.stringify(value)}]};}
function makeMcpServer(){
  const mcp=new McpServer({name:'blockverse-studio',version:'0.2.0'},{capabilities:{tools:{}}});
  mcp.registerTool('get_studio_world',{
    description:'Read the current BLOCKVERSE Studio world and all its parts.',
    inputSchema:{}
  },async()=>toolText(studioWorld));
  mcp.registerTool('create_part',{
    description:'Create a bounded 3D block in the shared BLOCKVERSE Studio world.',
    inputSchema:{
      name:z.string().max(40).optional(),
      x:z.number().min(-100).max(100).optional(),y:z.number().min(-10).max(100).optional(),z:z.number().min(-100).max(100).optional(),
      width:z.number().min(.2).max(20).optional(),height:z.number().min(.2).max(20).optional(),depth:z.number().min(.2).max(20).optional(),
      color:z.string().regex(/^#[0-9a-fA-F]{6}$/).optional()
    }
  },async(args)=>{
    if(studioWorld.parts.length>=300)return toolText({error:'World part limit reached (300).'});
    const part=cleanPart({name:args.name,position:{x:args.x??0,y:args.y??1,z:args.z??0},size:{x:args.width??2,y:args.height??2,z:args.depth??2},color:args.color});
    studioWorld.parts.push(part);studioWorld.updatedAt=new Date().toISOString();return toolText({created:part});
  });
  mcp.registerTool('update_part',{
    description:'Update the name, position, size, or color of an existing BLOCKVERSE Studio part.',
    inputSchema:{
      id:z.string().min(1).max(80),name:z.string().max(40).optional(),
      x:z.number().min(-100).max(100).optional(),y:z.number().min(-10).max(100).optional(),z:z.number().min(-100).max(100).optional(),
      width:z.number().min(.2).max(20).optional(),height:z.number().min(.2).max(20).optional(),depth:z.number().min(.2).max(20).optional(),
      color:z.string().regex(/^#[0-9a-fA-F]{6}$/).optional()
    }
  },async(args)=>{
    const i=studioWorld.parts.findIndex(p=>p.id===args.id);if(i<0)return toolText({error:'Part not found.'});
    const p=studioWorld.parts[i];
    studioWorld.parts[i]=cleanPart({
      ...p,name:args.name??p.name,
      position:{x:args.x??p.position.x,y:args.y??p.position.y,z:args.z??p.position.z},
      size:{x:args.width??p.size.x,y:args.height??p.size.y,z:args.depth??p.size.z},
      color:args.color??p.color
    },p);
    studioWorld.updatedAt=new Date().toISOString();return toolText({updated:studioWorld.parts[i]});
  });
  mcp.registerTool('delete_part',{
    description:'Delete one part from the BLOCKVERSE Studio world by its ID.',
    inputSchema:{id:z.string().min(1).max(80)}
  },async({id})=>{
    const before=studioWorld.parts.length;studioWorld.parts=studioWorld.parts.filter(p=>p.id!==id);
    studioWorld.updatedAt=new Date().toISOString();return toolText({deleted:before!==studioWorld.parts.length,id});
  });
  mcp.registerTool('list_online_players',{
    description:'List player nicknames and session IDs currently connected to the public world.',
    inputSchema:{}
  },async()=>toolText({count:onlinePlayers.size,players:[...onlinePlayers.values()]}));
  return mcp;
}

const sessions=new Map();
const publishAttempts=new Map();
const authLoginAttempts=new Map();
const mcpToken=process.env.MCP_API_TOKEN||'';
function authorized(req){
  const header=req.headers.authorization||'';
  const supplied=header.startsWith('Bearer ')?header.slice(7):'';
  if(!mcpToken||!supplied)return false;
  const a=Buffer.from(supplied),b=Buffer.from(mcpToken);
  return a.length===b.length&&timingSafeEqual(a,b);
}
function sendJson(res,status,data){res.writeHead(status,{'content-type':'application/json; charset=utf-8','cache-control':'no-store'});res.end(JSON.stringify(data));}
async function readBody(req){
  const chunks=[];let size=0;
  for await(const chunk of req){size+=chunk.length;if(size>1024*1024)throw new Error('Request too large');chunks.push(chunk);}
  return JSON.parse(Buffer.concat(chunks).toString('utf8')||'{}');
}
async function handleHttp(req,res){
  res.setHeader('Access-Control-Allow-Origin','*');
  res.setHeader('Access-Control-Allow-Methods','GET, POST, OPTIONS, DELETE');
  res.setHeader('Access-Control-Allow-Headers','Authorization, Content-Type, apikey, MCP-Protocol-Version, MCP-Session-Id');
  res.setHeader('Access-Control-Expose-Headers','MCP-Session-Id, MCP-Protocol-Version');
  if(req.method==='OPTIONS'){res.writeHead(204);return res.end();}
  const url=new URL(req.url||'/', 'http://localhost');
  if(url.pathname==='/health'&&req.method==='GET')return sendJson(res,200,{ok:true,service:'blockverse-multiplayer',mcp:'/mcp'});


  if(url.pathname==='/api/auth/login'&&req.method==='POST'){
    const now=Date.now();
    const ip=(req.headers['x-forwarded-for']||req.socket.remoteAddress||'unknown').toString().split(',')[0].trim();
    const recent=(authLoginAttempts.get(ip)||[]).filter(t=>now-t<15*60*1000);
    if(recent.length>=8)return sendJson(res,429,{error:'Too many login attempts. Please wait a little and try again.'});
    recent.push(now);authLoginAttempts.set(ip,recent);
    try{
      const body=await readBody(req);
      const username=typeof body.username==='string'?body.username.trim().toLowerCase():'';
      const password=typeof body.password==='string'?body.password:'';
      const anonKey=typeof req.headers.apikey==='string'?req.headers.apikey:'';
      if(!/^[a-z0-9_]{3,20}$/.test(username)||password.length<8||password.length>128||!anonKey){
        return sendJson(res,400,{error:'Enter a valid username and password.'});
      }
      const matches=await databaseRequest('blockverse_profiles?select=email&username=eq.'+encodeURIComponent(username)+'&limit=1');
      const email=matches[0]?.email||('unknown-'+randomUUID()+'@invalid.blockverse.local');
      const authResponse=await fetch(supabaseUrl+'/auth/v1/token?grant_type=password',{
        method:'POST',
        headers:{apikey:anonKey,'Content-Type':'application/json'},
        body:JSON.stringify({email,password})
      });
      const authData=await authResponse.json().catch(()=>({}));
      if(!authResponse.ok||!authData.access_token||!authData.refresh_token){
        return sendJson(res,401,{error:'Invalid username or password.'});
      }
      return sendJson(res,200,{access_token:authData.access_token,refresh_token:authData.refresh_token,expires_in:authData.expires_in,token_type:authData.token_type,user:authData.user});
    }catch(error){
      console.error('Username login failed:',error.message);
      return sendJson(res,503,{error:'Login is temporarily unavailable. Please try again.'});
    }
  }

  if(url.pathname==='/api/roblox/oauth/start'&&req.method==='POST'){
    if(!robloxOAuthReady())return sendJson(res,503,{error:'Roblox OAuth is not configured on the server.'});
    const body=await readBody(req);
    const flow=body.flow==='login'?'login':'link';
    if(flow==='login'&&!process.env.BLOCKVERSE_WEB_URL)return sendJson(res,503,{error:'Blockverse sign-in redirect is not configured.'});
    const user=flow==='link'?await getBlockverseUser(req):null;
    if(flow==='link'&&!user)return sendJson(res,401,{error:'Sign in to Blockverse before linking Roblox.'});
    const now=Date.now();
    for(const [key,value] of robloxOAuthStates)if(value.expiresAt<now)robloxOAuthStates.delete(key);
    if(robloxOAuthStates.size>=1000)return sendJson(res,503,{error:'Too many pending authorization attempts. Try again shortly.'});
    const state=randomBytes(32).toString('hex');
    const verifier=randomBytes(48).toString('base64url');
    const challenge=createHash('sha256').update(verifier).digest('base64url');
    robloxOAuthStates.set(state,{userId:user?.id||null,flow,verifier,expiresAt:now+10*60*1000});
    const authorize=new URL('https://apis.roblox.com/oauth/v1/authorize');
    authorize.searchParams.set('client_id',robloxOAuthClientId);
    authorize.searchParams.set('redirect_uri',robloxOAuthRedirectUri);
    authorize.searchParams.set('response_type','code');
    authorize.searchParams.set('scope','openid profile');
    authorize.searchParams.set('state',state);
    authorize.searchParams.set('code_challenge',challenge);
    authorize.searchParams.set('code_challenge_method','S256');
    return sendJson(res,200,{authorizationUrl:authorize.toString()});
  }
  if(url.pathname==='/api/roblox/oauth/callback'&&req.method==='GET'){
    if(!robloxOAuthReady())return sendJson(res,503,{error:'Roblox OAuth is not configured on the server.'});
    const state=url.searchParams.get('state')||'';
    const pending=robloxOAuthStates.get(state);
    if(!pending||pending.expiresAt<Date.now())return sendJson(res,400,{error:'Link request expired or invalid. Start again from Blockverse.'});
    robloxOAuthStates.delete(state);
    const code=url.searchParams.get('code')||'';
    if(!code)return sendJson(res,400,{error:'Roblox authorization was not completed.'});
    try{
      const tokenResponse=await fetch('https://apis.roblox.com/oauth/v1/token',{
        method:'POST',
        headers:{'content-type':'application/x-www-form-urlencoded'},
        body:new URLSearchParams({
          grant_type:'authorization_code',
          code,
          code_verifier:pending.verifier,
          client_id:robloxOAuthClientId,
          client_secret:robloxOAuthClientSecret,
          redirect_uri:robloxOAuthRedirectUri
        })
      });
      if(!tokenResponse.ok)return sendJson(res,502,{error:'Roblox token exchange failed.'});
      const tokenData=await tokenResponse.json();
      if(typeof tokenData.access_token!=='string')return sendJson(res,502,{error:'Roblox did not return an access token.'});
      const profileResponse=await fetch('https://apis.roblox.com/oauth/v1/userinfo',{headers:{Authorization:'Bearer '+tokenData.access_token}});
      if(!profileResponse.ok)return sendJson(res,502,{error:'Could not verify the Roblox account.'});
      const profile=await profileResponse.json();
      const robloxUserId=String(profile.sub||'');
      const username=String(profile.preferred_username||profile.nickname||'').slice(0,32);
      if(!/^\d+$/.test(robloxUserId)||!username)return sendJson(res,502,{error:'Roblox returned an invalid account profile.'});
      const recordBase={
        roblox_user_id:robloxUserId,
        username,
        display_name:String(profile.name||profile.nickname||username).slice(0,64),
        profile_url:typeof profile.profile==='string'?profile.profile:'https://www.roblox.com/users/'+robloxUserId+'/profile',
        avatar_url:typeof profile.picture==='string'?profile.picture:null,
        linked_at:new Date().toISOString()
      };
      if(pending.flow==='login'){
        const existing=await databaseRequest('roblox_account_links?select=user_id&roblox_user_id=eq.'+encodeURIComponent(robloxUserId)+'&limit=1');
        let blockverseUserId=existing[0]?.user_id||null;
        if(!blockverseUserId){
          const syntheticEmail='roblox_'+robloxUserId+'@accounts.blockverse.invalid';
          const generatedUsername='rbx_'+randomBytes(6).toString('hex');
          const generatedPassword=randomBytes(48).toString('base64url');
          const createResponse=await fetch(supabaseUrl+'/auth/v1/admin/users',{
            method:'POST',
            headers:{apikey:supabaseServiceKey,Authorization:'Bearer '+supabaseServiceKey,'Content-Type':'application/json'},
            body:JSON.stringify({email:syntheticEmail,password:generatedPassword,email_confirm:true,user_metadata:{username:generatedUsername}})
          });
          const created=await createResponse.json().catch(()=>({}));
          if(!createResponse.ok||typeof created.id!=='string')throw new Error('Could not create the Blockverse account for this Roblox identity.');
          blockverseUserId=created.id;
          await databaseRequest('roblox_account_links?on_conflict=user_id',{
            method:'POST',
            headers:{Prefer:'resolution=merge-duplicates,return=representation'},
            body:JSON.stringify({...recordBase,user_id:blockverseUserId})
          });
        }
        const profiles=await databaseRequest('blockverse_profiles?select=email&user_id=eq.'+encodeURIComponent(blockverseUserId)+'&limit=1');
        const accountEmail=profiles[0]?.email;
        if(!accountEmail)throw new Error('The Blockverse profile for this Roblox account is not ready.');
        const destination=process.env.BLOCKVERSE_WEB_URL;
        const linkResponse=await fetch(supabaseUrl+'/auth/v1/admin/generate_link',{
          method:'POST',
          headers:{apikey:supabaseServiceKey,Authorization:'Bearer '+supabaseServiceKey,'Content-Type':'application/json'},
          body:JSON.stringify({type:'magiclink',email:accountEmail,options:{redirectTo:destination}})
        });
        const linkData=await linkResponse.json().catch(()=>({}));
        if(!linkResponse.ok||typeof linkData.action_link!=='string')throw new Error('Could not start the secure Blockverse sign-in redirect.');
        res.writeHead(302,{Location:linkData.action_link,'Cache-Control':'no-store'});
        return res.end();
      }
      const record={...recordBase,user_id:pending.userId};
      await databaseRequest('roblox_account_links?on_conflict=user_id',{
        method:'POST',
        headers:{Prefer:'resolution=merge-duplicates,return=representation'},
        body:JSON.stringify(record)
      });
      const destination=process.env.BLOCKVERSE_WEB_URL;
      if(destination){
        const redirect=new URL(destination);
        redirect.searchParams.set('roblox_linked','1');
        res.writeHead(302,{Location:redirect.toString(),'Cache-Control':'no-store'});
        return res.end();
      }
      return sendJson(res,200,{linked:true,username,robloxUserId});
    }catch(error){
      console.error('Roblox account link failed:',error.message);
      return sendJson(res,409,{error:'This Roblox account may already be linked, or the link could not be saved.'});
    }
  }
  if(url.pathname==='/api/roblox/link'&&(req.method==='GET'||req.method==='DELETE')){
    const user=await getBlockverseUser(req);
    if(!user)return sendJson(res,401,{error:'Sign in to Blockverse first.'});
    try{
      if(req.method==='DELETE'){
        await databaseRequest('roblox_account_links?user_id=eq.'+encodeURIComponent(user.id),{method:'DELETE'});
        return sendJson(res,200,{unlinked:true});
      }
      const rows=await databaseRequest('roblox_account_links?select=roblox_user_id,username,display_name,profile_url,avatar_url,linked_at&user_id=eq.'+encodeURIComponent(user.id)+'&limit=1');
      return sendJson(res,200,{linked:rows.length>0,account:rows[0]||null});
    }catch(error){console.error(error);return sendJson(res,503,{error:'Could not load the Roblox link.'});}
  }


  if(url.pathname==='/api/roblox/marketplace'&&req.method==='GET'){
    const catalog=url.searchParams.get('catalog')||'avatar';
    const category=url.searchParams.get('category')|| (catalog==='avatar'?'11':'7');
    const keyword=(url.searchParams.get('keyword')||'').trim().slice(0,80);
    const limit=Math.max(10,Math.min(30,Number(url.searchParams.get('limit'))||30));
    const cursor=(url.searchParams.get('cursor')||'').slice(0,500);
    const blocked=/\\b(gun|guns|firearm|weapon|weapons|ammo|ammunition|knife|knives|sword|swords|explosive|explosives|bomb|bombs|grenade|grenades|taser|pepper\\s*spray)\\b/i;
    if(blocked.test(keyword))return sendJson(res,400,{error:'That search is not available in Blockverse Marketplace.'});
    try{
      let endpoint,params=new URLSearchParams();
      if(catalog==='avatar'){
        const allowed=new Set(['3','4','11','12']);
        if(!allowed.has(category))return sendJson(res,400,{error:'Unsupported Avatar Shop category.'});
        endpoint='https://catalog.roblox.com/v1/search/items/details';
        params.set('Category',category);params.set('Limit',String(limit));params.set('SortType','0');
        if(keyword)params.set('Keyword',keyword);if(cursor)params.set('Cursor',cursor);
      }else if(catalog==='creator'){
        const allowed=new Set(['7','8','9']);
        if(!allowed.has(category))return sendJson(res,400,{error:'Unsupported Creator Store category.'});
        endpoint='https://search.roblox.com/catalog/json';
        params.set('CatalogContext','2');params.set('Category',category);params.set('ResultsPerPage',String(limit));params.set('PageNumber','1');
        if(keyword)params.set('Keyword',keyword);
      }else return sendJson(res,400,{error:'catalog must be avatar or creator'});
      const upstream=await fetch(endpoint+'?'+params.toString(),{headers:{Accept:'application/json','User-Agent':'Blockverse/1.0 (Roblox catalog discovery)'}});
      if(!upstream.ok)return sendJson(res,502,{error:'Roblox catalog returned HTTP '+upstream.status+'.'});
      const raw=await upstream.json();
      const source=Array.isArray(raw.data)?raw.data:(Array.isArray(raw.Results)?raw.Results:(Array.isArray(raw.results)?raw.results:[]));
      const items=source.map(item=>({
        id:String(item.id??item.AssetId??item.assetId??item.assetID??''),
        name:String(item.name??item.Name??'Untitled item').slice(0,120),
        description:String(item.description??item.Description??'').slice(0,500),
        creatorName:String(item.creatorName??item.CreatorName??item.creator?.name??'Roblox creator').slice(0,80),
        price:item.price??item.Price??null
      })).filter(item=>/^\\d+$/.test(item.id)&&!blocked.test(item.name+' '+item.description));
      return sendJson(res,200,{items,nextPageCursor:catalog==='avatar'?(raw.nextPageCursor||null):null,source:'Roblox'});
    }catch(error){console.error('Roblox marketplace query failed:',error.message);return sendJson(res,502,{error:'Could not reach the Roblox catalog right now.'});}
  }

  if(url.pathname==='/api/games'&&req.method==='GET'){
    try{
      const requestedPlatform=url.searchParams.get('platform')||'all';
      if(!['all','blockverse','roblox'].includes(requestedPlatform))return sendJson(res,400,{error:'platform must be all, blockverse, or roblox'});
      const filter=requestedPlatform==='all'?'':'&platform=eq.'+requestedPlatform;
      const rows=await databaseRequest('published_games?select=id,name,description,platform,roblox_universe_id,roblox_place_id,thumbnail_url,created_at&order=created_at.desc'+filter);
      return sendJson(res,200,{games:rows.map(g=>({id:g.id,name:g.name,description:g.description,platform:g.platform||'blockverse',robloxUniverseId:g.roblox_universe_id||null,robloxPlaceId:g.roblox_place_id||null,thumbnailUrl:g.thumbnail_url||null,createdAt:g.created_at}))});
    }catch(e){console.error(e);return sendJson(res,503,{error:e.message});}
  }
  if(url.pathname.startsWith('/api/games/')&&req.method==='GET'){
    try{
      const id=decodeURIComponent(url.pathname.split('/').pop());
      const rows=await databaseRequest('published_games?select=id,name,description,platform,roblox_universe_id,roblox_place_id,thumbnail_url,created_at,world&id=eq.'+encodeURIComponent(id)+'&limit=1');
      if(!rows.length)return sendJson(res,404,{error:'Game not found'});
      const g=rows[0];return sendJson(res,200,{id:g.id,name:g.name,description:g.description,platform:g.platform||'blockverse',robloxUniverseId:g.roblox_universe_id||null,robloxPlaceId:g.roblox_place_id||null,thumbnailUrl:g.thumbnail_url||null,createdAt:g.created_at,world:g.world});
    }catch(e){console.error(e);return sendJson(res,503,{error:e.message});}
  }
  if(url.pathname==='/api/studio/publish'&&req.method==='POST'){
    const now=Date.now();
    const ip=(req.headers['x-forwarded-for']||req.socket.remoteAddress||'unknown').toString().split(',')[0].trim();
    const recent=(publishAttempts.get(ip)||[]).filter(t=>now-t<60*60*1000);
    if(recent.length>=10)return sendJson(res,429,{error:'Publish limit reached. Try again later.'});
    recent.push(now);publishAttempts.set(ip,recent);
    try{
      const body=await readBody(req);
      const name=typeof body.name==='string'?body.name.trim().slice(0,60):'';
      if(!name)return sendJson(res,400,{error:'A game name is required.'});
      const clean=cleanWorld(body.world||{});
      const game={id:'BV-'+randomUUID().replace(/-/g,'').slice(0,10).toUpperCase(),name,description:typeof body.description==='string'?body.description.slice(0,180):'',platform:'blockverse',world:JSON.parse(JSON.stringify(clean))};
      const rows=await databaseRequest('published_games',{method:'POST',body:JSON.stringify(game)});
      const saved=rows[0];
      return sendJson(res,201,{game:{id:saved.id,name:saved.name,description:saved.description,createdAt:saved.created_at}});
    }catch(e){console.error(e);return sendJson(res,503,{error:e.message});}
  }
  if(url.pathname==='/api/studio/world'){
    if(!authorized(req))return sendJson(res,mcpToken?401:503,{error:mcpToken?'Unauthorized':'MCP_API_TOKEN is not configured on Render.'});
    if(req.method==='GET')return sendJson(res,200,studioWorld);
    if(req.method==='POST'){try{return sendJson(res,200,cleanWorld(await readBody(req)));}catch(e){return sendJson(res,400,{error:e.message});}}
    return sendJson(res,405,{error:'Method not allowed'});
  }
  if(url.pathname==='/mcp'){
    if(!authorized(req))return sendJson(res,mcpToken?401:503,{error:mcpToken?'Unauthorized':'MCP_API_TOKEN is not configured on Render.'});
    const sessionId=req.headers['mcp-session-id'];
    let entry=sessionId?sessions.get(sessionId):null;
    if(sessionId&&!entry)return sendJson(res,404,{error:'Unknown MCP session'});
    if(req.method==='DELETE'){
      if(!entry)return sendJson(res,400,{error:'Missing MCP session'});
      await entry.transport.close();sessions.delete(sessionId);return res.writeHead(200).end();
    }
    if(!entry){
      if(req.method!=='POST')return sendJson(res,400,{error:'Initialize with POST first'});
      const mcp=makeMcpServer();
      const transport=new StreamableHTTPServerTransport({
        sessionIdGenerator:()=>randomUUID(),
        onsessioninitialized:(id)=>sessions.set(id,{mcp,transport})
      });
      entry={mcp,transport};
      transport.onclose=()=>{for(const [id,s] of sessions)if(s.transport===transport)sessions.delete(id);};
      await mcp.connect(transport);
    }
    return entry.transport.handleRequest(req,res);
  }
  return sendJson(res,404,{error:'Not found'});
}

const port=Number(process.env.PORT||2567);
const httpServer=http.createServer((req,res)=>{handleHttp(req,res).catch(err=>{console.error(err);if(!res.headersSent)sendJson(res,500,{error:'Internal server error'});else res.end();});});
const server=new Server({transport:new WebSocketTransport({server:httpServer})});
server.define('world',WorldRoom);
server.listen(port);
console.log('BLOCKVERSE multiplayer + MCP server listening on',port);
