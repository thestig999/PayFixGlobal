import { NextResponse } from "next/server";
import { prisma } from "@/lib/server/prisma";
import { requireRoleOrPermission, securityErrorResponse } from "@/lib/server/security/auth";

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const actor = await requireRoleOrPermission(request, ["PAYER_ADMIN", "APPROVER", "FINANCE_OPS", "SUPPORT"], "payments:read");
    const { id } = await params;
    const batch = await prisma.paymentBatch.findUniqueOrThrow({
      where: { id },
      include: {
        requests: {
          include: {
            payee: { include: { methods: true } },
            transfers: true,
            ledgerTransactions: { include: { entries: true }, orderBy: { createdAt: "desc" } },
            ledgerEntries: true
          }
        },
        recommendations: { orderBy: { createdAt: "desc" } },
        policyDecisions: { orderBy: { createdAt: "desc" } },
        ledgerTransactions: {
          include: {
            entries: true,
            railTransfer: true
          },
          orderBy: { createdAt: "desc" }
        },
        ledgerEntries: { orderBy: { createdAt: "desc" } },
        auditEvents: { orderBy: { createdAt: "desc" } },
        reconciliationRuns: { orderBy: { createdAt: "desc" } }
      }
    });

    if (actor.type !== "demo" && batch.businessId !== actor.businessId) {
      return NextResponse.json({ error: "Batch is outside actor business" }, { status: 404 });
    }

    return NextResponse.json(batch);
  } catch (error) {
    return securityErrorResponse(error);
  }
}
