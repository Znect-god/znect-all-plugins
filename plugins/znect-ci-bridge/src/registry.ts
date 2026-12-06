export type CiProvider = "circleci" | "github-actions";

export interface ProjectRepository {
  fullName: string;
  componentId?: string;
}

export interface ProjectComponent {
  id: string;
  name: string;
  repository?: string;
  pathPrefix?: string;
}

export interface ProjectConnection {
  id: string;
  provider: CiProvider;
  /** Provider-native project identifier; for CircleCI this is gh/owner/repo or an opaque circleci/org/project slug. */
  projectSlug?: string;
  /** GitHub Actions: registered repository and immutable provider repository ID. */
  repository?: string;
  repositoryId?: number;
}

export interface ProjectRegistryEntry {
  id: string;
  name: string;
  repositories: ProjectRepository[];
  components: ProjectComponent[];
  connections: ProjectConnection[];
}

export interface ProjectRegistry {
  version: 1;
  projects: ProjectRegistryEntry[];
}

const MAX_REGISTRY_BYTES = 65_536;
export const MAX_REGISTERED_PROJECTS = 200;
export const MAX_PROJECT_CATALOG_CHARS = 256_000;
const ID_PATTERN = /^[a-z0-9][a-z0-9-]{1,62}$/;
const REPOSITORY_PATTERN = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/;
// CircleCI GitHub OAuth slugs are human-readable; GitHub App slugs are opaque.
// Preserve the exact value from Project Settings, never derive IDs from it.
export function isCircleCiProjectSlug(value: string): boolean {
  return value.length <= 256 && (/^(?:gh|github)\/[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(value) ||
    /^circleci\/[A-Za-z0-9_-]{1,120}\/[A-Za-z0-9_-]{1,120}$/.test(value)) &&
    value.split("/").every(part => part !== "." && part !== "..");
}

// GitHub OAuth aliases denote the same case-insensitive repository; opaque
// CircleCI integration identifiers must remain byte-for-byte identical.
export function canonicalCircleCiProjectSlug(value:string):string {
  return /^(?:gh|github)\//.test(value)?value.replace(/^github\//,"gh/").toLowerCase():value;
}
export function sameCircleCiProjectSlug(a:string,b:string):boolean {
  return isCircleCiProjectSlug(a)&&isCircleCiProjectSlug(b)&&canonicalCircleCiProjectSlug(a)===canonicalCircleCiProjectSlug(b);
}

// Resolve only an unambiguous registered identity, preserving configured spelling.
export function registeredCircleCiSlug(value:unknown,allowed:ReadonlySet<string>):string|undefined {
  if(typeof value!=="string"||!isCircleCiProjectSlug(value))return undefined;
  let match:string|undefined;
  for(const slug of allowed)if(sameCircleCiProjectSlug(slug,value)){
    if(match!==undefined)return undefined;
    match=slug;
  }
  return match;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function assertAllowedKeys(value: Record<string, unknown>, allowed: readonly string[], field: string): void {
  const unexpected = Object.keys(value).filter((key) => !allowed.includes(key));
  if (unexpected.length > 0) {
    throw new Error(`Unknown project registry field(s) at ${field}: ${unexpected.join(", ")}.`);
  }
}

function requiredString(value: unknown, field: string, max = 160): string {
  if (typeof value !== "string" || value.length === 0 || value.length > max || value.trim() !== value) {
    throw new Error(`Invalid project registry field: ${field}.`);
  }
  return value;
}

/**
 * Parse the non-secret project registry supplied through ZNECT_PROJECT_REGISTRY.
 * Provider credentials are deliberately not part of this document.
 */
export function parseProjectRegistry(raw: string): ProjectRegistry {
  if (new TextEncoder().encode(raw).byteLength > MAX_REGISTRY_BYTES) {
    throw new Error("Project registry exceeds the 64 KiB limit.");
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new Error("Project registry must contain valid JSON.");
  }
  if (!isRecord(parsed) || parsed.version !== 1 || !Array.isArray(parsed.projects)) {
    throw new Error("Project registry must use schema version 1 and contain a projects array.");
  }
  assertAllowedKeys(parsed, ["version", "projects"], "root");
  if (parsed.projects.length > MAX_REGISTERED_PROJECTS) throw new Error("Project registry supports at most "+MAX_REGISTERED_PROJECTS+" projects; use a larger registry backend when available. Existing projects are not removed.");

  const projectIds = new Set<string>();
  const connectionIds = new Set<string>();
  const projects: ProjectRegistryEntry[] = [];

  for (const [projectIndex, candidate] of parsed.projects.entries()) {
    if (!isRecord(candidate)) throw new Error(`Invalid project at index ${projectIndex}.`);
    assertAllowedKeys(candidate, ["id", "name", "repositories", "components", "connections"], `projects[${projectIndex}]`);
    const id = requiredString(candidate.id, `projects[${projectIndex}].id`, 63);
    if (!ID_PATTERN.test(id) || projectIds.has(id)) throw new Error(`Invalid or duplicate project ID: ${id}.`);
    projectIds.add(id);
    const name = requiredString(candidate.name, `projects[${projectIndex}].name`);

    const repositoriesRaw = candidate.repositories ?? [];
    const componentsRaw = candidate.components ?? [];
    const connectionsRaw = candidate.connections ?? [];
    if (!Array.isArray(repositoriesRaw) || !Array.isArray(componentsRaw) || !Array.isArray(connectionsRaw)) {
      throw new Error(`Project ${id} repositories, components and connections must be arrays.`);
    }

    const repositories: ProjectRepository[] = repositoriesRaw.map((item, index) => {
      if (!isRecord(item)) throw new Error(`Invalid repository at projects[${projectIndex}].repositories[${index}].`);
      assertAllowedKeys(item, ["fullName", "componentId"], `projects[${projectIndex}].repositories[${index}]`);
      const fullName = requiredString(item.fullName, `projects[${projectIndex}].repositories[${index}].fullName`, 200);
      if (!REPOSITORY_PATTERN.test(fullName)) throw new Error(`Invalid repository name: ${fullName}.`);
      const componentId = item.componentId === undefined
        ? undefined
        : requiredString(item.componentId, `projects[${projectIndex}].repositories[${index}].componentId`, 63);
      return { fullName, ...(componentId ? { componentId } : {}) };
    });

    const components: ProjectComponent[] = componentsRaw.map((item, index) => {
      if (!isRecord(item)) throw new Error(`Invalid component at projects[${projectIndex}].components[${index}].`);
      assertAllowedKeys(item, ["id", "name", "repository", "pathPrefix"], `projects[${projectIndex}].components[${index}]`);
      const componentId = requiredString(item.id, `projects[${projectIndex}].components[${index}].id`, 63);
      if (!ID_PATTERN.test(componentId)) throw new Error(`Invalid component ID: ${componentId}.`);
      const componentName = requiredString(item.name, `projects[${projectIndex}].components[${index}].name`);
      const repository = item.repository === undefined ? undefined : requiredString(item.repository, "component.repository", 200);
      if (repository && !REPOSITORY_PATTERN.test(repository)) throw new Error(`Invalid component repository: ${repository}.`);
      const pathPrefix = item.pathPrefix === undefined ? undefined : requiredString(item.pathPrefix, "component.pathPrefix", 512);
      if (pathPrefix !== undefined) {
        const segments = pathPrefix.split("/");
        const safeSegments = pathPrefix.endsWith("/") ? segments.slice(0, -1) : segments;
        if (pathPrefix.startsWith("/") || safeSegments.length === 0 ||
            safeSegments.some((segment) =>
              segment.length === 0 || segment === "." || segment === ".." ||
              !/^[A-Za-z0-9._-]+$/.test(segment)
            )) {
          throw new Error("Component pathPrefix must be a relative safe path.");
        }
      }
      return { id: componentId, name: componentName, ...(repository ? { repository } : {}), ...(pathPrefix ? { pathPrefix } : {}) };
    });
    const componentIds = new Set(components.map((component) => component.id));
    if (componentIds.size !== components.length) throw new Error(`Project ${id} contains duplicate component IDs.`);
    for (const repository of repositories) {
      if (repository.componentId && !componentIds.has(repository.componentId)) {
        throw new Error(`Repository ${repository.fullName} references unknown component ${repository.componentId}.`);
      }
    }
    for (const component of components) {
      if (component.repository && !repositories.some((repository) => repository.fullName === component.repository)) {
        throw new Error(`Component ${component.id} references an unregistered repository.`);
      }
    }

    const connections: ProjectConnection[] = connectionsRaw.map((item, index) => {
      if (!isRecord(item)) throw new Error(`Invalid connection at projects[${projectIndex}].connections[${index}].`);
      assertAllowedKeys(item, ["id", "provider", "projectSlug", "repository", "repositoryId"], `projects[${projectIndex}].connections[${index}]`);
      const connectionId = requiredString(item.id, `projects[${projectIndex}].connections[${index}].id`, 63);
      if (!ID_PATTERN.test(connectionId)) throw new Error(`Invalid connection ID: ${connectionId}.`);
      const provider = item.provider;
      if (provider !== "circleci" && provider !== "github-actions") throw new Error(`Unsupported CI provider: ${String(provider)}.`);
      const key = `${id}:${connectionId}`;
      if (connectionIds.has(key)) throw new Error(`Duplicate connection ID: ${connectionId} in project ${id}.`);
      connectionIds.add(key);
      if(provider==="github-actions"){
        if(item.projectSlug!==undefined)throw new Error("GitHub Actions connection must not have a CircleCI slug.");
        const repository=requiredString(item.repository,"connection.repository",200);
        if(!REPOSITORY_PATTERN.test(repository)||repository.split("/").some(part=>part==="."||part==="..")||
           !repositories.some(repo=>repo.fullName.toLowerCase()===repository.toLowerCase())||
           typeof item.repositoryId!=="number"||!Number.isSafeInteger(item.repositoryId)||item.repositoryId<=0)
          throw new Error("GitHub Actions connection requires a registered repository and positive safe repository ID.");
        return {id:connectionId,provider,repository,repositoryId:item.repositoryId};
      }
      if(item.repository!==undefined||item.repositoryId!==undefined)throw new Error("CircleCI connection must not contain GitHub Actions identity fields.");
      const projectSlug = item.projectSlug === undefined
        ? undefined
        : requiredString(item.projectSlug, `projects[${projectIndex}].connections[${index}].projectSlug`, 256);
      if (provider === "circleci" && (!projectSlug || !isCircleCiProjectSlug(projectSlug))) {
        throw new Error(`CircleCI connection ${connectionId} requires a valid projectSlug.`);
      }
      return { id: connectionId, provider, ...(projectSlug ? { projectSlug } : {}) };
    });
        projects.push({ id, name, repositories, components, connections });
  }

  const circleCiSlugs = projects.flatMap((project) =>
    project.connections.filter((connection) => connection.provider === "circleci").map((connection) => connection.projectSlug!)
  );
  if (new Set(circleCiSlugs.map(canonicalCircleCiProjectSlug)).size !== circleCiSlugs.length) {
    throw new Error("A CircleCI project slug may only be registered once.");
  }

  const github=projects.flatMap(project=>project.connections.filter(c=>c.provider==="github-actions"));
  if(new Set(github.map(c=>c.repositoryId)).size!==github.length||new Set(github.map(c=>c.repository!.toLowerCase())).size!==github.length)
    throw new Error("A GitHub Actions repository may only be registered once.");
  return { version: 1, projects };
}


// Text configuration may exceed a single hosting variable's size.
// A trusted manifest plus numbered fragments keeps the existing JSON schema,
// aggregate byte limit and cross-project uniqueness validation unchanged.
type ConfigName = "ZNECT_PROJECT_REGISTRY" | "ZNECT_RELAY_POLICY";
const CONFIG_PARTS = 16;
const CONFIG_PART_BYTES = 4096;
function configField(env: object, key: string): unknown {
  return (env as Record<string, unknown>)[key];
}
function configPartKey(name: ConfigName, index: number): string {
  return name + "_PART_" + String(index).padStart(2, "0");
}
export function hasConfigParts(env: object, name: ConfigName): boolean {
  for (let i=1;i<=CONFIG_PARTS;i++) if(configField(env,configPartKey(name,i))!==undefined)return true;
  return false;
}
export function readConfigText(env: object, name: ConfigName): string | undefined {
  const raw=configField(env,name);
  const fragments=hasConfigParts(env,name);
  const invalid=()=>new Error("Invalid or incomplete configuration fragments.");
  if(raw===undefined){if(fragments)throw invalid();return undefined;}
  if(typeof raw!=="string")throw invalid();
  const marker=/^@parts:([1-9]|1[0-6])$/.exec(raw);
  if(!marker){if(fragments||raw.startsWith("@parts:"))throw invalid();return raw;}
  const count=Number(marker[1]),parts:string[]=[];
  const encoder=new TextEncoder();
  for(let i=1;i<=CONFIG_PARTS;i++){
    const value=configField(env,configPartKey(name,i));
    if(i>count){if(value!==undefined)throw invalid();continue;}
    if(typeof value!=="string"||value.length===0||encoder.encode(value).byteLength>CONFIG_PART_BYTES)throw invalid();
    parts.push(value);
  }
  const combined=parts.join("");
  if(encoder.encode(combined).byteLength>MAX_REGISTRY_BYTES)throw invalid();
  return combined;
}

const EMPTY_PROJECT_REGISTRY = JSON.stringify({ version: 1, projects: [] });

export function loadProjectRegistry(raw?: string): ProjectRegistry {
  return parseProjectRegistry(raw ?? EMPTY_PROJECT_REGISTRY);
}

export function findProject(registry: ProjectRegistry, projectId: string): ProjectRegistryEntry | undefined {
  return registry.projects.find((project) => project.id === projectId);
}

export function findCircleCiProject(
  registry: ProjectRegistry,
  projectSlug: string
): { project: ProjectRegistryEntry; connection: ProjectConnection } | undefined {
  for (const project of registry.projects) {
    const connection = project.connections.find((candidate) =>
      candidate.provider === "circleci" && !!candidate.projectSlug && sameCircleCiProjectSlug(candidate.projectSlug,projectSlug)
    );
    if (connection) return { project, connection };
  }
  return undefined;
}

/**
 * Resolve a configured provider connection without silently selecting the first
 * one when a project has multiple connections for the same provider.
 */
export function selectProjectConnection(
  project: ProjectRegistryEntry,
  provider: CiProvider,
  connectionId?: string
): ProjectConnection {
  const matches = project.connections.filter((connection) => connection.provider === provider);
  if (connectionId) {
    const selected = matches.find((connection) => connection.id === connectionId);
    if (!selected) throw new Error(`Project ${project.id} has no ${provider} connection named ${connectionId}.`);
    return selected;
  }
  if (matches.length === 0) throw new Error(`Project ${project.id} has no ${provider} connection.`);
  if (matches.length > 1) {
    throw new Error(`Project ${project.id} has multiple ${provider} connections; provide connection_id.`);
  }
  return matches[0];
}

/**
 * Derive registry/configuration/provider states without implying live reachability.
 * Provider availability is only established by a provider-specific read probe.
 */
export function describeProjectStatus(project: ProjectRegistryEntry) {
  return {
    id: project.id,
    name: project.name,
    status: "registered" as const,
    ci_status: project.connections.length === 0 ? "not_configured" as const : "configured" as const,
    providers: [...new Set(project.connections.map((connection) => connection.provider))],
    connections: project.connections.map((connection) => ({
      id: connection.id,
      provider: connection.provider,
      status: "configured" as const,
      provider_availability: "not_checked" as const
    }))
  };
}
