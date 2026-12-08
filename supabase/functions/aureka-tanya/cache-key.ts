export async function buildCacheKey(params: {
  moduleSlug?: string; unitScope: string; periodScope: string; fileHashes: string[]; prompt: string; context: string;
}): Promise<string> {
  const keyParts = [
    params.moduleSlug ?? null, params.unitScope.trim().toLowerCase(), params.periodScope.trim(),
    [...params.fileHashes].sort(), params.prompt.trim(), params.context,
  ];
  const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(JSON.stringify(keyParts)));
  return Array.from(new Uint8Array(hash), byte => byte.toString(16).padStart(2, "0")).join("");
}
