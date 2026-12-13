import * as fengari from 'fengari';
const {lua,lauxlib,lualib,to_luastring,to_jsstring}=fengari;
self.onmessage=({data})=>{
 const L=lauxlib.luaL_newstate();lualib.luaL_openlibs(L);
 const send=(type,payload={})=>self.postMessage({type,...payload});
 const str=i=>{const v=lua.lua_tostring(L,i);return v?to_jsstring(v):''};
 const num=(i,f=0)=>{const v=lua.lua_tonumber(L,i);return Number.isFinite(v)?v:f;};
 lua.lua_newtable(L);
 const fn=(name,callback)=>{lua.lua_pushjsfunction(L,callback);lua.lua_setfield(L,-2,to_luastring(name));};
 fn('createPart',()=>{send('create',{name:str(1).slice(0,40),x:num(2),y:num(3,1),z:num(4)});return 0;});
 fn('setColor',()=>{send('color',{name:str(1),color:str(2)});return 0;});
 fn('movePart',()=>{send('move',{name:str(1),x:num(2),y:num(3),z:num(4)});return 0;});
 lua.lua_setglobal(L,to_luastring('api'));
 lua.lua_pushjsfunction(L,()=>{const n=lua.lua_gettop(L),items=[];for(let i=1;i<=n;i++){const v=lua.lua_tostring(L,i);items.push(v?to_jsstring(v):String(lua.lua_tonumber(L,i)));}send('log',{text:items.join('\t')});return 0;});
 lua.lua_setglobal(L,to_luastring('print'));
 const status=lauxlib.luaL_loadstring(L,to_luastring(String(data.code||'')));
 if(status!==lua.LUA_OK){send('error',{message:to_jsstring(lua.lua_tostring(L,-1))});return;}
 const result=lua.lua_pcall(L,0,lua.LUA_MULTRET,0);
 if(result!==lua.LUA_OK)send('error',{message:to_jsstring(lua.lua_tostring(L,-1))});else send('log',{text:'Lua script finished.'});
};
