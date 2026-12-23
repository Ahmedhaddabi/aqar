// The scripted AI of the older suites, speaking the new way (every line with its sources): SOURCED=1 npm run test:wa-agent.
// Requests are shown to the script as before (tool results as JSON) and its plain text goes back as lines.
import { adminAssistant as real } from "@/lib/wa-admin";
import type { ChatRequest, ChatResponse } from "@/lib/wa-agent";
export const SOURCED = process.env.SOURCED === "1";
type Chat = (req: ChatRequest) => Promise<ChatResponse>;
const plain = (content: string): string => {
  const head = /^\[T\d+\] [\w]+: ({.*?})(?: how many: ({.*}))?$/m.exec(content.split("\n")[0]);
  if (!head) return content;
  const o = JSON.parse(head[1]) as Record<string, unknown>;
  for (const k of Object.keys(head[2] ? JSON.parse(head[2]) : {})) o[k] = [];
  const lists = Object.keys(o).filter((k) => Array.isArray(o[k]));
  for (const row of content.split(/\n(?=\[T\d+\.\d+\] )/).slice(1)) { const m = /^\[[^\]]+\] (\w+): ([\s\S]*)$/.exec(row)!; let v: unknown = m[2]; try { v = JSON.parse(m[2]); } catch { /* text */ } if (lists.includes(m[1])) (o[m[1]] as unknown[]).push(v); else o[m[1]] = `${o[m[1]] ? `${o[m[1]]}\n` : ""}${m[2]}`; }
  return JSON.stringify(Object.keys(o).length === 1 && Array.isArray(o.list) ? o.list : Object.keys(o).length === 1 && "answer" in o ? o.answer : o);
};
export const speakSourced = (chat: Chat): Chat => async (req) => {
  const first = String(req.messages[0]?.content ?? "");
  if (first.startsWith("You check a WhatsApp message")) return { choices: [{ finish_reason: "stop", message: { content: '{"lines":[],"missed":[],"wrong_subject":false}' } }] };
  if (!first.includes("HOW TO HAND OVER YOUR ANSWER")) return chat(req);
  const res = await chat({ ...req, messages: req.messages.map((m) => (m.role === "tool" ? { ...m, content: plain(String(m.content)) } : m)) });
  const msg = res.choices?.[0]?.message;
  if (!msg?.content || msg.tool_calls?.length || /DSML|"name"\s*:/.test(msg.content)) return res;
  const ids = [...new Set(req.messages.filter((m) => m.role === "tool").flatMap((m) => [...String(m.content).matchAll(/^\[(T[\d.]+)\]/gm)].map((x) => x[1])))];
  const s = [...ids, "YOU"];
  return { choices: [{ ...res.choices![0], message: { ...msg, content: JSON.stringify({ lines: msg.content.split("\n").map((t) => ({ t, k: "fact", s })) }) } }] };
};
/** The control chat as the suites call it; with SOURCED=1 the same conversation on the new method. */
export const adminAssistant: typeof real = (id, text, deps = {}) => real(id, text, SOURCED && deps.chat && deps.sourced == null ? { ...deps, sourced: true, chat: speakSourced(deps.chat) } : deps);
