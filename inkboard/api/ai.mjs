import { handleAiRequest, handleAiWebRequest } from "../server/ai.mjs";

export async function POST(request) {
  return handleAiWebRequest(request);
}

export default async function handler(req, res) {
  if (res && typeof res.writeHead === "function") {
    await handleAiRequest(req, res);
    return;
  }
  return handleAiWebRequest(req);
}
