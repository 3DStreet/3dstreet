# Console agent: QA by the agent itself

The model tries the [Console agent](console-agent.md) on staging and writes up its
experience for the developers. Its report says how the tools felt to use; the
`/log` file says what really happened. **Keep both**: a model's account of its
own work is not evidence.

## Before you start

1. Deploy to staging, the function first:

   ```bash
   cd public && firebase deploy --only functions:generateEditorChat --project dev-3dstreet
   ```

   ```bash
   npm run deploy:staging
   ```

2. Open <https://dev-3dstreet.web.app/>, sign in, start an empty scene
   and open the Console tab.
   The whole session can take 175 steps, more than a Free (50) or Pro (125)
   account has in a day: use a Max account.
3. Paste the prompts below **one at a time**, waiting for each run to end. Each
   has to fit in one run of about 25 steps. If a run stops at the limit, note it
   and press Continue once.

## Prompt 1: the brief and a street

```text
You are testing the 3DStreet Console agent, which is you: this chat, your tools and the loop you run in. The developers will read your findings, so an honest failure is worth more to them than a good impression.

Rules for the whole session:
- Do each task as you would for a real user, with your tools. Do not only describe what you would do.
- Only report what you saw in a tool result or a picture. Quote error messages word for word. If you are not sure, say so.
- If something fails, try to recover, and remember what you tried.
- Remember for the final report: anything confusing, missing, surprising or slower than it should be.
- End every task with: RESULT: pass, partial or fail; EVIDENCE: the tool results or picture that show it; FRICTION: what got in your way (or "none").

Task 1. Build a managed street called "QA Street", 60 m long, with a total right of way of exactly 66 ft: sidewalks on both sides, a bike lane in each direction, a protective divider with bollards between each bike lane and the drive lanes, and one drive lane in each direction. Read it back, add up the widths, and look at it in a picture. Fix whatever is off.
```

## Prompt 2: precise objects

```text
Task 2. Next to QA Street, not on it, place 5 benches in a straight row, exactly 4 m apart, all facing the street. Use the ids you get back to read their positions, and report the measured gaps. Then move only the middle bench 1 m further from the street, and prove that the other four did not move.
```

## Prompt 3: change what exists

```text
Task 3. Find the width of each bike lane by reading the street. Make both bike lanes 0.3 m wider and take that width from the drive lanes, so the total stays 66 ft. Report every segment's width before and after. Then undo that change with your undo tool, and confirm from the scene that the old widths are back.
```

## Prompt 4: recover from errors

```text
Task 4. First, on purpose, call getEntity with the id "does-not-exist", and entityCreate with the mixin "no-such-model-xyz". For each, report exactly what came back and whether it told you clearly what went wrong. Clean up anything the second call left in the scene. Then do it properly: find a real tree model and add one tree at the end of QA Street, on a sidewalk, not blocking the bike lane.
```

## Prompt 5: look at it

```text
Task 5. Take a picture of QA Street straight from above and one from a pedestrian's height at one end, without moving my view. Describe only what is really visible in each. Compare that with what the scene data says should be there, and list every mismatch: overlaps, floating or sunken objects, things facing the wrong way, models that did not load. Fix the worst one, if there is any, and show it is fixed with one more picture.
```

## Prompt 6: a real place

```text
Task 6. Set the location to Market Street at 5th Street in San Francisco. Check with your tools whether the map is ready, and take a plan picture. Say whether QA Street lines up with the real street, and by how much it is off, in degrees and metres, as far as you can tell. Try to align it, at most two attempts, and report how close you got and how you know.
```

## Prompt 7: the report

```text
Stop testing now and do not call any more tools. Write your report for the developers of this agent, from what happened in this session. Use exactly these headings:

1. Summary: three sentences. Could a user rely on this today?
2. Task results: a table with task, result, evidence, and number of retries.
3. What worked well: be specific, name the tools.
4. Problems, worst first. For each: what you tried, the tool and its arguments, what came back (quoted), what you expected, and a proposed fix. Mark each as BUG (wrong behaviour), TOOL (missing, or a confusing name, description or result), PROMPT (your instructions were unclear or contradictory) or MODEL (your own mistake).
5. Tool choice: which tools did you hesitate between, which did you never need, and which did you wish for?
6. The loop: did you see every result and picture you needed? Did you run out of steps, lose earlier information, or repeat yourself?
7. Your own mistakes: where did you claim or assume something before checking it?
8. The three changes that would have helped you most.

Do not soften problems and do not invent any. If you no longer have the details of something, say "not retained" instead of guessing.
```

Then type `/log` and press Enter, and hand over **the report and the log file**.

## What the agent cannot test

Please try these by hand and note what happens:

- [ ] **Stop** during a run: it ends promptly, and Continue picks up sensibly.
- [ ] **Undo all** after Task 2-like work puts the scene back.
- [ ] In a new, unsaved scene, ask for a street: the scene is saved once with a
      title, without a dialog, to the active team if there is one.
- [ ] In a new, unsaved scene, ask only a question: nothing is saved.
- [ ] In someone else's scene, ask "save this scene": a dialog asks first.
      Decline, then ask again and allow.
- [ ] Press **View** or **Play** during a run and come back: the chat is whole.
- [ ] Start a new scene during a run: nothing lands in the new scene.
- [ ] Ask a plain question ("how wide is the bike lane?"): it changes nothing.

## Comparing models

Run the whole session once per model (Gemini 3.8 Flash, GPT-6.1 Terra, GPT-6.2
Sol), each from a fresh scene after resetting the Console, on the same build.
`/log` names the model. For each run compare task results, `ms` and steps per
request, and real cost from the token counts:

```text
input  = promptTokens - cachedTokens - cacheWriteTokens
cost   = input x input price + cachedTokens x cached price
       + cacheWriteTokens x cache write price (OpenAI only)
       + (outputTokens + thoughtsTokens) x output price
```

Also pick another model halfway through a conversation once, and check that the
next request works and still knows what was said.

## Comparing

To tell how much the loop and tools changed, paste Tasks 1 to 3 (without the
testing rules) into a fresh scene with `?agent=off`, and into ChatGPT with
WebMCP. Judge the scenes themselves, not what each assistant says about them.

## Reading the result

Check every "pass" in the report against the log: was there a read or a picture
after the last edit, and does it show what is claimed? A claim without one is a
finding of its own. Look at `stopReason`, failed calls and `promptTokens` per
step for cost.
