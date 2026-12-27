import { AwsClient } from "aws4fetch";

const deny = (status = 403) => new Response(null, { status });
export const privateHeaders = {
  "Cache-Control": "private, no-store, no-transform",
  "X-Content-Type-Options": "nosniff",
  "Cross-Origin-Resource-Policy": "same-origin",
};

// Read through the same private R2 binding used by the gallery listing.
// The raw binding is account-wide, so object() checks the subject prefix first.
async function readObject(bucket, key, method, headers, version) {
  const expected = version ?? headers.get("If-Match");
  const head = method === "HEAD";
  const range = !head && headers.get("Range");
  const match = range && /^bytes=(\d*)-(\d*)$/i.exec(range);
  if (range && (!match || (!match[1] && !match[2]))) return deny(416);

  let file;
  try {
    file = head
      ? await bucket.head(key)
      : await bucket.get(key, {
          onlyIf: expected
            ? { etagMatches: expected.replace(/^"|"$/g, "") }
            : undefined,
          range: range ? new Headers({ Range: range }) : undefined,
        });
  } catch (error) {
    if (range && error.message?.endsWith("(10039)")) return deny(416);
    console.error("R2 object read failed", method, error.name);
    return deny(503);
  }
  if (!file) return deny(404);
  if ((expected && expected !== file.httpEtag) || (!head && !file.body)) {
    await file.body?.cancel();
    return deny(412);
  }

  const type = file.httpMetadata?.contentType?.split(";")[0].trim() || "";
  const media = /^(audio|video)\/[\w.+-]+$/i.test(type);
  const image = /^image\/(jpeg|png|gif|webp|avif|bmp)$/i.test(type);
  const response = new Headers({
    ...privateHeaders,
    "Content-Security-Policy": "default-src 'none'; sandbox",
    "Content-Disposition": media ? "inline" : "attachment",
    "Content-Type": media || image ? type : "application/octet-stream",
    "Accept-Ranges": "bytes",
    "Content-Length": String(file.size),
    "Last-Modified": file.uploaded.toUTCString(),
    ETag: file.httpEtag,
  });
  if (head) {
    for (const name of ["original-filename-utf8", "sha256", "upload-id"]) {
      const value = file.customMetadata?.[name];
      if (value) response.set("x-amz-meta-" + name, value);
    }
    return new Response(null, { headers: response });
  }
  if (range) {
    const { offset, length } = file.range || {};
    const start = match[1]
      ? Number(match[1])
      : Math.max(0, file.size - Number(match[2]));
    const end =
      match[1] && match[2]
        ? Math.min(file.size - 1, Number(match[2]))
        : file.size - 1;
    // A storage implementation may ignore an unsatisfiable range and return
    // the entire object. Never label that response as a valid partial read.
    if (start > end || offset !== start || length !== end - start + 1) {
      await file.body.cancel();
      return deny(416);
    }
    response.set("Content-Length", String(length));
    response.set(
      "Content-Range",
      `bytes ${offset}-${offset + length - 1}/${file.size}`,
    );
  }
  return new Response(file.body, {
    status: range ? 206 : 200,
    headers: response,
  });
}

export async function object(request, scope, bucket) {
  const { method, headers } = request;
  const params = new URL(request.url).searchParams;
  const key = params.get("key") || "";
  if (
    !key.startsWith(scope.prefix) ||
    key === scope.prefix ||
    key.split("/").some((x) => x === ".." || x === ".")
  )
    return deny();
  if (method === "GET" || method === "HEAD")
    return readObject(bucket, key, method, headers, params.get("version"));

  const relative = key.slice(scope.prefix.length);
  const thumb = /^thumbnails\/[a-f0-9]{64}\.webp$/.test(relative);
  const hash = /^sha256\/([a-f0-9]{64})$/.exec(relative)?.[1];
  const target = new URL(
    scope.endpoint +
      "/" +
      scope.bucket +
      "/" +
      key.split("/").map(encodeURIComponent).join("/"),
  );
  const outgoing = new Headers();
  const copy = (name) => {
    if (headers.has(name)) outgoing.set(name, headers.get(name));
  };
  if (
    headers.get("Origin") !== new URL(request.url).origin ||
    headers.get("X-R2-Upload") !== "1"
  )
    return deny();
  const id = params.get("uploadId");
  if (id && hash) {
    target.searchParams.set("uploadId", id);
    if (method === "PUT") {
      const part = params.get("partNumber");
      if (!/^[1-9]\d{0,4}$/.test(part) || +part > 10000) return deny(400);
      target.searchParams.set("partNumber", part);
    } else if (method === "POST") {
      outgoing.set("If-None-Match", "*");
      outgoing.set("Content-Type", "application/xml");
    } else if (method !== "DELETE") return deny(405);
  } else if (method === "PUT" && thumb) {
    outgoing.set("Content-Type", "image/webp");
    outgoing.set("If-None-Match", "*");
  } else if (hash && (method === "PUT" || method === "POST")) {
    if (method === "POST") target.searchParams.set("uploads", "");
    else outgoing.set("If-None-Match", "*");
    outgoing.set("x-amz-meta-sha256", hash);
    copy("x-amz-meta-original-filename-utf8");
    copy("x-amz-meta-upload-id");
    copy("Content-Type");
  } else return deny(405);
  copy("Content-MD5");
  const client = new AwsClient({
    ...scope,
    service: "s3",
    region: "auto",
    retries: 0,
  });
  const result = await client.fetch(target, {
    method,
    headers: outgoing,
    body: request.body,
    // workerd only accepts "manual" or "follow". Never forward a signed
    // storage request or send the browser to a redirected destination.
    redirect: "manual",
  });
  if (result.status >= 300 && result.status < 400) {
    await result.body?.cancel();
    return deny(502);
  }
  // Uploaded HTML, SVG and scripts must never run on the Access origin.
  const response = new Headers({
    ...privateHeaders,
    "Content-Security-Policy": "default-src 'none'; sandbox",
    "Content-Disposition": "attachment",
  });
  for (const name of [
    "content-length",
    "content-range",
    "accept-ranges",
    "etag",
    "last-modified",
    "x-amz-meta-original-filename-utf8",
    "x-amz-meta-sha256",
    "x-amz-meta-upload-id",
    "x-amz-request-id",
  ]) {
    if (result.headers.has(name)) response.set(name, result.headers.get(name));
  }
  const type = result.headers.get("Content-Type") || "";
  response.set(
    "Content-Type",
    /^(audio|video)\/[\w.+-]+$/.test(type) ? type : "application/octet-stream",
  );
  return new Response(result.body, {
    status: result.status,
    headers: response,
  });
}
