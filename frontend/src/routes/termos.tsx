import { createFileRoute } from "@tanstack/react-router";
import { LegalPage } from "@/components/LegalPage";
import { CONTACT, plans, TRIAL_DAYS } from "@/lib/plans";

export const Route = createFileRoute("/termos")({ component: TermsPage });

const precos = plans.map((p) => `${p.name}, R$ ${p.price} por mês, ${p.people}`).join("; ");

// nome e CPF/CNPJ de quem vende. Vem do build (segredo SELLER do GitHub) porque o repositorio e publico
const vendedor = import.meta.env.VITE_SELLER as string | undefined;

const sections: [string, string[]][] = [
  [
    "O que é o MyStudioFlow",
    [
      ...(vendedor ? [`O MyStudioFlow é oferecido por ${vendedor}. Contato: ${CONTACT}.`] : []),
      "É um sistema online pra estúdios de beleza organizarem agenda, clientes, serviços e equipe, com envio de confirmações e lembretes pelo WhatsApp.",
      "Ao criar uma conta, você confirma que tem mais de 18 anos e que pode responder pelo estúdio cadastrado.",
    ],
  ],
  [
    "Sua conta e a da equipe",
    [
      "Cada pessoa deve usar o próprio acesso e guardar a senha. Quem cria o estúdio decide quem faz parte da equipe e responde pelo que é feito nos acessos que criou.",
    ],
  ],
  [
    "Teste grátis, planos e pagamento",
    [
      `O teste dura ${TRIAL_DAYS} dias a partir da criação da senha e não pede cartão. Se você não assinar, o acesso é pausado no fim do teste e nada é cobrado.`,
      `Os planos são: ${precos}. A cobrança é mensal, feita pelo Asaas, por Pix, boleto ou cartão.`,
      "Se uma cobrança vencer, o acesso continua por 3 dias e depois é pausado até o pagamento. Mudanças de preço são avisadas por e-mail com pelo menos 30 dias de antecedência.",
    ],
  ],
  [
    "Cancelamento e reembolso",
    [
      "Você pode cancelar quando quiser, em Configurações, sem multa. O acesso continua até o fim do período já pago.",
      `Nos 7 dias seguintes à primeira contratação, você pode desistir e receber de volta o valor pago. É só escrever pra ${CONTACT}.`,
    ],
  ],
  [
    "WhatsApp",
    [
      "O envio de mensagens usa uma conexão por QR code, parecida com o WhatsApp Web. Ela não é um serviço oficial do WhatsApp, nem é mantida ou aprovada por ele.",
      "Por isso, o funcionamento pode ser interrompido por mudanças do WhatsApp, e existe o risco de o número conectado ser limitado ou bloqueado por ele. Conecte um número só se aceitar esse risco. O resto do sistema funciona sem o WhatsApp conectado.",
      "Use as mensagens só com clientes que aceitaram receber contato do estúdio. Não é permitido usar o sistema pra propaganda em massa.",
    ],
  ],
  [
    "Os dados são seus",
    [
      "As informações de clientes e atendimentos que você cadastra pertencem ao seu estúdio. A gente usa esses dados só pra fazer o sistema funcionar, como explica a política de privacidade.",
    ],
  ],
  [
    "Disponibilidade e responsabilidade",
    [
      "A gente trabalha pra manter o sistema no ar e com cópias de segurança, mas podem acontecer paradas por manutenção ou falha de terceiros. Esses termos não afastam os direitos que a lei garante ao consumidor.",
      "Contas usadas pra fraude, pra prejudicar outras pessoas ou pra tentar burlar a segurança podem ser suspensas.",
    ],
  ],
  [
    "Mudanças e contato",
    [
      `Se estes termos mudarem de forma importante, você recebe um aviso por e-mail antes. Dúvidas: ${CONTACT}. Vale a lei brasileira.`,
    ],
  ],
];

function TermsPage() {
  return <LegalPage title="Termos de uso" updated="18 de dezembro de 2026" sections={sections} />;
}
