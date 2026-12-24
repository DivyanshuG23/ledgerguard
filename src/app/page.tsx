import { LandingPage } from "@/components/landing/LandingPage";
import { getOptionalAuthenticatedAppUser } from "@/lib/serverUser";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const user = await getOptionalAuthenticatedAppUser();
  return <LandingPage user={user} />;
}
