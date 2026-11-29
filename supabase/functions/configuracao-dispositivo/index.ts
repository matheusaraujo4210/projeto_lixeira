import { createClient } from "jsr:@supabase/supabase-js@2";

async function hashChave(chave: string) {
  const bytes = new TextEncoder().encode(chave);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

Deno.serve(async (request) => {
  if (request.method !== "GET") return new Response(null, { status: 405 });

  const url = Deno.env.get("SUPABASE_URL");
  const chaveServico = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  const chaveDispositivo = request.headers.get("x-device-token");
  const parametros = new URL(request.url).searchParams;
  const codigoDispositivo = parametros.get("device_id");
  const codigoSensor = parametros.get("sensor");

  if (!url || !chaveServico || !chaveDispositivo || !codigoDispositivo || !codigoSensor) {
    return new Response(null, { status: 401 });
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

  if (!dispositivo) return new Response(null, { status: 401 });

  const { data: coletor } = await admin
    .from("coletores")
    .select("codigo, sensor_codigo, altura_util_cm, limite_atencao_pct, limite_coleta_pct, versao_configuracao")
    .eq("dispositivo_id", dispositivo.id)
    .eq("sensor_codigo", codigoSensor)
    .eq("ativo", true)
    .maybeSingle();

  if (!coletor) return new Response(null, { status: 404 });

  return Response.json({
    coletor_id: coletor.codigo,
    sensor: coletor.sensor_codigo,
    versao: coletor.versao_configuracao,
    altura_util_cm: coletor.altura_util_cm,
    limite_atencao_pct: coletor.limite_atencao_pct,
    limite_coleta_pct: coletor.limite_coleta_pct,
  });
});

