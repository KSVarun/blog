import { AwsClient } from "aws4fetch";

const deny = (status = 403) => new Response(null, { status });
export const privateHeaders = {
  "Cache-Control": "private, no-store",
  "X-Content-Type-Options": "nosniff",
  "Cross-Origin-Resource-Policy": "same-origin",
};

export async function object(request, scope) {
  const { method, headers } = request;
  const params = new URL(request.url).searchParams;
  const key = params.get("key") || "";
  if (
    !key.startsWith(scope.prefix) ||
    key === scope.prefix ||
    key.split("/").some((x) => x === ".." || x === ".")
  )
    return deny();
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
  if (method === "GET" || method === "HEAD") {
    copy("Range");
    copy("If-Match");
    if (params.has("version")) outgoing.set("If-Match", params.get("version"));
  } else {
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
  }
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
    redirect: "error",
  });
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
