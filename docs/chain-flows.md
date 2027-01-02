# Agent levels: how an ask becomes finished work

<!-- Delta 2026-12-29 (T-0330): written for a person who never saw the desk. LVL-T5 checks the sentences against the page. -->

The Docs tab opens on "Agent levels". It shows the way from your ask to finished work.
The names with a coloured dot are AI models. The level sets which model does each step.

## What a level is

- A level sets which AI model does each step. One level is in use at a time.
- The steps and their order are the same on each level. Only the models and their effort change.
- The models of each level are read from the skill file. This page does not repeat them.

## The steps

| Step | What it does |
|---|---|
| Your ask | What you ask for, in your own words. |
| Rewrite | Makes your ask clear. Your own words stay in it. |
| Plan | Plans the work. It reads the code and writes the instructions for the build. |
| Plan again | Improves the plan. This comes after a weak plan or a failed test. |
| Check | Finds gaps in the plan. A second agent checks the plan. It sends a weak plan back. |
| Fact finding | Looks up missing facts. It answers a question of the check from the code. |
| Build | Writes the code. |
| Test writing | Writes the tests. This runs at the same time as the build. |
| Test run | Runs the tests. A failed test sends the work back to the plan. |
| Review | Looks for faults. It reads the change. |
| Final review | Reads everything again. It says done or fix. |
| Rework | Fixes what was found. The faults come from the final review. |
| Done | The work is done and handed to you. |

## When the work goes on

- Check to Build and Test writing: when the plan is ready.
- Test run to Review: when the tests pass.
- Final review to Done: when all is clear.

## Sent back

A step found a fault. The work goes to an earlier step.

- Check to Plan again: when the plan must change.
- Check to Fact finding: when facts are missing. The answer goes to Plan again.
- Test run to Plan again: when a test fails.
- Final review to Rework: when a fix is needed. Then the tests run again, and the final review reads the change again.

## How to read the page

- Level: a press only shows a level here. Change it in the top bar: press Flow, then a level. The green dot marks the level in use.
- The line under the levels: which model does which steps at the level on show.
- A step: press it. The side panel says what it does, its model on each level, and where the work goes next. Esc closes it.
- Arrows: a solid line goes on. A dashed line goes back, or comes after a fix.
- Zoom: the wheel, a drag, or the buttons - 100% + Fit.
- Play: a dot walks the path one time. There is no motion when your computer asks for less motion.
- Compare the levels: all levels side by side. A marked cell differs from the level before it.
- Full diagram: the same chain as a UML activity diagram, with each condition and its source.
- On a small screen the steps are a list.

## Agent names

Each agent has a name. The name is a letter, a number, a role word and "agent".

| Letter | Name | Steps |
|---|---|---|
| W | Rewrite agent | Rewrite |
| P | Plan agent | Plan, Plan again |
| C | Check agent | Check |
| X | Context agent | Fact finding |
| D | Dev agent | Build, Rework |
| T | Test agent | Test writing (writer), Test run (runner) |
| R | Review agent | Review, Final review |

- The number counts the agents of one ticket, for one letter, in the order they started. D1, D2, D3 are the first three builds.
- The number is kept for good. An agent that ends, resumes or leaves the window keeps its name.
- The number is not the round and not the part. Plan round 3 can be P2.
- A part of the work is written "part W2", so that it is not read as the Rewrite agent.

## Where the facts come from

| Fact | Source |
|---|---|
| Models and effort | the table of the skill file, config key `docs.flows.skill` |
| Order rules | the guard script, config key `docs.flows.guard` |
| Older lines on a level | the rules file, config key `docs.flows.rules` |
| Level in use | the level file, or the config of the desk |
| Steps and arrows | the list of this desk, `src/flow-chain.mjs` |

What the page cannot read, it calls "not known". It does not guess. The keys are in [config.md](config.md).

## Not shown

- Exceptions for single tickets.
- The switch that takes one model out of use.
- Which model is the strongest, and why a higher level helps. No file says it.

## Who can open it

An owner of the desk, at the local address of the desk. Nobody else sees the Docs tab.
