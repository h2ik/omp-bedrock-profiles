import type { ExtensionAPI } from "@oh-my-pi/pi-coding-agent";
import { homedir } from "node:os";
import { join } from "node:path";
import { readFileSync } from "node:fs";

/**
 * Register named AWS Bedrock application-inference-profile ARNs as selectable,
 * display-named models in omp.
 *
 * Why this exists: a Bedrock inference-profile ARN is only a runtime selector,
 * never a registered catalog model, so omp has no display name for it and
 * `modelOverrides` (which maps over existing models) has nothing to rename.
 * A custom `models:` block in models.yml can't help either — the models.yml
 * `api` enum rejects `bedrock-converse-stream`. The runtime
 * `pi.registerProvider(...)` path does NOT enforce that enum, so it can ship
 * the ARNs with real names.
 *
 * A dedicated provider id (`bedrock-profiles`) is used rather than
 * `amazon-bedrock`, because runtime registration REPLACES a provider's model
 * list — registering under `amazon-bedrock` would wipe the bundled catalog.
 *
 * Auth: `bedrock-converse-stream` signs with the AWS SigV4 credential chain
 * (or AWS_BEARER_TOKEN_BEDROCK) and ignores omp's apiKey. The placeholder
 * apiKey only flips the registry's "configured" flag so the models pass the
 * getAvailable() filter; region is parsed from each ARN.
 *
 * Config (~/.omp/agent/config.yml):
 *
 *   bedrockProfiles:
 *     provider: bedrock-profiles        # optional, defaults to "bedrock-profiles"
 *     baseUrl: https://bedrock-runtime.us-east-2.amazonaws.com  # optional
 *     models:
 *       - id: "arn:aws:bedrock:us-east-2:ACCT:application-inference-profile/xxxx"
 *         name: Claude Opus 4.8
 *         contextWindow: 1000000        # optional
 *         maxTokens: 128000             # optional
 *         reasoning: true               # optional
 *         input: [text, image]          # optional
 *         thinking: [minimal, low, medium, high, xhigh]  # optional
 *         cost: { input: 5, output: 25, cacheRead: 0.5, cacheWrite: 6.25 }  # optional
 */

const OMP_CONFIG_PATH = join(homedir(), ".omp", "agent", "config.yml");
const DEFAULT_PROVIDER = "bedrock-profiles";

interface ProfileModel {
  id: string;
  name?: string;
  contextWindow?: number;
  maxTokens?: number;
  reasoning?: boolean;
  input?: string[];
  thinking?: string[];
  cost?: { input: number; output: number; cacheRead: number; cacheWrite: number };
}

interface BedrockProfilesConfig {
  provider?: string;
  baseUrl?: string;
  models?: ProfileModel[];
}

/** Parse the `bedrockProfiles:` block from config.yml. Returns undefined when absent/empty. */
function readConfig(): BedrockProfilesConfig | undefined {
  let parsed: unknown;
  try {
    parsed = Bun.YAML.parse(readFileSync(OMP_CONFIG_PATH, "utf8"));
  } catch {
    return undefined;
  }
  const block = (parsed as Record<string, unknown> | null)?.bedrockProfiles as
    | BedrockProfilesConfig
    | undefined;
  if (!block || !Array.isArray(block.models) || block.models.length === 0) {
    return undefined;
  }
  return block;
}

export default function bedrockProfiles(pi: ExtensionAPI): void {
  const config = readConfig();
  if (!config) {
    pi.logger?.debug?.("bedrock-profiles: no `bedrockProfiles.models` in config.yml; nothing registered");
    return;
  }

  const provider = config.provider ?? DEFAULT_PROVIDER;
  const baseUrl =
    config.baseUrl ?? "https://bedrock-runtime.us-east-1.amazonaws.com";

  pi.registerProvider(provider, {
    baseUrl,
    api: "bedrock-converse-stream",
    // Placeholder: SigV4 handles the real wire auth; this only flips the
    // registry's "configured" flag so the models are selectable.
    apiKey: "aws-sigv4",
    models: config.models!.map((m) => ({
      id: m.id,
      name: m.name ?? m.id,
      api: "bedrock-converse-stream",
      reasoning: m.reasoning ?? true,
      input: m.input ?? ["text", "image"],
      thinking: m.thinking,
      contextWindow: m.contextWindow,
      maxTokens: m.maxTokens,
      cost: m.cost,
    })),
  });
}
