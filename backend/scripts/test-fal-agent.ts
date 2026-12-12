import "dotenv/config";
import {
  AgentProtocolError,
  AgentRequestError,
  createFalClient,
  isAgentStopped,
  isAgentTerminal,
  type AgentResponseView,
} from "@fal-ai/client";

async function runMinimalIntegrationTest() {
  const falKey = (process.env.FAL_KEY ?? "").trim();
  if (!falKey) {
    console.error(
      "Missing FAL_KEY environment variable.\n" +
        "To run the real fal Agent SDK integration test:\n" +
        "  1. Create an API key with the AGENT permission preset at https://fal.ai/dashboard/keys\n" +
        "  2. Set FAL_KEY in backend/.env or your shell environment\n" +
        "  3. Re-run: npx tsx scripts/test-fal-agent.ts"
    );
    process.exit(1);
  }

  const fal = createFalClient({
    credentials: falKey,
    retry: { maxRetries: 2 },
  });
  const agent = fal.agent;

  const prompt =
    process.argv.slice(2).join(" ").trim() ||
    "Generate a studio product photograph of a cobalt blue ceramic mug on dark slate.";

  console.log("Starting fal Agent SDK stream test...");
  console.log("Endpoint transport: https://fal.ai/api/agent-v2/sdk");
  console.log("Prompt:", prompt);

  let latest: AgentResponseView | undefined;
  let lastSeq = -1;

  try {
    for await (const snapshot of agent.stream({ input: prompt })) {
      latest = snapshot;
      if (snapshot.fal.sequence_number !== lastSeq) {
        lastSeq = snapshot.fal.sequence_number;
        const ops = snapshot.output
          .filter((item) => item.type === "fal.operation")
          .map((op) => `${op.name}:${op.status}`)
          .join(", ");

        console.log(
          `[seq=${snapshot.fal.sequence_number}] status=${snapshot.status} phase=${snapshot.fal.phase}` +
            (ops ? ` ops=[${ops}]` : "") +
            ` artifacts=${snapshot.artifacts.length}` +
            ` pending_inputs=${snapshot.pending_inputs.length}`
        );
      }
    }

    if (!latest) {
      throw new Error("Stream ended without yielding any AgentResponseView snapshot");
    }

    console.log("\n--- Final Snapshot ---");
    console.log("Response ID:", latest.id);
    console.log("Conversation ID:", latest.fal.conversation_id);
    console.log("Status:", latest.status, "| Stopped:", isAgentStopped(latest), "| Terminal:", isAgentTerminal(latest));
    console.log("Output Text:\n" + (latest.output_text || "(none)"));

    if (latest.pending_inputs.length > 0) {
      console.log("Pending Inputs:", JSON.stringify(latest.pending_inputs, null, 2));
    }

    if (latest.artifacts.length > 0) {
      console.log("Artifacts:");
      for (const art of latest.artifacts) {
        console.log(`- [${art.id}] kind=${art.kind} media_type=${art.media_type ?? "n/a"}`);
        for (const file of art.files ?? []) {
          console.log(`    role=${file.role} mime=${file.mime_type} url=${file.url}`);
        }
      }
    }

    if (latest.error) {
      console.error("Agent Error:", latest.error);
      process.exit(1);
    }
  } catch (err) {
    if (err instanceof AgentRequestError) {
      console.error(
        `AgentRequestError (status=${err.status ?? "n/a"}, responseId=${err.responseId ?? "n/a"}):`,
        err.message
      );
    } else if (err instanceof AgentProtocolError) {
      console.error("AgentProtocolError:", err.message);
    } else {
      console.error("Unexpected error:", err);
    }
    process.exit(1);
  }
}

void runMinimalIntegrationTest();
