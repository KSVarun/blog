import { redirect, type LoaderFunctionArgs } from "@remix-run/node";

export type Garden = "blue" | "day" | "night";

export function loader({ params: { garden } }: LoaderFunctionArgs): {
  garden: Garden;
} {
  if (!garden) return { garden: "blue" };
  if (garden === "green") {
    // Pick once, at the venue's local time, even for guests abroad.
    const hour = Number(
      new Intl.DateTimeFormat("en-GB", {
        timeZone: "Asia/Kolkata",
        hour: "numeric",
        hourCycle: "h23",
      }).format(Date.now())
    );
    return { garden: hour >= 6 && hour < 18 ? "day" : "night" };
  }
  if (garden === "day" || garden === "night") return { garden };
  if (["rings", "book", "lotus", "stars"].includes(garden)) {
    throw redirect("/engagement");
  }
  throw new Response("Not found", { status: 404 });
}
