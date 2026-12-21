// Worker da Loot Box 3D: serve o site estático (binding ASSETS) e a API /api/products.
import {onRequestGet, onRequestPost, onRequestAuth} from "./functions/api/products.js";
export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    if (url.pathname === "/api/auth") {
      if (request.method === "POST") return onRequestAuth({request, env, ctx});
      return new Response("Método não permitido", {status: 405});
    }
    if (url.pathname === "/api/products") {
      if (request.method === "GET") return onRequestGet({request, env, ctx});
      if (request.method === "POST") return onRequestPost({request, env, ctx});
      return new Response("Método não permitido", {status: 405});
    }
    return env.ASSETS.fetch(request);
  }
};
