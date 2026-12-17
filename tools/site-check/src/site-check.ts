export interface CheckPageResult {
  url: string;
  status: number;
  title: string | null;
  expected_text: string;
  text_present: boolean;
}

export interface DeployedVersionResult {
  url: string;
  status: number;
  commit: string;
  raw: Record<string, unknown>;
}

const DEFAULT_TIMEOUT_MS = 10_000;

function assertHttpUrl(rawUrl: string): URL {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new Error(`Adresse invalide : "${rawUrl}"`);
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new Error(
      `Protocole non supporté (${parsed.protocol}) : seules les URLs http et https sont autorisées.`,
    );
  }
  return parsed;
}

export function extractTitle(html: string): string | null {
  const match = html.match(/<title\b[^>]*>([\s\S]*?)<\/title>/i);
  if (!match?.[1]) {
    return null;
  }
  const normalized = match[1].replace(/\s+/g, " ").trim();
  return normalized.length > 0 ? normalized : null;
}

export function resolveVersionUrl(siteUrl: string): string {
  const parsed = assertHttpUrl(siteUrl);
  parsed.search = "";
  parsed.hash = "";
  if (parsed.pathname.endsWith("/version.json")) {
    return parsed.toString();
  }
  if (!parsed.pathname.endsWith("/")) {
    parsed.pathname = `${parsed.pathname}/`;
  }
  return new URL("version.json", parsed).toString();
}

export async function checkPage(
  rawUrl: string,
  expectedText: string,
  fetchImpl: typeof fetch = fetch,
): Promise<CheckPageResult> {
  const parsedUrl = assertHttpUrl(rawUrl);
  const response = await fetchImpl(parsedUrl.toString(), {
    method: "GET",
    redirect: "follow",
    signal: AbortSignal.timeout(DEFAULT_TIMEOUT_MS),
  });

  const body = await response.text();
  const title = extractTitle(body);
  const textPresent = body.includes(expectedText);

  return {
    url: response.url || parsedUrl.toString(),
    status: response.status,
    title,
    expected_text: expectedText,
    text_present: textPresent,
  };
}

function extractCommit(payload: Record<string, unknown>): string | null {
  const candidateKeys = [
    "commit",
    "sha",
    "git_sha",
    "gitCommit",
    "revision",
    "version",
  ] as const;

  for (const key of candidateKeys) {
    const value = payload[key];
    if (typeof value === "string" && value.trim().length > 0) {
      return value.trim();
    }
  }
  return null;
}

export async function getDeployedVersion(
  siteUrl: string,
  fetchImpl: typeof fetch = fetch,
): Promise<DeployedVersionResult> {
  const versionUrl = resolveVersionUrl(siteUrl);
  const response = await fetchImpl(versionUrl, {
    method: "GET",
    redirect: "follow",
    headers: { Accept: "application/json" },
    signal: AbortSignal.timeout(DEFAULT_TIMEOUT_MS),
  });

  if (!response.ok) {
    throw new Error(
      `Impossible de lire ${versionUrl} : HTTP ${response.status} ${response.statusText}`.trim(),
    );
  }

  let parsed: unknown;
  try {
    parsed = await response.json();
  } catch {
    throw new Error(`Le fichier ${versionUrl} ne contient pas un JSON valide.`);
  }

  if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new Error(`Le fichier ${versionUrl} doit contenir un objet JSON.`);
  }

  const record = parsed as Record<string, unknown>;
  const commit = extractCommit(record);
  if (!commit) {
    throw new Error(
      `Aucun champ de commit trouvé dans ${versionUrl} (champs attendus : commit, sha, git_sha, gitCommit, revision ou version).`,
    );
  }

  return {
    url: response.url || versionUrl,
    status: response.status,
    commit,
    raw: record,
  };
}
