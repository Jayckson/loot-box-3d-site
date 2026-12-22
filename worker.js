// Worker da Loot Box 3D: serve o site estático (binding ASSETS) e as APIs.
import {onRequestGet, onRequestPost, onRequestAuth} from "./functions/api/products.js";
import {onOrdersGet, onOrdersPost, onOrdersPut} from "./functions/api/orders.js";
import {onRequestCode, onVerifyCode, onAuthMe, onLogout} from "./functions/api/auth.js";
import {onJobsGet, onJobsPut} from "./functions/api/jobs.js";
import {onOrcamentosGet, onOrcamentosPut} from "./functions/api/orcamentos.js";
import {onSettingsGet, onSettingsPut} from "./functions/api/settings.js";
import {onTrackGet} from "./functions/api/track.js";
import {onLogoEmailPng} from "./functions/api/logo-email.js";

const routes = {
  "/api/auth": {POST: onRequestAuth},
  "/api/auth/request-code": {POST: onRequestCode},
  "/api/auth/verify": {POST: onVerifyCode},
  "/api/auth/me": {GET: onAuthMe},
  "/api/auth/logout": {POST: onLogout},
  "/api/products": {GET: onRequestGet, POST: onRequestPost},
  "/api/orders": {GET: onOrdersGet, POST: onOrdersPost, PUT: onOrdersPut},
  "/api/jobs": {GET: onJobsGet, PUT: onJobsPut},
  "/api/orcamentos": {GET: onOrcamentosGet, PUT: onOrcamentosPut},
  "/api/settings": {GET: onSettingsGet, PUT: onSettingsPut},
  "/api/track": {GET: onTrackGet},
  "/assets/logo-email.png": {GET: onLogoEmailPng, HEAD: onLogoEmailPng}
};

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    const route = routes[url.pathname];
    if (route) {
      const handler = route[request.method];
      if (!handler) return new Response("Método não permitido", {status: 405});
      return handler({request, env, ctx});
    }
    return env.ASSETS.fetch(request);
  }
};
