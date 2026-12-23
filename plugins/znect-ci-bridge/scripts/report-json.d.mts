export function jsonFragments(value:unknown,depth?:number):Generator<string>;
export function parseUniqueJson(raw:string,reviver?:(key:string,value:unknown)=>unknown):unknown;
export function blankJsonlLine(raw:string):boolean;
export function parseStructuredJsonlRecord(raw:string):unknown;
