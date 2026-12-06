// E9 isolated research, request-local allowance only. Not platform billing.
export function createFinalReadAllowance(max:number,stop:AbortSignal){
 if(![1,3,5].includes(max))throw Error("invalid_final_read_allowance");
 let used=0,invalid=false,closed=false;
 const reject=()=>{invalid=true;throw Error("final_read_allowance_exhausted");};
 return {
  take(){if(closed||invalid||stop.aborted||used>=max)reject();used++;},
  forbid(){return reject();},
  finish(){const ok=!closed&&!invalid&&!stop.aborted&&used===max;closed=true;return ok;},
  close(){closed=true;},
  used(){return used;}
 };
}
