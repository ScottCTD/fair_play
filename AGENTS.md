# AGENT RULES

## General

- This project is a prototype. Prefer simplification and replacement over compatibility shims. After a refactor/new feature, remove and refactor ANY legacy code and behaviors radically.
- Use `uv` for Python dependency management, scripts, tests, and tooling.

## LLM-Oriented Design

- Treat `docs/llm_oriented_design.md` as the mandatory design baseline for all non-iOS code in this repository.
- `AGENTS.md` is the repo-specific enforcement layer. If a subtree needs a temporary exception, write it explicitly in `AGENTS.md` or a nested subtree `AGENTS.md`; never infer exceptions.
- Hard rules for non-iOS production code:
  - max file size: `800` LOC
  - one file, one responsibility
  - every module begins with a calling spec block
  - prefer pure functions over methods when object state is unnecessary
  - prefer dict dispatch and thin registries over factory / strategy indirection
  - keep deterministic logic in standalone, tested helpers or tools
  - keep entrypoints and coordinators as slim recipe-style orchestrators
  - separate schema-like contracts from mutation or orchestration logic
  - request/config models should reject unknown fields unless a documented exception is required

## Before Committing

- Review `git diff` for secrets, tokens, credentials, local paths, private data, or other sensitive material.
- Do not commit until the diff is clean.

## Commit Messages

- Use conventional commit format: `type(scope): subject`. Type is lowercase: `feat`, `fix`, `docs`, `test`, `chore`, `refactor`, etc. Scope is optional (e.g. `feat(dashboard):`, `fix:`).
- Subject: overall change in imperative mood.
- Following lines: bullet points summarizing concrete changes in the diff.
- Do not invent details.
