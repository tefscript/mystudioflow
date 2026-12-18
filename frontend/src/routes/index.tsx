import { createFileRoute, Link, redirect } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { Cilios } from "@/components/Cilios";
import { Marca } from "@/components/Marca";
import { getToken } from "@/lib/api";
import { CONTACT, plans, TRIAL_DAYS } from "@/lib/plans";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/")({
  beforeLoad: () => {
    if (getToken()) throw redirect({ to: "/dashboard" });
  },
  component: LandingPage,
});

const cta =
  "inline-flex h-12 items-center justify-center rounded-xl px-6 font-semibold transition-colors";

const recursos = [
  ["Agenda", "Dia, semana ou mês. Arraste pra mudar o horário, e dois atendimentos nunca se encavalam."],
  ["Clientes", "Histórico, observações e última visita de cada uma, sem caderno perdido."],
  ["Equipe", "Uma coluna por profissional. Cada uma entra com a própria senha e vê só o que é dela."],
  ["Recepção", "Marca horário pra todo mundo, sem ver quanto o estúdio fatura."],
  ["Faturamento", "Quanto entrou hoje e nos últimos sete dias, direto do que foi agendado."],
];

const perguntas = [
  [
    "Preciso de cartão pra testar?",
    `Não. Você usa ${TRIAL_DAYS} dias com tudo liberado e só informa pagamento se quiser continuar.`,
  ],
  [
    "Como eu pago?",
    "Por mês, com Pix, boleto ou cartão. A cobrança é feita pelo Asaas, e a gente não guarda os dados do seu cartão.",
  ],
  [
    "Como o WhatsApp se conecta?",
    "Você lê um QR code com o celular do estúdio, igual ao WhatsApp Web, e as mensagens saem do seu número. Essa conexão não é a oficial do WhatsApp. Por isso os lembretes saem aos poucos, só pra quem tem horário marcado.",
  ],
  [
    "Posso cancelar quando quiser?",
    "Pode, em Configurações, sem multa. Você continua usando até o fim do período que já pagou.",
  ],
];

function LandingPage() {
  return (
    <div className="bg-background text-foreground">
      <div className="relative overflow-hidden bg-capa text-capa-texto">
        <Cilios className="pointer-events-none absolute -right-40 -top-10 w-[60rem] max-w-none text-white/6" />
        <header className="relative mx-auto flex max-w-[110rem] items-center justify-between gap-4 px-5 py-6 md:px-10 xl:px-20">
          <Marca />
          <Link to="/entrar" className="rounded-lg px-3 py-2 font-medium hover:bg-white/10">
            Entrar
          </Link>
        </header>

        <div className="relative mx-auto grid max-w-[110rem] items-center gap-12 px-5 pb-16 pt-8 md:px-10 xl:px-20 lg:grid-cols-[1.05fr_1fr] lg:pb-24 lg:pt-14">
          <div>
            <h1 className="max-w-xl text-balance 2xl:max-w-2xl font-serif text-[2.6rem] font-semibold leading-[1.08] text-white md:text-6xl 2xl:text-7xl">
              Você atende. A agenda confirma sozinha.
            </h1>
            <p className="mt-6 max-w-md text-lg 2xl:max-w-lg 2xl:text-xl leading-relaxed">
              O MyStudioFlow guarda os horários do seu estúdio de beleza e pergunta no WhatsApp se a cliente vem.
            </p>
            <div className="mt-9 flex flex-wrap items-center gap-x-5 gap-y-3">
              <Link to="/cadastro" className={cn(cta, "bg-brand-200 text-[#4a3733] hover:bg-white")}>
                Testar {TRIAL_DAYS} dias grátis
              </Link>
              <span className="text-sm">Sem cartão.</span>
            </div>
          </div>
          <PaginaDaAgenda />
        </div>
      </div>

      <section className="mx-auto max-w-[110rem] px-5 py-16 md:px-10 xl:px-20 md:py-24">
        <div className="grid gap-x-16 gap-y-10 lg:grid-cols-[1fr_1.4fr]">
          <h2 className="max-w-sm text-balance font-serif text-3xl font-semibold leading-tight md:text-4xl">
            O que sai do caderno e vem pra cá
          </h2>
          <dl className="divide-y divide-border border-y border-border">
            {recursos.map(([nome, texto]) => (
              <div key={nome} className="grid gap-x-6 gap-y-1 py-5 sm:grid-cols-[9rem_1fr]">
                <dt className="font-serif text-xl font-semibold">{nome}</dt>
                <dd className="max-w-prose leading-relaxed text-brand-900/80">{texto}</dd>
              </div>
            ))}
          </dl>
        </div>
      </section>

      <section id="planos" className="bg-brand-200/60">
        <div className="mx-auto max-w-[110rem] px-5 py-16 md:px-10 xl:px-20 md:py-24">
          <h2 className="font-serif text-3xl font-semibold md:text-4xl">Quanto custa</h2>
          <p className="mt-3 max-w-lg text-brand-900/80">
            Os dois planos têm tudo. O que muda é quantas pessoas usam.
          </p>
          <ul className="mt-10 space-y-9">
            {plans.map((p) => (
              <li key={p.id}>
                <div className="flex items-baseline gap-3">
                  <h3 className="font-serif text-2xl font-semibold md:text-3xl">{p.name}</h3>
                  <span className="hidden flex-1 border-b border-dotted border-brand-700/60 sm:block" />
                  <p className="ml-auto whitespace-nowrap font-serif text-2xl font-semibold md:text-3xl">
                    R$ {p.price}
                    <span className="font-sans text-sm font-normal">/mês</span>
                  </p>
                </div>
                <div className="mt-2 flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
                  <p className="text-brand-900/80">
                    {p.text} <span className="font-semibold text-foreground">Para {p.people}.</span>
                  </p>
                  <Link
                    to="/cadastro"
                    search={{ plano: p.id }}
                    className="font-semibold text-brand-700 underline underline-offset-4 hover:text-foreground"
                  >
                    Testar o {p.name}
                  </Link>
                </div>
              </li>
            ))}
          </ul>
        </div>
      </section>

      <section className="mx-auto max-w-[110rem] px-5 py-16 md:px-10 xl:px-20 md:py-24">
        <h2 className="font-serif text-3xl font-semibold md:text-4xl">Antes de começar</h2>
        <div className="mt-10 grid gap-x-16 gap-y-9 md:grid-cols-2">
          {perguntas.map(([p, r]) => (
            <div key={p}>
              <h3 className="text-lg font-semibold">{p}</h3>
              <p className="mt-2 max-w-prose leading-relaxed text-brand-900/80">{r}</p>
            </div>
          ))}
        </div>
        <Link to="/cadastro" className={cn(cta, "mt-14 bg-action text-white hover:bg-action-hover")}>
          Criar minha conta
        </Link>
      </section>

      <footer className="border-t border-border">
        <div className="mx-auto flex max-w-[110rem] flex-wrap items-center gap-x-8 gap-y-3 px-5 py-8 text-sm md:px-10 xl:px-20">
          <span className="font-serif text-base font-semibold">MyStudioFlow</span>
          <a href={`mailto:${CONTACT}`} className="hover:underline sm:mr-auto">
            {CONTACT}
          </a>
          <Link to="/termos" className="hover:underline">
            Termos de uso
          </Link>
          <Link to="/privacidade" className="hover:underline">
            Privacidade
          </Link>
        </div>
      </footer>
    </div>
  );
}

const horarios = [
  { hora: "09:00", nome: "Carla Menezes", servico: "Manutenção", status: "confirmado" },
  { hora: "10:30", nome: "Ana Beatriz", servico: "Volume russo", status: "aguardando" },
  { hora: "14:00", nome: "Juliana Prado", servico: "Design de sobrancelha", status: "confirmado" },
];

// o que o sistema faz, numa cena so: a cliente responde SIM e o horario dela fica verde
function PaginaDaAgenda() {
  const [etapa, setEtapa] = useState(0);

  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setEtapa(2);
      return;
    }
    const t1 = setTimeout(() => setEtapa(1), 1600);
    const t2 = setTimeout(() => setEtapa(2), 2500);
    return () => {
      clearTimeout(t1);
      clearTimeout(t2);
    };
  }, []);

  return (
    <div
      role="img"
      aria-label="Exemplo: a cliente responde SIM no WhatsApp e o horário dela passa a confirmado na agenda"
      className="relative pb-32 sm:pb-28"
    >
      <div className="rounded-2xl bg-[#fdfaf9] p-5 text-[#4a3733] shadow-2xl shadow-black/30 md:p-6">
        <p className="font-serif text-xl font-semibold">Amanhã</p>
        <ul className="mt-4 space-y-2.5">
          {horarios.map((h) => {
            const status = h.status === "aguardando" && etapa === 2 ? "confirmado" : h.status;
            return (
              <li
                key={h.hora}
                className={cn(
                  "flex items-center gap-4 rounded-lg px-4 py-3 transition-colors duration-700",
                  status === "confirmado" ? "bg-[#dde8da] text-[#35513a]" : "bg-[#f7e6c4] text-[#6d4a10]",
                )}
              >
                <span className="w-12 shrink-0 font-serif text-lg font-semibold">{h.hora}</span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-semibold">{h.nome}</span>
                  <span className="block truncate text-sm">{h.servico}</span>
                </span>
                <span className="hidden text-sm font-medium min-[420px]:block">
                  {status === "confirmado" ? "Confirmado" : "Aguardando"}
                </span>
              </li>
            );
          })}
        </ul>
      </div>

      <div className="absolute bottom-0 left-4 right-4 space-y-2 text-[15px] leading-snug sm:left-auto sm:right-[-0.5rem] sm:w-80">
        <p className="rounded-xl rounded-bl-sm bg-white px-4 py-3 text-[#4a3733] shadow-lg">
          Oi Ana! Passando pra lembrar do seu horário amanhã às 10:30. Me responde <strong>SIM</strong> pra
          confirmar.
        </p>
        <p
          className={cn(
            "ml-auto w-fit rounded-xl rounded-br-sm bg-[#dde8da] px-4 py-2.5 font-semibold text-[#35513a] shadow-lg transition-all duration-300",
            etapa === 0 ? "translate-y-2 opacity-0" : "opacity-100",
          )}
        >
          SIM
        </p>
      </div>
    </div>
  );
}
