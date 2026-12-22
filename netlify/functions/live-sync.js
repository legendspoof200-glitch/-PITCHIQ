// Netlify Serverless Function: /.netlify/functions/live-sync
// Supports both scoreboard (backward + forward scan) and summary?event={id} (lineups & goalscorers).
exports.handler = async function (event) {
  const qs = event.queryStringParameters || {};
  const league = (qs.league || "eng.1").replace(/[^a-z0-9.]/gi, "");
  const dates = (qs.dates || "").replace(/[^0-9-]/g, "");
  const eventId = (qs.event || "").replace(/[^0-9]/g, "");
  const allowed = ["eng.1", "esp.1", "ger.1", "ita.1", "fra.1", "uefa.champions", "uefa.europa", "eng.fa", "esp.copa_del_rey", "eng.league_cup", "ger.dfb_pokal", "ita.coppa_italia", "fra.coupe_de_france", "uefa.europa.conf", "esp.super_cup"];
  if (!allowed.includes(league)) {
    return { statusCode: 400, body: JSON.stringify({ error: "Unsupported league" }) };
  }

  const url = eventId
    ? `https://site.api.espn.com/apis/site/v2/sports/soccer/${league}/summary?event=${eventId}`
    : `https://site.api.espn.com/apis/site/v2/sports/soccer/${league}/scoreboard` + (dates ? `?dates=${dates}` : "");

  try {
    const resp = await fetch(url, { headers: { "User-Agent": "PitchIQ-LiveSync/6.0" } });
    if (!resp.ok) {
      return { statusCode: resp.status, body: JSON.stringify({ error: "Upstream feed error" }) };
    }
    const data = await resp.text();
    return {
      statusCode: 200,
      headers: {
        "Content-Type": "application/json",
        "Cache-Control": "public, max-age=300",
        "Access-Control-Allow-Origin": "*"
      },
      body: data
    };
  } catch (err) {
    return { statusCode: 502, body: JSON.stringify({ error: err.message }) };
  }
};
