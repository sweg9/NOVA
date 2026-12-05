"""Pick the RAL implementation from settings (C-13)."""

from collections.abc import Iterable

from common.vocab import HandOption
from hub.ral.base import RobotAbstractionLayer
from hub.ral.script import ScriptRal


def make_ral(
    hand: HandOption, serial_port: str | None = None, actuators: Iterable[str] = (), sim_port: int = 8765
) -> RobotAbstractionLayer:
    if hand == HandOption.SCRIPT:
        return ScriptRal()
    if hand == HandOption.LINEAR_ACTUATORS:
        from hub.ral.linear_actuators import LinearActuatorsRal

        return LinearActuatorsRal(serial_port, actuators)
    if hand == HandOption.UNITY_SIM:
        from hub.ral.unity_sim import UnitySimRal

        return UnitySimRal(sim_port, actuators)
    raise ValueError(f"unknown hand {hand}")
