import nodemailer from "nodemailer";

function getTransporter() {
  const port = Number(process.env.MAIL_PORT || 587);
  return nodemailer.createTransport({
    host: process.env.MAIL_HOST || "smtp.gmail.com",
    port,
    secure: port === 465,
    auth: {
      user: process.env.MAIL_USER,
      pass: process.env.MAIL_PASS,
    },
  });
}

// endereco que aparece pra quem recebe. Sem MAIL_FROM, vale a conta que envia
function from(): string {
  return `"MyStudioFlow" <${process.env.MAIL_FROM || process.env.MAIL_USER}>`;
}

function appUrl(): string {
  return process.env.APP_URL || "https://mystudioflow.com.br";
}

export function inviteUrl(token: string): string {
  return `${appUrl()}/reset-password?token=${token}&convite=1`;
}

// nome e estudio sao texto livre: sem isso daria pra colocar HTML no e-mail
function esc(text: string): string {
  return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

export async function sendInviteEmail(to: string, name: string, studio: string, token: string) {
  await getTransporter().sendMail({
    from: from(),
    to,
    subject: "Seu acesso ao MyStudioFlow",
    html: `
      <div style="font-family: sans-serif; max-width: 480px; margin: 0 auto; padding: 32px 24px; background: #fdfaf9; border-radius: 12px;">
        <h1 style="font-size: 24px; color: #4a3733; margin-bottom: 8px;">Oi, ${esc(name)}!</h1>
        <p style="color: #75504a; font-size: 15px; margin-bottom: 24px;">
          <strong>${esc(studio)}</strong> criou um acesso pra você no MyStudioFlow. Escolha sua senha pra entrar.
        </p>
        <a href="${inviteUrl(token)}" style="display: inline-block; background: #8d635c; color: white; text-decoration: none; padding: 12px 24px; border-radius: 8px; font-weight: 600; font-size: 15px;">
          Criar minha senha
        </a>
        <p style="color: #8d635c; font-size: 13px; margin-top: 24px;">O link vale por <strong>7 dias</strong>.</p>
      </div>
    `,
  });
}

export async function sendPasswordResetEmail(to: string, name: string, token: string) {
  const resetUrl = `${appUrl()}/reset-password?token=${token}`;

  const transporter = getTransporter();

  await transporter.sendMail({
    from: from(),
    to,
    subject: "Redefinição de senha — MyStudioFlow",
    html: `
      <div style="font-family: sans-serif; max-width: 480px; margin: 0 auto; padding: 32px 24px; background: #fdfaf9; border-radius: 16px;">
        <h1 style="font-size: 24px; color: #4a3733; margin-bottom: 8px;">Redefinir sua senha</h1>
        <p style="color: #75504a; font-size: 15px; margin-bottom: 24px;">
          Olá, <strong>${esc(name)}</strong>! Recebemos uma solicitação para redefinir a senha da sua conta no MyStudioFlow.
        </p>
        <a href="${resetUrl}" style="display: inline-block; background: #8d635c; color: white; text-decoration: none; padding: 12px 24px; border-radius: 10px; font-weight: 600; font-size: 15px;">
          Redefinir senha
        </a>
        <p style="color: #8d635c; font-size: 13px; margin-top: 24px;">
          Este link expira em <strong>1 hora</strong>. Se você não solicitou a redefinição, ignore este e-mail.
        </p>
      </div>
    `,
  });
}

async function sendSimple(to: string, subject: string, title: string, text: string, button: [string, string], foot: string) {
  await getTransporter().sendMail({
    from: from(),
    to,
    subject,
    html: `
      <div style="font-family: sans-serif; max-width: 480px; margin: 0 auto; padding: 32px 24px; background: #fdfaf9; border-radius: 12px;">
        <h1 style="font-size: 24px; color: #4a3733; margin-bottom: 8px;">${esc(title)}</h1>
        <p style="color: #75504a; font-size: 15px; margin-bottom: 24px;">${esc(text)}</p>
        <a href="${button[1]}" style="display: inline-block; background: #8d635c; color: white; text-decoration: none; padding: 12px 24px; border-radius: 8px; font-weight: 600; font-size: 15px;">
          ${esc(button[0])}
        </a>
        <p style="color: #8d635c; font-size: 13px; margin-top: 24px;">${esc(foot)}</p>
      </div>
    `,
  });
}

export async function sendSignupEmail(to: string, name: string, token: string) {
  await sendSimple(
    to,
    "Crie sua senha no MyStudioFlow",
    `Oi, ${name}!`,
    "Falta só criar sua senha. Os 14 dias grátis começam a contar quando você entrar.",
    ["Criar minha senha", inviteUrl(token)],
    "O link vale por 24 horas. Se não foi você que pediu, é só ignorar este e-mail.",
  );
}

export async function sendAlreadyRegisteredEmail(to: string, name: string) {
  await sendSimple(
    to,
    "Você já tem conta no MyStudioFlow",
    `Oi, ${name}!`,
    "Alguém tentou criar uma conta com este e-mail, mas você já tem uma. É só entrar, ou redefinir a senha se não lembrar dela.",
    ["Entrar", `${appUrl()}/entrar`],
    "Se não foi você que pediu, é só ignorar este e-mail.",
  );
}
