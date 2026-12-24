import { redirect } from "next/navigation";
import type { AppShellUser } from "@/components/layout/AppShell";
import { getSessionUser } from "@/lib/auth";
import { connectToDatabase } from "@/lib/db";
import { UserModel } from "@/models/User";

export async function getOptionalAuthenticatedAppUser(): Promise<AppShellUser | null> {
  const session = await getSessionUser();
  if (!session) {
    return null;
  }

  try {
    await connectToDatabase();
    const user = await UserModel.findById(session.userId)
      .select("name email role businessName businessGstin")
      .lean();

    if (!user) {
      return null;
    }

    return {
      id: user._id.toString(),
      name: user.name,
      email: user.email,
      role: user.role,
      businessName: user.businessName,
      businessGstin: user.businessGstin,
    };
  } catch {
    return null;
  }
}

export async function getAuthenticatedAppUser(): Promise<AppShellUser> {
  const user = await getOptionalAuthenticatedAppUser();
  if (!user) {
    redirect("/login");
  }
  return user;
}
