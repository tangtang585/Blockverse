import * as THREE from 'three';
import { TransformControls } from 'three/addons/controls/TransformControls.js';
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
const transform=new TransformControls(camera,renderer.domElement);scene.add(transform.getHelper());
transform.addEventListener('dragging-changed',e=>{drag=e.value;});
transform.addEventListener('objectChange',()=>{const m=transform.object,p=world.parts.find(x=>x.id===m?.userData.partId);if(!p)return;p.position={x:+m.position.x.toFixed(2),y:+m.position.y.toFixed(2),z:+m.position.z.toFixed(2)};p.size={x:+m.scale.x.toFixed(2),y:+m.scale.y.toFixed(2),z:+m.scale.z.toFixed(2)};p.rotation={x:+m.rotation.x.toFixed(3),y:+m.rotation.y.toFixed(3),z:+m.rotation.z.toFixed(3)};changed=true;showProperties();});
let world={name:'Untitled World',parts:[],gui:[]},selectedGuiId=null,selectedId=null,meshes=new Map(),drag=false,lastX=0,lastY=0,angle=.65,elevation=.55,zoom=22,syncing=false,changed=false,currentTool='select';
const material=color=>new THREE.MeshStandardMaterial({color,roughness:.78});
function rebuild(){transform.detach();group.clear();meshes.clear();for(const p of world.parts){const geometry=p.shape==='sphere'?new THREE.SphereGeometry(.5,24,16):p.shape==='cylinder'?new THREE.CylinderGeometry(.5,.5,1,24):new THREE.BoxGeometry(1,1,1);const m=new THREE.Mesh(geometry,material(p.color));m.scale.set(p.size.x,p.size.y,p.size.z);m.position.set(p.position.x,p.position.y,p.position.z);if(p.rotation)m.rotation.set(p.rotation.x||0,p.rotation.y||0,p.rotation.z||0);m.castShadow=true;m.receiveShadow=true;m.userData.partId=p.id;group.add(m);meshes.set(p.id,m);if(p.id===selectedId)group.add(new THREE.BoxHelper(m,0x7de9df));}$('part-count').textContent=world.parts.length;$('part-list').innerHTML='';if(!world.parts.length)$('part-list').innerHTML='<p class="empty-note">No parts yet. Add a block to start building.</p>';for(const p of world.parts){const b=document.createElement('button');b.className='part-item'+(p.id===selectedId?' selected':'');b.textContent='▧  '+p.name;b.onclick=()=>selectPart(p.id);$('part-list').appendChild(b);}showProperties();}
function selectPart(id){selectedId=id;rebuild();if(id&&currentTool!=='select'){const m=meshes.get(id);if(m)transform.attach(m);}}
function showProperties(){const p=world.parts.find(x=>x.id===selectedId);$('no-selection').hidden=!!p;$('properties-form').hidden=!p;if(!p)return;$('prop-name').value=p.name;$('prop-x').value=p.position.x;$('prop-y').value=p.position.y;$('prop-z').value=p.position.z;$('prop-sx').value=p.size.x;$('prop-sy').value=p.size.y;$('prop-sz').value=p.size.z;$('prop-color').value=p.color;}
function setStatus(text,online=false){$('studio-status').textContent='● '+text;$('studio-status').classList.toggle('online',online);}
async function api(path,options={}){if(!token)throw new Error('Add your Render MCP access token first.');const r=await fetch(SERVER_ORIGIN+path,{...options,headers:{'Content-Type':'application/json','Authorization':'Bearer '+token,...options.headers}});const data=await r.json().catch(()=>({}));if(!r.ok)throw new Error(data.error||'Server request failed ('+r.status+')');return data;}
async function syncWorld(){if(syncing)return;syncing=true;try{const data=await api('/api/studio/world');world={...data,gui:Array.isArray(data.gui)?data.gui:[]};changed=false;rebuild();setStatus('Connected · shared world',true);}catch(e){setStatus(e.message);}finally{syncing=false;}}
async function saveWorld(){try{const data=await api('/api/studio/world',{method:'POST',body:JSON.stringify(world)});world={...data,gui:Array.isArray(data.gui)?data.gui:[]};changed=false;rebuild();setStatus('Saved · shared Studio world',true);}catch(e){setStatus(e.message);}}
$('connect-server').onclick=async()=>{token=$('mcp-token').value.trim();if(!token){setStatus('Paste your access token');return;}sessionStorage.setItem(tokenKey,token);await syncWorld();};
$('save-world').onclick=saveWorld;$('refresh-world').onclick=syncWorld;

$('publish-world').onclick=async()=>{
 const name=prompt('Choose a public game name:',world.name||'My BLOCKVERSE Game');
 if(name===null)return;
 const cleanName=name.trim().slice(0,60);
 if(!cleanName){setStatus('Enter a game name before publishing');return;}
 const description=(prompt('Add a short game description (optional):','Made in BLOCKVERSE Studio')||'').trim().slice(0,180);
 const button=$('publish-world');button.disabled=true;button.textContent='Publishing…';
 try{
  const response=await fetch(SERVER_ORIGIN+'/api/studio/publish',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({name:cleanName,description,world})});
  const result=await response.json().catch(()=>({}));
  if(!response.ok)throw new Error(result.error||'Publish request failed ('+response.status+')');
  world.name=cleanName;changed=false;
  setStatus('Published · Game ID '+result.game.id,true);
  alert('Your game is public!\\nGame ID: '+result.game.id+'\\nOpen BLOCKVERSE Discover to find it.');
 }catch(e){setStatus('Publish failed: '+e.message);}
 finally{button.disabled=false;button.textContent='↗ Publish';}
};

$('add-block').onclick=()=>{pushHistory();const p={id:crypto.randomUUID(),name:'Block '+(world.parts.length+1),shape:'box',position:{x:0,y:1,z:0},size:{x:2,y:2,z:2},color:'#7d83ee'};world.parts.push(p);selectedId=p.id;changed=true;rebuild();saveWorld();};
$('add-platform').onclick=()=>{pushHistory();const p={id:crypto.randomUUID(),name:'Platform',shape:'box',position:{x:0,y:.25,z:0},size:{x:8,y:.5,z:8},color:'#69b994'};world.parts.push(p);selectedId=p.id;changed=true;rebuild();saveWorld();};
function addShape(shape){pushHistory();const p={id:crypto.randomUUID(),name:shape[0].toUpperCase()+shape.slice(1)+' '+(world.parts.length+1),shape,position:{x:0,y:1,z:0},size:{x:2,y:2,z:2},color:'#70a7ed'};world.parts.push(p);selectedId=p.id;changed=true;rebuild();saveWorld();}
$('add-sphere').onclick=()=>addShape('sphere');$('add-cylinder').onclick=()=>addShape('cylinder');
$('properties-form').onsubmit=e=>{e.preventDefault();pushHistory();const p=world.parts.find(x=>x.id===selectedId);if(!p)return;p.name=$('prop-name').value.slice(0,40)||'Part';p.position={x:Number($('prop-x').value),y:Number($('prop-y').value),z:Number($('prop-z').value)};p.size={x:Math.max(.2,Math.min(20,Number($('prop-sx').value))),y:Math.max(.2,Math.min(20,Number($('prop-sy').value))),z:Math.max(.2,Math.min(20,Number($('prop-sz').value)))};p.color=$('prop-color').value;changed=true;rebuild();saveWorld();};
$('delete-part').onclick=()=>{pushHistory();transform.detach();world.parts=world.parts.filter(p=>p.id!==selectedId);selectedId=null;changed=true;rebuild();saveWorld();};
$('frame-world').onclick=()=>{angle=.65;elevation=.55;zoom=22;};
$('copy-endpoint').onclick=async()=>{try{await navigator.clipboard.writeText($('mcp-endpoint').textContent);setStatus('MCP endpoint copied',true);}catch{setStatus('Copy not available in this browser');}};

/* Studio editing tools, history, playtest and isolated JavaScript runner */
let undoStack=[],redoStack=[],playtest=false,scriptFrame=null,scriptMessageHandler=null,luaWorker=null,scriptLanguage='javascript';
function pushHistory(){undoStack.push(JSON.stringify(world));if(undoStack.length>60)undoStack.shift();redoStack=[];updateHistoryButtons();}
function updateHistoryButtons(){$('undo-action').disabled=!undoStack.length;$('redo-action').disabled=!redoStack.length;}
function restoreSnapshot(stack,other){if(!stack.length)return;other.push(JSON.stringify(world));world=JSON.parse(stack.pop());world.gui=Array.isArray(world.gui)?world.gui:[];selectedId=null;selectedGuiId=null;changed=true;rebuild();renderGui();updateHistoryButtons();}
$('undo-action').onclick=()=>restoreSnapshot(undoStack,redoStack);
$('redo-action').onclick=()=>restoreSnapshot(redoStack,undoStack);
$('duplicate-part').onclick=()=>{const p=world.parts.find(x=>x.id===selectedId);if(!p)return;pushHistory();const copy=JSON.parse(JSON.stringify(p));copy.id=crypto.randomUUID();copy.name=p.name+' Copy';copy.position.x+=2;world.parts.push(copy);selectedId=copy.id;changed=true;rebuild();saveWorld();};
function setTool(mode){currentTool=mode;document.querySelectorAll('.studio-toolbar button[id^="tool-"]').forEach(b=>b.classList.toggle('active',b.id==='tool-'+mode));if(mode==='select'){transform.detach();return;}transform.setMode(mode==='move'?'translate':mode);const m=meshes.get(selectedId);if(m)transform.attach(m);}
$('tool-select').onclick=()=>setTool('select');$('tool-move').onclick=()=>setTool('move');$('tool-rotate').onclick=()=>setTool('rotate');$('tool-scale').onclick=()=>setTool('scale');
$('playtest-world').onclick=()=>{playtest=!playtest;$('playtest-world').textContent=playtest?'■ Stop test':'▶ Play';setStatus(playtest?'Playtest mode · editing paused':'Edit mode',true);$('studio-canvas').classList.toggle('playtesting',playtest);transform.enabled=!playtest;};
$('open-scripts').onclick=()=>{$('script-dock').hidden=false;};
$('script-language').onchange=()=>{scriptLanguage=$('script-language').value;$('script-source').value=scriptLanguage==='lua'?'local block = api.createPart("My Lua Part", 0, 2, 0)\napi.setColor("My Lua Part", "#ff8844")\nprint("Hello from BLOCKVERSE Studio!")':'const block = api.createPart("My JavaScript Part", 0, 2, 0);\napi.setColor("My JavaScript Part", "#ff8844");\nconsole.log("Hello from BLOCKVERSE Studio!");';$('script-help').textContent=scriptLanguage==='lua'?'Lua sandbox API: api.createPart(name, x, y, z), api.setColor(name, "#ff8844"), api.movePart(name, x, y, z), and print().':'Use api.createPart(name, x, y, z), api.setColor(name, "#ff8844"), api.movePart(name, x, y, z) and console.log().';};
$('close-scripts').onclick=()=>{$('script-dock').hidden=true;};
$('open-marketplace').onclick=()=>{$('marketplace-dock').hidden=false;};
$('close-marketplace').onclick=()=>{$('marketplace-dock').hidden=true;};
function updateCreatorStoreLink(){const category=$('market-category').value;const q=$('market-query').value.trim();const url='https://create.roblox.com/store/'+encodeURIComponent(category)+(q?'?keyword='+encodeURIComponent(q):'');$('creator-store-link').href=url;return url;}
$('market-category').onchange=updateCreatorStoreLink;$('market-query').oninput=updateCreatorStoreLink;
$('market-search').onclick=()=>window.open(updateCreatorStoreLink(),'_blank','noopener,noreferrer');
/* Visual GUI designer */
const guiDefaults={frame:{text:'',bg:'#26364f',fg:'#ffffff',w:38,h:24},label:{text:'TextLabel',bg:'#26364f',fg:'#ffffff',w:42,h:14},button:{text:'Button',bg:'#3478e5',fg:'#ffffff',w:30,h:16}};
function addGui(type){pushHistory();const d=guiDefaults[type];const item={id:crypto.randomUUID(),type,name:type==='frame'?'Frame':type==='label'?'TextLabel':'TextButton',text:d.text,x:30,y:30,w:d.w,h:d.h,font:16,bg:d.bg,fg:d.fg};world.gui=Array.isArray(world.gui)?world.gui:[];world.gui.push(item);selectedGuiId=item.id;changed=true;renderGui();saveWorld();}
function renderGui(){const stage=$('gui-stage'),list=$('gui-list');if(!stage||!list)return;stage.innerHTML='';list.innerHTML='';const items=Array.isArray(world.gui)?world.gui:[];if(!items.length)stage.innerHTML='<span class="gui-stage-empty">Add a Frame, TextLabel, or TextButton</span>';for(const item of items){const b=document.createElement('button');b.className='gui-tree-item'+(item.id===selectedGuiId?' selected':'');b.textContent=(item.type==='button'?'▣ ':item.type==='label'?'T ':'▱ ')+item.name;b.onclick=()=>{selectedGuiId=item.id;renderGui();};list.appendChild(b);const el=document.createElement(item.type==='button'?'button':'div');el.className='gui-preview-object'+(item.id===selectedGuiId?' selected':'');el.textContent=item.type==='frame'?'':item.text;el.style.left=item.x+'%';el.style.top=item.y+'%';el.style.width=item.w+'%';el.style.height=item.h+'%';el.style.background=item.bg;el.style.color=item.fg;el.style.fontSize=(item.font||16)+'px';el.style.borderRadius=item.type==='button'?'8px':'4px';el.onclick=e=>{e.stopPropagation();selectedGuiId=item.id;renderGui();};stage.appendChild(el);}const v=items.find(x=>x.id===selectedGuiId);$('gui-empty').hidden=!!v;$('gui-form').hidden=!v;if(!v)return;$('gui-name').value=v.name;$('gui-text').value=v.text;$('gui-x').value=v.x;$('gui-y').value=v.y;$('gui-w').value=v.w;$('gui-h').value=v.h;$('gui-font').value=v.font||16;$('gui-bg').value=v.bg;$('gui-fg').value=v.fg;}
$('open-gui').onclick=()=>{$('gui-dock').hidden=false;renderGui();};$('close-gui').onclick=()=>{$('gui-dock').hidden=true;};$('gui-add-frame').onclick=()=>addGui('frame');$('gui-add-label').onclick=()=>addGui('label');$('gui-add-button').onclick=()=>addGui('button');
$('gui-form').onsubmit=e=>{e.preventDefault();const v=(world.gui||[]).find(x=>x.id===selectedGuiId);if(!v)return;pushHistory();v.name=$('gui-name').value.slice(0,40)||'UI Object';v.text=$('gui-text').value.slice(0,100);v.x=Math.max(0,Math.min(100,Number($('gui-x').value)||0));v.y=Math.max(0,Math.min(100,Number($('gui-y').value)||0));v.w=Math.max(2,Math.min(100,Number($('gui-w').value)||2));v.h=Math.max(2,Math.min(100,Number($('gui-h').value)||2));v.font=Math.max(8,Math.min(48,Number($('gui-font').value)||16));v.bg=$('gui-bg').value;v.fg=$('gui-fg').value;changed=true;renderGui();saveWorld();};
$('gui-delete').onclick=()=>{pushHistory();world.gui=(world.gui||[]).filter(x=>x.id!==selectedGuiId);selectedGuiId=null;changed=true;renderGui();saveWorld();};

function stopScript(){if(scriptMessageHandler){window.removeEventListener('message',scriptMessageHandler);scriptMessageHandler=null;}if(scriptFrame){scriptFrame.remove();scriptFrame=null;}if(luaWorker){luaWorker.terminate();luaWorker=null;}$('script-output').textContent+='\nScript stopped.';}
$('stop-script').onclick=stopScript;
$('run-script').onclick=()=>{
 stopScript();
 const output=$('script-output');
 if(scriptLanguage==='lua'){
  output.textContent='Running Lua in an isolated worker…';
  luaWorker=new Worker(new URL('./lua-worker.js',import.meta.url),{type:'module'});
  luaWorker.onmessage=e=>{const d=e.data||{};if(d.type==='log')output.textContent+='\n'+d.text;if(d.type==='error')output.textContent+='\nERROR: '+d.message;if(d.type==='create'||d.type==='color'||d.type==='move'){if(d.type==='create'){pushHistory();world.parts.push({id:crypto.randomUUID(),name:d.name||'Lua Part',shape:'box',position:{x:d.x,y:d.y,z:d.z},size:{x:2,y:2,z:2},color:'#70e8dc'});}else{const p=world.parts.find(x=>x.name===d.name);if(p){pushHistory();if(d.type==='color'&&/^#[0-9a-f]{6}$/i.test(d.color))p.color=d.color;if(d.type==='move')p.position={x:d.x,y:d.y,z:d.z};}}changed=true;rebuild();}};
  luaWorker.postMessage({code:$('script-source').value});return;
 }
 output.textContent='Running JavaScript…';
 const frame=document.createElement('iframe');frame.hidden=true;frame.setAttribute('sandbox','allow-scripts');
 frame.srcdoc='<!doctype html><meta charset="utf-8"><script>let stopped=false;addEventListener("message",async e=>{if(e.data?.type!=="run")return;const out=(...a)=>parent.postMessage({type:"log",items:a.map(x=>{try{return typeof x==="string"?x:JSON.stringify(x)}catch{return String(x)}})},"*");const api={createPart:(name,x=0,y=1,z=0)=>parent.postMessage({type:"create",name:String(name).slice(0,40),x:Number(x)||0,y:Number(y)||0,z:Number(z)||0},"*"),setColor:(name,color)=>parent.postMessage({type:"color",name:String(name),color:String(color)},"*"),movePart:(name,x,y,z)=>parent.postMessage({type:"move",name:String(name),x:Number(x)||0,y:Number(y)||0,z:Number(z)||0},"*")};try{new Function("api","console",e.data.code)(api,{log:out,warn:out,error:out});}catch(err){parent.postMessage({type:"error",message:String(err)},"*");}});<\/script>';
 document.body.appendChild(frame);scriptFrame=frame;
 scriptMessageHandler=function handler(e){
  if(!scriptFrame||e.source!==scriptFrame.contentWindow)return;
  const d=e.data||{};
  if(d.type==='log')output.textContent+='\n'+d.items.join(' ');
  if(d.type==='error')output.textContent+='\nERROR: '+d.message;
  if(d.type==='create'){pushHistory();const p={id:crypto.randomUUID(),name:d.name||'Script Part',shape:'box',position:{x:d.x,y:d.y,z:d.z},size:{x:2,y:2,z:2},color:'#70e8dc'};world.parts.push(p);changed=true;rebuild();}
  if(d.type==='color'||d.type==='move'){const p=world.parts.find(x=>x.name===d.name);if(p){pushHistory();if(d.type==='color'&&/^#[0-9a-f]{6}$/i.test(d.color))p.color=d.color;if(d.type==='move')p.position={x:d.x,y:d.y,z:d.z};changed=true;rebuild();}}
  if(d.type==='error'){window.removeEventListener('message',scriptMessageHandler);scriptMessageHandler=null;}
 };
 window.addEventListener('message',scriptMessageHandler);
 frame.contentWindow.postMessage({type:'run',code:$('script-source').value},'*');
};
window.addEventListener('keydown',e=>{if(e.target.matches('input,textarea'))return;if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='z'){e.preventDefault();$('undo-action').click();}if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='y'){e.preventDefault();$('redo-action').click();}if(e.key==='Delete'&&selectedId)$('delete-part').click();});
updateHistoryButtons();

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
