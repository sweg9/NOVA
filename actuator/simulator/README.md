# simulator

Unity simulator demo of a camera-equipped home robot that recognizes wall switches and operates them as part of a proactive routine. It walks through the whole process, from detection to learning, in a modern house scene.

## Process

| Stage | What happens |
|---|---|
| S1 | Detect candidate switches in the robot camera feed |
| S2 | Map each switch to a device and verify it with a test pulse |
| S3 | Propose a routine to the user (auto-approved in auto mode) |
| S4 | Trigger the routine and resolve intent |
| S5 | Pick a control channel (wireless first, physical press as fallback) |
| S6 | Safety guard check, then arm path planning and the press |
| S7 | Update channel success estimates from the outcome |

## Run

- Unity 6000.5.4f1, built-in render pipeline, Mono
- Open the project and press Play. The scene builds itself at runtime (`Assets/Scripts/Bootstrap.cs`).
- Two robot models (`Assets/Scripts/RobotRig.cs`): **CLOiD** is the original life-like robot with two arms. **Robot arm demo** (`tracked`) is a tracked base with a vertical rail; a carriage on the rail holds the webcam and a piston actuator that presses straight ahead. The start screen asks which one to run (the choice is remembered); M returns to it. Player builds also take `-robot tracked|cloid`.
- Editor menu `CLOiD > Setup project` regenerates materials and the scene.
- Quick demo: one switch (SW-01) is recognised and mapped to the living-room light, an evening-arrival trigger fires, the WIFI channel (smart plug) fails, and the robot presses the switch itself and confirms the light by CV. Player builds take `-quickdemo`.
- Web demo for presentations: open `web/index.html` in a browser (no Unity and no internet needed; three.js r149 is bundled in `web/vendor`). It runs the same quick demo with either robot; H puts a person near the switch to show the Safety Guard cancel.
- Driven by the hub (C-13, FR-11): start the hub with `hand: unity_sim` in `settings/hub.yaml`, then open `web/index.html?hub=ws://127.0.0.1:8765` (`sim_port`). The hub's RAL sends `go_to_spot`, `press`, `release`, `stop` and `reset`, and the page answers each one (`hub/ral/unity_sim.py` has the messages). The spots are `living_wall_1` (SW-01, the pendants), `living_panel` (A1 on SW-02, the stand lamp; A2 on TG-01, the fan) and `living_strip` (PS-01, the power strip that feeds the fan); any other spot is shown at the panel. After a stop the page refuses a press until the hub resets, as the firmware does. The Unity build does not connect to the hub yet.
- Headless builds: `-executeMethod Setup.Build` (macOS) and `Setup.BuildWin` (Windows) write to `Builds/`.

## Controls

| Key | Action |
|---|---|
| W A S D / arrows | Drive the robot (Shift to run) |
| Click on the floor | Walk there with A* path finding |
| Space | Start or stop the quick demo (about 25 s) |
| L | Start the full demo (about 4 min) |
| R / G | Run the evening / goodnight routine |
| H | Inject a hazard (a person near the switch) |
| C / F / V | Cycle camera / overview / robot POV |
| Q / E, right mouse | Orbit camera |
| 1 / 2 (start screen) | Choose the robot: CLOiD or the robot arm demo |
| M | Back to the start screen to choose the robot |
| T | Reset the world |
| Esc | Cancel the current mission |

## Layout

- `Assets/Scripts` runtime code: house, robot rig, perception and process director, HUD, cameras
- `Assets/Editor` project setup, build and play-mode automation
- `Assets/Resources` FBX models and baked materials
- `BlenderSrc` Blender scripts that generate the models (`lib.py` exports FBX) and the source `.blend`

