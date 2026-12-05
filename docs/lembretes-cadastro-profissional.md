# Lembretes de cadastro profissional

O processo considera profissionais com cadastro incompleto em contas pendentes ou ativas e com aceite dos Termos de Uso registrado. Sem registro de aceite, nenhum lembrete é enviado por WhatsApp ou e-mail. Os marcos são de 1, 3 e 7 dias após a criação da conta. Para contas antigas, é considerado somente o marco mais recente, sem gerar os anteriores. A situação e as preferências são verificadas novamente antes do envio. Cada usuário e marco possui um registro único. O aceite dos termos, por si só, não comprova autorização específica para WhatsApp.

O WhatsApp exige telefone verificado e autorização específica registrada. O e-mail também exige autorização registrada. Sem escolha ou após recusa, o canal não é usado; configurações antigas de exceção não autorizam novos envios. Se a resposta do WhatsApp for incerta, o sistema não envia automaticamente por outro canal para evitar duplicação. O registro SENT significa aceito pelo provedor; não confirma entrega ao destinatário. Registros PROCESSING ou FAILED não são reenviados automaticamente.

As mensagens não incluem nome, endereço, detalhes de identidade, documentos ou tokens. O e-mail aponta para `/entrar`. O modelo de WhatsApp é pré-aprovado na Meta, em português, sem parâmetros dinâmicos; o link deve ser fixo no texto ou no botão cadastrado no modelo. Staging e produção devem usar modelos com seus respectivos endereços.

Exemplo para produção:

> Olá! Você pode continuar seu cadastro profissional na Soravi quando quiser. Acesse https://www.soravi.com.br/entrar para ver os próximos passos.

## Configuração de teste

A migração do banco deve ser aplicada antes de ativar a função. O envio vem desligado por padrão. Em staging, configure `REGISTRATION_REMINDERS_ENABLED=true`, mantenha `REGISTRATION_REMINDERS_ALLOW_ALL=false` e preencha somente os destinatários autorizados de teste em `REGISTRATION_REMINDERS_TEST_EMAILS` e `REGISTRATION_REMINDERS_TEST_PHONES` (separados por vírgula; telefones no formato E.164). O e-mail usa `RESEND_API_KEY`, `PASSWORD_RESET_EMAIL_FROM` e `FRONTEND_PUBLIC_URL` HTTPS existentes. Para WhatsApp, configure `META_WHATSAPP_REGISTRATION_REMINDER_TEMPLATE_NAME` com o modelo aprovado, além das credenciais existentes de notificações Meta. Os valores devem ser configurados no serviço, sem incluí-los em arquivos versionados.

O processo consulta até 100 contas por ciclo e tenta até 10 registros a cada cinco minutos por instância. A lista de teste deve conter uma conta profissional de teste com o marco já atingido; o WhatsApp também exige telefone verificado e preferência habilitada. Confira recebimento, interrupção após conclusão, recusa de canais e ausência de duplicação. Teste também a alternativa por e-mail e o caso de resultado incerto do WhatsApp.

Em produção, mantenha a função desligada até validar staging, a configuração do provedor e o público. `REGISTRATION_REMINDERS_ALLOW_ALL=true` remove a limitação por lista de teste; não habilitar antes da decisão de iniciar os envios para as contas elegíveis. O recurso é independente do piloto de notificações de oportunidades e propostas.

Contas antigas seguem as mesmas escolhas de comunicação. Registros históricos de exceção são preservados, mas a exceção não autoriza novos envios.
