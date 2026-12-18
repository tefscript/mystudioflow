import express from "express";
import cors from "cors";

import authRoutes from "./routes/auth";
import clientRoutes from "./routes/clients";
import serviceRoutes from "./routes/services";
import appointmentRoutes from "./routes/appointments";
import dashboardRoutes from "./routes/dashboard";
import settingsRoutes from "./routes/settings";
import profileRoutes from "./routes/profile";
import whatsappRoutes from "./routes/whatsapp";
import teamRoutes from "./routes/team";
import subscriptionRoutes from "./routes/subscription";
import notificationRoutes from "./routes/notifications";
import prisma from "./lib/prisma";

const app = express();
app.disable('x-powered-by');
// a API so recebe do Nginx, que repassa o X-Forwarded-For do Cloudflare sem acrescentar nada.
// Com 1, vale o ultimo IP da lista, que e o que o Cloudflare viu. Com 2 daria pra forjar o IP
app.set("trust proxy", 1);

const allowedOrigins = (process.env.FRONTEND_URL || "http://localhost:5173")
  .split(",")
  .map((o) => o.trim());

app.use(cors({
  origin: allowedOrigins,
  methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
}));
app.use(express.json());

app.use("/api/auth", authRoutes);
app.use("/api/clients", clientRoutes);
app.use("/api/services", serviceRoutes);
app.use("/api/appointments", appointmentRoutes);
app.use("/api/dashboard", dashboardRoutes);
app.use("/api/settings", settingsRoutes);
app.use("/api/profile", profileRoutes);
app.use("/api/whatsapp", whatsappRoutes);
app.use("/api/team", teamRoutes);
app.use("/api/subscription", subscriptionRoutes);
app.use("/api/notifications", notificationRoutes);

app.get("/api/health", async (_req, res) => {
  try {
    await prisma.$queryRaw`SELECT 1`;
    res.json({ status: "ok", db: "ok", timestamp: new Date().toISOString() });
  } catch (err: any) {
    res.status(503).json({ status: "error", db: "unreachable", error: err.message, timestamp: new Date().toISOString() });
  }
});

app.use((_req, res) => {
  res.status(404).json({ error: "Rota não encontrada" });
});

export default app;
