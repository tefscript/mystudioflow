import { createFileRoute } from "@tanstack/react-router";
import { LegalPage } from "@/components/LegalPage";
import { CONTACT } from "@/lib/plans";

export const Route = createFileRoute("/privacidade")({ component: PrivacyPage });

const sections: [string, string[]][] = [
  [
    "Que dados ficam aqui",
    [
      "De quem usa o sistema: nome, e-mail, nome do estúdio, função na equipe e a senha, guardada de um jeito que nem a gente consegue ler.",
      "Das clientes do estúdio: nome, telefone, e-mail e observações que o estúdio escrever, além do histórico de atendimentos e valores.",
      "O CPF ou CNPJ informado na assinatura vai direto pro Asaas e não fica guardado no nosso banco de dados. Os dados do cartão são digitados na página do Asaas e não passam pela gente.",
    ],
  ],
  [
    "Pra que servem",
    [
      "Pra fazer o sistema funcionar: montar a agenda, enviar confirmações e lembretes, calcular faturamento, cobrar a assinatura e dar suporte. Não vendemos dados nem usamos pra propaganda de terceiros.",
      "Sobre as clientes do estúdio, quem decide é o estúdio (o controlador, na linguagem da LGPD). O MyStudioFlow trata esses dados em nome dele, como operador.",
    ],
  ],
  [
    "Com quem são compartilhados",
    [
      "Só com serviços necessários pro sistema funcionar: hospedagem na Amazon Web Services, proteção do site pela Cloudflare, monitoramento de erros pela New Relic, cobrança pelo Asaas, envio de e-mails e o próprio WhatsApp, quando o estúdio conecta um número.",
      "Parte desses serviços guarda dados em servidores fora do Brasil, principalmente nos Estados Unidos.",
    ],
  ],
  [
    "Por quanto tempo",
    [
      "Enquanto a conta existir. Com o acesso pausado, os dados continuam guardados pra você poder voltar. Se pedir a exclusão, a conta e os dados do estúdio são apagados, menos o que a lei obrigar a manter. Cópias de segurança podem levar mais alguns dias pra sumir.",
    ],
  ],
  [
    "Seus direitos",
    [
      `Você pode pedir pra ver, corrigir, levar ou apagar seus dados escrevendo pra ${CONTACT}.`,
      "Se você é cliente de um estúdio, fale primeiro com ele, que é quem cuida do seu cadastro. Se precisar, a gente ajuda.",
    ],
  ],
  [
    "Segurança e navegador",
    [
      "A conexão é criptografada, cada estúdio só enxerga os próprios dados e o banco tem cópia de segurança diária.",
      "O site guarda no seu navegador só o necessário pra manter você conectada e lembrar o que já foi visto. Não usamos cookies de propaganda.",
    ],
  ],
];

function PrivacyPage() {
  return <LegalPage title="Política de privacidade" updated="18 de dezembro de 2026" sections={sections} />;
}
