import * as THREE from 'three';
import './studio.css';

const $=id=>document.getElementById(id);
const SERVER_ORIGIN='https://blockverse-multiplayer-t2xz.onrender.com';
const tokenKey='blockverse_mcp_token';
let token=sessionStorage.getItem(tokenKey)||'';
$('mcp-token').value=token;
$('mcp-endpoint').textContent=SERVER_ORIGIN+'/mcp';

const scene=new THREE.Scene();scene.background=new THREE.Color('#18263a');
const camera=new THREE.PerspectiveCamera(55,1,.1,500);camera.position.set(12,12,16);
const renderer=new THREE.WebGLRenderer({antialias:true});renderer.setPixelRatio(Math.min(devicePixelRatio,1.6));renderer.shadowMap.enabled=true;$('studio-canvas').appendChild(renderer.domElement);
scene.add(new THREE.HemisphereLight(0xe8f5ff,0x60708a,2));const sun=new THREE.DirectionalLight(0xffffff,2);sun.position.set(-10,20,12);sun.castShadow=true;scene.add(sun);
const ground=new THREE.Mesh(new THREE.PlaneGeometry(220,220),new THREE.MeshStandardMaterial({color:'#34475b',roughness:1}));ground.rotation.x=-Math.PI/2;ground.position.y=-.12;ground.receiveShadow=true;scene.add(ground);
const grid=new THREE.GridHelper(200,100,'#71859c','#40546b');grid.position.y=-.1;scene.add(grid);
const group=new THREE.Group();scene.add(group);
let world={name:'Untitled World',parts:[]},selectedId=null,meshes=new Map(),drag=false,lastX=0,lastY=0,angle=.65,elevation=.55,zoom=22,syncing=false,changed=false;
const material=color=>new THREE.MeshStandardMaterial({color,roughness:.78});
function rebuild(){group.clear();meshes.clear();for(const p of world.parts){const m=new THREE.Mesh(new THREE.BoxGeometry(p.size.x,p.size.y,p.size.z),material(p.color));m.position.set(p.position.x,p.position.y,p.position.z);m.castShadow=true;m.receiveShadow=true;m.userData.partId=p.id;group.add(m);meshes.set(p.id,m);if(p.id===selectedId)group.add(new THREE.BoxHelper(m,0x7de9df));}$('part-count').textContent=world.parts.length;$('part-list').innerHTML='';if(!world.parts.length)$('part-list').innerHTML='<p class="empty-note">No parts yet. Add a block to start building.</p>';for(const p of world.parts){const b=document.createElement('button');b.className='part-item'+(p.id===selectedId?' selected':'');b.textContent='▧  '+p.name;b.onclick=()=>selectPart(p.id);$('part-list').appendChild(b);}showProperties();}
function selectPart(id){selectedId=id;rebuild();}
function showProperties(){const p=world.parts.find(x=>x.id===selectedId);$('no-selection').hidden=!!p;$('properties-form').hidden=!p;if(!p)return;$('prop-name').value=p.name;$('prop-x').value=p.position.x;$('prop-y').value=p.position.y;$('prop-z').value=p.position.z;$('prop-sx').value=p.size.x;$('prop-sy').value=p.size.y;$('prop-sz').value=p.size.z;$('prop-color').value=p.color;}
function setStatus(text,online=false){$('studio-status').textContent='● '+text;$('studio-status').classList.toggle('online',online);}
async function api(path,options={}){if(!token)throw new Error('Add your Render MCP access token first.');const r=await fetch(SERVER_ORIGIN+path,{...options,headers:{'Content-Type':'application/json','Authorization':'Bearer '+token,...options.headers}});const data=await r.json().catch(()=>({}));if(!r.ok)throw new Error(data.error||'Server request failed ('+r.status+')');return data;}
async function syncWorld(){if(syncing)return;syncing=true;try{const data=await api('/api/studio/world');world=data;changed=false;rebuild();setStatus('Connected · shared world',true);}catch(e){setStatus(e.message);}finally{syncing=false;}}
async function saveWorld(){try{const data=await api('/api/studio/world',{method:'POST',body:JSON.stringify(world)});world=data;changed=false;rebuild();setStatus('Saved · shared Studio world',true);}catch(e){setStatus(e.message);}}
$('connect-server').onclick=async()=>{token=$('mcp-token').value.trim();if(!token){setStatus('Paste your access token');return;}sessionStorage.setItem(tokenKey,token);await syncWorld();};
$('save-world').onclick=saveWorld;$('refresh-world').onclick=syncWorld;
$('add-block').onclick=()=>{const p={id:crypto.randomUUID(),name:'Block '+(world.parts.length+1),position:{x:0,y:1,z:0},size:{x:2,y:2,z:2},color:'#7d83ee'};world.parts.push(p);selectedId=p.id;changed=true;rebuild();saveWorld();};
$('add-platform').onclick=()=>{const p={id:crypto.randomUUID(),name:'Platform',position:{x:0,y:.25,z:0},size:{x:8,y:.5,z:8},color:'#69b994'};world.parts.push(p);selectedId=p.id;changed=true;rebuild();saveWorld();};
$('properties-form').onsubmit=e=>{e.preventDefault();const p=world.parts.find(x=>x.id===selectedId);if(!p)return;p.name=$('prop-name').value.slice(0,40)||'Part';p.position={x:Number($('prop-x').value),y:Number($('prop-y').value),z:Number($('prop-z').value)};p.size={x:Math.max(.2,Math.min(20,Number($('prop-sx').value))),y:Math.max(.2,Math.min(20,Number($('prop-sy').value))),z:Math.max(.2,Math.min(20,Number($('prop-sz').value)))};p.color=$('prop-color').value;changed=true;rebuild();saveWorld();};
$('delete-part').onclick=()=>{world.parts=world.parts.filter(p=>p.id!==selectedId);selectedId=null;changed=true;rebuild();saveWorld();};
$('frame-world').onclick=()=>{angle=.65;elevation=.55;zoom=22;};
$('copy-endpoint').onclick=async()=>{try{await navigator.clipboard.writeText($('mcp-endpoint').textContent);setStatus('MCP endpoint copied',true);}catch{setStatus('Copy not available in this browser');}};
const raycaster=new THREE.Raycaster(),pointer=new THREE.Vector2();
let startX=0,startY=0,moved=false;
const activeTouches=new Map();
renderer.domElement.style.touchAction='none';
renderer.domElement.addEventListener('pointerdown',e=>{
 drag=true;moved=false;startX=lastX=e.clientX;startY=lastY=e.clientY;
 activeTouches.set(e.pointerId,{x:e.clientX,y:e.clientY});
 try{renderer.domElement.setPointerCapture(e.pointerId);}catch{}
});
renderer.domElement.addEventListener('pointermove',e=>{
 if(!drag)return;
 const dx=e.clientX-lastX,dy=e.clientY-lastY;
 if(Math.hypot(e.clientX-startX,e.clientY-startY)>6)moved=true;
 angle-=dx*.006;elevation=Math.max(.12,Math.min(1.25,elevation+dy*.004));
 lastX=e.clientX;lastY=e.clientY;
});
function finishPointer(e){
 activeTouches.delete(e.pointerId);
 if(!moved&&Math.hypot(e.clientX-startX,e.clientY-startY)<6){
  const r=renderer.domElement.getBoundingClientRect();
  pointer.x=((e.clientX-r.left)/r.width)*2-1;
  pointer.y=-((e.clientY-r.top)/r.height)*2+1;
  raycaster.setFromCamera(pointer,camera);
  const hits=raycaster.intersectObjects([...meshes.values()]);
  selectPart(hits[0]?.object.userData.partId||null);
 }
 drag=false;
}
renderer.domElement.addEventListener('pointerup',finishPointer);
renderer.domElement.addEventListener('pointercancel',()=>{drag=false;activeTouches.clear();});
renderer.domElement.addEventListener('lostpointercapture',()=>{drag=false;});
renderer.domElement.addEventListener('contextmenu',e=>e.preventDefault());
renderer.domElement.addEventListener('wheel',e=>{zoom=Math.max(6,Math.min(70,zoom+e.deltaY*.025));},{passive:true});
function resize(){const el=$('studio-canvas');if(!el.clientWidth||!el.clientHeight)return;camera.aspect=el.clientWidth/el.clientHeight;camera.updateProjectionMatrix();renderer.setSize(el.clientWidth,el.clientHeight,false);}new ResizeObserver(resize).observe($('studio-canvas'));resize();
function animate(){requestAnimationFrame(animate);camera.position.set(Math.sin(angle)*zoom*Math.cos(elevation),zoom*Math.sin(elevation),Math.cos(angle)*zoom*Math.cos(elevation));camera.lookAt(0,0,0);renderer.render(scene,camera);}animate();
if(token)syncWorld();else setStatus('Add token to connect');
setInterval(()=>{if(token&&!changed)syncWorld();},5000);
