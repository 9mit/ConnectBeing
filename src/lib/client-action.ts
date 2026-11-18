import type { ActionResult } from "@/lib/action-result";

/** Transport failures never reach a server action's own try/catch. */
export async function clientAction<T>(request: () => Promise<ActionResult<T>>): Promise<ActionResult<T>> {
  try {
    return await request();
  } catch {
    return { ok: false, error: { code: "NETWORK_ERROR", message: "Connection lost. Please try again." } };
  }
}
