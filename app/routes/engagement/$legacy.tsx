import { redirect, type LoaderFunctionArgs } from "@remix-run/node";

// Keep the original preview links usable after the designs were consolidated.
export function loader({ params }: LoaderFunctionArgs) {
  if (["rings", "book", "lotus", "stars"].includes(params.legacy ?? "")) {
    return redirect("/engagement");
  }
  throw new Response("Not found", { status: 404 });
}
