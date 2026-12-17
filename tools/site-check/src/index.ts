import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { createSiteCheckServer } from "./server.js";

async function main(): Promise<void> {
  const server = createSiteCheckServer();
  const transport = new StdioServerTransport();
  await server.connect(transport);
}

main().catch((error: unknown) => {
  console.error("Erreur fatale du serveur MCP site-check :", error);
  process.exit(1);
});
