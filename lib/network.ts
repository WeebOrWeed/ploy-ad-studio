import { lookup } from "node:dns/promises";
import { request } from "node:https";
import ipaddr from "ipaddr.js";

export function storeUrl(input: string) {
  const parsed = new URL(/^https?:\/\//i.test(input) ? input.trim() : "https://" + input.trim());
  if (parsed.username || parsed.password || parsed.port || parsed.protocol !== "https:"
    || !parsed.hostname.includes(".") || parsed.hostname.endsWith(".")
    || ipaddr.isValid(parsed.hostname) || /\.(localhost|local|internal|test|example|invalid|onion)$/i.test(parsed.hostname)) {
    throw new Error("Enter a public HTTPS store or product URL.");
  }
  parsed.hash = "";
  return parsed;
}

export async function publicAddress(url: URL) {
  const addresses = await lookup(url.hostname, { all: true });
  if (!addresses.length || addresses.some(({ address }) => ipaddr.process(address).range() !== "unicast")) {
    throw new Error("This URL resolves to a restricted network.");
  }
  return addresses[0];
}

export function domainOf(url: URL) {
  return url.hostname.toLowerCase().replace(/^www\./, "");
}

export async function getImage(input: string, redirects = 0): Promise<Buffer> {
  if (redirects > 3) throw new Error("Too many image redirects.");
  const url = storeUrl(input);
  const pinned = await publicAddress(url);
  return new Promise((resolve, reject) => {
    const req = request(url, {
      headers: { Accept: "image/*", "User-Agent": "PloyAdStudio/1.0" },
      signal: AbortSignal.timeout(7000),
      lookup: (_hostname, options, callback) => {
        if (typeof options === "object" && options.all) callback(null, [pinned]);
        else callback(null, pinned.address, pinned.family);
      },
    }, (res) => {
      if (res.statusCode && res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
        res.destroy();
        try { resolve(getImage(new URL(res.headers.location, url).href, redirects + 1)); }
        catch (error) { reject(error); }
        return;
      }
      if (res.statusCode !== 200 || !/^image\/(avif|gif|jpeg|png|webp)(?:;|$)/i.test(res.headers["content-type"] ?? "")) {
        res.destroy();
        reject(new Error("The store did not return a supported image."));
        return;
      }
      const chunks: Buffer[] = [];
      let size = 0;
      res.on("data", (chunk: Buffer) => {
        size += chunk.length;
        if (size > 7_500_000) {
          reject(new Error("The image exceeds the download limit."));
          res.destroy();
        } else chunks.push(chunk);
      });
      res.on("end", () => resolve(Buffer.concat(chunks)));
      res.on("error", reject);
    });
    req.on("error", reject);
    req.end();
  });
}
