import { createClient } from '@supabase/supabase-js';
import './account.css';
const $=id=>document.getElementById(id);
const url=import.meta.env.VITE_SUPABASE_URL||'';
const anon=import.meta.env.VITE_SUPABASE_ANON_KEY||'';
const supabase=url&&anon?createClient(url,anon):null;
let signedInUser=null,walletBusy=false;
const say=(text,error=false)=>{const el=$('wallet-message');if(el){el.textContent=text;el.style.color=error?'#c03945':'';}};
function paintWallet(data){
 $('wallet-tix').textContent=Number(data?.tix??0).toLocaleString();
 $('wallet-robux').textContent=Number(data?.b_robux??0).toLocaleString();
 document.querySelectorAll('[data-rig]').forEach(b=>b.classList.toggle('active',b.dataset.rig===(data?.avatar_rig||'R6')));
}
function lockWallet(){
 $('wallet-tix').textContent='—';$('wallet-robux').textContent='—';
 $('wallet-account-state').textContent='Sign in to use Tix and B-Robux.';
 $('wallet-login').hidden=false;$('wallet-convert-button').disabled=true;
 document.querySelectorAll('[data-rig]').forEach(b=>b.disabled=true);
 say('Log in to access your wallet.');
}
async function loadWallet(){
 if(!signedInUser||!supabase){lockWallet();return;}
 $('wallet-account-state').textContent='Signed in as '+signedInUser.email;
 $('wallet-login').hidden=true;$('wallet-convert-button').disabled=false;
 document.querySelectorAll('[data-rig]').forEach(b=>b.disabled=false);
 const {data,error}=await supabase.rpc('bv_get_wallet');
 if(error){say('Wallet database setup required. Run supabase/blockverse_wallet.sql in Supabase SQL Editor.',true);$('wallet-tix').textContent='—';$('wallet-robux').textContent='—';return;}
 const row=Array.isArray(data)?data[0]:data;
 if(row){paintWallet(row);window.dispatchEvent(new CustomEvent('blockverse:rig',{detail:row.avatar_rig||'R6'}));say('Wallet ready. B-Robux is BLOCKVERSE-only.');}
}
$('wallet-login')?.addEventListener('click',()=>$('profile-button')?.click());
$('wallet-convert-button')?.addEventListener('click',async()=>{
 if(!signedInUser||walletBusy){say('Log in first to convert Tix.',true);return;}
 const amount=Number($('wallet-convert-amount').value);
 if(!Number.isSafeInteger(amount)||amount<10||amount%10!==0){say('Enter a whole number of at least 10 Tix, in multiples of 10.',true);return;}
 walletBusy=true;$('wallet-convert-button').disabled=true;
 const {data,error}=await supabase.rpc('bv_convert_tix',{p_tix:amount});
 walletBusy=false;$('wallet-convert-button').disabled=false;
 if(error){say(error.message||'Conversion failed.',true);return;}
 const row=Array.isArray(data)?data[0]:data;if(row)paintWallet(row);
 say('Converted '+amount+' Tix into '+(amount/10)+' B-Robux!');
});
document.querySelectorAll('[data-rig]').forEach(button=>button.addEventListener('click',async()=>{
 if(!signedInUser){say('Log in to save your avatar rig.',true);return;}
 const rig=button.dataset.rig;
 const {data,error}=await supabase.rpc('bv_set_avatar_rig',{p_rig:rig});
 if(error){say(error.message||'Could not save avatar rig.',true);return;}
 window.dispatchEvent(new CustomEvent('blockverse:rig',{detail:rig}));
 document.querySelectorAll('[data-rig]').forEach(b=>b.classList.toggle('active',b===button));
 say(rig+' avatar saved to your account.');
}));
if(supabase){
 supabase.auth.getSession().then(({data})=>{signedInUser=data.session?.user||null;loadWallet();});
 supabase.auth.onAuthStateChange((_event,session)=>{signedInUser=session?.user||null;loadWallet();});
}else lockWallet();
