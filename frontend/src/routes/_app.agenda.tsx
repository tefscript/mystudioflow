import { createFileRoute } from "@tanstack/react-router";
import { useState, useEffect, useRef, useCallback } from "react";
import { useProfessionals } from "@/hooks/use-team";
import { PageHeader, PrimaryButton } from "@/components/AppShell";
import { statusLabels, statusStyles } from "@/lib/mock-data";
import { appointmentsApi, clientsApi, servicesApi, settingsApi } from "@/lib/api";
import type { Appointment, Client, Service, TeamMember } from "@/lib/api";
import {
  ChevronLeft,
  ChevronRight,
  Loader2,
  Phone,
  X,
  Calendar,
  Clock,
  User,
  Pencil,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_app/agenda")({
  component: AgendaPage,
});

// ── constants ──────────────────────────────────────────────
type ViewMode = "day" | "week" | "month";
const HOUR_H = 72;
const START_H = 0;
const END_H = 24;
const HOURS = Array.from({ length: END_H - START_H }, (_, i) => START_H + i);
const TOTAL_H = HOURS.length * HOUR_H + 16;
const WEEK_LABELS = ["Seg", "Ter", "Qua", "Qui", "Sex", "Sáb", "Dom"];
const MONTH_NAMES = [
  "Janeiro",
  "Fevereiro",
  "Março",
  "Abril",
  "Maio",
  "Junho",
  "Julho",
  "Agosto",
  "Setembro",
  "Outubro",
  "Novembro",
  "Dezembro",
];
const SNAP_MIN = 15; // snap de 15 em 15 minutos

// ── helpers ────────────────────────────────────────────────
function toISO(d: Date) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function aptTop(time: string) {
  const [h, m] = time.split(":").map(Number);
  return 16 + ((h * 60 + m) / 60) * HOUR_H;
}

function aptHeight(duration: number) {
  return Math.max((duration / 60) * HOUR_H, 28);
}

function addDays(d: Date, n: number) {
  const r = new Date(d);
  r.setDate(r.getDate() + n);
  return r;
}

function startOfWeek(d: Date) {
  const day = d.getDay();
  return addDays(d, -(day === 0 ? 6 : day - 1));
}

function getMonthGrid(year: number, month: number): (Date | null)[] {
  const first = new Date(year, month, 1);
  const firstDow = first.getDay() === 0 ? 6 : first.getDay() - 1;
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const cells: (Date | null)[] = new Array(firstDow).fill(null);
  for (let d = 1; d <= daysInMonth; d++) cells.push(new Date(year, month, d));
  while (cells.length % 7 !== 0) cells.push(null);
  return cells;
}

function isToday(d: Date) {
  return toISO(d) === toISO(new Date());
}

function formatDate(dateStr: string) {
  const [y, m, d] = dateStr.split("-");
  return `${d}/${m}/${y}`;
}

// converte offsetY dentro do grid em horário snapped
function pxToTime(py: number): string {
  const totalMin = Math.max(0, Math.min(((py - 16) / HOUR_H) * 60, END_H * 60 - SNAP_MIN));
  const snapped = Math.round(totalMin / SNAP_MIN) * SNAP_MIN;
  const h = Math.floor(snapped / 60);
  const m = snapped % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

// horarios que se encontram dividem a largura em vez de ficar um em cima do outro
function sideBySide(apts: Appointment[]) {
  const start = (a: Appointment) => {
    const [h, m] = a.time.split(":").map(Number);
    return h * 60 + m;
  };
  const place = new Map<string, { left: string; width: string }>();
  let group: { id: string; lane: number }[] = [];
  let lanes: number[] = [];
  let groupEnd = -1;
  const close = () => {
    const w = 100 / (lanes.length || 1);
    group.forEach((g) => place.set(g.id, { left: `${g.lane * w}%`, width: `${w}%` }));
    group = [];
    lanes = [];
  };
  for (const a of [...apts].sort((x, y) => start(x) - start(y))) {
    const s = start(a);
    if (s >= groupEnd) close();
    let lane = lanes.findIndex((end) => end <= s);
    if (lane === -1) lane = lanes.length;
    lanes[lane] = s + a.duration;
    groupEnd = Math.max(groupEnd, s + a.duration);
    group.push({ id: a.id, lane });
  }
  close();
  return place;
}

// ── main page ──────────────────────────────────────────────
function AgendaPage() {
  const [view, setView] = useState<ViewMode>("day");
  const [baseDate, setBaseDate] = useState(new Date());
  const [modalOpen, setModalOpen] = useState(false);
  const [defaultTime, setDefaultTime] = useState<string | undefined>();
  const [detailApt, setDetailApt] = useState<Appointment | null>(null);
  const [editApt, setEditApt] = useState<Appointment | null>(null);
  const [newAptSaved, setNewAptSaved] = useState(0);
  const { professionals, hasTeam } = useProfessionals();
  // vazio = toda a equipe
  const [professional, setProfessional] = useState("");
  const [defaultProfessional, setDefaultProfessional] = useState<string | undefined>();

  useEffect(() => {
    const id = setInterval(() => setNewAptSaved((k) => k + 1), 30_000);
    return () => clearInterval(id);
  }, []);

  function navigate(dir: -1 | 1) {
    if (view === "day") setBaseDate((d) => addDays(d, dir));
    else if (view === "week") setBaseDate((d) => addDays(d, dir * 7));
    else
      setBaseDate((d) => {
        const r = new Date(d);
        r.setMonth(r.getMonth() + dir);
        return r;
      });
  }

  function openNew(time?: string, professionalId?: string) {
    setDefaultTime(time);
    setDefaultProfessional(professionalId ?? (professional || undefined));
    setModalOpen(true);
  }

  const navLabel =
    view === "day"
      ? baseDate.toLocaleDateString("pt-BR", { weekday: "long", day: "2-digit", month: "long" })
      : view === "week"
        ? (() => {
            const mon = startOfWeek(baseDate);
            const sun = addDays(mon, 6);
            return `${mon.toLocaleDateString("pt-BR", { day: "2-digit", month: "short" })} – ${sun.toLocaleDateString("pt-BR", { day: "2-digit", month: "short", year: "numeric" })}`;
          })()
        : `${MONTH_NAMES[baseDate.getMonth()]} ${baseDate.getFullYear()}`;

  return (
    <div className="mx-auto max-w-7xl">
      <PageHeader
        title="Agenda"
        subtitle="Visualize, crie e gerencie seus atendimentos."
        action={<PrimaryButton onClick={() => openNew()}>Novo agendamento</PrimaryButton>}
      />

      {/* Controls */}
      <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex gap-1 rounded-xl bg-brand-100 p-1 w-fit">
          {(["day", "week", "month"] as ViewMode[]).map((v) => (
            <button
              key={v}
              onClick={() => setView(v)}
              className={cn(
                "rounded-lg px-4 py-1.5 text-sm font-semibold transition-all",
                view === v
                  ? "bg-card text-foreground"
                  : "text-brand-900/70 hover:text-brand-700",
              )}
            >
              {v === "day" ? "Dia" : v === "week" ? "Semana" : "Mês"}
            </button>
          ))}
        </div>

        {hasTeam && (
          <select
            aria-label="Ver a agenda de"
            value={professional}
            onChange={(e) => setProfessional(e.target.value)}
            className="h-10 rounded-xl border border-border bg-card px-3 text-sm font-medium sm:mr-auto"
          >
            <option value="">Toda a equipe</option>
            {professionals.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        )}

        <div className="flex items-center gap-1 sm:gap-3">
          <button aria-label="Anterior" onClick={() => navigate(-1)} className="rounded-xl p-2 hover:bg-brand-100">
            <ChevronLeft className="size-4" />
          </button>
          <p className="flex-1 text-center sm:min-w-52 font-serif text-lg font-semibold first-letter:uppercase">
            {navLabel}
          </p>
          <button aria-label="Próximo" onClick={() => navigate(1)} className="rounded-xl p-2 hover:bg-brand-100">
            <ChevronRight className="size-4" />
          </button>
          <button
            onClick={() => setBaseDate(new Date())}
            className="rounded-xl border border-border bg-card px-4 py-1.5 text-sm font-semibold hover:bg-brand-100"
          >
            Hoje
          </button>
        </div>
      </div>

      {view === "day" && (
        <DayView
          professional={professional}
          professionals={hasTeam ? professionals : []}
          date={baseDate}
          refreshKey={newAptSaved}
          onNewAt={openNew}
          onDetail={setDetailApt}
        />
      )}
      {view === "week" && (
        <WeekView
          professional={professional}
          baseDate={baseDate}
          refreshKey={newAptSaved}
          onNewAt={openNew}
          onDetail={setDetailApt}
          onDayClick={(d) => {
            setBaseDate(d);
            setView("day");
          }}
        />
      )}
      {view === "month" && (
        <MonthView
          professional={professional}
          baseDate={baseDate}
          refreshKey={newAptSaved}
          onDayClick={(d) => {
            setBaseDate(d);
            setView("day");
          }}
        />
      )}

      {modalOpen && (
        <AppointmentModal
          onClose={() => setModalOpen(false)}
          defaultDate={toISO(baseDate)}
          professionals={hasTeam ? professionals : []}
          defaultProfessional={defaultProfessional}
          defaultTime={defaultTime}
          onSave={(apt) => {
            setModalOpen(false);
            setNewAptSaved((n) => n + 1);
            toast.success("Agendamento criado!", {
              description: `${apt.client_name} às ${apt.time}`,
            });
          }}
        />
      )}

      {editApt && (
        <AppointmentModal
          apt={editApt}
          onClose={() => setEditApt(null)}
          defaultDate={editApt.date}
          professionals={hasTeam ? professionals : []}
          defaultTime={editApt.time}
          onSave={(updated) => {
            setEditApt(null);
            setDetailApt(updated);
            setNewAptSaved((n) => n + 1);
            toast.success("Agendamento atualizado!");
          }}
        />
      )}

      {detailApt && (
        <AptDetailModal
          apt={detailApt}
          showProfessional={hasTeam}
          onClose={() => setDetailApt(null)}
          onUpdate={(updated) => setDetailApt(updated)}
          onEdit={() => {
            setEditApt(detailApt);
            setDetailApt(null);
          }}
          onDelete={() => {
            setDetailApt(null);
            setNewAptSaved((n) => n + 1);
          }}
        />
      )}
    </div>
  );
}

// ── day view ───────────────────────────────────────────────
function DayView({
  date,
  professional,
  professionals,
  refreshKey,
  onNewAt,
  onDetail,
}: Readonly<{
  date: Date;
  professional: string;
  professionals: TeamMember[];
  refreshKey: number;
  onNewAt: (time?: string, professionalId?: string) => void;
  onDetail: (apt: Appointment) => void;
}>) {
  const [items, setItems] = useState<Appointment[]>([]);
  const [loading, setLoading] = useState(true);
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setLoading(true);
    appointmentsApi
      .list({ date: toISO(date), professional_id: professional })
      .then(setItems)
      .catch(() => toast.error("Erro ao carregar agendamentos"))
      .finally(() => setLoading(false));
  }, [toISO(date), professional, refreshKey]);

  useEffect(() => {
    if (!loading && scrollRef.current) {
      scrollRef.current.scrollTop = 8 * HOUR_H;
    }
  }, [loading]);

  const handleDrop = useCallback(
    async (aptId: string, newTime: string, professionalId?: string) => {
      const apt = items.find((a) => a.id === aptId);
      const changedPerson = !!professionalId && professionalId !== apt?.professional_id;
      if (!apt || (apt.time === newTime && !changedPerson)) return;
      try {
        const updated = await appointmentsApi.update(aptId, {
          time: newTime,
          ...(changedPerson ? { professional_id: professionalId } : {}),
        });
        setItems((prev) => prev.map((a) => (a.id === aptId ? updated : a)));
        toast.success(
          changedPerson
            ? `Agora é com ${updated.professional_name}, às ${newTime}`
            : `Horário alterado para ${newTime}`,
        );
      } catch (err) {
        toast.error(err instanceof Error ? err.message : "Erro ao mover agendamento");
      }
    },
    [items],
  );

  // uma coluna por profissional. Quem saiu da equipe ainda aparece se tem horario no dia
  const outras = new Map(
    items
      .filter((a) => !professionals.some((p) => p.id === a.professional_id))
      .map((a) => [a.professional_id, a.professional_name ?? "Sem profissional"]),
  );
  const columns: GridColumn[] =
    professionals.length > 0 && !professional
      ? [...professionals.map((p) => [p.id, p.name]), ...outras].map(([id, name]) => ({
          id,
          name,
          appointments: items.filter((a) => a.professional_id === id),
        }))
      : [{ appointments: items }];

  return (
    <div className="rounded-3xl border border-border bg-card overflow-hidden">
      {loading ? (
        <div className="flex items-center justify-center py-20 text-brand-900/70">
          <Loader2 className="size-6 animate-spin" />
        </div>
      ) : (
        <div ref={scrollRef} className="overflow-auto" style={{ maxHeight: "max(420px, calc(100dvh - 18.5rem))" }}>
          <TimeGrid
            columns={columns}
            onNewAt={onNewAt}
            onDetail={onDetail}
            onUpdate={(updated) =>
              setItems((prev) => prev.map((a) => (a.id === updated.id ? updated : a)))
            }
            onDrop={handleDrop}
            agora={isToday(date) ? new Date().toTimeString().slice(0, 5) : undefined}
          />
        </div>
      )}
    </div>
  );
}

// ── week view ──────────────────────────────────────────────
function WeekView({
  baseDate,
  professional,
  refreshKey,
  onNewAt,
  onDetail,
  onDayClick,
}: Readonly<{
  baseDate: Date;
  professional: string;
  refreshKey: number;
  onNewAt: (time?: string) => void;
  onDetail: (apt: Appointment) => void;
  onDayClick: (d: Date) => void;
}>) {
  const weekDays = Array.from({ length: 7 }, (_, i) => addDays(startOfWeek(baseDate), i));
  const [aptsByDay, setAptsByDay] = useState<Record<string, Appointment[]>>({});
  const [loading, setLoading] = useState(true);
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setLoading(true);
    Promise.all(
      weekDays.map((d) =>
        appointmentsApi.list({ date: toISO(d), professional_id: professional }).then((apts) => ({ date: toISO(d), apts })),
      ),
    )
      .then((results) => {
        const map: Record<string, Appointment[]> = {};
        results.forEach(({ date, apts }) => {
          map[date] = apts;
        });
        setAptsByDay(map);
      })
      .catch(() => toast.error("Erro ao carregar semana"))
      .finally(() => setLoading(false));
  }, [toISO(startOfWeek(baseDate)), professional, refreshKey]);

  useEffect(() => {
    if (!loading && scrollRef.current) {
      scrollRef.current.scrollTop = 8 * HOUR_H;
    }
  }, [loading]);

  const handleDrop = useCallback(
    async (aptId: string, newTime: string, newDate: string) => {
      // encontra em qual dia está
      let sourceDate = "";
      let apt: Appointment | undefined;
      for (const [d, apts] of Object.entries(aptsByDay)) {
        const found = apts.find((a) => a.id === aptId);
        if (found) {
          apt = found;
          sourceDate = d;
          break;
        }
      }
      if (!apt || (apt.time === newTime && sourceDate === newDate)) return;
      try {
        const updated = await appointmentsApi.update(aptId, { time: newTime, date: newDate });
        setAptsByDay((prev) => {
          const next = { ...prev };
          if (next[sourceDate]) next[sourceDate] = next[sourceDate].filter((a) => a.id !== aptId);
          next[newDate] = [...(next[newDate] ?? []), updated];
          return next;
        });
        toast.success(`Movido para ${formatDate(newDate)} às ${newTime}`);
      } catch (err) {
        toast.error(err instanceof Error ? err.message : "Erro ao mover agendamento");
      }
    },
    [aptsByDay],
  );

  return (
    <div className="rounded-3xl border border-border bg-card overflow-hidden overflow-x-auto">
      {loading ? (
        <div className="flex items-center justify-center py-20 text-brand-900/70">
          <Loader2 className="size-6 animate-spin" />
        </div>
      ) : (
        <div className="min-w-[700px]">
          {/* Grid + header dentro do mesmo scroll container para alinhar colunas */}
          <div ref={scrollRef} className="overflow-y-auto" style={{ maxHeight: "max(420px, calc(100dvh - 18.5rem))" }}>
            {/* Header sticky */}
            <div className="sticky top-0 z-20 flex border-b border-border bg-card">
              <div className="w-14 shrink-0" />
              {weekDays.map((d, i) => (
                <button
                  key={i}
                  onClick={() => onDayClick(d)}
                  className={cn(
                    "flex-1 py-3 text-center text-xs font-semibold border-l border-border hover:bg-brand-50 transition-colors",
                    isToday(d) ? "text-brand-700 bg-brand-50" : "text-brand-900/70",
                  )}
                >
                  <span className="block">{WEEK_LABELS[i]}</span>
                  <span
                    className={cn(
                      "mt-1 inline-flex size-6 items-center justify-center rounded-full font-serif text-sm",
                      isToday(d) ? "bg-brand-500 text-white" : "",
                    )}
                  >
                    {d.getDate()}
                  </span>
                </button>
              ))}
            </div>

            <div className="flex">
              {/* Time labels */}
              <div className="w-14 shrink-0 relative" style={{ height: TOTAL_H }}>
                {HOURS.map((h, i) => (
                  <div
                    key={h}
                    style={{ position: "absolute", top: 16 + i * HOUR_H, right: 8, left: 0 }}
                    className="flex justify-end"
                  >
                    <span className="text-xs font-medium text-brand-900/70 leading-none">
                      {String(h).padStart(2, "0")}:00
                    </span>
                  </div>
                ))}
              </div>

              {/* Day columns */}
              {weekDays.map((d, i) => {
                const dateStr = toISO(d);
                const dayApts = aptsByDay[dateStr] ?? [];
                return (
                  <WeekDayColumn
                    key={i}
                    dateStr={dateStr}
                    appointments={dayApts}
                    onDetail={onDetail}
                    onDrop={handleDrop}
                  />
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function WeekDayColumn({
  dateStr,
  appointments,
  onDetail,
  onDrop,
}: Readonly<{
  dateStr: string;
  appointments: Appointment[];
  onDetail: (apt: Appointment) => void;
  onDrop: (aptId: string, time: string, date: string) => void;
}>) {
  const colRef = useRef<HTMLDivElement>(null);
  const place = sideBySide(appointments);

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = "move";
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    const aptId = e.dataTransfer.getData("aptId");
    if (!aptId || !colRef.current) return;
    const rect = colRef.current.getBoundingClientRect();
    const offsetY = e.clientY - rect.top + colRef.current.scrollTop;
    const newTime = pxToTime(offsetY);
    onDrop(aptId, newTime, dateStr);
  };

  return (
    <div
      ref={colRef}
      className="flex-1 relative border-l border-border"
      style={{ height: TOTAL_H }}
      onDragOver={handleDragOver}
      onDrop={handleDrop}
    >
      {HOURS.map((_, hi) => (
        <div
          key={hi}
          style={{ position: "absolute", top: 16 + hi * HOUR_H, left: 0, right: 0 }}
          className="border-t border-border/40"
        />
      ))}
      {appointments.map((apt) => (
        <div
          key={apt.id}
          role="button"
          tabIndex={0}
          draggable
          onDragStart={(e) => {
            e.dataTransfer.setData("aptId", apt.id);
            e.dataTransfer.effectAllowed = "move";
          }}
          style={{
            position: "absolute",
            top: aptTop(apt.time),
            left: `calc(${place.get(apt.id)?.left} + 2px)`,
            width: `calc(${place.get(apt.id)?.width} - 4px)`,
            height: aptHeight(apt.duration),
          }}
          className={cn(
            "overflow-hidden rounded-md px-1.5 py-1 cursor-grab active:cursor-grabbing hover:brightness-95",
            statusStyles[apt.status],
            apt.status === "cancelado" && "line-through",
          )}
          onClick={() => onDetail(apt)}
          title={`${apt.client_name}, ${apt.service_name}${apt.professional_name ? `, com ${apt.professional_name}` : ""}`}
        >
          <p className="truncate text-[11px] font-semibold">
            {apt.time} {apt.client_name}
          </p>
          <p className="truncate text-[11px] opacity-80">{apt.service_name}</p>
        </div>
      ))}
    </div>
  );
}

// ── month view ─────────────────────────────────────────────
function MonthView({
  baseDate,
  professional,
  refreshKey,
  onDayClick,
}: Readonly<{
  baseDate: Date;
  professional: string;
  refreshKey: number;
  onDayClick: (d: Date) => void;
}>) {
  const cells = getMonthGrid(baseDate.getFullYear(), baseDate.getMonth());
  const todayISO = toISO(new Date());
  const [aptsByDay, setAptsByDay] = useState<Record<string, Appointment[]>>({});
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setLoading(true);
    const days = cells.filter(Boolean) as Date[];
    Promise.all(
      days.map((d) =>
        appointmentsApi.list({ date: toISO(d), professional_id: professional }).then((apts) => ({ date: toISO(d), apts })),
      ),
    )
      .then((results) => {
        const map: Record<string, Appointment[]> = {};
        results.forEach(({ date, apts }) => {
          map[date] = apts;
        });
        setAptsByDay(map);
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [baseDate.getFullYear(), baseDate.getMonth(), professional, refreshKey]);

  return (
    <div className="rounded-3xl border border-border bg-card overflow-hidden">
      <div className="grid grid-cols-7 border-b border-border">
        {WEEK_LABELS.map((l) => (
          <div
            key={l}
            className="py-3 text-center text-sm font-medium text-brand-900/70"
          >
            {l}
          </div>
        ))}
      </div>
      <div className="grid grid-cols-7">
        {cells.map((d, i) => {
          const isT = d ? toISO(d) === todayISO : false;
          const isCurMonth = d ? d.getMonth() === baseDate.getMonth() : false;
          const dayApts = d ? (aptsByDay[toISO(d)] ?? []) : [];

          return (
            <div
              role="button"
              tabIndex={0}
              key={i}
              onClick={() => d && onDayClick(d)}
              className={cn(
                "min-h-[80px] border-b border-r border-border p-2 transition-colors",
                d ? "cursor-pointer hover:bg-brand-50" : "bg-background/40",
                !isCurMonth && d ? "opacity-30" : "",
              )}
            >
              {d && (
                <>
                  <span
                    className={cn(
                      "inline-flex size-7 items-center justify-center rounded-full font-serif text-sm font-semibold",
                      isT ? "bg-brand-500 text-white" : "text-brand-900/70",
                    )}
                  >
                    {d.getDate()}
                  </span>
                  {!loading && dayApts.length > 0 && (
                    <div className="mt-1.5 flex flex-wrap gap-1">
                      {dayApts.slice(0, 3).map((apt) => (
                        <span
                          key={apt.id}
                          className={cn(
                            "inline-block truncate max-w-full rounded px-1 py-0.5 text-[11px] font-medium",
                            statusStyles[apt.status],
                          )}
                        >
                          {apt.time} {apt.client_name.split(" ")[0]}
                        </span>
                      ))}
                      {dayApts.length > 3 && (
                        <span className="text-[11px] text-brand-900/70 font-semibold">
                          +{dayApts.length - 3}
                        </span>
                      )}
                    </div>
                  )}
                </>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

// ── time grid (day view) ───────────────────────────────────
interface GridColumn {
  id?: string;
  name?: string;
  appointments: Appointment[];
}

interface GridActions {
  onNewAt: (time?: string, professionalId?: string) => void;
  onDetail: (apt: Appointment) => void;
  onUpdate: (apt: Appointment) => void;
  onDrop: (aptId: string, newTime: string, professionalId?: string) => void;
  agora?: string;
}

function TimeGrid({ columns, ...actions }: Readonly<GridActions & { columns: GridColumn[] }>) {
  const named = columns.some((c) => c.name);

  return (
    <div className="w-full min-w-fit">
      {named && (
        <div className="sticky top-0 z-30 flex border-b border-border bg-card">
          <div className="sticky left-0 w-16 shrink-0 border-r border-border bg-card" />
          {columns.map((c) => (
            <p
              key={c.id}
              className="min-w-44 flex-1 basis-0 truncate border-r border-border px-4 py-3 font-serif font-semibold last:border-r-0"
            >
              {c.name}
            </p>
          ))}
        </div>
      )}
      <div className="flex">
        {/* Time labels */}
        <div
          className="sticky left-0 z-20 w-16 shrink-0 border-r border-border bg-card"
          style={{ height: TOTAL_H }}
        >
          {HOURS.map((h, i) => (
            <div
              key={h}
              style={{ position: "absolute", top: 16 + i * HOUR_H, right: 0, left: 0 }}
              className="flex justify-end pr-3"
            >
              <span className="text-xs font-semibold text-brand-900/70 leading-none">
                {String(h).padStart(2, "0")}:00
              </span>
            </div>
          ))}
        </div>
        {columns.map((c, i) => (
          <DayColumn key={c.id ?? i} column={c} {...actions} />
        ))}
      </div>
    </div>
  );
}

function DayColumn({
  column,
  onNewAt,
  onDetail,
  onUpdate,
  onDrop,
  agora,
}: Readonly<GridActions & { column: GridColumn }>) {
  const gridRef = useRef<HTMLDivElement>(null);
  const place = sideBySide(column.appointments);

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = "move";
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    const aptId = e.dataTransfer.getData("aptId");
    if (!aptId || !gridRef.current) return;
    const rect = gridRef.current.getBoundingClientRect();
    onDrop(aptId, pxToTime(e.clientY - rect.top), column.id);
  };

  return (
    <div
      ref={gridRef}
      className={cn(
        "relative flex-1 basis-0 border-r border-border last:border-r-0",
        column.name && "min-w-44",
      )}
      style={{ height: TOTAL_H }}
      onDragOver={handleDragOver}
      onDrop={handleDrop}
    >
      {HOURS.map((h, i) => {
        const hStr = `${String(h).padStart(2, "0")}:00`;
        return (
          <div
            key={h}
            role="button"
            tabIndex={0}
            style={{
              position: "absolute",
              top: 16 + i * HOUR_H,
              left: 0,
              right: 0,
              height: HOUR_H,
            }}
            className="border-t border-border/60 group cursor-pointer hover:bg-brand-50 transition-colors"
            onClick={() => onNewAt(hStr, column.id)}
          >
            <span className="invisible absolute left-4 top-1/2 -translate-y-1/2 text-xs text-brand-700 group-hover:visible">
              + {hStr}
            </span>
          </div>
        );
      })}

      {column.appointments.map((apt) => (
        <AptBlock
          key={apt.id}
          apt={apt}
          place={place.get(apt.id)}
          narrow={!!column.name}
          onDetail={onDetail}
          onUpdate={onUpdate}
        />
      ))}
      {agora && (
        <div
          className="pointer-events-none absolute inset-x-0 flex items-center"
          style={{ top: aptTop(agora) }}
        >
          <span className="-ml-1 size-2 rounded-full bg-destructive" />
          <span className="h-0.5 flex-1 bg-destructive/70" />
        </div>
      )}
    </div>
  );
}

// ── appointment block ──────────────────────────────────────
function AptBlock({
  apt,
  place = { left: "0%", width: "100%" },
  narrow,
  onDetail,
  onUpdate,
}: Readonly<{
  apt: Appointment;
  place?: { left: string; width: string };
  // coluna estreita: o status fica so na janela de detalhe
  narrow: boolean;
  onDetail: (apt: Appointment) => void;
  onUpdate: (apt: Appointment) => void;
}>) {
  const top = aptTop(apt.time);
  const height = aptHeight(apt.duration);
  const compact = height < 56;

  return (
    <div
      role="button"
      tabIndex={0}
      draggable
      onDragStart={(e) => {
        e.dataTransfer.setData("aptId", apt.id);
        e.dataTransfer.effectAllowed = "move";
        e.stopPropagation();
      }}
      style={{
        position: "absolute",
        top,
        left: `calc(${place.left} + 6px)`,
        width: `calc(${place.width} - 12px)`,
        height,
      }}
      className={cn(
        "overflow-hidden rounded-lg hover:brightness-[0.97] cursor-grab active:cursor-grabbing",
        statusStyles[apt.status],
      )}
      onClick={() => onDetail(apt)}
    >
      <div className={cn("flex h-full items-start justify-between gap-2 py-2", narrow ? "px-3" : "px-4")}>
        <div className={cn("flex min-w-0", narrow && height > 80 ? "flex-col" : "items-center gap-3")}>
          <span className={cn("shrink-0 font-serif font-semibold", compact ? "text-sm" : "text-lg")}>
            {apt.time}
          </span>
          <div className="min-w-0 max-w-full">
            <p className={cn("font-semibold truncate", apt.status === "cancelado" && "line-through", compact ? "text-xs" : "text-sm")}>
              {apt.client_name}
            </p>
            {!compact && (
              <p className="truncate text-sm opacity-85">
                {apt.service_name}, {apt.duration} min
              </p>
            )}
          </div>
        </div>
        <div
          className={cn(
            "hidden shrink-0 items-center gap-2",
            !narrow && place.width === "100%" && "sm:flex",
            compact ? "flex-row" : "flex-col items-end",
          )}
        >
          <select
            value={apt.status}
            onClick={(e) => e.stopPropagation()}
            onChange={async (e) => {
              e.stopPropagation();
              try {
                const updated = await appointmentsApi.setStatus(
                  apt.id,
                  e.target.value as Appointment["status"],
                );
                onUpdate(updated);
                toast.success("Status atualizado!");
              } catch {
                toast.error("Erro ao atualizar status");
              }
            }}
            className={"rounded-md border-0 bg-card/70 px-2 py-1 text-xs font-medium text-foreground cursor-pointer"}
          >
            {(["confirmado", "aguardando", "concluido", "cancelado"] as const).map((s) => (
              <option key={s} value={s}>
                {statusLabels[s]}
              </option>
            ))}
          </select>
        </div>
      </div>
    </div>
  );
}

const waStatusText: Record<NonNullable<Appointment["wa_status"]>, string> = {
  enviado: "Mensagem de WhatsApp enviada",
  falhou: "A mensagem de WhatsApp não foi enviada. Avise a cliente por outro meio.",
  nao_conectado: "WhatsApp não conectado: a cliente não recebeu mensagem.",
  telefone_invalido: "Telefone da cliente incompleto: ela não recebeu mensagem.",
};

// ── apt detail modal ───────────────────────────────────────
function AptDetailModal({
  apt,
  showProfessional,
  onClose,
  onUpdate,
  onEdit,
  onDelete,
}: Readonly<{
  apt: Appointment;
  showProfessional: boolean;
  onClose: () => void;
  onUpdate: (apt: Appointment) => void;
  onEdit: () => void;
  onDelete: () => void;
}>) {
  const [confirming, setConfirming] = useState(false);
  const [deleting, setDeleting] = useState(false);

  async function handleDelete() {
    if (!confirming) {
      setConfirming(true);
      return;
    }
    setDeleting(true);
    try {
      await appointmentsApi.delete(apt.id);
      toast.success("Agendamento excluído.");
      onDelete();
    } catch {
      toast.error("Erro ao excluir agendamento");
      setDeleting(false);
      setConfirming(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-capa/60 p-0 md:items-center md:p-4">
      <div className="w-full max-w-md animate-float-in rounded-t-3xl bg-card p-6 shadow-2xl md:rounded-3xl md:p-8">
        {/* Header */}
        <div className="mb-5 flex items-start justify-between">
          <div className="flex items-center gap-3">
            <div className="flex size-11 items-center justify-center rounded-full bg-brand-100 font-serif font-semibold text-brand-700 text-base">
              {apt.clientInitials}
            </div>
            <div>
              <h2 className="font-serif text-xl font-semibold">{apt.client_name}</h2>
              {apt.client_phone && (
                <p className="flex items-center gap-1 text-sm text-brand-900/70">
                  <Phone className="size-3" /> {apt.client_phone}
                </p>
              )}
            </div>
          </div>
          <button onClick={onClose} className="rounded-xl p-2 hover:bg-brand-100">
            <X className="size-4" />
          </button>
        </div>

        {/* Info */}
        <div className="space-y-3 rounded-2xl bg-brand-50 p-4">
          <div className="flex items-center gap-3 text-sm">
            <Calendar className="size-4 text-brand-700 shrink-0" />
            <span className="text-brand-900/70">{formatDate(apt.date)}</span>
          </div>
          <div className="flex items-center gap-3 text-sm">
            <Clock className="size-4 text-brand-700 shrink-0" />
            <span className="text-brand-900/70">
              {apt.time} • {apt.duration} min
            </span>
          </div>
          <div className="flex items-center gap-3 text-sm">
            <User className="size-4 text-brand-700 shrink-0" />
            <span className="text-brand-900/70">
              {apt.service_name}
              {showProfessional && apt.professional_name && `, com ${apt.professional_name}`}
            </span>
          </div>
          {apt.notes && (
            <p className="border-t border-border pt-3 text-xs text-brand-900/70">{apt.notes}</p>
          )}
          {apt.wa_status && (
            <p
              className={cn(
                "border-t border-border pt-3 text-xs",
                apt.wa_status === "enviado" ? "text-brand-900/70" : "font-semibold text-amber-700",
              )}
            >
              {waStatusText[apt.wa_status]}
            </p>
          )}
        </div>

        {/* Status */}
        <div className="mt-4">
          <p className="mb-2 text-sm font-medium text-brand-900/70">
            Status
          </p>
          <div className="grid grid-cols-2 gap-2">
            {(["confirmado", "aguardando", "concluido", "cancelado"] as const).map((s) => (
              <button
                key={s}
                onClick={async () => {
                  try {
                    const updated = await appointmentsApi.setStatus(apt.id, s);
                    onUpdate(updated);
                    toast.success("Status atualizado!");
                  } catch (err) {
                    toast.error(err instanceof Error ? err.message : "Erro ao atualizar status");
                  }
                }}
                className={cn(
                  "rounded-xl py-2.5 text-sm font-medium transition-colors",
                  apt.status === s
                    ? statusStyles[s] + " outline-2 outline-brand-600"
                    : "bg-brand-50 text-brand-900/70 hover:bg-brand-100",
                )}
              >
                {statusLabels[s]}
              </button>
            ))}
          </div>
        </div>

        {/* Actions */}
        <div className="mt-4 flex gap-2">
          <button
            onClick={onEdit}
            className="flex flex-1 items-center justify-center gap-2 rounded-xl border border-border py-2.5 text-sm font-semibold hover:bg-brand-50 transition-colors"
          >
            <Pencil className="size-4" /> Editar
          </button>
          <button
            onClick={handleDelete}
            disabled={deleting}
            className={cn(
              "flex flex-1 items-center justify-center gap-2 rounded-xl py-2.5 text-sm font-semibold transition-colors",
              confirming
                ? "bg-rose-500 text-white hover:bg-rose-600"
                : "border border-border hover:bg-rose-50 hover:text-rose-600 hover:border-rose-200",
            )}
          >
            {deleting ? <Loader2 className="size-4 animate-spin" /> : <Trash2 className="size-4" />}
            {confirming ? "Confirmar exclusão" : "Excluir"}
          </button>
        </div>
        {confirming && !deleting && (
          <button
            onClick={() => setConfirming(false)}
            className="mt-2 w-full text-center text-xs text-brand-900/70 hover:text-brand-900/70"
          >
            cancelar
          </button>
        )}
      </div>
    </div>
  );
}

// ── appointment modal (criar + editar) ─────────────────────
function AppointmentModal({
  apt,
  onClose,
  onSave,
  defaultDate,
  defaultTime,
  professionals,
  defaultProfessional,
}: Readonly<{
  apt?: Appointment;
  onClose: () => void;
  onSave: (apt: Appointment) => void;
  defaultDate: string;
  defaultTime?: string;
  // vazio quando a pessoa trabalha sozinha ou e a propria profissional
  professionals: TeamMember[];
  defaultProfessional?: string;
}>) {
  const isEdit = !!apt;

  const [professionalId, setProfessionalId] = useState(
    apt?.professional_id ?? defaultProfessional ?? professionals[0]?.id ?? "",
  );
  const [clientId, setClientId] = useState(apt?.client_id ?? "");
  const [selectedServiceIds, setSelectedServiceIds] = useState<string[]>(
    apt?.services?.map((s) => s.id) ?? [],
  );
  const [date, setDate] = useState(apt?.date ?? defaultDate);
  const [time, setTime] = useState(apt?.time ?? defaultTime ?? "");
  const [notes, setNotes] = useState(apt?.notes ?? "");
  const [loading, setLoading] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [clients, setClients] = useState<Client[]>([]);
  const [services, setServices] = useState<Service[]>([]);
  // preferencia "mostrar valores na agenda"; na duvida mostra
  const [showValues, setShowValues] = useState(true);

  useEffect(() => {
    settingsApi
      .get()
      .then((s) => setShowValues(s.pref_show_values))
      .catch(() => {});
    clientsApi
      .list()
      .then(setClients)
      .catch(() => toast.error("Erro ao carregar clientes"));
    servicesApi
      .list()
      .then(setServices)
      .catch(() => toast.error("Erro ao carregar serviços"));
  }, []);

  function toggleService(id: string) {
    setSelectedServiceIds((prev) =>
      prev.includes(id) ? prev.filter((s) => s !== id) : [...prev, id],
    );
  }

  const selectedServices = services.filter((s) => selectedServiceIds.includes(s.id));
  const totalDuration = selectedServices.reduce((sum, s) => sum + s.duration, 0);
  const totalPrice = selectedServices.reduce((sum, s) => sum + Number(s.price), 0);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const errs: Record<string, string> = {};
    if (!clientId) errs.client = "Selecione uma cliente";
    if (selectedServiceIds.length === 0) errs.service = "Selecione ao menos um serviço";
    if (!date) errs.date = "Informe a data";
    if (!time) errs.time = "Informe o horário";
    setErrors(errs);
    if (Object.keys(errs).length) return;
    setLoading(true);
    try {
      let result: Appointment;
      if (isEdit) {
        result = await appointmentsApi.update(apt.id, {
          client_id: clientId,
          service_ids: selectedServiceIds,
          date,
          time,
          notes,
          ...(professionals.length > 0 ? { professional_id: professionalId } : {}),
        });
      } else {
        result = await appointmentsApi.create({
          client_id: clientId,
          service_ids: selectedServiceIds,
          date,
          time,
          notes,
          ...(professionals.length > 0 ? { professional_id: professionalId } : {}),
        });
      }
      onSave(result);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Erro ao salvar agendamento");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-capa/60 p-0 md:items-center md:p-4">
      <div className="w-full max-w-lg animate-float-in rounded-t-3xl bg-card p-6 shadow-2xl md:rounded-3xl md:p-8 max-h-[90vh] overflow-y-auto">
        <div className="mb-6 flex items-start justify-between">
          <div>
            <h2 className="font-serif text-2xl font-semibold">
              {isEdit ? "Editar agendamento" : "Novo agendamento"}
            </h2>
            <p className="mt-1 text-sm text-brand-900/70">Preencha os dados abaixo.</p>
          </div>
          <button onClick={onClose} className="rounded-xl p-2 hover:bg-brand-100">
            <X className="size-4" />
          </button>
        </div>
        <form onSubmit={submit} className="space-y-4">
          <Field label="Cliente" error={errors.client}>
            <select
              value={clientId}
              onChange={(e) => setClientId(e.target.value)}
              className="h-11 w-full rounded-xl border border-border bg-card px-3 text-sm focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-500/20"
            >
              <option value="">Selecione uma cliente</option>
              {clients.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </Field>

          {professionals.length > 0 && (
            <Field label="Profissional">
              <select
                value={professionalId}
                onChange={(e) => setProfessionalId(e.target.value)}
                className="h-11 w-full rounded-xl border border-border bg-card px-3 text-sm focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-500/20"
              >
                {apt && !professionals.some((p) => p.id === apt.professional_id) && (
                  <option value={apt.professional_id}>{apt.professional_name ?? "Sem profissional"}</option>
                )}
                {professionals.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </Field>
          )}

          <Field label="Procedimentos" error={errors.service}>
            <div className="rounded-xl border border-border bg-card divide-y divide-border max-h-48 overflow-y-auto">
              {services.length === 0 ? (
                <p className="p-3 text-sm text-brand-900/70">Nenhum serviço cadastrado</p>
              ) : (
                services.map((s) => {
                  const checked = selectedServiceIds.includes(s.id);
                  return (
                    <label
                      key={s.id}
                      htmlFor={`service-${s.id}`}
                      className={cn(
                        "flex items-center gap-3 px-4 py-3 cursor-pointer transition-colors",
                        checked ? "bg-brand-50" : "hover:bg-brand-50/50",
                      )}
                    >
                      <input
                        id={`service-${s.id}`}
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleService(s.id)}
                        className="size-4 accent-brand-500 rounded"
                      />
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-medium truncate">{s.name}</p>
                        <p className="text-xs text-brand-900/70">
                          {s.duration} min
                          {showValues &&
                            ` • R$ ${Number(s.price).toLocaleString("pt-BR", { minimumFractionDigits: 2 })}`}
                        </p>
                      </div>
                    </label>
                  );
                })
              )}
            </div>
            {selectedServices.length > 0 && (
              <div className="mt-2 flex items-center justify-between rounded-lg bg-brand-100 px-3 py-2 text-xs font-semibold text-brand-700">
                <span>
                  {selectedServices.length} procedimento{selectedServices.length > 1 ? "s" : ""}
                </span>
                <span>
                  {totalDuration} min
                  {showValues &&
                    ` • R$ ${totalPrice.toLocaleString("pt-BR", { minimumFractionDigits: 2 })}`}
                </span>
              </div>
            )}
          </Field>

          <div className="grid grid-cols-2 gap-3">
            <Field label="Data" error={errors.date}>
              <input
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="h-11 w-full rounded-xl border border-border bg-card px-3 text-sm focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-500/20"
              />
            </Field>
            <Field label="Horário" error={errors.time}>
              <input
                type="time"
                value={time}
                onChange={(e) => setTime(e.target.value)}
                className="h-11 w-full rounded-xl border border-border bg-card px-3 text-sm focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-500/20"
              />
            </Field>
          </div>

          <Field label="Observações">
            <textarea
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              rows={2}
              placeholder="Ex: preferências, alergias, indicação..."
              className="w-full rounded-xl border border-border bg-card p-3 text-sm focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-500/20"
            />
          </Field>

          <div className="flex gap-3 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="h-11 flex-1 rounded-xl border border-border bg-card text-sm font-semibold hover:bg-brand-100"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={loading}
              className="flex h-11 flex-1 items-center justify-center gap-2 rounded-xl bg-action text-sm font-semibold text-white hover:bg-action-hover disabled:opacity-70"
            >
              {loading && <Loader2 className="size-4 animate-spin" />}
              {loading ? "Salvando..." : isEdit ? "Salvar alterações" : "Salvar"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

// ── field ──────────────────────────────────────────────────
function Field({
  label,
  error,
  children,
}: Readonly<{ label: string; error?: string; children: React.ReactNode }>) {
  return (
    <div>
      <label className="mb-1.5 block text-sm font-medium text-brand-900/70">
        {label}
      </label>
      {children}
      {error && <p className="mt-1 text-xs font-medium text-destructive">{error}</p>}
    </div>
  );
}
