import type {ProjectRegistry} from "./registry";
import type {GithubActionsConfig} from "./providers/github-actions.mjs";
export function parseGithubActionsCredentials(raw:unknown):Map<string,string>;
export function githubActionsSecretValues(raw:unknown):string[];
export function resolveGithubActionsConnection(registry:ProjectRegistry,raw:unknown,projectId:string,connectionId:string,otherSecrets?:unknown[]):GithubActionsConfig;

export interface PublicGithubInput {repository:string;repositoryId:number;token:string}
export function parsePublicGithubInput(value:unknown):PublicGithubInput;
export function publicGithubReadPath(path:string):boolean;
