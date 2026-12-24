import bcrypt from "bcryptjs";
import { jwtVerify, SignJWT } from "jose";
import { cookies } from "next/headers";
import type { NextResponse } from "next/server";
import { getEnv, requireEnvVar } from "@/lib/env";
import type { UserRole } from "@/models/User";

export const SESSION_COOKIE_NAME = "lg_session";
const SESSION_DURATION_SECONDS = 60 * 60 * 24 * 7; // 7 days
const BCRYPT_ROUNDS = 10;

export interface SessionUser {
  userId: string;
  email: string;
  role: UserRole;
}

export class AuthError extends Error {
  public readonly statusCode: number;
  public readonly code: "UNAUTHORIZED" | "FORBIDDEN";

  constructor(
    message: string,
    statusCode: 401 | 403 = 401,
    code: "UNAUTHORIZED" | "FORBIDDEN" = statusCode === 403 ? "FORBIDDEN" : "UNAUTHORIZED"
  ) {
    super(message);
    this.name = "AuthError";
    this.statusCode = statusCode;
    this.code = code;
  }
}

function getSecretKey(secretOverride?: string): Uint8Array {
  const secret = secretOverride ?? requireEnvVar("JWT_SECRET");
  if (secret.length < 32) {
    throw new Error("JWT_SECRET must be at least 32 characters long.");
  }
  return new TextEncoder().encode(secret);
}

export async function hashPassword(plainPassword: string): Promise<string> {
  return bcrypt.hash(plainPassword, BCRYPT_ROUNDS);
}

export async function verifyPassword(
  plainPassword: string,
  passwordHash: string
): Promise<boolean> {
  return bcrypt.compare(plainPassword, passwordHash);
}

export async function signSessionToken(
  user: SessionUser,
  secretOverride?: string
): Promise<string> {
  const key = getSecretKey(secretOverride);

  return new SignJWT({
    email: user.email,
    role: user.role,
  })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(user.userId)
    .setIssuedAt()
    .setExpirationTime(`${SESSION_DURATION_SECONDS}s`)
    .sign(key);
}

export async function verifySessionToken(
  token: string,
  secretOverride?: string
): Promise<SessionUser | null> {
  if (!token) return null;

  try {
    const key = getSecretKey(secretOverride);
    const { payload } = await jwtVerify(token, key, {
      algorithms: ["HS256"],
    });

    const userId = payload.sub;
    const email = payload.email;
    const role = payload.role;

    if (
      typeof userId !== "string" ||
      typeof email !== "string" ||
      (role !== "admin" && role !== "accountant")
    ) {
      return null;
    }

    return { userId, email, role };
  } catch {
    return null;
  }
}

export function attachSessionCookie<T>(
  response: NextResponse<T>,
  token: string
): NextResponse<T> {
  const isProd = getEnv().NODE_ENV === "production";
  response.cookies.set(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: isProd,
    path: "/",
    maxAge: SESSION_DURATION_SECONDS,
  });
  return response;
}

export function clearSessionCookie<T>(response: NextResponse<T>): NextResponse<T> {
  const isProd = getEnv().NODE_ENV === "production";
  response.cookies.set(SESSION_COOKIE_NAME, "", {
    httpOnly: true,
    sameSite: "lax",
    secure: isProd,
    path: "/",
    maxAge: 0,
  });
  return response;
}

export async function getSessionUser(): Promise<SessionUser | null> {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  if (!token) return null;
  return verifySessionToken(token);
}

export async function requireSessionUser(): Promise<SessionUser> {
  const user = await getSessionUser();
  if (!user) {
    throw new AuthError("Authentication required. Please sign in.", 401, "UNAUTHORIZED");
  }
  return user;
}

export function requireRole(
  session: SessionUser,
  allowedRoles: ReadonlyArray<UserRole>
): void {
  if (!allowedRoles.includes(session.role)) {
    throw new AuthError(
      "Insufficient permissions to perform this action.",
      403,
      "FORBIDDEN"
    );
  }
}
