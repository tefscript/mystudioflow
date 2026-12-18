import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { subscriptionApi } from "@/lib/api";
import type { PlanId, User } from "@/lib/api";
import { planName, plans } from "@/lib/plans";
import { PlanPicker } from "@/routes/cadastro";

const longDate = (iso: string) =>
  new Date(iso).toLocaleDateString("pt-BR", {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "America/Sao_Paulo",
  });

function situation(user: User): string {
  const sub = user.subscription!;
  const until = longDate(sub.access_until);
  const over = new Date(sub.access_until) < new Date();
  if (sub.status === "atrasada") return `O pagamento venceu. Pague a cobrança em aberto pra não perder o acesso.`;
  if (sub.status === "aguardando")
    return over ? "Estamos esperando o seu pagamento." : `Assinatura feita. Seu acesso está garantido até ${until}.`;
  if (sub.status === "ativa") return `Pagamento em dia. Vale até ${until}.`;
  if (sub.status === "cancelada")
    return over ? `A assinatura foi cancelada e terminou em ${until}.` : `Cancelada. Você ainda usa até ${until}.`;
  return over ? `Seu teste grátis terminou em ${until}.` : `Teste grátis até ${until}.`;
}

export function SubscriptionSection({ user }: Readonly<{ user: User }>) {
  const queryClient = useQueryClient();
  const sub = user.subscription!;
  const [cpf, setCpf] = useState("");
  const [busy, setBusy] = useState(false);

  async function run(action: () => Promise<void>) {
    setBusy(true);
    try {
      await action();
      await queryClient.invalidateQueries({ queryKey: ["me"] });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Algo deu errado");
    } finally {
      setBusy(false);
    }
  }

  // mesma aba: janela aberta depois de esperar o servidor costuma ser bloqueada pelo navegador
  function goPay(url: string | null) {
    if (url) window.location.assign(url);
    else toast.success("Nenhuma cobrança em aberto");
  }

  const changePlan = (plan: PlanId) =>
    run(async () => {
      await subscriptionApi.changePlan(plan);
      toast.success(`Plano ${planName(plan)} escolhido`);
    });

  const subscribe = (e: React.FormEvent) => {
    e.preventDefault();
    void run(async () => goPay((await subscriptionApi.checkout(cpf)).invoice_url));
  };

  const cancel = () => {
    if (!confirm("Cancelar a assinatura? Você continua usando até o fim do período já pago.")) return;
    void run(async () => {
      await subscriptionApi.cancel();
      toast.success("Assinatura cancelada");
    });
  };

  return (
    <div>
      <h2 className="mb-1 font-serif text-2xl font-semibold">Assinatura</h2>
      <p className="mb-6 text-brand-900/80">{situation(user)}</p>

      <PlanPicker value={sub.plan} onChange={(p) => void changePlan(p)} disabled={busy} />
      {sub.subscribed && (
        <p className="mt-3 text-sm text-brand-900/80">
          Trocar de plano muda também o valor da cobrança que estiver em aberto.
        </p>
      )}

      {sub.subscribed ? (
        <div className="mt-8 flex flex-wrap items-center gap-x-6 gap-y-3">
          <button
            onClick={() => void run(async () => goPay((await subscriptionApi.invoice()).invoice_url))}
            disabled={busy}
            className="flex h-11 items-center gap-2 rounded-xl bg-action px-6 text-sm font-semibold text-white hover:bg-action-hover disabled:opacity-70"
          >
            {busy && <Loader2 className="size-4 animate-spin" />}
            Ver cobrança em aberto
          </button>
          <button
            onClick={cancel}
            disabled={busy}
            className="text-sm font-medium text-brand-700 underline underline-offset-4"
          >
            Cancelar assinatura
          </button>
        </div>
      ) : (
        <form onSubmit={subscribe} className="mt-8 max-w-md">
          <label className="block text-sm font-medium text-brand-900/80">
            CPF ou CNPJ de quem paga
            <input
              required
              inputMode="numeric"
              value={cpf}
              onChange={(e) => setCpf(e.target.value)}
              className="mt-1.5 h-11 w-full rounded-xl border border-border bg-card px-3 text-foreground focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-500/20"
            />
          </label>
          <p className="mt-2 text-sm text-brand-900/80">
            Vai direto pro Asaas, que faz a cobrança. Lá você escolhe Pix, boleto ou cartão.
            {new Date(sub.access_until) > new Date() &&
              ` O primeiro vencimento é só em ${longDate(sub.access_until)}.`}
          </p>
          <button
            type="submit"
            disabled={busy}
            className="mt-5 flex h-11 items-center gap-2 rounded-xl bg-action px-6 text-sm font-semibold text-white hover:bg-action-hover disabled:opacity-70"
          >
            {busy && <Loader2 className="size-4 animate-spin" />}
            Assinar por R$ {plans.find((p) => p.id === sub.plan)?.price} por mês
          </button>
        </form>
      )}
    </div>
  );
}
