import * as THREE from 'three';
import { Client } from 'colyseus.js';
import './style.css';

const $ = (id) => document.getElementById(id);
const toast = (message) => { const el=$('toast'); el.textContent=message; el.classList.add('show'); clearTimeout(toast.timer); toast.timer=setTimeout(()=>el.classList.remove('show'),2600); };

const scene = new THREE.Scene();
scene.background = new THREE.Color('#91b9c8');
scene.fog = new THREE.Fog('#91b9c8', 24, 65);
const camera = new THREE.PerspectiveCamera(65, 1, 0.1, 120);
camera.position.set(7, 7, 10);
const renderer = new THREE.WebGLRenderer({antialias:true,alpha:false});
renderer.setPixelRatio(Math.min(devicePixelRatio, 1.7));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
$('game-canvas').appendChild(renderer.domElement);
scene.add(new THREE.HemisphereLight(0xe8f5ff,0x6b8064,2));
const sun = new THREE.DirectionalLight(0xfff0d4,2.2); sun.position.set(-8,15,8); sun.castShadow=true; sun.shadow.mapSize.set(1024,1024); scene.add(sun);
const mat=(color,roughness=.85)=>new THREE.MeshStandardMaterial({color,roughness});
const ground = new THREE.Mesh(new THREE.BoxGeometry(50,1,50),mat('#63a77b')); ground.position.y=-.55; ground.receiveShadow=true; scene.add(ground);
const grid = new THREE.GridHelper(50,50,'#c2e3c9','#83b994'); grid.position.y=-.035; scene.add(grid);
function block(x,y,z,sx,sy,sz,color){const m=new THREE.Mesh(new THREE.BoxGeometry(sx,sy,sz),mat(color));m.position.set(x,y,z);m.castShadow=true;m.receiveShadow=true;scene.add(m);return m;}
for(let i=0;i<18;i++){const x=(Math.random()-.5)*35,z=(Math.random()-.5)*35;if(Math.abs(x)<4&&Math.abs(z)<4)continue;block(x,.45,z,.9,.9,.9,['#f0c77b','#85a7ec','#dc91b5','#8dd7c1'][i%4]);}
for(let i=0;i<9;i++){const x=(Math.random()-.5)*32,z=(Math.random()-.5)*32;if(Math.abs(x)<5&&Math.abs(z)<5)continue;const trunk=block(x,1,z,.45,2,.45,'#8b6849');block(x,2.3,z,1.8,1.8,1.8,'#39865e');}
const platform=block(0,.12,0,5,.25,5,'#e8eaf4');
const avatar=new THREE.Group();
const legs=[],arms=[];
let avatarRig='R6';
function part(parent,x,y,z,sx,sy,sz,color){const mesh=new THREE.Mesh(new THREE.BoxGeometry(sx,sy,sz),mat(color));mesh.position.set(x,y,z);mesh.castShadow=true;mesh.receiveShadow=true;parent.add(mesh);return mesh;}
function addLimb(parent,x,y,z,segments,color){const pivot=new THREE.Group();pivot.position.set(x,y,z);parent.add(pivot);let cursor=0;for(const seg of segments){const g=new THREE.Group();g.position.y=cursor;pivot.add(g);part(g,0,-seg.h/2,0,seg.w,seg.h,seg.d,color);cursor-=seg.h;}return pivot;}
function buildAvatar(rig){
 avatar.clear();legs.length=0;arms.length=0;avatarRig=rig;
 const skin='#f1bd91',shirt='#7869dc',pants='#e6eafa';
 if(rig==='R6'){
  part(avatar,0,1.35,0,.9,1.1,.5,shirt);
  part(avatar,0,2.18,0,.72,.72,.72,skin);
  for(const x of [-.17,.17])part(avatar,x,2.22,.37,.07,.09,.035,'#24314a');
  for(const x of [-.68,.68])arms.push(addLimb(avatar,x,1.72,0,[{h:.95,w:.34,d:.4}],shirt));
  for(const x of [-.24,.24])legs.push(addLimb(avatar,x,.82,0,[{h:.82,w:.38,d:.42}],pants));
 }else{
  part(avatar,0,1.52,0,.82,.72,.46,shirt);
  part(avatar,0,1.08,0,.68,.25,.4,'#5d53b6');
  part(avatar,0,2.22,0,.7,.7,.7,skin);
  for(const x of [-.16,.16])part(avatar,x,2.25,.36,.065,.085,.03,'#24314a');
  for(const x of [-.53,.53]){
   const upper=addLimb(avatar,x,1.78,0,[{h:.62,w:.28,d:.32}],shirt);
   const lower=addLimb(upper,0,-.62,0,[{h:.58,w:.23,d:.27}],skin);
   part(lower,0,-.62,0,.24,.2,.28,skin);arms.push(upper);
  }
  for(const x of [-.22,.22]){
   const upper=addLimb(avatar,x,.94,0,[{h:.55,w:.32,d:.36}],pants);
   addLimb(upper,0,-.55,0,[{h:.52,w:.27,d:.3}],pants);
   part(upper,0,-1.12,.07,.3,.2,.42,'#394d78');legs.push(upper);
  }
 }
}
buildAvatar('R6');scene.add(avatar);avatar.position.set(0,0,0);
const keys=new Set();let yaw=0,pitch=.22,velocityY=0,onGround=true,dragging=false,lastX=0,lastY=0,remotePlayers=new Map();
let playerSpeed=5.5,jumpPower=7,currentExperience='Blockworld';
const scriptedParts=new Map();
addEventListener('keydown',e=>{keys.add(e.code);if(['Space','ArrowUp','ArrowDown'].includes(e.code))e.preventDefault();});
addEventListener('keyup',e=>keys.delete(e.code));
const canvas=renderer.domElement;
canvas.addEventListener('pointerdown',e=>{dragging=true;lastX=e.clientX;lastY=e.clientY;canvas.setPointerCapture(e.pointerId);});
canvas.addEventListener('pointermove',e=>{if(!dragging)return;yaw-=(e.clientX-lastX)*.006;pitch=Math.max(-.15,Math.min(.85,pitch+(e.clientY-lastY)*.004));lastX=e.clientX;lastY=e.clientY;});
canvas.addEventListener('pointerup',()=>dragging=false);
canvas.addEventListener('pointercancel',()=>dragging=false);
canvas.addEventListener('lostpointercapture',()=>dragging=false);
canvas.addEventListener('contextmenu',e=>e.preventDefault());
document.querySelectorAll('[data-key]').forEach(btn=>{
 const code=btn.dataset.key;
 const release=()=>keys.delete(code);
 btn.addEventListener('pointerdown',e=>{e.preventDefault();keys.add(code);try{btn.setPointerCapture(e.pointerId);}catch{}});
 ['pointerup','pointercancel','lostpointercapture'].forEach(ev=>btn.addEventListener(ev,release));
});
function resize(){const w=$('game-canvas').clientWidth,h=$('game-canvas').clientHeight;camera.aspect=w/h;camera.updateProjectionMatrix();renderer.setSize(w,h,false);}
new ResizeObserver(resize).observe($('game-canvas'));resize();
function makeRemote(id){const g=avatar.clone(true);g.traverse(o=>{if(o.isMesh)o.material=o.material.clone();});scene.add(g);remotePlayers.set(id,g);return g;}
let room=null,playerId=null;
async function connectMultiplayer(){
 const endpoint=import.meta.env.VITE_MULTIPLAYER_URL || 'wss://blockverse-multiplayer-t2xz.onrender.com';
 if(!endpoint){$('server-status').innerHTML='<i></i> Local demo · server not connected';$('connection-label').textContent='LOCAL DEMO';return;}
 try{
  const client=new Client(endpoint);room=await client.joinOrCreate('world',{nickname:'Guest'});playerId=room.sessionId;
  $('server-status').innerHTML='<i></i> Connected · public room';$('connection-label').textContent='ONLINE MULTIPLAYER';
  $('online-count').textContent=String(room.state?.players?.size||1);
  room.state.players.onAdd((p,id)=>{if(id===playerId)return;const g=makeRemote(id);p.onChange(()=>{g.position.set(p.x||0,0,p.z||0);});});
  room.state.players.onRemove((p,id)=>{const g=remotePlayers.get(id);if(g){scene.remove(g);remotePlayers.delete(id);}});
  room.onLeave(()=>{$('server-status').textContent='Disconnected · local demo';$('connection-label').textContent='LOCAL DEMO';});
 }catch(err){console.warn('Multiplayer unavailable:',err);$('server-status').textContent='Server unavailable · local demo';$('connection-label').textContent='LOCAL DEMO';}
}
connectMultiplayer();
let lastSend=0;
function animate(t){requestAnimationFrame(animate);const dt=Math.min(.04,(t-(animate.last||t))/1000);animate.last=t;
 const forward=(keys.has('KeyW')||keys.has('ArrowUp')?1:0)-(keys.has('KeyS')||keys.has('ArrowDown')?1:0);
 const side=(keys.has('KeyD')||keys.has('ArrowRight')?1:0)-(keys.has('KeyA')||keys.has('ArrowLeft')?1:0);
 const len=Math.hypot(forward,side)||1,speed=playerSpeed;
 avatar.position.x+=((Math.sin(yaw)*forward+Math.cos(yaw)*side)/len)*speed*dt;
 avatar.position.z+=((Math.cos(yaw)*forward-Math.sin(yaw)*side)/len)*speed*dt;
 avatar.position.x=THREE.MathUtils.clamp(avatar.position.x,-22,22);avatar.position.z=THREE.MathUtils.clamp(avatar.position.z,-22,22);
 if(keys.has('Space')&&onGround){velocityY=jumpPower;onGround=false;}velocityY-=18*dt;avatar.position.y+=velocityY*dt;if(avatar.position.y<=0){avatar.position.y=0;velocityY=0;onGround=true;}
 avatar.rotation.y=yaw;const moving=!!(forward||side);legs.forEach((l,i)=>{l.rotation.x=moving?Math.sin(t*.012+i*Math.PI)*.6:0;});arms.forEach((a,i)=>{a.rotation.x=moving?Math.sin(t*.012+i*Math.PI+Math.PI)*.45:0;});
 const target=new THREE.Vector3(avatar.position.x-Math.sin(yaw)*9,avatar.position.y+5+pitch*3,avatar.position.z-Math.cos(yaw)*9);camera.position.lerp(target,.09);camera.lookAt(avatar.position.x,avatar.position.y+1,avatar.position.z);
 if(room&&t-lastSend>60){room.send('move',{x:avatar.position.x,z:avatar.position.z});lastSend=t;}
 renderer.render(scene,camera);
}
requestAnimationFrame(animate);
$('jump-in').onclick=()=>$('play').scrollIntoView({behavior:'smooth'});

/* Per-experience JavaScript scripting. Each experience has its own saved script. */
let gameScriptFrame=null,gameScriptHandler=null;
const scriptStorageKey=()=> 'blockverse_game_script_'+currentExperience.toLowerCase().replace(/[^a-z0-9]+/g,'_');
function selectExperience(name){
 currentExperience=name;
 const card=document.querySelector('.game-card[data-game="'+CSS.escape(name)+'"]');
 const gameId=card?.dataset.gameId||'UNASSIGNED';
 $('play').dataset.gameId=gameId;
 $('play').querySelector('h2').textContent='Play '+name+' · '+gameId;
 const idChip=$('play').querySelector('#active-game-id');
 if(idChip)idChip.textContent='GAME ID: '+gameId;
 $('play').querySelector('h2').textContent='Play '+name;
 $('play').querySelector('.stage-chip').textContent=name.toUpperCase()+' / LOCAL EXPERIENCE';
 $('game-script-title').textContent=name+' Scripts';
 $('game-script-source').value=localStorage.getItem(scriptStorageKey())||defaultExperienceScript(name);
 $('game-script-output').textContent='Ready · '+name;
 $('play').scrollIntoView({behavior:'smooth'});
}
function defaultExperienceScript(name){
 if(name==='Sky Racers')return 'console.log("Sky Racers script ready!");\napi.setPlayerSpeed(9);\napi.createPart("Checkpoint", 0, 1, -8, "#4fc3f7");';
 if(name==='Neon Arena')return 'console.log("Neon Arena script ready!");\napi.setPlayerSpeed(6.5);\napi.setJumpPower(8);\napi.createPart("Arena Marker", 0, 1, 4, "#ed68d2");';
 return 'console.log("Hello from Blockworld!");\napi.createPart("My Script Block", 3, 1, 0, "#ff8844");\napi.setPlayerSpeed(7);';
}
function stopGameScript(){
 if(gameScriptHandler){removeEventListener('message',gameScriptHandler);gameScriptHandler=null;}
 if(gameScriptFrame){gameScriptFrame.remove();gameScriptFrame=null;}
}
$('open-game-scripts').onclick=()=>{$('game-script-dock').hidden=false;$('game-script-source').value=localStorage.getItem(scriptStorageKey())||defaultExperienceScript(currentExperience);};
$('close-game-scripts').onclick=()=>{$('game-script-dock').hidden=true;};
$('stop-game-script').onclick=()=>{stopGameScript();$('game-script-output').textContent+='\nStopped.';};
$('game-script-source').addEventListener('input',()=>localStorage.setItem(scriptStorageKey(),$('game-script-source').value));
$('run-game-script').onclick=()=>{
 stopGameScript();
 const output=$('game-script-output'),code=$('game-script-source').value;
 localStorage.setItem(scriptStorageKey(),code);output.textContent='Running '+currentExperience+' script…';
 const frame=document.createElement('iframe');frame.hidden=true;frame.setAttribute('sandbox','allow-scripts');
 frame.srcdoc='<!doctype html><meta charset="utf-8"><script>addEventListener("message",e=>{if(e.data?.type!=="run")return;const send=(type,data={})=>parent.postMessage({type,...data},"*");const api={createPart:(name,x=0,y=1,z=0,color="#70e8dc")=>send("create",{name:String(name).slice(0,40),x:Number(x)||0,y:Number(y)||0,z:Number(z)||0,color:String(color)}),setPlayerSpeed:v=>send("speed",{value:Number(v)}),setJumpPower:v=>send("jump",{value:Number(v)}),setSkyColor:color=>send("sky",{color:String(color)})};const log=(...a)=>send("log",{items:a.map(v=>{try{return typeof v==="string"?v:JSON.stringify(v)}catch{return String(v)}})});try{new Function("api","console",e.data.code)(api,{log,warn:log,error:log});}catch(err){send("error",{message:String(err)});}});<\/script>';
 document.body.appendChild(frame);gameScriptFrame=frame;
 gameScriptHandler=e=>{
  if(!gameScriptFrame||e.source!==gameScriptFrame.contentWindow)return;
  const d=e.data||{};
  if(d.type==='log')output.textContent+='\n'+d.items.join(' ');
  if(d.type==='error')output.textContent+='\nERROR: '+d.message;
  if(d.type==='speed')playerSpeed=THREE.MathUtils.clamp(Number(d.value)||5.5,1,20);
  if(d.type==='jump')jumpPower=THREE.MathUtils.clamp(Number(d.value)||7,1,18);
  if(d.type==='sky'&&/^#[0-9a-f]{6}$/i.test(d.color)){scene.background=new THREE.Color(d.color);scene.fog.color.set(d.color);}
  if(d.type==='create'){
   const name=String(d.name||'Script Part'),color=/^#[0-9a-f]{6}$/i.test(d.color)?d.color:'#70e8dc';
   const mesh=block(THREE.MathUtils.clamp(d.x,-22,22),THREE.MathUtils.clamp(d.y,-.4,20),THREE.MathUtils.clamp(d.z,-22,22),2,2,2,color);
   scriptedParts.set(name,mesh);output.textContent+='\nCreated '+name;
  }
 };
 addEventListener('message',gameScriptHandler);
 frame.addEventListener('load',()=>{if(gameScriptFrame===frame)frame.contentWindow.postMessage({type:'run',code},'*');},{once:true});
};

document.querySelectorAll('[data-play]').forEach(b=>b.onclick=()=>selectExperience(b.dataset.play));

/* Unified Blockverse + Roblox experience discovery */
const publishedWorldGroup=new THREE.Group();scene.add(publishedWorldGroup);
const publicApiBase=(import.meta.env.VITE_MULTIPLAYER_URL||'wss://blockverse-multiplayer-t2xz.onrender.com').replace('wss://','https://').replace('ws://','http://');
let activePlatformFilter='all';
function applyGameFilters(){
 const query=($('game-search')?.value||'').trim().toLowerCase();let visible=0;
 document.querySelectorAll('.game-card').forEach(card=>{
  const platform=card.dataset.platform||'blockverse';
  const matchesPlatform=activePlatformFilter==='all'||platform===activePlatformFilter;
  const matchesQuery=!query||(card.dataset.game||'').toLowerCase().includes(query);
  card.hidden=!(matchesPlatform&&matchesQuery);if(!card.hidden)visible++;
 });
 $('empty-search').hidden=visible!==0;
 $('empty-search').textContent=query?'No experiences match your search and platform filter.':'No experiences are available in this platform yet.';
}
function buildPlatformFilters(){
 const section=$('games'),heading=section?.querySelector('.section-heading');if(!section||!heading||$('platform-filters'))return;
 const bar=document.createElement('div');bar.id='platform-filters';bar.className='platform-filters';
 [['all','All'],['blockverse','Blockverse'],['roblox','Roblox']].forEach(([value,label])=>{
  const button=document.createElement('button');button.type='button';button.className='platform-filter-button';button.textContent=label;button.dataset.platform=value;
  button.addEventListener('click',()=>{activePlatformFilter=value;bar.querySelectorAll('button').forEach(b=>b.classList.toggle('active',b===button));applyGameFilters();});
  if(value==='all')button.classList.add('active');bar.appendChild(button);
 });
 heading.insertAdjacentElement('afterend',bar);
}
document.querySelectorAll('.game-card').forEach(card=>{if(!card.dataset.platform)card.dataset.platform='blockverse';});
buildPlatformFilters();
function openRobloxExperience(game){
 const placeId=String(game?.robloxPlaceId||'');
 if(!/^\d+$/.test(placeId)){toast('This Roblox experience is missing its Place ID.');return;}
 window.open('https://www.roblox.com/games/'+placeId,'_blank','noopener,noreferrer');
}
async function refreshPublishedGames(){
 try{
  const response=await fetch(publicApiBase+'/api/games?platform=all');if(!response.ok)throw new Error('Game catalog is unavailable.');
  const data=await response.json();
  for(const game of data.games||[]){
   if([...document.querySelectorAll('.game-card')].some(card=>card.dataset.gameId===String(game.id)))continue;
   const platform=game.platform==='roblox'?'roblox':'blockverse';
   const card=document.createElement('article');card.className='game-card';card.dataset.game=game.name||'Untitled experience';card.dataset.gameId=game.id;card.dataset.platform=platform;
   const thumb=document.createElement('div');thumb.className='game-thumb '+(platform==='roblox'?'thumb-roblox':'thumb-world');
   if(typeof game.thumbnailUrl==='string'){try{const imageUrl=new URL(game.thumbnailUrl);if(imageUrl.protocol==='https:'){const img=document.createElement('img');img.src=imageUrl.href;img.alt='';img.loading='lazy';img.referrerPolicy='no-referrer';thumb.appendChild(img);}}catch{}}
   const tag=document.createElement('span');tag.className='thumb-label';tag.textContent=platform==='roblox'?'ROBLOX':'PLAYER MADE';thumb.appendChild(tag);
   const info=document.createElement('div');info.className='game-info';
   const details=document.createElement('div');const title=document.createElement('h3');title.textContent=game.name||'Untitled experience';const desc=document.createElement('p');desc.textContent=game.description||(platform==='roblox'?'Play this experience on Roblox.':'A world made in BLOCKVERSE Studio');details.append(title,desc);
   const status=document.createElement('span');status.className='players';status.textContent=platform==='roblox'?'ROBLOX':'PUBLIC';info.append(details,status);
   const actions=document.createElement('div');actions.className='game-card-actions';
   const id=document.createElement('span');id.className='game-id';id.textContent='ID: '+game.id;
   const play=document.createElement('button');play.className='card-play';play.type='button';play.textContent=platform==='roblox'?'▶ Play on Roblox':'▶ Play';play.onclick=()=>playPublishedGame(game);
   id.onclick=async()=>{try{await navigator.clipboard.writeText(String(game.id));toast('Copied game ID: '+game.id);}catch{toast('Game ID: '+game.id);}};
   actions.append(id,play);card.append(thumb,info,actions);document.querySelector('.game-grid').appendChild(card);
  }
  applyGameFilters();
 }catch(error){console.warn('Published games unavailable:',error);}
}
async function playPublishedGame(gameOrId){
 try{
  if(gameOrId&&typeof gameOrId==='object'&&gameOrId.platform==='roblox'){openRobloxExperience(gameOrId);return;}
  const id=typeof gameOrId==='object'?gameOrId.id:gameOrId;
  const response=await fetch(publicApiBase+'/api/games/'+encodeURIComponent(id));
  if(!response.ok)throw new Error('This public game is unavailable.');
  const game=await response.json();
  if(game.platform==='roblox'){openRobloxExperience(game);return;}
  publishedWorldGroup.clear();
  for(const p of game.world?.parts||[]){
   const geometry=new THREE.BoxGeometry(1,1,1);
   const mesh=new THREE.Mesh(geometry,mat(/^#[0-9a-f]{6}$/i.test(p.color)?p.color:'#7d83ee'));
   mesh.position.set(p.position?.x||0,p.position?.y||0,p.position?.z||0);
   mesh.scale.set(p.size?.x||2,p.size?.y||2,p.size?.z||2);mesh.castShadow=true;mesh.receiveShadow=true;publishedWorldGroup.add(mesh);
  }
  currentExperience=game.name;$('play').dataset.gameId=game.id;
  $('play').querySelector('h2').textContent='Play '+game.name;
  $('play').querySelector('.stage-chip').textContent=game.name.toUpperCase()+' / PUBLIC GAME';
  $('game-script-title').textContent=game.name+' Scripts';
  $('game-script-source').value='console.log("Welcome to '+String(game.name).replaceAll('"','')+'!");';
  $('game-script-output').textContent='Ready · '+game.name;$('play').scrollIntoView({behavior:'smooth'});
 }catch(error){toast(error.message||'Could not load this game');}
}
refreshPublishedGames();
document.querySelectorAll('.game-card').forEach(card=>{
 const id=card.dataset.gameId;
 card.querySelector('.game-id')?.addEventListener('click',async()=>{
  try{await navigator.clipboard.writeText(id);toast('Copied game ID: '+id);}catch{toast('Game ID: '+id);}
 });
});
$('play').querySelector('.section-heading > div').insertAdjacentHTML('beforeend','<small id="active-game-id" class="active-game-id">GAME ID: BV-100001</small>');
$('reset-player').onclick=()=>{avatar.position.set(0,0,0);yaw=0;pitch=.22;toast('Avatar reset!');};
window.addEventListener('blockverse:rig',e=>{buildAvatar(e.detail==='R15'?'R15':'R6');});
$('fullscreen').onclick=()=>{const el=$('.game-stage');if(!document.fullscreenElement)el.requestFullscreen?.();else document.exitFullscreen?.();};
$('refresh-games').onclick=()=>{refreshPublishedGames();toast('Refreshing experiences…');};
$('safety-link').onclick=(e)=>{e.preventDefault();toast('Community safety tools will be available as accounts and multiplayer launch.');};

$('mobile-menu')?.addEventListener('click',()=>{$('sidebar')?.classList.toggle('open');});
$('footer-safety')?.addEventListener('click',e=>{e.preventDefault();toast('Community safety tools will be available as accounts and multiplayer launch.');});
const searchInput=$('game-search');
searchInput?.addEventListener('input',applyGameFilters);
applyGameFilters();
addEventListener('keydown',e=>{if(e.key==='/'&&!['INPUT','TEXTAREA'].includes(document.activeElement?.tagName)){e.preventDefault();searchInput?.focus();}});

/* Roblox Marketplace: public catalog discovery only; Roblox handles all transactions. */
let marketType='avatar',marketCursor=null,marketLastKeyword='',marketBusy=false;
const marketBlockedTerms=/\\b(gun|guns|firearm|weapon|weapons|ammo|ammunition|knife|knives|sword|swords|explosive|explosives|bomb|bombs|grenade|grenades|taser|pepper\\s*spray)\\b/i;
function setMarketCategories(){
 const select=$('market-category');if(!select)return;
 const categories=marketType==='avatar'?
  [['11','Accessories'],['3','Clothing'],['4','Body parts'],['12','Avatar animations']]:
  [['6','Models'],['7','Plugins'],['8','Decals'],['9','Audio'],['10','Meshes']];
 select.replaceChildren(...categories.map(([value,label])=>{const o=document.createElement('option');o.value=value;o.textContent=label;return o;}));
}
function marketImage(item){
 const id=String(item.id||'');if(!/^\\d+$/.test(id))return '';
 return 'https://www.roblox.com/asset-thumbnail/image?assetId='+encodeURIComponent(id)+'&width=420&height=420&format=png';
}
function marketItemLink(item){
 const id=String(item.id||'');if(!/^\\d+$/.test(id))return 'https://www.roblox.com/catalog';
 return marketType==='avatar'?'https://www.roblox.com/catalog/'+id:'https://create.roblox.com/store/asset/'+id;
}
function renderMarketItems(items,append=false){
 const root=$('marketplace-results');if(!append)root.replaceChildren();
 const safe=(items||[]).filter(item=>!marketBlockedTerms.test(String(item.name||'')+' '+String(item.description||'')));
 if(!safe.length&&!append){const empty=document.createElement('div');empty.className='marketplace-empty';empty.textContent='No matching public items were returned. Try another search.';root.appendChild(empty);return;}
 for(const item of safe){
  const card=document.createElement('article');card.className='market-item';
  const media=document.createElement('a');media.className='market-item-image';media.href=marketItemLink(item);media.target='_blank';media.rel='noopener noreferrer';
  const image=marketImage(item);if(image){const img=document.createElement('img');img.src=image;img.alt='';img.loading='lazy';img.onerror=()=>{img.remove();};media.appendChild(img);}
  const body=document.createElement('div');body.className='market-item-body';
  const name=document.createElement('h3');name.textContent=String(item.name||'Untitled item').slice(0,100);
  const creator=document.createElement('p');creator.textContent='By '+String(item.creatorName||item.creator||'Roblox creator').slice(0,60);
  const price=document.createElement('span');price.className='market-item-price';price.textContent=item.price===0?'Free':Number.isFinite(Number(item.price))?'R$ '+Number(item.price).toLocaleString():'View on Roblox';
  const link=document.createElement('a');link.className='market-item-link';link.href=marketItemLink(item);link.target='_blank';link.rel='noopener noreferrer';link.textContent=marketType==='avatar'?'View in Avatar Shop':'View in Creator Store';
  body.append(name,creator,price,link);card.append(media,body);root.appendChild(card);
 }
}
async function searchRobloxMarketplace(loadMore=false){
 if(marketBusy)return;
 const keyword=(loadMore?marketLastKeyword:$('market-search').value).trim();
 if(marketBlockedTerms.test(keyword)){toast('That search is not available in Blockverse Marketplace.');return;}
 if(!loadMore){marketCursor=null;marketLastKeyword=keyword;}
 marketBusy=true;$('market-search-button').disabled=true;$('marketplace-status').textContent='Searching Roblox…';
 try{
  const params=new URLSearchParams({catalog:marketType,category:$('market-category').value,keyword,limit:'30'});
  if(loadMore&&marketCursor)params.set('cursor',marketCursor);
  const response=await fetch(publicApiBase+'/api/roblox/marketplace?'+params.toString());
  const payload=await response.json();if(!response.ok)throw new Error(payload.error||'Roblox catalog is temporarily unavailable.');
  renderMarketItems(payload.items||[],loadMore);
  marketCursor=payload.nextPageCursor||null;
  $('market-next').hidden=!marketCursor;
  $('marketplace-status').textContent=(payload.items||[]).length+' results from Roblox '+(marketType==='avatar'?'Avatar Shop':'Creator Store')+'.';
 }catch(error){if(!loadMore){$('marketplace-results').replaceChildren();const msg=document.createElement('div');msg.className='marketplace-empty';msg.textContent=error.message;$('marketplace-results').appendChild(msg);} $('marketplace-status').textContent='Catalog search unavailable.';}
 finally{marketBusy=false;$('market-search-button').disabled=false;}
}
document.querySelectorAll('[data-market-type]').forEach(button=>button.addEventListener('click',()=>{
 marketType=button.dataset.marketType;document.querySelectorAll('[data-market-type]').forEach(b=>b.classList.toggle('active',b===button));
 setMarketCategories();searchRobloxMarketplace(false);
}));
$('market-search-button')?.addEventListener('click',()=>searchRobloxMarketplace(false));
$('market-search')?.addEventListener('keydown',e=>{if(e.key==='Enter')searchRobloxMarketplace(false);});
$('market-category')?.addEventListener('change',()=>searchRobloxMarketplace(false));
$('market-next')?.addEventListener('click',()=>searchRobloxMarketplace(true));
setMarketCategories();

import './account.js';
import './wallet.js';