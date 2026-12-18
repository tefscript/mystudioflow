import nodemailer from "nodemailer";

function getTransporter() {
  return nodemailer.createTransport({
    host: "smtp.gmail.com",
    port: 587,
    secure: false,
    auth: {
      user: process.env.MAIL_USER,
      pass: process.env.MAIL_PASS,
    },
  });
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
    from: `"StudioFlow" <${process.env.MAIL_USER}>`,
    to,
    subject: "Seu acesso ao StudioFlow",
    html: `
      <div style="font-family: sans-serif; max-width: 480px; margin: 0 auto; padding: 32px 24px; background: #fdfaf9; border-radius: 12px;">
        <h1 style="font-size: 24px; color: #4a3733; margin-bottom: 8px;">Oi, ${esc(name)}!</h1>
        <p style="color: #75504a; font-size: 15px; margin-bottom: 24px;">
          <strong>${esc(studio)}</strong> criou um acesso pra você no StudioFlow. Escolha sua senha pra entrar.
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
    from: `"StudioFlow" <${process.env.MAIL_USER}>`,
    to,
    subject: "Redefinição de senha — StudioFlow",
    html: `
      <div style="font-family: sans-serif; max-width: 480px; margin: 0 auto; padding: 32px 24px; background: #fdfaf9; border-radius: 16px;">
        <h1 style="font-size: 24px; color: #4a3733; margin-bottom: 8px;">Redefinir sua senha</h1>
        <p style="color: #75504a; font-size: 15px; margin-bottom: 24px;">
          Olá, <strong>${esc(name)}</strong>! Recebemos uma solicitação para redefinir a senha da sua conta no StudioFlow.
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
