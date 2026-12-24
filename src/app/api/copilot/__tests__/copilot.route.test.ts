import { beforeEach, describe, expect, it, vi } from "vitest";
import { AuthError } from "@/lib/auth";
import { resetRateLimiterForTests } from "@/lib/security/rateLimiter";

const mockRequireSessionUser = vi.fn();
const mockConnectToDatabase = vi.fn();
const mockBuildCopilotContext = vi.fn();
const mockGenerateCopilotReply = vi.fn();
const mockCopilotFind = vi.fn();
const mockCopilotCreate = vi.fn();
const mockCopilotDeleteMany = vi.fn();

vi.mock("@/lib/auth", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/auth")>();
  return {
    ...actual,
    requireSessionUser: () => mockRequireSessionUser(),
  };
});

vi.mock("@/lib/db", () => ({
  connectToDatabase: () => mockConnectToDatabase(),
}));

vi.mock("@/lib/ai/copilotContext", () => ({
  buildCopilotContext: (args: unknown) => mockBuildCopilotContext(args),
}));

vi.mock("@/lib/ai/copilotService", () => ({
  generateCopilotReply: (args: unknown) => mockGenerateCopilotReply(args),
}));

vi.mock("@/models/CopilotMessage", () => ({
  CopilotMessageModel: {
    find: (query: unknown) => ({
      sort: () => ({
        limit: () => ({
          select: () => ({
            lean: () => mockCopilotFind(query),
          }),
          lean: () => mockCopilotFind(query),
        }),
      }),
    }),
    create: (doc: unknown) => mockCopilotCreate(doc),
    deleteMany: (query: unknown) => mockCopilotDeleteMany(query),
  },
}));

import { DELETE, GET, POST } from "@/app/api/copilot/route";

describe("/api/copilot route", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resetRateLimiterForTests();
    mockConnectToDatabase.mockResolvedValue({});
  });

  it("rejects unauthenticated callers with 401", async () => {
    mockRequireSessionUser.mockRejectedValue(
      new AuthError("Authentication required.", 401, "UNAUTHORIZED")
    );
    const res = await GET();
    expect(res.status).toBe(401);
  });

  it("persists user and assistant turns grounded in workspace context", async () => {
    mockRequireSessionUser.mockResolvedValue({
      userId: "676500000000000000000001",
      email: "ca@firm.in",
      role: "admin",
    });
    mockCopilotFind.mockResolvedValue([]);
    mockBuildCopilotContext.mockResolvedValue({ pathname: "/dashboard" });
    mockGenerateCopilotReply.mockResolvedValue({
      reply: {
        answerMarkdown: "Aapka Dec run mein 1 RED bill hai.",
        suggestedActions: [{ label: "Open Dashboard", href: "/dashboard" }],
      },
      usedFallback: false,
    });

    const now = new Date("2026-12-22T12:00:00.000Z");
    mockCopilotCreate
      .mockResolvedValueOnce({
        _id: { toString: () => "m1" },
        role: "user",
        content: "Mera status kya hai?",
        routePath: "/dashboard",
        createdAt: now,
      })
      .mockResolvedValueOnce({
        _id: { toString: () => "m2" },
        role: "assistant",
        content: "Aapka Dec run mein 1 RED bill hai.",
        routePath: "/dashboard",
        suggestedActions: [{ label: "Open Dashboard", href: "/dashboard" }],
        createdAt: now,
      });

    const req = new Request("http://localhost/api/copilot", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        message: "Mera status kya hai?",
        pathname: "/dashboard",
      }),
    });

    const res = await POST(req);
    expect(res.status).toBe(201);
    const json = (await res.json()) as {
      assistantMessage: { content: string; suggestedActions: Array<{ href: string }> };
    };
    expect(json.assistantMessage.content).toContain("1 RED bill");
    expect(json.assistantMessage.suggestedActions[0]?.href).toBe("/dashboard");
    expect(mockCopilotCreate).toHaveBeenCalledTimes(2);
  });

  it("clears copilot history on DELETE", async () => {
    mockRequireSessionUser.mockResolvedValue({
      userId: "676500000000000000000001",
      email: "ca@firm.in",
      role: "admin",
    });
    mockCopilotDeleteMany.mockResolvedValue({ deletedCount: 4 });

    const res = await DELETE();
    expect(res.status).toBe(200);
    expect(mockCopilotDeleteMany).toHaveBeenCalledWith({
      userId: "676500000000000000000001",
    });
  });
});
