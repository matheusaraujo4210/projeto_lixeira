import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { Readable } from "node:stream";
import { test } from "node:test";
import { criarManipulador } from "../src/server.mjs";

const deviceToken = "chave-de-teste-do-dispositivo";
const deviceHash = createHash("sha256").update(deviceToken).digest("hex");
const leiturasRecebidas = [];
const eventosRecebidos = [];
const comandoPendenteId = "11111111-1111-4111-8111-111111111111";
const comandoExpiradoId = "22222222-2222-4222-8222-222222222222";
const comandosRecebidos = [
  {
    id: comandoPendenteId, coletor_id: "coletor-id", dispositivo_id: "dispositivo-id",
    comando: "acionar", parametros: { duracao_s: 5 }, status: "pendente",
    criado_em: new Date().toISOString(), expira_em: new Date(Date.now() + 600000).toISOString(),
    coletor: { codigo: "coletor-01", sensor_codigo: "sensor_1" },
  },
  {
    id: comandoExpiradoId, coletor_id: "coletor-id", dispositivo_id: "dispositivo-id",
    comando: "silenciar", parametros: {}, status: "pendente",
    criado_em: new Date(Date.now() - 180000).toISOString(), expira_em: new Date(Date.now() - 60000).toISOString(),
    coletor: { codigo: "coletor-01", sensor_codigo: "sensor_1" },
  },
];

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
  if (tabela === "eventos" && options.method === "POST") {
    eventosRecebidos.push(JSON.parse(options.body));
    assert.equal(options.headers.prefer, "resolution=ignore-duplicates,return=minimal");
    return new Response(null, { status: 201 });
  }
  if (tabela === "comandos") {
    if (options.method === "PATCH") {
      const alteracoes = JSON.parse(options.body);
      const atualizados = comandosRecebidos.filter((comando) => {
        if (parametros.has("id") && parametros.get("id") !== `eq.${comando.id}`) return false;
        if (parametros.has("dispositivo_id") && parametros.get("dispositivo_id") !== `eq.${comando.dispositivo_id}`) return false;
        if (parametros.has("status") && parametros.get("status") !== `eq.${comando.status}`) return false;
        if (parametros.has("expira_em")) {
          const [, operador, instante] = parametros.get("expira_em").match(/^(lt|gt)\.(.+)$/) || [];
          const expiraEm = Date.parse(comando.expira_em);
          if (operador === "lt" && !(expiraEm < Date.parse(instante))) return false;
          if (operador === "gt" && !(expiraEm > Date.parse(instante))) return false;
        }
        Object.assign(comando, alteracoes);
        return true;
      });
      return options.headers?.prefer === "return=representation"
        ? Response.json(atualizados)
        : new Response(null, { status: 204 });
    }

    let lista = [...comandosRecebidos];
    if (parametros.has("id")) lista = lista.filter((comando) => comando.id === parametros.get("id").slice(3));
    if (parametros.has("dispositivo_id")) lista = lista.filter((comando) => comando.dispositivo_id === parametros.get("dispositivo_id").slice(3));
    if (parametros.has("status")) lista = lista.filter((comando) => comando.status === parametros.get("status").slice(3));
    if (parametros.has("expira_em")) {
      const [, , instante] = parametros.get("expira_em").match(/^(lt|gt)\.(.+)$/) || [];
      lista = lista.filter((comando) => Date.parse(comando.expira_em) > Date.parse(instante));
    }
    return Response.json(lista);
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

test("registra eventos autenticados e rejeita eventos malformados", async () => {
  const headers = { ...headersComChave, "content-type": "application/json" };
  const body = JSON.stringify({
    device_id: "placa-01", sensor: "sensor_1", tipo: "botao_coleta", sequencia: 10,
    dados: { acao: "confirmacao" },
  });
  assert.equal((await requisicao("POST", "/api/eventos", { headers, body })).status, 204);
  assert.deepEqual(eventosRecebidos[0], {
    dispositivo_id: "dispositivo-id", coletor_id: "coletor-id", tipo: "botao_coleta",
    sequencia: 10, dados: { acao: "confirmacao" },
  });
  assert.equal((await requisicao("POST", "/api/eventos", {
    headers,
    body: JSON.stringify({ device_id: "placa-01", tipo: "evento_inventado", sequencia: 11 }),
  })).status, 400);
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

test("entrega comandos pendentes ao dispositivo e expira os atrasados", async () => {
  const resposta = await requisicao("GET", "/api/comandos/pendentes?device_id=placa-01", {
    headers: { "x-device-token": deviceToken },
  });
  assert.equal(resposta.status, 200);
  assert.deepEqual(resposta.json(), {
    comandos: [{
      id: comandoPendenteId, coletor_id: "coletor-id", coletor_codigo: "coletor-01",
      sensor: "sensor_1", comando: "acionar", parametros: { duracao_s: 5 },
      criado_em: comandosRecebidos[0].criado_em, expira_em: comandosRecebidos[0].expira_em,
    }],
  });
  assert.equal(comandosRecebidos.find((item) => item.id === comandoExpiradoId).status, "expirado");
});

test("registra confirmação de comando de forma idempotente e limita ao dispositivo", async () => {
  const body = JSON.stringify({ device_id: "placa-01", status: "executado", retorno: "Sinal ativado por 5 s." });
  const headers = { ...headersComChave, "content-type": "application/json" };
  const url = `/api/comandos/${comandoPendenteId}/confirmacao`;
  assert.equal((await requisicao("POST", url, { headers, body })).status, 204);
  assert.equal((await requisicao("POST", url, { headers, body })).status, 204);
  assert.equal(comandosRecebidos.find((item) => item.id === comandoPendenteId).retorno, "Sinal ativado por 5 s.");
  assert.equal((await requisicao("POST", url, {
    headers,
    body: JSON.stringify({ device_id: "outro-dispositivo", status: "falhou" }),
  })).status, 401);
});
