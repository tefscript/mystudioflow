// Cria um studio novo (usuária + configurações) pelo terminal.
// Não existe cadastro aberto no site de propósito: as contas são criadas por aqui.
// Precisa rodar onde o banco é acessível (na EC2, dentro da VPC).
//
// npm run create-studio -- --email ana@studio.com --nome "Ana" --studio "Studio Ana" --senha "senha123"
import "dotenv/config";
import { parseArgs } from "node:util";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

const studioSchema = z.object({
  email: z.string().email("E-mail inválido"),
  nome: z.string().min(1, "Nome obrigatório"),
  studio: z.string().min(1, "Nome do studio obrigatório"),
  senha: z.string().min(6, "Senha precisa ter no mínimo 6 caracteres"),
});

async function main() {
  const { values } = parseArgs({
    options: {
      email: { type: "string" },
      nome: { type: "string" },
      studio: { type: "string" },
      senha: { type: "string" },
    },
  });

  const parse = studioSchema.safeParse(values);
  if (!parse.success) {
    console.error(`Erro: ${parse.error.errors[0].message}`);
    console.error('Uso: npm run create-studio -- --email ana@studio.com --nome "Ana" --studio "Studio Ana" --senha "senha123"');
    process.exitCode = 1;
    return;
  }

  const email = parse.data.email.toLowerCase();
  const { nome, studio, senha } = parse.data;

  const existente = await prisma.user.findUnique({ where: { email } });
  if (existente) {
    console.error(`Erro: já existe uma conta com o e-mail ${email}`);
    process.exitCode = 1;
    return;
  }

  const hash = await bcrypt.hash(senha, 10);

  // usuária e configurações nascem juntas: se uma falhar, nenhuma fica no banco
  const user = await prisma.$transaction(async (tx) => {
    const novo = await tx.user.create({
      data: { name: nome, email, password: hash, studioName: studio },
    });
    await tx.settings.create({ data: { userId: novo.id } });
    return novo;
  });

  console.log(`Studio "${studio}" criado. Login: ${user.email}`);
}

async function run() {
  try {
    await main();
  } catch (error) {
    console.error(error);
    process.exitCode = 1;
  } finally {
    await prisma.$disconnect();
  }
}

void run();
