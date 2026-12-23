import { redirect, type LoaderFunctionArgs } from "@remix-run/node";
import { invitationLanguage } from "./language";

export type Garden = "blue" | "day" | "night";

export function loader({ request, params: { garden } }: LoaderFunctionArgs): {
  garden: Garden;
  lang?: "en" | "kn";
} {
  const lang = invitationLanguage(new URL(request.url).search);
  if (!garden) return { garden: "blue", lang };
  if (garden === "green") {
    // Pick once, at the venue's local time, even for guests abroad.
    const hour = Number(
      new Intl.DateTimeFormat("en-GB", {
        timeZone: "Asia/Kolkata",
        hour: "numeric",
        hourCycle: "h23",
      }).format(Date.now())
    );
    return { garden: hour >= 6 && hour < 18 ? "day" : "night", lang };
  }
  if (garden === "day" || garden === "night") return { garden, lang };
  if (["rings", "book", "lotus", "stars"].includes(garden)) {
    throw redirect(lang ? `/engagement?lang=${lang}` : "/engagement");
  }
  throw new Response("Not found", { status: 404 });
}
