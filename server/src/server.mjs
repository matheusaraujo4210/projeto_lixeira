import { createHash, timingSafeEqual } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { createServer } from "node:http";
import { resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const envFile = new URL("../.env", import.meta.url);
if (existsSync(envFile)) {
  for (const line of readFileSync(envFile, "utf8").split(/\r?\n/)) {
    const item = line.trim();
    if (!item || item.startsWith("#")) continue;
    const separator = item.indexOf("=");
    if (separator < 1) continue;
    const name = item.slice(0, separator).trim();
    let value = item.slice(separator + 1).trim();
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1);
    }
    if (process.env[name] === undefined) process.env[name] = value;
  }
}

const port = Number(process.env.PORT || 3000);
const supabaseUrl = process.env.SUPABASE_URL?.replace(/\/$/, "");
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

const headers = {
  apikey: serviceKey,
  authorization: `Bearer ${serviceKey}`,
  "content-type": "application/json",
};

function json(res, status, body) {
  res.writeHead(status, { "content-type": "application/json; charset=utf-8" });
  res.end(JSON.stringify(body));
}

function semCorpo(res, status) {
  res.writeHead(status);
  res.end();
}

async function banco(path, options = {}) {
  if (!supabaseUrl || !serviceKey) throw new Error("Defina SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY nas variáveis de ambiente.");
  const response = await fetch(`${supabaseUrl}/rest/v1/${path}`, {
    ...options,
    headers: { ...headers, ...options.headers },
  });
  if (!response.ok) {
    const detalhe = await response.text();
    console.error(`Supabase ${response.status}: ${detalhe}`);
    throw new Error("Falha ao acessar o banco de dados.");
  }
  return response;
}

function hashChave(chave) {
  return createHash("sha256").update(chave, "utf8").digest("hex");
}

function compararHash(hashA, hashB) {
  const a = Buffer.from(hashA, "hex");
  const b = Buffer.from(hashB, "hex");
  return a.length === b.length && timingSafeEqual(a, b);
}

async function lerJson(req) {
  let texto = "";
  for await (const parte of req) {
    texto += parte;
    if (texto.length > 16_384) throw Object.assign(new Error("Corpo muito grande."), { status: 413 });
  }
  try {
    return JSON.parse(texto);
  } catch {
    throw Object.assign(new Error("JSON inválido."), { status: 400 });
  }
}

async function autenticarDispositivo(req, codigo, consultarBanco) {
  const chave = req.headers["x-device-token"];
  if (typeof chave !== "string" || !chave || !codigo) return null;
  const qs = new URLSearchParams({ select: "id,chave_hash", codigo: `eq.${codigo}`, ativo: "eq.true", limit: "1" });
  const resultado = await (await consultarBanco(`dispositivos?${qs}`)).json();
  const dispositivo = resultado[0];
  if (!dispositivo || !compararHash(dispositivo.chave_hash, hashChave(chave))) return null;
  return dispositivo;
}

async function obterColetor(dispositivoId, sensor, consultarBanco) {
  const qs = new URLSearchParams({
    select: "id,codigo,sensor_codigo,altura_util_cm,limite_atencao_pct,limite_coleta_pct,versao_configuracao",
    dispositivo_id: `eq.${dispositivoId}`,
    sensor_codigo: `eq.${sensor}`,
    ativo: "eq.true",
    limit: "1",
  });
  return (await (await consultarBanco(`coletores?${qs}`)).json())[0] ?? null;
}

async function ingestao(req, res, consultarBanco) {
  let payload;
  try {
    payload = await lerJson(req);
  } catch (error) {
    return semCorpo(res, error.status || 400);
  }

  const { device_id: codigoDispositivo, tipo, sensor, sequencia, valor, unidade } = payload;
  const qualidade = payload.qualidade ?? "valida";
  if (
    tipo !== "leitura" || typeof codigoDispositivo !== "string" || typeof sensor !== "string" ||
    !Number.isSafeInteger(sequencia) || sequencia < 0 || !["%", "cm"].includes(unidade) ||
    !["valida", "invalida", "obstruida"].includes(qualidade) ||
    (qualidade === "valida" && (typeof valor !== "number" || !Number.isFinite(valor))) ||
    (qualidade !== "valida" && valor != null && (typeof valor !== "number" || !Number.isFinite(valor)))
  ) return semCorpo(res, 400);

  const dispositivo = await autenticarDispositivo(req, codigoDispositivo, consultarBanco);
  if (!dispositivo) return semCorpo(res, 401);
  const coletor = await obterColetor(dispositivo.id, sensor, consultarBanco);
  if (!coletor) return semCorpo(res, 404);

  let distancia = null;
  let percentual = null;
  if (qualidade === "valida") {
    if (unidade === "%") {
      if (valor < 0 || valor > 100) return semCorpo(res, 422);
      percentual = Math.round(valor * 100) / 100;
    } else {
      if (valor < 0 || valor > coletor.altura_util_cm) return semCorpo(res, 422);
      distancia = Math.round(valor * 100) / 100;
      percentual = Math.round(((coletor.altura_util_cm - valor) / coletor.altura_util_cm) * 10_000) / 100;
    }
  }

  const qs = new URLSearchParams({ on_conflict: "dispositivo_id,coletor_id,sequencia" });
  await consultarBanco(`leituras?${qs}`, {
    method: "POST",
    headers: { prefer: "resolution=ignore-duplicates,return=minimal" },
    body: JSON.stringify({
      coletor_id: coletor.id,
      dispositivo_id: dispositivo.id,
      sequencia,
      distancia_cm: distancia,
      percentual,
      qualidade,
    }),
  });
  return semCorpo(res, 204);
}

async function registrarEvento(req, res, consultarBanco) {
  let payload;
  try {
    payload = await lerJson(req);
  } catch (error) {
    return semCorpo(res, error.status || 400);
  }
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) return semCorpo(res, 400);

  const { device_id: codigoDispositivo, sensor, tipo, sequencia } = payload;
  const tiposPermitidos = ["sensor_obstruido", "sensor_normal", "botao_coleta", "wifi_reconectado", "reinicio", "atuador_acionado", "atuador_falhou"];
  const dados = payload.dados ?? {};
  if (typeof codigoDispositivo !== "string" || !tiposPermitidos.includes(tipo) ||
      !Number.isSafeInteger(sequencia) || sequencia < 0 ||
      (sensor != null && (typeof sensor !== "string" || !sensor.trim())) ||
      !dados || typeof dados !== "object" || Array.isArray(dados)) return semCorpo(res, 400);

  const dispositivo = await autenticarDispositivo(req, codigoDispositivo, consultarBanco);
  if (!dispositivo) return semCorpo(res, 401);

  let coletorId = null;
  if (sensor) {
    const coletor = await obterColetor(dispositivo.id, sensor, consultarBanco);
    if (!coletor) return semCorpo(res, 404);
    coletorId = coletor.id;
  }

  const qs = new URLSearchParams({ on_conflict: "dispositivo_id,tipo,sequencia" });
  await consultarBanco(`eventos?${qs}`, {
    method: "POST",
    headers: { prefer: "resolution=ignore-duplicates,return=minimal" },
    body: JSON.stringify({
      dispositivo_id: dispositivo.id,
      coletor_id: coletorId,
      tipo,
      sequencia,
      dados,
    }),
  });
  return semCorpo(res, 204);
}

async function configuracao(req, res, url, consultarBanco) {
  const deviceId = url.searchParams.get("device_id");
  const sensor = url.searchParams.get("sensor");
  const dispositivo = await autenticarDispositivo(req, deviceId, consultarBanco);
  if (!dispositivo) return semCorpo(res, 401);
  if (!sensor) return semCorpo(res, 400);
  const coletor = await obterColetor(dispositivo.id, sensor, consultarBanco);
  if (!coletor) return semCorpo(res, 404);
  return json(res, 200, {
    coletor_id: coletor.codigo,
    sensor: coletor.sensor_codigo,
    versao: coletor.versao_configuracao,
    altura_util_cm: coletor.altura_util_cm,
    limite_atencao_pct: coletor.limite_atencao_pct,
    limite_coleta_pct: coletor.limite_coleta_pct,
  });
}

async function comandosPendentes(req, res, url, consultarBanco) {
  const codigoDispositivo = url.searchParams.get("device_id");
  const dispositivo = await autenticarDispositivo(req, codigoDispositivo, consultarBanco);
  if (!dispositivo) return semCorpo(res, 401);

  const agora = new Date().toISOString();
  const expirados = new URLSearchParams({
    dispositivo_id: `eq.${dispositivo.id}`,
    status: "eq.pendente",
    expira_em: `lt.${agora}`,
  });
  await consultarBanco(`comandos?${expirados}`, {
    method: "PATCH",
    headers: { prefer: "return=minimal" },
    body: JSON.stringify({ status: "expirado", retorno: "Prazo de execução expirou.", respondido_em: agora }),
  });

  const filtros = new URLSearchParams({
    select: "id,coletor_id,comando,parametros,criado_em,expira_em,coletor:coletores(codigo,sensor_codigo)",
    dispositivo_id: `eq.${dispositivo.id}`,
    status: "eq.pendente",
    expira_em: `gt.${agora}`,
    order: "criado_em.asc",
    limit: "10",
  });
  const lista = await (await consultarBanco(`comandos?${filtros}`)).json();
  return json(res, 200, {
    comandos: lista.map((item) => ({
      id: item.id,
      coletor_id: item.coletor_id,
      coletor_codigo: item.coletor?.codigo ?? null,
      sensor: item.coletor?.sensor_codigo ?? null,
      comando: item.comando,
      parametros: item.parametros,
      criado_em: item.criado_em,
      expira_em: item.expira_em,
    })),
  });
}

async function confirmarComando(req, res, id, consultarBanco) {
  let payload;
  try {
    payload = await lerJson(req);
  } catch (error) {
    return semCorpo(res, error.status || 400);
  }
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) return semCorpo(res, 400);

  const codigoDispositivo = payload.device_id;
  const status = payload.status;
  const retorno = payload.retorno;
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id) ||
      !["executado", "falhou"].includes(status) ||
      (retorno != null && typeof retorno !== "string")) return semCorpo(res, 400);

  const dispositivo = await autenticarDispositivo(req, codigoDispositivo, consultarBanco);
  if (!dispositivo) return semCorpo(res, 401);

  const filtro = new URLSearchParams({
    select: "id,status,expira_em",
    id: `eq.${id}`,
    dispositivo_id: `eq.${dispositivo.id}`,
    limit: "1",
  });
  const comando = (await (await consultarBanco(`comandos?${filtro}`)).json())[0];
  if (!comando) return semCorpo(res, 404);

  if (comando.status === status) return semCorpo(res, 204); // confirmação repetida é idempotente
  if (comando.status !== "pendente") return semCorpo(res, 409);

  const agora = new Date().toISOString();
  if (new Date(comando.expira_em).getTime() <= Date.now()) {
    const expirarFiltro = new URLSearchParams({ id: `eq.${id}`, dispositivo_id: `eq.${dispositivo.id}`, status: "eq.pendente" });
    await consultarBanco(`comandos?${expirarFiltro}`, {
      method: "PATCH",
      headers: { prefer: "return=minimal" },
      body: JSON.stringify({ status: "expirado", retorno: "Prazo de execução expirou.", respondido_em: agora }),
    });
    return semCorpo(res, 409);
  }

  const atualizarFiltro = new URLSearchParams({
    id: `eq.${id}`,
    dispositivo_id: `eq.${dispositivo.id}`,
    status: "eq.pendente",
    expira_em: `gt.${agora}`,
  });
  const atualizados = await (await consultarBanco(`comandos?${atualizarFiltro}`, {
    method: "PATCH",
    headers: { prefer: "return=representation" },
    body: JSON.stringify({
      status,
      retorno: typeof retorno === "string" ? retorno.trim().slice(0, 240) || null : null,
      respondido_em: agora,
    }),
  })).json();
  return semCorpo(res, atualizados.length ? 204 : 409);
}

export function criarManipulador(consultarBanco = banco) {
  return async (req, res) => {
    const url = new URL(req.url, `http://${req.headers.host || "localhost"}`);
    try {
      if (req.method === "GET" && url.pathname === "/health") return json(res, 200, { status: "ok" });
      if (req.method === "POST" && url.pathname === "/api/leituras") return await ingestao(req, res, consultarBanco);
      if (req.method === "POST" && url.pathname === "/api/eventos") return await registrarEvento(req, res, consultarBanco);
      if (req.method === "GET" && url.pathname === "/api/dispositivos/configuracao") return await configuracao(req, res, url, consultarBanco);
      if (req.method === "GET" && url.pathname === "/api/comandos/pendentes") return await comandosPendentes(req, res, url, consultarBanco);
      const confirmacao = url.pathname.match(/^\/api\/comandos\/([^/]+)\/confirmacao$/);
      if (req.method === "POST" && confirmacao) return await confirmarComando(req, res, confirmacao[1], consultarBanco);
      return semCorpo(res, 404);
    } catch (error) {
      console.error(error);
      return json(res, 500, { erro: "Erro interno do servidor." });
    }
  };
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  if (!supabaseUrl || !serviceKey) {
    console.error("Defina SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY nas variáveis de ambiente.");
    process.exit(1);
  }
  const server = createServer(criarManipulador());
  server.listen(port, "0.0.0.0", () => console.log(`Servidor ativo na porta ${port}.`));
}
