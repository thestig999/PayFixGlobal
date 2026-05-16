import { PrismaClient } from "@prisma/client";
import { hashApiKey, hashSignatureSecret, hashStepUpProof } from "../lib/server/security/crypto";

const prisma = new PrismaClient();

async function main() {
  await prisma.requestNonce.deleteMany();
  await prisma.idempotencyRecord.deleteMany();
  await prisma.securityEvent.deleteMany();
  await prisma.webhookEndpoint.deleteMany();
  await prisma.stepUpChallenge.deleteMany();
  await prisma.apiClient.deleteMany();
  await prisma.reconciliationRun.deleteMany();
  await prisma.auditEvent.deleteMany();
  await prisma.ledgerEntry.deleteMany();
  await prisma.ledgerTransaction.deleteMany();
  await prisma.railTransfer.deleteMany();
  await prisma.policyDecision.deleteMany();
  await prisma.agentRecommendation.deleteMany();
  await prisma.paymentRequest.deleteMany();
  await prisma.paymentBatch.deleteMany();
  await prisma.paymentMethod.deleteMany();
  await prisma.user.deleteMany();
  await prisma.payee.deleteMany();
  await prisma.business.deleteMany();

  const business = await prisma.business.create({
    data: {
      id: "biz_payfix_global",
      name: "Acme Distributed Works",
      fundingBalance: 525_000_00,
      riskTier: "standard",
      users: {
        create: [
          { name: "Maya Payer", email: "maya@acme.example", role: "PAYER_ADMIN" },
          { name: "Andre Approver", email: "andre@acme.example", role: "APPROVER" },
          { name: "Fin Ops", email: "ops@acme.example", role: "FINANCE_OPS" },
          { name: "Support Desk", email: "support@acme.example", role: "SUPPORT" }
        ]
      }
    }
  });

  const payees = await Promise.all([
    prisma.payee.create({
      data: {
        businessId: business.id,
        displayName: "Nora Patel",
        email: "nora@example.com",
        type: "contractor",
        country: "US",
        currency: "USD",
        verification: "verified",
        riskScore: 22,
        sanctionsClear: true,
        amlPotentialMatch: false,
        preferredRail: "ACH",
        methods: {
          create: [
            { rail: "ACH", label: "Checking ending 7742", token: "pm_ach_nora", country: "US", currency: "USD", isDefault: true, metadata: JSON.stringify({ accountType: "checking" }) },
            { rail: "VENMO", label: "@nora-p", token: "pm_venmo_nora", country: "US", currency: "USD", metadata: JSON.stringify({ handle: "@nora-p" }) }
          ]
        }
      }
    }),
    prisma.payee.create({
      data: {
        businessId: business.id,
        displayName: "Rafael Costa",
        email: "rafael@example.com",
        type: "vendor",
        country: "BR",
        currency: "USD",
        verification: "verified",
        riskScore: 48,
        sanctionsClear: true,
        amlPotentialMatch: false,
        preferredRail: "IACH",
        methods: {
          create: [
            { rail: "IACH", label: "BR iACH corridor", token: "pm_iach_rafael", country: "BR", currency: "USD", isDefault: true, metadata: JSON.stringify({ bankCountry: "BR" }) },
            { rail: "WIRE", label: "International wire", token: "pm_wire_rafael", country: "BR", currency: "USD", metadata: JSON.stringify({ bankNetwork: "wire_sandbox" }) }
          ]
        }
      }
    }),
    prisma.payee.create({
      data: {
        businessId: business.id,
        displayName: "Jules Kim",
        email: "jules@example.com",
        type: "gig_worker",
        country: "US",
        currency: "USD",
        verification: "verified",
        riskScore: 71,
        sanctionsClear: true,
        amlPotentialMatch: false,
        preferredRail: "VISA_DIRECT",
        methods: {
          create: [
            { rail: "VISA_DIRECT", label: "Debit card ending 2219", token: "pm_visa_jules", country: "US", currency: "USD", isDefault: true, metadata: JSON.stringify({ cardNetwork: "visa" }) }
          ]
        }
      }
    }),
    prisma.payee.create({
      data: {
        businessId: business.id,
        displayName: "Totally Real Vendor LLC",
        email: "vendor@example.com",
        type: "vendor",
        country: "US",
        currency: "USD",
        verification: "pending",
        riskScore: 91,
        sanctionsClear: true,
        amlPotentialMatch: false,
        preferredRail: "WIRE",
        methods: {
          create: [
            { rail: "WIRE", label: "Wire ending 0091", token: "pm_wire_vendor", country: "US", currency: "USD", isDefault: true, metadata: JSON.stringify({ routingReview: "required" }) }
          ]
        }
      }
    })
  ]);

  const batch = await prisma.paymentBatch.create({
    data: {
      businessId: business.id,
      name: "May contractor and vendor run",
      totalAmount: 148_250_00,
      currency: "USD",
      requests: {
        create: [
          {
            payeeId: payees[0].id,
            amount: 4_800_00,
            currency: "USD",
            purpose: "Design contractor payout",
            requestedRail: "ACH",
            idempotencyKey: "seed_nora_may"
          },
          {
            payeeId: payees[1].id,
            amount: 38_500_00,
            currency: "USD",
            purpose: "Brazil vendor milestone",
            requestedRail: "IACH",
            idempotencyKey: "seed_rafael_may"
          },
          {
            payeeId: payees[2].id,
            amount: 950_00,
            currency: "USD",
            purpose: "Gig worker same-day payout",
            requestedRail: "VISA_DIRECT",
            idempotencyKey: "seed_jules_may"
          },
          {
            payeeId: payees[3].id,
            amount: 104_000_00,
            currency: "USD",
            purpose: "New vendor equipment reimbursement",
            requestedRail: "WIRE",
            idempotencyKey: "seed_vendor_may"
          }
        ]
      }
    }
  });

  const approver = await prisma.user.findUniqueOrThrow({ where: { email: "andre@acme.example" } });
  await prisma.apiClient.create({
    data: {
      businessId: business.id,
      name: "Local orchestration client",
      keyId: "payfix_local_orchestrator",
      apiKeyHash: hashApiKey("payfix_local_api_key"),
      scopes: JSON.stringify(["payments:read", "payments:submit", "payments:adjust", "payments:return", "payments:reconcile", "payees:payment-methods:create"]),
      allowedIpCidrs: JSON.stringify(["127.0.0.1", "::1", "*"]),
      signatureSecretHash: hashSignatureSecret("payfix_local_signing_secret"),
      signatureSecretRef: "PAYFIX_LOCAL_SIGNING_SECRET"
    }
  });
  await prisma.stepUpChallenge.create({
    data: {
      businessId: business.id,
      userId: approver.id,
      batchId: batch.id,
      action: "payment_batch.approve",
      proofHash: hashStepUpProof("local-step-up-proof"),
      expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000)
    }
  });

  await prisma.auditEvent.create({
    data: {
      businessId: business.id,
      batchId: batch.id,
      actor: "seed",
      action: "DEMO_DATA_CREATED",
      detail: JSON.stringify({ note: "Seeded demo platform data" })
    }
  });
}

main()
  .then(async () => {
    await prisma.$disconnect();
  })
  .catch(async (error) => {
    console.error(error);
    await prisma.$disconnect();
    process.exit(1);
  });
