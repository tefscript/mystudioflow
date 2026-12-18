// cobranca das assinaturas. Sandbox e producao mudam so o ASAAS_API_URL e a chave

export class AsaasError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

export function asaasConfigured(): boolean {
  return !!process.env.ASAAS_API_KEY && !!process.env.ASAAS_API_URL;
}

// logo depois de criar a assinatura, mexer nela as vezes da erro 500 e funciona segundos depois.
// POST fica de fora: repetir poderia criar duas cobrancas
async function call<T>(method: string, path: string, body?: unknown): Promise<T> {
  for (const espera of method === "POST" ? [] : [1500, 3000]) {
    try {
      return await send<T>(method, path, body);
    } catch (err) {
      if (!(err instanceof AsaasError) || err.status < 500) throw err;
      await new Promise((r) => setTimeout(r, espera));
    }
  }
  return send<T>(method, path, body);
}

async function send<T>(method: string, path: string, body?: unknown): Promise<T> {
  const res = await fetch(`${process.env.ASAAS_API_URL}${path}`, {
    method,
    headers: {
      "Content-Type": "application/json",
      "User-Agent": "MyStudioFlow/1.0",
      access_token: process.env.ASAAS_API_KEY!,
    },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(15_000),
  });
  const data = (await res.json().catch(() => null)) as any;
  if (!res.ok) {
    throw new AsaasError(data?.errors?.[0]?.description ?? `Asaas respondeu ${res.status}`, res.status);
  }
  return data as T;
}

export function createCustomer(data: {
  name: string;
  email: string;
  cpfCnpj: string;
  externalReference: string;
}): Promise<{ id: string }> {
  return call("POST", "/customers", data);
}

export function createSubscription(data: {
  customer: string;
  value: number;
  nextDueDate: string;
  description: string;
  externalReference: string;
}): Promise<{ id: string }> {
  // UNDEFINED: quem paga escolhe entre Pix, boleto e cartao na pagina do Asaas
  return call("POST", "/subscriptions", { ...data, billingType: "UNDEFINED", cycle: "MONTHLY" });
}

export function changeSubscription(id: string, data: { value: number; description: string }): Promise<unknown> {
  return call("PUT", `/subscriptions/${encodeURIComponent(id)}`, { ...data, updatePendingPayments: true });
}

export async function deleteSubscription(id: string): Promise<void> {
  try {
    await call("DELETE", `/subscriptions/${encodeURIComponent(id)}`);
  } catch (err) {
    // ja nao existe la: era isso mesmo que a gente queria
    if (err instanceof AsaasError && err.status === 404) return;
    throw err;
  }
}

// link da cobranca em aberto mais antiga, ou null se esta tudo pago
export async function openInvoice(subscriptionId: string): Promise<string | null> {
  const { data } = await call<{ data: { status: string; dueDate: string; invoiceUrl: string }[] }>(
    "GET",
    `/subscriptions/${encodeURIComponent(subscriptionId)}/payments?limit=100`,
  );
  const abertas = data
    .filter((p) => p.status === "PENDING" || p.status === "OVERDUE")
    .sort((a, b) => a.dueDate.localeCompare(b.dueDate));
  return abertas[0]?.invoiceUrl ?? null;
}
