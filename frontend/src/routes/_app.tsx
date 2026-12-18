import { useEffect } from "react";
import { createFileRoute, Link, Outlet, redirect } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Loader2 } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { SubscriptionSection } from "@/components/SubscriptionSection";
import { Toaster } from "@/components/ui/sonner";
import { authApi, getToken, PAUSED_EVENT } from "@/lib/api";
import type { User } from "@/lib/api";

export const Route = createFileRoute("/_app")({
  beforeLoad: () => {
    if (!getToken()) {
      throw redirect({ to: "/entrar" });
    }
  },
  component: AppLayout,
});

function AppLayout() {
  const queryClient = useQueryClient();
  const { data: me, isLoading } = useQuery({ queryKey: ["me"], queryFn: authApi.me });

  // o acesso venceu com a tela aberta: busca a situacao de novo e a pausa aparece
  useEffect(() => {
    const recheck = () => void queryClient.invalidateQueries({ queryKey: ["me"] });
    window.addEventListener(PAUSED_EVENT, recheck);
    return () => window.removeEventListener(PAUSED_EVENT, recheck);
  }, [queryClient]);

  return (
    <AppShell>
      {isLoading ? (
        <Loader2 className="mx-auto mt-24 size-6 animate-spin text-brand-900/70" />
      ) : me?.blocked ? (
        <Paused me={me} />
      ) : (
        <>
          {me?.subscription && <TrialNotice me={me} />}
          <Outlet />
        </>
      )}
      <Toaster position="top-right" />
    </AppShell>
  );
}

function Paused({ me }: Readonly<{ me: User }>) {
  const queryClient = useQueryClient();
  if (!me.subscription) {
    return (
      <div className="mx-auto max-w-xl pt-10">
        <h1 className="font-serif text-3xl font-semibold">O estúdio está com o acesso pausado</h1>
        <p className="mt-3 text-brand-900/80">
          Fale com a dona do estúdio pra regularizar a assinatura. A agenda e as clientes continuam guardadas.
        </p>
      </div>
    );
  }
  return (
    <div className="mx-auto max-w-2xl">
      <h1 className="font-serif text-3xl font-semibold md:text-4xl">Seu acesso está pausado</h1>
      <p className="mb-8 mt-2 text-brand-900/80">
        Sua agenda e suas clientes continuam guardadas. Assim que o pagamento cair, tudo volta como estava.
      </p>
      <div className="rounded-3xl border border-border bg-card p-6 md:p-8">
        <SubscriptionSection user={me} />
      </div>
      <button
        onClick={() => void queryClient.invalidateQueries({ queryKey: ["me"] })}
        className="mt-5 font-medium text-brand-700 underline underline-offset-4"
      >
        Já paguei, conferir de novo
      </button>
    </div>
  );
}

// aparece so quando ha o que fazer: fim do teste chegando ou pagamento atrasado
function TrialNotice({ me }: Readonly<{ me: User }>) {
  const sub = me.subscription!;
  const days = Math.ceil((new Date(sub.access_until).getTime() - Date.now()) / 86_400_000);
  const late = sub.status === "atrasada";
  if (!late && (sub.subscribed || days > 5)) return null;

  const left = days <= 1 ? "termina hoje" : `termina em ${days} dias`;
  return (
    <p className="mx-auto mb-6 max-w-7xl rounded-xl bg-[var(--aguardando)] px-4 py-3 text-sm text-[var(--aguardando-texto)]">
      {late ? "O pagamento da assinatura venceu." : `Seu ${sub.status === "cancelada" ? "acesso" : "teste grátis"} ${left}.`}{" "}
      <Link
        to="/configuracoes"
        search={{ aba: "assinatura" }}
        className="font-semibold underline underline-offset-4"
      >
        {late ? "Ver cobrança" : "Assinar"}
      </Link>
    </p>
  );
}
