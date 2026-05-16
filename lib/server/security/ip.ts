function parseIpv4(value: string) {
  const parts = value.split(".").map((part) => Number(part));
  if (parts.length !== 4 || parts.some((part) => !Number.isInteger(part) || part < 0 || part > 255)) return null;
  return parts.reduce((sum, part) => (sum << 8) + part, 0) >>> 0;
}

export function ipAllowed(ipAddress: string | undefined, allowedCidrs: string[]) {
  if (allowedCidrs.length === 0 || allowedCidrs.includes("*")) return true;
  if (!ipAddress) return false;

  const ip = parseIpv4(ipAddress);
  if (ip === null) {
    return allowedCidrs.includes(ipAddress);
  }

  return allowedCidrs.some((cidr) => {
    if (!cidr.includes("/")) return cidr === ipAddress;
    const [base, prefixText] = cidr.split("/");
    const baseIp = parseIpv4(base);
    const prefix = Number(prefixText);
    if (baseIp === null || !Number.isInteger(prefix) || prefix < 0 || prefix > 32) return false;
    const mask = prefix === 0 ? 0 : (0xffffffff << (32 - prefix)) >>> 0;
    return (ip & mask) === (baseIp & mask);
  });
}
