// Independent deterministic ZIP fixture writer, not used by the runtime.
import {deflateRawSync} from "node:zlib";
export function zipFixture(entries:{path:string;content:string;deflate?:boolean;attrs?:number;descriptor?:boolean}[]):Uint8Array{
 const encoder=new TextEncoder(),locals:Uint8Array[]=[],centrals:Uint8Array[]=[];let offset=0,centralSize=0;
 function crc(bytes:Uint8Array){let c=0xffffffff;for(const b of bytes){c^=b;for(let bit=0;bit<8;bit++)c=(c>>>1)^((c&1)?0xedb88320:0);}return (c^0xffffffff)>>>0;}
 for(const item of entries){
  const name=encoder.encode(item.path),plain=encoder.encode(item.content),body=item.deflate?deflateRawSync(plain):plain,c=crc(plain),flags=0x800|(item.descriptor?8:0),method=item.deflate?8:0;
  const local=new Uint8Array(30+name.length+body.length+(item.descriptor?16:0)),l=new DataView(local.buffer);
  l.setUint32(0,0x04034b50,true);l.setUint16(4,20,true);l.setUint16(6,flags,true);l.setUint16(8,method,true);
  if(!item.descriptor){l.setUint32(14,c,true);l.setUint32(18,body.length,true);l.setUint32(22,plain.length,true);}
  l.setUint16(26,name.length,true);local.set(name,30);local.set(body,30+name.length);
  if(item.descriptor){const at=30+name.length+body.length;l.setUint32(at,0x08074b50,true);l.setUint32(at+4,c,true);l.setUint32(at+8,body.length,true);l.setUint32(at+12,plain.length,true);}
  const central=new Uint8Array(46+name.length),v=new DataView(central.buffer);
  v.setUint32(0,0x02014b50,true);v.setUint16(4,0x314,true);v.setUint16(6,20,true);v.setUint16(8,flags,true);v.setUint16(10,method,true);v.setUint32(16,c,true);v.setUint32(20,body.length,true);v.setUint32(24,plain.length,true);v.setUint16(28,name.length,true);v.setUint32(38,item.attrs??0x81a40000,true);v.setUint32(42,offset,true);central.set(name,46);
  locals.push(local);centrals.push(central);offset+=local.length;centralSize+=central.length;
 }
 const out=new Uint8Array(offset+centralSize+22);let at=0;for(const bytes of [...locals,...centrals]){out.set(bytes,at);at+=bytes.length;}
 const e=new DataView(out.buffer,at);e.setUint32(0,0x06054b50,true);e.setUint16(8,entries.length,true);e.setUint16(10,entries.length,true);e.setUint32(12,centralSize,true);e.setUint32(16,offset,true);return out;
}
