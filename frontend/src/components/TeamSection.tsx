import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Copy, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { teamApi } from "@/lib/api";
import type { Role, TeamMember } from "@/lib/api";
import { cn } from "@/lib/utils";

const roles: { id: Role; label: string; text: string }[] = [
  {
    id: "profissional",
    label: "Profissional",
    text: "Vê e marca só a própria agenda, e acompanha só o próprio faturamento.",
  },
  {
    id: "recepcao",
    label: "Recepção",
    text: "Marca e muda horários de toda a equipe, sem ver o faturamento.",
  },
];

const roleLabel: Record<Role, string> = {
  dona: "Dona do estúdio",
  profissional: "Profissional",
  recepcao: "Recepção",
};

const input =
  "h-11 w-full rounded-xl border border-border bg-card px-3 text-sm focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-500/20";

const message = (err: unknown) => (err instanceof Error ? err.message : "Algo deu errado");

export function TeamSection() {
  const queryClient = useQueryClient();
  const { data: team = [], isLoading } = useQuery({ queryKey: ["team"], queryFn: teamApi.list });
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<Role>("profissional");
  const [busy, setBusy] = useState<string | null>(null);
  const [invite, setInvite] = useState<{ name: string; url: string; sent: boolean } | null>(null);

  async function run(id: string, action: () => Promise<void>) {
    setBusy(id);
    try {
      await action();
      await queryClient.invalidateQueries({ queryKey: ["team"] });
    } catch (err) {
      toast.error(message(err));
    } finally {
      setBusy(null);
    }
  }

  function add(e: React.FormEvent) {
    e.preventDefault();
    void run("novo", async () => {
      const m = await teamApi.create({ name, email, role });
      setInvite({ name: m.name, url: m.invite_url, sent: m.email_sent });
      setName("");
      setEmail("");
    });
  }

  const resend = (m: TeamMember) =>
    run(m.id, async () => {
      const i = await teamApi.invite(m.id);
      setInvite({ name: m.name, url: i.invite_url, sent: i.email_sent });
    });

  function toggle(m: TeamMember) {
    if (m.active && !confirm(`Desativar o acesso de ${m.name}? O histórico continua guardado.`)) return;
    void run(m.id, async () => {
      await teamApi.update(m.id, { active: !m.active });
      toast.success(m.active ? `${m.name} não entra mais no MyStudioFlow` : `${m.name} voltou pra equipe`);
    });
  }

  function changeRole(m: TeamMember, novo: Role) {
    void run(m.id, async () => {
      await teamApi.update(m.id, { role: novo });
      toast.success(`${m.name} agora é ${roleLabel[novo].toLowerCase()}`);
    });
  }

  return (
    <div>
      <h2 className="mb-1 font-serif text-2xl font-semibold">Equipe</h2>
      <p className="mb-6 text-sm text-brand-900/70">Cada pessoa entra com o próprio e-mail e senha.</p>

      {isLoading ? (
        <Loader2 className="my-8 size-6 animate-spin text-brand-900/70" />
      ) : (
        <ul className="divide-y divide-border border-y border-border">
          {team.map((m) => (
            <li key={m.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 py-4">
              <div className={cn("min-w-0 flex-1 basis-48", !m.active && "opacity-60")}>
                <p className="font-semibold">{m.name}</p>
                <p className="truncate text-sm text-brand-900/70">{m.email}</p>
              </div>
              {m.role === "dona" ? (
                <span className="text-sm text-brand-900/70">{roleLabel.dona}</span>
              ) : (
                <>
                  {!m.active && <span className="text-sm text-brand-900/70">Sem acesso</span>}
                  {m.active && m.pending && (
                    <button
                      onClick={() => void resend(m)}
                      disabled={busy === m.id}
                      className="text-sm font-medium text-brand-700 underline underline-offset-4 disabled:opacity-60"
                    >
                      Gerar novo convite
                    </button>
                  )}
                  <select
                    aria-label={`Função de ${m.name}`}
                    value={m.role}
                    disabled={busy === m.id || !m.active}
                    onChange={(e) => changeRole(m, e.target.value as Role)}
                    className="h-9 rounded-lg border border-border bg-card px-2 text-sm"
                  >
                    {roles.map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.label}
                      </option>
                    ))}
                  </select>
                  <button
                    onClick={() => toggle(m)}
                    disabled={busy === m.id}
                    className="h-9 rounded-lg border border-border px-3 text-sm font-medium hover:bg-brand-50 disabled:opacity-60"
                  >
                    {m.active ? "Desativar" : "Reativar"}
                  </button>
                </>
              )}
            </li>
          ))}
        </ul>
      )}

      {invite && (
        <div role="status" className="mt-6 rounded-xl bg-brand-200 p-5">
          <p className="font-semibold">
            {invite.sent
              ? `Convite enviado pro e-mail de ${invite.name}`
              : "O e-mail não saiu, mas o acesso foi criado"}
          </p>
          <p className="mt-1 text-sm">
            Você também pode mandar este link pra {invite.name}. Ele vale por 7 dias e serve pra criar a senha,
            então não mande pra mais ninguém.
          </p>
          <div className="mt-3 flex gap-2">
            <input
              readOnly
              aria-label="Link do convite"
              value={invite.url}
              onFocus={(e) => e.target.select()}
              className={input}
            />
            <button
              onClick={() =>
                navigator.clipboard
                  .writeText(invite.url)
                  .then(() => toast.success("Link copiado"))
                  .catch(() => toast.error("Não consegui copiar. Selecione o link e copie."))
              }
              className="flex h-11 shrink-0 items-center gap-2 rounded-xl bg-action px-4 text-sm font-semibold text-white hover:bg-action-hover"
            >
              <Copy className="size-4" /> Copiar
            </button>
          </div>
        </div>
      )}

      <form onSubmit={add} className="mt-8">
        <h3 className="mb-4 font-serif text-lg font-semibold">Adicionar pessoa</h3>
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="text-sm font-medium text-brand-900/70">
            Nome
            <input
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              className={cn(input, "mt-1.5 text-foreground")}
            />
          </label>
          <label className="text-sm font-medium text-brand-900/70">
            E-mail
            <input
              required
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className={cn(input, "mt-1.5 text-foreground")}
            />
          </label>
        </div>
        <fieldset className="mt-4 grid gap-3 sm:grid-cols-2">
          <legend className="mb-1.5 text-sm font-medium text-brand-900/70">O que essa pessoa faz</legend>
          {roles.map((r) => (
            <label
              key={r.id}
              className={cn(
                "flex cursor-pointer gap-3 rounded-xl border p-4",
                role === r.id ? "border-brand-600 bg-brand-50" : "border-border",
              )}
            >
              <input
                type="radio"
                name="role"
                checked={role === r.id}
                onChange={() => setRole(r.id)}
                className="mt-1 accent-brand-700"
              />
              <span>
                <span className="block text-sm font-semibold">{r.label}</span>
                <span className="mt-0.5 block text-sm text-brand-900/70">{r.text}</span>
              </span>
            </label>
          ))}
        </fieldset>
        <button
          type="submit"
          disabled={busy === "novo"}
          className="mt-6 flex h-11 items-center gap-2 rounded-xl bg-action px-6 text-sm font-semibold text-white hover:bg-action-hover disabled:opacity-70"
        >
          {busy === "novo" && <Loader2 className="size-4 animate-spin" />}
          Criar acesso
        </button>
      </form>
    </div>
  );
}
