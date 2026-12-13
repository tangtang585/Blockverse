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
const body=new THREE.Mesh(new THREE.BoxGeometry(.9,1.1,.5),mat('#7869dc'));body.position.y=1.2;body.castShadow=true;avatar.add(body);
const head=new THREE.Mesh(new THREE.BoxGeometry(.72,.72,.72),mat('#f1bd91'));head.position.y=2.12;head.castShadow=true;avatar.add(head);
const eyeMat=mat('#24314a');for(const x of [-.17,.17]){const eye=new THREE.Mesh(new THREE.BoxGeometry(.07,.09,.035),eyeMat);eye.position.set(x,2.18,.37);avatar.add(eye);}
const legs=[];for(const x of [-.24,.24]){const leg=new THREE.Mesh(new THREE.BoxGeometry(.32,.7,.36),mat('#e6eafa'));leg.position.set(x,.35,0);leg.castShadow=true;avatar.add(leg);legs.push(leg);}
scene.add(avatar);avatar.position.set(0,0,0);
const keys=new Set();let yaw=0,pitch=.22,velocityY=0,onGround=true,dragging=false,lastX=0,lastY=0,remotePlayers=new Map();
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
 const len=Math.hypot(forward,side)||1,speed=5.5;
 avatar.position.x+=((Math.sin(yaw)*forward+Math.cos(yaw)*side)/len)*speed*dt;
 avatar.position.z+=((Math.cos(yaw)*forward-Math.sin(yaw)*side)/len)*speed*dt;
 avatar.position.x=THREE.MathUtils.clamp(avatar.position.x,-22,22);avatar.position.z=THREE.MathUtils.clamp(avatar.position.z,-22,22);
 if(keys.has('Space')&&onGround){velocityY=7;onGround=false;}velocityY-=18*dt;avatar.position.y+=velocityY*dt;if(avatar.position.y<=0){avatar.position.y=0;velocityY=0;onGround=true;}
 avatar.rotation.y=yaw;const moving=!!(forward||side);legs.forEach((l,i)=>{l.rotation.x=moving?Math.sin(t*.012+i*Math.PI)*.6:0;});
 const target=new THREE.Vector3(avatar.position.x-Math.sin(yaw)*9,avatar.position.y+5+pitch*3,avatar.position.z-Math.cos(yaw)*9);camera.position.lerp(target,.09);camera.lookAt(avatar.position.x,avatar.position.y+1,avatar.position.z);
 if(room&&t-lastSend>60){room.send('move',{x:avatar.position.x,z:avatar.position.z});lastSend=t;}
 renderer.render(scene,camera);
}
requestAnimationFrame(animate);
$('jump-in').onclick=()=>$('play').scrollIntoView({behavior:'smooth'});
document.querySelectorAll('[data-play]').forEach(b=>b.onclick=()=>{toast(b.dataset.play+' is part of the Blockverse starter demo.');$('play').scrollIntoView({behavior:'smooth'});});
$('reset-player').onclick=()=>{avatar.position.set(0,0,0);yaw=0;pitch=.22;toast('Avatar reset!');};
$('fullscreen').onclick=()=>{const el=$('.game-stage');if(!document.fullscreenElement)el.requestFullscreen?.();else document.exitFullscreen?.();};
$('refresh-games').onclick=()=>toast('You are viewing the latest featured experiences.');
$('safety-link').onclick=(e)=>{e.preventDefault();toast('Community safety tools will be available as accounts and multiplayer launch.');};

$('mobile-menu')?.addEventListener('click',()=>{$('sidebar')?.classList.toggle('open');});
$('footer-safety')?.addEventListener('click',e=>{e.preventDefault();toast('Community safety tools will be available as accounts and multiplayer launch.');});
const searchInput=$('game-search');
const filterGames=()=>{const q=(searchInput?.value||'').trim().toLowerCase();let shown=0;document.querySelectorAll('.game-card').forEach(card=>{const match=(card.dataset.game||'').toLowerCase().includes(q);card.hidden=!match;if(match)shown++;});$('empty-search').hidden=shown!==0;};
searchInput?.addEventListener('input',filterGames);
addEventListener('keydown',e=>{if(e.key==='/'&&!['INPUT','TEXTAREA'].includes(document.activeElement?.tagName)){e.preventDefault();searchInput?.focus();}});
import './account.js';