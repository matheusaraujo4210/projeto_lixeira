import { createClient } from "jsr:@supabase/supabase-js@2";

const cabecalhos = { "content-type": "application/json" };

function resposta(status: number) {
  return new Response(null, { status });
}

async function hashChave(chave: string) {
  const bytes = new TextEncoder().encode(chave);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

Deno.serve(async (request) => {
  if (request.method !== "POST") return resposta(405);

  const url = Deno.env.get("SUPABASE_URL");
  const chaveServico = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  const chaveDispositivo = request.headers.get("x-device-token");
  if (!url || !chaveServico || !chaveDispositivo) return resposta(401);

  let mensagem: Record<string, unknown>;
  try {
    mensagem = await request.json();
  } catch {
    return resposta(400);
  }

  const codigoDispositivo = mensagem.device_id;
  const codigoSensor = mensagem.sensor;
  const sequencia = mensagem.sequencia;
  const valor = mensagem.valor;
  const unidade = mensagem.unidade;
  const qualidade = mensagem.qualidade ?? "valida";

  if (
    mensagem.tipo !== "leitura" ||
    typeof codigoDispositivo !== "string" ||
    typeof codigoSensor !== "string" ||
    !Number.isSafeInteger(sequencia) ||
    !["%", "cm"].includes(String(unidade)) ||
    !["valida", "invalida", "obstruida"].includes(String(qualidade))
  ) return resposta(400);

  if (qualidade === "valida" && (typeof valor !== "number" || !Number.isFinite(valor))) {
    return resposta(400);
  }

  const admin = createClient(url, chaveServico, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const { data: dispositivo } = await admin
    .from("dispositivos")
    .select("id")
    .eq("codigo", codigoDispositivo)
    .eq("chave_hash", await hashChave(chaveDispositivo))
    .eq("ativo", true)
    .maybeSingle();

  if (!dispositivo) return resposta(401);

  const { data: coletor } = await admin
    .from("coletores")
    .select("id, altura_util_cm")
    .eq("dispositivo_id", dispositivo.id)
    .eq("sensor_codigo", codigoSensor)
    .eq("ativo", true)
    .maybeSingle();

  if (!coletor) return resposta(404);

  let percentual: number | null = null;
  let distanciaCm: number | null = null;

  if (qualidade === "valida") {
    if (unidade === "%") {
      if (valor < 0 || valor > 100) return resposta(422);
      percentual = Math.round(valor * 100) / 100;
    } else {
      if (valor < 0 || valor > coletor.altura_util_cm) return resposta(422);
      distanciaCm = Math.round(valor * 100) / 100;
      percentual = Math.round((1 - distanciaCm / coletor.altura_util_cm) * 10000) / 100;
    }
  } else if (unidade === "cm" && typeof valor === "number" && valor >= 0) {
    distanciaCm = valor;
  }

  const { error } = await admin.from("leituras").upsert(
    {
      coletor_id: coletor.id,
      dispositivo_id: dispositivo.id,
      sequencia,
      distancia_cm: distanciaCm,
      percentual,
      qualidade,
      detalhes_falha: typeof mensagem.detalhes === "string" ? mensagem.detalhes.slice(0, 240) : null,
    },
    { onConflict: "dispositivo_id,coletor_id,sequencia", ignoreDuplicates: true },
  );

  if (error) return resposta(500);
  return new Response(null, { status: 204, headers: cabecalhos });
});

