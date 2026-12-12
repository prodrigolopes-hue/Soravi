export interface ProfessionalPendingFacts {
  status: string;
  emailVerified: boolean;
  phoneVerified: boolean;
  professionalProfile: {
    verificationStatus: string;
    isAvailable: boolean;
    categories: Array<{ isActive: boolean }> | null;
    identityVerification: { status: string; result: string } | null;
  };
}

export function professionalPendingActions(item: ProfessionalPendingFacts): { visibility: string; actions: string[] } {
  const profile = item.professionalProfile;
  const blockers: string[] = [];
  const actions: string[] = [];
  if (item.status !== "ACTIVE") {
    blockers.push(item.status === "PENDING" ? "Conta pendente" : item.status === "BLOCKED" ? "Conta bloqueada" : "Situação da conta precisa ser conferida");
    actions.push(item.status === "PENDING" ? "Confira as condições da conta antes de ativá-la." : "Confira a situação da conta no painel.");
  }
  if (profile.verificationStatus !== "APPROVED") {
    blockers.push("Perfil não aprovado");
    if (profile.verificationStatus === "PENDING") actions.push("Analise o perfil profissional enviado.");
    else if (profile.verificationStatus === "REJECTED") actions.push("Oriente o profissional a revisar o perfil recusado.");
    else if (profile.verificationStatus === "NOT_STARTED") actions.push("Após confirmar os contatos e vincular categoria ativa, peça ao profissional para enviar o perfil para análise.");
    else actions.push("Confira o estado de análise do perfil.");
  }
  if (!profile.isAvailable) { blockers.push("Profissional indisponível"); actions.push("Confira a disponibilidade informada pelo profissional."); }
  if (profile.categories === null) { blockers.push("Categorias não conferidas"); actions.push("Confira as categorias vinculadas ao perfil."); }
  else if (!profile.categories.some((category) => category.isActive)) { blockers.push("Sem categoria ativa"); actions.push("Confira o vínculo com uma categoria ativa."); }
  if (!item.emailVerified || !item.phoneVerified) {
    const contacts = [!item.emailVerified ? "e-mail" : null, !item.phoneVerified ? "telefone" : null].filter(Boolean).join(" e ");
    actions.push(`Oriente a confirmar ${contacts}.`);
  }
  const identity = profile.identityVerification;
  if (identity?.status === "UNDER_REVIEW") actions.push("Analise os documentos de identidade enviados.");
  else if (identity?.status === "AWAITING_EVIDENCE") actions.push("Confira na análise de identidade quais documentos faltam.");
  else if (!identity) actions.push("Oriente o profissional a iniciar a verificação de identidade.");
  else if (identity.status === "CLOSED" && identity.result !== "CONFIRMED") actions.push("Confira o resultado da análise de identidade.");
  return { visibility: blockers.length ? `Não elegível à listagem: ${blockers.join("; ")}.` : "Elegível à listagem nas categorias ativas.", actions };
}
