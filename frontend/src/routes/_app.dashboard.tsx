import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { PageHeader, PrimaryButton, SecondaryButton } from "@/components/AppShell";
import { Cilios } from "@/components/Cilios";
import { dashboardApi, appointmentsApi } from "@/lib/api";
import type { DashboardData, Appointment } from "@/lib/api";
import { statusStyles, statusLabels } from "@/lib/mock-data";
import { useMe, useProfessionals } from "@/hooks/use-team";
import { MessageCircle, ArrowRight, Loader2 } from "lucide-react";
import { toast } from "sonner";
import dicas from "@/lib/dicas.json";
import { buildWhatsAppLink } from "@/lib/whatsapp";

export const Route = createFileRoute("/_app/dashboard")({
  component: Dashboard,
});

function saudacao(nome: string) {
  const h = new Date().getHours();
  const primeiro = nome.split(" ")[0];
  if (h >= 5 && h < 12) return `Bom dia, ${primeiro}`;
  if (h >= 12 && h < 15) return `Boa tarde, ${primeiro}`;
  if (h >= 15 && h < 18) return `Uma tarde produtiva, ${primeiro}`;
  if (h >= 18 && h < 21) return `Boa noite, ${primeiro}`;
  if (h >= 21 || h < 5) return `Ainda acordada, ${primeiro}?`;
  return `Olá, ${primeiro}`;
}

function Dashboard() {
  const [data, setData] = useState<DashboardData | null>(null);
  const [todayApts, setTodayApts] = useState<Appointment[]>([]);
  const [loading, setLoading] = useState(true);
  const user = useMe();
  const { hasTeam } = useProfessionals();

  // data no horario de Brasilia: toISOString e UTC e depois das 21h ja vira o dia seguinte
  const today = new Date().toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" });

  useEffect(() => {
    Promise.all([dashboardApi.get(), appointmentsApi.list({ date: today })])
      .then(([dash, apts]) => {
        setData(dash);
        setTodayApts(apts);
      })
      .catch(() => toast.error("Erro ao carregar dashboard"))
      .finally(() => setLoading(false));
  }, [today]);

  if (loading) {
    return (
      <div className="flex min-h-[60vh] items-center justify-center text-brand-900/70">
        <Loader2 className="size-8 animate-spin" />
      </div>
    );
  }

  if (!data) return null;

  const { stats, revenueWeek, popularServices } = data;
  const maxRev = Math.max(...(revenueWeek ?? []).map((d) => d.value), 1);

  const real = (v: number) => `R$ ${v.toLocaleString("pt-BR", { minimumFractionDigits: 2 })}`;
  const horaAgora = new Date().toLocaleTimeString("pt-BR", {
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "America/Sao_Paulo",
  });
  const proxima = todayApts
    .filter((a) => a.time >= horaAgora && (a.status === "confirmado" || a.status === "aguardando"))
    .sort((a, b) => a.time.localeCompare(b.time))[0];
  const numeros: { label: string; value: string | number; extra?: string }[] = [
    stats.estimatedRevenue === null
      ? { label: "Atendimentos de hoje", value: stats.todayAppointments }
      : { label: "Faturamento de hoje", value: real(stats.estimatedRevenue) },
    { label: "Próximos agendamentos", value: stats.upcoming },
    {
      label: user?.role === "profissional" ? "Minhas clientes" : "Clientes cadastradas",
      value: stats.totalClients,
      extra: stats.newClients > 0 ? `${stats.newClients} novas este mês` : undefined,
    },
  ];

  return (
    <div className="mx-auto max-w-7xl">
      <PageHeader
        title={saudacao(user?.name ?? "profissional")}
        subtitle={
          <>
            Hoje você tem{" "}
            <span className="font-semibold text-brand-700">{todayApts.length} agendamentos</span>.
            Tudo sob controle.
          </>
        }
        action={
          <div className="flex items-center gap-3">
            <Link to="/agenda">
              <SecondaryButton>Ver agenda</SecondaryButton>
            </Link>
            <Link to="/agenda">
              <PrimaryButton>Novo agendamento</PrimaryButton>
            </Link>
          </div>
        }
      />

      {/* proxima cliente + numeros do dia */}
      <div className="mb-10 grid overflow-hidden rounded-3xl border border-border bg-card lg:grid-cols-[1.15fr_2fr]">
        <div className="relative overflow-hidden bg-capa p-6 text-capa-texto">
          <Cilios className="absolute -right-10 -top-3 w-52 text-brand-500/35" />
          <p className="relative text-sm">Próxima cliente</p>
          {proxima ? (
            <div className="relative mt-2">
              <p className="font-serif text-4xl font-semibold text-white">{proxima.time}</p>
              <p className="mt-2 font-semibold text-white">{proxima.client_name}</p>
              <p className="text-sm">{proxima.service_name}</p>
            </div>
          ) : (
            <p className="relative mt-2 max-w-56 font-serif text-2xl font-semibold text-white">
              Ninguém mais por hoje
            </p>
          )}
        </div>
        <dl className="grid divide-y divide-border sm:grid-cols-3 sm:divide-x sm:divide-y-0">
          {numeros.map((n) => (
            <div key={n.label} className="flex flex-wrap items-center justify-between gap-x-4 px-6 py-4 sm:flex-col sm:flex-nowrap sm:items-start sm:justify-center sm:py-6">
              <dt className="text-sm text-brand-900/70">{n.label}</dt>
              <dd className="mt-1 font-serif text-[1.7rem] font-semibold leading-tight">{n.value}</dd>
              {n.extra && <dd className="mt-1 w-full text-sm text-brand-700">{n.extra}</dd>}
            </div>
          ))}
        </dl>
      </div>

      <div className="grid grid-cols-1 gap-8 xl:grid-cols-3">
        {/* Appointments */}
        <div className="xl:col-span-2">
          <div className="mb-6 flex items-center justify-between">
            <h2 className="font-serif text-xl font-semibold">Atendimentos de hoje</h2>
            <Link
              to="/agenda"
              className="flex items-center gap-1 text-sm font-semibold text-brand-700 hover:underline"
            >
              Ver todos <ArrowRight className="size-3.5" />
            </Link>
          </div>

          {todayApts.length === 0 ? (
            <EmptyState />
          ) : (
            <ul className="divide-y divide-border border-y border-border">
              {todayApts.map((a) => (
                <li key={a.id} className="flex items-center gap-4 py-4 md:gap-6">
                  <div className="w-16 shrink-0">
                    <p className="font-serif text-xl font-semibold">{a.time}</p>
                    <p className="text-sm text-brand-900/70">{a.duration} min</p>
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className={a.status === "cancelado" ? "font-semibold line-through" : "font-semibold"}>
                      {a.client_name}
                    </p>
                    <p className="truncate text-sm text-brand-900/70">
                      {a.service_name}
                      {hasTeam && a.professional_name && `, com ${a.professional_name}`}
                    </p>
                  </div>
                  <span className={`rounded-md px-2.5 py-1 text-xs font-medium ${statusStyles[a.status]}`}>
                    {statusLabels[a.status]}
                  </span>
                  {a.client_phone && (
                    <a
                      href={buildWhatsAppLink(
                        a.client_phone,
                        `Oi, ${a.client_name.split(" ")[0]}! 💕`,
                      )}
                      target="_blank"
                      rel="noreferrer"
                      aria-label={`WhatsApp de ${a.client_name}`}
                      className="-mr-2 rounded-lg p-2 text-brand-700 hover:bg-brand-100"
                    >
                      <MessageCircle className="size-5" />
                    </a>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>

        {/* Sidebar */}
        <div className="space-y-6">
          {/* Revenue chart */}
          {revenueWeek && stats.weekRevenue !== null && (
            <div className="rounded-3xl border border-border bg-card p-6">
              <div className="mb-1 flex items-center justify-between">
                <h3 className="text-base font-semibold text-brand-900">
                  Faturamento
                </h3>
                <span className="text-xs font-semibold text-brand-700">7 dias</span>
              </div>
              <p className="mb-5 font-serif text-2xl font-semibold">
                R$ {stats.weekRevenue.toLocaleString("pt-BR", { minimumFractionDigits: 2 })}
              </p>
              <div className="flex h-36 items-stretch gap-2">
                {revenueWeek.map((d) => (
                  <div key={d.day} title={real(d.value)} className="group flex flex-1 flex-col items-center gap-2">
                    <div className="relative flex w-full flex-1 items-end">
                      <div
                        className="w-full rounded-t-sm bg-brand-500 transition-colors group-hover:bg-brand-600"
                        style={{
                          height: `${(d.value / maxRev) * 100}%`,
                          minHeight: d.value > 0 ? "4px" : "0",
                        }}
                      />
                    </div>
                    <span className="text-xs text-brand-900/70">{d.day}</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Quote card */}
          <DicaDoDia />

          {/* Popular services */}
          <div className="rounded-3xl border border-border bg-card p-6">
            <h3 className="mb-4 text-base font-semibold text-brand-900">
              Serviços populares
            </h3>
            {popularServices.length === 0 ? (
              <p className="text-sm text-brand-900/70">Nenhum agendamento ainda.</p>
            ) : (
              <div className="space-y-3">
                {popularServices.map((s) => (
                  <div key={s.name} className="flex items-center justify-between text-sm">
                    <span>{s.name}</span>
                    <span className="font-serif font-semibold">
                      {s.count}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

function EmptyState() {
  return (
    <div className="flex flex-col items-center justify-center rounded-3xl border border-dashed border-border bg-card p-12 text-center">
      <Cilios className="mb-5 w-28 text-brand-500" />
      <h3 className="font-serif text-xl font-semibold">Nenhum atendimento hoje</h3>
      <p className="mt-1 max-w-sm text-sm text-brand-900/70">
        Aproveite para descansar ou criar um novo agendamento para preencher sua agenda.
      </p>
    </div>
  );
}

function DicaDoDia() {
  const [expandida, setExpandida] = useState(false);
  const dica = dicas[new Date().getDate() % dicas.length];

  return (
    <div className="rounded-3xl bg-brand-200 p-6">
      <div className="relative z-10">
        <h3 className="mb-2 font-serif text-lg font-semibold">Dica do dia</h3>
        <p className="mb-4 text-sm leading-relaxed ">{dica.curta}</p>
        {expandida && <p className="mb-4 text-sm leading-relaxed ">{dica.completa}</p>}
        <button
          onClick={() => setExpandida((v) => !v)}
          className="text-sm font-semibold underline decoration-brand-600 underline-offset-4 hover:decoration-2"
        >
          {expandida ? "Fechar" : "Ler mais"}
        </button>
      </div>
    </div>
  );
}
