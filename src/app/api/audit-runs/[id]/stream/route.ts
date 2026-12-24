import { isValidObjectId } from "mongoose";
import { apiError } from "@/lib/api/errors";
import { AuthError, requireSessionUser } from "@/lib/auth";
import { connectToDatabase } from "@/lib/db";
import { AuditRunModel } from "@/models/AuditRun";

export const dynamic = "force-dynamic";

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const session = await requireSessionUser();
    const { id } = await context.params;

    if (!isValidObjectId(id)) {
      return apiError(400, "BAD_REQUEST", "Invalid audit run ID.");
    }

    await connectToDatabase();
    const initialRun = await AuditRunModel.findById(id)
      .select("userId totalInvoices verifiedCount warningCount flaggedCount totalDiscrepancyAmount")
      .lean();

    if (!initialRun) {
      return apiError(404, "NOT_FOUND", "Audit run not found.");
    }
    if (initialRun.userId.toString() !== session.userId) {
      return apiError(403, "FORBIDDEN", "You do not have access to this audit run.");
    }

    const encoder = new TextEncoder();
    let timer: ReturnType<typeof setInterval> | null = null;
    let lastCount = initialRun.totalInvoices;

    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        const sendEvent = (eventName: string, payload: unknown) => {
          controller.enqueue(
            encoder.encode(`event: ${eventName}\ndata: ${JSON.stringify(payload)}\n\n`)
          );
        };

        sendEvent("snapshot", {
          totalInvoices: initialRun.totalInvoices,
          verifiedCount: initialRun.verifiedCount,
          warningCount: initialRun.warningCount,
          flaggedCount: initialRun.flaggedCount,
          totalDiscrepancyAmount: initialRun.totalDiscrepancyAmount,
        });

        let ticks = 0;
        timer = setInterval(async () => {
          ticks += 1;
          if (request.signal.aborted || ticks > 25) {
            if (timer) clearInterval(timer);
            try {
              controller.close();
            } catch {
              // Stream already closed
            }
            return;
          }

          try {
            const latest = await AuditRunModel.findById(id)
              .select("totalInvoices verifiedCount warningCount flaggedCount totalDiscrepancyAmount")
              .lean();
            if (!latest) return;

            if (latest.totalInvoices !== lastCount) {
              lastCount = latest.totalInvoices;
              sendEvent("update", {
                totalInvoices: latest.totalInvoices,
                verifiedCount: latest.verifiedCount,
                warningCount: latest.warningCount,
                flaggedCount: latest.flaggedCount,
                totalDiscrepancyAmount: latest.totalDiscrepancyAmount,
              });
            } else {
              controller.enqueue(encoder.encode(": keepalive\n\n"));
            }
          } catch {
            // Keep SSE resilient on transient DB read jitter
          }
        }, 3000);

        request.signal.addEventListener("abort", () => {
          if (timer) clearInterval(timer);
          try {
            controller.close();
          } catch {
            // Ignore closed stream
          }
        });
      },
      cancel() {
        if (timer) clearInterval(timer);
      },
    });

    return new Response(stream, {
      headers: {
        "Content-Type": "text/event-stream; charset=utf-8",
        "Cache-Control": "no-cache, no-transform",
        Connection: "keep-alive",
      },
    });
  } catch (error) {
    if (error instanceof AuthError) {
      return apiError(error.statusCode, error.code, error.message);
    }
    console.error("GET /api/audit-runs/[id]/stream failed:", error);
    return apiError(500, "INTERNAL_ERROR", "Unable to open audit stream.");
  }
}
