// Narrow typing for the native SHA-256 interface used by large-log.ts.
// Worker targets use nodejs_compat; the independent MCP target uses Node.
// No runtime polyfill or additional dependency is introduced.
declare module "node:crypto" {
  interface CibridgeStreamHash {
    update(data:string|Uint8Array):CibridgeStreamHash;
    digest(encoding:"hex"):string;
  }
  export function createHash(algorithm:"sha256"):CibridgeStreamHash;
}
