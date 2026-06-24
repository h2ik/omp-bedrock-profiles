# omp-bedrock-profiles

Register AWS Bedrock **application-inference-profile ARNs** as named, selectable models in [oh-my-pi](https://github.com/can1357/oh-my-pi).

## The problem

If your AWS account requires an inference profile (on-demand throughput on the bare model id returns `ValidationException: ... isn't supported. Retry with ... an inference profile`), you select models by ARN:

```
amazon-bedrock/arn:aws:bedrock:us-east-2:123456789012:application-inference-profile/7aj6xifdcp6b
```

omp shows that raw ARN everywhere — status line, `/model` picker, task badge — because the ARN is only a runtime selector, never a registered catalog model. `modelOverrides` can't rename it (nothing to attach to), and a custom `models:` block in `models.yml` can't declare it (the schema's `api` enum rejects `bedrock-converse-stream`).

This extension registers each ARN as a real, named model via the runtime `registerProvider` path, which doesn't enforce that enum.

## How it works

- Registers a dedicated provider (`bedrock-profiles` by default) with `api: bedrock-converse-stream` and one model per configured ARN, each with a display `name`.
- A separate provider id is used because runtime registration *replaces* a provider's model list — registering under `amazon-bedrock` would wipe the bundled catalog.
- `bedrock-converse-stream` signs with the AWS SigV4 chain (or `AWS_BEARER_TOKEN_BEDROCK`) and ignores omp's apiKey; the placeholder apiKey only marks the provider "configured" so the models are selectable. Region is parsed from each ARN.

## Install

```sh
omp plugin install github:h2ik/omp-bedrock-profiles
```

Local development:

```sh
omp plugin link /path/to/omp-bedrock-profiles
```

## Configuration

Add a `bedrockProfiles` block to `~/.omp/agent/config.yml`:

```yaml
bedrockProfiles:
  # provider: bedrock-profiles   # optional, this is the default
  # baseUrl: https://bedrock-runtime.us-east-2.amazonaws.com  # optional
  models:
    - id: "arn:aws:bedrock:us-east-2:123456789012:application-inference-profile/7aj6xifdcp6b"
      name: Claude Opus 4.8
      contextWindow: 1000000
      maxTokens: 128000
      reasoning: true
      input: [text, image]
      thinking: [minimal, low, medium, high, xhigh]
      cost: { input: 5, output: 25, cacheRead: 0.5, cacheWrite: 6.25 }
    - id: "arn:aws:bedrock:us-east-2:123456789012:application-inference-profile/jppiaeir14f6"
      name: Claude Sonnet 4.6
      contextWindow: 1000000
      maxTokens: 65536
      reasoning: true
```

Only `id` is required per model; everything else has sane defaults. Then either pick the model by name in `/model`, or pin a role in `config.yml`:

```yaml
modelRoles:
  default: bedrock-profiles/arn:aws:bedrock:us-east-2:123456789012:application-inference-profile/7aj6xifdcp6b
```

> Note: the multi-slash `bedrock-profiles/<ARN>` selector resolves through `modelRoles` (exact-id match) and is matched by display name on the `--model` CLI flag. Pick by name on the command line.

## Requirements

- AWS credentials resolvable via the standard chain (env, profile, SSO, or `AWS_BEARER_TOKEN_BEDROCK`). Pairs well with [omp-aws-sso-refresh](https://github.com/h2ik/omp-aws-sso-refresh).
