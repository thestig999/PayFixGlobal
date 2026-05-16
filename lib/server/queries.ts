import { prisma } from "./prisma";

export async function getDashboardData() {
  const business = await prisma.business.findFirst({
    include: {
      users: true,
      payees: {
        include: { methods: true },
        orderBy: { displayName: "asc" }
      },
      batches: {
        include: {
          requests: {
            include: {
              payee: {
                include: { methods: true }
              },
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
        },
        orderBy: { createdAt: "desc" }
      }
    }
  });

  return business;
}

export async function getBatchForSnapshot(batchId: string) {
  return prisma.paymentBatch.findUniqueOrThrow({
    where: { id: batchId },
    include: {
      business: true,
      requests: {
        include: {
          payee: {
            include: { methods: true }
          },
          transfers: true
        },
        orderBy: { createdAt: "asc" }
      }
    }
  });
}
