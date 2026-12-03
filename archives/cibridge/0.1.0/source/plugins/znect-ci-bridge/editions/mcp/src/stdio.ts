import { serveStdio } from "@modelcontextprotocol/server/stdio";
import { buildServer, configuration } from "./server";
const env = configuration();
serveStdio(() => buildServer(env));
