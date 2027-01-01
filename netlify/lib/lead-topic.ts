/**
 * Two things the lead email needs from a new lead's own words: a 2-5 word name for
 * the job, for the subject line, and the caller's name when a voicemail states it
 * (so a phone-only lead stops being a bare number).
 *
 * These used to come back with a suggested reply. Chris writes every reply himself
 * (2026-10-20), so the reply is no longer written (Michael, 2027-01-01).
 *
 * Null on any failure: the email then says "concrete project" and still goes out.
 */

import { cleanName, cleanTopic } from "./draft-reply";

const OPENROUTER_MODEL = process.env.OPENROUTER_MODEL || "anthropic/claude-haiku-4.5";

const SYSTEM =
  "You read a new lead for a Seattle concrete contractor and name the job. Respond with JSON only, no fences: " +
  '{"topic": "<2-5 lowercase words naming the job, e.g. \\"retaining wall replacement\\" or \\"driveway pour\\">", ' +
  '"caller_name": "<the person\'s first and last name only if they state it in their message or transcript, else null>"}';

export type LeadTopic = { topic: string; caller_name: string | null };

export async function readTopic(
  input: { project_type?: string | null; message?: string | null; gemini_notes?: string | null },
  opts: { timeoutMs?: number } = {}
): Promise<LeadTopic | null> {
  const key = process.env.OPENROUTER_API_KEY;
  const lines = [
    input.project_type ? `Project type: ${input.project_type}` : "",
    input.message ? `What they wrote or said: ${input.message}` : "",
    input.gemini_notes ? `Note from their photos: ${input.gemini_notes}` : "",
  ].filter(Boolean);
  if (!key || !lines.length) return null;

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), opts.timeoutMs ?? 15000);
  try {
    const res = await fetch("https://openrouter.ai/api/v1/chat/completions", {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        model: OPENROUTER_MODEL,
        max_tokens: 100,
        temperature: 0,
        messages: [
          { role: "system", content: SYSTEM },
          { role: "user", content: `New lead:\n${lines.join("\n")}` },
        ],
      }),
      signal: controller.signal,
    });
    if (!res.ok) {
      console.error("lead-topic OpenRouter error:", res.status, (await res.text()).slice(0, 300));
      return null;
    }
    const raw = (await res.json())?.choices?.[0]?.message?.content;
    const match = typeof raw === "string" ? raw.match(/\{[\s\S]*\}/) : null;
    if (!match) return null;
    const p = JSON.parse(match[0]) as { topic?: unknown; caller_name?: unknown };
    return { topic: typeof p.topic === "string" ? cleanTopic(p.topic) : "", caller_name: typeof p.caller_name === "string" ? cleanName(p.caller_name) : null };
  } catch (err) {
    console.error("lead-topic threw:", err);
    return null;
  } finally {
    clearTimeout(timeout);
  }
}
