/** Overlay SDK 1.0. Global in sandboxed .owidget documents. */
declare namespace OverlaySDK {
 type Off=()=>void;
 type Listener<T>=(callback:(value:T)=>void)=>Off;
 type Value=string|string[]|boolean|number;
 type Settings=Record<string,Value>;
 type Json=null|string|boolean|number|Json[]|{[key:string]:Json};
 type Permission="music.read"|"chat.read"|"events.read"|"stream.read"|"timer.read"|"obs.read"|"storage";
 type Connection="connected"|"loading"|"error"|"disconnected"|"unavailable";
 interface Track {provider:"windows"|"demo";title:string;artist:string;album:string;artworkUrl:string;durationMs:number;positionMs:number;isPlaying:boolean}
 interface Timer {mode:string;phase:"normal"|"attention"|"final"|"completion";status:"idle"|"running"|"paused"|"completed";durationMs:number;remainingMs:number|null;elapsedMs:number}
 interface Message {id:string;userId:string;channelId?:string;username:string;displayName:string;color?:string;text:string;timestamp:number;provider:string;roles:string[];badges:{set:string;version:string;image?:string}[];fragments?:{text:string;emote?:string}[];bits?:number;reply?:string}
 type ChatEvent={type:"message";message:Message}|{type:"remove";id:string}|{type:"removeUser";userId:string}|{type:"clear"};
 interface Activity {id:string;type:"subscriber"|"follower"|"gift"|"resub"|"raid"|"bits"|"donation";provider:string;timestamp:number;username:string;displayName?:string;months?:number;viewers?:number;count?:number;amount?:number;currency?:string;metadata?:Record<string,string|number|boolean>}
 type Stream={live:false}|{live:true;title:string;viewers:number;game:string;startedAt:string};
 interface Topic<T>{getCurrent():Promise<T>;onChange:Listener<T>}
 interface API {
 onReady(callback:()=>void):Off;
 runtime:{readonly sdkVersion:"1.0";readonly connected:boolean;readonly mode:"loading"|"preview"|"obs"|"editor";readonly instanceId:string;readonly permissions:Permission[];onConnection:Listener<boolean>};
 music:Topic<Track|null>;
 chat:Topic<ChatEvent|null>&{onMessage:Listener<Message>;onClear:Listener<void>;onDelete:Listener<string>;onRemoveUser:Listener<string>;onStatus:Listener<Connection>};
 events:Topic<Activity|null>&{onEvent:Listener<Activity>;onStatus:Listener<Connection>};
 stream:Topic<Stream|null>;
 obs:Topic<{connected:boolean;scene:string|null}|null>;
 timer:Topic<Timer|null>;
 settings:Topic<Settings>&{set(patch:Settings):Promise<Settings>;reset():Promise<Settings>;onAction:Listener<string>};
 storage:{get(key:string):Promise<Json>;set(key:string,value:Json):Promise<void>;remove(key:string):Promise<void>};
 editor:{action(id:string):Promise<void>;pickAsset(id:string):Promise<void>};
 assets:{url(path:string):string};
 }
}
declare const Overlay:OverlaySDK.API;
