---
description: Test a Jellyfin app of the Webship Workspace with webship-js and the media server's step pack — set the testing stack up when it is missing, match every step, run the suite (or one feature, or a tag), and read why a scenario fails.
argument-hint: '<project> [tests/features/<name>.feature | @tag]'
---

# /jellyfin-test

Test the Jellyfin project named in: `$ARGUMENTS`

`$ARGUMENTS` stands for what was typed after the command: the project's name, then a feature or a tag to run alone.

The workspace is container-based (DDEV by default). Work in the sites folder the project is in (`~/workspace/dev`
unless told otherwise).

1. When the project is not there, build it: `bash cmd-jellyfin-project.sh <project> --install`.
2. When it has no testing stack yet (no `cucumber.js` in its folder), set it up: `bash cmd-tools-testing.sh <project>`.
3. Match every step before running: `bash cmd-tools-testing.sh <project> --dry-run`. An undefined step is a phrase the
   pack or webship-js does not have: the skill `jellyfin-scenarios` says which one to use.
4. Run it: `bash cmd-tools-testing.sh <project> --run`, or `--run --path tests/features/<name>.feature`, or
   `--run --tags @<tag>`.
5. Read a failure from its message and hint: the pack says what it expected, what it found and what to try.

Before you write or change a scenario, or read a failed run, read the book *Automated Functional
Testing Recipes* (its `README.md`, then the matching chapter):
`.claude/automated-functional-testing-recipes/` in the project,
`~/.claude/automated-functional-testing-recipes/`, or
https://github.com/webship/webship-js-ai-agent/tree/2.0.x/automated-functional-testing-recipes

Report what ran, what passed, and for each failure the step, its message, and the change you propose.
