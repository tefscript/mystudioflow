import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { Lock, Loader2, ArrowLeft, CheckCircle, AlertCircle } from "lucide-react";
import { toast } from "sonner";
import { authApi } from "@/lib/api";

export const Route = createFileRoute("/reset-password")({
  validateSearch: (search: Record<string, unknown>) => ({
    token: (search.token as string) ?? "",
    // veio do convite da equipe: e a primeira senha, nao uma troca
    convite: search.convite ? 1 : undefined,
  }),
  component: ResetPasswordPage,
});

function ResetPasswordPage() {
  const { token, convite } = Route.useSearch();
  const navigate = useNavigate();
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [loading, setLoading] = useState(false);
  const [done, setDone] = useState(false);

  if (!token) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-brand-50 px-4">
        <div className="w-full max-w-sm rounded-2xl border border-border bg-card p-8 text-center">
          <div className="mx-auto mb-4 flex size-14 items-center justify-center rounded-full bg-rose-100">
            <AlertCircle className="size-7 text-rose-600" />
          </div>
          <h2 className="font-serif text-xl font-semibold">Link inválido</h2>
          <p className="mt-2 text-sm text-brand-900/70">
            Este link de redefinição é inválido ou expirou.
          </p>
          <Link
            to="/forgot-password"
            className="mt-6 flex items-center justify-center gap-2 text-sm font-semibold text-brand-700 hover:underline"
          >
            Solicitar novo link
          </Link>
        </div>
      </div>
    );
  }

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (password.length < 6) {
      toast.error("A senha precisa ter pelo menos 6 caracteres");
      return;
    }
    if (password !== confirm) {
      toast.error("As senhas não coincidem");
      return;
    }
    setLoading(true);
    try {
      await authApi.resetPassword(token, password);
      setDone(true);
      setTimeout(() => navigate({ to: "/" }), 3000);
    } catch (err: any) {
      toast.error(err.message ?? "Link inválido ou expirado");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-brand-50 px-4">
      <div className="w-full max-w-sm animate-float-in">
        <Link to="/" className="mb-10 flex items-center gap-3">
          <img src="/logo.svg" alt="" className="size-10" />
          <span className="font-serif text-2xl font-semibold">StudioFlow</span>
        </Link>

        {done ? (
          <div className="rounded-2xl border border-border bg-card p-8 text-center">
            <div className="mx-auto mb-4 flex size-14 items-center justify-center rounded-full bg-emerald-100">
              <CheckCircle className="size-7 text-emerald-600" />
            </div>
            <h2 className="font-serif text-2xl font-semibold">{convite ? "Tudo pronto!" : "Senha redefinida!"}</h2>
            <p className="mt-2 text-sm text-brand-900/70">
              {convite ? "Sua senha foi criada." : "Sua senha foi atualizada."} Redirecionando para o login...
            </p>
          </div>
        ) : (
          <>
            <h1 className="font-serif text-3xl font-semibold">{convite ? "Crie sua senha" : "Nova senha"}</h1>
            <p className="mt-2 text-brand-900/70">{convite
                ? "É com ela e o seu e-mail que você vai entrar no StudioFlow."
                : "Escolha uma nova senha para sua conta."}</p>

            <form onSubmit={onSubmit} className="mt-8 space-y-5">
              <div>
                <label htmlFor="password" className="mb-1.5 block text-sm font-medium text-brand-900/70">
                  Nova senha
                </label>
                <div className="relative">
                  <Lock className="pointer-events-none absolute left-4 top-1/2 size-4 -translate-y-1/2 text-brand-900/70" />
                  <input
                    id="password"
                    type="password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Mínimo 6 caracteres"
                    className="h-12 w-full rounded-xl border border-border bg-card pl-11 pr-4 text-sm placeholder:text-brand-900/50 focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-500/20"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="confirm-password" className="mb-1.5 block text-sm font-medium text-brand-900/70">
                  Confirmar nova senha
                </label>
                <div className="relative">
                  <Lock className="pointer-events-none absolute left-4 top-1/2 size-4 -translate-y-1/2 text-brand-900/70" />
                  <input
                    id="confirm-password"
                    type="password"
                    value={confirm}
                    onChange={(e) => setConfirm(e.target.value)}
                    placeholder="Repita a senha"
                    className="h-12 w-full rounded-xl border border-border bg-card pl-11 pr-4 text-sm placeholder:text-brand-900/50 focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-500/20"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={loading}
                className="flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-action text-sm font-semibold text-white transition-all hover:bg-action-hover disabled:opacity-70"
              >
                {loading ? <Loader2 className="size-4 animate-spin" /> : null}
                {loading ? "Salvando..." : convite ? "Criar senha" : "Redefinir senha"}
              </button>
            </form>

            <Link
              to="/"
              className="mt-6 flex items-center justify-center gap-2 text-sm font-semibold text-brand-700 hover:underline"
            >
              <ArrowLeft className="size-4" /> Voltar ao login
            </Link>
          </>
        )}
      </div>
    </div>
  );
}
