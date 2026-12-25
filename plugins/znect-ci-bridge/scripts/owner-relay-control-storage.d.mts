export const OWNER_RELAY_CONTROL_ORIGIN: "https://owner-relay-control";
export function ownerRelayControlName(hostEnrollmentRaw: string): string;
export interface OwnerRelayControlOptions {
  state: DurableObjectState;
  namespace: DurableObjectNamespace;
  hostEnrollmentRaw: string;
  policyRaw: string | undefined;
  hostArtifactRaw?: string;
  clock: () => number;
}
export function dispatchOwnerRelayControl(request: Request, options: OwnerRelayControlOptions): Promise<Response>;

export function createOwnerRelayControlClient(options:{namespace:DurableObjectNamespace;hostEnrollmentRaw:string}): Readonly<{
 status:()=>Promise<unknown>;install:(expectedPrevious:string|null)=>Promise<unknown>;revoke:(expectedCurrent:string)=>Promise<unknown>;
 issueChallenge:()=>Promise<unknown>;prove:(challengeId:string,responseSha256:string)=>Promise<unknown>;lookup:(selection:unknown)=>Promise<unknown>;
 prepare:(leaseId:string,selection:unknown,receipt:unknown)=>Promise<unknown>;
 assertReservation:(logicalKey:string,reservationId:string,claimSha256:string)=>Promise<unknown>;
 recordOutcome:(logicalKey:string,reservationId:string,claimSha256:string,outcome:unknown)=>Promise<unknown>;
 prepareArtifact:(leaseId:string)=>Promise<unknown>;
 assertArtifactReservation:(logicalKey:string,reservationId:string,claimSha256:string)=>Promise<unknown>;
 recordArtifactOutcome:(logicalKey:string,reservationId:string,claimSha256:string,outcome:unknown)=>Promise<unknown>;
}>;
