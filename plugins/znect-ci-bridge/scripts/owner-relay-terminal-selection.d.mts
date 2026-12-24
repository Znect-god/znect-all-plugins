import type {OwnerRelaySelection,OwnerRelaySelectionContext} from "./owner-relay-enrollment-scheduler.mjs";
import type {ConfiguredRoute} from "./configured-relay.mjs";
export function selectOwnerEnrollmentTerminal(options:OwnerRelaySelectionContext & {now:number;readRuns:(route:ConfiguredRoute)=>Promise<unknown>;lookup:(selection:OwnerRelaySelection)=>Promise<unknown>}):Promise<OwnerRelaySelection|null>;
