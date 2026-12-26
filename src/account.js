import './account.css';
import { createClient } from '@supabase/supabase-js';
const $ = id => document.getElementById(id);
const url = import.meta.env.VITE_SUPABASE_URL || '';
const anon = import.meta.env.VITE_SUPABASE_ANON_KEY || '';
const supabase = url && anon ? createClient(url, anon) : null;
const apiBase=(import.meta.env.VITE_MULTIPLAYER_URL||'wss://blockverse-multiplayer-t2xz.onrender.com').replace('wss://','https://').replace('ws://','http://');
let mode='login',currentUser=null;
function message(text,error=false){const el=$('account-message');el.textContent=text;el.style.color=error?'#c03945':'#345bdc';}
function setMode(next){mode=next;$('login-tab').classList.toggle('active',mode==='login');$('signup-tab').classList.toggle('active',mode==='signup');$('account-title').textContent=mode==='login'?'Welcome back':'Create your account';$('account-description').textContent=mode==='login'?'Log in with your Blockverse username or email.':'Choose a username, add your email, and create your Blockverse password.';$('account-identifier-label').hidden=mode==='signup';$('account-username-label').hidden=mode==='login';$('account-email-label').hidden=mode==='login';$('roblox-login-button').hidden=mode!=='login'||!!currentUser;$('account-submit').textContent=mode==='login'?'Log in':'Create account';$('account-password').autocomplete=mode==='login'?'current-password':'new-password';$('account-identifier').required=mode==='login';$('account-username').required=mode==='signup';$('account-email').required=mode==='signup';message('');}
function ensureRobloxPanel(){
 let panel=$('roblox-link-panel');if(panel)return panel;
 const dialog=document.querySelector('.account-dialog');if(!dialog)return null;
 panel=document.createElement('section');panel.id='roblox-link-panel';panel.className='roblox-link-panel';panel.hidden=true;
 const heading=document.createElement('div');heading.className='roblox-link-heading';
 const title=document.createElement('strong');title.textContent='Roblox account';
 const status=document.createElement('p');status.id='roblox-link-status';status.textContent='Check your linked account.';
 heading.append(title,status);
 const actions=document.createElement('div');actions.className='roblox-link-actions';
 const link=document.createElement('button');link.id='roblox-link-button';link.type='button';link.className='roblox-link-button';link.textContent='Link Roblox account';
 const unlink=document.createElement('button');unlink.id='roblox-unlink-button';unlink.type='button';unlink.className='roblox-unlink-button';unlink.textContent='Unlink';unlink.hidden=true;
 actions.append(link,unlink);panel.append(heading,actions);
 dialog.insertBefore(panel,$('account-message'));
 link.addEventListener('click',startRobloxLink);unlink.addEventListener('click',unlinkRoblox);
 return panel;
}
function setRobloxStatus(text,error=false){const el=$('roblox-link-status');if(el){el.textContent=text;el.classList.toggle('is-error',error);}}
async function accessToken(){if(!supabase)return null;const {data,error}=await supabase.auth.getSession();if(error)throw error;return data.session?.access_token||null;}
async function refreshRobloxLink(){
 const panel=ensureRobloxPanel();if(!panel)return;panel.hidden=!currentUser;if(!currentUser||!supabase)return;
 try{
  setRobloxStatus('Checking linked account…');
  const token=await accessToken();if(!token)throw new Error('Sign in again to manage account links.');
  const response=await fetch(apiBase+'/api/roblox/link',{headers:{Authorization:'Bearer '+token}});
  const data=await response.json().catch(()=>({}));if(!response.ok)throw new Error(data.error||'Could not check your Roblox account.');
  if(data.linked&&data.account){setRobloxStatus('Linked as @'+(data.account.username||'Roblox user'));$('roblox-link-button').hidden=true;$('roblox-unlink-button').hidden=false;}
  else{setRobloxStatus('Not linked yet. Link your Roblox account to verify ownership.');$('roblox-link-button').hidden=false;$('roblox-unlink-button').hidden=true;}
 }catch(error){setRobloxStatus(error.message||'Roblox linking is not configured yet.',true);$('roblox-link-button').hidden=false;$('roblox-unlink-button').hidden=true;}
}
async function startRobloxLink(){
 const button=$('roblox-link-button');button.disabled=true;button.textContent='Opening Roblox…';
 try{
  const token=await accessToken();if(!token)throw new Error('Sign in to BLOCKVERSE first.');
  const response=await fetch(apiBase+'/api/roblox/oauth/start',{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:'{}'});
  const data=await response.json().catch(()=>({}));if(!response.ok)throw new Error(data.error||'Roblox linking is not ready yet.');
  if(!data.authorizationUrl)throw new Error('The server did not return a Roblox authorization URL.');
  window.location.assign(data.authorizationUrl);
 }catch(error){setRobloxStatus(error.message||'Could not start Roblox linking.',true);button.disabled=false;button.textContent='Link Roblox account';}
}
async function unlinkRoblox(){
 const button=$('roblox-unlink-button');if(!window.confirm('Unlink your Roblox account from BLOCKVERSE?'))return;
 button.disabled=true;
 try{
  const token=await accessToken();if(!token)throw new Error('Sign in again first.');
  const response=await fetch(apiBase+'/api/roblox/link',{method:'DELETE',headers:{Authorization:'Bearer '+token}});
  const data=await response.json().catch(()=>({}));if(!response.ok)throw new Error(data.error||'Could not unlink Roblox.');
  setRobloxStatus('Roblox account unlinked.');$('roblox-link-button').hidden=false;$('roblox-unlink-button').hidden=true;
 }catch(error){setRobloxStatus(error.message||'Could not unlink Roblox.',true);}
 finally{button.disabled=false;}
}
function paintUser(user){
 currentUser=user;
 const username=user?.user_metadata?.username||user?.email?.split('@')[0]||'Log in',initial=username[0]?.toUpperCase()||'G';
 $('nav-account-label').textContent=user?username:'Log in';$('nav-avatar').textContent=initial;$('welcome-avatar').textContent=initial;
 $('welcome-account').textContent=user?'Welcome, '+username+'!':'Welcome to BLOCKVERSE!';
 $('welcome-subaccount').textContent=user?'Your account is ready. Let’s play.':'Log in to save your favorites and creations.';
 $('account-logout').hidden=!user;$('account-form').hidden=!!user;$('account-tabs').hidden=!!user;$('roblox-login-button').hidden=!!user||mode!=='login';
 $('account-title').textContent=user?'You’re logged in':'Welcome back';
 $('account-description').textContent=user?'Signed in as @'+username:'Log in to play with your friends and keep your worlds.';
 const panel=ensureRobloxPanel();if(panel){panel.hidden=!user;if(user)refreshRobloxLink();}
}
function openAccount(){$('account-overlay').hidden=false;message('');if(!supabase)message('Account setup is not finished yet. Add VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY in Vercel.',true);else if(currentUser)refreshRobloxLink();}
function closeAccount(){$('account-overlay').hidden=true;}
async function startRobloxLogin(){
 const button=$('roblox-login-button');button.disabled=true;button.textContent='Opening Roblox…';
 try{
  const response=await fetch(apiBase+'/api/roblox/oauth/start',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({flow:'login'})});
  const data=await response.json().catch(()=>({}));if(!response.ok)throw new Error(data.error||'Roblox sign-in is not ready yet.');
  if(!data.authorizationUrl)throw new Error('The server did not return a Roblox authorization URL.');
  window.location.assign(data.authorizationUrl);
 }catch(error){message(error.message||'Could not start Roblox sign-in.',true);button.disabled=false;button.textContent='Continue with Roblox';}
}
$('roblox-login-button')?.addEventListener('click',startRobloxLogin);
$('profile-button')?.addEventListener('click',openAccount);$('account-close')?.addEventListener('click',closeAccount);
$('account-overlay')?.addEventListener('click',e=>{if(e.target===$('account-overlay'))closeAccount();});
$('login-tab')?.addEventListener('click',()=>setMode('login'));$('signup-tab')?.addEventListener('click',()=>setMode('signup'));
$('account-form')?.addEventListener('submit',async e=>{
 e.preventDefault();if(!supabase){message('Add the two Supabase environment variables in Vercel first.',true);return;}
 const password=$('account-password').value;
 if(password.length<8||password.length>128){message('Use a password between 8 and 128 characters.',true);return;}
 $('account-submit').disabled=true;$('account-submit').textContent='Please wait…';
 try{
  if(mode==='signup'){
   const username=$('account-username').value.trim().toLowerCase();
   const email=$('account-email').value.trim();
   if(!/^[a-z0-9_]{3,20}$/.test(username))throw new Error('Username must be 3–20 characters: letters, numbers, or underscores.');
   if(!email)throw new Error('Enter your email address.');
   const result=await supabase.auth.signUp({email,password,options:{data:{username}}});
   if(result.error)throw result.error;
   if(!result.data.session)message('Account created. Check your email to confirm it, then log in with your username.');
   else{paintUser(result.data.user);message('Your Blockverse account is ready!');setTimeout(closeAccount,700);}
  }else{
   const identifier=$('account-identifier').value.trim();
   if(!identifier)throw new Error('Enter your username or email.');
   let result;
   if(identifier.includes('@')){
    result=await supabase.auth.signInWithPassword({email:identifier,password});
   }else{
    const response=await fetch(apiBase+'/api/auth/login',{method:'POST',headers:{'Content-Type':'application/json','apikey':anon},body:JSON.stringify({username:identifier,password})});
    const data=await response.json().catch(()=>({}));
    if(!response.ok)throw new Error(data.error||'Invalid username or password.');
    result=await supabase.auth.setSession({access_token:data.access_token,refresh_token:data.refresh_token});
   }
   if(result.error)throw result.error;
   paintUser(result.data.user);message('You are signed in!');setTimeout(closeAccount,700);
  }
 }catch(err){message(err.message||'Could not sign in. Try again.',true);}
 finally{$('account-submit').disabled=false;$('account-submit').textContent=mode==='login'?'Log in':'Create account';}
});
$('account-logout')?.addEventListener('click',async()=>{if(!supabase)return;const {error}=await supabase.auth.signOut();if(error){message(error.message,true);return;}paintUser(null);setMode('login');message('You are logged out.');});
setMode('login');
if(supabase){supabase.auth.getSession().then(({data})=>paintUser(data.session?.user||null));supabase.auth.onAuthStateChange((_event,session)=>paintUser(session?.user||null));}
const query=new URLSearchParams(window.location.search);
if(query.get('roblox_linked')==='1'){
 query.delete('roblox_linked');const cleanUrl=window.location.pathname+(query.toString()?'?'+query.toString():'')+window.location.hash;history.replaceState({},'',cleanUrl);
 setTimeout(()=>{if(currentUser){openAccount();message('Your Roblox account was linked successfully.');refreshRobloxLink();}},500);
}
