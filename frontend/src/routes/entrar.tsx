import { createFileRoute, Link, redirect, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Mail, Lock, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Cilios } from "@/components/Cilios";
import { Marca } from "@/components/Marca";
import { authApi, getToken, setToken } from "@/lib/api";

export const Route = createFileRoute("/entrar")({
  beforeLoad: () => {
    if (getToken()) throw redirect({ to: "/dashboard" });
  },
  component: LoginPage,
});

function LoginPage() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email || !password) {
      toast.error("Preencha e-mail e senha");
      return;
    }
    setLoading(true);
    try {
      const { token, user } = await authApi.login(email, password);
      queryClient.clear();
      setToken(token);
      toast.success(`Bem-vinda de volta, ${user.name.split(" ")[0]}!`);
      navigate({ to: "/dashboard" });
    } catch (err: any) {
      toast.error(err.message ?? "Erro ao entrar");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="grid min-h-screen grid-cols-1 bg-brand-50 lg:grid-cols-2">
      {/* Form side */}
      <div className="flex flex-col justify-center px-6 py-12 md:px-16">
        <div className="mx-auto w-full max-w-sm animate-float-in">
          <Marca className="mb-12" />

          <h1 className="font-serif text-3xl font-semibold md:text-4xl">Bem-vinda de volta</h1>
          <p className="mt-2 text-brand-900/70">Entre para gerenciar sua agenda e clientes.</p>

          <form onSubmit={onSubmit} className="mt-10 space-y-5">
            <div>
              <label htmlFor="email" className="mb-1.5 block text-sm font-medium text-brand-900/70">
                E-mail
              </label>
              <div className="relative">
                <Mail className="pointer-events-none absolute left-4 top-1/2 size-4 -translate-y-1/2 text-brand-900/70" />
                <input
                  id="email"
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="seu@email.com"
                  className="h-12 w-full rounded-xl border border-border bg-card pl-11 pr-4 text-sm placeholder:text-brand-900/50 focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-500/20"
                />
              </div>
            </div>
            <div>
              <div className="mb-1.5 flex items-center justify-between">
                <label htmlFor="password" className="block text-sm font-medium text-brand-900/70">
                  Senha
                </label>
                <Link
                  to="/forgot-password"
                  className="text-xs font-semibold text-brand-700 hover:underline"
                >
                  Esqueci minha senha
                </Link>
              </div>
              <div className="relative">
                <Lock className="pointer-events-none absolute left-4 top-1/2 size-4 -translate-y-1/2 text-brand-900/70" />
                <input
                  id="password"
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="h-12 w-full rounded-xl border border-border bg-card pl-11 pr-4 text-sm placeholder:text-brand-900/50 focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-500/20"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-action text-sm font-semibold text-white transition-all hover:bg-action-hover active:scale-[0.99] disabled:opacity-70"
            >
              {loading ? <Loader2 className="size-4 animate-spin" /> : null}
              {loading ? "Entrando..." : "Entrar"}
            </button>
          </form>

          <p className="mt-8 text-brand-900/80">
            Ainda não tem conta?{" "}
            <Link to="/cadastro" className="font-semibold text-brand-700 underline underline-offset-4">
              Teste 14 dias grátis
            </Link>
          </p>
        </div>
      </div>

      {/* Decorative side */}
      <div className="relative hidden overflow-hidden bg-capa lg:block">
        <Cilios className="absolute -right-24 -top-6 w-[115%] text-brand-500/70" />

        <div className="relative flex h-full flex-col justify-end p-14 text-white">
          <div className="space-y-8">
            <blockquote className="max-w-xl font-serif text-3xl leading-snug text-white">
              "Otimizei meu tempo com confirmações de agendamentos e consegui ter uma visão clara da minha agenda e faturamento."
            </blockquote>
            <div className="flex items-center gap-4">
              <div className="flex size-12 items-center justify-center rounded-full bg-brand-500 font-serif text-lg font-semibold">
                IR
              </div>
              <div>
                <p className="font-semibold">Isabel Rocha</p>
                <p className="text-sm text-white/60">Proprietária, Studio Isabel Rocha Beauty</p>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
