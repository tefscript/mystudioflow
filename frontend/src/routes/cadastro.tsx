import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Marca } from "@/components/Marca";
import { authApi } from "@/lib/api";
import type { PlanId } from "@/lib/api";
import { plans, TRIAL_DAYS } from "@/lib/plans";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/cadastro")({
  validateSearch: (search: Record<string, unknown>): { plano?: PlanId } => ({
    plano: search.plano === "estudio" || search.plano === "solo" ? search.plano : undefined,
  }),
  component: SignupPage,
});

const input =
  "mt-1.5 h-12 w-full rounded-xl border border-border bg-card px-4 text-base text-foreground focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-500/20";
const label = "block text-sm font-medium text-brand-900/80";

function SignupPage() {
  const { plano } = Route.useSearch();
  const [name, setName] = useState("");
  const [studio, setStudio] = useState("");
  const [email, setEmail] = useState("");
  const [plan, setPlan] = useState<PlanId>(plano ?? "solo");
  const [terms, setTerms] = useState(false);
  const [loading, setLoading] = useState(false);
  const [sent, setSent] = useState(false);

  async function send() {
    setLoading(true);
    try {
      await authApi.signup({ name, studio_name: studio, email, plan, terms });
      if (sent) toast.success("Mandamos de novo");
      setSent(true);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Não deu certo. Tente de novo.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen bg-brand-50 px-5 py-8 md:py-12">
      <div className="mx-auto w-full max-w-lg">
        <Marca className="mb-10" />

        {sent ? (
          <div>
            <h1 className="font-serif text-3xl font-semibold md:text-4xl">Olha o seu e-mail</h1>
            <p className="mt-4 text-lg leading-relaxed">
              Mandamos um link pra <strong className="break-words">{email}</strong>. É por ele que você cria a senha, e
              aí começam os {TRIAL_DAYS} dias grátis.
            </p>
            <p className="mt-4 text-brand-900/80">
              Não chegou em alguns minutos? Veja no spam,{" "}
              <button onClick={() => void send()} disabled={loading} className="font-semibold text-brand-700 underline">
                mande de novo
              </button>{" "}
              ou{" "}
              <button onClick={() => setSent(false)} className="font-semibold text-brand-700 underline">
                corrija o e-mail
              </button>
              .
            </p>
          </div>
        ) : (
          <>
            <h1 className="font-serif text-3xl font-semibold md:text-4xl">Teste {TRIAL_DAYS} dias grátis</h1>
            <p className="mt-2 text-brand-900/80">Sem cartão. Se não gostar, é só não continuar.</p>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                void send();
              }}
              className="mt-8 space-y-5"
            >
              <label className={label}>
                Seu nome
                <input
                  required
                  maxLength={80}
                  autoComplete="name"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className={input}
                />
              </label>
              <label className={label}>
                Nome do estúdio
                <input
                  required
                  maxLength={80}
                  autoComplete="organization"
                  value={studio}
                  onChange={(e) => setStudio(e.target.value)}
                  className={input}
                />
              </label>
              <label className={label}>
                E-mail
                <input
                  required
                  type="email"
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className={input}
                />
              </label>

              <PlanPicker value={plan} onChange={setPlan} />
              <p className="text-sm text-brand-900/80">Dá pra trocar de plano depois.</p>

              <label className="flex items-start gap-3 text-sm">
                <input
                  required
                  type="checkbox"
                  checked={terms}
                  onChange={(e) => setTerms(e.target.checked)}
                  className="mt-0.5 size-4 accent-brand-700"
                />
                <span>
                  Li e aceito os{" "}
                  <a href="/termos" target="_blank" rel="noreferrer" className="font-semibold text-brand-700 underline">
                    termos de uso
                  </a>{" "}
                  e a{" "}
                  <a
                    href="/privacidade"
                    target="_blank"
                    rel="noreferrer"
                    className="font-semibold text-brand-700 underline"
                  >
                    política de privacidade
                  </a>
                  .
                </span>
              </label>

              <button
                type="submit"
                disabled={loading}
                className="flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-action font-semibold text-white hover:bg-action-hover disabled:opacity-70"
              >
                {loading && <Loader2 className="size-4 animate-spin" />}
                Criar minha conta
              </button>
            </form>
            <p className="mt-6 text-brand-900/80">
              Já tem conta?{" "}
              <Link to="/entrar" className="font-semibold text-brand-700 underline">
                Entrar
              </Link>
            </p>
          </>
        )}
      </div>
    </div>
  );
}

export function PlanPicker({
  value,
  onChange,
  disabled,
}: Readonly<{ value: PlanId; onChange: (p: PlanId) => void; disabled?: boolean }>) {
  return (
    <fieldset disabled={disabled} className="grid gap-3 sm:grid-cols-2">
      <legend className={cn(label, "mb-1.5")}>Plano</legend>
      {plans.map((p) => (
        <label
          key={p.id}
          className={cn(
            "flex cursor-pointer gap-3 rounded-xl border bg-card p-4 has-focus-visible:ring-2 has-focus-visible:ring-brand-500",
            value === p.id ? "border-brand-700" : "border-border",
          )}
        >
          <input
            type="radio"
            name="plano"
            checked={value === p.id}
            onChange={() => onChange(p.id)}
            className="mt-1.5 accent-brand-700"
          />
          <span>
            <span className="block font-serif text-lg font-semibold">{p.name}</span>
            <span className="block text-sm">R$ {p.price} por mês</span>
            <span className="block text-sm text-brand-900/80">{p.people}</span>
          </span>
        </label>
      ))}
    </fieldset>
  );
}
