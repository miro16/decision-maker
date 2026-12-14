import { defineMiddleware } from "astro:middleware";
import { authOutageResponse, gateSession } from "@/lib/session-gate";
import { createClient } from "@/lib/supabase";

const PROTECTED_ROUTES = ["/dashboard"];

export const onRequest = defineMiddleware(async (context, next) => {
  const supabase = createClient(context.request.headers, context.cookies);

  if (supabase) {
    const gate = gateSession(await supabase.auth.getUser());
    if (gate.kind === "outage") {
      return authOutageResponse(gate.error);
    }
    context.locals.user = gate.kind === "user" ? gate.user : null;
  } else {
    context.locals.user = null;
  }

  if (PROTECTED_ROUTES.some((route) => context.url.pathname.startsWith(route))) {
    if (!context.locals.user) {
      return context.redirect("/auth/signin");
    }
  }

  return next();
});
