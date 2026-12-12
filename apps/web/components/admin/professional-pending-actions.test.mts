import assert from "node:assert/strict";
import test from "node:test";
import { professionalPendingActions, type ProfessionalPendingFacts } from "./professional-pending-actions.ts";

const eligible: ProfessionalPendingFacts = { status: "ACTIVE", emailVerified: true, phoneVerified: true, professionalProfile: { verificationStatus: "APPROVED", isAvailable: true, categories: [{ isActive: true }], identityVerification: null } };

test("identidade pendente não impede a elegibilidade da listagem", () => {
  const result = professionalPendingActions(eligible);
  assert.match(result.visibility, /^Elegível/);
  assert.match(result.actions.join(" "), /identidade/);
});

test("aponta impedimentos simultâneos e confirmações pendentes", () => {
  const result = professionalPendingActions({ ...eligible, status: "PENDING", emailVerified: false, phoneVerified: false, professionalProfile: { ...eligible.professionalProfile, verificationStatus: "NOT_STARTED", categories: [] } });
  assert.match(result.visibility, /Conta pendente/);
  assert.match(result.visibility, /Perfil não aprovado/);
  assert.match(result.visibility, /Sem categoria ativa/);
  assert.match(result.actions.join(" "), /confirmar e-mail e telefone/);
});

test("diferencia categorias indisponíveis de nenhuma categoria ativa", () => {
  const result = professionalPendingActions({ ...eligible, professionalProfile: { ...eligible.professionalProfile, categories: null } });
  assert.match(result.visibility, /Categorias não conferidas/);
});
