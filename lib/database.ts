import { neon } from "@neondatabase/serverless";

let client: ReturnType<typeof neon<false,false>> | undefined;
export function database() {
  const url = process.env.DATABASE_URL;
  if (!url) {
    // Never silently accept temporary storage on a deployed wallet.
    if (process.env.VERCEL === "1" || (process.env.NODE_ENV === "production" && process.env.ANYWAY_LOCAL_QA !== "1")) {
      throw new Error("Persistent storage is not configured");
    }
    return null;
  }
  return client ||= neon(url);
}
