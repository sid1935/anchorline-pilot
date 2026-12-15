require('dotenv').config();
const { q } = require('./db');
const MODEL = () => process.env.OPENROUTER_MODEL || 'google/gemini-3.7-flash';

// Returns parsed JSON from the model; logs cost per call (OpenRouter returns usage.cost).
async function json(purpose, system, user) {
  const r = await fetch('https://openrouter.ai/api/v1/chat/completions', {
    method: 'POST',
    headers: { Authorization: `Bearer ${process.env.OPENROUTER_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model: MODEL(), temperature: 0.2, usage: { include: true }, response_format: { type: 'json_object' },
      messages: [{ role: 'system', content: system }, { role: 'user', content: user }],
    }),
  });
  const d = await r.json();
  if (!r.ok) throw new Error('OpenRouter ' + r.status + ' ' + JSON.stringify(d).slice(0, 200));
  const u = d.usage || {};
  // BYOK keys report the real cost in cost_details
  const cost = u.cost || (u.cost_details && u.cost_details.upstream_inference_cost) || 0;
  await q('INSERT INTO llm_costs(purpose,model,cost,tokens) VALUES($1,$2,$3,$4)', [purpose, MODEL(), cost, u.total_tokens || 0]);
  const txt = d.choices[0].message.content.replace(/^```json|```$/g, '').trim();
  return JSON.parse(txt);
}

module.exports = { json };
