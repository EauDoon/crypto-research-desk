# Adding a skill

A skill is a named procedure a lane must apply. It is not a slogan and not a second agent.

## Shape

Create `.agents/skills/<skill-id>/SKILL.md`. The sections come in this order, and the tests check it:

````markdown
---
name: skill-id
description: What it does, in one clause. Use when the trigger, in a user's words. Research only.
---

# Skill name

Lane: Market regime (`market_regime`)

One-line summary.

## Procedure

1. A step with a rule, a threshold or a formula. Name the fact that would change the answer.
2. ...

## Record

The fields this skill writes in the lane record, and what an unknown looks like there.

## Example

```json
{ "summary": "EXAMPLE. ..." }
```

One line on what the example shows.

## Do not

- ...

## Authority

Research, monitoring, and written analysis only. No orders, wallets, credentials, or external financial action.
````

The `description` decides when an assistant loads the skill, so write the trigger in the words a user would type. A JSON example is laid over the smallest valid record of its lane and run through the real checker, so it only needs the fields the skill is about. Label every figure as an example.

## Checklist

1. The skill belongs to **one** lane. If two lanes need it, write two skills or move it to Chief routing.
2. Name primary sources from [SOURCES.md](SOURCES.md), or add the source there with its trap and the date you checked it.
3. Add a pass/fail line in [EVAL.md](EVAL.md).
4. Run `npm run sync:skills`. It writes the skill into that lane's spawn file and into the [SKILLS.md](SKILLS.md) catalogue. Do not edit those by hand.
5. Run `npm test` and `python3 -B -m unittest discover -s tests`.
6. Never teach execution, credentials, or wallet connection. Do not add a host-specific stand-up file.

A Chief skill also goes in the `skills` list of [plugin.json](../.claude-plugin/plugin.json). A lane skill does not: the specialist's spawn file already carries it, so listing it again would cost every session tokens for nothing.

## What not to add

- A sixth specialist.
- "Be thorough" with no procedure.
- A skill that quietly assigns accepted research state.
- A skill that sizes a position while the mandate is incomplete.
