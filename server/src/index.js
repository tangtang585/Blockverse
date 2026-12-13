import { Server, Room } from 'colyseus';
import { WebSocketTransport } from '@colyseus/ws-transport';
import { Schema, MapSchema, type } from '@colyseus/schema';
import http from 'node:http';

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

class WorldRoom extends Room {
  maxClients=24;
  onCreate(){this.setState(new WorldState());this.onMessage('move',(client,data)=>{const p=this.state.players.get(client.sessionId);if(!p||!data)return;p.x=Math.max(-22,Math.min(22,Number(data.x)||0));p.z=Math.max(-22,Math.min(22,Number(data.z)||0));});this.onMessage('nickname',(client,data)=>{const p=this.state.players.get(client.sessionId);if(p&&typeof data?.nickname==='string')p.nickname=data.nickname.slice(0,20);});}
  onJoin(client,options){const p=new Player();p.nickname=typeof options?.nickname==='string'?options.nickname.slice(0,20):'Guest';this.state.players.set(client.sessionId,p);}
  onLeave(client){this.state.players.delete(client.sessionId);}
}
const port=Number(process.env.PORT||2567);
const server=new Server({transport:new WebSocketTransport({server:http.createServer()})});
server.define('world',WorldRoom);
server.listen(port);
console.log('BLOCKVERSE multiplayer server listening on',port);
