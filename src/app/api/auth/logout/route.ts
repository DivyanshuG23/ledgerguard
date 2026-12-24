import { apiOk } from "@/lib/api/errors";
import { clearSessionCookie } from "@/lib/auth";

export async function POST() {
  const response = apiOk({ success: true });
  return clearSessionCookie(response);
}
