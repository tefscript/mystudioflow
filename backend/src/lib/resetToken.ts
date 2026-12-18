import crypto from "node:crypto";

// no banco fica so o hash do token, o token mesmo vai so no link
export function hashToken(token: string): string {
  return crypto.createHash("sha256").update(token).digest("hex");
}

export function newResetToken(validadeMs: number) {
  const token = crypto.randomBytes(32).toString("hex");
  return {
    token,
    data: { resetToken: hashToken(token), resetTokenExpiry: new Date(Date.now() + validadeMs) },
  };
}
