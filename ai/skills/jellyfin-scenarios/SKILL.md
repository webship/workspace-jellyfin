---
name: jellyfin-scenarios
description: The phrases of the media server's step pack (@webship-js/jellyfin-steps) for webship-js scenarios of a Jellyfin media server built in the container-based Webship Workspace (DDEV by default) with cmd-jellyfin-project.sh — signing in and out, accounts made for a scenario, libraries, items, an album's tracks, a movie or a track played and checked to play, a search, favorites, API keys and the API's answers, and the checks that nothing is asked of another site. Use when writing or fixing a feature for such a project, or when a step about the media server does not match.
---

# Scenarios for a Jellyfin media server

A person signs in to the media server's web client, finds a movie or an album, plays it, searches and keeps favorites;
its admin gives an app an API key. The pack's phrases say "the media server", never the platform's name. The
workspace is container-based (DDEV by default). The pack's own features are its examples: `examples/session.feature`
(signing in and out, accounts), `examples/media.feature` (playing, searching, favorites) and `examples/admin.feature`
(API keys, nothing asked of another site).

## The book

For any automated functional testing in this work (a Gherkin feature, a step definition, choosing a
step, a test run and its failures), read the book *Automated Functional Testing Recipes* first.

- **Where.** Use the first that exists: `.claude/automated-functional-testing-recipes/` in the project,
  `~/.claude/automated-functional-testing-recipes/` (installed by webship/webship-js-ai-agent,
  webship/webship-js-skills or webship/ai-agents), or
  https://github.com/webship/webship-js-ai-agent/tree/2.0.x/automated-functional-testing-recipes
- **How.** Its `README.md` first, then the chapter that matches the task (one file per chapter,
  named by its subject), not the single complete file.
- **Which wins.** The installed webship-js package and the step pack are the source of truth for
  step phrasing. When they differ from the book, follow them and say so.
- **For Jellyfin.** Start with `ch10-authentication-authorization.md` (signing in, accounts, API keys),
  `ch11-api-testing-recipes.md` (the API's answers and refusals) and `ch44-javascript-and-friendly-errors.md` (the web
  client's own errors, allowed only at their moments).

## Keeping a suite green

- The project's media is the builder's: the movies "Webship Colour Bars (2026)" and "Webship Test Circles (2026)" (a
  movie keeps its year in its title), the album "Webship Tones" by "Webship" with "Tone 220 Hz", "Tone 330 Hz" and
  "Tone 440 Hz".
- An account a scenario needs is made with `Given the media server has a user "<name>"`: a random password in memory,
  deleted at the scenario's end. API keys, favorites and plays are undone too.
- The admin's password comes from the environment (or the project's own file, read at the run); never in a feature.
- End a browsing scenario with `Then the media server should have sent no request outside its address`.
- Never turn on a metadata downloader, an image fetcher of another site or a plugin repository in a scenario.

## The phrases

24 step definitions; each has five examples in its JSDoc block.

### `jellyfin-session.steps.js` (5)

- `Given I am signed in to the media server as its admin`
- `Given I am signed in to the media server as "<name>"`: an account the scenario made.
- `When I sign out of the media server`
- `Given the media server has a user "<name>"`
- `Then the media server should list the user "<name>"`

### `jellyfin-media.steps.js` (11)

- `Then I should see the library "<name>" on the media server's home`
- `When I open the item "<title>" on the media server`
- `Then the media server's album should list the track "<title>"`
- `When I press play on the media server`
- `Then the media server should be playing the video "<title>"` / `should be playing the track "<title>"`
- `When I stop playback on the media server`
- `When I search the media server for "<text>"`
- `Then the media server's search should show "<title>"`
- `When I add the item to the media server's favorites`
- `Then the media server should have "<title>" among my favorites`

### `jellyfin-admin.steps.js` (8)

- `When I create the API key "<app>" on the media server`
- `Then the media server should list the API key "<app>"`
- `Then the media server's API should answer with the key "<app>"` / `should refuse a request without a key`
- `Then the media server should have sent no request outside its address`
- `Then the media server's library "<name>" should fetch no metadata from the internet`
- `Then the media server's plugin repository list should be empty`
- `Then the media server's activity should show "<text>"`
