import { apiError, apiOk } from "@/lib/api/errors";
import { buildCopilotContext } from "@/lib/ai/copilotContext";
import { generateCopilotReply } from "@/lib/ai/copilotService";
import { AuthError, requireSessionUser } from "@/lib/auth";
import { connectToDatabase } from "@/lib/db";
import { CopilotChatRequestSchema } from "@/lib/schemas/api.zod";
import { enforceRateLimit } from "@/lib/security/rateLimiter";
import { CopilotMessageModel } from "@/models/CopilotMessage";

export async function GET() {
  try {
    const session = await requireSessionUser();
    await connectToDatabase();

    const docs = await CopilotMessageModel.find({ userId: session.userId })
      .sort({ createdAt: -1 })
      .limit(40)
      .lean();

    const ordered = [...docs].reverse();

    return apiOk({
      messages: ordered.map((m) => ({
        id: m._id.toString(),
        role: m.role,
        content: m.content,
        routePath: m.routePath,
        suggestedActions: m.suggestedActions ?? [],
        createdAt: m.createdAt.toISOString(),
      })),
    });
  } catch (error) {
    if (error instanceof AuthError) {
      return apiError(error.statusCode, error.code, error.message);
    }
    console.error("GET /api/copilot failed:", error);
    return apiError(500, "INTERNAL_ERROR", "Unable to load copilot history.");
  }
}

export async function POST(request: Request) {
  try {
    const session = await requireSessionUser();
    const rateLimited = enforceRateLimit({
      request,
      bucket: "copilot-chat",
      subjectId: session.userId,
      maxRequests: 25,
      windowMs: 60_000,
    });
    if (rateLimited) return rateLimited;

    const body = await request.json().catch(() => null);
    const parsed = CopilotChatRequestSchema.safeParse(body);
    if (!parsed.success) {
      return apiError(
        400,
        "BAD_REQUEST",
        "Invalid copilot chat payload.",
        parsed.error.flatten()
      );
    }

    await connectToDatabase();

    // Load prior turns + assemble real-time userId-scoped operational snapshot in parallel
    const [priorTurns, snapshot] = await Promise.all([
      CopilotMessageModel.find({ userId: session.userId })
        .sort({ createdAt: -1 })
        .limit(12)
        .select("role content")
        .lean(),
      buildCopilotContext({
        userId: session.userId,
        pathname: parsed.data.pathname,
        auditRunId: parsed.data.auditRunId,
        invoiceId: parsed.data.invoiceId,
      }),
    ]);

    const chronologicalHistory = [...priorTurns]
      .reverse()
      .map((t) => ({ role: t.role, content: t.content }));

    const { reply, usedFallback } = await generateCopilotReply({
      message: parsed.data.message,
      history: chronologicalHistory,
      snapshot,
    });

    const userMsgDoc = await CopilotMessageModel.create({
      userId: session.userId,
      role: "user",
      content: parsed.data.message,
      routePath: parsed.data.pathname,
      suggestedActions: [],
    });

    const assistantMsgDoc = await CopilotMessageModel.create({
      userId: session.userId,
      role: "assistant",
      content: reply.answerMarkdown,
      routePath: parsed.data.pathname,
      suggestedActions: reply.suggestedActions,
    });

    return apiOk(
      {
        userMessage: {
          id: userMsgDoc._id.toString(),
          role: userMsgDoc.role,
          content: userMsgDoc.content,
          routePath: userMsgDoc.routePath,
          suggestedActions: [],
          createdAt: userMsgDoc.createdAt.toISOString(),
        },
        assistantMessage: {
          id: assistantMsgDoc._id.toString(),
          role: assistantMsgDoc.role,
          content: assistantMsgDoc.content,
          routePath: assistantMsgDoc.routePath,
          suggestedActions: assistantMsgDoc.suggestedActions ?? [],
          createdAt: assistantMsgDoc.createdAt.toISOString(),
        },
        usedFallback,
      },
      201
    );
  } catch (error) {
    if (error instanceof AuthError) {
      return apiError(error.statusCode, error.code, error.message);
    }
    console.error("POST /api/copilot failed:", error);
    return apiError(500, "INTERNAL_ERROR", "Unable to generate copilot response.");
  }
}

export async function DELETE() {
  try {
    const session = await requireSessionUser();
    await connectToDatabase();

    await CopilotMessageModel.deleteMany({ userId: session.userId });
    return apiOk({ cleared: true });
  } catch (error) {
    if (error instanceof AuthError) {
      return apiError(error.statusCode, error.code, error.message);
    }
    console.error("DELETE /api/copilot failed:", error);
    return apiError(500, "INTERNAL_ERROR", "Unable to clear copilot history.");
  }
}
