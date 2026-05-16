export type UserRole = "PAYER_ADMIN" | "APPROVER" | "FINANCE_OPS" | "SUPPORT";

export type ApiScope =
  | "payments:read"
  | "payments:create"
  | "payments:analyze"
  | "payments:submit"
  | "payments:adjust"
  | "payments:return"
  | "payments:reconcile"
  | "payees:payment-methods:create"
  | "*";

export type UserActor = {
  type: "user";
  id: string;
  businessId: string;
  payeeId?: string | null;
  email?: string;
  role: UserRole;
};

export type ApiClientActor = {
  type: "api_client";
  id: string;
  keyId: string;
  businessId: string;
  scopes: ApiScope[];
  allowedIpCidrs: string[];
  signatureSecretRef: string;
  signatureSecretHash: string;
};

export type DemoActor = {
  type: "demo";
  id: "local-demo";
  businessId: string;
  role: UserRole;
  scopes: ApiScope[];
};

export type AuthenticatedActor = UserActor | ApiClientActor | DemoActor;

export type RequestMetadata = {
  ipAddress?: string;
  userAgent?: string;
  requestId?: string;
};
