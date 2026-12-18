import { vi } from "vitest";

// Mock do Prisma — nenhum teste toca banco de dados real
vi.mock("../lib/prisma", () => {
  const prisma: any = {
    user: {
      findUnique: vi.fn(),
      findFirst: vi.fn(),
      findMany: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      count: vi.fn(),
    },
    subscription: {
      findUnique: vi.fn(),
      update: vi.fn(),
      updateMany: vi.fn(),
    },
    client: {
      findMany: vi.fn(),
      findFirst: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      delete: vi.fn(),
      count: vi.fn(),
    },
    service: {
      findMany: vi.fn(),
      findFirst: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
    },
    appointment: {
      updateMany: vi.fn(),
      findMany: vi.fn(),
      findFirst: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      delete: vi.fn(),
      count: vi.fn(),
    },
    appointmentService: {
      deleteMany: vi.fn(),
      createMany: vi.fn(),
      groupBy: vi.fn(),
    },
    settings: {
      findUnique: vi.fn(),
      findFirst: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      upsert: vi.fn(),
    },
    $queryRaw: vi.fn(),
    $executeRaw: vi.fn(),
    // transacao de mentira: com funcao, roda na hora usando o proprio mock
    $transaction: vi.fn((arg: any) => (typeof arg === "function" ? arg(prisma) : Promise.all(arg))),
  };
  return { default: prisma };
});

// versao da sessao sempre 0; quem testa sessao derrubada troca o retorno
vi.mock("../lib/session", () => ({ 
  getSession: vi.fn().mockResolvedValue({ tokenVersion: 0, role: "dona", ownerId: null, active: true }),
 }));

// Mock dos serviços externos — sem chamadas reais a WhatsApp ou e-mail
vi.mock("../services/whatsapp", () => ({
  sendWhatsAppConfirmation: vi.fn().mockResolvedValue(undefined),
  sendWhatsAppReschedule: vi.fn().mockResolvedValue(undefined),
  sendWhatsAppReminder: vi.fn().mockResolvedValue(undefined),
  sendWhatsAppMessage: vi.fn().mockResolvedValue(undefined),
  logWhatsAppError: vi.fn(),
}));

vi.mock("../services/email", () => ({
  sendPasswordResetEmail: vi.fn().mockResolvedValue(undefined),
  sendSignupEmail: vi.fn().mockResolvedValue(undefined),
  sendAlreadyRegisteredEmail: vi.fn().mockResolvedValue(undefined),
  sendInviteEmail: vi.fn().mockResolvedValue(undefined),
  inviteUrl: (token: string) => `https://exemplo.test/reset-password?token=${token}&convite=1`,
}));

// Mock do cron para não disparar jobs durante testes
vi.mock("../jobs/reminderJob", () => ({
  startReminderJob: vi.fn(),
}));

process.env.JWT_SECRET = "test-secret-key";
process.env.JWT_EXPIRES_IN = "7d";
