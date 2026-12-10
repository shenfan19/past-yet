# Past-yet LM Pack

The traveller's body is supplied by LM Pack. The game owns the adapter and writes the body inputs in the model's variable names; the model owns the equations and its nine normalized readouts.

## Export and install

In LM Reference Engine, open **Export → LM Pack** and choose `games/past_yet/traveler_stay`.

1. Leave People variants unselected. The game's employees remain game characters; their age and gender are passed as initial model values at runtime.
2. Build and download the **Model data pack**.
3. Download the generic **Sim runtime**.
4. Extract both ZIPs into the game repository root and merge the `lm/` folders. Keep this folder's `adapter.yaml`; the Model ZIP supplies `deploy.yaml`, `slots.json` and `packs/traveler_stay@2/`.
5. Run `run_past-yet.cmd` and open the local game over HTTP. For Cloudflare output, `node tools/build_web.mjs` copies `lm/` into `dist/`.

This model has no `optimization` block because Past-yet has no LM decision for the body to optimize. The Pack UI should therefore offer Model and Sim, with no Opt download.

## Contract

- Pack slot: `body` (`traveler_stay@2`).
- Model step: 30 minutes. The coordinator advances historical days and writes daily channel values as levels; the finer internal step keeps Pack conformance checks and model dynamics aligned.
- Game inputs: `water_l`, `aerobic_min`, `sleep_hours`, `stress_load`, `injury_exposure`, and `epidemic_pressure`. `adapter.yaml` records how the game's channel/context names map to these inputs.
- Game readouts: fatigue, infection, hydration, energy, injury, mobility, psychological strain, oxygen and nutrient burden. The game compares the exposed traveller with an unexposed reference subject, then applies its existing attribute loss, scene checks and evacuation thresholds.
- Loneliness, historical events, staff traits, equipment relief, reports and settlement remain game rules.

To regenerate after changing the library model, use LM Pack again with the same model and People selection. Merge the new Model ZIP first and the Sim runtime second; leave `adapter.yaml` in place.
