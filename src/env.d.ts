declare namespace App {
  interface Locals {
    user: import("@supabase/supabase-js").User | null;
  }
}

// Open binding map. Call sites narrow the binding they use. This is not a generated wrangler types dump.
declare module "cloudflare:workers" {
  export const env: Readonly<Record<string, unknown>>;
}
