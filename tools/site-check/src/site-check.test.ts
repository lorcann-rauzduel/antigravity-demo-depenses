import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { createSiteCheckServer } from "./server.js";
import {
  checkPage,
  extractTitle,
  getDeployedVersion,
  resolveVersionUrl,
} from "./site-check.js";

describe("extractTitle", () => {
  it("extracts and normalizes title text", () => {
    assert.equal(
      extractTitle("<html><head><title>  Mon   Site \n Démo </title></head></html>"),
      "Mon Site Démo",
    );
  });

  it("returns null when title tag is absent or empty", () => {
    assert.equal(extractTitle("<html><body>Hello</body></html>"), null);
    assert.equal(extractTitle("<title>   </title>"), null);
  });
});

describe("resolveVersionUrl", () => {
  it("resolves version.json at domain root or site subpath", () => {
    assert.equal(
      resolveVersionUrl("https://example.com"),
      "https://example.com/version.json",
    );
    assert.equal(
      resolveVersionUrl("https://example.com/"),
      "https://example.com/version.json",
    );
    assert.equal(
      resolveVersionUrl("https://user.github.io/demo-ci"),
      "https://user.github.io/demo-ci/version.json",
    );
    assert.equal(
      resolveVersionUrl("https://user.github.io/demo-ci/"),
      "https://user.github.io/demo-ci/version.json",
    );
    assert.equal(
      resolveVersionUrl("https://example.com/version.json"),
      "https://example.com/version.json",
    );
  });

  it("rejects non-http(s) URLs", () => {
    assert.throws(() => resolveVersionUrl("file:///etc/passwd"), /Protocole non supporté/);
  });
});

describe("checkPage", () => {
  it("returns status, title and whether expected text is present", async () => {
    const fakeFetch: typeof fetch = async () =>
      new Response("<html><head><title>Accueil</title></head><body>Bienvenue</body></html>", {
        status: 200,
        headers: { "Content-Type": "text/html" },
      });

    const found = await checkPage("https://example.com", "Bienvenue", fakeFetch);
    assert.equal(found.status, 200);
    assert.equal(found.title, "Accueil");
    assert.equal(found.text_present, true);

    const missing = await checkPage("https://example.com", "Absent", fakeFetch);
    assert.equal(missing.text_present, false);
  });
});

describe("getDeployedVersion", () => {
  it("reads version.json and extracts the deployed commit", async () => {
    let requestedUrl = "";
    const fakeFetch: typeof fetch = async (input) => {
      requestedUrl = String(input);
      return new Response(JSON.stringify({ commit: "d31e533", deployedAt: "2026-12-17" }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    };

    const result = await getDeployedVersion("https://example.com", fakeFetch);
    assert.equal(requestedUrl, "https://example.com/version.json");
    assert.equal(result.status, 200);
    assert.equal(result.commit, "d31e533");
  });

  it("throws on HTTP error", async () => {
    const fakeFetch: typeof fetch = async () => new Response("Not Found", { status: 404 });
    await assert.rejects(
      () => getDeployedVersion("https://example.com", fakeFetch),
      /HTTP 404/,
    );
  });
});

describe("MCP server tools", () => {
  it("lists both read-only tools and executes them", async () => {
    const fakeFetch: typeof fetch = async (input) => {
      const url = String(input);
      if (url.endsWith("/version.json")) {
        return new Response(JSON.stringify({ commit: "abc1234" }), { status: 200 });
      }
      return new Response("<title>Demo CI</title><p>Partage de dépenses</p>", {
        status: 200,
      });
    };

    const server = createSiteCheckServer(fakeFetch);
    const client = new Client({ name: "test-client", version: "0.1.0" });
    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();

    await Promise.all([server.connect(serverTransport), client.connect(clientTransport)]);

    try {
      const { tools } = await client.listTools();
      const names = tools.map((tool) => tool.name).sort();
      assert.deepEqual(names, ["check_page", "deployed_version"]);
      for (const tool of tools) {
        assert.equal(tool.annotations?.readOnlyHint, true);
      }

      const pageRes = await client.callTool({
        name: "check_page",
        arguments: { url: "https://example.com", expected_text: "Partage" },
      });
      assert.equal(pageRes.isError, undefined);
      assert.deepEqual(pageRes.structuredContent, {
        url: "https://example.com/",
        status: 200,
        title: "Demo CI",
        expected_text: "Partage",
        text_present: true,
      });

      const versionRes = await client.callTool({
        name: "deployed_version",
        arguments: { url: "https://example.com" },
      });
      assert.equal(versionRes.isError, undefined);
      assert.deepEqual(versionRes.structuredContent, {
        url: "https://example.com/version.json",
        status: 200,
        commit: "abc1234",
        raw: { commit: "abc1234" },
      });
    } finally {
      await Promise.all([client.close(), server.close()]);
    }
  });
});
