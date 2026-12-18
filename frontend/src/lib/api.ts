const BASE = import.meta.env.VITE_API_URL ?? "http://localhost:8000/api";

// ---------------------------------------------------------------------------
// Token management
// ---------------------------------------------------------------------------

export function getToken(): string | null {
  return sessionStorage.getItem("sf_token");
}

export function setToken(token: string) {
  sessionStorage.setItem("sf_token", token);
}

export function clearToken() {
  sessionStorage.removeItem("sf_token");
}

// ---------------------------------------------------------------------------
// HTTP helper
// ---------------------------------------------------------------------------

// avisa a tela que o acesso do estudio foi pausado
export const PAUSED_EVENT = "sf:pausado";

async function req<T>(
  method: string,
  path: string,
  body?: unknown,
  params?: Record<string, string>,
): Promise<T> {
  const url = new URL(BASE + path);
  if (params) {
    Object.entries(params).forEach(([k, v]) => {
      if (v) url.searchParams.set(k, v);
    });
  }

  const headers: Record<string, string> = {
    "Content-Type": "application/json",
  };
  const token = getToken();
  if (token) headers["Authorization"] = `Bearer ${token}`;

  //manda req pro back
  const res = await fetch(url.toString(), {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });

  // sessao vencida ou derrubada por troca de senha: volta pro login
  if (res.status === 401 && token && path !== "/auth/login") {
    clearToken();
    globalThis.location.assign("/entrar");
  }
  // teste ou assinatura venceu
  if (res.status === 402) globalThis.dispatchEvent(new Event(PAUSED_EVENT));

  const data = await res.json();
  if (!res.ok) throw new Error(data?.error ?? `HTTP ${res.status}`);
  return data as T;
}

// ---------------------------------------------------------------------------
// Types (mirrors mock-data + backend additions)
// ---------------------------------------------------------------------------

export type AppointmentStatus = "confirmado" | "aguardando" | "concluido" | "cancelado";

// resultado da ultima mensagem de WhatsApp do agendamento
export type WaStatus = "enviado" | "falhou" | "nao_conectado" | "telefone_invalido";

export interface User {
  id: string;
  name: string;
  email: string;
  studio_name: string;
  whatsapp?: string;
  role: Role;
  // teste ou assinatura do estudio venceu
  blocked: boolean;
  // so a dona recebe. null tambem quando o estudio usa sem assinatura
  subscription: Subscription | null;
}

export type PlanId = "solo" | "estudio";

export interface Subscription {
  plan: PlanId;
  status: "teste" | "aguardando" | "ativa" | "atrasada" | "cancelada";
  access_until: string;
  subscribed: boolean;
}

export type Role = "dona" | "profissional" | "recepcao";

export interface TeamMember {
  id: string;
  name: string;
  role: Role;
  active: boolean;
  // so a dona recebe estes dois
  email?: string;
  pending?: boolean;
}

export interface Invite {
  email_sent: boolean;
  invite_url: string;
}

export interface Client {
  id: string;
  name: string;
  phone: string;
  email?: string;
  notes?: string;
  visits: number;
  last_visit?: string;
}

export interface ClientHistoryItem {
  id: string;
  date: string;
  time: string;
  status: AppointmentStatus;
  notes?: string | null;
  service_name: string;
  // valores vem nulos pra recepcao
  total: number | null;
}

export interface Service {
  id: string;
  name: string;
  duration: number;
  price: number;
  category: string;
}

export interface AppointmentService {
  id: string;
  name: string;
  price: number;
  duration: number;
}

export interface Appointment {
  id: string;
  client_id: string;
  professional_id: string;
  professional_name: string | null;
  service_id: string;
  services: AppointmentService[];
  client_name: string;
  client_phone?: string;
  clientInitials: string;
  service_name: string;
  service_price: number | null;
  date: string;
  time: string;
  duration: number;
  status: AppointmentStatus;
  notes?: string;
  wa_status?: WaStatus | null;
}

export interface DashboardData {
  stats: {
    todayAppointments: number;
    upcoming: number;
    totalClients: number;
    estimatedRevenue: number | null;
    weekRevenue: number | null;
    newClients: number;
    retentionRate: number;
  };
  revenueWeek: { day: string; value: number }[] | null;
  popularServices: { name: string; count: number }[];
}

export interface Settings {
  notify_new: boolean;
  notify_cancel: boolean;
  notify_confirm: boolean;
  notify_daily_email: boolean;
  notify_weekly: boolean;
  wa_confirm_24h: boolean;
  wa_reminder_2h: boolean;
  wa_thanks: boolean;
  pref_dark_auto: boolean;
  pref_show_values: boolean;
  pref_block_lunch: boolean;
  pref_allow_sunday: boolean;
  evolution_instance?: string | null;
  wa_msg_confirmation?: string | null;
  wa_msg_reminder?: string | null;
  wa_msg_reschedule?: string | null;
}

// ---------------------------------------------------------------------------
// Auth API
// ---------------------------------------------------------------------------

export const authApi = {
  login: (email: string, password: string) =>
    req<{ token: string; user: User }>("POST", "/auth/login", { email, password }),

  signup: (data: { name: string; studio_name: string; email: string; plan: PlanId; terms: boolean }) =>
    req<{ message: string }>("POST", "/auth/signup", data),

  logout: () => req<{ message: string }>("POST", "/auth/logout"),

  me: () => req<User>("GET", "/auth/me"),

  forgotPassword: (email: string) =>
    req<{ message: string }>("POST", "/auth/forgot-password", { email }),

  resetPassword: (token: string, password: string) =>
    req<{ message: string }>("POST", "/auth/reset-password", { token, password }),
};

// ---------------------------------------------------------------------------
// Clients API
// ---------------------------------------------------------------------------

export const clientsApi = {
  list: (q?: string) => req<Client[]>("GET", "/clients", undefined, q ? { q } : undefined),

  get: (id: string) => req<Client>("GET", `/clients/${id}`),

  history: (id: string) => req<ClientHistoryItem[]>("GET", `/clients/${id}/appointments`),

  create: (data: Omit<Client, "id" | "visits" | "last_visit">) =>
    req<Client>("POST", "/clients", data),

  update: (id: string, data: Partial<Client>) => req<Client>("PUT", `/clients/${id}`, data),

  delete: (id: string) => req<{ message: string }>("DELETE", `/clients/${id}`),
};

// ---------------------------------------------------------------------------
// Services API
// ---------------------------------------------------------------------------

export const servicesApi = {
  list: () => req<Service[]>("GET", "/services"),

  get: (id: string) => req<Service>("GET", `/services/${id}`),

  create: (data: Omit<Service, "id">) => req<Service>("POST", "/services", data),

  update: (id: string, data: Partial<Service>) => req<Service>("PUT", `/services/${id}`, data),

  delete: (id: string) => req<{ message: string }>("DELETE", `/services/${id}`),
};

// ---------------------------------------------------------------------------
// Appointments API
// ---------------------------------------------------------------------------

export const appointmentsApi = {
  list: (filters?: { date?: string; status?: string; professional_id?: string }) =>
    req<Appointment[]>("GET", "/appointments", undefined, filters),

  get: (id: string) => req<Appointment>("GET", `/appointments/${id}`),

  create: (data: {
    client_id: string;
    service_ids: string[];
    date: string;
    time: string;
    notes?: string;
    professional_id?: string;
  }) => req<Appointment>("POST", "/appointments", data),

  update: (id: string, data: Partial<Appointment> & { service_ids?: string[] }) =>
    req<Appointment>("PUT", `/appointments/${id}`, data),

  setStatus: (id: string, status: AppointmentStatus) =>
    req<Appointment>("PATCH", `/appointments/${id}/status`, { status }),

  delete: (id: string) => req<{ message: string }>("DELETE", `/appointments/${id}`),
};

// ---------------------------------------------------------------------------
// Team API
// ---------------------------------------------------------------------------

export const teamApi = {
  list: () => req<TeamMember[]>("GET", "/team"),

  create: (data: { name: string; email: string; role: Role }) =>
    req<TeamMember & Invite>("POST", "/team", data),

  update: (id: string, data: { name?: string; role?: Role; active?: boolean }) =>
    req<TeamMember>("PUT", `/team/${id}`, data),

  invite: (id: string) => req<Invite>("POST", `/team/${id}/invite`),
};

// ---------------------------------------------------------------------------
// Subscription API
// ---------------------------------------------------------------------------

export const subscriptionApi = {
  checkout: (cpf_cnpj: string) =>
    req<{ invoice_url: string | null }>("POST", "/subscription/checkout", { cpf_cnpj }),
  invoice: () => req<{ invoice_url: string | null }>("GET", "/subscription/invoice"),
  changePlan: (plan: PlanId) => req<{ plan: PlanId }>("PUT", "/subscription/plan", { plan }),
  cancel: () => req<{ access_until: string }>("DELETE", "/subscription"),
};

// ---------------------------------------------------------------------------
// Dashboard API
// ---------------------------------------------------------------------------

export const dashboardApi = {
  get: () => req<DashboardData>("GET", "/dashboard"),
};

// ---------------------------------------------------------------------------
// Notifications API
// ---------------------------------------------------------------------------

export interface AppNotification {
  id: string;
  type: "confirmado" | "cancelado" | "falha_whatsapp";
  client_name: string;
  date: string;
  time: string;
  at: string;
}

export const notificationsApi = {
  list: () => req<AppNotification[]>("GET", "/notifications"),
};

// ---------------------------------------------------------------------------
// Settings API
// ---------------------------------------------------------------------------

export const settingsApi = {
  get: () => req<Settings>("GET", "/settings"),
  update: (data: Partial<Settings>) => req<Settings>("PUT", "/settings", data),
};

// ---------------------------------------------------------------------------
// Profile API
// ---------------------------------------------------------------------------

export const profileApi = {
  update: (data: Partial<User> & { password?: string; current_password?: string }) =>
    req<User & { token?: string }>("PUT", "/profile", data),
};

// ---------------------------------------------------------------------------
// WhatsApp API
// ---------------------------------------------------------------------------

export const whatsappApi = {
  connect: () => req<{ instanceName: string }>("POST", "/whatsapp/instance", {}),
  getQrCode: () => req<{ base64?: string; code?: string }>("GET", "/whatsapp/qrcode"),
  getStatus: () =>
    req<{ connected: boolean; configured: boolean; state?: string }>("GET", "/whatsapp/status"),
  deleteInstance: () => req<{ success: boolean }>("DELETE", "/whatsapp/instance"),
};
