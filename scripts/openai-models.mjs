// Runs in the private worker, never in the browser. Only model IDs leave it.
import { pathToFileURL } from 'node:url';
import { OPENAI_DEFAULT_BASE, openaiBaseUrl } from '../server/openai_base.js';

// Another server (LiteLLM) names its models freely, so only the clearly non-text ones are dropped.
export function textModel(id, custom = false) {
  return typeof id === 'string' && id.length <= 150
    && (custom || /^(gpt-\d|o[1-9])/.test(id)) && /^[a-zA-Z0-9._-]+$/.test(id)
    && !/(?:audio|realtime|transcribe|tts|image|search|codex|deep-research|instruct|embedding|moderation|oss|(?:^|-)pro(?:-|$))/.test(id)
    && !/^o1-(mini|preview)/.test(id);
}

export async function modelRequest(apiKey, model, request = fetch, baseUrl = '') {
  if (!apiKey) throw new Error('Set your OpenAI API key in Settings first.');
  const base = openaiBaseUrl(baseUrl), custom = base !== OPENAI_DEFAULT_BASE;
  const headers = {Authorization:`Bearer ${apiKey}`, 'Content-Type':'application/json'};
  const response = await request(`${base}/models`, {headers, signal:AbortSignal.timeout(30000)});
  if (!response.ok) throw new Error('Could not load OpenAI models. Check your API key and try again.');
  const result = await response.json();
  if (!Array.isArray(result.data)) throw new Error('OpenAI returned an invalid model list. Try again.');
  const ids = [...new Set(result.data.filter(item=>!item.shutdown_date || item.shutdown_date > new Date().toISOString().slice(0,10))
    .map(item=>item.id).filter(id=>textModel(id, custom)))].sort((a,b)=>a.localeCompare(b, 'en', {numeric:true}));
  if (!ids.length) throw new Error('No text models are available for this OpenAI API key.');
  if (model !== undefined) {
    if (!ids.includes(model)) throw new Error('This model is no longer available. Refresh models and choose again.');
    const check = await request(`${base}/chat/completions`, {
      method:'POST', headers, signal:AbortSignal.timeout(60000),
      body:JSON.stringify({model, max_completion_tokens:32, messages:[
        {role:'system',content:'You write short social media captions.'}, {role:'user',content:'Reply OK.'},
      ]}),
    });
    if (!check.ok) throw new Error('Could not use this model for captions. Check model access and billing, or choose another model.');
    const completion = await check.json();
    if (!Array.isArray(completion.choices) || !completion.choices.length)
      throw new Error('Could not use this model for captions. Check model access and billing, or choose another model.');
  }
  return {ids, refreshed_at:new Date().toISOString()};
}

/** The Settings "Test" button: GET {base}/models with the key. Never returns the key or the server's text. */
export async function testConnection(apiKey, baseUrl = '', request = fetch) {
  if (!apiKey) return {ok:false, reason:'no_key'};
  let base;
  try { base = openaiBaseUrl(baseUrl); } catch { return {ok:false, reason:'bad_url'}; }
  let response;
  try { response = await request(`${base}/models`, {headers:{Authorization:`Bearer ${apiKey}`}, signal:AbortSignal.timeout(30000)}); }
  catch { return {ok:false, reason:'unreachable'}; }
  if (response.status === 401 || response.status === 403) return {ok:false, reason:'unauthorized', status:response.status};
  if (!response.ok) return {ok:false, reason:'http', status:response.status};
  let result;
  try { result = await response.json(); } catch { result = null; }
  if (!Array.isArray(result?.data)) return {ok:false, reason:'invalid'};
  return {ok:true, models:result.data.length};
}

// Command-line use only; the Cloudflare worker imports modelRequest directly.
if (globalThis.process?.argv?.[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    if (process.argv[2] === '--test') console.log(JSON.stringify(await testConnection(process.env.OPENAI_API_KEY, process.env.OPENAI_BASE_URL)));
    else console.log(JSON.stringify(await modelRequest(process.env.OPENAI_API_KEY, process.argv[2], fetch, process.env.OPENAI_BASE_URL)));
  }
  catch { // Provider errors may contain credentials; never copy them to state or logs.
    console.error('OpenAI model request failed. Check your API key, model access and billing, then try again.');
    process.exitCode = 1;
  }
}
