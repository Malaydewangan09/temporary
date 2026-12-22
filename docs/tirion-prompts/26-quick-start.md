One small change. Run `npm run build && npm test`, then commit with one line: `docs: add a quick start that does not use npx`. No AI attribution.

README only. `npx temporary` installs an unrelated npm package with the same name, so a new user never runs this project. Replace every `npx temporary` with `temporary`, and add a `## Quick start` section right after `## Why`, in the README's existing plain tone:

```sh
git clone https://github.com/Malaydewangan09/temporary && cd temporary
npm ci && npm run build && npm link

# 1. Find workarounds whose bug is closed (about 15 seconds, no model needed)
git clone --depth 1 https://github.com/terser/terser /tmp/terser
GITHUB_TOKEN=$(gh auth token) temporary scan /tmp/terser

# 2. One night on it, with the Omega agent (needs `omega login`)
cd /tmp/terser && npm ci
TEMPORARY_BACKEND=groq TEMPORARY_MODEL=openai/gpt-oss-120b \
  temporary night . --hours 1 --test "npm test" --setup "npm run build"
temporary letter .
```

One line after it: scan prints one JSON line per workaround with the linked issue's state and closed date. `night` writes its log to `.temporary/night.log.jsonl` and can be stopped and rerun, it resumes where it stopped.
Touch nothing else.
