import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { Readable } from "node:stream";
import { test } from "node:test";
import { criarManipulador } from "../src/server.mjs";

const deviceToken = "chave-de-teste-do-dispositivo";
const deviceHash = createHash("sha256").update(deviceToken).digest("hex");
const leiturasRecebidas = [];

async function bancoSimulado(path, options = {}) {
  const [tabela, query] = path.split("?");
  const parametros = new URLSearchParams(query);
  if (tabela === "dispositivos") {
    const correto = parametros.get("codigo") === "eq.placa-01";
    return Response.json(correto ? [{ id: "dispositivo-id", chave_hash: deviceHash }] : []);
  }
  if (tabela === "coletores") {
    return Response.json(parametros.get("sensor_codigo") === "eq.sensor_1"
      ? [{ id: "coletor-id", codigo: "coletor-01", sensor_codigo: "sensor_1", altura_util_cm: 120, limite_atencao_pct: 75, limite_coleta_pct: 90, versao_configuracao: 3 }]
      : []);
  }
  if (tabela === "leituras" && options.method === "POST") {
    leiturasRecebidas.push(JSON.parse(options.body));
    assert.equal(options.headers.prefer, "resolution=ignore-duplicates,return=minimal");
    return new Response(null, { status: 201 });
  }
  return Response.json({ message: "Rota simulada não encontrada." }, { status: 404 });
}

const manipulador = criarManipulador(bancoSimulado);

async function requisicao(method, url, { body, headers = {} } = {}) {
  const req = Readable.from(body === undefined ? [] : [body]);
  req.method = method;
  req.url = url;
  req.headers = { host: "localhost", ...headers };
  const res = {
    status: 0,
    headers: {},
    body: "",
    writeHead(status, responseHeaders = {}) { this.status = status; this.headers = responseHeaders; },
    end(body = "") { this.body = body; },
  };
  await manipulador(req, res);
  return { ...res, json: () => JSON.parse(res.body) };
}

const leitura = (valor, unidade, sequencia) => JSON.stringify({
  device_id: "placa-01", tipo: "leitura", sensor: "sensor_1", valor, unidade, sequencia,
});
const headersComChave = { "x-device-token": deviceToken, "content-type": "application/json" };

test("GET /health informa que a API está ativa", async () => {
  const resposta = await requisicao("GET", "/health");
  assert.equal(resposta.status, 200);
  assert.deepEqual(resposta.json(), { status: "ok" });
});

test("rejeita JSON inválido e leitura sem autenticação", async () => {
  assert.equal((await requisicao("POST", "/api/leituras", { body: "{" })).status, 400);
  assert.equal((await requisicao("POST", "/api/leituras", { body: leitura(20, "%", 1) })).status, 401);
});

test("recebe percentual e calcula preenchimento quando chega distância em cm", async () => {
  const percent = await requisicao("POST", "/api/leituras", { headers: headersComChave, body: leitura(42.5, "%", 1) });
  assert.equal(percent.status, 204);
  assert.deepEqual(leiturasRecebidas[0], {
    coletor_id: "coletor-id", dispositivo_id: "dispositivo-id", sequencia: 1,
    distancia_cm: null, percentual: 42.5, qualidade: "valida",
  });

  const centimetros = await requisicao("POST", "/api/leituras", { headers: headersComChave, body: leitura(69, "cm", 2) });
  assert.equal(centimetros.status, 204);
  assert.equal(leiturasRecebidas[1].distancia_cm, 69);
  assert.equal(leiturasRecebidas[1].percentual, 42.5);
});

test("recusa medidas fora da faixa sem gravá-las", async () => {
  const quantidadeAntes = leiturasRecebidas.length;
  const resposta = await requisicao("POST", "/api/leituras", { headers: headersComChave, body: leitura(121, "cm", 3) });
  assert.equal(resposta.status, 422);
  assert.equal(leiturasRecebidas.length, quantidadeAntes);
});

test("consulta configuração do sensor autenticado", async () => {
  const resposta = await requisicao("GET", "/api/dispositivos/configuracao?device_id=placa-01&sensor=sensor_1", {
    headers: { "x-device-token": deviceToken },
  });
  assert.equal(resposta.status, 200);
  assert.deepEqual(resposta.json(), {
    coletor_id: "coletor-01", sensor: "sensor_1", versao: 3,
    altura_util_cm: 120, limite_atencao_pct: 75, limite_coleta_pct: 90,
  });
});
