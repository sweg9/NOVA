# actuator

The hand: what goes to a control and presses it. The hub drives it only through the Robot Abstraction Layer (`hub/ral/`), so the real board, the simulator and a script are interchangeable (C-13).

```text
actuator/
├── firmware/            # Arduino Nano: linear actuator through a BTS7960 driver, one command per line over USB
│   ├── actuator/        # actuator.ino: PRESS, RELEASE, STOP, RESET; the board caps a push at 2000 ms
│   └── bench/           # bench.ino: bench test, one actuator 20 mm out and back, forever
└── simulator/           # Unity and web simulator of a camera robot that presses wall switches
    ├── Assets/          # scenes, runtime scripts, models and materials
    ├── BlenderSrc/      # Blender scripts that generate the robot and furniture models
    └── web/             # the same quick demo in a browser (three.js), can be driven by the hub
```

| RAL `hand` in `settings/hub.yaml` | Drives |
|---|---|
| `linear_actuators` | The Arduino in `firmware/` over serial ([firmware/README.md](firmware/README.md)) |
| `unity_sim` | The web simulator over WebSocket ([simulator/README.md](simulator/README.md)) |
| `script` | Nothing: it records the presses, for tests and the demo without hardware |

In the prototype the robot is linear actuators on a cart, carried to the control by a team member, with a Logitech StreamCam for the photos.
