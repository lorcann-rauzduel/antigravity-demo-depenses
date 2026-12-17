import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { checkPage, getDeployedVersion } from "./site-check.js";

const READ_ONLY_ANNOTATIONS = {
  readOnlyHint: true,
  destructiveHint: false,
  idempotentHint: true,
  openWorldHint: true,
} as const;

function formatError(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export function createSiteCheckServer(fetchImpl: typeof fetch = fetch): McpServer {
  const server = new McpServer({
    name: "site-check",
    version: "0.1.0",
  });

  server.registerTool(
    "check_page",
    {
      title: "Vérifier une page web",
      description:
        "Récupère une page web en lecture seule et renvoie le code HTTP, le titre HTML (<title>) et si le texte attendu est présent dans la réponse.",
      inputSchema: {
        url: z
          .string()
          .url()
          .describe("Adresse complète (http:// ou https://) de la page à vérifier."),
        expected_text: z
          .string()
          .min(1)
          .describe("Texte attendu dans le contenu de la page."),
      },
      outputSchema: {
        url: z.string(),
        status: z.number().int(),
        title: z.string().nullable(),
        expected_text: z.string(),
        text_present: z.boolean(),
      },
      annotations: READ_ONLY_ANNOTATIONS,
    },
    async ({ url, expected_text }) => {
      try {
        const result = await checkPage(url, expected_text, fetchImpl);
        return {
          structuredContent: { ...result },
          content: [
            {
              type: "text",
              text: JSON.stringify(result, null, 2),
            },
          ],
        };
      } catch (error) {
        return {
          isError: true,
          content: [
            {
              type: "text",
              text: `Erreur lors de check_page : ${formatError(error)}`,
            },
          ],
        };
      }
    },
  );

  server.registerTool(
    "deployed_version",
    {
      title: "Version déployée du site",
      description:
        "Lit le fichier version.json à la racine d'un site en lecture seule et renvoie le commit déployé.",
      inputSchema: {
        url: z
          .string()
          .url()
          .describe("Adresse racine du site (http:// ou https://)."),
      },
      outputSchema: {
        url: z.string(),
        status: z.number().int(),
        commit: z.string(),
        raw: z.record(z.string(), z.unknown()),
      },
      annotations: READ_ONLY_ANNOTATIONS,
    },
    async ({ url }) => {
      try {
        const result = await getDeployedVersion(url, fetchImpl);
        return {
          structuredContent: { ...result },
          content: [
            {
              type: "text",
              text: JSON.stringify(result, null, 2),
            },
          ],
        };
      } catch (error) {
        return {
          isError: true,
          content: [
            {
              type: "text",
              text: `Erreur lors de deployed_version : ${formatError(error)}`,
            },
          ],
        };
      }
    },
  );

  return server;
}
