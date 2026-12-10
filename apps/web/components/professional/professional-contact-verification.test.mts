import assert from "node:assert/strict";
import test from "node:test";
import * as React from "react";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { ProfessionalContactVerification } from "./professional-contact-verification";
import { ChangeUnverifiedPhone } from "./change-unverified-phone";

Object.assign(globalThis, { React });

const base = { accessToken: "test", email: "teste@example.com", phone: "(21) 99999-9999", emailVerified: true, phoneVerified: false, onPhoneVerified: async () => true };

test("permite corrigir o telefone pendente sem sair da etapa de contatos", () => {
  const html = renderToStaticMarkup(createElement(ProfessionalContactVerification, base));
  assert.match(html, /Corrigir telefone/);
  assert.match(html, /Enviar código pelo WhatsApp/);
});

test("não oferece correção de telefone confirmado nessa etapa", () => {
  const html = renderToStaticMarkup(createElement(ProfessionalContactVerification, { ...base, phoneVerified: true }));
  assert.doesNotMatch(html, /Corrigir telefone/);
});

test("correção exige senha atual e mantém campo de senha protegido", () => {
  const html = renderToStaticMarkup(createElement(ChangeUnverifiedPhone, { accessToken: "test", disabled: false, editing: true, onEditingChange: () => {}, onUpdated: async () => {} }));
  assert.match(html, /Senha atual/);
  assert.match(html, /type="password"/);
  assert.match(html, /Salvar telefone/);
});
